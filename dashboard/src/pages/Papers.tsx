import { useEffect, useState } from 'react'
import { api, type Author, type Topic } from '../api'
import { CopyLinkButton, PrintButton } from '../components/Actions'
import { Pagination } from '../components/DataTable'
import { RecordList } from '../components/Lists'
import { Empty, Loading, PageHeader } from '../components/Page'
import { SearchBar } from '../components/SearchBar'
import { useDebouncedValue } from '../hooks/useDebouncedValue'
import { useResource } from '../hooks/useResource'
import { useCorpus } from '../lib/corpus'
import { compact, count } from '../lib/format'
import { useUrlState } from '../lib/urlState'

const DEFAULTS = { q: '', author: '', author_id: '', topic_id: '', start_year: '', end_year: '', sort_by: 'year', sort_order: 'desc', limit: '20', offset: '0', era: 'all' }
const SORTS = { 'year-desc': 'Newest first', 'year-asc': 'Oldest first', 'title-asc': 'Title, A to Z', 'title-desc': 'Title, Z to A' }

// Links saved before the year fields existed name an era instead.
const ERAS: Record<string, [string, string]> = { '2026': ['2026', '2026'], '2020-2026': ['2020', '2026'], '2020+': ['2020', '2026'], advance: ['2027', ''], '2010-2020': ['2010', '2019'], '2000-2010': ['2000', '2009'], 'pre-2000': ['', '1999'] }
const YEAR = /^(19|20)\d\d$/

export default function Papers() {
  const [filters, setFilters] = useUrlState(DEFAULTS)
  const corpus = useCorpus()
  const [topics, setTopics] = useState<Topic[]>([])
  const change = (next: Partial<typeof DEFAULTS>) => setFilters({ offset: '0', ...next })

  useEffect(() => { api.topics().then(setTopics).catch(() => {}) }, [])
  useEffect(() => {
    const era = ERAS[filters.era]
    if (era) setFilters({ era: 'all', start_year: era[0], end_year: era[1] })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filters.era])

  const typed = useDebouncedValue(`${filters.q.trim()}|${filters.start_year}|${filters.end_year}`)
  const [startYear, endYear] = typed.split('|').slice(-2)
  const q = typed.split('|').slice(0, -2).join('|')
  const limit = Number(filters.limit) || 20, offset = Number(filters.offset) || 0
  const order = filters.sort_order === 'asc' ? 'asc' : 'desc'
  const sort = `${filters.sort_by === 'title' ? 'title' : 'year'}-${order}`
  const params = {
    q: q.length >= 2 ? q : undefined,
    author_id: Number(filters.author_id) || undefined,
    topic_id: Number(filters.topic_id) || undefined,
    start_year: YEAR.test(startYear) ? Number(startYear) : undefined,
    end_year: YEAR.test(endYear) ? Number(endYear) : undefined,
    sort_by: filters.sort_by === 'title' ? 'title' : 'year', sort_order: order as 'asc' | 'desc', limit, offset,
  }
  const reversed = Boolean(params.start_year && params.end_year && params.start_year > params.end_year)
  const state = useResource(`papers:${JSON.stringify(params)}`, s => api.publicationsSearch(params, s))
  const filtered = filters.q || filters.author_id || filters.topic_id || filters.start_year || filters.end_year

  return (
    <>
      <PageHeader title="Papers" note={`Search ${corpus ? `${compact(corpus.total_publications)} ` : ''}titles, or narrow them by researcher, topic and year`}>
        <CopyLinkButton />
        <PrintButton />
      </PageHeader>
      <div className="search" data-large>
        <input type="search" spellCheck={false} aria-label="Words from the title" placeholder="Words from the title" value={filters.q} maxLength={120} onChange={e => change({ q: e.target.value })} />
      </div>
      <div className="filters">
        <div className="field">
          <span>Researcher</span>
          {filters.author_id
            ? <button type="button" className="chosen" onClick={() => change({ author: '', author_id: '' })}>{filters.author || `Researcher ${filters.author_id}`}<span>Remove</span></button>
            : <SearchBar label="Any researcher" onAuthor={(a: Author) => change({ author: a.name, author_id: String(a.author_id) })} />}
        </div>
        <label className="field"><span>Topic</span>
          <select value={filters.topic_id} onChange={e => change({ topic_id: e.target.value })}>
            <option value="">Any topic</option>
            {topics.map(t => <option key={t.topic_id} value={t.topic_id}>{t.topic_name}</option>)}
          </select>
        </label>
        <label className="field year"><span>From year</span><input type="number" inputMode="numeric" min={1800} max={2100} placeholder={String(corpus?.first_year ?? '')} value={filters.start_year} onChange={e => change({ start_year: e.target.value })} /></label>
        <label className="field year"><span>To year</span><input type="number" inputMode="numeric" min={1800} max={2100} placeholder="Today" value={filters.end_year} onChange={e => change({ end_year: e.target.value })} /></label>
        <label className="field"><span>Order</span>
          <select value={sort} onChange={e => { const [by, dir] = e.target.value.split('-'); change({ sort_by: by, sort_order: dir }) }}>
            {Object.entries(SORTS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
        </label>
      </div>

      <div className="results-line">
        <p aria-live="polite">{state.data ? count(state.data.total, 'paper') : state.error ? '' : 'Searching'}</p>
        {filtered && <button type="button" className="plain" onClick={() => change({ q: '', author: '', author_id: '', topic_id: '', start_year: '', end_year: '' })}>Clear filters</button>}
      </div>
      {!state.data ? <Loading {...state} lines={10} />
        : !state.data.items.length ? <Empty><p>{reversed ? 'The first year is after the last year.' : 'No paper matches all of these filters. Titles must contain the words exactly as typed.'}</p></Empty>
        : <>
          <RecordList papers={state.data.items} highlight={params.author_id} />
          <Pagination label="papers" total={state.data.total} offset={offset} limit={limit} onChange={(o, l) => { setFilters({ offset: String(o), limit: String(l) }); window.scrollTo(0, 0) }} />
        </>}
    </>
  )
}
