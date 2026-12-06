import { createHash, randomBytes, randomUUID } from 'node:crypto'
import { readFileSync } from 'node:fs'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { Pool } from 'pg'
import {
  createPublicClient,
  encodePacked,
  getAbiItem,
  getAddress,
  http,
  isHex,
  keccak256,
  toBytes,
  verifyTypedData as verifyEoaTypedData,
  type Hex,
} from 'viem'
import { arc, arcTestnet } from 'viem/chains'
import { createSiweMessage, parseSiweMessage } from 'viem/siwe'

interface DeploymentJson {
  factory: `0x${string}` | null
  deployBlock: number | null
}

const loadDeployment = (file: string): DeploymentJson =>
  JSON.parse(readFileSync(new URL(`../deployments/${file}`, import.meta.url), 'utf8')) as DeploymentJson

const mainnetDeployment = loadDeployment('arc-mainnet.json')
const testnetDeployment = loadDeployment('arc-testnet.json')

const ESCROW_STATUS = { Funded: 0, Awarded: 1, Refunded: 2 } as const

const factoryAbi = [
  {
    type: 'function',
    name: 'escrowOf',
    stateMutability: 'view',
    inputs: [
      { name: 'asker', type: 'address' },
      { name: 'questionId', type: 'bytes32' },
    ],
    outputs: [{ name: 'escrow', type: 'address' }],
  },
  {
    type: 'event',
    name: 'QuestionFunded',
    inputs: [
      { name: 'asker', type: 'address', indexed: true },
      { name: 'questionId', type: 'bytes32', indexed: true },
      { name: 'escrow', type: 'address', indexed: true },
      { name: 'amount', type: 'uint256', indexed: false },
      { name: 'deadline', type: 'uint64', indexed: false },
    ],
  },
] as const

const escrowAbi = [
  { type: 'function', name: 'owner', stateMutability: 'view', inputs: [], outputs: [{ type: 'address' }] },
  { type: 'function', name: 'questionId', stateMutability: 'view', inputs: [], outputs: [{ type: 'bytes32' }] },
  { type: 'function', name: 'amount', stateMutability: 'view', inputs: [], outputs: [{ type: 'uint256' }] },
  { type: 'function', name: 'deadline', stateMutability: 'view', inputs: [], outputs: [{ type: 'uint64' }] },
  { type: 'function', name: 'status', stateMutability: 'view', inputs: [], outputs: [{ type: 'uint8' }] },
  {
    type: 'event',
    name: 'Awarded',
    inputs: [
      { name: 'questionId', type: 'bytes32', indexed: true },
      { name: 'answerId', type: 'bytes32', indexed: true },
      { name: 'author', type: 'address', indexed: true },
      { name: 'textHash', type: 'bytes32', indexed: false },
      { name: 'amount', type: 'uint256', indexed: false },
    ],
  },
  {
    type: 'event',
    name: 'Refunded',
    inputs: [
      { name: 'questionId', type: 'bytes32', indexed: true },
      { name: 'owner', type: 'address', indexed: true },
      { name: 'amount', type: 'uint256', indexed: false },
    ],
  },
] as const

const LIMITS = {
  titleMin: 10,
  titleMax: 140,
  bodyMin: 20,
  bodyMax: 10000,
  answerMax: 20000,
  commentMax: 2000,
  tagMax: 5,
  tagLength: 24,
  minRewardUsdc: '0.01',
  maxRewardUsdc: '1000000',
} as const

type QuestionStatus = 'draft' | 'confirming' | 'open' | 'refund_available' | 'paid' | 'refunded'
interface PendingTxDto {
  hash: `0x${string}`
  kind: 'fund' | 'award' | 'refund'
  status: 'pending' | 'failed'
  error: string | null
}
interface PostDto {
  id: string
  kind: 'answer' | 'comment'
  parentId: string | null
  author: `0x${string}`
  body: string
  textHash: `0x${string}` | null
  signature: `0x${string}` | null
  createdAt: string
}
interface QuestionDto {
  id: string
  questionId: `0x${string}`
  asker: `0x${string}`
  title: string
  body: string
  tags: string[]
  rewardWei: string
  rewardUsdc: string
  deadline: string | null
  status: QuestionStatus
  escrow: `0x${string}` | null
  fundTx: string | null
  settleTx: string | null
  acceptedAnswerId: string | null
  paidTo: `0x${string}` | null
  answerCount: number
  createdAt: string
  pending: PendingTxDto[]
  draftDurationSeconds?: number
}

function normalizeTags(input: string | string[]): string[] {
  const parts = Array.isArray(input) ? input : input.split(/[,\n]/)
  const seen = new Set<string>()
  for (const part of parts) {
    const tag = part.trim().replace(/\s+/g, ' ').slice(0, LIMITS.tagLength)
    if (tag) seen.add(tag)
  }
  return [...seen].slice(0, LIMITS.tagMax)
}

const hashAnswerText = (text: string): `0x${string}` => keccak256(toBytes(text))

function answerTypedData(args: { chainId: number; escrow: `0x${string}`; answerId: `0x${string}`; text: string; author: `0x${string}` }) {
  return {
    domain: { name: 'ThreadPerk', version: '1', chainId: args.chainId, verifyingContract: args.escrow },
    types: {
      Answer: [
        { name: 'answerId', type: 'bytes32' },
        { name: 'textHash', type: 'bytes32' },
        { name: 'author', type: 'address' },
      ],
    } as const,
    primaryType: 'Answer' as const,
    message: { answerId: args.answerId, textHash: hashAnswerText(args.text), author: args.author },
  }
}

