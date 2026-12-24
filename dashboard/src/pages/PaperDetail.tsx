import { useEffect } from 'react'
import { api } from '../api'
import { BoardButton, PrintButton } from '../components/Actions'
import { RecordList, TypeMark } from '../components/Lists'
import { Loading, Name, Section } from '../components/Page'
import { useResource } from '../hooks/useResource'
import { paperTitle } from '../lib/format'
import { recordLabel } from '../lib/recordTypes'

export default function PaperDetail({ id }: { id: string }) {
  const state = useResource(`paper:${id}`, s => api.publication(id, s))
  const paper = state.data
  useEffect(() => { if (paper) document.title = `${paperTitle(paper.title)} · DBLP Research Intelligence` }, [paper])
  if (!paper) return <Loading {...state} />

  const source = [paper.venue_name, paper.year].filter(Boolean).join(', ')
  const key = paper.dblp_url?.replace('https://dblp.org/rec/', '')
  return (
    <>
      <header className="page-header paper-header">
        <p className="paper-kind"><TypeMark type={paper.type} />{recordLabel(paper.type, paper.venue_name)}{paper.venue_name && <>, <a href={`/venues/${paper.venue_id}`}>{paper.venue_name}</a></>}{paper.year && `, ${paper.year}`}</p>
        <h1>{paperTitle(paper.title)}</h1>
        <p className="paper-authors">
          {paper.authors.length ? paper.authors.map((a, i) => <span key={a.author_id}>{i > 0 && ', '}<a href={`/authors/${a.author_id}`}><Name>{a.name}</Name></a></span>) : 'DBLP lists no authors for this record.'}
        </p>
        <div className="actions">
          <BoardButton item={{ key: `paper:${paper.publication_id}`, type: 'paper', id: paper.publication_id, title: paperTitle(paper.title), subtitle: source, recordType: paper.type, href: `/papers/${paper.publication_id}` }} />
          {paper.dblp_url && <a className="button" href={paper.dblp_url} target="_blank" rel="noopener noreferrer">Open in DBLP</a>}
          <a className="button" href={`https://scholar.google.com/scholar?q=${encodeURIComponent(paper.title)}`} target="_blank" rel="noopener noreferrer">Find in Google Scholar</a>
          <PrintButton />
        </div>
      </header>
      <dl className="details">
        <div><dt>Topics</dt><dd>{paper.topics?.length ? paper.topics.map((t, i) => <span key={t.topic_id}>{i > 0 && ', '}<a href={`/topics/${t.topic_id}`}>{t.topic_name}</a></span>) : 'No words in the title match a topic'}</dd></div>
        {key && <div><dt>DBLP key</dt><dd><code>{key}</code></dd></div>}
      </dl>
      {paper.related_papers?.length > 0 && (
        <Section title="Related papers" note={paper.topics?.length ? 'Papers that share the most topics with this one' : `Other papers from ${paper.venue_name}`}>
          <RecordList papers={paper.related_papers} />
        </Section>
      )}
    </>
  )
}
