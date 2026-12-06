import { getAddress, isHex, keccak256, encodePacked, verifyTypedData as verifyEoaTypedData } from 'viem'
import { LIMITS, normalizeTags, type PendingTxDto, type PostDto, type QuestionDto, type QuestionStatus } from '../src/lib/threadperk/rules'
import { formatNativeAsUsdc } from '../src/lib/threadperk/format'
import { answerTypedData, hashAnswerText } from '../src/lib/threadperk/typed'
import { AmountError, parseAmount, usdcToGasToken } from '../src/onchain-money'
import { HttpError, type Session } from './auth'
import { chainId, MAX_DEADLINE_SECONDS, MIN_DEADLINE_SECONDS } from './config'
import { factoryAddress, publicClient, reconcileQuestion, readEscrowOf, type QuestionRow } from './chain'
import { sql } from './db'

interface PendingRow {
  question_pk: string
  hash: `0x${string}`
  kind: 'fund' | 'award' | 'refund'
  status: 'pending' | 'failed' | 'confirmed'
  error: string | null
}

const bytes32 = /^0x[0-9a-fA-F]{64}$/
const text = (value: unknown, label: string, min: number, max: number): string => {
  if (typeof value !== 'string') throw new HttpError(400, `${label} is required.`)
  const trimmed = value.trim()
  if (trimmed.length < min) throw new HttpError(400, `${label} must be at least ${min} characters.`)
  if (trimmed.length > max) throw new HttpError(400, `${label} must be at most ${max} characters.`)
  return trimmed
}

function deriveStatus(row: QuestionRow, pending: PendingRow[]): QuestionStatus {
  const waiting = pending.some((p) => p.status === 'pending')
  if (row.status === 'paid') return 'paid'
  if (row.status === 'refunded') return 'refunded'
  if (waiting) return 'confirming'
  if (row.status === 'draft') return 'draft'
  return row.deadline && row.deadline.getTime() > Date.now() ? 'open' : 'refund_available'
}

export function toDto(row: QuestionRow, pending: PendingRow[], answerCount: number): QuestionDto {
  const own: PendingTxDto[] = pending
    .filter((p) => p.status !== 'confirmed')
    .map((p) => ({ hash: p.hash, kind: p.kind, status: p.status as 'pending' | 'failed', error: p.error }))
  return {
    id: row.id,
    questionId: row.question_id,
    asker: getAddress(row.asker),
    title: row.title,
    body: row.body,
    tags: JSON.parse(row.tags) as string[],
    rewardWei: String(row.reward_wei),
    rewardUsdc: formatNativeAsUsdc(chainId, BigInt(row.reward_wei)),
    deadline: row.deadline ? row.deadline.toISOString() : null,
    status: deriveStatus(row, pending),
    escrow: row.escrow ? getAddress(row.escrow) : null,
    fundTx: row.fund_tx,
    settleTx: row.settle_tx,
    acceptedAnswerId: row.accepted_answer_id,
    paidTo: row.paid_to ? getAddress(row.paid_to) : null,
    answerCount,
    createdAt: row.created_at.toISOString(),
    pending: own,
    ...(row.status === 'draft' ? { draftDurationSeconds: row.duration_seconds } : {}),
  }
}

async function pendingFor(ids: string[]): Promise<Map<string, PendingRow[]>> {
  const map = new Map<string, PendingRow[]>()
  if (ids.length === 0) return map
  const rows = (await sql`SELECT question_pk, hash, kind, status, error FROM pending_txs WHERE question_pk IN ${sql(ids)} ORDER BY created_at`) as PendingRow[]
  for (const row of rows) map.set(row.question_pk, [...(map.get(row.question_pk) ?? []), row])
  return map
}

async function dtoFor(row: QuestionRow): Promise<QuestionDto> {
  const pending = (await pendingFor([row.id])).get(row.id) ?? []
  const [{ count }] = (await sql`SELECT count(*)::int AS count FROM posts WHERE question_pk = ${row.id} AND kind = 'answer'`) as { count: number }[]
  return toDto(row, pending, count)
}

export async function loadQuestion(id: string): Promise<QuestionRow> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) throw new HttpError(404, 'Question not found.')
  const rows = (await sql`SELECT * FROM questions WHERE id = ${id}`) as QuestionRow[]
  if (!rows[0]) throw new HttpError(404, 'Question not found.')
  return rows[0]
}