class HttpError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message)
  }
}

interface Session {
  address: `0x${string}`
  chainId: number
}

interface QuestionRow {
  id: string
  question_id: Hex
  asker: string
  title: string
  body: string
  tags: string
  reward_wei: string
  duration_seconds: number
  deadline: Date | null
  status: 'draft' | 'funded' | 'paid' | 'refunded'
  escrow: string | null
  fund_tx: string | null
  funded_block: string | null
  settle_tx: string | null
  settle_block: string | null
  accepted_answer_id: string | null
  paid_to: string | null
  settled_at: Date | null
  created_at: Date
}

interface PendingRow {
  question_pk: string
  hash: `0x${string}`
  kind: 'fund' | 'award' | 'refund'
  status: 'pending' | 'failed' | 'confirmed'
  error: string | null
}

const networkKey = process.env.VITE_THREADPERK_NETWORK === 'testnet' ? 'testnet' : 'mainnet'
const chain = networkKey === 'mainnet' ? arc : arcTestnet
const chainId = chain.id
const deployment = networkKey === 'mainnet' ? mainnetDeployment : testnetDeployment
const factoryAddress = (deployment.factory ?? null) as `0x${string}` | null
const deployBlock = BigInt(deployment.deployBlock ?? 0)
const explorerBase = networkKey === 'mainnet' ? 'https://explorer.arc.io' : 'https://explorer.testnet.arc.io'
const rpcUrl =
  (networkKey === 'mainnet' ? process.env.RPC_URL_Arc : process.env.RPC_URL_Arc_Testnet) ??
  (networkKey === 'mainnet' ? 'https://rpc.mainnet.arc.io' : 'https://rpc.testnet.arc.io')

const publicClient = createPublicClient({ chain, transport: http(rpcUrl) })

const ZERO = '0x0000000000000000000000000000000000000000'
const MAX_BODY_BYTES = 256 * 1024
const NONCE_TTL_MS = 5 * 60 * 1000
const SESSION_TTL_MS = 12 * 60 * 60 * 1000
const MAX_MESSAGE_LIFETIME_MS = 15 * 60 * 1000
const PENDING_TIMEOUT_MS = 15 * 60 * 1000
const MIN_DEADLINE_SECONDS = Number(process.env.THREADPERK_MIN_DEADLINE_SECONDS ?? 3600)
const MAX_DEADLINE_SECONDS = 90 * 86400
const bytes32 = /^0x[0-9a-fA-F]{64}$/

const fundedEvent = getAbiItem({ abi: factoryAbi, name: 'QuestionFunded' })
const awardedEvent = getAbiItem({ abi: escrowAbi, name: 'Awarded' })
const refundedEvent = getAbiItem({ abi: escrowAbi, name: 'Refunded' })

const EXTRA_ORIGINS = (process.env.THREADPERK_ALLOWED_ORIGINS ?? '')
  .split(',')
  .map((o) => o.trim())
  .filter(Boolean)

const PROD_HOST = /^https:\/\/threadperk\.vercel\.app$/
const PREVIEW_HOST = /^https:\/\/arc-studio-[a-z0-9-]+-pchi-ooh\.vercel\.app$/
const LOCAL_HOST = /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/

function isAllowedOrigin(origin: string | null): origin is string {
  if (!origin) return false
  return EXTRA_ORIGINS.includes(origin) || PROD_HOST.test(origin) || PREVIEW_HOST.test(origin) || LOCAL_HOST.test(origin)
}

const SECURITY_HEADERS: Record<string, string> = {
  'content-type': 'application/json; charset=utf-8',
  'cache-control': 'no-store',
  'x-content-type-options': 'nosniff',
  'x-frame-options': 'DENY',
  'referrer-policy': 'strict-origin-when-cross-origin',
  'permissions-policy': 'camera=(), microphone=(), geolocation=()',
}

const sha = (value: string) => createHash('sha256').update(value).digest('hex')

function getDbUrl(): string | null {
  return process.env.DATABASE_URL_THREADPERK ?? process.env.POSTGRES_URL ?? process.env.DATABASE_URL ?? null
}

let pool: Pool | null = null
let migrated: Promise<void> | null = null

function getPool(): Pool | null {
  const url = getDbUrl()
  if (!url) return null
  if (!pool) {
    pool = new Pool({
      connectionString: url,
      max: 5,
      ssl: url.includes('localhost') || url.includes('127.0.0.1') ? undefined : { rejectUnauthorized: false },
    })
  }
  return pool
}

