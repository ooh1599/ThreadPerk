import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { useAccount, useSignMessage } from 'wagmi'
import { createSiweMessage } from 'viem/siwe'
import { api, setAuthToken } from '@/lib/api'
import { announce } from '@/lib/announce'
import { describeTxError } from '@/lib/errors'
import { CHAIN_ID, NETWORK } from '@/lib/threadperk/active'

interface StoredSession {
  token: string
  address: `0x${string}`
  chainId: number
  expiresAt: string
}

interface AuthValue {
  session: StoredSession | null
  signedInAddress: `0x${string}` | null
  signingIn: boolean
  signInError: string | null
  signIn: () => Promise<boolean>
  signOut: () => void
}

const STORAGE_KEY = `threadperk-session-${NETWORK.key}`
const AuthContext = createContext<AuthValue | null>(null)

function loadStored(): StoredSession | null {
  try {
    const raw = sessionStorage.getItem(STORAGE_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as StoredSession
    return new Date(parsed.expiresAt).getTime() > Date.now() ? parsed : null
  } catch {
    return null
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const { address, chainId, status } = useAccount()
  const { signMessageAsync } = useSignMessage()
  const [session, setSession] = useState<StoredSession | null>(() => {
    const stored = loadStored()
    setAuthToken(stored?.token ?? null)
    return stored
  })
  const [signingIn, setSigningIn] = useState(false)
  const [signInError, setSignInError] = useState<string | null>(null)

  const clear = useCallback((message?: string) => {
    setSession(null)
    if (message) announce(message, true)
  }, [])

  // A new account or network always requires a fresh sign-in, even if the person switches back.
  const settled = status !== 'connecting' && status !== 'reconnecting'
  const mismatch = !!session && settled && (status === 'disconnected' || address?.toLowerCase() !== session.address.toLowerCase() || chainId !== session.chainId)

  useEffect(() => {
    if (!mismatch) return
    void api.logout().catch(() => undefined)
    setAuthToken(null)
    sessionStorage.removeItem(STORAGE_KEY)
    setSession(null)
  }, [mismatch])

  // Keep the stored token and the API client in step with the session.
  useEffect(() => {
    setAuthToken(session?.token ?? null)
    if (!session) sessionStorage.removeItem(STORAGE_KEY)
  }, [session])
  const hadSession = useRef(false)
  useEffect(() => {
    if (hadSession.current && !session && mismatch === false) announce('You are signed out. Sign in again to continue.', true)
    hadSession.current = !!session
  }, [session, mismatch])

  useEffect(() => {
    const onUnauthorized = () => clear('Your sign-in expired. Sign in again to continue.')
    window.addEventListener('tp:unauthorized', onUnauthorized)
    return () => window.removeEventListener('tp:unauthorized', onUnauthorized)
  }, [clear])

  const signIn = useCallback(async () => {
    if (!address) return false
    setSigningIn(true)
    setSignInError(null)
    try {
      const { nonce } = await api.nonce()
      const now = new Date()
      const message = createSiweMessage({
        address,
        chainId: CHAIN_ID,
        domain: window.location.host,
        nonce,
        uri: window.location.origin,
        version: '1',
        statement: 'Sign in to ThreadPerk. This does not cost gas and does not move funds.',
        issuedAt: now,
        expirationTime: new Date(now.getTime() + 10 * 60 * 1000),
      })
      const signature = await signMessageAsync({ message })
      const result = await api.verify(message, signature)
      const stored: StoredSession = { token: result.token, address: result.address, chainId: result.chainId, expiresAt: result.expiresAt }
      sessionStorage.setItem(STORAGE_KEY, JSON.stringify(stored))
      setAuthToken(stored.token)
      setSession(stored)
      announce('Signed in with your wallet.')
      return true
    } catch (error) {
      const parsed = describeTxError(error)
      const message =
        parsed.kind === 'cancelled'
          ? 'Sign-in cancelled. You can still read every thread.'
          : error instanceof Error && 'status' in error
            ? error.message
            : 'Sign-in failed. Please try again.'
      setSignInError(message)
      announce(message, true)
      return false
    } finally {
      setSigningIn(false)
    }
  }, [address, signMessageAsync])

  const signOut = useCallback(() => {
    void api.logout().catch(() => undefined)
    clear()
  }, [clear])

  const value = useMemo<AuthValue>(
    () => ({ session, signedInAddress: session?.address ?? null, signingIn, signInError, signIn, signOut }),
    [session, signingIn, signInError, signIn, signOut],
  )
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth(): AuthValue {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider')
  return ctx
}
