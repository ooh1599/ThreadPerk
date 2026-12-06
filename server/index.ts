/**
 * ThreadPerk backend. Run with `bun run server`.
 * Routes are served under `/api/*` (the Vite dev proxy strips the prefix, so both forms work).
 */
import { existsSync } from 'node:fs'
import { join, resolve, sep } from 'node:path'
import { endSession, HttpError, issueNonce, rateLimit, requireSession, sessionFrom, verifySignIn } from './auth'
import { factoryAddress, reconcileAllOpen } from './chain'
import { chainId, MIN_DEADLINE_SECONDS, network, networkKey, PORT } from './config'
import { migrate } from './db'
import {
  discardDraft,
  getThread,
  listQuestions,
  myDrafts,
  postAnswer,
  postComment,
  prepareFund,
  recordTx,
  saveDraft,
  syncQuestion,
} from './questions'

await migrate()

const MAX_BODY_BYTES = 256 * 1024 // 256 KB
const SECURITY_HEADERS: Record<string, string> = {
  'x-content-type-options': 'nosniff',
  'x-frame-options': 'DENY',
  'referrer-policy': 'strict-origin-when-cross-origin',
  'permissions-policy': 'camera=(), microphone=(), geolocation=()',
}

const json = (data: unknown, status = 200) =>
  Response.json(data, { status, headers: { 'cache-control': 'no-store', ...SECURITY_HEADERS } })

function clientKey(req: Request): string {
  const fwd = req.headers.get('x-forwarded-for')?.split(',')[0]?.trim()
  const real = req.headers.get('x-real-ip')?.trim()
  return fwd || real || 'unknown'
}

async function readBody(req: Request): Promise<Record<string, unknown>> {
  const declared = Number(req.headers.get('content-length') ?? '0')
  if (Number.isFinite(declared) && declared > MAX_BODY_BYTES) {
    throw new HttpError(413, 'Request body is too large.')
  }
  const raw = await req.text()
  if (Buffer.byteLength(raw, 'utf8') > MAX_BODY_BYTES) {
    throw new HttpError(413, 'Request body is too large.')
  }
  try {
    const body = JSON.parse(raw || '{}')
    return body && typeof body === 'object' && !Array.isArray(body) ? (body as Record<string, unknown>) : {}
  } catch {
    throw new HttpError(400, 'The request body must be JSON.')
  }
}

const syncedAt = new Map<string, number>()
const MAX_SYNC_ENTRIES = 2000

function touchSync(id: string): boolean {
  const now = Date.now()
  const last = syncedAt.get(id) ?? 0
  if (now - last < 1500) return false
  if (syncedAt.size >= MAX_SYNC_ENTRIES) {
    for (const [k, t] of syncedAt) {
      if (now - t > 60_000) syncedAt.delete(k)
    }
    if (syncedAt.size >= MAX_SYNC_ENTRIES) {
      const oldest = syncedAt.keys().next().value
      if (oldest) syncedAt.delete(oldest)
    }
  }
  syncedAt.set(id, now)
  return true
}

