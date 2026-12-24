import { useEffect, useRef, useState, type ReactNode } from 'react'
import { api, type AuthorProfile as Profile, type CareerIntelligence } from '../api'
import { BoardButton, PrintButton } from '../components/Actions'
import { RankList, RecordList } from '../components/Lists'
import { NetworkGraph } from '../components/NetworkGraph'
import { Columns, Loading, Name, PageHeader, Section } from '../components/Page'
import { usePartialNote, YearChart } from '../components/YearChart'
import { useResource } from '../hooks/useResource'
import { count, full, percent, years } from '../lib/format'
import { navigate } from '../lib/navigate'

const SHOWN = 10

export default function AuthorProfile({ id }: { id: string }) {
  const state = useResource(`author:${id}`, s => api.author(id, s))
  if (!state.data) return <Loading {...state} lines={10} />
  return <Author id={id} a={state.data} />
}

function Author({ id, a }: { id: string; a: Profile }) {
  const similar = useResource(`author:similar:${id}`, s => api.authorSimilar(id, 4, s))
  const partial = usePartialNote(a.yearly_activity)
  const papersLink = `/papers?author=${encodeURIComponent(a.name)}&author_id=${a.id}`
  const breakdown = new Map(a.productivity_breakdown.map(p => [p.year, p]))
  const perYear = a.yearly_activity.map(y => {
    const b = breakdown.get(y.year)
    return { year: y.year, papers: y.count, change: y.growth_rate, together: b?.collaborative_papers ?? 0, alone: b?.solo_papers ?? 0, coauthors: b?.avg_coauthors ?? null }
  })

  return (
    <>
      <PageHeader title={a.name} note={`${count(a.total_publications, 'paper')} with ${count(a.collaborator_count, 'coauthor')}, ${years(a.first_publication_year, a.last_publication_year)}`}>
        <BoardButton item={{ key: `researcher:${a.id}`, type: 'researcher', id: a.id, title: a.name, subtitle: count(a.total_publications, 'paper'), href: `/authors/${a.id}` }} />
        <a className="button" href={`/network?author=${id}`}>Open network</a>
        <PrintButton />
      </PageHeader>
      <Columns>
        <div>
          <Section id="publications" title="Papers each year" note={partial}>
            <YearChart caption={`Papers by ${a.name} per year`} height={240} data={perYear} onYear={y => navigate(`${papersLink}&start_year=${y}&end_year=${y}`)} modes={[
              { id: 'papers', label: 'Papers', series: [{ key: 'papers', label: 'Papers' }] },
              { id: 'alone', label: 'Alone or together', series: [{ key: 'together', label: 'With coauthors' }, { key: 'alone', label: 'Alone' }] },
              { id: 'coauthors', label: 'Coauthors per paper', kind: 'lines', series: [{ key: 'coauthors', label: 'Coauthors per paper' }], format: n => n.toFixed(1) },
              { id: 'change', label: 'Change', series: [{ key: 'change', label: 'Change from the year before' }], format: percent, axis: n => `${n}%` },
            ]} />
          </Section>
          <NewestPapers id={id} name={a.name} link={papersLink} />
        </div>
        <div>
          <Section id="collaborators" title="Closest coauthors" note="Papers written together">
            <RankList empty="No coauthors recorded." items={a.collaborators.map(c => ({ key: c.author_id, href: `/authors/${c.author_id}`, label: c.name, value: full(c.shared_papers) }))} />
          </Section>
          <Section id="venues" title="Main venues">
            <RankList empty="No venues recorded." items={a.top_venues.map(v => ({ key: v.venue_id, href: `/venues/${v.venue_id}`, label: v.name, value: full(v.papers) }))} />
          </Section>
          {a.primary_topics && a.primary_topics.length > 0 && (
            <Section title="Topics" note="Matched from words in the titles">
              <RankList items={a.primary_topics.map(t => ({ key: t.topic_id, href: `/topics/${t.topic_id}`, label: t.topic_name, value: full(t.publication_count) }))} />
            </Section>
          )}
        </div>
      </Columns>
      <Section id="collaboration-graph" title="Coauthor network" note="The closest coauthors, up to 20, and who of them wrote together" action={<a href={`/network?author=${id}`}>Open the full network</a>}>
        <WhenVisible><ProfileGraph id={id} /></WhenVisible>
      </Section>
      {a.career_intelligence && <Career career={a.career_intelligence} />}
      {similar.data && similar.data.length > 0 && (
        <Section id="similar" title="Similar researchers" note="By shared topics, venues and coauthors, and by years publishing">
          <ul className="cards">
            {similar.data.map(peer => (
              <li key={peer.author_id}>
                <h3><a href={`/authors/${peer.author_id}`}><Name>{peer.name}</Name></a></h3>
                <p className="note">{count(peer.papers, 'paper')}, {Math.floor(peer.similarity_score)}% similar</p>
                <ul>{peer.reasons.map(r => <li key={r}>{r}</li>)}</ul>
              </li>
            ))}
          </ul>
        </Section>
      )}
    </>
  )
}

function NewestPapers({ id, name, link }: { id: string; name: string; link: string }) {
  const state = useResource(`author:papers:${id}`, s => api.publicationsSearch({ author_id: Number(id), sort_by: 'year', sort_order: 'desc', limit: 25 }, s))
  const [all, setAll] = useState(false)
  if (!state.data) return <Section id="papers" title="Newest papers"><Loading {...state} lines={8} /></Section>
  const { items, total } = state.data
  return (
    <Section id="papers" title="Newest papers" action={total > items.length && <a href={link}>All {full(total)} papers</a>}>
      {items.length ? <RecordList papers={all ? items : items.slice(0, SHOWN)} highlight={Number(id)} /> : <p className="note">DBLP has no papers for {name}.</p>}
      {items.length > SHOWN && <button type="button" className="plain more" onClick={() => setAll(!all)}>{all ? 'Show fewer' : `Show ${items.length}`}</button>}
    </Section>
  )
}

function Career({ career }: { career: CareerIntelligence }) {
  const busiest = career.activity_increases[0]
  return (
    <Section id="career" title="Career in short">
      <p className="prose">{career.narrative}</p>
      <dl className="details">
        {career.topic_transitions.map(era => <div key={era.era_name}><dt>{era.era_name}, {years(era.start_year, era.end_year)}</dt><dd>{era.primary_focus === 'No matched topic' ? 'No words in the titles match a topic' : `Mostly ${era.primary_focus}`}</dd></div>)}
        {busiest && <div><dt>Largest increase, {busiest.year}</dt><dd>{busiest.signals.join('. ')}</dd></div>}
      </dl>
    </Section>
  )
}

/** Loads its content only when it is about to be scrolled into view. */
function WhenVisible({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null)
  const [visible, setVisible] = useState(false)
  useEffect(() => {
    if (!ref.current || visible) return
    const observer = new IntersectionObserver(([entry]) => { if (entry.isIntersecting) setVisible(true) }, { rootMargin: '320px' })
    observer.observe(ref.current)
    return () => observer.disconnect()
  }, [visible])
  return <div ref={ref} style={{ minHeight: visible ? undefined : 380 }}>{visible && children}</div>
}

function ProfileGraph({ id }: { id: string }) {
  const state = useResource(`profile-graph:${id}`, s => api.graph(new URLSearchParams({ author_id: id, limit: '21' }), s))
  if (!state.data) return <Loading {...state} />
  if (!state.data.edges.length) return <p className="note">No coauthors recorded, so there is no network to draw.</p>
  return <NetworkGraph graph={state.data} compact onCenterNode={next => navigate(`/network?author=${next}`)} />
}