function assertOwner(row: QuestionRow, session: Session) {
  if (row.asker !== session.address.toLowerCase()) throw new HttpError(403, 'Only the wallet that asked this question can do that.')
}

const like = (q: string) => `%${q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`

export async function listQuestions(params: URLSearchParams) {
  const q = (params.get('q') ?? '').trim().slice(0, 100)
  const sort = params.get('sort') === 'reward' ? 'reward' : 'newest'
  const statusFilter = params.get('status') ?? 'all'
  const pattern = q ? like(q) : null
  const base = (await (sort === 'reward'
    ? sql`SELECT * FROM questions q WHERE q.status <> 'draft' AND (${pattern}::text IS NULL OR q.title ILIKE ${pattern} OR q.body ILIKE ${pattern} OR q.tags ILIKE ${pattern}
        OR EXISTS (SELECT 1 FROM posts p WHERE p.question_pk = q.id AND p.body ILIKE ${pattern}))
        ORDER BY q.reward_wei DESC, q.created_at DESC LIMIT 200`
    : sql`SELECT * FROM questions q WHERE q.status <> 'draft' AND (${pattern}::text IS NULL OR q.title ILIKE ${pattern} OR q.body ILIKE ${pattern} OR q.tags ILIKE ${pattern}
        OR EXISTS (SELECT 1 FROM posts p WHERE p.question_pk = q.id AND p.body ILIKE ${pattern}))
        ORDER BY q.created_at DESC LIMIT 200`)) as QuestionRow[]
  const pending = await pendingFor(base.map((r) => r.id))
  const counts = base.length
    ? ((await sql`SELECT question_pk, count(*)::int AS count FROM posts WHERE kind = 'answer' AND question_pk IN ${sql(base.map((r) => r.id))} GROUP BY question_pk`) as { question_pk: string; count: number }[])
    : []
  const countMap = new Map(counts.map((c) => [c.question_pk, c.count]))
  const items = base.map((r) => toDto(r, pending.get(r.id) ?? [], countMap.get(r.id) ?? 0))
  return { questions: statusFilter === 'all' ? items : items.filter((i) => i.status === statusFilter) }
}

export async function myDrafts(session: Session) {
  const rows = (await sql`SELECT * FROM questions WHERE asker = ${session.address.toLowerCase()} AND status = 'draft' ORDER BY updated_at DESC LIMIT 20`) as QuestionRow[]
  const pending = await pendingFor(rows.map((r) => r.id))
  return { drafts: rows.map((r) => toDto(r, pending.get(r.id) ?? [], 0)) }
}

export async function getThread(id: string, session: Session | null) {
  let row = await loadQuestion(id)
  if (row.status === 'draft' && (!session || session.address.toLowerCase() !== row.asker)) {
    throw new HttpError(404, 'Question not found.')
  }
  const rows = (await sql`SELECT id, kind, parent_id, author, body, text_hash, signature, created_at FROM posts WHERE question_pk = ${id} ORDER BY created_at`) as {
    id: string
    kind: 'answer' | 'comment'
    parent_id: string | null
    author: string
    body: string
    text_hash: `0x${string}` | null
    signature: `0x${string}` | null
    created_at: Date
  }[]
  const posts: PostDto[] = rows.map((p) => ({
    id: p.id,
    kind: p.kind,
    parentId: p.parent_id,
    author: getAddress(p.author),
    body: p.body,
    textHash: p.text_hash,
    signature: p.signature,
    createdAt: p.created_at.toISOString(),
  }))
  row = await loadQuestion(id)
  return { question: await dtoFor(row), posts }
}

function parseReward(value: unknown): { wei: bigint } {
  if (typeof value !== 'string' || !value.trim()) throw new HttpError(400, 'Enter a reward in USDC.')
  try {
    const usdc = parseAmount(chainId, value.trim())
    const min = parseAmount(chainId, LIMITS.minRewardUsdc)
    const max = parseAmount(chainId, LIMITS.maxRewardUsdc)
    if (usdc.lt(min)) throw new HttpError(400, `The reward must be at least ${LIMITS.minRewardUsdc} USDC.`)
    if (usdc.gt(max)) throw new HttpError(400, `The reward must be at most ${LIMITS.maxRewardUsdc} USDC.`)
    return { wei: usdcToGasToken(chainId, usdc).raw }
  } catch (error) {
    if (error instanceof AmountError) throw new HttpError(400, 'Enter a valid USDC amount with up to 6 decimals.')
    throw error
  }
}

