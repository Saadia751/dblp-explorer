import { Bar, BarChart, CartesianGrid, Line, LineChart, ReferenceLine, ResponsiveContainer, Scatter, ScatterChart, Tooltip, XAxis, YAxis } from 'recharts'
import type { Decade, GrowthRow, VenueHeatmapPoint } from '../api'
import { axisFor, yearTicks } from '../lib/axis'
import { compact, full, percent } from '../lib/format'
import { useLastCompleteYear } from '../lib/corpus'
import { ChartTooltip, Legend, TICK } from './YearChart'

/** Shares of a whole as labelled bars. Plain HTML, so it reads as a list. */
export function BarList({ items }: { items: { label: string; value: string; share: number }[] }) {
  return (
    <ul className="bar-list">
      {items.map(i => <li key={i.label}><span>{i.label}</span><em>{i.value}</em><i><b style={{ width: `${Math.max(i.share, .3)}%` }} /></i></li>)}
    </ul>
  )
}

export type DecadeMetric = 'publications' | 'authors' | 'average_authors_per_paper'
export const DECADE_METRICS: { value: DecadeMetric; label: string }[] = [
  { value: 'publications', label: 'Papers' },
  { value: 'authors', label: 'Researchers' },
  { value: 'average_authors_per_paper', label: 'Authors per paper' },
]

export function DecadeChart({ data, metric, onDecade }: { data: Decade[]; metric: DecadeMetric; onDecade: (decade: number) => void }) {
  const lastComplete = useLastCompleteYear()
  const average = metric === 'average_authors_per_paper'
  const format = average ? (n: number) => n.toFixed(2) : full
  return (
    <div className="chart-area" style={{ height: 260 }} role="group" aria-label="Each decade. Use the arrow keys to read the values, or open the table below.">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ left: 0, right: 8, top: 8, bottom: 0 }} style={{ cursor: 'pointer' }} onClick={(s: any) => { if (s?.activeLabel) onDecade(Number(s.activeLabel)) }}>
          <CartesianGrid vertical={false} stroke="var(--line)" />
          <XAxis dataKey="decade" tickFormatter={d => `${d}s`} tick={TICK} tickLine={false} axisLine={false} interval="preserveStartEnd" />
          <YAxis width={48} tick={TICK} tickFormatter={average ? n => String(n) : compact} tickLine={false} axisLine={false} {...axisFor(data.map(d => d[metric]))} />
          <Tooltip isAnimationActive={false} cursor={{ fill: 'var(--raise)' }} content={(p: any) => <ChartTooltip {...p} label={p.label && `${p.label}s`} rows={d => [
            { label: DECADE_METRICS.find(m => m.value === metric)!.label, value: format(d[metric]) },
            ...(d.decade + 9 > lastComplete ? [{ label: 'Decade not complete', value: '' }] : []),
          ]} />} />
          <Bar dataKey={metric} maxBarSize={24} isAnimationActive={false} shape={(p: any) => p.decade + 9 > lastComplete && !average
            ? <rect x={p.x + .5} y={p.y + .5} width={p.width - 1} height={Math.max(p.height - .5, 1)} fill="none" stroke="var(--text-3)" strokeDasharray="3 2" />
            : <rect x={p.x} y={p.y} width={p.width} height={p.height} fill="var(--bar)" />} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  )
}

/** Two venues over time: the open one in ink, the other in grey. */
export function CompareChart({ data, names }: { data: { year: number; venue: string; count: number }[]; names: [string, string] }) {
  const lastComplete = useLastCompleteYear()
  const shown = data.filter(d => d.year <= lastComplete)
  // A venue without a row for a year had no papers, unless the year is outside its lifetime.
  const life = names.map(name => shown.filter(d => d.venue === name).map(d => d.year))
  const start = Math.min(...life.flat()), end = Math.max(...life.flat())
  const rows = Array.from({ length: Math.max(0, end - start + 1) }, (_, i) => start + i).map(year => ({
    year,
    ...Object.fromEntries(names.map((name, n) => [n, year < life[n][0] || year > life[n][life[n].length - 1] ? null : shown.find(d => d.year === year && d.venue === name)?.count ?? 0])),
  }))
  const series = names.map((label, i) => ({ key: String(i), label, color: i ? 'var(--bar-2)' : 'var(--text)' }))
  return (
    <>
      <Legend series={series} />
      <div className="chart-area" style={{ height: 260 }} role="group" aria-label={`Papers per year in ${names.join(' and ')}. Use the arrow keys to read each year.`}>
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={rows} margin={{ left: 0, right: 8, top: 8, bottom: 0 }}>
            <CartesianGrid vertical={false} stroke="var(--line)" />
            <XAxis dataKey="year" tick={TICK} tickLine={false} axisLine={false} ticks={yearTicks(start, end)} interval={0} />
            <YAxis width={48} tick={TICK} tickFormatter={compact} tickLine={false} axisLine={false} {...axisFor(shown.map(d => d.count))} />
            <Tooltip isAnimationActive={false} cursor={{ stroke: 'var(--line-strong)' }} content={(p: any) => <ChartTooltip {...p} rows={d => series.map(s => ({ label: s.label, value: d[s.key] == null ? 'None' : full(d[s.key]), color: s.color }))} />} />
            {[...series].reverse().map(s => <Line key={s.key} dataKey={s.key} stroke={s.color} strokeWidth={2} dot={false} activeDot={{ r: 4, strokeWidth: 0, fill: s.color }} isAnimationActive={false} />)}
          </LineChart>
        </ResponsiveContainer>
      </div>
    </>
  )
}

const POWERS = [100, 1000, 10000, 100000, 1000000]

