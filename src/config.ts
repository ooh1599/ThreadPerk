import { http, createConfig } from 'wagmi'
import { arc, arcTestnet } from 'viem/chains'
import { injected } from 'wagmi/connectors'
import { getChain } from './onchain-facts'
import { NETWORK } from './lib/threadperk/active'

const rpc = (id: number, fallback: string) => getChain(id)?.rpcUrls[0] ?? fallback

const chains = NETWORK.key === 'mainnet' ? ([arc, arcTestnet] as const) : ([arcTestnet, arc] as const)

export const config = createConfig({
  chains,
  connectors: [injected()],
  transports: {
    [arcTestnet.id]: http(rpc(arcTestnet.id, arcTestnet.rpcUrls.default.http[0])),
    [arc.id]: http(rpc(arc.id, arc.rpcUrls.default.http[0])),
  },
})