async function ensureSchema(db: Pool): Promise<void> {
  if (!migrated) {
    migrated = (async () => {
      await db.query(`CREATE TABLE IF NOT EXISTS auth_nonces (
        nonce text PRIMARY KEY,
        expires_at timestamptz NOT NULL,
        used boolean NOT NULL DEFAULT false
      )`)
      await db.query(`CREATE TABLE IF NOT EXISTS sessions (
        token_hash text PRIMARY KEY,
        address text NOT NULL,
        chain_id integer NOT NULL,
        expires_at timestamptz NOT NULL
      )`)
      await db.query(`CREATE TABLE IF NOT EXISTS questions (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        question_id text NOT NULL UNIQUE,
        asker text NOT NULL,
        title text NOT NULL,
        body text NOT NULL,
        tags text NOT NULL DEFAULT '[]',
        reward_wei numeric(78,0) NOT NULL,
        duration_seconds integer NOT NULL,
        deadline timestamptz,
        status text NOT NULL DEFAULT 'draft',
        escrow text,
        fund_tx text,
        funded_block bigint,
        settle_tx text,
        settle_block bigint,
        accepted_answer_id text,
        paid_to text,
        settled_at timestamptz,
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now()
      )`)
      await db.query(`CREATE INDEX IF NOT EXISTS questions_status_idx ON questions (status, created_at DESC)`)
      await db.query(`CREATE TABLE IF NOT EXISTS posts (
        id text PRIMARY KEY,
        question_pk uuid NOT NULL REFERENCES questions(id) ON DELETE CASCADE,
        kind text NOT NULL,
        parent_id text,
        author text NOT NULL,
        body text NOT NULL,
        text_hash text,
        signature text,
        created_at timestamptz NOT NULL DEFAULT now()
      )`)
      await db.query(`CREATE INDEX IF NOT EXISTS posts_question_idx ON posts (question_pk, created_at)`)
      await db.query(`CREATE TABLE IF NOT EXISTS pending_txs (
        hash text PRIMARY KEY,
        question_pk uuid NOT NULL REFERENCES questions(id) ON DELETE CASCADE,
        kind text NOT NULL,
        sender text NOT NULL,
        status text NOT NULL DEFAULT 'pending',
        error text,
        created_at timestamptz NOT NULL DEFAULT now()
      )`)
    })().catch((err) => {
      migrated = null
      throw err
    })
  }
  await migrated
}

// Exact 6-decimal USDC <-> 18-decimal native USDC math (bigint only, zero floats)
function parseUsdcToWei(value: unknown): bigint {
  if (typeof value !== 'string') throw new HttpError(400, 'Enter a reward in USDC.')
  const trimmed = value.trim()
  if (!/^\d+(\.\d{1,6})?$/.test(trimmed)) {
    throw new HttpError(400, 'Enter a valid USDC amount with up to 6 decimals.')
  }
  const [whole, frac = ''] = trimmed.split('.')
  const micro = BigInt(`${whole}${frac.padEnd(6, '0')}`)
  const minMicro = 10_000n // 0.01 USDC
  const maxMicro = 1_000_000_000_000n // 1,000,000 USDC
  if (micro < minMicro) throw new HttpError(400, `The reward must be at least ${LIMITS.minRewardUsdc} USDC.`)
  if (micro > maxMicro) throw new HttpError(400, `The reward must be at most ${LIMITS.maxRewardUsdc} USDC.`)
  return micro * 10n ** 12n
}

function formatWeiAsUsdc(wei: string | bigint): string {
  const micro = BigInt(wei) / 10n ** 12n
  const whole = (micro / 1_000_000n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',')
  let frac = (micro % 1_000_000n).toString().padStart(6, '0').replace(/0+$/, '')
  if (frac.length < 2) frac = frac.padEnd(2, '0')
  return `${whole}.${frac}`
}

const textField = (value: unknown, label: string, min: number, max: number): string => {
  if (typeof value !== 'string') throw new HttpError(400, `${label} is required.`)
  const trimmed = value.trim()
  if (trimmed.length < min) throw new HttpError(400, `${label} must be at least ${min} characters.`)
  if (trimmed.length > max) throw new HttpError(400, `${label} must be at most ${max} characters.`)
  return trimmed
}

const hits = new Map<string, number[]>()
function rateLimit(key: string, max: number, windowMs = 60_000) {
  const now = Date.now()
  if (hits.size >= 2000 && !hits.has(key)) hits.clear()
  const recent = (hits.get(key) ?? []).filter((t) => now - t < windowMs)
  if (recent.length >= max) throw new HttpError(429, 'Too many requests. Wait a moment and try again.')
  recent.push(now)
  hits.set(key, recent)
}

function sendJson(res: ServerResponse, status: number, body: unknown) {
  res.writeHead(status, SECURITY_HEADERS)
  res.end(JSON.stringify(body))
}

async function readBody(req: IncomingMessage): Promise<Record<string, unknown>> {
  const declared = Number(req.headers['content-length'] ?? '0')
  if (Number.isFinite(declared) && declared > MAX_BODY_BYTES) throw new HttpError(413, 'Request body is too large.')
  const chunks: Buffer[] = []
  let size = 0
  for await (const chunk of req) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)
    size += buf.length
    if (size > MAX_BODY_BYTES) throw new HttpError(413, 'Request body is too large.')
    chunks.push(buf)
  }
  const raw = Buffer.concat(chunks).toString('utf8')
  try {
    const parsed = JSON.parse(raw || '{}')
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? (parsed as Record<string, unknown>) : {}
  } catch {
    throw new HttpError(400, 'The request body must be JSON.')
  }
}

function clientIp(req: IncomingMessage): string {
  const fwd = req.headers['x-forwarded-for']
  const first = Array.isArray(fwd) ? fwd[0] : fwd?.split(',')[0]
  return first?.trim() || 'unknown'
}

