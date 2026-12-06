import { useEffect } from 'react'
import { useLocation } from '@/lib/router'
import { AuthProvider } from '@/hooks/useAuth'
import { Header } from '@/components/Header'
import { LiveRegion } from '@/components/LiveRegion'
import { Logo } from '@/components/Logo'
import { NETWORK } from '@/lib/threadperk/active'
import Feed from '@/pages/Feed'
import Ask from '@/pages/Ask'
import Thread from '@/pages/Thread'

function Routes() {
  const { path } = useLocation()
  const thread = /^\/q\/([0-9a-fA-F-]{36})\/?$/.exec(path)
  useEffect(() => {
    document.title = path === '/ask' ? 'Ask a question · ThreadPerk' : 'ThreadPerk — A coffee for the answer that works'
  }, [path])
  if (thread) return <Thread key={thread[1]} id={thread[1]} />
  if (path === '/ask') return <Ask />
  return <Feed />
}

export default function App() {
  return (
    <AuthProvider>
      <div className="flex min-h-dvh flex-col">
        <a href="#main" className="tp-sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-50 focus:rounded-xl focus:bg-espresso focus:px-4 focus:py-3 focus:text-paper">
          Skip to content
        </a>
        <Header />
        <main id="main" className="mx-auto w-full max-w-5xl flex-1 px-4 pb-20 pt-6 sm:pt-8">
          <Routes />
        </main>
        <footer className="border-t border-line/80 bg-porcelain/70">
          <div className="mx-auto flex w-full max-w-5xl flex-col items-start justify-between gap-3 px-4 py-6 text-sm text-cocoa sm:flex-row sm:items-center">
            <div className="flex items-center gap-3">
              <Logo height={26} />
              <span className="hidden text-line sm:inline">|</span>
              <span className="hidden sm:inline">A coffee for the answer that works.</span>
            </div>
            <p className="text-xs sm:text-sm">Escrow-backed Q&amp;A on {NETWORK.label}</p>
          </div>
        </footer>
        <LiveRegion />
      </div>
    </AuthProvider>
  )
}
