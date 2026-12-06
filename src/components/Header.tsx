import { ConnectKitButton } from 'connectkit'
import { useAccount, useSwitchChain } from 'wagmi'
import { Plus, Wallet } from 'lucide-react'
import { Link, useLocation } from '@/lib/router'
import { shortAddress } from '@/lib/threadperk/format'
import { CHAIN_ID, NETWORK } from '@/lib/threadperk/active'
import { useAuth } from '@/hooks/useAuth'
import { Button, ButtonLink, Spinner } from './ui'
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
              <Wallet aria-hidden className="h-4 w-4 text-terracotta" />
              Connect wallet
            </Button>
          )
        }
        const chip = (
          <Button variant="secondary" onClick={show} aria-label={`Wallet ${address}. Open wallet menu`} className="font-mono text-sm">
            <span aria-hidden className="h-2 w-2 rounded-full bg-paid-text" />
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
  const { path } = useLocation()
  const onAsk = path === '/ask'

  return (
    <header className="sticky top-0 z-30 border-b border-line/90 bg-porcelain/90 backdrop-blur-md">
      <div className="mx-auto flex w-full max-w-5xl flex-wrap items-center justify-between gap-x-4 gap-y-2.5 px-4 py-3">
        <Link to="/" className="inline-flex min-h-tap items-center rounded-xl transition-opacity hover:opacity-90">
          <Logo height={36} />
        </Link>
        <div className="flex flex-wrap items-center justify-end gap-2.5 sm:gap-3">
          <span
            className="inline-flex min-h-9 items-center gap-2 rounded-full border border-line bg-paper px-3 text-xs font-bold text-espresso sm:text-sm"
            title={`Chain ID ${CHAIN_ID}`}
          >
            <span aria-hidden className="h-2 w-2 rounded-full bg-paid-text shadow-[0_0_0_3px_rgba(31,100,68,0.16)]" />
            <span className="sr-only">Active network: </span>
            {NETWORK.label}
          </span>
          {!onAsk ? (
            <ButtonLink to="/ask" variant="primary" className="hidden sm:inline-flex">
              <Plus aria-hidden className="h-4 w-4" strokeWidth={2.6} />
              Ask
            </ButtonLink>
          ) : null}
          <WalletControl />
        </div>
      </div>
    </header>
  )
}
