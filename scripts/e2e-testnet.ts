/**
 * Two-wallet end-to-end test against the live ThreadPerk API and Arc Testnet.
 *
 *   bun run server        (in another shell, with THREADPERK_MIN_DEADLINE_SECONDS=60)
 *   bun run e2e:testnet
 *
 * Wallets live in .e2e-wallets.json (testnet keys only, git-ignored). Wallet A needs a few USDC.
 */
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { createPublicClient, createWalletClient, getAddress, http, keccak256, toBytes, toHex, type Hex } from 'viem'
import { privateKeyToAccount, type PrivateKeyAccount } from 'viem/accounts'
import { arcTestnet } from 'viem/chains'
import { createSiweMessage } from 'viem/siwe'
import { factoryAbi, escrowAbi } from '../src/lib/threadperk/abi'
import { NETWORKS } from '../src/lib/threadperk/networks'
import { answerTypedData } from '../src/lib/threadperk/typed'
import type { PostDto, QuestionDto } from '../src/lib/threadperk/rules'

interface Api {
  nonce: string
  token: string
  question: QuestionDto
  questions: QuestionDto[]
  posts: PostDto[]
  alreadyFunded?: boolean
  questionId: Hex
  deadline: number
  rewardWei: string
  error?: string
}

const API = process.env.E2E_API ?? 'http://localhost:3001'
const ORIGIN = 'http://localhost:5173'
const net = NETWORKS.testnet
const FACTORY = net.deployment.factory!
const wallets = JSON.parse(readFileSync('.e2e-wallets.json', 'utf8')) as Record<'A' | 'B' | 'C', Hex>
const A = privateKeyToAccount(wallets.A)
const B = privateKeyToAccount(wallets.B)
const C = privateKeyToAccount(wallets.C)
const pub = createPublicClient({ chain: arcTestnet, transport: http('https://rpc.testnet.arc.io') })
const wc = (account: PrivateKeyAccount) => createWalletClient({ account, chain: arcTestnet, transport: http('https://rpc.testnet.arc.io') })
const TITLE = 'Why does my ComfyUI workflow show a preview but never save the image?'

