import { useEffect, type ReactNode } from 'react'

export function PageHeader({ title, note, children }: { title: string; note?: ReactNode; children?: ReactNode }) {
  useEffect(() => { document.title = `${title} · DBLP Research Intelligence` }, [title])
  return (
    <header className="page-header">
      <h1><Name>{title}</Name></h1>
      {note && <p className="page-note">{note}</p>}
      {children && <div className="actions">{children}</div>}
    </header>
  )
}

export function Section({ title, note, action, id, children }: { title: string; note?: ReactNode; action?: ReactNode; id?: string; children: ReactNode }) {
  return (
    <section className="section" id={id}>
      <header className="section-header">
        <div>
          <h2>{title}</h2>
          {note && <p className="note">{note}</p>}
        </div>
        {action && <div className="section-action">{action}</div>}
      </header>
      {children}
    </section>
  )
}

/** Main column with a narrow list beside it. The list moves below on small screens. */
export const Columns = ({ children }: { children: ReactNode }) => <div className="columns">{children}</div>

export function Loading({ error, retry, lines = 5 }: { error?: string; retry?: () => void; lines?: number }) {
  if (error) {
    return (
      <div className="message" role="alert">
        <p><strong>This could not be loaded.</strong> {error === 'Failed to fetch' ? 'The API is not reachable. Check that the backend is running.' : error}</p>
        {retry && <button type="button" onClick={retry}>Try again</button>}
      </div>
    )
  }
  return (
    <div className="loading" role="status">
      <span className="sr-only">Loading</span>
      {Array.from({ length: lines }, (_, i) => <span key={i} aria-hidden="true" />)}
    </div>
  )
}

export const Empty = ({ children }: { children: ReactNode }) => <div className="message">{children}</div>

/** DBLP tells people with the same name apart by a number, as in "Wei Wang 0001". */
export function Name({ children }: { children: string }) {
  const match = children.match(/^(.*\S)\s+(\d{4})$/)
  return match ? <>{match[1]} <span className="name-number">{match[2]}</span></> : <>{children}</>
}

export function Choice<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: { value: T; label: string }[]; onChange: (value: T) => void }) {
  return (
    <div className="choice" role="group" aria-label={label}>
      {options.map(o => <button key={o.value} type="button" aria-pressed={o.value === value} onClick={() => onChange(o.value)}>{o.label}</button>)}
    </div>
  )
}
