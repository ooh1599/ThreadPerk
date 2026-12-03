import { useEffect, useState } from 'react'
import { usePublicClient } from 'wagmi'
import { APP_CHAIN_ID } from '@/lib/threadperk/active'

export interface FeeState {
  /** Estimated network fee in 18-decimal native USDC, or null while loading or unavailable. */
  fee: bigint | null
  loading: boolean
  error: string | null
}

interface Settled {
  key: string
  fee: bigint | null
  error: string | null
}

/** Estimates `gas x gas price` for a transaction. The estimate also surfaces reverts before the wallet opens. */
export function useFee(estimateGas: (() => Promise<bigint>) | null, key: string): FeeState {
  const client = usePublicClient({ chainId: APP_CHAIN_ID })
  const [settled, setSettled] = useState<Settled | null>(null)
  const enabled = !!estimateGas && !!client

  useEffect(() => {
    if (!estimateGas || !client) return
    let cancelled = false
    void (async () => {
      try {
        const [gas, price] = await Promise.all([estimateGas(), client.getGasPrice()])
        if (!cancelled) setSettled({ key, fee: gas * price, error: null })
      } catch (error) {
        if (!cancelled) setSettled({ key, fee: null, error: error instanceof Error ? error.message : String(error) })
      }
    })()
    return () => {
      cancelled = true
    }
    // The estimator closes over the same inputs that make up `key`.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, client])

  if (!enabled) return { fee: null, loading: false, error: null }
  if (!settled || settled.key !== key) return { fee: null, loading: true, error: null }
  return { fee: settled.fee, loading: false, error: settled.error }
}