const results: { name: string; ok: boolean; detail?: string }[] = []
const txs: { label: string; hash: string }[] = []
const check = (name: string, ok: boolean, detail?: string) => {
  results.push({ name, ok, detail })
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `  (${detail})` : ''}`)
}
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

async function http_(method: string, path: string, opts: { token?: string; body?: unknown; origin?: string } = {}) {
  const res = await fetch(`${API}${path}`, {
    method,
    headers: {
      origin: opts.origin ?? ORIGIN,
      ...(opts.body !== undefined ? { 'content-type': 'application/json' } : {}),
      ...(opts.token ? { authorization: `Bearer ${opts.token}` } : {}),
    },
    body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
  })
  return { status: res.status, data: (await res.json().catch(() => ({}))) as unknown as Api }
}

async function siweMessage(account: PrivateKeyAccount, over: Partial<Parameters<typeof createSiweMessage>[0]> = {}) {
  const { data } = await http_('POST', '/auth/nonce')
  const now = new Date()
  return createSiweMessage({
    address: account.address,
    chainId: arcTestnet.id,
    domain: 'localhost:5173',
    nonce: data.nonce,
    uri: ORIGIN,
    version: '1',
    statement: 'Sign in to ThreadPerk. This does not cost gas and does not move funds.',
    issuedAt: now,
    expirationTime: new Date(now.getTime() + 600_000),
    ...over,
  })
}

async function login(account: PrivateKeyAccount): Promise<string> {
  const message = await siweMessage(account)
  const signature = await account.signMessage({ message })
  const r = await http_('POST', '/auth/verify', { body: { message, signature } })
  if (r.status !== 200) throw new Error(`login failed ${r.status} ${JSON.stringify(r.data)}`)
  return r.data.token
}

async function expectRevert(label: string, run: () => Promise<unknown>, errorName: string) {
  try {
    await run()
    check(label, false, 'did not revert')
  } catch (e) {
    check(label, String((e as Error).message).includes(errorName), errorName)
  }
}

const balance = (a: Hex) => pub.getBalance({ address: a })
interface WriteReq {
  address: Hex
  abi: typeof factoryAbi | typeof escrowAbi
  functionName: string
  args?: readonly unknown[]
  value?: bigint
}
async function send(label: string, account: PrivateKeyAccount, req: WriteReq) {
  const hash = await wc(account).writeContract(req as never)
  txs.push({ label, hash })
  const receipt = await pub.waitForTransactionReceipt({ hash })
  return { hash, receipt }
}

async function waitForStatus(id: string, want: string, timeoutMs = 60_000): Promise<QuestionDto> {
  const start = Date.now()
  while (Date.now() - start < timeoutMs) {
    const r = await http_('POST', `/questions/${id}/sync`, { body: {} })
    if (r.data.question?.status === want) return r.data.question
    await sleep(1500)
  }
  return (await http_('GET', `/questions/${id}`)).data.question
}

async function fundQuestion(tokenA: string, input: { title: string; body: string; tags: string[]; rewardUsdc: string; durationSeconds: number }, opts: { tellServer: boolean }) {
  const draft = await http_('POST', '/questions', { token: tokenA, body: input })
  const id = draft.data.question.id
  const prep = await http_('POST', `/questions/${id}/prepare-fund`, { token: tokenA, body: {} })
  const { questionId, deadline, rewardWei } = prep.data
  const { hash, receipt } = await send(`fund ${input.rewardUsdc} USDC`, A, {
    address: FACTORY,
    abi: factoryAbi,
    functionName: 'createQuestion',
    args: [questionId, BigInt(deadline)],
    value: BigInt(rewardWei),
  })
  if (opts.tellServer) await http_('POST', `/questions/${id}/tx`, { token: tokenA, body: { hash, kind: 'fund' } })
  return { id, questionId: questionId, deadline: BigInt(deadline), receipt, hash }
}

async function postSignedAnswer(token: string, id: string, escrow: Hex, account: PrivateKeyAccount, body: string) {
  const answerId = toHex(crypto.getRandomValues(new Uint8Array(32)))
  const signature = await account.signTypedData(answerTypedData({ chainId: arcTestnet.id, escrow, answerId, text: body, author: account.address }))
  const r = await http_('POST', `/questions/${id}/answers`, { token, body: { answerId, body, signature } })
  return { r, answerId, signature }
}

async function main() {
  console.log(`Wallet A (asker)  ${A.address}\nWallet B (answer) ${B.address}\nWallet C (other)  ${C.address}\n`)
  const startA = await balance(A.address)
  if (startA < 3n * 10n ** 18n) throw new Error('Wallet A needs at least 3 USDC. Fund it from the Arc Studio faucet first.')

  // ---------- Sign-in security ----------
  const msg1 = await siweMessage(A)
  const sig1 = await A.signMessage({ message: msg1 })
  check('SIWE: valid sign-in accepted', (await http_('POST', '/auth/verify', { body: { message: msg1, signature: sig1 } })).status === 200)
  check('SIWE: nonce is single-use (replay rejected)', (await http_('POST', '/auth/verify', { body: { message: msg1, signature: sig1 } })).status === 401)
  const msg2 = await siweMessage(A)
  check('SIWE: unknown origin rejected', (await http_('POST', '/auth/verify', { origin: 'https://evil.example', body: { message: msg2, signature: await A.signMessage({ message: msg2 }) } })).status === 403)
  const msg3 = await siweMessage(A, { chainId: 1 })
  check('SIWE: wrong chain rejected', (await http_('POST', '/auth/verify', { body: { message: msg3, signature: await A.signMessage({ message: msg3 }) } })).status === 401)
  const msg4 = await siweMessage(A, { domain: 'evil.example' })
  check('SIWE: wrong domain rejected', (await http_('POST', '/auth/verify', { body: { message: msg4, signature: await A.signMessage({ message: msg4 }) } })).status === 401)
  const past = new Date(Date.now() - 60_000)
  const msg5 = await siweMessage(A, { issuedAt: new Date(Date.now() - 120_000), expirationTime: past })
  check('SIWE: expired message rejected', (await http_('POST', '/auth/verify', { body: { message: msg5, signature: await A.signMessage({ message: msg5 }) } })).status === 401)
  const msg6 = await siweMessage(A)
  check('SIWE: signature from another wallet rejected', (await http_('POST', '/auth/verify', { body: { message: msg6, signature: await C.signMessage({ message: msg6 }) } })).status === 401)
  check('Write without sign-in rejected', (await http_('POST', '/questions', { body: {} })).status === 401)

  const tokenA = await login(A)
  const tokenB = await login(B)
  const tokenC = await login(C)

  // ---------- Main flow: the ComfyUI question, 2 USDC ----------
  const main_ = await fundQuestion(
    tokenA,
    { title: TITLE, body: 'My workflow shows the Preview Image node output but nothing lands in the output folder.\n\n```\nKSampler -> VAE Decode -> Preview Image\n```', tags: ['ComfyUI', 'Workflows'], rewardUsdc: '2', durationSeconds: 7 * 86400 },
    { tellServer: true },
  )
  let q: QuestionDto = await waitForStatus(main_.id, 'open')
  check('Funded 2 USDC: thread is open and funded from the confirmed event', q.status === 'open' && q.rewardUsdc === '2.00' && !!q.escrow, `${q.rewardUsdc} USDC, escrow ${q.escrow}`)
  const escrow = q.escrow!
  const state = await Promise.all([pub.readContract({ address: escrow, abi: escrowAbi, functionName: 'owner' }), pub.readContract({ address: escrow, abi: escrowAbi, functionName: 'amount' })])
  check('Escrow owner is Wallet A and holds exactly 2 USDC', state[0].toLowerCase() === A.address.toLowerCase() && state[1] === 2n * 10n ** 18n && (await balance(escrow)) === 2n * 10n ** 18n)
  const feed = await http_('GET', '/questions?sort=reward')
  check('Feed lists the funded question', feed.data.questions.some((x) => x.id === main_.id))
  const search = await http_('GET', '/questions?q=ComfyUI')
  check('Search finds it', search.data.questions.some((x) => x.id === main_.id))

  // Retry never creates a second deposit.
  await expectRevert('Retried publish reverts (no second deposit)', () => pub.simulateContract({ account: A.address, address: FACTORY, abi: factoryAbi, functionName: 'createQuestion', args: [main_.questionId, main_.deadline], value: 2n * 10n ** 18n }), 'AlreadyFunded')
  const again = await http_('POST', `/questions/${main_.id}/prepare-fund`, { token: tokenA, body: {} })
  check('prepare-fund after funding reports alreadyFunded', again.data.alreadyFunded === true)

  // Answers
  const good = await postSignedAnswer(tokenB, main_.id, escrow, B, 'Connect the decoded image to a **Save Image** node, then run the workflow again. You can keep the preview connected as well.')
  check('Wallet B posts a signed answer', good.r.status === 201)
  const mismatch = await (async () => {
    const answerId = toHex(crypto.getRandomValues(new Uint8Array(32)))
    const signature = await B.signTypedData(answerTypedData({ chainId: arcTestnet.id, escrow, answerId, text: 'one text', author: B.address }))
    return http_('POST', `/questions/${main_.id}/answers`, { token: tokenB, body: { answerId, body: 'a different text', signature } })
  })()
  check('Mismatched answer signature (text changed) rejected', mismatch.status === 400)
  const wrongSigner = await (async () => {
    const answerId = toHex(crypto.getRandomValues(new Uint8Array(32)))
    const signature = await C.signTypedData(answerTypedData({ chainId: arcTestnet.id, escrow, answerId, text: 'signed by C', author: B.address }))
    return http_('POST', `/questions/${main_.id}/answers`, { token: tokenB, body: { answerId, body: 'signed by C', signature } })
  })()
  check('Answer signed by another wallet rejected', wrongSigner.status === 400)
  const wrongEscrow = await (async () => {
    const answerId = toHex(crypto.getRandomValues(new Uint8Array(32)))
    const signature = await B.signTypedData(answerTypedData({ chainId: arcTestnet.id, escrow: C.address, answerId, text: 'wrong escrow', author: B.address }))
    return http_('POST', `/questions/${main_.id}/answers`, { token: tokenB, body: { answerId, body: 'wrong escrow', signature } })
  })()
  check('Answer signed for a different escrow rejected', wrongEscrow.status === 400)
  check('Asker cannot post an answer', (await postSignedAnswer(tokenA, main_.id, escrow, A, 'self answer')).r.status === 403)
  check('Asker can add a clarification', (await http_('POST', `/questions/${main_.id}/comments`, { token: tokenA, body: { body: 'I am on ComfyUI 0.3 with the default VAE.', parentId: null } })).status === 201)
  check('Non-asker cannot add a question clarification', (await http_('POST', `/questions/${main_.id}/comments`, { token: tokenB, body: { body: 'hi', parentId: null } })).status === 403)
  check('Follow-up reply nests under the answer', (await http_('POST', `/questions/${main_.id}/comments`, { token: tokenA, body: { body: 'Does it work with the preview removed?', parentId: good.answerId } })).status === 201)
  const thread0 = (await http_('GET', `/questions/${main_.id}`)).data
  check('Thread shows 1 answer with its signed text hash', thread0.question.answerCount === 1 && thread0.posts.find((p) => p.id === good.answerId)?.textHash === keccak256(toBytes(thread0.posts.find((p) => p.id === good.answerId)!.body)))

  // Unauthorized and invalid onchain actions
  const answer = thread0.posts.find((p) => p.id === good.answerId)!
  const awardArgs = [good.answerId, answer.textHash!, getAddress(B.address), good.signature] as const
  await expectRevert('Non-asker cannot award', () => pub.simulateContract({ account: B.address, address: escrow, abi: escrowAbi, functionName: 'award', args: awardArgs }), 'NotOwner')
  await expectRevert('Non-asker cannot refund', () => pub.simulateContract({ account: B.address, address: escrow, abi: escrowAbi, functionName: 'refund' }), 'NotOwner')
  await expectRevert('Asker cannot refund before the deadline', () => pub.simulateContract({ account: A.address, address: escrow, abi: escrowAbi, functionName: 'refund' }), 'DeadlineNotReached')
  await expectRevert('Asker cannot pay their own wallet', () => pub.simulateContract({ account: A.address, address: escrow, abi: escrowAbi, functionName: 'award', args: [good.answerId, answer.textHash!, getAddress(A.address), good.signature] }), 'InvalidRecipient')
  await expectRevert('Award with a tampered text hash is blocked', () => pub.simulateContract({ account: A.address, address: escrow, abi: escrowAbi, functionName: 'award', args: [good.answerId, keccak256(toBytes('tampered')), getAddress(B.address), good.signature] }), 'InvalidAnswerSignature')

  // A rejected transaction: send a bad award with a forced gas limit so it is mined as reverted.
  const bad = await wc(A).writeContract({ address: escrow, abi: escrowAbi, functionName: 'award', args: [good.answerId, keccak256(toBytes('tampered')), getAddress(B.address), good.signature], gas: 500_000n })
  txs.push({ label: 'rejected award (tampered hash, reverted)', hash: bad })
  const badReceipt = await pub.waitForTransactionReceipt({ hash: bad })
  await http_('POST', `/questions/${main_.id}/tx`, { token: tokenA, body: { hash: bad, kind: 'award' } })
  q = await waitForStatus(main_.id, 'open')
  const failedTx = q.pending.find((p) => p.hash.toLowerCase() === bad.toLowerCase())
  check('Rejected transaction is reported failed and the thread stays open', badReceipt.status === 'reverted' && failedTx?.status === 'failed' && q.status === 'open', failedTx?.error ?? undefined)

  // The real award
  const bBefore = await balance(B.address)
  const award = await send('award 2 USDC to Wallet B', A, { address: escrow, abi: escrowAbi, functionName: 'award', args: awardArgs })
  await http_('POST', `/questions/${main_.id}/tx`, { token: tokenA, body: { hash: award.hash, kind: 'award' } })
  q = await waitForStatus(main_.id, 'paid')
  const bAfter = await balance(B.address)
  check('Wallet B received exactly 2 USDC', bAfter - bBefore === 2n * 10n ** 18n, `${bAfter - bBefore} wei`)
  check('Thread is Paid with the accepted answer, recipient and receipt tx', q.status === 'paid' && q.acceptedAnswerId === good.answerId && q.paidTo!.toLowerCase() === B.address.toLowerCase() && q.settleTx === award.hash)
  check('Escrow is empty after payment', (await balance(escrow)) === 0n)

  // Second settlement attempts
  await expectRevert('Second award attempt blocked', () => pub.simulateContract({ account: A.address, address: escrow, abi: escrowAbi, functionName: 'award', args: awardArgs }), 'AlreadySettled')
  await expectRevert('Refund after payment blocked', () => pub.simulateContract({ account: A.address, address: escrow, abi: escrowAbi, functionName: 'refund' }), 'AlreadySettled')
  check('Answers are closed after payment', (await postSignedAnswer(tokenC, main_.id, escrow, C, 'late answer')).r.status === 409)

  // Reload: a brand-new read returns the same paid thread and receipt.
  const reload = (await http_('GET', `/questions/${main_.id}`)).data
  const paidAnswer = reload.posts.find((p) => p.id === reload.question.acceptedAnswerId)
  check('Paid thread and receipt survive a reload', reload.question.status === 'paid' && reload.question.settleTx === award.hash && !!paidAnswer?.body.includes('Save Image') && reload.posts.some((p) => p.kind === 'comment'))

  // ---------- Pending recovery: funded onchain, server was never told ----------
  const recover = await fundQuestion(tokenA, { title: 'Recovery check: server missed the funding transaction entirely', body: 'The browser closed after the wallet confirmed, before the server heard about it.', tags: ['Recovery'], rewardUsdc: '0.01', durationSeconds: 3600 }, { tellServer: false })
  const beforeSync = (await http_('GET', `/questions/${recover.id}`, { token: tokenA })).data.question
  q = await waitForStatus(recover.id, 'open')
  check('Unreported funding is recovered from chain events', beforeSync.status === 'draft' && q.status === 'open' && q.rewardUsdc === '0.01')

  // ---------- Expiry and refund ----------
  const exp = await fundQuestion(tokenA, { title: 'Expiry check: refund after the deadline passes without payment', body: 'This question will expire before anyone is paid, so the asker takes the reward back.', tags: ['Refund'], rewardUsdc: '0.05', durationSeconds: 75 }, { tellServer: true })
  q = await waitForStatus(exp.id, 'open')
  const expEscrow = q.escrow!
  const exAns = await postSignedAnswer(tokenB, exp.id, expEscrow, B, 'An answer that arrives, but the asker never accepts it.')
  check('Answer accepted before the deadline', exAns.r.status === 201)
  const waitMs = Number(exp.deadline) * 1000 - Date.now() + 4000
  console.log(`      waiting ${Math.ceil(waitMs / 1000)}s for the deadline...`)
  await sleep(Math.max(waitMs, 0))
  check('Answers close at the deadline', (await postSignedAnswer(tokenC, exp.id, expEscrow, C, 'too late')).r.status === 409)
  const expAnswer = (await http_('GET', `/questions/${exp.id}`)).data.posts.find((p) => p.id === exAns.answerId)
  await expectRevert('Award at/after the deadline blocked', () => pub.simulateContract({ account: A.address, address: expEscrow, abi: escrowAbi, functionName: 'award', args: [exAns.answerId, expAnswer!.textHash!, getAddress(B.address), exAns.signature] }), 'DeadlinePassed')
  await expectRevert('Only the asker can refund (Wallet B blocked)', () => pub.simulateContract({ account: B.address, address: expEscrow, abi: escrowAbi, functionName: 'refund' }), 'NotOwner')
  q = (await http_('GET', `/questions/${exp.id}`)).data.question
  check('Thread shows Refund available after expiry', q.status === 'refund_available')
  const aBefore = await balance(A.address)
  const refund = await send('refund 0.05 USDC to Wallet A', A, { address: expEscrow, abi: escrowAbi, functionName: 'refund' })
  await http_('POST', `/questions/${exp.id}/tx`, { token: tokenA, body: { hash: refund.hash, kind: 'refund' } })
  q = await waitForStatus(exp.id, 'refunded')
  const aAfter = await balance(A.address)
  const fee = refund.receipt.gasUsed * refund.receipt.effectiveGasPrice
  check('Refund returns the full 0.05 USDC (net of the network fee)', q.status === 'refunded' && aAfter - aBefore + fee === 5n * 10n ** 16n, `fee ${fee} wei`)
  await expectRevert('Award after refund blocked', () => pub.simulateContract({ account: A.address, address: expEscrow, abi: escrowAbi, functionName: 'award', args: [exAns.answerId, expAnswer!.textHash!, getAddress(B.address), exAns.signature] }), 'AlreadySettled')
  check('Refunded thread remains readable', (await http_('GET', `/questions/${exp.id}`)).data.posts.length === 1)

  // ---------- Report ----------
  const failed = results.filter((r) => !r.ok)
  mkdirSync('docs', { recursive: true })
  const lines = [
    '# Arc Testnet end-to-end report',
    '',
    `Network: Arc Testnet (chain ID ${arcTestnet.id}). Factory: [${FACTORY}](${net.explorerBase}/address/${FACTORY}).`,
    `Wallet A (asker): \`${A.address}\`. Wallet B (answerer): \`${B.address}\`. Wallet C (bystander): \`${C.address}\`.`,
    '',
    `Result: ${results.length - failed.length} of ${results.length} checks passed.`,
    '',
    '| Check | Result |',
    '| --- | --- |',
    ...results.map((r) => `| ${r.name.replace(/\|/g, '/')} | ${r.ok ? 'Pass' : 'FAIL'} |`),
    '',
    '## Transactions',
    '',
    ...txs.map((t) => `- ${t.label}: [${t.hash}](${net.explorerBase}/tx/${t.hash})`),
    '',
  ]
  writeFileSync('docs/e2e-testnet-report.md', lines.join('\n'))
  console.log(`\n${results.length - failed.length}/${results.length} checks passed. Report: docs/e2e-testnet-report.md`)
  process.exit(failed.length ? 1 : 0)
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})
