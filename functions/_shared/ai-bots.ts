// The AI crawlers this site turns away, in one list used twice: robots.txt (written by
// frontend/vite.config.ts) asks them not to crawl, and functions/_middleware.ts answers 403 to the
// ones that come anyway under their own name. Names come from each vendor's documentation
// (checked 2026-12-23); Bytespider, Diffbot and FacebookBot publish none we could read, so those
// come from public crawler lists.
//
// Left alone on purpose:
// - search engines: Googlebot, bingbot, Applebot;
// - link previews: facebookexternalhit, Twitterbot, TelegramBot, Slackbot, …;
// - fetches a person asked an assistant for: ChatGPT-User, Claude-User, Perplexity-User, ….

/** Collect pages for model training or for datasets resold for it. */
const TRAINING_CRAWLERS = [
  'GPTBot',
  'ClaudeBot',
  'CCBot',
  'Bytespider',
  'Amazonbot',
  'meta-externalagent',
  'FacebookBot',
  'MistralAI-Training',
  'Google-CloudVertexBot',
  'Diffbot',
] as const

/** Index pages for AI answers. Remove a name here to let that assistant find and cite the blog. */
const AI_SEARCH_CRAWLERS = [
  'OAI-SearchBot',
  'Claude-SearchBot',
  'PerplexityBot',
  'meta-webindexer',
  'Amzn-SearchBot',
  'MistralAI-Index',
  'ExaSearchBot',
] as const

export const BLOCKED_AI_BOTS: readonly string[] = [...TRAINING_CRAWLERS, ...AI_SEARCH_CRAWLERS]

/**
 * robots.txt tokens with no user agent of their own: the pages are fetched by Googlebot and
 * Applebot, and the token only says "not for AI training". Neither affects search listing.
 */
export const ROBOTS_ONLY_TOKENS: readonly string[] = ['Google-Extended', 'Applebot-Extended']

const BLOCKED_LOWERCASE = BLOCKED_AI_BOTS.map((name) => name.toLowerCase())

/** True when the User-Agent names a blocked crawler. A missing User-Agent is not blocked. */
export function isBlockedAiBot(userAgent: string | null): boolean {
  if (!userAgent) return false
  const value = userAgent.toLowerCase()
  return BLOCKED_LOWERCASE.some((name) => value.includes(name))
}

/** The whole robots.txt: everyone keeps out of the private pages, AI crawlers out of everything. */
export function robotsTxt(sitemapUrl: string): string {
  return [
    'User-agent: *',
    'Disallow: /dashboard',
    'Disallow: /write',
    '',
    ...[...BLOCKED_AI_BOTS, ...ROBOTS_ONLY_TOKENS].map((name) => `User-agent: ${name}`),
    'Disallow: /',
    '',
    `Sitemap: ${sitemapUrl}`,
    '',
  ].join('\n')
}