async function sessionFrom(db: Pool, req: IncomingMessage): Promise<Session | null> {
  const header = req.headers.authorization
  if (!header?.startsWith('Bearer ')) return null
  const { rows } = await db.query<{ address: string; chain_id: number }>(
    `SELECT address, chain_id FROM sessions WHERE token_hash = $1 AND expires_at > now()`,
    [sha(header.slice(7))],
  )
  const row = rows[0]
  if (!row || row.chain_id !== chainId) return null
  return { address: getAddress(row.address), chainId: row.chain_id }
}

async function requireSession(db: Pool, req: IncomingMessage): Promise<Session> {
  const session = await sessionFrom(db, req)
  if (!session) throw new HttpError(401, 'Sign in with your wallet to continue.')
  return session
}

function deriveStatus(row: QuestionRow, pending: PendingRow[]): QuestionStatus {
  if (row.status === 'paid') return 'paid'
  if (row.status === 'refunded') return 'refunded'
  if (pending.some((p) => p.status === 'pending')) return 'confirming'
  if (row.status === 'draft') return 'draft'
  return row.deadline && new Date(row.deadline).getTime() > Date.now() ? 'open' : 'refund_available'
}

function toDto(row: QuestionRow, pending: PendingRow[], answerCount: number): QuestionDto {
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
    rewardUsdc: formatWeiAsUsdc(row.reward_wei),
    deadline: row.deadline ? new Date(row.deadline).toISOString() : null,
    status: deriveStatus(row, pending),
    escrow: row.escrow ? getAddress(row.escrow) : null,
    fundTx: row.fund_tx,
    settleTx: row.settle_tx,
    acceptedAnswerId: row.accepted_answer_id,
    paidTo: row.paid_to ? getAddress(row.paid_to) : null,
    answerCount,
    createdAt: new Date(row.created_at).toISOString(),
    pending: own,
    ...(row.status === 'draft' ? { draftDurationSeconds: row.duration_seconds } : {}),
  }
}

async function pendingFor(db: Pool, ids: string[]): Promise<Map<string, PendingRow[]>> {
  const map = new Map<string, PendingRow[]>()
  if (ids.length === 0) return map
  const { rows } = await db.query<PendingRow>(
    `SELECT question_pk, hash, kind, status, error FROM pending_txs WHERE question_pk = ANY($1::uuid[]) ORDER BY created_at`,
    [ids],
  )
  for (const row of rows) map.set(row.question_pk, [...(map.get(row.question_pk) ?? []), row])
  return map
}

async function loadQuestion(db: Pool, id: string): Promise<QuestionRow> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) throw new HttpError(404, 'Question not found.')
  const { rows } = await db.query<QuestionRow>(`SELECT * FROM questions WHERE id = $1`, [id])
  if (!rows[0]) throw new HttpError(404, 'Question not found.')
  return rows[0]
}

async function dtoFor(db: Pool, row: QuestionRow): Promise<QuestionDto> {
  const pending = (await pendingFor(db, [row.id])).get(row.id) ?? []
  const { rows } = await db.query<{ count: number }>(
    `SELECT count(*)::int AS count FROM posts WHERE question_pk = $1 AND kind = 'answer'`,
    [row.id],
  )
  return toDto(row, pending, rows[0]?.count ?? 0)
}

function assertOwner(row: QuestionRow, session: Session) {
  if (row.asker !== session.address.toLowerCase()) {
    throw new HttpError(403, 'Only the wallet that asked this question can do that.')
  }
}

async function readEscrowOf(asker: string, questionId: Hex): Promise<string | null> {
  if (!factoryAddress) return null
  const escrow = await publicClient.readContract({
    address: factoryAddress,
    abi: factoryAbi,
    functionName: 'escrowOf',
    args: [getAddress(asker), questionId],
  })
  return escrow === ZERO ? null : escrow.toLowerCase()
}

async function readEscrowState(escrow: string) {
  const address = getAddress(escrow)
  const [owner, questionId, amount, deadline, status] = await Promise.all([
    publicClient.readContract({ address, abi: escrowAbi, functionName: 'owner' }),
    publicClient.readContract({ address, abi: escrowAbi, functionName: 'questionId' }),
    publicClient.readContract({ address, abi: escrowAbi, functionName: 'amount' }),
    publicClient.readContract({ address, abi: escrowAbi, functionName: 'deadline' }),
    publicClient.readContract({ address, abi: escrowAbi, functionName: 'status' }),
  ])
  return { owner, questionId, amount, deadline, status }
}

async function logsBisect<L>(fetchRange: (from: bigint, to: bigint) => Promise<L[]>, from: bigint, to: bigint, depth = 0): Promise<L[]> {
  try {
    return await fetchRange(from, to)
  } catch (error) {
    if (from >= to || depth > 24) throw error
    const mid = from + (to - from) / 2n
    const left = await logsBisect(fetchRange, from, mid, depth + 1)
    const right = await logsBisect(fetchRange, mid + 1n, to, depth + 1)
    return [...left, ...right]
  }
}

