import { parseAbi } from 'viem'

export const factoryAbi = parseAbi([
  'function createQuestion(bytes32 questionId, uint64 deadline) payable returns (address escrow)',
  'function escrowOf(address asker, bytes32 questionId) view returns (address)',
  'event QuestionFunded(address indexed asker, bytes32 indexed questionId, address indexed escrow, uint256 amount, uint64 deadline)',
  'error AlreadyFunded(address escrow)',
  'error InvalidOwner()',
  'error ZeroAmount()',
  'error InvalidDeadline()',
])

export const escrowAbi = parseAbi([
  'function factory() view returns (address)',
  'function owner() view returns (address)',
  'function questionId() view returns (bytes32)',
  'function amount() view returns (uint256)',
  'function deadline() view returns (uint64)',
  'function status() view returns (uint8)',
  'function answerDigest(bytes32 answerId, bytes32 textHash, address author) view returns (bytes32)',
  'function award(bytes32 answerId, bytes32 textHash, address author, bytes signature)',
  'function refund()',
  'function isAnswerWindowOpen() view returns (bool)',
  'function isRefundable() view returns (bool)',
  'event Awarded(bytes32 indexed questionId, bytes32 indexed answerId, address indexed author, bytes32 textHash, uint256 amount)',
  'event Refunded(bytes32 indexed questionId, address indexed owner, uint256 amount)',
  'error NotOwner()',
  'error AlreadySettled()',
  'error DeadlinePassed()',
  'error InvalidRecipient()',
  'error InvalidAnswerSignature()',
  'error TransferFailed()',
  'error DeadlineNotReached()',
])

/** Escrow `status()` values. */
export const ESCROW_STATUS = { Funded: 0, Awarded: 1, Refunded: 2 } as const

/** Plain-English messages for contract custom errors. */
export const CONTRACT_ERROR_MESSAGES: Record<string, string> = {
  NotOwner: 'Only the wallet that asked this question can do that.',
  AlreadySettled: 'This reward has already been paid or refunded.',
  DeadlinePassed: 'The deadline has passed, so this reward can no longer be awarded.',
  DeadlineNotReached: 'The deadline has not been reached yet, so the reward cannot be refunded.',
  InvalidRecipient: 'You cannot pay your own answer. Pick an answer from another wallet.',
  InvalidAnswerSignature: 'The answer signature does not match this answer, so the payment was blocked.',
  TransferFailed: 'The recipient wallet rejected the payment. The reward is still in escrow.',
  AlreadyFunded: 'This question already has a deposit. Nothing more was charged.',
  ZeroAmount: 'The reward must be more than zero.',
  InvalidDeadline: 'The deadline must be in the future.',
}
