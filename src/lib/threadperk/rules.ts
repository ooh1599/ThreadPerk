/** Validation limits shared by the form and the server. */
export const LIMITS = {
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
  defaultDeadlineDays: 7,
  maxDeadlineDays: 90,
} as const

export const DEFAULT_DEADLINE_SECONDS = LIMITS.defaultDeadlineDays * 86400

export function normalizeTags(input: string | string[]): string[] {
  const parts = Array.isArray(input) ? input : input.split(/[,\n]/)
  const seen = new Set<string>()
  for (const part of parts) {
    const tag = part.trim().replace(/\s+/g, ' ').slice(0, LIMITS.tagLength)
    if (tag) seen.add(tag)
  }
  return [...seen].slice(0, LIMITS.tagMax)
}

export type QuestionStatus = 'draft' | 'confirming' | 'open' | 'refund_available' | 'paid' | 'refunded'

export const STATUS_LABEL: Record<QuestionStatus, string> = {
  draft: 'Draft',
  confirming: 'Confirming',
  open: 'Open',
  refund_available: 'Refund available',
  paid: 'Paid',
  refunded: 'Refunded',
}

export interface PostDto {
  id: string
  kind: 'answer' | 'comment'
  parentId: string | null
  author: `0x${string}`
  body: string
  textHash: `0x${string}` | null
  signature: `0x${string}` | null
  createdAt: string
}

export interface PendingTxDto {
  hash: `0x${string}`
  kind: 'fund' | 'award' | 'refund'
  status: 'pending' | 'failed'
  error: string | null
}

export interface QuestionDto {
  id: string
  questionId: `0x${string}`
  asker: `0x${string}`
  title: string
  body: string
  tags: string[]
  /** Reward as an 18-decimal native USDC integer string. */
  rewardWei: string
  /** Reward as an exact 6-decimal USDC string, e.g. "2.00". */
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
  /** Present on a draft only. */
  draftDurationSeconds?: number
}
