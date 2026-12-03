# ThreadPerk

A coffee for the answer that works. ThreadPerk is a question-and-answer board where someone posts a problem, funds a USDC reward up front, and pays the answer that solved it. Solved threads stay public and searchable. It runs on Arc (Arc Testnet and Arc Mainnet).

Built with [Arc Studio](https://studio.arc.io)

## What you can do

- Browse and search questions by title, tag or answer text, and sort by newest or highest reward. Reading needs no wallet.
- Connect a wallet and sign in with a free message. No gas is spent to sign in.
- Ask a question, set a USDC reward and a deadline (seven days by default), review the network fee, and fund it with one wallet transaction.
- Answer in Markdown with code blocks. Posting an answer is a free wallet signature.
- Ask follow-up questions in comments, and let the asker add clarifications to their own question.
- Accept the answer that worked. The full reward goes straight to that answer's author wallet, and the thread is marked Paid with a receipt link.
- If the deadline passes without a winner, only the asker can take the reward back.

## Tech stack

React 18, Vite, TypeScript, Tailwind CSS, wagmi, viem, ConnectKit, Bun, PostgreSQL, Solidity 0.8.28 with Foundry.

## Development

Prerequisites: [Bun](https://bun.sh), [Foundry](https://book.getfoundry.sh), and Docker (or any PostgreSQL 14+ server).

```bash
bun install

# PostgreSQL (data lives in a named volume)
docker run -d --name threadperk-pg --restart unless-stopped \
  -e POSTGRES_PASSWORD=postgres -e POSTGRES_DB=threadperk_testnet \
  -v threadperk_pgdata:/var/lib/postgresql -p 5432:5432 postgres:18-alpine

bun run server   # API on :3001
bun run dev      # app on :5173, proxies /api to the API
```

### Environment variables

| Name | Purpose |
| --- | --- |
| `VITE_THREADPERK_NETWORK` | `testnet` (default) or `mainnet`. Chooses the chain, the deployed contracts and the database. |
| `DATABASE_URL_THREADPERK` | PostgreSQL connection string. Defaults to a local database named after the network. |
| `VITE_API_BASE_URL` | Public URL of the API when the app is hosted separately from it. Defaults to the same-origin `/api`. |
| `THREADPERK_PORT` | API port. Defaults to 3001. |
| `THREADPERK_ALLOWED_ORIGINS` | Comma-separated site origins allowed to sign in, for example your production domain. |
| `THREADPERK_MIN_DEADLINE_SECONDS` | Shortest allowed answer window. Defaults to 3600. |
| `RPC_URL_Arc_Testnet`, `RPC_URL_Arc` | Optional RPC endpoints for the API. Public RPC is used when unset. |
| `RPC_PROXY_BASE_URL`, `RPC_PROXY_TOKEN`, `RPC_PROXY_CHAINS` | Provisioned by Arc Studio. Optional outside Arc Studio. |

### Build and test

```bash
bun run build              # production build (the API then serves ./dist)
bun run check              # lint and typecheck
bun run contracts:test     # Solidity tests
bun run contrast           # color contrast check for the theme
bun run e2e:testnet        # two-wallet end-to-end run on Arc Testnet
bun run ui:check           # real-browser check at 360, 390 and 1440 px
```

The end-to-end and browser checks use throwaway testnet keys from `.e2e-wallets.json` (git-ignored). See `docs/DEPLOYMENT.md` for deploying to Arc Mainnet.
