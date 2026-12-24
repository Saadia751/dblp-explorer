const whole = new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 })
const short = new Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: 1 })

export const full = (n: number | null | undefined) => whole.format(Math.floor(Number(n) || 0))
export const compact = (n: number | null | undefined) => short.format(Number(n) || 0)
export const percent = (n: number | null | undefined) =>
  n === null || n === undefined ? 'No earlier papers' : `${n > 0 ? '+' : n < 0 ? '−' : ''}${whole.format(Math.abs(n))}%`
export const count = (n: number | null | undefined, one: string, many = `${one}s`) => `${full(n)} ${n === 1 ? one : many}`
/** DBLP ends every title with a full stop. Reference lists need it, single titles do not. */
export const paperTitle = (title: string) => title.replace(/(?<!\.)\.$/, '')
export const years = (first: number | null | undefined, last: number | null | undefined) =>
  !first ? 'no dated papers' : first === last || !last ? String(first) : `${first} to ${last}`