function parseDraftBody(body: Record<string, unknown>) {
  const title = text(body.title, 'The title', LIMITS.titleMin, LIMITS.titleMax)
  const details = text(body.body, 'The details', LIMITS.bodyMin, LIMITS.bodyMax)
  const tags = normalizeTags(Array.isArray(body.tags) ? (body.tags as string[]) : String(body.tags ?? ''))
  const { wei } = parseReward(body.rewardUsdc)
  const seconds = Math.round(Number(body.durationSeconds))
  if (!Number.isFinite(seconds) || seconds < MIN_DEADLINE_SECONDS || seconds > MAX_DEADLINE_SECONDS) {
    throw new HttpError(400, 'Choose a deadline between 1 hour and 90 days from now.')
  }
  return { title, details, tags, wei, seconds }
}

export async function saveDraft(session: Session, body: Record<string, unknown>, id?: string) {
  const d = parseDraftBody(body)
  if (id) {
    const row = await loadQuestion(id)
    assertOwner(row, session)
    if (row.status !== 'draft') throw new HttpError(409, 'This question is already funded and cannot be edited.')
    const open = await sql`SELECT 1 FROM pending_txs WHERE question_pk = ${id} AND status = 'pending'`
    if (open.length) throw new HttpError(409, 'A funding transaction is still confirming. Wait for it to finish.')
    await sql`UPDATE questions SET title = ${d.title}, body = ${d.details}, tags = ${JSON.stringify(d.tags)},
      reward_wei = ${d.wei.toString()}, duration_seconds = ${d.seconds}, updated_at = now() WHERE id = ${id}`
    return { question: await dtoFor(await loadQuestion(id)) }
  }
  const uuid = crypto.randomUUID()
  const questionId = keccak256(encodePacked(['uint256', 'address', 'string'], [BigInt(chainId), session.address, uuid]))
  await sql`INSERT INTO questions (id, question_id, asker, title, body, tags, reward_wei, duration_seconds)
    VALUES (${uuid}, ${questionId}, ${session.address.toLowerCase()}, ${d.title}, ${d.details}, ${JSON.stringify(d.tags)}, ${d.wei.toString()}, ${d.seconds})`
  return { question: await dtoFor(await loadQuestion(uuid)) }
}

export async function discardDraft(session: Session, id: string) {
  const row = await loadQuestion(id)
  assertOwner(row, session)
  if (row.status !== 'draft') throw new HttpError(409, 'Funded questions cannot be discarded.')
  const open = await sql`SELECT 1 FROM pending_txs WHERE question_pk = ${id} AND status = 'pending'`
  if (open.length) throw new HttpError(409, 'A funding transaction is still confirming.')
  if (await readEscrowOf(row.asker, row.question_id)) throw new HttpError(409, 'This question already has a deposit.')
  await sql`DELETE FROM questions WHERE id = ${id}`
  return { ok: true }
}

/** Fixes the cutoff the asker reviews, and returns what the wallet will be asked to send. */
export async function prepareFund(session: Session, id: string) {
  if (!factoryAddress) throw new HttpError(503, 'This network has no ThreadPerk factory deployed yet.')
  let row = await loadQuestion(id)
  assertOwner(row, session)
  await reconcileQuestion(id)
  row = await loadQuestion(id)
  if (row.status !== 'draft') return { alreadyFunded: true as const, question: await dtoFor(row) }
  const waiting = await sql`SELECT 1 FROM pending_txs WHERE question_pk = ${id} AND status = 'pending'`
  if (waiting.length) throw new HttpError(409, 'A funding transaction is still confirming. Wait for it to finish.')
  const deadline = Math.floor(Date.now() / 1000) + row.duration_seconds
  await sql`UPDATE questions SET deadline = ${new Date(deadline * 1000)}, updated_at = now() WHERE id = ${id}`
  return {
    alreadyFunded: false as const,
    factory: factoryAddress,
    chainId,
    questionId: row.question_id,
    deadline,
    rewardWei: String(row.reward_wei),
    question: await dtoFor(await loadQuestion(id)),
  }
}