async function route(req: Request, url: URL): Promise<Response> {
  const path = url.pathname.replace(/^\/api(?=\/|$)/, '') || '/'
  const method = req.method
  const ip = clientKey(req)
  let m: RegExpMatchArray | null

  if (method === 'GET' && path === '/health') return json({ ok: true, network: networkKey })
  if (method === 'GET' && path === '/config') {
    return json({
      network: networkKey,
      label: network.label,
      chainId,
      factory: factoryAddress,
      explorerBase: network.explorerBase,
      minDeadlineSeconds: MIN_DEADLINE_SECONDS,
    })
  }

  if (method === 'POST' && path === '/auth/nonce') {
    rateLimit(`nonce:${ip}`, 30)
    return json(await issueNonce())
  }
  if (method === 'POST' && path === '/auth/verify') {
    rateLimit(`verify:${ip}`, 20)
    const body = await readBody(req)
    if (typeof body.message !== 'string' || typeof body.signature !== 'string') throw new HttpError(400, 'Message and signature are required.')
    return json(await verifySignIn(req, body.message, body.signature as `0x${string}`))
  }
  if (method === 'GET' && path === '/auth/me') {
    const session = await sessionFrom(req)
    return json({ session })
  }
  if (method === 'POST' && path === '/auth/logout') {
    await endSession(req)
    return json({ ok: true })
  }

  if (method === 'GET' && path === '/questions') return json(await listQuestions(url.searchParams))
  if (method === 'GET' && path === '/me/drafts') return json(await myDrafts(await requireSession(req)))

  if (method === 'POST' && path === '/questions') {
    const session = await requireSession(req)
    rateLimit(`write:${session.address}`, 30)
    return json(await saveDraft(session, await readBody(req)), 201)
  }

  if ((m = path.match(/^\/questions\/([^/]+)$/))) {
    const id = m[1]!
    if (method === 'GET') return json(await getThread(id, await sessionFrom(req)))
    const session = await requireSession(req)
    rateLimit(`write:${session.address}`, 30)
    if (method === 'PUT') return json(await saveDraft(session, await readBody(req), id))
    if (method === 'DELETE') return json(await discardDraft(session, id))
  }

  if ((m = path.match(/^\/questions\/([^/]+)\/(prepare-fund|tx|answers|comments|sync)$/)) && method === 'POST') {
    const id = m[1]!
    const action = m[2]!
    if (action === 'sync') {
      rateLimit(`sync:${ip}`, 30)
      if (!touchSync(id)) return json(await getThread(id, await sessionFrom(req)).then((t) => ({ question: t.question })))
      return json(await syncQuestion(id))
    }
    const session = await requireSession(req)
    rateLimit(`write:${session.address}`, 30)
    const body = await readBody(req)
    if (action === 'prepare-fund') return json(await prepareFund(session, id))
    if (action === 'tx') return json(await recordTx(session, id, body))
    if (action === 'answers') return json(await postAnswer(session, id, body), 201)
    if (action === 'comments') return json(await postComment(session, id, body), 201)
  }

  throw new HttpError(404, 'Not found.')
}

const distDir = resolve(join(import.meta.dir, '..', 'dist'))

function safeStaticPath(pathname: string): string | null {
  if (pathname.includes('\0')) return null
  let decoded: string
  try {
    decoded = decodeURIComponent(pathname)
  } catch {
    return null
  }
  if (decoded.includes('\0')) return null
  const candidate = resolve(distDir, '.' + decoded)
  if (candidate !== distDir && !candidate.startsWith(distDir + sep)) return null
  return candidate
}

Bun.serve({
  port: PORT,
  async fetch(req) {
    const url = new URL(req.url)
    try {
      return await route(req, url)
    } catch (error) {
      const isStatic =
        error instanceof HttpError &&
        error.status === 404 &&
        error.message === 'Not found.' &&
        req.method === 'GET' &&
        !url.pathname.startsWith('/api/') &&
        existsSync(distDir)
      if (!isStatic) {
        if (error instanceof HttpError) return json({ error: error.message }, error.status)
        console.error('[server]', error)
        return json({ error: 'Something went wrong on our side. Please try again.' }, 500)
      }
    }
    // Production: serve the built app safely within distDir and fall back to index.html for client-side routes.
    const resolvedPath = safeStaticPath(url.pathname)
    if (resolvedPath && url.pathname !== '/') {
      const file = Bun.file(resolvedPath)
      if (await file.exists()) return new Response(file, { headers: SECURITY_HEADERS })
    }
    return new Response(Bun.file(join(distDir, 'index.html')), { headers: SECURITY_HEADERS })
  },
})

setInterval(() => void reconcileAllOpen().catch((e) => console.warn('[poll]', (e as Error).message)), 15_000)
console.log(`[threadperk] ${network.label} API on :${PORT} (factory ${factoryAddress ?? 'not deployed'})`)
