import { useState } from 'react'
import { Bar, BarChart, CartesianGrid, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { axisFor, yearTicks } from '../lib/axis'
import { compact, full } from '../lib/format'
import { useLastCompleteYear } from '../lib/corpus'
import { Choice, Empty } from './Page'
import { DataTable } from './DataTable'

type Row = { year: number } & Record<string, number | null>
export type Series = { key: string; label: string; color?: string; total?: number }
export type Mode = {
  id: string
  label: string
  series: Series[]
  kind?: 'bars' | 'lines'
  format?: (n: number) => string
  axis?: (n: number) => string
}

const INK = ['var(--bar)', 'var(--bar-2)']
const color = (series: Series, index: number) => series.color ?? INK[index % INK.length]
const RECENT = 15

export const TICK = { fill: 'var(--text-3)', fontSize: 12 }

// A 1px gap between stacked parts, so neighbours stay apart without an outline.
function Block({ x, y, width, height, fill, partial }: any) {
  const h = Math.abs(height ?? 0)
  if (!h || !width) return null
  const top = height < 0 ? y + height : y
  if (partial) return <rect x={x + .5} y={top + .5} width={Math.max(width - 1, 1)} height={Math.max(h - .5, 1)} fill="none" stroke="var(--text-3)" strokeDasharray="3 2" />
  return <rect x={x} y={top} width={width} height={h > 2 ? h - 1 : h} fill={fill} />
}

export function ChartTooltip({ active, payload, label, rows }: { active?: boolean; payload?: readonly any[]; label?: any; rows: (point: any) => { label: string; value: string; color?: string }[] }) {
  if (!active || !payload?.length) return null
  return (
    <div className="chart-tooltip">
      {label != null && <strong>{label}</strong>}
      <dl>{rows(payload[0].payload).map(r => <div key={r.label}><dt>{r.color && <i style={{ background: r.color }} />}{r.label}</dt><dd>{r.value}</dd></div>)}</dl>
    </div>
  )
}

export function Legend({ series }: { series: Series[] }) {
  return <ul className="legend">{series.map((s, i) => <li key={s.key}><i style={{ background: color(s, i) }} />{s.label}{s.total !== undefined && <b>{full(s.total)}</b>}</li>)}</ul>
}

/** Values per year. Years that DBLP has only partly recorded get a dashed outline in bars and are left out of lines. */
export function YearChart({ data, modes, caption, height = 300, onYear }: { data: Row[]; modes: Mode[]; caption: string; height?: number; onYear?: (year: number) => void }) {
  const lastComplete = useLastCompleteYear()
  const [modeId, setModeId] = useState(modes[0].id)
  const [range, setRange] = useState<'all' | 'recent'>('all')
  const [table, setTable] = useState(false)
  if (!data.length) return <Empty><p>There are no dated papers to show.</p></Empty>

  const mode = modes.find(m => m.id === modeId) ?? modes[0]
  const { series, kind = 'bars', format = full } = mode
  const axis = mode.axis ?? (format === full ? compact : format)
  const signed = data.some(d => series.some(s => (d[s.key] ?? 0) < 0))
  const showPartial = kind === 'bars' && !signed
  const inRange = data.filter(d => range === 'all' || d.year > lastComplete - RECENT)
  const rows = inRange.filter(d => showPartial || d.year <= lastComplete).map(d => {
    if (!showPartial || d.year <= lastComplete) return d
    const sum = series.reduce((total, s) => total + (d[s.key] ?? 0), 0)
    return { ...Object.fromEntries(series.map(s => [s.key, 0])), year: d.year, partial: sum, source: d } as unknown as Row
  })
  if (!rows.length) return <Empty><p>All dated papers are from {lastComplete + 1} or later, which DBLP has not finished recording.</p></Empty>

  const first = rows[0].year, last = rows[rows.length - 1].year
  const scale = axisFor(kind === 'lines'
    ? rows.flatMap(r => series.map(s => r[s.key]))
    : rows.map(r => r.partial ?? (signed ? r[series[0].key] : series.reduce((sum, s) => sum + (r[s.key] ?? 0), 0))), kind === 'bars' || format === full)
  const details = (point: any) => {
    const source = point.source ?? point
    const parts = series.filter(s => source[s.key] != null).map(s => ({ label: s.label, value: format(source[s.key]), color: series.length > 1 ? color(s, series.indexOf(s)) : undefined }))
    if (series.length > 1 && kind === 'bars') parts.push({ label: 'Total', value: format(series.reduce((sum, s) => sum + (source[s.key] ?? 0), 0)), color: undefined })
    return point.source ? [...parts, { label: 'Year not complete', value: '' }] : parts
  }
  const common = {
    data: rows,
    margin: { left: 0, right: 8, top: 8, bottom: 0 },
    onClick: onYear && ((state: any) => { if (state?.activeLabel) onYear(Number(state.activeLabel)) }),
    style: onYear ? { cursor: 'pointer' } : undefined,
  }
  const axes = [
    <CartesianGrid key="grid" vertical={false} stroke="var(--line)" />,
    <XAxis key="x" dataKey="year" ticks={yearTicks(first, last)} interval={0} tick={TICK} tickLine={false} axisLine={false} />,
    <YAxis key="y" width={48} tick={TICK} tickFormatter={axis} tickLine={false} axisLine={false} {...scale} />,
    <Tooltip key="tip" isAnimationActive={false} cursor={kind === 'bars' ? { fill: 'var(--raise)' } : { stroke: 'var(--line-strong)' }} content={(p: any) => <ChartTooltip {...p} rows={details} />} />,
  ]

  return (
    <div className="chart">
      <div className="chart-tools">
        {modes.length > 1 && <Choice label="Measure" value={mode.id} onChange={setModeId} options={modes.map(m => ({ value: m.id, label: m.label }))} />}
        {data.length > RECENT + 10 && <Choice label="Years" value={range} onChange={setRange} options={[{ value: 'all', label: 'All years' }, { value: 'recent', label: `Last ${RECENT}` }]} />}
        <button type="button" className="plain chart-table-toggle" aria-pressed={table} onClick={() => setTable(!table)}>{table ? 'Show chart' : 'Show table'}</button>
      </div>
      {series.length > 1 && <Legend series={series} />}
      {table ? (
        <DataTable rows={[...inRange].reverse()} rowKey={r => r.year} caption={caption} columns={[
          { key: 'year', label: 'Year', render: r => <>{r.year}{r.year > lastComplete && <span className="note"> not complete</span>}</>, value: r => r.year },
          ...series.map(s => ({ key: s.key, label: s.label, render: (r: Row) => r[s.key] == null ? 'None' : format(r[s.key]!), value: (r: Row) => r[s.key], numeric: true })),
        ]} />
      ) : (
        <div className="chart-area" style={{ height }} role="group" aria-label={`${caption}. Use the arrow keys to read each year, or show the table.`}>
          <ResponsiveContainer width="100%" height="100%">
            {kind === 'bars' ? (
              <BarChart {...common} barCategoryGap="12%">
                {axes}
                {signed && <ReferenceLine y={0} stroke="var(--line-strong)" />}
                {series.map((s, i) => <Bar key={s.key} dataKey={s.key} stackId="year" fill={color(s, i)} maxBarSize={24} shape={<Block />} isAnimationActive={false} />)}
                {showPartial && <Bar dataKey="partial" stackId="year" maxBarSize={24} shape={<Block partial />} isAnimationActive={false} />}
              </BarChart>
            ) : (
              <LineChart {...common}>
                {axes}
                {series.map((s, i) => <Line key={s.key} dataKey={s.key} stroke={color(s, i)} strokeWidth={2} dot={rows.length < 12 ? { r: 3, fill: color(s, i), strokeWidth: 0 } : false} activeDot={{ r: 4, strokeWidth: 0, fill: color(s, i) }} isAnimationActive={false} connectNulls />)}
              </LineChart>
            )}
          </ResponsiveContainer>
        </div>
      )}
    </div>
  )
}

/** "2026 is not complete", for charts whose data goes past the last complete year. */
export function usePartialNote(data: { year: number }[]) {
  const last = useLastCompleteYear()
  const partial = data.map(d => d.year).filter(y => y > last)
  if (!partial.length) return undefined
  return `${partial.join(' and ')} ${partial.length > 1 ? 'are' : 'is'} not complete`
}
