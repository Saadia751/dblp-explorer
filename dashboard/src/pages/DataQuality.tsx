import { useEffect, useState } from 'react'
import { api, type DataQualityResponse } from '../api'
import { ChartCard, PageHeader, ResourceState } from '../components/ChartCard'
import { MetricCard, full } from '../components/MetricCard'
import { ExportToolbar } from '../components/ExportToolbar'

export default function DataQuality() {
  const [data, setData] = useState<DataQualityResponse | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    const controller = new AbortController()
    setLoading(true)
    setError(null)
    api.dataQuality(controller.signal)
      .then(value => { if (!controller.signal.aborted) setData(value) })
      .catch(err => { if (!controller.signal.aborted) setError(err.message || 'Failed to load data quality telemetry') })
      .finally(() => { if (!controller.signal.aborted) setLoading(false) })
    return () => controller.abort()
  }, [attempt])

if (loading) return <div className="resource-state">Checking the database...</div>
if (error || !data) return <div className="resource-state error" role="alert"><p>{error || 'Data quality information is unavailable.'}</p><button type="button" onClick={() => setAttempt(value => value + 1)}>Try again</button></div>

  const { health, audits, formulas } = data

  return (
    <div className="data-quality-page">
      <PageHeader
        title="Data quality"
        description="Check how complete the records are, where they came from, and how the calculated measures work."
      >
        <ExportToolbar title="dblp-data-quality-report" showPrint={true} />
      </PageHeader>

      {/* Database Vital Signs Metric Strip */}
      <div className="metric-strip">
        <MetricCard label="Indexed Publications" value={full(health.total_publications)} detail="Indexed bibliography records" />
        <MetricCard label="Computer Scientists" value={full(health.total_authors)} detail="Distinct indexed author identities" />
<MetricCard label="Publication venues" value={full(health.total_venues)} detail="Proceedings and journals" />
        <MetricCard label="Collaboration Ties" value={full(health.total_collaborations)} detail="Recorded co-authorship edges" />
        <MetricCard label="Historical Span" value={health.active_years_span} detail="Publication-year coverage" />
      </div>

      {/* Metadata Completeness Audits */}
      <ChartCard
        title="Metadata completeness"
        description="Measured from the database: the share of publications that have each field."
      >
        <div className="dq-audit-grid">
          {audits.map(a => (
            <div key={a.metric} className="dq-audit-row">
              <div className="dq-audit-info">
                <span className="dq-audit-dim">{a.dimension}</span>
                <strong className="dq-audit-name">{a.metric}</strong>
              </div>
              <div className="dq-audit-bar-wrapper">
                <div className="dq-audit-bar-bg" role="meter" aria-label={a.metric} aria-valuemin={0} aria-valuemax={100} aria-valuenow={a.completeness_percentage}>
                  <div
                    className="dq-audit-bar-fill"
                    style={{ width: `${a.completeness_percentage}%` }}
                  />
                </div>
                <span className="dq-audit-pct">{a.completeness_percentage.toFixed(1)}%</span>
              </div>
              <span className="dq-audit-detail">{a.detail}</span>
            </div>
          ))}
        </div>
      </ChartCard>

      <ChartCard
        title="How scores are calculated"
        description="These scores are project calculations on DBLP records. DBLP has no citation counts or affiliations, so none are shown."
      >
        <div className="dq-score-list">
          {formulas.map(f => (
            <section key={f.metric_id}>
              <h3>{f.name}</h3>
              <p>{f.interpretation}</p>
              <p><strong>Limits:</strong> {f.limitations}</p>
            </section>
          ))}
        </div>
      </ChartCard>
    </div>
  )
}

