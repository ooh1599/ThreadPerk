import { NETWORKS, resolveNetworkKey, type NetworkConfig } from './networks'

/** The network this build of the app talks to. Set VITE_THREADPERK_NETWORK=mainnet for Arc Mainnet. */
export const NETWORK: NetworkConfig = NETWORKS[resolveNetworkKey(import.meta.env.VITE_THREADPERK_NETWORK as string | undefined)]
export const CHAIN_ID: number = NETWORK.chain.id
export const FACTORY: `0x${string}` | null = NETWORK.deployment.factory

/** wagmi's typed chain-id union needs the literal ids. */
export type AppChainId = 5042 | 5042002
export const APP_CHAIN_ID = CHAIN_ID as AppChainId
