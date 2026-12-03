# ThreadPerk deployment

ThreadPerk targets Arc Mainnet (chain ID 5042). The full end-to-end run is done on Arc Testnet (chain ID 5042002) with separate addresses, a separate database and separate explorer links.

| | Arc Testnet | Arc Mainnet |
| --- | --- | --- |
| Chain ID | 5042002 | 5042 |
| RPC | https://rpc.testnet.arc.io | https://rpc.mainnet.arc.io |
| Explorer | https://explorer.testnet.arc.io | https://explorer.arc.io |
| Contract addresses | `deployments/arc-testnet.json` | `deployments/arc-mainnet.json` (empty until you deploy) |
| Database | `threadperk_testnet` | `threadperk_mainnet` |
| App setting | `VITE_THREADPERK_NETWORK=testnet` | `VITE_THREADPERK_NETWORK=mainnet` |

## Contracts

- `ThreadPerkFactory` has no owner and no fee. `createQuestion` creates one escrow per question and funds it in the same transaction, using native USDC (18-decimal `msg.value`). The pair (asker, question ID) can only be funded once, so a retried publish reverts instead of making a second deposit.
- `ThreadPerkEscrow` holds exactly one question's reward. The asker is its permanent owner. Before the deadline the owner can award the full amount to one other wallet whose EIP-712 answer signature (EOA or ERC-1271 smart wallet) checks out. At or after the deadline only the owner can refund. Award and refund are mutually exclusive, and a failed transfer reverts and leaves the reward unsettled. The platform has no withdrawal authority.
- Answer signatures use the domain `ThreadPerk` / `1` / chain ID / that question's escrow, and sign `Answer(bytes32 answerId, bytes32 textHash, address author)`.

Run the Solidity tests with `bun run contracts:test`.

## Arc Testnet (already deployed)

Factory `0x359ca8cb7a623f027ceb5b347a939cb408384273`, recorded in `deployments/arc-testnet.json`. The two-wallet run is in `docs/e2e-testnet-report.md`, with a transaction link for every step.

## Arc Mainnet

> Warning: Transactions on mainnet involve real funds and, once submitted, are irreversible. Arc Studio may generate or edit code or configuration that references mainnet, but Arc Studio does not deploy to, transact on, sign for, fund, or otherwise interact with mainnet on your behalf. Any code used for mainnet must be independently reviewed, tested, validated, deployed, and operated by you outside of Arc Studio. You are solely responsible for any losses, errors, or other consequences resulting from your use of any code, configuration, or output generated or edited through Arc Studio in connection with mainnet. Before proceeding, you should first use testnet, obtain an independent professional audit, and carefully review all wallet addresses, contract addresses, chain settings, permissions, and other configuration details. Only continue to mainnet after you have completed your independent review and have determined that you want to proceed.

You deploy from your own wallet. Nothing in this repository holds a mainnet key.

1. Get an independent professional audit of `contracts/ThreadPerkFactory.sol` and `contracts/ThreadPerkEscrow.sol`, and review every address and setting below.
2. Fund your deployer wallet with USDC on Arc Mainnet (gas is paid in USDC).
3. Put your deployer key in an environment variable. Never paste it into a command or commit it.

   ```bash
   export PRIVATE_KEY=...   # your own deployer key
   forge create contracts/ThreadPerkFactory.sol:ThreadPerkFactory \
     --rpc-url https://rpc.mainnet.arc.io \
     --private-key $PRIVATE_KEY \
     --broadcast
   ```

   A Foundry keystore (`cast wallet import`, then `--account <name>`) is safer than a key in your shell.
4. Record the result in `deployments/arc-mainnet.json`: `factory` (the "Deployed to" address), `deployTx` (the transaction hash) and `deployBlock` (`cast receipt <deployTx> blockNumber --rpc-url https://rpc.mainnet.arc.io`).
5. Create the mainnet database (the API creates `threadperk_mainnet` on first start if the Postgres user may create databases) and start both processes with the mainnet setting:

   ```bash
   VITE_THREADPERK_NETWORK=mainnet THREADPERK_ALLOWED_ORIGINS=https://your-domain bun run build
   VITE_THREADPERK_NETWORK=mainnet THREADPERK_ALLOWED_ORIGINS=https://your-domain bun run server
   ```

   The server serves `dist/` and the API on one port. Put it behind HTTPS on the domain you list in `THREADPERK_ALLOWED_ORIGINS`: sign-in is only accepted from allowed origins.
6. Open the app and confirm the header says Arc Mainnet. Fund a small first question yourself and walk through answer, accept and receipt before announcing it.

Static-only hosts (Netlify, Vercel) cannot run the API. Host the API on a server with PostgreSQL and point `/api` at it.

## Operations notes

- The API reconciles its database from confirmed contract events every 15 seconds and on every refresh of an affected thread. A funding transaction the API never heard about is recovered from the factory.
- Back up the PostgreSQL volume. Discussion text is stored there; the money is onchain.
- For heavy traffic, set your own RPC provider with `RPC_URL_Arc` (mainnet) or `RPC_URL_Arc_Testnet`.
