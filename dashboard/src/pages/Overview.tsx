import { useState } from 'react'
import { api } from '../api'
import { useResource } from '../hooks/useResource'
import { BarList, DECADE_METRICS, DecadeChart, type DecadeMetric } from '../components/Charts'
import { DataTable } from '../components/DataTable'
import { RankList } from '../components/Lists'
import { Choice, Columns, Loading, PageHeader, Section } from '../components/Page'
import { SearchBar } from '../components/SearchBar'
import { YearChart } from '../components/YearChart'
import { compact, full, percent } from '../lib/format'
import { navigate } from '../lib/navigate'
import { RECORD_GROUPS, recordGroup, recordLabel } from '../lib/recordTypes'

const DECADE_KEY = 'view_overview-decade-metric'
const openYears = (from: number, to: number) => navigate(`/papers?start_year=${from}&end_year=${to}`)

export default function Overview() {
  const overview = useResource('overview:totals', api.overview)
  const venues = useResource('overview:venues', api.venues)
  const o = overview.data
  return (
    <>
      <PageHeader title="Computer science, one record at a time" note={o ? `Search and compare the DBLP bibliography, from ${o.first_year} to today` : 'Search and compare the DBLP bibliography'} />
      <SearchBar large shortcut label="Paper title, researcher or venue" />
      <Columns>
        <PapersPerYear />
        <Section title="Largest venues" note="Papers in DBLP, all years" action={<a href="/venues">All venues</a>}>
          {venues.data ? <RankList items={venues.data.map(v => ({ key: v.venue_id, href: `/venues/${v.venue_id}`, label: v.name, value: full(v.papers) }))} /> : <Loading {...venues} lines={8} />}
        </Section>
      </Columns>
      {o ? (
        <dl className="facts">
          <div><dt>papers</dt><dd>{full(o.total_publications)}</dd></div>
          <div><dt>researchers</dt><dd>{full(o.total_authors)}</dd></div>
          <div><dt>venues</dt><dd>{full(o.total_venues)}</dd></div>
          <div><dt>authors per paper</dt><dd>{(o.average_authors_per_paper ?? 0).toFixed(2)}</dd></div>
        </dl>
      ) : overview.error && <Loading {...overview} />}
      <Columns>
        <Teams />
        <TeamSizes />
      </Columns>
      <Columns>
        <Decades />
        <TopResearchers />
      </Columns>
    </>
  )
}

function PapersPerYear() {
  const state = useResource('overview:years', async s => {
    const [timeline, growth, types, overview] = await Promise.all([api.typesTimeline(s), api.publicationGrowth(s), api.types(s), api.overview(s)])
    return { timeline, growth, types, overview }
  })
  if (!state.data) return <Section title="Papers published each year"><Loading {...state} lines={8} /></Section>

  const { timeline, growth, types, overview } = state.data
  const last = overview.last_complete_year
  const change = new Map(growth.map(g => [g.year, g.growth_percentage]))
  const byYear = new Map<number, any>()
  for (const point of timeline) {
    if (point.year > last) continue
    const row = byYear.get(point.year) ?? { year: point.year, journal: 0, conference: 0, thesis: 0, book: 0, change: change.get(point.year) ?? null }
    row[recordGroup(point.type)] += point.count
    byYear.set(point.year, row)
  }
  const rows = [...byYear.values()].sort((a, b) => a.year - b.year)
  const total = (group: string) => types.filter(t => recordGroup(t.type) === group).reduce((sum, t) => sum + t.count, 0)
  const now = growth.find(g => g.year === last + 1)
  const all = types.reduce((sum, t) => sum + t.count, 0)

  return (
    <Section title="Papers published each year" note={`${rows[0]?.year} to ${last}, the last complete year.${now ? ` ${now.year} has ${full(now.publication_count)} so far.` : ''}`}>
      <YearChart caption="Papers per year by type" height={320} data={rows} onYear={y => openYears(y, y)} modes={[
        { id: 'papers', label: 'Papers', series: RECORD_GROUPS.map(g => ({ key: g.key, label: g.label, color: g.color, total: total(g.key) })) },
        { id: 'change', label: 'Change from the year before', series: [{ key: 'change', label: 'Change' }], format: percent, axis: n => `${n}%` },
      ]} />
      <details>
        <summary>All seven DBLP record types</summary>
        <DataTable rows={types} rowKey={t => t.type ?? ''} caption="Papers per record type" columns={[
          { key: 'type', label: 'Type', render: t => <>{recordLabel(t.type)} <code>{t.type}</code></>, value: t => t.type },
          { key: 'count', label: 'Records', render: t => full(t.count), value: t => t.count, numeric: true },
          { key: 'share', label: 'Share', render: t => { const share = t.count / all * 100; return share < .1 ? 'under 0.1%' : `${share.toFixed(1)}%` }, numeric: true },
        ]} />
      </details>
    </Section>
  )
}

