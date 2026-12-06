/**
 * Network-specific configuration. Deployed addresses live in `deployments/*.json`
 * so testnet and mainnet never share an address, a database or an explorer link.
 * Shared by the browser app and the backend: keep imports relative.
 */
import { arc, arcTestnet } from 'viem/chains'
import testnetDeployment from '../../../deployments/arc-testnet.json'
import mainnetDeployment from '../../../deployments/arc-mainnet.json'

export type NetworkKey = 'testnet' | 'mainnet'

export interface Deployment {
  network: NetworkKey
  chainId: number
  factory: `0x${string}` | null
  deployBlock: number | null
  deployTx: string | null
}

export interface NetworkConfig {
  key: NetworkKey
  label: string
  chain: typeof arc | typeof arcTestnet
  deployment: Deployment
  explorerBase: string
}

export const NETWORKS: Record<NetworkKey, NetworkConfig> = {
  testnet: {
    key: 'testnet',
    label: 'Arc Testnet',
    chain: arcTestnet,
    deployment: testnetDeployment as Deployment,
    explorerBase: 'https://explorer.testnet.arc.io',
  },
  mainnet: {
    key: 'mainnet',
    label: 'Arc Mainnet',
    chain: arc,
    deployment: mainnetDeployment as Deployment,
    explorerBase: 'https://explorer.arc.io',
  },
}

export function resolveNetworkKey(raw: string | undefined): NetworkKey {
  return raw === 'testnet' ? 'testnet' : 'mainnet'
}

export function txUrl(network: NetworkConfig, hash: string): string {
  return `${network.explorerBase}/tx/${hash}`
}

export function addressUrl(network: NetworkConfig, address: string): string {
  return `${network.explorerBase}/address/${address}`
}
