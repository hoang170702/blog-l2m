import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { onRequest } from '../../functions/_middleware.ts'
import { BLOCKED_AI_BOTS, isBlockedAiBot, robotsTxt } from '../../functions/_shared/ai-bots.ts'

const BLOCKED = [
  'Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko); compatible; GPTBot/1.4; +https://openai.com/gptbot',
  'Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; ClaudeBot/1.0; +claudebot@anthropic.com)',
  'CCBot/2.0 (https://commoncrawl.org/faq/)',
  'meta-externalagent/1.1',
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36; compatible; OAI-SearchBot/1.4; +https://openai.com/searchbot',
  'Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; PerplexityBot/1.0; +https://perplexity.ai/perplexitybot)',
  'mozilla/5.0 (compatible; BYTESPIDER)',
]

const ALLOWED = [
  // Readers, including in-app browsers.
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36',
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1',
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 [FBAN/FBIOS;FBAV/490.0.0;FBDV/iPhone15,2]',
  'Mozilla/5.0 (Linux; Android 14; SM-S918B) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/130.0.0.0 Mobile Safari/537.36 musical_ly BytedanceWebview/d8a21c6',
  'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/130.0.0.0 Mobile Safari/537.36 Zalo android/24110100',
  // Search engines.
  'Mozilla/5.0 (Linux; Android 6.0.1; Nexus 5X Build/MMB29P) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Mobile Safari/537.36 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)',
  'Googlebot-Image/1.0',
  'Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; bingbot/2.0; +http://www.bing.com/bingbot.htm) Chrome/116.0.1938.76 Safari/537.36',
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Safari/605.1.15 (Applebot/0.1; +http://www.apple.com/go/applebot)',
  // Link previews.
  'facebookexternalhit/1.1 (+http://www.facebook.com/externalhit_uatext.php)',
  'facebookexternalhit/1.1 Facebot Twitterbot/1.0',
  'TelegramBot (like TwitterBot)',
  // A person asked an assistant to open the page.
  'Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko); compatible; ChatGPT-User/1.0; +https://openai.com/bot',
  'Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; Claude-User/1.0; +claude-user@anthropic.com)',
]

async function visit(userAgent: string | null, path = '/', method = 'GET') {
  let passed = 0
  const headers: Record<string, string> = userAgent === null ? {} : { 'user-agent': userAgent }
  const response = await onRequest({
    request: new Request(`https://blog.test${path}`, { headers, method }),
    next: async () => {
      passed++
      return new Response('page')
    },
  })
  return { response, passed }
}

describe('AI crawler block', () => {
  it('answers 403 to crawlers that give their own name, without running the route', async () => {
    for (const ua of [...BLOCKED, ...BLOCKED_AI_BOTS]) {
      const { response, passed } = await visit(ua, '/posts/bai-viet')
      assert.equal(response.status, 403, ua)
      assert.equal(response.headers.get('cache-control'), 'no-store')
      assert.equal(passed, 0, ua)
    }
  })

  it('lets readers, search engines, link previews and assistants opening a link through', async () => {
    for (const ua of ALLOWED) {
      const { response, passed } = await visit(ua, '/posts/bai-viet')
      assert.equal(response.status, 200, ua)
      assert.equal(passed, 1, ua)
    }
  })

  it('does not block a request without a User-Agent', async () => {
    assert.equal(isBlockedAiBot(null), false)
    assert.equal(isBlockedAiBot(''), false)
    assert.equal((await visit(null)).passed, 1)
  })

  it('sends no body with a refused HEAD', async () => {
    const { response } = await visit('GPTBot', '/', 'HEAD')
    assert.equal(response.status, 403)
    assert.equal(await response.text(), '')
  })

  it('keeps robots.txt readable for blocked crawlers', async () => {
    assert.equal((await visit('GPTBot', '/robots.txt')).passed, 1)
    assert.equal((await visit('GPTBot', '/posts/robots.txt')).passed, 0)
  })
})

describe('robots.txt', () => {
  const groups = robotsTxt('https://x.test/sitemap.xml')
    .split('\n\n')
    .map((block) => block.trim().split('\n'))

  it('keeps the general group and the sitemap', () => {
    assert.deepEqual(groups[0], ['User-agent: *', 'Disallow: /dashboard', 'Disallow: /write'])
    assert.deepEqual(groups.at(-1), ['Sitemap: https://x.test/sitemap.xml'])
  })

  it('closes the whole site to every blocked crawler and training token, and to no search engine', () => {
    const group = groups[1]
    assert.equal(group.at(-1), 'Disallow: /')
    const names = group.slice(0, -1).map((line) => line.replace('User-agent: ', ''))
    assert.deepEqual(names, [...BLOCKED_AI_BOTS, 'Google-Extended', 'Applebot-Extended'])
    for (const name of ['Googlebot', 'bingbot', 'Applebot', 'facebookexternalhit'])
      assert.equal(names.includes(name), false, name)
  })
})

describe('_routes.json', () => {
  const routes = JSON.parse(
    readFileSync(new URL('../../frontend/public/_routes.json', import.meta.url), 'utf8'),
  ) as { include: string[]; exclude: string[] }
  const runsFunctions = (path: string) =>
    !routes.exclude.some((rule) =>
      rule.endsWith('/*') ? path.startsWith(rule.slice(0, -1)) : path === rule,
    )

  it('runs the block on pages, images and the API, not on static files or the games', () => {
    assert.deepEqual(routes.include, ['/*'])
    for (const path of ['/', '/posts/a', '/u/1', '/search', '/img/a/b.webp', '/api/images/upload'])
      assert.equal(runsFunctions(path), true, path)
    for (const path of ['/robots.txt', '/assets/index-abc.js', '/blog-l2m/', '/blog-l2m/board-game/'])
      assert.equal(runsFunctions(path), false, path)
  })
})
