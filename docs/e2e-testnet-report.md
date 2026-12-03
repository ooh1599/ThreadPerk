# Arc Testnet end-to-end report

Network: Arc Testnet (chain ID 5042002). Factory: [0x359ca8cb7a623f027ceb5b347a939cb408384273](https://explorer.testnet.arc.io/address/0x359ca8cb7a623f027ceb5b347a939cb408384273).
Wallet A (asker): `0xF13033651bA102c34e6338DC8356AEcF851c1AE9`. Wallet B (answerer): `0x97D80Cdc5b1d50BA27Ab53FaCe7c0bc33a180998`. Wallet C (bystander): `0x8f7ee34f2766D5539227033387fdBc25391e952a`.

Result: 45 of 45 checks passed.

| Check | Result |
| --- | --- |
| SIWE: valid sign-in accepted | Pass |
| SIWE: nonce is single-use (replay rejected) | Pass |
| SIWE: unknown origin rejected | Pass |
| SIWE: wrong chain rejected | Pass |
| SIWE: wrong domain rejected | Pass |
| SIWE: expired message rejected | Pass |
| SIWE: signature from another wallet rejected | Pass |
| Write without sign-in rejected | Pass |
| Funded 2 USDC: thread is open and funded from the confirmed event | Pass |
| Escrow owner is Wallet A and holds exactly 2 USDC | Pass |
| Feed lists the funded question | Pass |
| Search finds it | Pass |
| Retried publish reverts (no second deposit) | Pass |
| prepare-fund after funding reports alreadyFunded | Pass |
| Wallet B posts a signed answer | Pass |
| Mismatched answer signature (text changed) rejected | Pass |
| Answer signed by another wallet rejected | Pass |
| Answer signed for a different escrow rejected | Pass |
| Asker cannot post an answer | Pass |
| Asker can add a clarification | Pass |
| Non-asker cannot add a question clarification | Pass |
| Follow-up reply nests under the answer | Pass |
| Thread shows 1 answer with its signed text hash | Pass |
| Non-asker cannot award | Pass |
| Non-asker cannot refund | Pass |
| Asker cannot refund before the deadline | Pass |
| Asker cannot pay their own wallet | Pass |
| Award with a tampered text hash is blocked | Pass |
| Rejected transaction is reported failed and the thread stays open | Pass |
| Wallet B received exactly 2 USDC | Pass |
| Thread is Paid with the accepted answer, recipient and receipt tx | Pass |
| Escrow is empty after payment | Pass |
| Second award attempt blocked | Pass |
| Refund after payment blocked | Pass |
| Answers are closed after payment | Pass |
| Paid thread and receipt survive a reload | Pass |
| Unreported funding is recovered from chain events | Pass |
| Answer accepted before the deadline | Pass |
| Answers close at the deadline | Pass |
| Award at/after the deadline blocked | Pass |
| Only the asker can refund (Wallet B blocked) | Pass |
| Thread shows Refund available after expiry | Pass |
| Refund returns the full 0.05 USDC (net of the network fee) | Pass |
| Award after refund blocked | Pass |
| Refunded thread remains readable | Pass |

## Transactions

- fund 2 USDC: [0xf1e9d02574671623e93fd54d1b3d41e78796dadfe85004aa9c74e5feea1a3566](https://explorer.testnet.arc.io/tx/0xf1e9d02574671623e93fd54d1b3d41e78796dadfe85004aa9c74e5feea1a3566)
- rejected award (tampered hash, reverted): [0x95102ef1dd583fa09a1b18843c68fb59849caabe1616d5416d04602882bb5cac](https://explorer.testnet.arc.io/tx/0x95102ef1dd583fa09a1b18843c68fb59849caabe1616d5416d04602882bb5cac)
- award 2 USDC to Wallet B: [0x78e79381f1f2592d82f4e2eece7ec4965868e57b4d41c60c2cf7dabaaf1723d4](https://explorer.testnet.arc.io/tx/0x78e79381f1f2592d82f4e2eece7ec4965868e57b4d41c60c2cf7dabaaf1723d4)
- fund 0.01 USDC: [0xacd0e3693724e492b52c1e75f570fb8d85839f5f279beab73ab34c0c4747b5a3](https://explorer.testnet.arc.io/tx/0xacd0e3693724e492b52c1e75f570fb8d85839f5f279beab73ab34c0c4747b5a3)
- fund 0.05 USDC: [0x9fbb44ea20cb7e2d4f50c9d2dedee9ba898e58268f5d88fdeb42ab7138254a1e](https://explorer.testnet.arc.io/tx/0x9fbb44ea20cb7e2d4f50c9d2dedee9ba898e58268f5d88fdeb42ab7138254a1e)
- refund 0.05 USDC to Wallet A: [0xe6208ce3bee834f4d4319d0fafeffd591fffce518bc1672f18a0f772889820fa](https://explorer.testnet.arc.io/tx/0xe6208ce3bee834f4d4319d0fafeffd591fffce518bc1672f18a0f772889820fa)
