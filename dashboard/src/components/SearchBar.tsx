import { useEffect, useId, useRef, useState } from 'react'
import { api, type Author, type SearchResults } from '../api'
import { count, paperTitle } from '../lib/format'
import { navigate } from '../lib/navigate'
import { useDebouncedValue } from '../hooks/useDebouncedValue'
import { Name } from './Page'
import { TypeMark } from './Lists'

type Hit = { key: string; group: string; label: string; detail: string; href?: string; author?: Author; type?: string | null }

const hitsFrom = (data: SearchResults): Hit[] => [
  ...data.authors.map(a => ({ key: `a${a.author_id}`, group: 'Researchers', label: a.name, detail: count(a.papers, 'paper'), href: `/authors/${a.author_id}`, author: a })),
  ...data.venues.map(v => ({ key: `v${v.venue_id}`, group: 'Venues', label: v.name, detail: count(v.papers, 'paper'), href: `/venues/${v.venue_id}` })),
  ...(data.papers ?? []).map(p => ({ key: `p${p.publication_id}`, group: 'Papers', label: paperTitle(p.title), detail: [p.venue_name, p.year].filter(Boolean).join(', '), href: `/papers/${p.publication_id}`, type: p.type ?? '' })),
]

/** Search with suggestions. With onAuthor it only finds researchers and returns the chosen one. */
export function SearchBar({ onAuthor, label, large = false, shortcut = false }: { onAuthor?: (author: Author) => void; label: string; large?: boolean; shortcut?: boolean }) {
  const [text, setText] = useState('')
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(-1)
  const [state, setState] = useState<{ query: string; hits?: Hit[]; error?: boolean }>({ query: '' })
  const query = useDebouncedValue(text.trim())
  const input = useRef<HTMLInputElement>(null)
  const id = useId()

  useEffect(() => {
    if (query.length < 2) return
    const controller = new AbortController()
    const request: Promise<SearchResults> = onAuthor
      ? api.authorSuggestions(query, 8, controller.signal).then(authors => ({ authors, venues: [], papers_available: false }))
      : api.search(query, controller.signal)
    request
      .then(data => { if (!controller.signal.aborted) { setState({ query, hits: hitsFrom(data) }); setActive(-1) } })
      .catch(() => { if (!controller.signal.aborted) setState({ query, error: true }) })
    return () => controller.abort()
    // The caller passes a new onAuthor on every render, but whether it is set never changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query])

  const ready = state.query === text.trim()
  const hits = ready ? state.hits ?? [] : []
  const shown = open && text.trim().length >= 2

  const choose = (hit: Hit) => {
    setOpen(false)
    if (onAuthor && hit.author) { setText(''); onAuthor(hit.author) }
  }
  const link = (i: number) => document.getElementById(`${id}-${i}`)

  return (
    <div className="search" data-large={large} onBlur={e => { if (!e.currentTarget.contains(e.relatedTarget)) setOpen(false) }}>
      <input
        ref={input}
        type="search"
        role="combobox"
        aria-label={label}
        aria-expanded={shown}
        aria-controls={`${id}-list`}
        aria-autocomplete="list"
        aria-activedescendant={active >= 0 ? `${id}-${active}` : undefined}
        autoComplete="off"
        spellCheck={false}
        maxLength={120}
        placeholder={label}
        value={text}
        onFocus={() => setOpen(true)}
        onChange={e => { setText(e.target.value); setOpen(true); setActive(-1) }}
        onKeyDown={e => {
          if (e.key === 'Escape') setOpen(false)
          if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && hits.length) {
            e.preventDefault()
            setOpen(true)
            const next = active < 0 && e.key === 'ArrowUp' ? hits.length - 1 : (active + (e.key === 'ArrowDown' ? 1 : -1) + hits.length) % hits.length
            setActive(next)
            link(next)?.scrollIntoView({ block: 'nearest' })
          }
          if (e.key === 'Enter' && shown) {
            e.preventDefault()
            if (active >= 0 || (hits.length && (hits.length === 1 || onAuthor))) link(Math.max(active, 0))?.click()
            else if (!onAuthor) navigate(`/papers?q=${encodeURIComponent(text.trim())}`)
          }
        }}
      />
      {shortcut && <kbd>{/Mac|iPhone|iPad/.test(navigator.platform) ? '⌘ K' : 'Ctrl K'}</kbd>}
      {shown && (
        <div className="search-results" id={`${id}-list`} role="listbox" aria-label={label} onMouseDown={e => e.preventDefault()}>
          {!ready && <p className="note" role="status">Searching</p>}
          {ready && state.error && <p className="note" role="alert">Search did not work. Check that the backend is running, then type again.</p>}
          {ready && state.hits && !hits.length && <p className="note">Nothing found. Try fewer words or another spelling.</p>}
          {hits.map((hit, i) => {
            const body = <><span>{hit.type !== undefined && <TypeMark type={hit.type} />}<span className={hit.type !== undefined ? 'paper' : undefined}><Name>{hit.label}</Name></span></span><small>{hit.detail}</small></>
            const props = { id: `${id}-${i}`, role: 'option', 'aria-selected': i === active, tabIndex: -1, onClick: () => choose(hit) }
            return (
              <div key={hit.key} role="presentation">
                {hits[i - 1]?.group !== hit.group && <p className="search-group">{hit.group}</p>}
                {onAuthor ? <button type="button" {...props}>{body}</button> : <a href={hit.href} {...props}>{body}</a>}
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}