export async function recordTx(session: Session, id: string, body: Record<string, unknown>) {
  const row = await loadQuestion(id)
  assertOwner(row, session)
  const hash = body.hash
  const kind = body.kind
  if (typeof hash !== 'string' || !bytes32.test(hash)) throw new HttpError(400, 'That is not a valid transaction hash.')
  if (kind !== 'fund' && kind !== 'award' && kind !== 'refund') throw new HttpError(400, 'Unknown transaction type.')
  if (kind === 'fund' && row.status !== 'draft') throw new HttpError(409, 'This question is already funded.')
  if ((kind === 'award' || kind === 'refund') && row.status !== 'funded') {
    throw new HttpError(409, 'This question cannot be settled in its current state.')
  }
  const tx = await publicClient.getTransaction({ hash: hash as `0x${string}` }).catch(() => null)
  if (tx) {
    if (tx.from.toLowerCase() !== session.address.toLowerCase()) throw new HttpError(403, 'That transaction was sent from a different wallet.')
    const target = (kind === 'fund' ? factoryAddress : row.escrow)?.toLowerCase()
    if (!target || tx.to?.toLowerCase() !== target) throw new HttpError(400, 'That transaction does not belong to this question.')
  }
  await sql`INSERT INTO pending_txs (hash, question_pk, kind, sender) VALUES (${hash.toLowerCase()}, ${id}, ${kind}, ${session.address.toLowerCase()}) ON CONFLICT (hash) DO NOTHING`
  await reconcileQuestion(id)
  return { question: await dtoFor(await loadQuestion(id)) }
}

export async function syncQuestion(id: string) {
  await loadQuestion(id)
  await reconcileQuestion(id)
  return { question: await dtoFor(await loadQuestion(id)) }
}

function answerWindowOpen(row: QuestionRow): boolean {
  return row.status === 'funded' && !!row.deadline && row.deadline.getTime() > Date.now()
}

export async function postAnswer(session: Session, id: string, body: Record<string, unknown>) {
  const row = await loadQuestion(id)
  if (!row.escrow || row.status === 'draft') throw new HttpError(409, 'This question is not published yet.')
  if (row.asker === session.address.toLowerCase()) throw new HttpError(403, 'You asked this question. Add a clarification instead of an answer.')
  if (!answerWindowOpen(row)) throw new HttpError(409, 'Answers are closed for this question.')
  const answerText = text(body.body, 'The answer', 1, LIMITS.answerMax)
  const answerId = body.answerId
  const signature = body.signature
  if (typeof answerId !== 'string' || !bytes32.test(answerId)) throw new HttpError(400, 'The answer ID is invalid.')
  if (typeof signature !== 'string' || !isHex(signature)) throw new HttpError(400, 'The answer signature is missing.')

  const typed = answerTypedData({
    chainId,
    escrow: getAddress(row.escrow),
    answerId: answerId as `0x${string}`,
    text: answerText,
    author: session.address,
  })
  // Signature must come from the signed-in wallet. EOAs are checked locally; smart wallets (ERC-1271) onchain.
  let valid = await verifyEoaTypedData({ ...typed, address: session.address, signature }).catch(() => false)
  if (!valid) valid = await publicClient.verifyTypedData({ ...typed, address: session.address, signature }).catch(() => false)
  if (!valid) throw new HttpError(400, 'The answer signature does not match your wallet and this exact text.')

  try {
    await sql`INSERT INTO posts (id, question_pk, kind, author, body, text_hash, signature)
      VALUES (${answerId.toLowerCase()}, ${id}, 'answer', ${session.address.toLowerCase()}, ${answerText}, ${hashAnswerText(answerText)}, ${signature})`
  } catch {
    throw new HttpError(409, 'This answer was already posted.')
  }
  return { ok: true }
}

export async function postComment(session: Session, id: string, body: Record<string, unknown>) {
  const row = await loadQuestion(id)
  if (row.status === 'draft') throw new HttpError(409, 'This question is not published yet.')
  const content = text(body.body, 'The comment', 1, LIMITS.commentMax)
  const parentId = typeof body.parentId === 'string' ? body.parentId.toLowerCase() : null
  if (parentId === null) {
    if (row.asker !== session.address.toLowerCase()) throw new HttpError(403, 'Only the asker can add clarifications to the question. Reply under an answer instead.')
  } else {
    const parent = await sql`SELECT 1 FROM posts WHERE id = ${parentId} AND question_pk = ${id} AND kind = 'answer'`
    if (parent.length === 0) throw new HttpError(404, 'That answer was not found.')
  }
  await sql`INSERT INTO posts (id, question_pk, kind, parent_id, author, body) VALUES (${`c_${crypto.randomUUID()}`}, ${id}, 'comment', ${parentId}, ${session.address.toLowerCase()}, ${content})`
  return { ok: true }
}

