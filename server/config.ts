import { NETWORKS, resolveNetworkKey } from '../src/lib/threadperk/networks'
import { getChain } from '../src/onchain-facts'

export const networkKey = resolveNetworkKey(process.env.VITE_THREADPERK_NETWORK)
export const network = NETWORKS[networkKey]
export const chainId = network.chain.id

/** Chain key used by the RPC proxy variables (RPC_PROXY_CHAINS / RPC_URL_<key>). */
export const rpcChainKey = networkKey === 'mainnet' ? 'Arc' : 'Arc_Testnet'

export const PORT = Number(process.env.THREADPERK_PORT ?? 3001)
export const MIN_DEADLINE_SECONDS = Number(process.env.THREADPERK_MIN_DEADLINE_SECONDS ?? 3600)
export const MAX_DEADLINE_SECONDS = 90 * 86400

export function resolveRpcUrl(): string {
  const direct = process.env[`RPC_URL_${rpcChainKey}`]
  if (direct) return direct
  const proxyChains = (process.env.RPC_PROXY_CHAINS ?? '').split(',')
  if (process.env.RPC_PROXY_BASE_URL && proxyChains.includes(rpcChainKey)) {
    return `${process.env.RPC_PROXY_BASE_URL}/api/rpc/${rpcChainKey}?_rpc_token=${process.env.RPC_PROXY_TOKEN}`
  }
  const fact = getChain(chainId)
  const url = fact?.rpcUrls[0] ?? network.chain.rpcUrls.default.http[0]
  return url
}

export function databaseUrl(): string {
  return (
    process.env.DATABASE_URL_THREADPERK ??
    `postgres://postgres:postgres@127.0.0.1:5432/threadperk_${networkKey}`
  )
}

const EXTRA_ORIGINS = (process.env.THREADPERK_ALLOWED_ORIGINS ?? '')
  .split(',')
  .map((o) => o.trim())
  .filter(Boolean)

const STUDIO_HOST = /^https:\/\/([a-z0-9-]+\.)*(preview\.studio\.arc\.io|studio\.arc\.io)$/
const PROD_HOST = /^https:\/\/threadperk\.vercel\.app$/
const LOCAL_HOST = /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/

/** Browser origins allowed to complete a sign-in. Anything else is rejected. */
export function isAllowedOrigin(origin: string | null): origin is string {
  if (!origin) return false
  return EXTRA_ORIGINS.includes(origin) || PROD_HOST.test(origin) || STUDIO_HOST.test(origin) || LOCAL_HOST.test(origin)
}
