import { useMemo, useState, type ReactNode } from 'react'

export type Column<T> = {
  key: string
  label: string
  render: (row: T, index: number) => ReactNode
  /** Makes the column sortable. */
  value?: (row: T) => string | number | null
  numeric?: boolean
  /** Hidden on phones, where the table would otherwise scroll sideways. */
  wide?: boolean
}
type Sort = { key: string; order: 'asc' | 'desc' }

export function Pagination({ label, total, offset, limit, onChange }: { label: string; total: number; offset: number; limit: number; onChange: (offset: number, limit: number) => void }) {
  const pages = Math.max(1, Math.ceil(total / limit))
  const page = Math.floor(offset / limit) + 1
  const jump = (input: HTMLInputElement) => {
    const n = Number(input.value)
    if (Number.isInteger(n) && n >= 1 && n <= pages) { if (n !== page) onChange((n - 1) * limit, limit) }
    else input.value = String(page)
  }
  return (
    <nav className="pagination" aria-label={`Pages of ${label}`}>
      <span aria-live="polite">{total ? offset + 1 : 0} to {Math.min(offset + limit, total)} of {total.toLocaleString('en-US')}</span>
      <label>Per page
        <select value={limit} onChange={e => onChange(0, Number(e.target.value))}>{[10, 20, 50, 100].map(n => <option key={n}>{n}</option>)}</select>
      </label>
      <button type="button" disabled={offset === 0} onClick={() => onChange(Math.max(0, offset - limit), limit)}>Previous</button>
      <label>Page
        <input key={`${offset}-${limit}`} type="number" min={1} max={pages} defaultValue={page} onBlur={e => jump(e.target)} onKeyDown={e => { if (e.key === 'Enter') jump(e.currentTarget) }} />
      </label>
      <span>of {pages.toLocaleString('en-US')}</span>
      <button type="button" disabled={offset + limit >= total} onClick={() => onChange(offset + limit, limit)}>Next</button>
    </nav>
  )
}

export function DataTable<T>({ rows, columns, rowKey, caption, sort, onSort }: {
  rows: T[]
  columns: Column<T>[]
  rowKey: (row: T) => string | number
  caption: string
  /** Give both when the server sorts. */
  sort?: Sort
  onSort?: (key: string) => void
}) {
  const [local, setLocal] = useState<Sort>()
  const [page, setPage] = useState(0)
  const [size, setSize] = useState(20)
  const current = sort ?? local

  const ordered = useMemo(() => {
    const value = columns.find(c => c.key === local?.key)?.value
    if (onSort || !local || !value) return rows
    const direction = local.order === 'asc' ? 1 : -1
    return [...rows].sort((a, b) => {
      const x = value(a), y = value(b)
      if (x === null || y === null) return x === y ? 0 : x === null ? 1 : -1
      return direction * (typeof x === 'number' && typeof y === 'number' ? x - y : String(x).localeCompare(String(y)))
    })
  }, [rows, columns, local, onSort])

  const change = (key: string) => {
    setPage(0)
    if (onSort) onSort(key)
    else setLocal({ key, order: local?.key === key && local.order === 'desc' ? 'asc' : 'desc' })
  }

  const paged = !onSort && rows.length > 20
  const offset = Math.min(page * size, Math.max(0, Math.ceil(rows.length / size) - 1) * size)
  const visible = paged ? ordered.slice(offset, offset + size) : ordered
  const cell = (c: Column<T>) => [c.numeric && 'numeric', c.wide && 'wide'].filter(Boolean).join(' ') || undefined

  return (
    <>
      <div className="table-scroll" tabIndex={0} role="region" aria-label={caption}>
        <table>
          <caption className="sr-only">{caption}</caption>
          <thead>
            <tr>
              {columns.map(c => (
                <th key={c.key} scope="col" className={cell(c)} aria-sort={current?.key === c.key ? (current.order === 'asc' ? 'ascending' : 'descending') : undefined}>
                  {c.value ? (
                    <button type="button" className="sort" onClick={() => change(c.key)}>
                      {c.label}<svg aria-hidden="true" viewBox="0 0 8 12" width="8" height="12"><path d="M4 1 7 5H1z" /><path d="M4 11 1 7h6z" /></svg>
                    </button>
                  ) : c.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {visible.map((r, i) => (
              <tr key={rowKey(r)}>{columns.map(c => <td key={c.key} className={cell(c)}>{c.render(r, i + (paged ? offset : 0))}</td>)}</tr>
            ))}
          </tbody>
        </table>
        {!rows.length && <p className="note table-empty">Nothing matches.</p>}
      </div>
      {paged && <Pagination label={caption} total={rows.length} offset={offset} limit={size} onChange={(next, newSize) => { setSize(newSize); setPage(Math.floor(next / newSize)) }} />}
    </>
  )
}
