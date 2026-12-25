import { expect, test } from 'vitest'
import { compact, count, full, paperTitle, percent, years } from './format'

test('full rounds down before grouping digits', () => {
  expect(full(12345.9)).toBe('12,345')
  expect(full(null)).toBe('0')
})

test('compact uses at most one fractional digit', () => {
  expect(compact(12345)).toBe('12.3K')
  expect(compact(2000000)).toBe('2M')
  expect(compact(undefined)).toBe('0')
})

test('percent distinguishes no baseline from zero change', () => {
  expect(percent(null)).toBe('No earlier papers')
  expect(percent(undefined)).toBe('No earlier papers')
  expect(percent(0)).toBe('0%')
  expect(percent(8.7)).toBe('+9%')
  expect(percent(-8.7)).toBe('−9%')
})

test('count selects singular, regular and irregular plurals', () => {
  expect(count(1, 'paper')).toBe('1 paper')
  expect(count(null, 'paper')).toBe('0 papers')
  expect(count(1200, 'entry', 'entries')).toBe('1,200 entries')
})

test('paperTitle strips a single final stop and preserves ellipses', () => {
  expect(paperTitle('A. B.')).toBe('A. B')
  expect(paperTitle('Next...')).toBe('Next...')
  expect(paperTitle('Why?')).toBe('Why?')
  expect(paperTitle('')).toBe('')
})

test('years handles missing dates, a single year and a range', () => {
  expect(years(null, undefined)).toBe('no dated papers')
  expect(years(2019, null)).toBe('2019')
  expect(years(2019, 2019)).toBe('2019')
  expect(years(2019, 2022)).toBe('2019 to 2022')
})
