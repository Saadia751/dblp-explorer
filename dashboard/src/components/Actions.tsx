import { useEffect, useState } from 'react'
import { BOARD_EVENT, isBoardItem, toggleBoardItem, type BoardItem } from '../lib/researchBoard'

export function BoardButton({ item }: { item: Omit<BoardItem, 'addedAt'> }) {
  const [saved, setSaved] = useState(() => isBoardItem(item.key))

  useEffect(() => {
    const refresh = () => setSaved(isBoardItem(item.key))
    window.addEventListener(BOARD_EVENT, refresh)
    return () => window.removeEventListener(BOARD_EVENT, refresh)
  }, [item.key])

  return <button className={saved ? '' : 'primary'} type="button" onClick={() => toggleBoardItem(item)}>{saved ? 'Remove from board' : 'Save to board'}</button>
}

export function CopyLinkButton() {
  const [status, setStatus] = useState('')
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(location.href)
      setStatus('Link copied')
    } catch {
      setStatus('Copy the address bar instead')
    }
    window.setTimeout(() => setStatus(''), 2000)
  }
  return <button type="button" onClick={copy}><span aria-live="polite">{status || 'Copy link'}</span></button>
}

export const PrintButton = () => <button type="button" onClick={() => window.print()}>Print</button>

type CsvColumn<T> = { label: string; value: (row: T) => unknown }

export function CsvButton<T>({ name, rows, columns }: { name: string; rows: T[]; columns: CsvColumn<T>[] }) {
  const download = () => {
    const cell = (value: unknown) => `"${String(value ?? '').replace(/"/g, '""')}"`
    const csv = [columns.map(c => cell(c.label)), ...rows.map(r => columns.map(c => cell(c.value(r))))].map(r => r.join(',')).join('\n')
    const url = URL.createObjectURL(new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8' }))
    const link = document.createElement('a')
    link.href = url
    link.download = `${name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')}.csv`
    link.click()
    URL.revokeObjectURL(url)
  }
  return <button type="button" onClick={download} disabled={!rows.length}>Export CSV</button>
}
