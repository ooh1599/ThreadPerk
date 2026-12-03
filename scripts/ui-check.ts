/**
 * Real-browser check of ThreadPerk on Arc Testnet with two mock-wallet browser contexts.
 * The wallet is an EIP-1193 provider backed by the e2e test keys, so every signature and
 * transaction is real. Needs the Vite dev server (:5173) and the API (:3001).
 *
 *   bun run ui:check
 */
import { readFileSync, mkdirSync } from 'node:fs'
import { chromium, type BrowserContext, type Page } from 'playwright-core'
import { createPublicClient, createWalletClient, http, type Hex } from 'viem'
import { privateKeyToAccount, type PrivateKeyAccount } from 'viem/accounts'
import { arcTestnet } from 'viem/chains'

const BASE = process.env.UI_BASE ?? 'http://localhost:5173'
const RPC = 'https://rpc.testnet.arc.io'
const keys = JSON.parse(readFileSync('.e2e-wallets.json', 'utf8')) as Record<'A' | 'B', Hex>
const A = privateKeyToAccount(keys.A)
const B = privateKeyToAccount(keys.B)
const pub = createPublicClient({ chain: arcTestnet, transport: http(RPC) })
const VIEWPORTS = [
  { name: '360', width: 360, height: 740 },
  { name: '390', width: 390, height: 844 },
  { name: '1440', width: 1440, height: 900 },
]
const LONG_TITLE = 'Why does my ComfyUI workflow show a preview but never save the image after the VAE decode step when I queue it twice?'
mkdirSync('docs/screens', { recursive: true })

