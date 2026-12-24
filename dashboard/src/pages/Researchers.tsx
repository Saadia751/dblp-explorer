import { api, type ResearcherCatalogItem } from '../api'
import { CopyLinkButton, PrintButton } from '../components/Actions'
import { DataTable, Pagination } from '../components/DataTable'
import { Loading, Name, PageHeader } from '../components/Page'
import { useDebouncedValue } from '../hooks/useDebouncedValue'
import { useResource } from '../hooks/useResource'
import { count, full } from '../lib/format'
import { useUrlState } from '../lib/urlState'

const DEFAULTS = { q: '', career_stage: 'All', min_publications: '1', sort_by: 'papers', order: 'desc', limit: '20', offset: '0' }

// The API calls these career stages, but they are only the years between first and last paper.
const SPANS = { All: 'Any length', 'Early-Career': 'Up to 7 years', 'Mid-Career': '8 to 15 years', Senior: '16 years or more' }

export default function Researchers() {
  const [filters, setFilters] = useUrlState(DEFAULTS)
  const change = (next: Partial<typeof DEFAULTS>) => setFilters({ offset: '0', ...next })
  const q = useDebouncedValue(filters.q.trim())
  const limit = Number(filters.limit) || 20, offset = Number(filters.offset) || 0
  const params = {
    q: q || undefined,
    career_stage: filters.career_stage in SPANS ? filters.career_stage : 'All',
    min_publications: Number(filters.min_publications) || 1,
    sort_by: filters.sort_by === 'name' ? 'name' as const : 'papers' as const,
    order: filters.order === 'asc' ? 'asc' as const : 'desc' as const,
    limit, offset,
  }
  const state = useResource(`researchers:${JSON.stringify(params)}`, s => api.researchersCatalog(params, s))
  const filtered = filters.q || filters.career_stage !== 'All' || filters.min_publications !== '1'

  return (
    <>
      <PageHeader title="Researchers" note="Everyone with a paper in DBLP. A number after a name tells people with the same name apart.">
        <CopyLinkButton />
        <PrintButton />
      </PageHeader>
      <div className="search" data-large>
        <input type="search" aria-label="Name" placeholder="Name" value={filters.q} maxLength={120} onChange={e => change({ q: e.target.value })} />
      </div>
      <div className="filters">
        <label className="field"><span>Years between first and last paper</span>
          <select value={params.career_stage} onChange={e => change({ career_stage: e.target.value })}>
            {Object.entries(SPANS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
        </label>
        <label className="field"><span>Papers</span>
          <select value={filters.min_publications} onChange={e => change({ min_publications: e.target.value })}>
            {[1, 5, 10, 25, 50].map(n => <option key={n} value={n}>{n} or more</option>)}
          </select>
        </label>
      </div>
      <div className="results-line">
        <p aria-live="polite">{state.data ? count(state.data.total, 'researcher') : state.error ? '' : 'Searching'}</p>
        {filtered && <button type="button" className="plain" onClick={() => change({ q: '', career_stage: 'All', min_publications: '1' })}>Clear filters</button>}
      </div>
      {!state.data ? <Loading {...state} lines={10} /> : <>
        <DataTable<ResearcherCatalogItem>
          rows={state.data.items}
          rowKey={r => r.author_id}
          caption="Researchers"
          sort={{ key: params.sort_by, order: params.order }}
          onSort={key => change({ sort_by: key, order: params.sort_by === key ? (params.order === 'desc' ? 'asc' : 'desc') : key === 'name' ? 'asc' : 'desc' })}
          columns={[
            { key: 'name', label: 'Name', value: r => r.name, render: r => <a href={`/authors/${r.author_id}`}><Name>{r.name}</Name></a> },
            { key: 'topic', label: 'Most frequent topic', wide: true, render: r => r.primary_topic ?? <span className="note">No topic found</span> },
            { key: 'span', label: 'Years publishing', wide: true, numeric: true, render: r => r.career_span ?? <span className="note">Not calculated</span> },
            { key: 'papers', label: 'Papers', numeric: true, value: r => r.papers, render: r => full(r.papers) },
          ]}
        />
        {state.data.total > 0 && <Pagination label="researchers" total={state.data.total} offset={offset} limit={limit} onChange={(o, l) => { setFilters({ offset: String(o), limit: String(l) }); window.scrollTo(0, 0) }} />}
      </>}
    </>
  )
}
