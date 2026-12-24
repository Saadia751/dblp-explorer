// DBLP has seven record types. The dashboard groups them into four, each with one color.
export type RecordGroup = 'journal' | 'conference' | 'thesis' | 'book'

export const RECORD_GROUPS: { key: RecordGroup; label: string; one: string; color: string }[] = [
  { key: 'journal', label: 'Journal articles and preprints', one: 'Journal', color: 'var(--journal)' },
  { key: 'conference', label: 'Conference papers', one: 'Conference', color: 'var(--conference)' },
  { key: 'thesis', label: 'Theses', one: 'Thesis', color: 'var(--thesis)' },
  { key: 'book', label: 'Books, chapters and proceedings', one: 'Book', color: 'var(--book)' },
]

const RAW: Record<string, { group: RecordGroup; label: string }> = {
  article: { group: 'journal', label: 'Journal' },
  inproceedings: { group: 'conference', label: 'Conference' },
  phdthesis: { group: 'thesis', label: 'PhD thesis' },
  mastersthesis: { group: 'thesis', label: "Master's thesis" },
  incollection: { group: 'book', label: 'Book chapter' },
  book: { group: 'book', label: 'Book' },
  proceedings: { group: 'book', label: 'Proceedings' },
}

export const recordGroup = (type: string | null | undefined): RecordGroup => RAW[type ?? '']?.group ?? 'book'

/** "Conference", or "Preprint" for CoRR, which DBLP files under articles. */
export function recordLabel(type: string | null | undefined, venue?: string | null) {
  if (type === 'article' && venue === 'CoRR') return 'Preprint'
  return RAW[type ?? '']?.label ?? 'Record'
}