const results: { name: string; ok: boolean; detail?: string }[] = []
const check = (name: string, ok: boolean, detail?: string) => {
  results.push({ name, ok, detail })
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `  (${detail})` : ''}`)
}

async function newWalletContext(browser: Awaited<ReturnType<typeof chromium.launch>>, account: PrivateKeyAccount, viewport: { width: number; height: number }): Promise<BrowserContext> {
  const context = await browser.newContext({ viewport, deviceScaleFactor: 1 })
  const wallet = createWalletClient({ account, chain: arcTestnet, transport: http(RPC) })
  let rejectNext = false
  await context.exposeFunction('__tpRejectNext', () => {
    rejectNext = true
  })
  await context.exposeFunction('__tpRequest', async (method: string, params: unknown[] = []) => {
    switch (method) {
      case 'eth_requestAccounts':
      case 'eth_accounts':
        return [account.address]
      case 'eth_chainId':
        return '0x4cef52'
      case 'wallet_switchEthereumChain':
        return null
      case 'personal_sign': {
        const [data] = params as [Hex]
        return account.signMessage({ message: { raw: data } })
      }
      case 'eth_signTypedData_v4': {
        const typed = JSON.parse((params as [string, string])[1]) as { domain: Record<string, unknown>; types: Record<string, { name: string; type: string }[]>; primaryType: string; message: Record<string, unknown> }
        const { EIP712Domain: _domain, ...types } = typed.types
        void _domain
        return account.signTypedData({ domain: typed.domain, types, primaryType: typed.primaryType, message: typed.message })
      }
      case 'eth_sendTransaction': {
        if (rejectNext) {
          rejectNext = false
          throw new Error('USER_REJECTED')
        }
        const [tx] = params as [{ to: Hex; data?: Hex; value?: Hex; gas?: Hex }]
        return wallet.sendTransaction({ to: tx.to, data: tx.data, value: tx.value ? BigInt(tx.value) : undefined, gas: tx.gas ? BigInt(tx.gas) : undefined })
      }
      default:
        return (pub.request as (a: { method: string; params: unknown[] }) => Promise<unknown>)({ method, params })
    }
  })
  await context.addInitScript(() => {
    const listeners: Record<string, ((...a: unknown[]) => void)[]> = {}
    ;(window as unknown as { ethereum: unknown }).ethereum = {
      isMetaMask: true,
      request: async ({ method, params }: { method: string; params?: unknown[] }) => {
        try {
          return await (window as unknown as { __tpRequest: (m: string, p?: unknown[]) => Promise<unknown> }).__tpRequest(method, params)
        } catch (error) {
          if (String((error as Error).message).includes('USER_REJECTED')) throw Object.assign(new Error('User rejected the request.'), { code: 4001 })
          throw error
        }
      },
      on: (event: string, fn: (...a: unknown[]) => void) => ((listeners[event] ??= []).push(fn), undefined),
      removeListener: (event: string, fn: (...a: unknown[]) => void) => void (listeners[event] = (listeners[event] ?? []).filter((f) => f !== fn)),
    }
  })
  return context
}

async function connectAndSignIn(page: Page) {
  await page.getByRole('button', { name: 'Connect wallet' }).first().click()
  const option = page.getByRole('button', { name: /MetaMask|Browser Wallet|Injected/i }).first()
  await option.waitFor({ timeout: 10_000 })
  await option.click()
  await page.getByRole('button', { name: /^Sign in$/ }).waitFor({ timeout: 15_000 })
  await page.getByRole('button', { name: /^Sign in$/ }).click()
  await page.getByRole('button', { name: 'Sign out' }).waitFor({ timeout: 20_000 })
}

async function noOverflow(page: Page, label: string) {
  const { scroll, client } = await page.evaluate(() => ({ scroll: document.documentElement.scrollWidth, client: document.documentElement.clientWidth }))
  check(`No page-level horizontal scroll: ${label}`, scroll <= client, `${scroll} <= ${client}`)
}

async function axe(page: Page, label: string) {
  await page.addScriptTag({ path: 'node_modules/axe-core/axe.min.js' })
  const violations = await page.evaluate(async () => {
    const result = await (window as unknown as { axe: { run: (c?: unknown, o?: unknown) => Promise<{ violations: { id: string; nodes: unknown[] }[] }> } }).axe.run(document, { runOnly: ['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'] })
    return result.violations.map((v) => `${v.id}(${v.nodes.length})`)
  })
  check(`axe WCAG A/AA: ${label}`, violations.length === 0, violations.join(', '))
}

async function main() {
  const browser = await chromium.launch()
  try {
    // ---- Asker flow on a phone-sized viewport: real UI, real transactions ----
    const ctxA = await newWalletContext(browser, A, { width: 390, height: 844 })
    const page = await ctxA.newPage()
    const consoleErrors: string[] = []
    page.on('console', (m) => m.type() === 'error' && consoleErrors.push(m.text()))
    await page.goto(BASE)
    await page.getByRole('link', { name: 'Ask a question' }).first().waitFor()
    // Keyboard: Tab reaches a control that shows a visible focus ring.
    await page.keyboard.press('Tab')
    await page.keyboard.press('Tab')
    const focus = await page.evaluate(() => {
      const el = document.activeElement as HTMLElement
      const s = getComputedStyle(el)
      return { tag: el.tagName, style: s.outlineStyle, width: parseFloat(s.outlineWidth) }
    })
    check('Keyboard focus ring is visible', focus.style !== 'none' && focus.width >= 2, JSON.stringify(focus))

    await page.goto(`${BASE}/ask`)
    await page.getByLabel('Title').fill(LONG_TITLE)
    await page.getByLabel('Write your answer').count()
    await page.locator('#ask-body').fill('The Preview Image node shows the result, but the output folder stays empty.\n\n```\nKSampler -> VAE Decode -> Preview Image\n```')
    await page.getByLabel('Tags').fill('ComfyUI, Workflows')
    await page.getByLabel('Reward (USDC)').fill('0.10')
    await page.getByRole('button', { name: 'Fund & publish' }).click() // opens the wallet modal
    await page.getByRole('button', { name: /MetaMask|Browser Wallet|Injected/i }).first().click()
    await page.getByRole('button', { name: /^Sign in$/ }).click()
    await page.getByRole('button', { name: 'Sign out' }).waitFor({ timeout: 20_000 })
    check('Connect wallet and gas-free sign-in works', true)
    await page.getByRole('button', { name: 'Fund & publish' }).click()
    await page.getByRole('dialog').getByText('Estimated total leaving your wallet').waitFor({ timeout: 20_000 })
    check('Funding review shows deposit, network fee and total separately', (await page.getByRole('dialog').getByText('Reward deposit').count()) === 1 && (await page.getByRole('dialog').getByText('Estimated network fee').count()) === 1)
    await page.screenshot({ path: 'docs/screens/fund-review-390.png' })
    await noOverflow(page, 'funding review 390')
    await axe(page, 'funding review')
    // A closed wallet prompt is not a failure: the draft and the review stay intact.
    await page.evaluate(() => (window as unknown as { __tpRejectNext: () => Promise<void> }).__tpRejectNext())
    await page.getByRole('dialog').getByRole('button', { name: /^Fund 0\.10 USDC$/ }).click()
    await page.getByText('You closed the wallet before confirming').waitFor({ timeout: 15_000 })
    check('Cancelled wallet confirmation keeps the review open and offers a retry', (await page.getByRole('dialog').getByRole('button', { name: /^Fund 0\.10 USDC$/ }).isEnabled()))
    await page.keyboard.press('Escape')
    check('Escape closes the review and the draft is kept', (await page.getByRole('dialog').count()) === 0 && (await page.getByLabel('Title').inputValue()) === LONG_TITLE)

    // Real funding transaction through the UI.
    await page.getByRole('button', { name: 'Fund & publish' }).click()
    await page.getByRole('dialog').getByRole('button', { name: /^Fund 0\.10 USDC$/ }).click()
    await page.waitForURL(/\/q\/[0-9a-f-]{36}$/, { timeout: 30_000 })
    const threadUrl = page.url()
    await page.reload() // a pending transaction survives a refresh
    await page.getByRole('heading', { level: 1 }).waitFor()
    check('Thread is available straight after sending, even if reloaded while confirming', (await page.getByRole('heading', { level: 1 }).textContent()) === LONG_TITLE)
    await page.getByText('Open', { exact: true }).first().waitFor({ timeout: 60_000 })
    check('Funded from the UI: thread goes from Confirming to Open', true, threadUrl)
    await page.reload()
    await page.getByRole('heading', { level: 1 }).waitFor()
    check('Funded thread survives a reload', (await page.getByRole('heading', { level: 1 }).textContent()) === LONG_TITLE)

    // ---- Respondent in a second browser context ----
    const ctxB = await newWalletContext(browser, B, { width: 390, height: 844 })
    const pageB = await ctxB.newPage()
    await pageB.goto(threadUrl)
    await pageB.getByRole('heading', { level: 1 }).waitFor()
    await pageB.getByLabel('Write your answer').count()
    await connectAndSignIn(pageB)
    await pageB.locator('#answer-text').fill('Connect the decoded image to a **Save Image** node, then run the workflow again.\n\n```\nVAE Decode -> Save Image\n```')
    await pageB.getByRole('button', { name: 'Sign & post answer' }).click()
    await pageB.getByText('Answer by').first().waitFor({ timeout: 30_000 })
    check('Wallet B posts a signed answer from the UI (no gas)', true)
    const bBefore = await pub.getBalance({ address: B.address })

    // ---- Asker accepts and pays ----
    await page.reload()
    await page.getByRole('heading', { level: 1 }).waitFor()
    await page.getByRole('button', { name: 'Sign in' }).click().catch(() => undefined)
    await page.getByRole('button', { name: 'Sign out' }).waitFor({ timeout: 20_000 }).catch(async () => {
      await connectAndSignIn(page)
    })
    const accept = page.getByRole('button', { name: 'Accept & pay 0.10 USDC' })
    await accept.waitFor({ timeout: 20_000 })
    check('Asker sees Accept & pay next to the answer', true)
    pageB.close().catch(() => undefined)

    for (const vp of VIEWPORTS) {
      await page.setViewportSize({ width: vp.width, height: vp.height })
      await noOverflow(page, `open thread ${vp.name}`)
      await page.screenshot({ path: `docs/screens/thread-open-${vp.name}.png`, fullPage: true })
      await accept.click()
      await page.getByRole('dialog').getByText('Recipient wallet').waitFor()
      const fullAddress = await page.getByRole('dialog').getByText(B.address, { exact: false }).count()
      check(`Accept review shows the full recipient address at ${vp.name}px`, fullAddress > 0)
      await noOverflow(page, `payment review ${vp.name}`)
      await page.screenshot({ path: `docs/screens/payment-review-${vp.name}.png` })
      if (vp.name === '390') await axe(page, 'payment review')
      await page.keyboard.press('Escape')
    }

    // Layout stress: a 4-digit reward and a long title (display only, intercepted in the browser).
    await page.setViewportSize({ width: 360, height: 740 })
    await page.route('**/api/questions**', async (route) => {
      const res = await route.fetch()
      const text = (await res.text()).replace(/"rewardUsdc":"[^"]+"/g, '"rewardUsdc":"1,234.50"').replace(/"rewardWei":"\d+"/g, '"rewardWei":"1234500000000000000000"')
      await route.fulfill({ response: res, body: text })
    })
    await page.reload()
    await page.getByRole('heading', { level: 1 }).waitFor()
    await noOverflow(page, 'thread with a 4-digit reward at 360')
    await page.screenshot({ path: 'docs/screens/thread-4digit-360.png', fullPage: true })
    await page.getByRole('button', { name: /Accept & pay 1,234.50 USDC/ }).click()
    await page.getByRole('dialog').getByText('Recipient wallet').waitFor()
    await noOverflow(page, 'payment review with a 4-digit reward at 360')
    await page.screenshot({ path: 'docs/screens/payment-review-4digit-360.png' })
    await page.keyboard.press('Escape')
    await page.unroute('**/api/questions**')
    await page.reload()
    await page.getByRole('heading', { level: 1 }).waitFor()

    // Real award through the UI.
    await page.setViewportSize({ width: 390, height: 844 })
    await accept.click()
    await page.getByRole('dialog').getByRole('button', { name: 'Accept & pay 0.10 USDC' }).click()
    await page.getByText('Payment confirmed').first().waitFor({ timeout: 90_000 })
    check('Thread is marked Paid after the confirmed escrow event', true)
    const bAfter = await pub.getBalance({ address: B.address })
    check('Wallet B received exactly 0.10 USDC through the UI', bAfter - bBefore === 10n ** 17n, `${bAfter - bBefore} wei`)
    check('Accepted answer is pinned with its author and a receipt link', (await page.getByText('Accepted answer').count()) > 0 && (await page.getByRole('link', { name: 'View receipt' }).count()) > 0)
    await page.reload()
    await page.getByText('Payment confirmed').first().waitFor()
    check('Paid thread and receipt survive a reload', (await page.getByRole('link', { name: 'View receipt' }).count()) > 0)
    for (const vp of VIEWPORTS) {
      await page.setViewportSize({ width: vp.width, height: vp.height })
      await noOverflow(page, `paid thread ${vp.name}`)
      await page.screenshot({ path: `docs/screens/thread-paid-${vp.name}.png`, fullPage: true })
    }
    await axe(page, 'paid thread')

    // Feed
    for (const vp of VIEWPORTS) {
      await page.setViewportSize({ width: vp.width, height: vp.height })
      await page.goto(BASE)
      await page.getByRole('heading', { level: 2 }).first().waitFor()
      await noOverflow(page, `feed ${vp.name}`)
      await page.screenshot({ path: `docs/screens/feed-${vp.name}.png`, fullPage: true })
    }
    await axe(page, 'feed')
    const relevant = consoleErrors.filter((e) => !/favicon|fonts\.g|net::ERR|Failed to load resource/i.test(e))
    check('No console errors', relevant.length === 0, relevant.slice(0, 2).join(' | '))
  } finally {
    await browser.close()
  }
  const failed = results.filter((r) => !r.ok)
  console.log(`\n${results.length - failed.length}/${results.length} UI checks passed.`)
  process.exit(failed.length ? 1 : 0)
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})