/** Earlier against recent papers on equal log scales. Above the diagonal means more papers recently. */
export function GrowthScatter({ data, recent, earlier, onSelect }: { data: GrowthRow[]; recent: string; earlier: string; onSelect: (id: number) => void }) {
  const values = data.flatMap(d => [d.historical_publications, d.recent_publications]).filter(n => n > 0)
  const low = 10 ** Math.floor(Math.log10(Math.min(...values)))
  const high = 10 ** Math.ceil(Math.log10(Math.max(...values)))
  const axis = { type: 'number' as const, scale: 'log' as const, domain: [low, high], ticks: POWERS.filter(p => p >= low && p <= high), tick: TICK, tickFormatter: compact, tickLine: false, axisLine: false, allowDataOverflow: true }
  return (
    <div className="chart-area" style={{ height: 380 }}>
      <ResponsiveContainer width="100%" height="100%">
        <ScatterChart margin={{ left: 0, right: 16, top: 12, bottom: 20 }}>
          <CartesianGrid stroke="var(--line)" />
          <XAxis {...axis} dataKey="historical_publications" label={{ value: `Papers ${earlier}`, position: 'insideBottom', offset: -12, fill: 'var(--text-3)', fontSize: 12 }} />
          <YAxis {...axis} dataKey="recent_publications" width={56} label={{ value: `Papers ${recent}`, angle: -90, position: 'insideLeft', style: { textAnchor: 'middle' }, fill: 'var(--text-3)', fontSize: 12 }} />
          <ReferenceLine segment={[{ x: low, y: low }, { x: high, y: high }]} stroke="var(--line-strong)" strokeDasharray="4 3" />
          <Tooltip isAnimationActive={false} cursor={false} content={(p: any) => <ChartTooltip {...p} label={p.payload?.[0]?.payload.name} rows={(d: GrowthRow) => [
            { label: recent, value: full(d.recent_publications) },
            { label: earlier, value: full(d.historical_publications) },
            { label: 'Change', value: percent(d.growth_rate) },
          ]} />} />
          <Scatter data={data} fill="var(--bar)" fillOpacity={.75} stroke="var(--bg)" cursor="pointer" isAnimationActive={false} onClick={(d: any) => onSelect(d.id ?? d.payload?.id)} />
        </ScatterChart>
      </ResponsiveContainer>
    </div>
  )
}

export function VenueHeatmap({ data, href }: { data: VenueHeatmapPoint[]; href: (venue: string) => string | undefined }) {
  const years = [...new Set(data.map(d => d.year))].sort((a, b) => a - b)
  const total = new Map<string, number>()
  const cells = new Map(data.map(d => [`${d.venue}|${d.year}`, d.count]))
  data.forEach(d => total.set(d.venue, (total.get(d.venue) ?? 0) + d.count))
  const venues = [...total].sort((a, b) => b[1] - a[1]).map(([name]) => name)
  const max = Math.max(...data.map(d => d.count), 1)
  // Square root steps: CoRR is so much larger that equal steps would leave every other row blank.
  const strength = (n: number) => Math.sqrt(n / max)
  // Skips the middle greys, where neither light nor dark numbers are readable.
  const shade = (s: number) => s > .5 ? .6 + .6 * (s - .5) : .06 + .68 * s
  return (
    <>
      <div className="table-scroll" tabIndex={0} role="region" aria-label="Papers per venue and year">
        <table className="heatmap">
          <thead><tr><th scope="col">Venue</th>{years.map(y => <th key={y} scope="col">{y}</th>)}</tr></thead>
          <tbody>
            {venues.map(v => (
              <tr key={v}>
                <th scope="row">{href(v) ? <a href={href(v)}>{v}</a> : v}</th>
                {years.map(y => {
                  const n = cells.get(`${v}|${y}`) ?? 0
                  return <td key={y} title={`${v}, ${y}: ${full(n)} papers`} data-strong={strength(n) > .5} style={n ? { background: `rgba(var(--heat), ${shade(strength(n)).toFixed(3)})` } : undefined}>{n ? compact(n) : ''}</td>
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="note heat-key">A stronger shade means more papers. The largest value is {full(max)} in one year.</p>
    </>
  )
}

/** One small chart per topic on a shared scale. */
export function SmallMultiples({ groups, from, to, onRemove }: { groups: { id: number; name: string; points: { year: number; count: number }[] }[]; from: number; to: number; onRemove: (id: number) => void }) {
  const scale = axisFor(groups.flatMap(g => g.points.map(p => p.count)), true, 2)
  const years = Array.from({ length: to - from + 1 }, (_, i) => from + i)
  return (
    <ul className="multiples">
      {groups.map(g => (
        <li key={g.id}>
          <header>
            <a href={`/topics/${g.id}`}>{g.name}</a>
            {groups.length > 1 && <button type="button" className="plain" aria-label={`Remove ${g.name} from the comparison`} onClick={() => onRemove(g.id)}>Remove</button>}
          </header>
          <div style={{ height: 120 }}>
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={years.map(year => ({ year, count: g.points.find(p => p.year === year)?.count ?? 0 }))} margin={{ left: 0, right: 0, top: 4, bottom: 0 }} barCategoryGap="12%">
                <CartesianGrid vertical={false} stroke="var(--line)" />
                <XAxis dataKey="year" tick={TICK} tickLine={false} axisLine={false} ticks={yearTicks(from, to)} interval={0} />
                <YAxis width={40} {...scale} tick={TICK} tickFormatter={compact} tickLine={false} axisLine={false} />
                <Tooltip isAnimationActive={false} cursor={{ fill: 'var(--raise)' }} content={(p: any) => <ChartTooltip {...p} rows={d => [{ label: 'Papers', value: full(d.count) }]} />} />
                <Bar dataKey="count" fill="var(--bar)" isAnimationActive={false} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </li>
      ))}
    </ul>
  )
}
