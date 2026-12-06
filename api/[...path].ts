import type { IncomingMessage, ServerResponse } from 'node:http'

const SECURITY_HEADERS: Record<string, string> = {
  'content-type': 'application/json; charset=utf-8',
  'cache-control': 'no-store',
  'x-content-type-options': 'nosniff',
  'x-frame-options': 'DENY',
  'referrer-policy': 'strict-origin-when-cross-origin',
}

function sendJson(res: ServerResponse, status: number, body: unknown) {
  res.writeHead(status, SECURITY_HEADERS)
  res.end(JSON.stringify(body))
}

export default async function handler(req: IncomingMessage, res: ServerResponse) {
  const url = new URL(req.url ?? '/', 'https://threadperk.vercel.app')
  const path = url.pathname.replace(/^\/api(?=\/|$)/, '') || '/'
  const method = req.method ?? 'GET'
  const network = process.env.VITE_THREADPERK_NETWORK === 'testnet' ? 'testnet' : 'mainnet'

  // Optional proxy to an external ThreadPerk Bun/Postgres backend if configured.
  const upstream = process.env.THREADPERK_API_UPSTREAM?.replace(/\/+$/, '')
  if (upstream) {
    try {
      const headers: Record<string, string> = {}
      for (const key of ['authorization', 'content-type', 'origin']) {
        const val = req.headers[key]
        if (typeof val === 'string') headers[key] = val
      }
      const chunks: Buffer[] = []
      if (method !== 'GET' && method !== 'HEAD') {
        for await (const chunk of req) chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk))
      }
      const upstreamRes = await fetch(`${upstream}${url.pathname}${url.search}`, {
        method,
        headers,
        body: chunks.length > 0 ? Buffer.concat(chunks) : undefined,
      })
      const text = await upstreamRes.text()
      res.writeHead(upstreamRes.status, {
        ...SECURITY_HEADERS,
        'content-type': upstreamRes.headers.get('content-type') ?? 'application/json; charset=utf-8',
      })
      res.end(text)
      return
    } catch {
      return sendJson(res, 502, { error: 'Could not reach the ThreadPerk backend server.' })
    }
  }

  if (method === 'GET' && path === '/health') {
    return sendJson(res, 200, { ok: true, network, backendConnected: false })
  }
  if (method === 'GET' && path === '/config') {
    return sendJson(res, 200, {
      network,
      label: network === 'mainnet' ? 'Arc Mainnet' : 'Arc Testnet',
      chainId: network === 'mainnet' ? 5042 : 5042002,
      backendConnected: false,
    })
  }
  if (method === 'GET' && path === '/questions') {
    return sendJson(res, 200, { questions: [] })
  }
  if (method === 'GET' && path === '/auth/me') {
    return sendJson(res, 200, { session: null })
  }
  if (method === 'POST' && path === '/auth/logout') {
    return sendJson(res, 200, { ok: true })
  }

  return sendJson(res, 503, {
    error: 'ThreadPerk backend API is not connected yet. Set THREADPERK_API_UPSTREAM or VITE_API_BASE_URL in Vercel to enable posting and sign-in.',
  })
}
