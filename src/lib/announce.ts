type Listener = (message: string, assertive: boolean) => void
const listeners = new Set<Listener>()

/** Sends a status change to the screen-reader live region (see LiveRegion). */
export function announce(message: string, assertive = false) {
  for (const listener of listeners) listener(message, assertive)
}

export function subscribeAnnouncements(listener: Listener) {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}
