import { useCallback } from 'react'
import { useAccount, useSwitchChain } from 'wagmi'
import { useModal } from 'connectkit'
import { announce } from '@/lib/announce'
import { APP_CHAIN_ID, CHAIN_ID, NETWORK } from '@/lib/threadperk/active'
import { useAuth } from './useAuth'

/**
 * Walks the person through connect, network switch and sign-in before a write.
 * Returns true only when a signed-in wallet on the right network is ready.
 */
export function useWalletReady() {
  const { address, chainId, isConnected } = useAccount()
  const { switchChainAsync } = useSwitchChain()
  const { setOpen } = useModal()
  const { signedInAddress, signIn } = useAuth()

  const ready = isConnected && chainId === CHAIN_ID && !!signedInAddress && signedInAddress.toLowerCase() === address?.toLowerCase()

  const ensureReady = useCallback(async (): Promise<boolean> => {
    if (!isConnected) {
      announce('Connect your wallet to continue.')
      setOpen(true)
      return false
    }
    if (chainId !== CHAIN_ID) {
      try {
        await switchChainAsync({ chainId: APP_CHAIN_ID })
        announce(`Switched to ${NETWORK.label}. Sign in again to continue.`)
      } catch {
        announce(`Switch your wallet to ${NETWORK.label} to continue.`, true)
      }
      return false
    }
    if (!signedInAddress) return signIn()
    return true
  }, [isConnected, chainId, switchChainAsync, setOpen, signedInAddress, signIn])

  return { ready, ensureReady, address, signedInAddress }
}
