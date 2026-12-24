import { useEffect, useState } from 'react'

/**
 * Page filters that live in the address, so a view can be shared and the back button restores it.
 * Values equal to their default are left out of the address.
 */
export function useUrlState<T extends Record<string, string>>(defaults: T): [T, (change: Partial<T>) => void] {
  const read = () => {
    const params = new URLSearchParams(location.search)
    return Object.fromEntries(Object.entries(defaults).map(([key, value]) => [key, params.get(key) ?? value])) as T
  }
  const [state, setState] = useState<T>(read)

  useEffect(() => {
    const restore = () => setState(read())
    window.addEventListener('popstate', restore)
    return () => window.removeEventListener('popstate', restore)
    // The defaults never change while a page is open.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    const params = new URLSearchParams(Object.entries(state).filter(([key, value]) => value && value !== defaults[key]))
    const next = `${location.pathname}${params.size ? `?${params}` : ''}`
    if (next !== location.pathname + location.search) history.replaceState({}, '', next)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state])

  return [state, change => setState(current => ({ ...current, ...change }))]
}
