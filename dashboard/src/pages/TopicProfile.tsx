import { api, type TopicProfile as Profile } from '../api'
import { BoardButton, CsvButton, PrintButton } from '../components/Actions'
import { RankList } from '../components/Lists'
import { Columns, Loading, PageHeader, Section } from '../components/Page'
import { usePartialNote, YearChart } from '../components/YearChart'
import { useResource } from '../hooks/useResource'
import { count, full, percent } from '../lib/format'
import { navigate } from '../lib/navigate'

export default function TopicProfile({ id }: { id: string }) {
  const state = useResource(`topic:${id}`, s => api.topic(id, s))
  if (!state.data) return <Loading {...state} lines={10} />
  return <TopicPage t={state.data} />
}

function TopicPage({ t }: { t: Profile }) {
  const partial = usePartialNote(t.yearly_growth)
  const papers = `/papers?topic_id=${t.topic_id}`
  return (
    <>
      <PageHeader title={t.topic_name} note={`${count(t.publication_count, 'paper')} in ${t.category}${t.first_seen_year ? `, the first in ${t.first_seen_year}` : ''}`}>
        <BoardButton item={{ key: `topic:${t.topic_id}`, type: 'topic', id: t.topic_id, title: t.topic_name, subtitle: t.category, href: `/topics/${t.topic_id}` }} />
        <a className="button" href={papers}>See the papers</a>
        <CsvButton name={`${t.topic_name} per year`} rows={t.yearly_growth} columns={[{ label: 'Year', value: y => y.year }, { label: 'Papers', value: y => y.count }, { label: 'Change %', value: y => y.growth_rate }]} />
        <PrintButton />
      </PageHeader>
      <p className="prose">{t.description}</p>
      <Columns>
        <div>
          <Section title="Papers each year" note={[t.growth_rate != null && `${percent(t.growth_rate)} from 2016 to 2025, against all years before`, partial].filter(Boolean).join('. ')}>
            <YearChart caption={`Papers about ${t.topic_name} per year`} data={t.yearly_growth.map(y => ({ year: y.year, papers: y.count, change: y.growth_rate }))} onYear={y => navigate(`${papers}&start_year=${y}&end_year=${y}`)} modes={[
              { id: 'papers', label: 'Papers', series: [{ key: 'papers', label: 'Papers' }] },
              { id: 'change', label: 'Change', series: [{ key: 'change', label: 'Change from the year before' }], format: percent, axis: n => `${n}%` },
            ]} />
          </Section>
          <Section title="Most papers on this topic" note="Researchers, all years">
            <RankList items={t.top_researchers.map(a => ({ key: a.author_id, href: `/authors/${a.author_id}`, label: a.name, value: full(a.papers) }))} />
          </Section>
        </div>
        <div>
          <Section title="Main venues">
            <RankList items={t.top_venues.map(v => ({ key: v.venue_id, href: `/venues/${v.venue_id}`, label: v.name, value: full(v.papers) }))} />
          </Section>
          <Section title="Related topics" note="Papers that match both">
            <RankList empty="No papers match another topic." items={t.related_topics.map(r => ({ key: r.topic_id, href: `/topics/${r.topic_id}`, label: r.topic_name, value: full(r.shared_papers) }))} />
          </Section>
        </div>
      </Columns>
    </>
  )
}
