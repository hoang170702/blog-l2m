import { writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig, loadEnv, type Plugin } from 'vite'
import { robotsTxt } from '../functions/_shared/ai-bots.ts'

/**
 * Production-only hardening for Cloudflare Pages: a CSP limited to this site and the Supabase
 * project, sent both as a meta tag and, with `frame-ancestors` (which a meta tag cannot carry),
 * as a header through `dist/_headers`. The board game export under /blog-l2m/board-game/ keeps
 * no CSP (its Next.js pages use inline scripts) but gets the same anti-framing header. Deep links
 * need no 404.html: without a top-level 404.html, Cloudflare Pages serves index.html for unknown
 * paths. Dev mode is left alone because the React refresh runtime injects an inline script. It
 * also links the RSS feed and writes robots.txt (which turns AI crawlers away, see
 * functions/_shared/ai-bots.ts) pointing at the sitemap; feed and sitemap are served by the `feed`
 * Edge Function (supabase/functions/feed).
 */
function staticHosting(supabaseUrl: string): Plugin {
  let outDir = 'dist'
  const feedUrl = `${supabaseUrl}/functions/v1/feed`
  const csp = [
    "default-src 'self'",
    "script-src 'self'",
    "style-src 'self' 'unsafe-inline'",
    `img-src 'self' data: blob: https: ${supabaseUrl}`,
    // Realtime uses wss://; Safari does not let an https:// source cover WebSockets.
    `connect-src 'self' ${supabaseUrl} ${supabaseUrl.replace(/^http/, 'ws')}`,
    "font-src 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
  ].join('; ')

  return {
    name: 'static-hosting',
    apply: 'build',
    configResolved(config) {
      outDir = resolve(config.root, config.build.outDir)
    },
    transformIndexHtml: () => [
      {
        tag: 'meta',
        attrs: { 'http-equiv': 'Content-Security-Policy', content: csp },
        injectTo: 'head-prepend',
      },
      {
        tag: 'link',
        attrs: {
          rel: 'alternate',
          type: 'application/rss+xml',
          title: 'L2M Blog',
          href: `${feedUrl}/rss.xml`,
        },
        injectTo: 'head',
      },
    ],
    closeBundle() {
      writeFileSync(
        resolve(outDir, '_headers'),
        [
          '/*',
          `  Content-Security-Policy: ${csp}; frame-ancestors 'self'`,
          '  X-Frame-Options: SAMEORIGIN',
          '/blog-l2m/board-game/*',
          '  ! Content-Security-Policy',
          '',
        ].join('\n'),
      )
      writeFileSync(resolve(outDir, 'robots.txt'), robotsTxt(`${feedUrl}/sitemap.xml`))
    },
  }
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd())
  return {
    // Served from the site root on Cloudflare Pages; VITE_BASE_PATH sets a prefix for other hosts.
    base: env.VITE_BASE_PATH || '/',
    plugins: [react(), tailwindcss(), staticHosting(env.VITE_SUPABASE_URL ?? '')],
    build: {
      // Fonts stay separate files: an inlined data: font is blocked by the CSP's font-src 'self'
      // (one Plus Jakarta Sans subset was inlined and logged a CSP error on every page).
      assetsInlineLimit: (file: string) => (/\.woff2?$/.test(file) ? false : undefined),
    },
  }
})