async function reconcileQuestion(db: Pool, pk: string): Promise<void> {
  const { rows } = await db.query<QuestionRow>(`SELECT * FROM questions WHERE id = $1`, [pk])
  let q = rows[0]
  if (!q || !factoryAddress) return

  const { rows: pending } = await db.query<{ hash: Hex; kind: 'fund' | 'award' | 'refund'; created_at: Date }>(
    `SELECT hash, kind, created_at FROM pending_txs WHERE question_pk = $1 AND status = 'pending'`,
    [pk],
  )
  let confirmedFund: { hash: Hex; block: bigint } | null = null
  for (const tx of pending) {
    const receipt = await publicClient.getTransactionReceipt({ hash: tx.hash }).catch(() => null)
    if (!receipt) {
      if (Date.now() - new Date(tx.created_at).getTime() > PENDING_TIMEOUT_MS) {
        await db.query(`UPDATE pending_txs SET status = 'failed', error = $1 WHERE hash = $2`, [
          'The network never confirmed this transaction. No funds moved. You can try again.',
          tx.hash,
        ])
      }
      continue
    }
    if (receipt.status !== 'success') {
      await db.query(`UPDATE pending_txs SET status = 'failed', error = $1 WHERE hash = $2`, [
        'The network rejected this transaction. No funds moved. You can try again.',
        tx.hash,
      ])
      continue
    }
    const expectedTarget = (tx.kind === 'fund' ? factoryAddress : q.escrow)?.toLowerCase()
    if (receipt.from.toLowerCase() !== q.asker || (expectedTarget && receipt.to?.toLowerCase() !== expectedTarget)) {
      await db.query(`UPDATE pending_txs SET status = 'failed', error = $1 WHERE hash = $2`, [
        'This transaction does not match the question contract or asker wallet.',
        tx.hash,
      ])
      continue
    }
    await db.query(`UPDATE pending_txs SET status = 'confirmed' WHERE hash = $1`, [tx.hash])
    if (tx.kind === 'fund') confirmedFund = { hash: tx.hash, block: receipt.blockNumber }
  }

  if (q.status === 'draft') {
    const escrow = await readEscrowOf(q.asker, q.question_id)
    if (!escrow) return
    const state = await readEscrowState(escrow)
    if (state.owner.toLowerCase() !== q.asker || state.questionId !== q.question_id) return
    let fundTx = confirmedFund?.hash ?? null
    let fundBlock = confirmedFund?.block ?? null
    if (!fundTx) {
      try {
        const logs = await logsBisect(
          (from, to) =>
            publicClient.getLogs({
              address: factoryAddress,
              event: fundedEvent,
              args: { asker: getAddress(q.asker), questionId: q.question_id },
              fromBlock: from,
              toBlock: to,
            }),
          deployBlock,
          await publicClient.getBlockNumber(),
        )
        if (logs[0]) {
          fundTx = logs[0].transactionHash
          fundBlock = logs[0].blockNumber
        }
      } catch {
        // Non-fatal: escrow state itself is already verified onchain.
      }
    }
    await db.query(
      `UPDATE questions SET status = 'funded', escrow = $1, reward_wei = $2, deadline = $3, fund_tx = $4, funded_block = $5, updated_at = now()
       WHERE id = $6 AND status = 'draft'`,
      [escrow, state.amount.toString(), new Date(Number(state.deadline) * 1000), fundTx, fundBlock !== null ? fundBlock.toString() : null, pk],
    )
    q = (await loadQuestion(db, pk))
  }

  if (q.status === 'funded' && q.escrow) {
    const state = await readEscrowState(q.escrow)
    if (state.status === ESCROW_STATUS.Funded) return
    const from = q.funded_block ? BigInt(q.funded_block) : deployBlock
    const escrow = getAddress(q.escrow)
    const head = await publicClient.getBlockNumber()
    if (state.status === ESCROW_STATUS.Awarded) {
      const logs = await logsBisect((f, t) => publicClient.getLogs({ address: escrow, event: awardedEvent, fromBlock: f, toBlock: t }), from, head)
      const log = logs[0]
      if (!log) return
      const block = await publicClient.getBlock({ blockNumber: log.blockNumber })
      await db.query(
        `UPDATE questions SET status = 'paid', settle_tx = $1, settle_block = $2, accepted_answer_id = $3, paid_to = $4, settled_at = $5, updated_at = now()
         WHERE id = $6 AND status = 'funded'`,
        [log.transactionHash, log.blockNumber.toString(), log.args.answerId ?? null, (log.args.author ?? '').toLowerCase(), new Date(Number(block.timestamp) * 1000), pk],
      )
    } else {
      const logs = await logsBisect((f, t) => publicClient.getLogs({ address: escrow, event: refundedEvent, fromBlock: f, toBlock: t }), from, head)
      const log = logs[0]
      if (!log) return
      const block = await publicClient.getBlock({ blockNumber: log.blockNumber })
      await db.query(
        `UPDATE questions SET status = 'refunded', settle_tx = $1, settle_block = $2, settled_at = $3, updated_at = now()
         WHERE id = $4 AND status = 'funded'`,
        [log.transactionHash, log.blockNumber.toString(), new Date(Number(block.timestamp) * 1000), pk],
      )
    }
  }
}

