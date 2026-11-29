import { createServer, type Server } from 'node:http'
import { readFileSync, writeFileSync, existsSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { app, safeStorage, shell } from 'electron'
import { OAuth2Client, CodeChallengeMethod, type Credentials } from 'google-auth-library'

export const SCOPES = [
  'https://www.googleapis.com/auth/youtube.force-ssl',
  'https://www.googleapis.com/auth/youtube.upload',
  'https://www.googleapis.com/auth/yt-analytics.readonly'
]

interface ClientConfig {
  clientId: string
  clientSecret: string
}

const secretPath = (name: string): string => join(app.getPath('userData'), `${name}.bin`)

function writeSecret(name: string, value: unknown): void {
  const json = JSON.stringify(value)
  const data = safeStorage.isEncryptionAvailable() ? safeStorage.encryptString(json) : Buffer.from(json)
  writeFileSync(secretPath(name), data, { mode: 0o600 })
}

function readSecret<T>(name: string): T | null {
  const p = secretPath(name)
  if (!existsSync(p)) return null
  try {
    const data = readFileSync(p)
    const json = safeStorage.isEncryptionAvailable() ? safeStorage.decryptString(data) : data.toString()
    return JSON.parse(json) as T
  } catch {
    return null // written by another app identity or corrupted: treat as not set
  }
}

let client: OAuth2Client | null = null

export function importClientJson(path: string): void {
  const raw = JSON.parse(readFileSync(path, 'utf8'))
  const section = raw.installed ?? raw.web
  if (!section?.client_id || !section?.client_secret) throw new Error('This file is not a Google OAuth client JSON.')
  writeSecret('google-client', { clientId: section.client_id, clientSecret: section.client_secret } satisfies ClientConfig)
  client = null
}

export function isClientConfigured(): boolean {
  return readSecret<ClientConfig>('google-client') !== null
}

export function isSignedIn(): boolean {
  return readSecret<Credentials>('google-tokens')?.refresh_token != null
}

function baseClient(redirectUri?: string): OAuth2Client {
  const cfg = readSecret<ClientConfig>('google-client')
  if (!cfg) throw new Error('Add your Google OAuth client in Settings first.')
  return new OAuth2Client({ clientId: cfg.clientId, clientSecret: cfg.clientSecret, redirectUri })
}

/** Authorized client for API calls. Persists refreshed tokens. */
export function getAuth(): OAuth2Client {
  if (client) return client
  const tokens = readSecret<Credentials>('google-tokens')
  if (!tokens?.refresh_token) throw new Error('Sign in with Google in Settings first.')
  const c = baseClient()
  c.setCredentials(tokens)
  c.on('tokens', (t) => writeSecret('google-tokens', { ...readSecret<Credentials>('google-tokens'), ...t }))
  client = c
  return c
}

export function signOut(): void {
  if (existsSync(secretPath('google-tokens'))) rmSync(secretPath('google-tokens'))
  client = null
}

/** Installed-app OAuth flow: loopback redirect + PKCE, opened in the system browser. */
export async function signIn(): Promise<void> {
  let server: Server | null = null
  try {
    const { port, codePromise } = await new Promise<{ port: number; codePromise: Promise<string> }>((resolve, reject) => {
      let onCode: (code: string) => void
      let onError: (e: Error) => void
      const codePromise = new Promise<string>((res, rej) => {
        onCode = res
        onError = rej
      })
      server = createServer((req, res) => {
        const url = new URL(req.url ?? '/', 'http://127.0.0.1')
        if (url.pathname !== '/callback') {
          res.writeHead(404).end()
          return
        }
        const code = url.searchParams.get('code')
        const error = url.searchParams.get('error')
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' })
        res.end(
          `<html><body style="font-family:-apple-system;padding:40px"><h2>${
            code ? 'Signed in. You can close this tab.' : 'Sign-in was cancelled.'
          }</h2></body></html>`
        )
        if (code) onCode(code)
        else onError(new Error(error ?? 'Sign-in failed'))
      })
      server.listen(0, '127.0.0.1', () => {
        const addr = server!.address()
        if (addr && typeof addr === 'object') resolve({ port: addr.port, codePromise })
        else reject(new Error('Could not start sign-in listener'))
      })
    })
    const redirectUri = `http://127.0.0.1:${port}/callback`
    const c = baseClient(redirectUri)
    const { codeVerifier, codeChallenge } = await c.generateCodeVerifierAsync()
    const url = c.generateAuthUrl({
      access_type: 'offline',
      prompt: 'consent',
      scope: SCOPES,
      code_challenge: codeChallenge,
      code_challenge_method: CodeChallengeMethod.S256
    })
    await shell.openExternal(url)
    const timeout = new Promise<never>((_, rej) => setTimeout(() => rej(new Error('Sign-in timed out')), 5 * 60_000))
    const code = await Promise.race([codePromise, timeout])
    const { tokens } = await c.getToken({ code, codeVerifier, redirect_uri: redirectUri })
    if (!tokens.refresh_token) throw new Error('Google did not return a refresh token. Try again.')
    writeSecret('google-tokens', tokens)
    client = null
  } finally {
    ;(server as Server | null)?.close()
  }
}
