import { useState, type ReactNode } from 'react'
import type { PublicationItem } from '../api'
import { paperTitle } from '../lib/format'
import { recordGroup, recordLabel } from '../lib/recordTypes'
import { Name } from './Page'

/** The square in the color of the record type that stands before every paper. */
export const TypeMark = ({ type }: { type: string | null | undefined }) =>
  <span className="type-mark" data-group={recordGroup(type)} aria-hidden="true" />

const SHOWN_AUTHORS = 8
const SHOWN_RANKS = 10

function Authors({ paper, highlight }: { paper: PublicationItem; highlight?: number }) {
  if (!paper.authors?.length) return null
  // Keep the researcher whose page this is visible, also far down a long author list.
  const shown = paper.authors.slice(0, SHOWN_AUTHORS)
  const own = paper.authors.find(a => a.author_id === highlight)
  if (own && !shown.includes(own)) shown[shown.length - 1] = own
  const rest = paper.authors.length - shown.length
  return (
    <p className="record-authors">
      {shown.map((a, i) => (
        <span key={a.author_id}>
          {i > 0 && ', '}
          {a.author_id === highlight ? <strong><Name>{a.name}</Name></strong> : <a href={`/authors/${a.author_id}`}><Name>{a.name}</Name></a>}
        </span>
      ))}
      {rest > 0 && ` and ${rest} more`}
    </p>
  )
}

/** Papers set like a printed reference list. */
export function RecordList({ papers, highlight }: { papers: PublicationItem[]; highlight?: number }) {
  return (
    <ol className="records">
      {papers.map(p => (
        <li key={p.publication_id}>
          <TypeMark type={p.type} />
          <div>
            <a className="record-title" href={`/papers/${p.publication_id}`}>{paperTitle(p.title)}</a>
            <Authors paper={p} highlight={highlight} />
            <p className="record-source">
              {recordLabel(p.type, p.venue_name)}
              {p.venue_name && <>, <a href={`/venues/${p.venue_id}`}>{p.venue_name}</a></>}
              {p.topics?.slice(0, 2).map(t => <span key={t.topic_id} className="record-topic"><a href={`/topics/${t.topic_id}`}>{t.topic_name}</a></span>)}
            </p>
          </div>
          <span className="record-year">{p.year ?? 'No year'}</span>
        </li>
      ))}
    </ol>
  )
}

export type RankItem = { key: string | number; href?: string; label: string; value: ReactNode; detail?: string }

export function RankList({ items, empty = 'Nothing recorded.' }: { items: RankItem[]; empty?: string }) {
  const [all, setAll] = useState(false)
  if (!items.length) return <p className="note">{empty}</p>
  return <>
    <ol className="rank-list">
      {(all ? items : items.slice(0, SHOWN_RANKS)).map(item => {
        const body = <><span><Name>{item.label}</Name>{item.detail && <small>{item.detail}</small>}</span><em>{item.value}</em></>
        return <li key={item.key}>{item.href ? <a href={item.href}>{body}</a> : <div>{body}</div>}</li>
      })}
    </ol>
    {items.length > SHOWN_RANKS && <button type="button" className="plain more" onClick={() => setAll(!all)}>{all ? 'Show fewer' : `Show all ${items.length}`}</button>}
  </>
}
