import { test } from 'node:test'
import assert from 'node:assert/strict'
import { buildAuthUrl, parseEnvFile, upsertEnvLine } from './drive-oauth-token.mjs'

test('the consent URL asks for drive.file with offline access and the loopback redirect', () => {
  const url = new URL(buildAuthUrl({ clientId: 'c.apps', redirectUri: 'http://127.0.0.1:5555/oauth2callback', state: 's1' }))
  assert.equal(url.origin + url.pathname, 'https://accounts.google.com/o/oauth2/v2/auth')
  assert.equal(url.searchParams.get('scope'), 'https://www.googleapis.com/auth/drive.file')
  assert.equal(url.searchParams.get('access_type'), 'offline')
  assert.equal(url.searchParams.get('prompt'), 'consent')
  assert.equal(url.searchParams.get('redirect_uri'), 'http://127.0.0.1:5555/oauth2callback')
  assert.equal(url.searchParams.get('state'), 's1')
})

test('upsertEnvLine replaces an existing key in place and appends a missing one', () => {
  const before = 'SUPABASE_URL=http://127.0.0.1:54321\nGDRIVE_REFRESH_TOKEN=old\nGDRIVE_FOLDER_ID=f\n'
  const after = upsertEnvLine(before, 'GDRIVE_REFRESH_TOKEN', 'new')
  assert.equal(after, 'SUPABASE_URL=http://127.0.0.1:54321\nGDRIVE_REFRESH_TOKEN=new\nGDRIVE_FOLDER_ID=f\n')
  assert.equal(upsertEnvLine('A=1\n', 'B', 'x'), 'A=1\nB=x\n')
  assert.deepEqual(parseEnvFile(after).GDRIVE_REFRESH_TOKEN, 'new')
})
