import { api } from '../api'
import { PrintButton } from '../components/Actions'
import { BarList } from '../components/Charts'
import { Loading, PageHeader, Section } from '../components/Page'
import { useResource } from '../hooks/useResource'
import { full } from '../lib/format'

export default function DataQuality() {
  const state = useResource('data-quality', api.dataQuality)
  return (
    <>
      <PageHeader title="Data quality" note="How complete the records are, and how every calculated number is made"><PrintButton /></PageHeader>
      {!state.data ? <Loading {...state} lines={10} /> : <>
        <Section title="How complete the records are" note={`Share of all ${full(state.data.health.total_publications)} papers, measured in the database`}>
          <BarList items={state.data.audits.map(a => ({ label: a.metric, value: `${a.completeness_percentage.toFixed(1)}%, ${a.detail.split(' of ')[0]}`, share: a.completeness_percentage }))} />
        </Section>
        <Section title="How the scores are calculated" note="These are calculations of this project, not of DBLP. DBLP has no citation counts or affiliations, so none are shown.">
          <div className="formulas">
            {state.data.formulas.map(f => (
              <article key={f.metric_id}>
                <h3>{f.name}</h3>
                <p>{f.interpretation}</p>
                <details>
                  <summary>What goes in, and its limits</summary>
                  <ul>{f.inputs.map(i => <li key={i}>{i}</li>)}</ul>
                  <p>{f.baseline}</p>
                  <p>{f.limitations}</p>
                </details>
              </article>
            ))}
          </div>
        </Section>
      </>}
    </>
  )
}
