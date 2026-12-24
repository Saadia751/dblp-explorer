import { useState } from 'react'
import { api, type VenueProfile as Profile } from '../api'
import { BoardButton, PrintButton } from '../components/Actions'
import { CompareChart } from '../components/Charts'
import { RankList } from '../components/Lists'
import { Choice, Columns, Loading, PageHeader, Section } from '../components/Page'
import { usePartialNote, YearChart } from '../components/YearChart'
import { useResource } from '../hooks/useResource'
import { count, full, percent, years } from '../lib/format'

export default function VenueProfile({ id }: { id: string }) {
  const state = useResource(`venue:${id}`, s => api.venue(id, s))
  if (!state.data) return <Loading {...state} lines={10} />
  return <VenuePage v={state.data} />
}

function VenuePage({ v }: { v: Profile }) {
  const partial = usePartialNote(v.yearly_growth)
  return (
    <>
      <PageHeader title={v.name} note={`${count(v.total_publications, 'paper')} by ${count(v.author_count, 'researcher')}, ${years(v.first_publication_year, v.last_publication_year)}`}>
        <BoardButton item={{ key: `venue:${v.id}`, type: 'venue', id: v.id, title: v.name, subtitle: count(v.total_publications, 'paper'), href: `/venues/${v.id}` }} />
        <PrintButton />
      </PageHeader>
      <Columns>
        <div>
          <Section title="Papers each year" note={[v.peak_year && `Most in ${v.peak_year}, with ${full(v.peak_publications)}`, partial].filter(Boolean).join('. ')}>
            <YearChart caption={`Papers in ${v.name} per year`} data={v.yearly_growth.map(y => ({ year: y.year, papers: y.count, change: y.growth_rate }))} modes={[
              { id: 'papers', label: 'Papers', series: [{ key: 'papers', label: 'Papers' }] },
              { id: 'change', label: 'Change', series: [{ key: 'change', label: 'Change from the year before' }], format: percent, axis: n => `${n}%` },
            ]} />
          </Section>
          <Compare name={v.name} />
        </div>
        <div>
          <Section title="Most papers here" note="Researchers, all years">
            <RankList empty="No researchers recorded." items={v.top_authors.map(a => ({ key: a.author_id, href: `/authors/${a.author_id}`, label: a.name, value: full(a.papers) }))} />
          </Section>
          {v.top_topics && v.top_topics.length > 0 && (
            <Section title="Topics" note="Matched from words in the titles">
              <RankList items={v.top_topics.map(t => ({ key: t.topic_id, href: `/topics/${t.topic_id}`, label: t.topic_name, value: full(t.publication_count) }))} />
            </Section>
          )}
        </div>
      </Columns>
    </>
  )
}

function Compare({ name }: { name: string }) {
  const largest = useResource('venues:largest', api.venues)
  const [chosen, setOther] = useState('')
  const peers = largest.data?.filter(p => p.name !== name).slice(0, 6) ?? []
  const other = chosen || (peers[0]?.name ?? '')
  const state = useResource(`compare:${name}|${other}`, s => other ? api.venueTrends(`${name},${other}`, s) : Promise.resolve([]))
  // The API takes a comma between names, so a name that has one cannot be compared.
  if (!peers.length || name.includes(',')) return null
  return (
    <Section title="Compare with a large venue" note="Papers per year on the same scale">
      <div className="chart-tools"><Choice label="Venue to compare" value={other} onChange={setOther} options={peers.map(p => ({ value: p.name, label: p.name }))} /></div>
      {state.data ? <CompareChart data={state.data} names={[name, other]} /> : <Loading {...state} />}
    </Section>
  )
}
