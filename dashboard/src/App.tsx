import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import { api, type Overview as Corpus } from './api'
import { Empty, Loading, PageHeader } from './components/Page'
import { CorpusContext } from './lib/corpus'
import { useTheme, type Theme } from './lib/theme'

const CommandPalette = lazy(() => import('./components/CommandPalette').then(m => ({ default: m.CommandPalette })))
const Overview = lazy(() => import('./pages/Overview'))
const Topics = lazy(() => import('./pages/Topics'))
const TopicProfile = lazy(() => import('./pages/TopicProfile'))
const AuthorProfile = lazy(() => import('./pages/AuthorProfile'))
const Researchers = lazy(() => import('./pages/Researchers'))
const VenueProfile = lazy(() => import('./pages/VenueProfile'))
const PaperDetail = lazy(() => import('./pages/PaperDetail'))
const Papers = lazy(() => import('./pages/Papers'))
const Network = lazy(() => import('./pages/Network'))
const DataQuality = lazy(() => import('./pages/DataQuality'))
const Venues = lazy(() => import('./pages/Venues'))
const ResearchBoard = lazy(() => import('./pages/ResearchBoard'))
const Assistant = lazy(() => import('./pages/Assistant'))

export type NavLink = { path: string; label: string }
const GROUPS: { title?: string; links: NavLink[] }[] = [
  { links: [{ path: '/', label: 'Overview' }, { path: '/board', label: 'Research board' }] },
  { title: 'Records', links: [{ path: '/papers', label: 'Papers' }, { path: '/authors', label: 'Researchers' }, { path: '/venues', label: 'Venues' }, { path: '/topics', label: 'Topics' }] },
  { title: 'Explore', links: [{ path: '/network', label: 'Network' }, { path: '/assistant', label: 'Assistant' }, { path: '/data-quality', label: 'Data quality' }] },
]
const LINKS = GROUPS.flatMap(g => g.links)

const LISTS: Record<string, () => React.JSX.Element> = {
  '/': () => <Overview />,
  '/board': () => <ResearchBoard />,
  '/papers': () => <Papers />,
  '/authors': () => <Researchers />,
  '/venues': () => <Venues />,
  '/topics': () => <Topics />,
  '/assistant': () => <Assistant />,
  '/data-quality': () => <DataQuality />,
}

const PROFILES: Record<string, (id: string) => React.JSX.Element> = {
  authors: id => <AuthorProfile key={id} id={id} />,
  venues: id => <VenueProfile key={id} id={id} />,
  topics: id => <TopicProfile key={id} id={id} />,
  papers: id => <PaperDetail key={id} id={id} />,
}

function page(path: string, search: string) {
  const profile = path.match(/^\/(authors|venues|topics|papers)\/(\d+)\/?$/)
  if (profile) return PROFILES[profile[1]](profile[2])
  if (path === '/network') return <Network search={search} />
  return LISTS[path]?.() ?? <><PageHeader title="Page not found" /><Empty><p>There is no page at this address.</p><a className="button" href="/">Open the overview</a></Empty></>
}

export default function App() {
  const [route, setRoute] = useState(() => ({ path: location.pathname, search: location.search }))
  const [menu, setMenu] = useState(false)
  const [command, setCommand] = useState(false)
  const [corpus, setCorpus] = useState<Corpus>()
  const [theme, setTheme] = useTheme()

  useEffect(() => {
    const controller = new AbortController()
    api.overview(controller.signal).then(setCorpus).catch(() => {})
    const shortcut = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); setCommand(c => !c) }
      if (e.key === 'Escape') setMenu(false)
    }
    document.addEventListener('keydown', shortcut)
    return () => { controller.abort(); document.removeEventListener('keydown', shortcut) }
  }, [])

  useEffect(() => {
    const change = () => {
      setRoute({ path: location.pathname, search: location.search })
      setMenu(false)
      window.scrollTo(0, 0)
    }

    const click = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return
      const link = (e.target as Element).closest<HTMLAnchorElement>('a[href]')
      if (!link || link.target || link.hasAttribute('download')) return
      const url = new URL(link.href)
      if (url.origin !== location.origin || url.hash) return
      e.preventDefault()
      history.pushState({}, '', url.pathname + url.search)
      change()
    }

    window.addEventListener('popstate', change)
    document.addEventListener('click', click)
    return () => {
      window.removeEventListener('popstate', change)
      document.removeEventListener('click', click)
    }
  }, [])

  // Move the focus to the new page, but leave it at the top when the site first opens.
  const opened = useRef(route)
  useEffect(() => {
    if (route !== opened.current) document.getElementById('page-content')?.focus({ preventScroll: true })
  }, [route])

  return (
    <CorpusContext value={corpus}>
      <a className="skip-link" href="#page-content">Skip to main content</a>
      <div className="app">
        <div className="sidebar" data-open={menu}>
          <div className="sidebar-top">
            <a className="brand" href="/">DBLP <span>Research Intelligence</span></a>
            <button type="button" className="plain" onClick={() => setCommand(true)} aria-haspopup="dialog">Search</button>
            <button type="button" className="plain" aria-expanded={menu} aria-controls="navigation" onClick={() => setMenu(!menu)}>{menu ? 'Close' : 'Menu'}</button>
          </div>
          <div className="sidebar-body" id="navigation">
            <nav aria-label="Main">
              {GROUPS.map((group, i) => (
                <div key={i}>
                  {group.title && <p>{group.title}</p>}
                  {group.links.map(({ path, label }) => (
                    <a key={path} href={path} aria-current={(path === '/' ? route.path === '/' : route.path.startsWith(path)) ? 'page' : undefined}>{label}</a>
                  ))}
                </div>
              ))}
            </nav>
            <label className="theme-choice">
              Theme
              <select value={theme} onChange={e => setTheme(e.target.value as Theme)}>
                <option value="system">Same as device</option>
                <option value="light">Light</option>
                <option value="dark">Dark</option>
              </select>
            </label>
          </div>
        </div>

        <main id="page-content" tabIndex={-1}>
          <Suspense fallback={<Loading />}>{page(route.path, route.search)}</Suspense>
          <footer className="footer">
            <p>Data from the <a href="https://dblp.org" target="_blank" rel="noopener noreferrer">DBLP computer science bibliography</a>. It has no citation counts, so paper counts here show activity, not influence.</p>
            {corpus && corpus.total_publications < 1_000_000 && <p>This database holds only a small part of DBLP, so its counts are lower than the real ones.</p>}
          </footer>
        </main>
      </div>
      {command && <Suspense fallback={null}><CommandPalette pages={LINKS} onClose={() => setCommand(false)} /></Suspense>}
    </CorpusContext>
  )
}
