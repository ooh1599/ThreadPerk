import { http, createConfig } from 'wagmi'
import { arc } from 'viem/chains'
import { injected } from 'wagmi/connectors'
import { getChain } from './onchain-facts'

const rpc = (id: number, fallback: string) => getChain(id)?.rpcUrls[0] ?? fallback

export const config = createConfig({
  chains: [arc],
  connectors: [injected()],
  transports: {
    [arc.id]: http(rpc(arc.id, arc.rpcUrls.default.http[0])),
  },
})
