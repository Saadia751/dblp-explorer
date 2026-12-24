import { api, type PublicationItem } from '../api'
import { useResource } from '../hooks/useResource'
import { ChartCard, PageHeader, ResourceState } from '../components/ChartCard'
import { MetricCard } from '../components/MetricCard'
import { DataTable } from '../components/DataTable'
import { ExportToolbar } from '../components/ExportToolbar'
import { BoardButton } from '../components/BoardButton'

export default function PaperDetail({ id }: { id: string }) {
  const state = useResource(`paper:${id}`, s => api.publication(id, s))
  const paper = state.data

  if (!paper) {
    return <ResourceState {...state} />
  }

  return (
    <>
      <PageHeader
        title={paper.title}
        description={`Indexed academic work published in ${paper.year ?? 'DBLP'} (${paper.type ?? 'Publication'}).`}
      >
        <BoardButton item={{ key: `paper:${paper.publication_id}`, type: 'paper', id: paper.publication_id, title: paper.title, subtitle: `${paper.year ?? 'Undated'} · ${paper.venue_name ?? 'DBLP'}`, href: `/papers/${paper.publication_id}` }} />
      </PageHeader>

      <div className="metric-strip">
        <MetricCard label="Publication Year" value={paper.year ? String(paper.year) : 'N/A'} detail="DBLP indexed year" />
        <MetricCard label="Format / Type" value={paper.type ?? 'article'} detail="Bibliographic record" />
        <MetricCard label="Authors" value={paper.authors.length} detail="Linked author records" />
        <MetricCard label="Topics" value={paper.topics?.length ?? 0} detail="Matched from words in the title" />
      </div>

        {/* Paper Metadata & Authors */}
        <ChartCard
          title="Bibliographic Metadata & Authorship"
          description="Indexed publication outlet and contributing authors."
          action={
            <ExportToolbar
              title={`paper-${paper.publication_id}`}
              showPrint={true}
            />
          }
        >
          <div className="paper-meta-details">
            <div className="paper-detail-row">
              <span className="paper-label">Publication Outlet</span>
              <span className="paper-val">
                {paper.venue_name ? (
                  <a className="text-link" href={`/venues/${paper.venue_id}`}>
                    <strong>{paper.venue_name}</strong>
                  </a>
                ) : (
                  'Indexed Computer Science Bibliography'
                )}
              </span>
            </div>

            <div className="paper-detail-row">
              <span className="paper-label">Contributing Authors</span>
              <div className="paper-authors-list">
                {paper.authors.length ? (
                  paper.authors.map(a => (
                    <a key={a.author_id} className="paper-author-badge" href={`/authors/${a.author_id}`}>
                      {a.name}
                    </a>
                  ))
                ) : (
                  <span>No author records attached.</span>
                )}
              </div>
            </div>

            <div className="paper-detail-row">
              <span className="paper-label">Research Topics</span>
              <div className="paper-topics-list">
                {paper.topics && paper.topics.length ? (
                  paper.topics.map(t => (
                    <a key={t.topic_id} className="paper-topic-badge" href={`/topics/${t.topic_id}`}>
                      {t.topic_name}
                    </a>
                  ))
                ) : (
                  <span style={{ color: 'var(--muted)', fontSize: '12px' }}>General Computer Science</span>
                )}
              </div>
            </div>

            <div className="paper-detail-row">
              <span className="paper-label">External Links</span>
              <div className="paper-external-links">
                {paper.dblp_url && (
                  <a
                    className="external-link-btn"
                    href={paper.dblp_url}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    Open in DBLP ↗
                  </a>
                )}
                <a
                  className="external-link-btn"
                  href={`https://scholar.google.com/scholar?q=${encodeURIComponent(paper.title)}`}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  Google Scholar ↗
                </a>
              </div>
            </div>
          </div>
        </ChartCard>

      {/* Paper Relationship Explorer */}
      {paper.related_papers && paper.related_papers.length > 0 && (
        <ChartCard
          title="Related papers"
          description="Papers with the same title-based topics, or from the same venue when no topic matched."
        >
          <div className="paper-relationship-hub" aria-label="Paper relationships">
            <div className="paper-relationship-card"><strong>Shared topics</strong><span>{paper.topics?.length ?? 0} indexed topics</span></div>
            <div className="paper-relationship-card"><strong>Shared authors</strong><span>{paper.authors.length} contributing authors</span></div>
            {paper.venue_name && <a className="paper-relationship-card" href={`/venues/${paper.venue_id}`}><strong>Publication venue</strong><span>{paper.venue_name}</span></a>}
          </div>
          <DataTable<PublicationItem>
            rows={paper.related_papers}
            rowKey={rp => rp.publication_id}
            caption="Related publications"
            columns={[
              { key: 'rank', label: '#', render: (_, i) => i + 1 },
              {
                key: 'title',
                label: 'Title',
                render: rp => (
                  <a href={`/papers/${rp.publication_id}`}>
                    <strong>{rp.title}</strong>
                  </a>
                ),
                value: rp => rp.title
              },
              { key: 'year', label: 'Year', render: rp => rp.year ?? 'N/A', value: rp => rp.year ?? 0, numeric: true },
              { key: 'venue', label: 'Venue', render: rp => rp.venue_name ?? 'N/A', value: rp => rp.venue_name ?? '' },
              {
                key: 'action',
                label: 'View',
                render: rp => (
                  <a className="text-link" href={`/papers/${rp.publication_id}`}>
                    Paper Details →
                  </a>
                )
              }
            ]}
          />
        </ChartCard>
      )}
    </>
  )
}

