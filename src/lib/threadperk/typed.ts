import { keccak256, toBytes } from 'viem'

export const ANSWER_DOMAIN_NAME = 'ThreadPerk'
export const ANSWER_DOMAIN_VERSION = '1'

export const ANSWER_TYPES = {
  Answer: [
    { name: 'answerId', type: 'bytes32' },
    { name: 'textHash', type: 'bytes32' },
    { name: 'author', type: 'address' },
  ],
} as const

/** Hash of the exact UTF-8 answer text that the author signs. */
export function hashAnswerText(text: string): `0x${string}` {
  return keccak256(toBytes(text))
}

/** EIP-712 payload bound to the chain and to one question's escrow. */
export function answerTypedData(args: {
  chainId: number
  escrow: `0x${string}`
  answerId: `0x${string}`
  text: string
  author: `0x${string}`
}) {
  return {
    domain: {
      name: ANSWER_DOMAIN_NAME,
      version: ANSWER_DOMAIN_VERSION,
      chainId: args.chainId,
      verifyingContract: args.escrow,
    },
    types: ANSWER_TYPES,
    primaryType: 'Answer' as const,
    message: {
      answerId: args.answerId,
      textHash: hashAnswerText(args.text),
      author: args.author,
    },
  }
}
