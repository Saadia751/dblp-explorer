import { useEffect, useRef, useState } from 'react'
import { api } from '../api'
import type { NavLink } from '../App'
import { useDebouncedValue } from '../hooks/useDebouncedValue'
import { paperTitle } from '../lib/format'
import { TypeMark } from './Lists'
import { Name } from './Page'

type Hit = { href: string; title: string; group: string; type?: string | null }

export function CommandPalette({ pages, onClose }: { pages: NavLink[]; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [text, setText] = useState('')
  const [found, setFound] = useState<{ query: string; hits: Hit[]; error?: boolean }>({ query: '', hits: [] })
  const query = useDebouncedValue(text.trim())

  useEffect(() => {
    const previous = document.activeElement as HTMLElement
    dialog.current?.showModal()
    return () => previous?.focus()
  }, [])

  useEffect(() => {
    if (query.length < 2) return
    const controller = new AbortController()
    Promise.all([api.search(query, controller.signal), api.topics(undefined, controller.signal)])
      .then(([result, topics]) => {
        if (controller.signal.aborted) return
        setFound({ query, hits: [
          ...result.authors.slice(0, 6).map(a => ({ href: `/authors/${a.author_id}`, title: a.name, group: 'Researchers' })),
          ...(result.papers ?? []).slice(0, 6).map(p => ({ href: `/papers/${p.publication_id}`, title: paperTitle(p.title), group: 'Papers', type: p.type ?? '' })),
          ...topics.filter(t => t.topic_name.toLowerCase().includes(query.toLowerCase())).slice(0, 6).map(t => ({ href: `/topics/${t.topic_id}`, title: t.topic_name, group: 'Topics' })),
          ...result.venues.slice(0, 6).map(v => ({ href: `/venues/${v.venue_id}`, title: v.name, group: 'Venues' })),
        ] })
      })
      .catch(() => { if (!controller.signal.aborted) setFound({ query, hits: [], error: true }) })
    return () => controller.abort()
  }, [query])

  const typed = text.trim()
  const ready = found.query === typed
  const hits: Hit[] = [
    ...pages.filter(p => p.label.toLowerCase().includes(typed.toLowerCase())).map(p => ({ href: p.path, title: p.label, group: 'Pages' })),
    ...(ready ? found.hits : []),
  ]
  const status = typed.length < 2 ? 'Type two letters or more to search the records.'
    : !ready ? 'Searching'
    : found.error ? 'Search did not work. Check that the backend is running.'
    : hits.length ? '' : 'Nothing found. Try fewer words or another spelling.'

  return (
    <dialog ref={dialog} className="palette" aria-label="Search everything" onClose={onClose} onClick={e => { if (e.target === e.currentTarget) onClose() }} onKeyDown={e => {
      if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return
      const items = [...dialog.current?.querySelectorAll<HTMLElement>('input, a') ?? []]
      const index = items.indexOf(document.activeElement as HTMLElement)
      e.preventDefault()
      items[(index + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length]?.focus()
    }}>
      <div className="palette-input">
        <input autoFocus type="search" spellCheck={false} aria-label="Search papers, researchers, topics, venues and pages" placeholder="Paper, researcher, topic, venue or page" value={text} onChange={e => setText(e.target.value)}
          onKeyDown={e => { if (e.key === 'Enter') dialog.current?.querySelector('a')?.click() }} />
        <button type="button" className="plain" onClick={onClose}>Close</button>
      </div>
      <div className="search-results">
        {hits.map((hit, i) => (
          <div key={`${hit.href}-${i}`}>
            {hits[i - 1]?.group !== hit.group && <p className="search-group">{hit.group}</p>}
            <a href={hit.href} onClick={onClose}><span>{hit.type !== undefined && <TypeMark type={hit.type} />}<span className={hit.type !== undefined ? 'paper' : undefined}><Name>{hit.title}</Name></span></span></a>
          </div>
        ))}
        <p className="note" role="status">{status}</p>
      </div>
    </dialog>
  )
}
