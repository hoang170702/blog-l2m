import {
  batches,
  googleTranslateUrl,
  splitMarkdown,
  TranslateUnavailableError,
  translatePost,
  translateTexts,
} from './translate'

function memory() {
  const store = new Map<string, string>()
  return {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, v),
    size: () => store.size,
  }
}
const upper = async (text: string) => text.toUpperCase()

describe('translate', () => {
  it('splits Markdown into blocks and keeps code fences untranslated', () => {
    const md = 'Đoạn một\ndòng hai\n\n```ts\nconst a = 1\n\nconst b = 2\n```\n\nĐoạn ba'
    expect(splitMarkdown(md)).toEqual([
      { text: 'Đoạn một\ndòng hai', translate: true },
      { text: '```ts\nconst a = 1\n\nconst b = 2\n```', translate: false },
      { text: 'Đoạn ba', translate: true },
    ])
  })

  it('uses the device translator first and caches per tab', async () => {
    const storage = memory()
    const invoke = vi.fn()
    const translate = vi.fn(upper)
    const options = {
      client: { functions: { invoke } } as never,
      storage,
      device: async () => ({ translate }),
    }
    expect(await translateTexts(['xin chào', 'tạm biệt'], 'en', options)).toEqual([
      'XIN CHÀO',
      'TẠM BIỆT',
    ])
    expect(invoke).not.toHaveBeenCalled()
    expect(translate).toHaveBeenCalledTimes(2)
    // Second call: everything comes from the cache.
    expect(await translateTexts(['xin chào'], 'en', options)).toEqual(['XIN CHÀO'])
    expect(translate).toHaveBeenCalledTimes(2)
  })

  it('falls back to the Edge Function in batches, then to unavailable', async () => {
    const storage = memory()
    const invoke = vi
      .fn()
      .mockImplementation(async (_name: string, { body }: { body: { texts: string[] } }) => ({
        data: { texts: body.texts.map((t) => `EN(${t})`) },
        error: null,
      }))
    const options = {
      client: { functions: { invoke } } as never,
      storage,
      device: async () => null,
    }
    const many = Array.from({ length: 60 }, (_, i) => `đoạn ${i}`)
    const out = await translateTexts(many, 'en', options)
    expect(out[59]).toBe('EN(đoạn 59)')
    expect(invoke).toHaveBeenCalledTimes(2)
    expect(invoke.mock.calls[0][1].body.texts).toHaveLength(50)

    const broken = {
      client: {
        functions: { invoke: async () => ({ data: { error: 'not_configured' }, error: null }) },
      } as never,
      storage: memory(),
      device: async () => null,
    }
    await expect(translateTexts(['x'], 'en', broken)).rejects.toBeInstanceOf(
      TranslateUnavailableError,
    )
  })

  it('falls back to the Edge Function when the device translator hangs', async () => {
    const invoke = vi.fn().mockResolvedValue({ data: { texts: ['EN'] }, error: null })
    const options = {
      client: { functions: { invoke } } as never,
      storage: memory(),
      device: async () => ({ translate: () => new Promise<string>(() => {}) }),
      deviceTimeoutMs: 10,
    }
    expect(await translateTexts(['xin chào'], 'en', options)).toEqual(['EN'])
    expect(invoke).toHaveBeenCalledTimes(1)
  })

  it('ends as unavailable, not pending, when the device hangs and the function is missing', async () => {
    const options = {
      client: {
        functions: { invoke: async () => ({ data: null, error: new Error('404') }) },
      } as never,
      storage: memory(),
      device: async () => ({ translate: () => new Promise<string>(() => {}) }),
      deviceTimeoutMs: 10,
    }
    await expect(translateTexts(['x'], 'en', options)).rejects.toBeInstanceOf(
      TranslateUnavailableError,
    )
  })

  it('groups texts by the function limits', () => {
    expect(batches(['a', 'b']).length).toBe(1)
    expect(batches(Array(51).fill('x')).map((b) => b.length)).toEqual([50, 1])
    expect(batches(['x'.repeat(15_000), 'y'.repeat(6_000)]).length).toBe(2)
  })

  it('translates title, excerpt and body but not code', async () => {
    const options = {
      client: { functions: { invoke: vi.fn() } } as never,
      storage: memory(),
      device: async () => ({ translate: upper }),
    }
    const out = await translatePost(
      { title: 'tiêu đề', excerpt: null, content: 'a\n\n```\ncode\n```\n\nb' },
      'en',
      options,
    )
    expect(out).toEqual({ title: 'TIÊU ĐỀ', excerpt: null, content: 'A\n\n```\ncode\n```\n\nB' })
  })

  it('builds the Google Translate proxy link', () => {
    expect(googleTranslateUrl('https://x.y/posts/a?b=1')).toBe(
      'https://translate.google.com/translate?sl=vi&tl=en&u=https%3A%2F%2Fx.y%2Fposts%2Fa%3Fb%3D1',
    )
  })
})