export default async function handler(req: IncomingMessage, res: ServerResponse) {
  const url = new URL(req.url ?? '/', 'https://threadperk.vercel.app')
  const rewritten = url.searchParams.get('__path')
  const path =
    rewritten !== null
      ? `/${rewritten.replace(/^\/+/, '')}`
      : url.pathname.replace(/^\/api(?=\/|$)/, '') || '/'
  const method = req.method ?? 'GET'
  const ip = clientIp(req)

  // Optional proxy to an external ThreadPerk backend if explicitly configured.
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

  try {
    const db = getPool()

    if (method === 'GET' && path === '/health') {
      return sendJson(res, 200, { ok: true, network: networkKey, databaseConnected: !!db })
    }
    if (method === 'GET' && path === '/config') {
      return sendJson(res, 200, {
        network: networkKey,
        label: networkKey === 'mainnet' ? 'Arc Mainnet' : 'Arc Testnet',
        chainId,
        factory: factoryAddress,
        explorerBase,
        minDeadlineSeconds: MIN_DEADLINE_SECONDS,
        databaseConnected: !!db,
      })
    }

    if (!db) {
      if (method === 'GET' && path === '/questions') return sendJson(res, 200, { questions: [] })
      if (method === 'GET' && path === '/auth/me') return sendJson(res, 200, { session: null })
      if (method === 'POST' && path === '/auth/logout') return sendJson(res, 200, { ok: true })
      throw new HttpError(503, 'Database is not connected yet. Add a PostgreSQL database (DATABASE_URL or POSTGRES_URL) in Vercel Storage to enable sign-in and posting.')
    }

    await ensureSchema(db)

    if (method === 'POST' && path === '/auth/nonce') {
      rateLimit(`nonce:${ip}`, 30)
      const nonce = randomBytes(16).toString('hex')
      const expiresAt = new Date(Date.now() + NONCE_TTL_MS)
      await db.query(`INSERT INTO auth_nonces (nonce, expires_at) VALUES ($1, $2)`, [nonce, expiresAt])
      await db.query(`DELETE FROM auth_nonces WHERE expires_at < now() - interval '1 hour'`)
      return sendJson(res, 200, { nonce, expiresAt: expiresAt.toISOString() })
    }

    if (method === 'POST' && path === '/auth/verify') {
      rateLimit(`verify:${ip}`, 20)
      const body = await readBody(req)
      if (typeof body.message !== 'string' || typeof body.signature !== 'string') {
        throw new HttpError(400, 'Message and signature are required.')
      }
      const origin = typeof req.headers.origin === 'string' ? req.headers.origin : null
      if (!isAllowedOrigin(origin)) throw new HttpError(403, 'Sign-in is not allowed from this site.')

      const parsed = parseSiweMessage(body.message)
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
      if (createSiweMessage(parsed as Parameters<typeof createSiweMessage>[0]) !== body.message) {
        throw new HttpError(400, 'The sign-in message is not in the standard format.')
      }

      const consumed = await db.query(
        `UPDATE auth_nonces SET used = true WHERE nonce = $1 AND used = false AND expires_at > now() RETURNING nonce`,
        [nonce],
      )
      if (consumed.rowCount === 0) throw new HttpError(401, 'This sign-in request was already used or expired. Sign in again.')

      const valid = await publicClient
        .verifyMessage({ address, message: body.message, signature: body.signature as `0x${string}` })
        .catch(() => false)
      if (!valid) throw new HttpError(401, 'The wallet signature could not be verified.')

      const token = randomBytes(32).toString('hex')
      const expiresAt = new Date(now + SESSION_TTL_MS)
      await db.query(`INSERT INTO sessions (token_hash, address, chain_id, expires_at) VALUES ($1, $2, $3, $4)`, [
        sha(token),
        address.toLowerCase(),
        chainId,
        expiresAt,
      ])
      await db.query(`DELETE FROM sessions WHERE expires_at < now()`)
      return sendJson(res, 200, { token, address: getAddress(address), chainId, expiresAt: expiresAt.toISOString() })
    }

    if (method === 'GET' && path === '/auth/me') {
      return sendJson(res, 200, { session: await sessionFrom(db, req) })
    }
    if (method === 'POST' && path === '/auth/logout') {
      const header = req.headers.authorization
      if (header?.startsWith('Bearer ')) await db.query(`DELETE FROM sessions WHERE token_hash = $1`, [sha(header.slice(7))])
      return sendJson(res, 200, { ok: true })
    }

    if (method === 'GET' && path === '/questions') {
      const q = (url.searchParams.get('q') ?? '').trim().slice(0, 100)
      const sort = url.searchParams.get('sort') === 'reward' ? 'reward' : 'newest'
      const statusFilter = url.searchParams.get('status') ?? 'all'
      const pattern = q ? `%${q.replace(/[\\%_]/g, (c) => `\\${c}`)}%` : null
      const orderBy = sort === 'reward' ? 'q.reward_wei DESC, q.created_at DESC' : 'q.created_at DESC'
      const { rows: base } = await db.query<QuestionRow>(
        `SELECT * FROM questions q WHERE q.status <> 'draft' AND ($1::text IS NULL OR q.title ILIKE $1 OR q.body ILIKE $1 OR q.tags ILIKE $1
          OR EXISTS (SELECT 1 FROM posts p WHERE p.question_pk = q.id AND p.body ILIKE $1))
          ORDER BY ${orderBy} LIMIT 200`,
        [pattern],
      )
      const ids = base.map((r) => r.id)
      const pending = await pendingFor(db, ids)
      const counts = ids.length
        ? (
            await db.query<{ question_pk: string; count: number }>(
              `SELECT question_pk, count(*)::int AS count FROM posts WHERE kind = 'answer' AND question_pk = ANY($1::uuid[]) GROUP BY question_pk`,
              [ids],
            )
          ).rows
        : []
      const countMap = new Map(counts.map((c) => [c.question_pk, c.count]))
      const items = base.map((r) => toDto(r, pending.get(r.id) ?? [], countMap.get(r.id) ?? 0))
      return sendJson(res, 200, { questions: statusFilter === 'all' ? items : items.filter((i) => i.status === statusFilter) })
    }

    if (method === 'GET' && path === '/me/drafts') {
      const session = await requireSession(db, req)
      const { rows } = await db.query<QuestionRow>(
        `SELECT * FROM questions WHERE asker = $1 AND status = 'draft' ORDER BY updated_at DESC LIMIT 20`,
        [session.address.toLowerCase()],
      )
      const pending = await pendingFor(db, rows.map((r) => r.id))
      return sendJson(res, 200, { drafts: rows.map((r) => toDto(r, pending.get(r.id) ?? [], 0)) })
    }

    const parseDraft = (body: Record<string, unknown>) => {
      const title = textField(body.title, 'The title', LIMITS.titleMin, LIMITS.titleMax)
      const details = textField(body.body, 'The details', LIMITS.bodyMin, LIMITS.bodyMax)
      const tags = normalizeTags(Array.isArray(body.tags) ? (body.tags as string[]) : String(body.tags ?? ''))
      const wei = parseUsdcToWei(body.rewardUsdc)
      const seconds = Math.round(Number(body.durationSeconds))
      if (!Number.isFinite(seconds) || seconds < MIN_DEADLINE_SECONDS || seconds > MAX_DEADLINE_SECONDS) {
        throw new HttpError(400, 'Choose a deadline between 1 hour and 90 days from now.')
      }
      return { title, details, tags, wei, seconds }
    }

    if (method === 'POST' && path === '/questions') {
      const session = await requireSession(db, req)
      rateLimit(`write:${session.address}`, 30)
      const d = parseDraft(await readBody(req))
      const uuid = randomUUID()
      const questionId = keccak256(encodePacked(['uint256', 'address', 'string'], [BigInt(chainId), session.address, uuid]))
      await db.query(
        `INSERT INTO questions (id, question_id, asker, title, body, tags, reward_wei, duration_seconds)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
        [uuid, questionId, session.address.toLowerCase(), d.title, d.details, JSON.stringify(d.tags), d.wei.toString(), d.seconds],
      )
      return sendJson(res, 201, { question: await dtoFor(db, await loadQuestion(db, uuid)) })
    }

    let m: RegExpMatchArray | null
    if ((m = path.match(/^\/questions\/([^/]+)$/))) {
      const id = m[1]!
      if (method === 'GET') {
        const session = await sessionFrom(db, req)
        const row = await loadQuestion(db, id)
        if (row.status === 'draft' && (!session || session.address.toLowerCase() !== row.asker)) {
          throw new HttpError(404, 'Question not found.')
        }
        const { rows } = await db.query<{
          id: string
          kind: 'answer' | 'comment'
          parent_id: string | null
          author: string
          body: string
          text_hash: `0x${string}` | null
          signature: `0x${string}` | null
          created_at: Date
        }>(`SELECT id, kind, parent_id, author, body, text_hash, signature, created_at FROM posts WHERE question_pk = $1 ORDER BY created_at`, [id])
        const posts: PostDto[] = rows.map((p) => ({
          id: p.id,
          kind: p.kind,
          parentId: p.parent_id,
          author: getAddress(p.author),
          body: p.body,
          textHash: p.text_hash,
          signature: p.signature,
          createdAt: new Date(p.created_at).toISOString(),
        }))
        return sendJson(res, 200, { question: await dtoFor(db, row), posts })
      }
      const session = await requireSession(db, req)
      rateLimit(`write:${session.address}`, 30)
      if (method === 'PUT') {
        const d = parseDraft(await readBody(req))
        const row = await loadQuestion(db, id)
        assertOwner(row, session)
        if (row.status !== 'draft') throw new HttpError(409, 'This question is already funded and cannot be edited.')
        const open = await db.query(`SELECT 1 FROM pending_txs WHERE question_pk = $1 AND status = 'pending'`, [id])
        if (open.rowCount) throw new HttpError(409, 'A funding transaction is still confirming. Wait for it to finish.')
        await db.query(
          `UPDATE questions SET title = $1, body = $2, tags = $3, reward_wei = $4, duration_seconds = $5, updated_at = now() WHERE id = $6`,
          [d.title, d.details, JSON.stringify(d.tags), d.wei.toString(), d.seconds, id],
        )
        return sendJson(res, 200, { question: await dtoFor(db, await loadQuestion(db, id)) })
      }
      if (method === 'DELETE') {
        const row = await loadQuestion(db, id)
        assertOwner(row, session)
        if (row.status !== 'draft') throw new HttpError(409, 'Funded questions cannot be discarded.')
        const open = await db.query(`SELECT 1 FROM pending_txs WHERE question_pk = $1 AND status = 'pending'`, [id])
        if (open.rowCount) throw new HttpError(409, 'A funding transaction is still confirming.')
        if (await readEscrowOf(row.asker, row.question_id)) throw new HttpError(409, 'This question already has a deposit.')
        await db.query(`DELETE FROM questions WHERE id = $1`, [id])
        return sendJson(res, 200, { ok: true })
      }
    }

    if ((m = path.match(/^\/questions\/([^/]+)\/(prepare-fund|tx|answers|comments|sync)$/)) && method === 'POST') {
      const id = m[1]!
      const action = m[2]!

      if (action === 'sync') {
        rateLimit(`sync:${ip}`, 30)
        await loadQuestion(db, id)
        await reconcileQuestion(db, id)
        return sendJson(res, 200, { question: await dtoFor(db, await loadQuestion(db, id)) })
      }

      const session = await requireSession(db, req)
      rateLimit(`write:${session.address}`, 30)
      const body = await readBody(req)

      if (action === 'prepare-fund') {
        if (!factoryAddress) throw new HttpError(503, 'This network has no ThreadPerk factory deployed yet.')
        let row = await loadQuestion(db, id)
        assertOwner(row, session)
        await reconcileQuestion(db, id)
        row = await loadQuestion(db, id)
        if (row.status !== 'draft') return sendJson(res, 200, { alreadyFunded: true, question: await dtoFor(db, row) })
        const waiting = await db.query(`SELECT 1 FROM pending_txs WHERE question_pk = $1 AND status = 'pending'`, [id])
        if (waiting.rowCount) throw new HttpError(409, 'A funding transaction is still confirming. Wait for it to finish.')
        const deadline = Math.floor(Date.now() / 1000) + row.duration_seconds
        await db.query(`UPDATE questions SET deadline = $1, updated_at = now() WHERE id = $2`, [new Date(deadline * 1000), id])
        return sendJson(res, 200, {
          alreadyFunded: false,
          factory: factoryAddress,
          chainId,
          questionId: row.question_id,
          deadline,
          rewardWei: String(row.reward_wei),
          question: await dtoFor(db, await loadQuestion(db, id)),
        })
      }

      if (action === 'tx') {
        const row = await loadQuestion(db, id)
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
        await db.query(
          `INSERT INTO pending_txs (hash, question_pk, kind, sender) VALUES ($1, $2, $3, $4) ON CONFLICT (hash) DO NOTHING`,
          [hash.toLowerCase(), id, kind, session.address.toLowerCase()],
        )
        await reconcileQuestion(db, id)
        return sendJson(res, 200, { question: await dtoFor(db, await loadQuestion(db, id)) })
      }

      if (action === 'answers') {
        const row = await loadQuestion(db, id)
        if (!row.escrow || row.status === 'draft') throw new HttpError(409, 'This question is not published yet.')
        if (row.asker === session.address.toLowerCase()) throw new HttpError(403, 'You asked this question. Add a clarification instead of an answer.')
        if (!(row.status === 'funded' && row.deadline && new Date(row.deadline).getTime() > Date.now())) {
          throw new HttpError(409, 'Answers are closed for this question.')
        }
        const answerText = textField(body.body, 'The answer', 1, LIMITS.answerMax)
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
        let valid = await verifyEoaTypedData({ ...typed, address: session.address, signature }).catch(() => false)
        if (!valid) valid = await publicClient.verifyTypedData({ ...typed, address: session.address, signature }).catch(() => false)
        if (!valid) throw new HttpError(400, 'The answer signature does not match your wallet and this exact text.')
        try {
          await db.query(
            `INSERT INTO posts (id, question_pk, kind, author, body, text_hash, signature) VALUES ($1, $2, 'answer', $3, $4, $5, $6)`,
            [answerId.toLowerCase(), id, session.address.toLowerCase(), answerText, hashAnswerText(answerText), signature],
          )
        } catch {
          throw new HttpError(409, 'This answer was already posted.')
        }
        return sendJson(res, 201, { ok: true })
      }

      if (action === 'comments') {
        const row = await loadQuestion(db, id)
        if (row.status === 'draft') throw new HttpError(409, 'This question is not published yet.')
        const content = textField(body.body, 'The comment', 1, LIMITS.commentMax)
        const parentId = typeof body.parentId === 'string' ? body.parentId.toLowerCase() : null
        if (parentId === null) {
          if (row.asker !== session.address.toLowerCase()) {
            throw new HttpError(403, 'Only the asker can add clarifications to the question. Reply under an answer instead.')
          }
        } else {
          const parent = await db.query(`SELECT 1 FROM posts WHERE id = $1 AND question_pk = $2 AND kind = 'answer'`, [parentId, id])
          if (!parent.rowCount) throw new HttpError(404, 'That answer was not found.')
        }
        await db.query(
          `INSERT INTO posts (id, question_pk, kind, parent_id, author, body) VALUES ($1, $2, 'comment', $3, $4, $5)`,
          [`c_${randomUUID()}`, id, parentId, session.address.toLowerCase(), content],
        )
        return sendJson(res, 201, { ok: true })
      }
    }

    throw new HttpError(404, 'Not found.')
  } catch (error) {
    if (error instanceof HttpError) return sendJson(res, error.status, { error: error.message })
    console.error('[api]', error)
    return sendJson(res, 500, { error: 'Something went wrong on our side. Please try again.' })
  }
}
