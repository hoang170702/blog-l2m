// Runs before every route that frontend/public/_routes.json sends to Functions (the blog's pages,
// /img and /api): AI crawlers that give their own name get 403, everyone else goes on unchanged.
// A crawler that poses as a browser is not caught here.
import { isBlockedAiBot } from './_shared/ai-bots.ts'

export function onRequest(context: {
  request: Request
  next: () => Promise<Response>
}): Response | Promise<Response> {
  const { request } = context
  // robots.txt must stay readable for the crawlers it addresses, even if _routes.json is missing.
  if (new URL(request.url).pathname === '/robots.txt') return context.next()
  if (!isBlockedAiBot(request.headers.get('user-agent'))) return context.next()
  return new Response(request.method === 'HEAD' ? null : 'AI crawlers are not allowed on this site.\n', {
    status: 403,
    headers: { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store' },
  })
}
