#!/usr/bin/env node
// Copies the board game's static export into frontend/public/<base> (default
// frontend/public/blog-l2m/board-game), so the blog serves it at <base>. The output is generated: do not edit it by hand.
//
//   node scripts/sync-board-game.mjs --source <board-game checkout> [--base /blog-l2m/board-game] [--home <url>] [--skip-install]
//
// The source tree must be clean, so the copied files match a commit. The export uses absolute,
// base-prefixed URLs, so it is built for the exact base it will be served under.
// --home is the blog's home page, passed to the export as NEXT_PUBLIC_HOME_URL so the game can link
// back. Default: the base minus its last path segment, with a trailing slash (/blog-l2m/board-game → /blog-l2m/).

import { spawnSync } from 'node:child_process'
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join, relative, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const PUBLIC_DIR = resolve(here, '..', 'frontend', 'public')
const DEFAULT_BASE = '/blog-l2m/board-game'

/** The blog home for a board game base: drop the last path segment, keep a trailing slash. */
export function defaultHome(base) {
  return base.slice(0, base.lastIndexOf('/') + 1)
}

function fail(message) {
  console.error(`sync-board-game: ${message}`)
  process.exit(1)
}

function parseArgs(argv) {
  const options = { source: undefined, base: DEFAULT_BASE, home: undefined, skipInstall: false }
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]
    if (arg === '--source') {
      options.source = argv[++i]
      if (!options.source) fail('--source needs a path')
    } else if (arg === '--base') {
      options.base = argv[++i]
      if (!options.base) fail('--base needs a path')
    } else if (arg === '--home') {
      options.home = argv[++i]
      if (!options.home) fail('--home needs a URL or path')
    } else if (arg === '--skip-install') {
      options.skipInstall = true
    } else {
      fail(`unknown argument: ${arg}`)
    }
  }
  if (!options.source) fail('missing --source <board-game checkout>')
  if (!/^\/[^\s]*[^/\s]$/.test(options.base)) fail(`--base must start with "/" and must not end with "/": ${options.base}`)
  options.home = options.home === undefined ? defaultHome(options.base) : normalizeHome(options.home)
  return options
}

/** Accepts an absolute http(s) URL or an absolute path; always ends with "/". */
function normalizeHome(value) {
  if (!/^(https?:\/\/\S+|\/\S*)$/.test(value)) fail(`--home must be an http(s) URL or an absolute path: ${value}`)
  return value.endsWith('/') ? value : `${value}/`
}

function run(command, args, options) {
  const result = spawnSync(command, args, { stdio: 'inherit', shell: process.platform === 'win32', ...options })
  if (result.error) fail(`${command} ${args.join(' ')} failed to start: ${result.error.message}`)
  if (result.status !== 0) fail(`${command} ${args.join(' ')} exited with ${result.status}`)
}

function git(source, args) {
  const result = spawnSync('git', ['-C', source, ...args], { encoding: 'utf8' })
  if (result.error) fail(`git failed to start: ${result.error.message}`)
  if (result.status !== 0) fail(`git ${args.join(' ')} failed in ${source}: ${result.stderr.trim()}`)
  return result.stdout.trim()
}

function main() {
  const options = parseArgs(process.argv.slice(2))
  // The export's URLs carry the base, so the files must be served from that same path.
  const DEST = join(PUBLIC_DIR, options.base)
  // The folder is deleted and replaced below, so it must be a subfolder of public/ and nothing else.
  if (relative(PUBLIC_DIR, DEST).split(sep).includes('..') || DEST === PUBLIC_DIR) fail(`--base must stay inside frontend/public: ${options.base}`)
  const source = resolve(options.source)
  if (!existsSync(join(source, 'package.json')) || !existsSync(join(source, 'next.config.ts'))) {
    fail(`not a board game checkout (no package.json / next.config.ts): ${source}`)
  }
  const dirty = git(source, ['status', '--porcelain'])
  if (dirty) fail(`the board game tree has uncommitted changes; commit or stash them first:\n${dirty}`)
  const commit = git(source, ['rev-parse', 'HEAD'])
  console.log(`source: ${source} at ${commit}`)
  console.log(`base:   ${options.base}`)
  console.log(`home:   ${options.home}`)

  for (const name of ['NEXT_PUBLIC_SUPABASE_URL', 'NEXT_PUBLIC_SUPABASE_ANON_KEY']) {
    console.log(`${name}: ${process.env[name] ? 'set' : 'not set'}`)
  }

  const env = {
    ...process.env,
    BASE_PATH: options.base,
    NEXT_PUBLIC_BASE_PATH: options.base,
    NEXT_PUBLIC_HOME_URL: options.home,
  }
  // --ignore-scripts: the checkout's install lifecycle scripts do not run; only the locked packages are installed.
  if (!options.skipInstall) run('npm', ['ci', '--ignore-scripts'], { cwd: source, env })
  run('npm', ['run', 'export'], { cwd: source, env })

  const out = join(source, 'out')
  const index = join(out, 'index.html')
  if (!existsSync(index)) fail(`export produced no index.html in ${out}`)
  if (!readFileSync(index, 'utf8').includes(`${options.base}/_next/`)) {
    fail(`exported index.html does not reference ${options.base}/_next/; was the export built for this base?`)
  }

  rmSync(DEST, { recursive: true, force: true })
  mkdirSync(dirname(DEST), { recursive: true })
  cpSync(out, DEST, { recursive: true })
  // The export does not use the service worker; leave it out so no stale cache can be registered.
  rmSync(join(DEST, 'sw.js'), { force: true })

  writeFileSync(
    join(DEST, 'VERSION.txt'),
    `board-game source commit: ${commit}\nbase path: ${options.base}\nhome: ${options.home}\nsynced: ${new Date().toISOString()}\n`,
  )
  console.log(`synced to ${DEST}`)
}

main()
