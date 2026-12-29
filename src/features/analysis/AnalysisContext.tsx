import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react'
import type { AnalysisResultData } from '@/lib/validation/schemas'

interface AnalysisContextValue {
  findAnalysis: (repository: string, branch: string) => AnalysisResultData | undefined
  saveAnalysis: (result: AnalysisResultData) => void
  clearAnalyses: () => void
}
const Context = createContext<AnalysisContextValue | null>(null)

const keyOf = (repository: string, branch: string) => `${repository.toLowerCase()}@${branch}`

export function repositoryName({ repository }: AnalysisResultData): string {
  return `${repository.owner}/${repository.name}`
}

/** Holds finished analyses in page memory. The URL decides which one is shown. */
export function AnalysisProvider({ children }: { children: ReactNode }) {
  const [analyses, setAnalyses] = useState<Record<string, AnalysisResultData>>({})
  const findAnalysis = useCallback((repository: string, branch: string) => analyses[keyOf(repository, branch)], [analyses])
  const saveAnalysis = useCallback((result: AnalysisResultData) => {
    setAnalyses((current) => ({ ...current, [keyOf(repositoryName(result), result.requestedBranch)]: result }))
  }, [])
  const clearAnalyses = useCallback(() => setAnalyses({}), [])
  const value = useMemo(() => ({ findAnalysis, saveAnalysis, clearAnalyses }), [findAnalysis, saveAnalysis, clearAnalyses])
  return <Context.Provider value={value}>{children}</Context.Provider>
}

export function useAnalysis(): AnalysisContextValue {
  const context = useContext(Context)
  if (!context) throw new Error('useAnalysis must be used within AnalysisProvider')
  return context
}
