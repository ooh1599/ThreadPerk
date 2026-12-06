import type { PostDto, QuestionDto } from './threadperk/rules'

export class ApiError extends Error {
  constructor(
    message: string,
    public status: number,
  ) {
    super(message)
  }
}

/** Base URL of the ThreadPerk API. Defaults to the same-origin /api proxy. */
const API_BASE = ((import.meta.env.VITE_API_BASE_URL as string | undefined) ?? '/api').replace(/\/+$/, '')

let authToken: string | null = null
export function setAuthToken(token: string | null) {
  authToken = token
}

async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
  let res: Response
  try {
    res = await fetch(`${API_BASE}${path}`, {
      method,
      headers: {
        ...(body !== undefined ? { 'content-type': 'application/json' } : {}),
        ...(authToken ? { authorization: `Bearer ${authToken}` } : {}),
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    })
  } catch {
    throw new ApiError('Could not reach ThreadPerk. Check your connection and try again.', 0)
  }
  const contentType = res.headers.get('content-type') ?? ''
  const isJson = contentType.includes('application/json')
  let data: { error?: string } | null = null
  if (isJson) {
    data = (await res.json().catch(() => null)) as { error?: string } | null
  }
  if (res.status === 401 && authToken) window.dispatchEvent(new Event('tp:unauthorized'))
  if (!res.ok) throw new ApiError(data?.error ?? 'Something went wrong. Please try again.', res.status)
  if (!isJson || data === null) {
    throw new ApiError('The ThreadPerk API is not reachable from this deployment. Check the API server configuration.', 503)
  }
  return data as T
}

export interface DraftInput {
  title: string
  body: string
  tags: string[]
  rewardUsdc: string
  durationSeconds: number
}

export interface PreparedFund {
  alreadyFunded: boolean
  factory?: `0x${string}`
  questionId?: `0x${string}`
  deadline?: number
  rewardWei?: string
  question: QuestionDto
}

export const api = {
  nonce: () => request<{ nonce: string; expiresAt: string }>('POST', '/auth/nonce'),
  verify: (message: string, signature: string) =>
    request<{ token: string; address: `0x${string}`; chainId: number; expiresAt: string }>('POST', '/auth/verify', { message, signature }),
  logout: () => request<{ ok: true }>('POST', '/auth/logout'),
  questions: (params: { q: string; sort: string; status: string }) =>
    request<{ questions: QuestionDto[] }>('GET', `/questions?${new URLSearchParams(params).toString()}`),
  thread: (id: string) => request<{ question: QuestionDto; posts: PostDto[] }>('GET', `/questions/${id}`),
  drafts: () => request<{ drafts: QuestionDto[] }>('GET', '/me/drafts'),
  createDraft: (input: DraftInput) => request<{ question: QuestionDto }>('POST', '/questions', input),
  updateDraft: (id: string, input: DraftInput) => request<{ question: QuestionDto }>('PUT', `/questions/${id}`, input),
  discardDraft: (id: string) => request<{ ok: true }>('DELETE', `/questions/${id}`),
  prepareFund: (id: string) => request<PreparedFund>('POST', `/questions/${id}/prepare-fund`, {}),
  recordTx: (id: string, hash: string, kind: 'fund' | 'award' | 'refund') =>
    request<{ question: QuestionDto }>('POST', `/questions/${id}/tx`, { hash, kind }),
  sync: (id: string) => request<{ question: QuestionDto }>('POST', `/questions/${id}/sync`, {}),
  postAnswer: (id: string, input: { answerId: string; body: string; signature: string }) =>
    request<{ ok: true }>('POST', `/questions/${id}/answers`, input),
  postComment: (id: string, input: { body: string; parentId: string | null }) =>
    request<{ ok: true }>('POST', `/questions/${id}/comments`, input),
}