function Teams() {
  const state = useResource('overview:teams', api.collaborationEvolution)
  return (
    <Section title="Authors per paper" note="The average for papers of each year" action={<a href="/network">Open the network</a>}>
      {state.data ? (
        <YearChart caption="Authors per paper by year" height={260} onYear={y => openYears(y, y)} data={state.data.map(d => ({ ...d }))} modes={[
          { id: 'team', label: 'Authors per paper', kind: 'lines', series: [{ key: 'average_authors_per_paper', label: 'Authors per paper' }], format: n => n.toFixed(2), axis: n => n.toFixed(1) },
          { id: 'people', label: 'Papers and researchers', kind: 'lines', series: [{ key: 'publications', label: 'Papers', color: 'var(--bar)' }, { key: 'unique_authors', label: 'Researchers with a paper that year', color: 'var(--bar-2)' }] },
        ]} />
      ) : <Loading {...state} lines={8} />}
    </Section>
  )
}

const TEAM_LABELS: Record<string, string> = { 'Solo (1 author)': '1 author', 'Duo (2 authors)': '2 authors', 'Small Team (3-5)': '3 to 5 authors', 'Large Team (6+)': '6 or more authors' }

function TeamSizes() {
  const state = useResource('overview:team-sizes', api.teamDistribution)
  const order = Object.keys(TEAM_LABELS)
  return (
    <Section title="Team size" note="Share of all papers">
      {state.data
        ? <BarList items={[...state.data].sort((a, b) => order.indexOf(a.category) - order.indexOf(b.category)).map(t => ({ label: TEAM_LABELS[t.category] ?? t.category, value: `${t.percentage}%, ${compact(t.count)}`, share: t.percentage }))} />
        : <Loading {...state} />}
    </Section>
  )
}

function Decades() {
  const saved = new URLSearchParams(location.search).get(DECADE_KEY) as DecadeMetric
  const [metric, setMetric] = useState<DecadeMetric>(DECADE_METRICS.some(m => m.value === saved) ? saved : 'publications')
  const state = useResource('overview:decades', api.decades)
  const overview = useResource('overview:totals', api.overview)
  const last = overview.data?.last_complete_year ?? 0

  const choose = (next: DecadeMetric) => {
    setMetric(next)
    const params = new URLSearchParams(location.search)
    params.set(DECADE_KEY, next)
    history.replaceState({}, '', `${location.pathname}?${params}`)
  }

  return (
    <Section title="Decades compared" note={`The ${Math.floor((last + 1) / 10) * 10}s are not complete`}>
      <div className="chart-tools"><Choice label="Measure" value={metric} onChange={choose} options={DECADE_METRICS} /></div>
      {state.data ? <>
        <DecadeChart data={state.data} metric={metric} onDecade={d => openYears(d, d + 9)} />
        <details>
          <summary>Decades as a table</summary>
          <DataTable rows={state.data} rowKey={r => r.decade} caption="Papers, researchers and venues per decade" columns={[
            { key: 'decade', label: 'Decade', render: r => `${r.decade}s` },
            { key: 'papers', label: 'Papers', render: r => full(r.publications), numeric: true },
            { key: 'authors', label: 'Researchers', render: r => full(r.authors), numeric: true },
            { key: 'venues', label: 'Venues', render: r => full(r.venues), numeric: true },
            { key: 'team', label: 'Authors per paper', render: r => r.average_authors_per_paper.toFixed(2), numeric: true },
          ]} />
        </details>
      </> : <Loading {...state} lines={7} />}
    </Section>
  )
}

function TopResearchers() {
  const state = useResource('overview:authors', api.authors)
  return (
    <Section title="Most papers" note="Researchers, all years" action={<a href="/authors">All researchers</a>}>
      {state.data ? <RankList items={state.data.map(a => ({ key: a.author_id, href: `/authors/${a.author_id}`, label: a.name, value: full(a.papers) }))} /> : <Loading {...state} lines={8} />}
    </Section>
  )
}
