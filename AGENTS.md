# ThreadPerk

> Built with Arc Studio. Project memory for future agents and humans.

## What this app does

Q&A board ("A coffee for the answer that works."). The asker funds a USDC reward in a per-question escrow, respondents post EIP-712 signed answers, the asker awards 100% to one answer, or refunds after the deadline. Discussion lives in PostgreSQL; money lives onchain.

## Tech stack

- Frontend: React 18, Vite, TypeScript, Tailwind (colors from `src/theme/tokens.json`), wagmi v2, viem, ConnectKit (injected wallets).
- Backend: Bun (`server/`), PostgreSQL via `Bun.sql`, SIWE (EIP-4361) sessions, chain reconciliation. Run `bun run server`. Vite proxies `/api` to port 3001 and strips the prefix.
- Contracts: `contracts/ThreadPerkFactory.sol`, `contracts/ThreadPerkEscrow.sol`, tests in `contracts/test/ThreadPerk.t.sol`.
- Chains: Arc Testnet 5042002 (deployed) and Arc Mainnet 5042 (config only, deploy by the operator).

## Deployments

| Network | Factory | Deploy block |
| --- | --- | --- |
| Arc Testnet | `0x359ca8cb7a623f027ceb5b347a939cb408384273` | 75408850 |
| Arc Mainnet | `0xfd6111742590f7b251403ac254ae8f56620d6b70` | 34944998 |

Addresses are loaded from `deployments/arc-<network>.json`. Never hardcode them in source.

## Key files

- `src/lib/threadperk/` shared by app and server: `networks.ts`, `abi.ts`, `typed.ts` (answer signature), `rules.ts` (limits, DTOs), `format.ts`.
- `server/` API: `auth.ts` (SIWE), `questions.ts` (routes logic), `chain.ts` (reconcile from events), `db.ts` (schema).
- `src/pages/` Feed, Ask, Thread. `src/components/` UI, dialogs for funding, award and refund.
- `scripts/e2e-testnet.ts` (two-wallet run), `scripts/ui-check.ts` (browser checks), `scripts/contrast.ts`.

## Decisions to keep

- Native USDC has 18 decimals for `msg.value`; display uses the 6-decimal view through `@/onchain-money`. Never add the two views together.
- A question becomes funded, paid or refunded only after the matching confirmed contract state/event. The client never marks money state.
- Writes need a SIWE session bound to the wallet and chain. A changed account or network drops the session.
- Testnet and mainnet use separate databases (`threadperk_testnet`, `threadperk_mainnet`).
- The logo is an SVG recreation (`src/components/Logo.tsx`, `public/favicon.svg`): the supplied logo file was not available in the workspace. Swap in the original artwork there when it is added.

## Testing notes

- `.e2e-wallets.json` holds throwaway testnet keys (git-ignored). Fund wallet A from the Arc Studio faucet before `bun run e2e:testnet`.
- The browser check needs Chromium libraries; see `scripts/ui-check.ts` header.

## To run

```bash
bun install
bun run server
bun run dev
```
