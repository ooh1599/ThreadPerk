import { useEffect, useState } from 'react'
import { subscribeAnnouncements } from '@/lib/announce'

/** Screen-reader announcements for pending, confirmed and failed operations. */
export function LiveRegion() {
  const [polite, setPolite] = useState('')
  const [assertive, setAssertive] = useState('')
  useEffect(
    () =>
      subscribeAnnouncements((message, isAssertive) => {
        // Clear first so repeating the same message is announced again.
        const set = isAssertive ? setAssertive : setPolite
        set('')
        window.setTimeout(() => set(message), 50)
      }),
    [],
  )
  return (
    <>
      <div aria-live="polite" role="status" className="tp-sr-only">
        {polite}
      </div>
      <div aria-live="assertive" role="alert" className="tp-sr-only">
        {assertive}
      </div>
    </>
  )
}
