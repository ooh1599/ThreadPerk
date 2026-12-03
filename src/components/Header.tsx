import { ConnectKitButton } from 'connectkit'
import { useAccount, useSwitchChain } from 'wagmi'
import { Wallet } from 'lucide-react'
import { Link } from '@/lib/router'
import { shortAddress } from '@/lib/threadperk/format'
import { CHAIN_ID, NETWORK } from '@/lib/threadperk/active'
import { useAuth } from '@/hooks/useAuth'
import { Button, Spinner } from './ui'
import { Logo } from './Logo'

function WalletControl() {
  const { chainId } = useAccount()
  const { switchChain, isPending: switching } = useSwitchChain()
  const { signedInAddress, signIn, signOut, signingIn, signInError } = useAuth()

  return (
    <ConnectKitButton.Custom>
      {({ isConnected, show, address }) => {
        if (!isConnected || !address) {
          return (
            <Button variant="secondary" onClick={show}>
              <Wallet aria-hidden className="h-4 w-4" />
              Connect wallet
            </Button>
          )
        }
        const chip = (
          <Button variant="secondary" onClick={show} aria-label={`Wallet ${address}. Open wallet menu`} className="font-mono text-sm">
            {shortAddress(address)}
          </Button>
        )
        if (chainId !== CHAIN_ID) {
          return (
            <div className="flex flex-wrap items-center justify-end gap-2">
              {chip}
              <Button variant="primary" disabled={switching} onClick={() => switchChain({ chainId: CHAIN_ID })}>
                {switching ? <Spinner /> : null}
                Switch to {NETWORK.label}
              </Button>
            </div>
          )
        }
        return (
          <div className="flex flex-wrap items-center justify-end gap-2">
            {chip}
            {signedInAddress ? (
              <Button variant="ghost" onClick={signOut}>
                Sign out
              </Button>
            ) : (
              <Button variant="secondary" disabled={signingIn} onClick={() => void signIn()}>
                {signingIn ? <Spinner /> : null}
                {signingIn ? 'Check your wallet' : signInError ? 'Try signing in again' : 'Sign in'}
              </Button>
            )}
          </div>
        )
      }}
    </ConnectKitButton.Custom>
  )
}

export function Header() {
  return (
    <header className="border-b border-line bg-porcelain">
      <div className="mx-auto flex w-full max-w-5xl flex-wrap items-center justify-between gap-x-4 gap-y-2 px-4 py-3">
        <Link to="/" className="inline-flex min-h-tap items-center rounded-lg">
          <Logo />
        </Link>
        <div className="flex flex-wrap items-center justify-end gap-3">
          <span className="inline-flex min-h-8 items-center gap-2 rounded-md border border-line px-2.5 text-sm font-bold text-espresso" title={`Chain ID ${CHAIN_ID}`}>
            <span aria-hidden className="h-2 w-2 rounded-full bg-paid-text" />
            <span className="sr-only">Active network: </span>
            {NETWORK.label}
          </span>
          <WalletControl />
        </div>
      </div>
    </header>
  )
}
