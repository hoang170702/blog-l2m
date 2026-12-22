/**
 * On-demand translation of a post (PLAN-20261126-translate, D3). Nothing is stored server-side:
 * three tiers, first one that works wins, results cached in sessionStorage for this tab.
 *   1. The browser's Translator API (Chrome 138+): on device, free.
 *   2. Edge Function `translate` (Google Cloud Translation with a server-side key).
 *   3. Nothing available → the caller shows a Google Translate link (`googleTranslateUrl`).
 */
import type { SupabaseClient } from '@supabase/supabase-js'

export type Target = 'en'
const SOURCE = 'vi'

/** Chrome's Translator API; typed here because lib.dom does not know it yet. */
interface TranslatorInstance {
  translate(text: string): Promise<string>
}
interface TranslatorStatic {
  availability(options: { sourceLanguage: string; targetLanguage: string }): Promise<string>
  create(options: {
    sourceLanguage: string
    targetLanguage: string
    monitor?: (m: EventTarget) => void
  }): Promise<TranslatorInstance>
}

export class TranslateUnavailableError extends Error {
  constructor(message = 'translation unavailable') {
    super(message)
    this.name = 'TranslateUnavailableError'
  }
}

/** Splits Markdown into blank-line blocks; fenced code blocks stay whole and are never translated. */
export function splitMarkdown(markdown: string): { text: string; translate: boolean }[] {
  const blocks: { text: string; translate: boolean }[] = []
  const lines = markdown.replace(/\r\n?/g, '\n').split('\n')
  let current: string[] = []
  let fence: string | null = null
  const flush = () => {
    if (current.length) blocks.push({ text: current.join('\n'), translate: true })
    current = []
  }
  for (const line of lines) {
    const open = /^\s{0,3}(```|~~~)/.exec(line)
    if (fence) {
      current.push(line)
      if (open && open[1] === fence) {
        blocks.push({ text: current.join('\n'), translate: false })
        current = []
        fence = null
      }
      continue
    }
    if (open) {
      flush()
      fence = open[1]
      current.push(line)
      continue
    }
    if (line.trim() === '') flush()
    else current.push(line)
  }
  if (fence) blocks.push({ text: current.join('\n'), translate: false })
  else flush()
  return blocks
}

async function hash(text: string) {
  const digest = await crypto.subtle.digest('SHA-1', new TextEncoder().encode(text))
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('')
}

const cacheKey = (target: Target, digest: string) => `tr:${target}:${digest}`

function readCache(key: string, storage: Pick<Storage, 'getItem'>) {
  try {
    return storage.getItem(key)
  } catch {
    return null
  }
}
function writeCache(key: string, value: string, storage: Pick<Storage, 'setItem'>) {
  try {
    storage.setItem(key, value)
  } catch {
    // Quota exceeded or storage disabled: translation still works, only uncached.
  }
}

/**
 * How long the on-device tier may take before the next tier is tried. Chrome's Translator API
 * can wait indefinitely for a language model download (seen in headless Chrome: "Đang dịch…"
 * never ended), so every device call is bounded.
 */
export const DEVICE_TIMEOUT_MS = 15_000

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('device translator timed out')), ms)
    promise.then(
      (value) => {
        clearTimeout(timer)
        resolve(value)
      },
      (error: unknown) => {
        clearTimeout(timer)
        reject(error)
      },
    )
  })
}

/** Tier 1 when the browser has it and can do vi → target, else null. */
export async function deviceTranslator(target: Target): Promise<TranslatorInstance | null> {
  const api = (globalThis as { Translator?: TranslatorStatic }).Translator
  if (!api) return null
  try {
    const availability = await withTimeout(
      api.availability({ sourceLanguage: SOURCE, targetLanguage: target }),
      DEVICE_TIMEOUT_MS,
    )
    if (availability === 'unavailable') return null
    return await withTimeout(
      api.create({ sourceLanguage: SOURCE, targetLanguage: target }),
      DEVICE_TIMEOUT_MS,
    )
  } catch {
    return null
  }
}

export interface TranslateOptions {
  client: Pick<SupabaseClient, 'functions'>
  storage?: Pick<Storage, 'getItem' | 'setItem'>
  /** Injected in tests; defaults to the browser's Translator API. */
  device?: (target: Target) => Promise<TranslatorInstance | null>
  /** Injected in tests; defaults to DEVICE_TIMEOUT_MS. */
  deviceTimeoutMs?: number
}

/**
 * Translates `texts` (same length, same order). Cached entries are not sent anywhere.
 * Throws TranslateUnavailableError when neither tier can translate.
 */
export async function translateTexts(
  texts: string[],
  target: Target,
  {
    client,
    storage = sessionStorage,
    device = deviceTranslator,
    deviceTimeoutMs = DEVICE_TIMEOUT_MS,
  }: TranslateOptions,
): Promise<string[]> {
  const keys = await Promise.all(texts.map(async (t) => cacheKey(target, await hash(t))))
  const result: (string | null)[] = keys.map((key) => readCache(key, storage))
  const missing = result.flatMap((v, i) => (v === null && texts[i].trim() ? [i] : []))
  if (missing.length === 0) return result.map((v, i) => v ?? texts[i])

  let translated: string[] | null = null
  const translator = await device(target)
  if (translator) {
    // A device translation that hangs or fails falls through to the Edge Function below.
    translated = await withTimeout(
      Promise.all(missing.map((i) => translator.translate(texts[i]))),
      deviceTimeoutMs,
    ).catch(() => null)
  }
  if (!translated) {
    translated = []
    for (const batch of batches(missing.map((i) => texts[i]))) {
      const { data, error } = await client.functions.invoke<{ texts?: string[]; error?: string }>(
        'translate',
        { body: { texts: batch, target } },
      )
      if (error || !data?.texts || data.texts.length !== batch.length) {
        throw new TranslateUnavailableError(data?.error ?? error?.message)
      }
      translated.push(...data.texts)
    }
  }
  missing.forEach((i, n) => {
    result[i] = translated![n]
    writeCache(keys[i], translated![n], storage)
  })
  return result.map((v, i) => v ?? texts[i])
}

/** The Edge Function accepts 50 segments / 20,000 characters per call (its own limits). */
export const BATCH_SEGMENTS = 50
export const BATCH_CHARS = 20_000

export function batches(texts: string[]): string[][] {
  const out: string[][] = []
  let current: string[] = []
  let chars = 0
  for (const text of texts) {
    if (current.length && (current.length >= BATCH_SEGMENTS || chars + text.length > BATCH_CHARS)) {
      out.push(current)
      current = []
      chars = 0
    }
    current.push(text)
    chars += text.length
  }
  if (current.length) out.push(current)
  return out
}

/** Tier 3: Google Translate's page proxy for the current URL. */
export function googleTranslateUrl(pageUrl: string, target: Target = 'en') {
  return `https://translate.google.com/translate?sl=${SOURCE}&tl=${target}&u=${encodeURIComponent(pageUrl)}`
}

/** Translates a post's title, excerpt and Markdown body (code blocks untouched). */
export async function translatePost(
  post: { title: string; excerpt: string | null; content: string },
  target: Target,
  options: TranslateOptions,
) {
  const blocks = splitMarkdown(post.content)
  const inputs = [
    post.title,
    post.excerpt ?? '',
    ...blocks.filter((b) => b.translate).map((b) => b.text),
  ]
  const outputs = await translateTexts(inputs, target, options)
  let next = 2
  const content = blocks.map((b) => (b.translate ? outputs[next++] : b.text)).join('\n\n')
  return { title: outputs[0], excerpt: post.excerpt ? outputs[1] : null, content }
}
