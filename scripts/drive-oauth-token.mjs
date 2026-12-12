#!/usr/bin/env node
// One-time helper: gets a Google Drive refresh token for the owner's account (OAuth loopback flow,
// scope drive.file) and writes it to .dev.vars as GDRIVE_REFRESH_TOKEN. The token is never printed.
//
//   GDRIVE_CLIENT_ID=... GDRIVE_CLIENT_SECRET=... node scripts/drive-oauth-token.mjs
//   (or leave them in .dev.vars; the script reads them from there when the env does not set them)
//
// Run it in the repo root, open the printed URL in the browser where the owner's Google account is
// signed in, approve, and the script stores the token and exits. README, Image storage, has the steps.
import { createServer } from 'node:http'
import { randomBytes } from 'node:crypto'
import { chmodSync, existsSync, readFileSync, writeFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'

export const SCOPE = 'https://www.googleapis.com/auth/drive.file'
export const AUTH_URL = 'https://accounts.google.com/o/oauth2/v2/auth'
export const DEFAULT_TOKEN_URL = 'https://oauth2.googleapis.com/token'

/** The consent URL for a loopback redirect. `access_type=offline` asks for a refresh token. */
export function buildAuthUrl({ clientId, redirectUri, state }) {
  const url = new URL(AUTH_URL)
  url.search = new URLSearchParams({
    client_id: clientId,
    redirect_uri: redirectUri,
    response_type: 'code',
    scope: SCOPE,
    access_type: 'offline',
    prompt: 'consent',
    state,
  }).toString()
  return url.toString()
}

/** Parses KEY=VALUE lines (no quoting rules needed for these values). */
export function parseEnvFile(text) {
  const values = {}
  for (const line of text.split(/\r?\n/)) {
    const match = /^\s*([A-Z0-9_]+)\s*=\s*(.*)$/.exec(line)
    if (match) values[match[1]] = match[2]
  }
  return values
}

/** Returns the text with KEY set to value: replaces the line if present, appends it otherwise. */
export function upsertEnvLine(text, key, value) {
  const line = `${key}=${value}`
  const lines = text.split(/\r?\n/).filter((l, i, all) => !(i === all.length - 1 && l === ''))
  const index = lines.findIndex((l) => new RegExp(`^\\s*${key}\\s*=`).test(l))
  if (index === -1) lines.push(line)
  else lines[index] = line
  return lines.join('\n') + '\n'
}

async function main() {
  const file = new URL('../.dev.vars', import.meta.url)
  const path = file.pathname
  const stored = existsSync(path) ? parseEnvFile(readFileSync(path, 'utf8')) : {}
  const clientId = process.env.GDRIVE_CLIENT_ID || stored.GDRIVE_CLIENT_ID
  const clientSecret = process.env.GDRIVE_CLIENT_SECRET || stored.GDRIVE_CLIENT_SECRET
  if (!clientId || !clientSecret) {
    console.error('Set GDRIVE_CLIENT_ID and GDRIVE_CLIENT_SECRET (environment or .dev.vars) first.')
    process.exit(2)
  }
  const tokenUrl = process.env.GDRIVE_TOKEN_URL || DEFAULT_TOKEN_URL

  const state = randomBytes(16).toString('hex')
  const server = createServer()
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  const { port } = server.address()
  const redirectUri = `http://127.0.0.1:${port}/oauth2callback`

  console.log('Open this URL in the browser where the owner\'s Google account is signed in:\n')
  console.log(buildAuthUrl({ clientId, redirectUri, state }))
  console.log('\nWaiting for the approval (Ctrl+C to cancel)...')

  const code = await new Promise((resolve, reject) => {
    server.on('request', (req, res) => {
      const url = new URL(req.url ?? '/', redirectUri)
      if (url.pathname !== '/oauth2callback') {
        res.writeHead(404).end()
        return
      }
      const error = url.searchParams.get('error')
      const ok = url.searchParams.get('state') === state && url.searchParams.get('code')
      res.writeHead(ok ? 200 : 400, { 'content-type': 'text/plain; charset=utf-8' })
      res.end(ok ? 'Done. You can close this tab.' : 'Not approved or the state did not match.')
      if (ok) resolve(url.searchParams.get('code'))
      else reject(new Error(error ?? 'state mismatch or no code'))
    })
  }).finally(() => server.close())

  const response = await fetch(tokenUrl, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      code,
      client_id: clientId,
      client_secret: clientSecret,
      redirect_uri: redirectUri,
      grant_type: 'authorization_code',
    }),
  })
  const body = await response.json().catch(() => ({}))
  if (!response.ok || typeof body.refresh_token !== 'string') {
    console.error(`Google did not return a refresh token (status ${response.status}). Revoke the app at myaccount.google.com/permissions and try again.`)
    process.exit(1)
  }

  const current = existsSync(path) ? readFileSync(path, 'utf8') : ''
  writeFileSync(path, upsertEnvLine(current, 'GDRIVE_REFRESH_TOKEN', body.refresh_token), { mode: 0o600 })
  chmodSync(path, 0o600)
  console.log('Saved GDRIVE_REFRESH_TOKEN to .dev.vars (the value is not printed).')
  console.log('Next: set GDRIVE_FOLDER_ID in .dev.vars to the id of a Drive folder, and the same four GDRIVE_* names in Cloudflare Pages.')
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  main().catch((error) => {
    console.error(error instanceof Error ? error.message : error)
    process.exit(1)
  })
}
