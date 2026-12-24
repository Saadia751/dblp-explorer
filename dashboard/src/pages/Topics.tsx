import { useState } from 'react'
import { api, type Topic } from '../api'
import { CsvButton, PrintButton } from '../components/Actions'
import { SmallMultiples } from '../components/Charts'
import { DataTable } from '../components/DataTable'
import { Loading, PageHeader, Section } from '../components/Page'
import { useResource } from '../hooks/useResource'
import { full, percent } from '../lib/format'
import { useLastCompleteYear } from '../lib/corpus'

const MOST = 8

export default function Topics() {
  const end = useLastCompleteYear()
  const [category, setCategory] = useState('')
  const [chosen, setChosen] = useState([1, 2, 4, 15, 17, 3])
  const topics = useResource('topics:all', s => api.topics({ sort: 'publication_count', order: 'desc', limit: 50 }, s))
  const ids = [...chosen].sort((a, b) => a - b).join(',')
  const timeline = useResource(`topics:timeline:${ids}:${end}`, s => api.topicTimeline({ topics: ids, start_year: 1990, end_year: end }, s))

  const toggle = (id: number) => setChosen(current => current.includes(id) ? (current.length > 1 ? current.filter(t => t !== id) : current) : current.length < MOST ? [...current, id] : current)
  const categories = [...new Set(topics.data?.map(t => t.category))].sort()
  const shown = topics.data?.filter(t => !category || t.category === category) ?? []
  const groups = chosen.map(id => ({ id, name: topics.data?.find(t => t.topic_id === id)?.topic_name ?? '', points: timeline.data?.filter(p => p.topic_id === id) ?? [] })).filter(g => g.name && g.points.length)

  return (
    <>
      <PageHeader title="Topics" note={topics.data ? `${topics.data.length} topics, matched from words in paper titles. Most papers match none.` : 'Matched from words in paper titles'} />
      <Section title="Papers per year, side by side" note={`1990 to ${end}, all on the same scale. Choose up to ${MOST} in the list below.`}>
        {topics.data && timeline.data ? <SmallMultiples groups={groups} from={1990} to={end} onRemove={toggle} /> : <Loading {...(topics.error ? topics : timeline)} lines={8} />}
      </Section>
      <Section title="All topics" action={<div className="actions">
        <select aria-label="Field" value={category} onChange={e => setCategory(e.target.value)}>
          <option value="">All fields</option>
          {categories.map(c => <option key={c}>{c}</option>)}
        </select>
        <CsvButton name={`topics ${category}`} rows={shown} columns={[
          { label: 'Topic', value: t => t.topic_name }, { label: 'Field', value: t => t.category }, { label: 'Papers', value: t => t.publication_count },
          { label: 'Ten-year change %', value: t => t.growth_rate }, { label: 'First year', value: t => t.first_seen_year }, { label: 'Latest year', value: t => t.latest_activity_year },
        ]} />
        <PrintButton />
      </div>}>
        {!topics.data ? <Loading {...topics} lines={10} /> : (
          <DataTable<Topic> rows={shown} rowKey={t => t.topic_id} caption="Topics" columns={[
            { key: 'chart', label: 'Chart', render: t => {
              const on = chosen.includes(t.topic_id)
              return <input type="checkbox" aria-label={`Show ${t.topic_name} in the charts`} checked={on} disabled={on ? chosen.length === 1 : chosen.length >= MOST} onChange={() => toggle(t.topic_id)} />
            } },
            { key: 'name', label: 'Topic', render: t => <><a href={`/topics/${t.topic_id}`}>{t.topic_name}</a><small className="note under">{t.category}</small></>, value: t => t.topic_name },
            { key: 'papers', label: 'Papers', render: t => full(t.publication_count), value: t => t.publication_count, numeric: true },
            { key: 'growth', label: '2016 to 2025, against before', wide: true, render: t => percent(t.growth_rate), value: t => t.growth_rate, numeric: true },
            { key: 'first', label: 'First paper', wide: true, render: t => t.first_seen_year ?? 'None', value: t => t.first_seen_year, numeric: true },
          ]} />
        )}
      </Section>
    </>
  )
}
