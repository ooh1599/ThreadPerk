/**
 * ThreadPerk backend. Run with `bun run server`.
 * Routes are served under `/api/*` (the Vite dev proxy strips the prefix, so both forms work).
 */
import { existsSync } from 'node:fs'
import { join } from 'node:path'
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

const json = (data: unknown, status = 200) => Response.json(data, { status, headers: { 'cache-control': 'no-store' } })

async function readBody(req: Request): Promise<Record<string, unknown>> {
  try {
    const body = await req.json()
    return body && typeof body === 'object' ? (body as Record<string, unknown>) : {}
  } catch {
    throw new HttpError(400, 'The request body must be JSON.')
  }
}

const syncedAt = new Map<string, number>()

async function route(req: Request, url: URL): Promise<Response> {
  const path = url.pathname.replace(/^\/api(?=\/|$)/, '') || '/'
  const method = req.method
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
    rateLimit('nonce', 120)
    return json(await issueNonce())
  }
  if (method === 'POST' && path === '/auth/verify') {
    rateLimit('verify', 60)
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
      const last = syncedAt.get(id) ?? 0
      if (Date.now() - last < 1500) return json(await getThread(id, await sessionFrom(req)).then((t) => ({ question: t.question })))
      syncedAt.set(id, Date.now())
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

const distDir = join(import.meta.dir, '..', 'dist')

Bun.serve({
  port: PORT,
  async fetch(req) {
    const url = new URL(req.url)
    try {
      return await route(req, url)
    } catch (error) {
      const isStatic = error instanceof HttpError && error.status === 404 && error.message === 'Not found.' && req.method === 'GET' && existsSync(distDir)
      if (!isStatic) {
        if (error instanceof HttpError) return json({ error: error.message }, error.status)
        console.error('[server]', error)
        return json({ error: 'Something went wrong on our side. Please try again.' }, 500)
      }
    }
    // Production: serve the built app and fall back to index.html for client-side routes.
    const file = Bun.file(join(distDir, url.pathname))
    if (url.pathname !== '/' && (await file.exists())) return new Response(file)
    return new Response(Bun.file(join(distDir, 'index.html')))
  },
})

setInterval(() => void reconcileAllOpen().catch((e) => console.warn('[poll]', (e as Error).message)), 15_000)
console.log(`[threadperk] ${network.label} API on :${PORT} (factory ${factoryAddress ?? 'not deployed'})`)
