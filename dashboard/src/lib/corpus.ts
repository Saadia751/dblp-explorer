import { createContext, useContext } from 'react'
import type { Overview } from '../api'

/** Totals for the whole dataset, loaded once by the app. */
export const CorpusContext = createContext<Overview | undefined>(undefined)
export const useCorpus = () => useContext(CorpusContext)

/** Years after this one are only partly recorded in DBLP. */
export const useLastCompleteYear = () => useCorpus()?.last_complete_year ?? new Date().getFullYear() - 1
