import { useEffect } from 'react'
import { useLocation } from '@/lib/router'
import { AuthProvider } from '@/hooks/useAuth'
import { Header } from '@/components/Header'
import { LiveRegion } from '@/components/LiveRegion'
import Feed from '@/pages/Feed'
import Ask from '@/pages/Ask'
import Thread from '@/pages/Thread'

function Routes() {
  const { path } = useLocation()
  const thread = /^\/q\/([0-9a-fA-F-]{36})\/?$/.exec(path)
  useEffect(() => {
    document.title = path === '/ask' ? 'Ask a question · ThreadPerk' : 'ThreadPerk: a coffee for the answer that works'
  }, [path])
  if (thread) return <Thread key={thread[1]} id={thread[1]} />
  if (path === '/ask') return <Ask />
  return <Feed />
}

export default function App() {
  return (
    <AuthProvider>
      <a href="#main" className="tp-sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-50 focus:rounded-lg focus:bg-espresso focus:px-4 focus:py-3 focus:text-paper">
        Skip to content
      </a>
      <Header />
      <main id="main" className="mx-auto w-full max-w-5xl px-4 pb-24 pt-6 sm:pt-8">
        <Routes />
      </main>
      <LiveRegion />
    </AuthProvider>
  )
}
