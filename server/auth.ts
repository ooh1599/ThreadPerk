import { createHash, randomBytes } from 'node:crypto'
import { getAddress } from 'viem'
import { createSiweMessage, parseSiweMessage } from 'viem/siwe'
import { chainId, isAllowedOrigin } from './config'
import { publicClient } from './chain'
import { sql } from './db'

export class HttpError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message)
  }
}

const NONCE_TTL_MS = 5 * 60 * 1000
const SESSION_TTL_MS = 12 * 60 * 60 * 1000
const MAX_MESSAGE_LIFETIME_MS = 15 * 60 * 1000

export interface Session {
  address: `0x${string}`
  chainId: number
}

const sha = (value: string) => createHash('sha256').update(value).digest('hex')

export async function issueNonce(): Promise<{ nonce: string; expiresAt: string }> {
  const nonce = randomBytes(16).toString('hex')
  const expiresAt = new Date(Date.now() + NONCE_TTL_MS)
  await sql`INSERT INTO auth_nonces (nonce, expires_at) VALUES (${nonce}, ${expiresAt})`
  await sql`DELETE FROM auth_nonces WHERE expires_at < now() - interval '1 hour'`
  return { nonce, expiresAt: expiresAt.toISOString() }
}

/** Verifies a Sign-In with Ethereum (EIP-4361) message and opens a session bound to that wallet and chain. */
export async function verifySignIn(
  req: Request,
  message: string,
  signature: `0x${string}`,
): Promise<{ token: string; address: `0x${string}`; chainId: number; expiresAt: string }> {
  const origin = req.headers.get('origin')
  if (!isAllowedOrigin(origin)) throw new HttpError(403, 'Sign-in is not allowed from this site.')

  const parsed = parseSiweMessage(message)
  const { address, nonce, domain, uri, issuedAt, expirationTime } = parsed
  if (!address || !nonce || !domain || !uri || !issuedAt || !expirationTime || parsed.version !== '1' || !parsed.chainId) {
    throw new HttpError(400, 'The sign-in message is incomplete.')
  }
  let parsedUri: URL
  let parsedOrigin: URL
  try {
    parsedUri = new URL(uri)
    parsedOrigin = new URL(origin)
  } catch {
    throw new HttpError(400, 'The sign-in message contains an invalid URI.')
  }
  if (parsedUri.origin !== origin || domain !== parsedOrigin.host) {
    throw new HttpError(401, 'The sign-in message was made for a different site.')
  }
  if (parsed.chainId !== chainId) throw new HttpError(401, 'The sign-in message names the wrong network.')

  const now = Date.now()
  if (expirationTime.getTime() <= now) throw new HttpError(401, 'The sign-in message has expired. Sign in again.')
  if (parsed.notBefore && parsed.notBefore.getTime() > now) throw new HttpError(401, 'The sign-in message is not valid yet.')
  if (issuedAt.getTime() > now + 60_000 || now - issuedAt.getTime() > MAX_MESSAGE_LIFETIME_MS) {
    throw new HttpError(401, 'The sign-in message is not fresh. Sign in again.')
  }
  if (expirationTime.getTime() - issuedAt.getTime() > MAX_MESSAGE_LIFETIME_MS) {
    throw new HttpError(401, 'The sign-in message lasts too long.')
  }
  // Only the canonical serialization is accepted, so the parsed fields are what was signed.
  if (createSiweMessage(parsed as Parameters<typeof createSiweMessage>[0]) !== message) {
    throw new HttpError(400, 'The sign-in message is not in the standard format.')
  }

  // One-time nonce: consumed atomically before the signature check so it can never be replayed.
  const consumed = await sql`UPDATE auth_nonces SET used = true
    WHERE nonce = ${nonce} AND used = false AND expires_at > now() RETURNING nonce`
  if (consumed.length === 0) throw new HttpError(401, 'This sign-in request was already used or expired. Sign in again.')

  const valid = await publicClient.verifyMessage({ address, message, signature }).catch(() => false)
  if (!valid) throw new HttpError(401, 'The wallet signature could not be verified.')

  const token = randomBytes(32).toString('hex')
  const expiresAt = new Date(now + SESSION_TTL_MS)
  const lower = address.toLowerCase()
  await sql`INSERT INTO sessions (token_hash, address, chain_id, expires_at) VALUES (${sha(token)}, ${lower}, ${chainId}, ${expiresAt})`
  await sql`DELETE FROM sessions WHERE expires_at < now()`
  return { token, address: getAddress(address), chainId, expiresAt: expiresAt.toISOString() }
}

export async function sessionFrom(req: Request): Promise<Session | null> {
  const header = req.headers.get('authorization')
  if (!header?.startsWith('Bearer ')) return null
  const rows = await sql`SELECT address, chain_id FROM sessions WHERE token_hash = ${sha(header.slice(7))} AND expires_at > now()`
  const row = rows[0] as { address: string; chain_id: number } | undefined
  if (!row || row.chain_id !== chainId) return null
  return { address: getAddress(row.address), chainId: row.chain_id }
}

export async function requireSession(req: Request): Promise<Session> {
  const session = await sessionFrom(req)
  if (!session) throw new HttpError(401, 'Sign in with your wallet to continue.')
  return session
}

export async function endSession(req: Request): Promise<void> {
  const header = req.headers.get('authorization')
  if (header?.startsWith('Bearer ')) await sql`DELETE FROM sessions WHERE token_hash = ${sha(header.slice(7))}`
}

const hits = new Map<string, number[]>()
const MAX_RATE_KEYS = 5000

/** Bounded in-memory sliding-window limiter for write and auth routes. */
export function rateLimit(key: string, max: number, windowMs = 60_000): void {
  const now = Date.now()
  if (hits.size >= MAX_RATE_KEYS && !hits.has(key)) {
    for (const [k, times] of hits) {
      if (times.every((t) => now - t >= windowMs)) hits.delete(k)
    }
    if (hits.size >= MAX_RATE_KEYS) {
      const oldest = hits.keys().next().value
      if (oldest) hits.delete(oldest)
    }
  }
  const recent = (hits.get(key) ?? []).filter((t) => now - t < windowMs)
  if (recent.length >= max) throw new HttpError(429, 'Too many requests. Wait a moment and try again.')
  recent.push(now)
  hits.set(key, recent)
}
