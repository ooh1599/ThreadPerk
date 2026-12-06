import { createPublicClient, getAbiItem, getAddress, http, type Hex } from 'viem'
import { factoryAbi, escrowAbi, ESCROW_STATUS, CONTRACT_ERROR_MESSAGES } from '../src/lib/threadperk/abi'
import { network, resolveRpcUrl } from './config'
import { sql } from './db'

export const publicClient = createPublicClient({ chain: network.chain, transport: http(resolveRpcUrl()) })

export const factoryAddress = network.deployment.factory
const deployBlock = BigInt(network.deployment.deployBlock ?? 0)
const ZERO = '0x0000000000000000000000000000000000000000'
const PENDING_TIMEOUT_MS = 15 * 60 * 1000

const fundedEvent = getAbiItem({ abi: factoryAbi, name: 'QuestionFunded' })
const awardedEvent = getAbiItem({ abi: escrowAbi, name: 'Awarded' })
const refundedEvent = getAbiItem({ abi: escrowAbi, name: 'Refunded' })

export interface QuestionRow {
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

/** Runs a range query, halving the range whenever the RPC refuses it. */
async function logsBisect<L>(
  fetchRange: (from: bigint, to: bigint) => Promise<L[]>,
  from: bigint,
  to: bigint,
  depth = 0,
): Promise<L[]> {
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

export async function readEscrowOf(asker: string, questionId: Hex): Promise<string | null> {
  if (!factoryAddress) return null
  const escrow = await publicClient.readContract({
    address: factoryAddress,
    abi: factoryAbi,
    functionName: 'escrowOf',
    args: [getAddress(asker), questionId],
  })
  return escrow === ZERO ? null : escrow.toLowerCase()
}

export async function readEscrowState(escrow: string) {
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

const locks = new Map<string, Promise<void>>()

/** Serialises reconciliation per question so a poll and a user-triggered sync never race. */
export function reconcileQuestion(pk: string): Promise<void> {
  const previous = locks.get(pk) ?? Promise.resolve()
  const next = previous.then(() => runReconcile(pk)).catch((error) => {
    console.warn('[reconcile]', pk, (error as Error).message)
  })
  locks.set(pk, next)
  void next.finally(() => {
    if (locks.get(pk) === next) locks.delete(pk)
  })
  return next
}

async function failPending(hash: string, message: string) {
  await sql`UPDATE pending_txs SET status = 'failed', error = ${message} WHERE hash = ${hash}`
}

async function runReconcile(pk: string): Promise<void> {
  const rows = (await sql`SELECT * FROM questions WHERE id = ${pk}`) as QuestionRow[]
  let q = rows[0]
  if (!q || !factoryAddress) return

  // 1. Resolve pending transactions from their receipts.
  const pending = (await sql`SELECT * FROM pending_txs WHERE question_pk = ${pk} AND status = 'pending'`) as {
    hash: Hex
    kind: 'fund' | 'award' | 'refund'
    created_at: Date
  }[]
  let confirmedFund: { hash: Hex; block: bigint } | null = null
  for (const tx of pending) {
    let receipt = null
    try {
      receipt = await publicClient.getTransactionReceipt({ hash: tx.hash })
    } catch {
      receipt = null
    }
    if (!receipt) {
      if (Date.now() - new Date(tx.created_at).getTime() > PENDING_TIMEOUT_MS) {
        await failPending(tx.hash, 'The network never confirmed this transaction. No funds moved. You can try again.')
      }
      continue
    }
    if (receipt.status !== 'success') {
      await failPending(tx.hash, 'The network rejected this transaction. No funds moved. You can try again.')
      continue
    }
    const expectedTarget = (tx.kind === 'fund' ? factoryAddress : q.escrow)?.toLowerCase()
    if (receipt.from.toLowerCase() !== q.asker || (expectedTarget && receipt.to?.toLowerCase() !== expectedTarget)) {
      await failPending(tx.hash, 'This transaction does not match the question contract or asker wallet.')
      continue
    }
    await sql`UPDATE pending_txs SET status = 'confirmed' WHERE hash = ${tx.hash}`
    if (tx.kind === 'fund') confirmedFund = { hash: tx.hash, block: receipt.blockNumber }
  }

  // 2. Draft -> funded, only when the factory confirms the escrow exists.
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
              address: factoryAddress!,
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
      } catch (error) {
        console.warn('[reconcile] fund log lookup failed:', (error as Error).message)
      }
    }
    const deadlineIso = new Date(Number(state.deadline) * 1000)
    await sql`UPDATE questions SET status = 'funded', escrow = ${escrow}, reward_wei = ${state.amount.toString()},
      deadline = ${deadlineIso}, fund_tx = ${fundTx}, funded_block = ${fundBlock !== null ? fundBlock.toString() : null},
      updated_at = now() WHERE id = ${pk} AND status = 'draft'`
    q = ((await sql`SELECT * FROM questions WHERE id = ${pk}`) as QuestionRow[])[0]!
  }

  // 3. Funded -> paid / refunded, derived from the confirmed escrow events.
  if (q.status === 'funded' && q.escrow) {
    const state = await readEscrowState(q.escrow)
    if (state.status === ESCROW_STATUS.Funded) return
    const from = q.funded_block ? BigInt(q.funded_block) : deployBlock
    const escrow = getAddress(q.escrow)
    const head = await publicClient.getBlockNumber()
    if (state.status === ESCROW_STATUS.Awarded) {
      const logs = await logsBisect(
        (f, t) => publicClient.getLogs({ address: escrow, event: awardedEvent, fromBlock: f, toBlock: t }),
        from,
        head,
      )
      const log = logs[0]
      if (!log) return
      const block = await publicClient.getBlock({ blockNumber: log.blockNumber })
      await sql`UPDATE questions SET status = 'paid', settle_tx = ${log.transactionHash},
        settle_block = ${log.blockNumber.toString()}, accepted_answer_id = ${log.args.answerId ?? null},
        paid_to = ${(log.args.author ?? '').toLowerCase()}, settled_at = ${new Date(Number(block.timestamp) * 1000)},
        updated_at = now() WHERE id = ${pk} AND status = 'funded'`
    } else {
      const logs = await logsBisect(
        (f, t) => publicClient.getLogs({ address: escrow, event: refundedEvent, fromBlock: f, toBlock: t }),
        from,
        head,
      )
      const log = logs[0]
      if (!log) return
      const block = await publicClient.getBlock({ blockNumber: log.blockNumber })
      await sql`UPDATE questions SET status = 'refunded', settle_tx = ${log.transactionHash},
        settle_block = ${log.blockNumber.toString()}, settled_at = ${new Date(Number(block.timestamp) * 1000)},
        updated_at = now() WHERE id = ${pk} AND status = 'funded'`
    }
  }
}

let reconcilingAll = false

/** Reconciles every question that can still change state. */
export async function reconcileAllOpen(): Promise<void> {
  if (reconcilingAll) return
  reconcilingAll = true
  try {
    const rows = (await sql`SELECT id FROM questions WHERE status = 'funded'
      OR (status = 'draft' AND EXISTS (SELECT 1 FROM pending_txs p WHERE p.question_pk = questions.id AND p.status = 'pending'))
      LIMIT 200`) as { id: string }[]
    for (const row of rows) await reconcileQuestion(row.id)
  } finally {
    reconcilingAll = false
  }
}

export function describeContractError(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error)
  for (const [name, text] of Object.entries(CONTRACT_ERROR_MESSAGES)) {
    if (message.includes(name)) return text
  }
  return 'The network could not process this request. Please try again.'
}
