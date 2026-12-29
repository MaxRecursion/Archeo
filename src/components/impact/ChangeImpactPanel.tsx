import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react'
import { AlertTriangle, ExternalLink, LoaderCircle } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { repositoryName } from '@/features/analysis/AnalysisContext'
import { ApiErrorSchema, type AnalysisResultData } from '@/lib/validation/schemas'
import { ImpactResponseSchema, type ImpactResponse } from '@/lib/validation/changeImpact'
import { ImpactResult } from './ImpactResult'

interface ChangeImpactPanelProps {
  analysis: AnalysisResultData
  baseRef: string | null
  headRef: string | null
  onCompare: (base: string, head: string) => void
}

export function ChangeImpactPanel({ analysis, baseRef, headRef, onCompare }: ChangeImpactPanelProps) {
  const [base, setBase] = useState(baseRef ?? analysis.requestedBranch)
  const [head, setHead] = useState(headRef ?? '')
  const [live, setLive] = useState(false)
  const [consent, setConsent] = useState(false)
  const [accessToken, setAccessToken] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [result, setResult] = useState<ImpactResponse | null>(null)
  const repository = repositoryName(analysis)

  function clearResult() { setResult(null); setError('') }

  const compare = useCallback(async (request: { base: string; head: string; token: string | null }) => {
    setLoading(true)
    setResult(null)
    setError('')
    const controller = new AbortController()
    const timer = window.setTimeout(() => controller.abort(), 150_000)
    try {
      const response = await fetch('/api/change-impact', {
        method: 'POST',
        headers: { 'content-type': 'application/json', ...(request.token ? { authorization: `Bearer ${request.token}` } : {}) },
        body: JSON.stringify({ repository, baseRef: request.base, headRef: request.head, mode: request.token ? 'live' : 'mock', consent: Boolean(request.token) }),
        signal: controller.signal,
      })
      const payload: unknown = await response.json().catch(() => null)
      if (!response.ok) {
        const parsed = ApiErrorSchema.safeParse(payload)
        throw new Error(parsed.success ? parsed.data.error : 'The change could not be assessed. Try again.')
      }
      const parsed = ImpactResponseSchema.safeParse(payload)
      if (!parsed.success) throw new Error('The assessment came back in an unexpected format. Try again shortly.')
      setResult(parsed.data)
    } catch (cause) {
      setError(controller.signal.aborted ? 'The assessment timed out. Try a smaller comparison.' : cause instanceof Error ? cause.message : 'The change could not be assessed. Try again.')
    } finally {
      window.clearTimeout(timer)
      setLoading(false)
    }
  }, [repository])

  // A refreshed or shared link shows its comparison again. Live assessments are never repeated without consent.
  const restored = useRef(false)
  useEffect(() => {
    if (restored.current || !baseRef || !headRef) return
    restored.current = true
    void Promise.resolve().then(() => compare({ base: baseRef, head: headRef, token: null }))
  }, [baseRef, compare, headRef])

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (loading) return
    restored.current = true
    const request = { base: base.trim(), head: head.trim() }
    onCompare(request.base, request.head)
    void compare({ ...request, token: live && consent ? accessToken.trim() : null })
  }

  return <>
    <form className="impact-form" onSubmit={submit} aria-label="Change impact">
      <label className="field">Base branch or commit<Input value={base} onChange={(event) => { setBase(event.target.value); clearResult() }} required maxLength={200} disabled={loading} autoCapitalize="none" spellCheck={false} /></label>
      <label className="field">Head branch or commit<Input value={head} onChange={(event) => { setHead(event.target.value); clearResult() }} required maxLength={200} disabled={loading} autoCapitalize="none" spellCheck={false} /></label>
      <label className="checkbox"><input type="checkbox" checked={live} disabled={loading} onChange={(event) => { setLive(event.target.checked); setConsent(false); clearResult() }} />Use the live Laya model</label>
      {live ? <>
        <label className="field">Access token<Input type="password" autoComplete="off" value={accessToken} onChange={(event) => setAccessToken(event.target.value)} required disabled={loading} /></label>
        <label className="checkbox"><input type="checkbox" checked={consent} disabled={loading} required onChange={(event) => setConsent(event.target.checked)} />I agree to send this comparison’s file names, line counts and path flags to the configured Laya server. Source code is never sent.</label>
        <a className="text-link" href="https://github.com/NandhaKishorM/laya" target="_blank" rel="noreferrer">About Laya<ExternalLink size={12} aria-hidden="true" /></a>
      </> : <p className="impact-note">Without it, the changed files are real and the assessment is simulated from their paths.</p>}
      <Button type="submit" disabled={loading}>{loading ? <><LoaderCircle size={16} className="spin" />Assessing…</> : 'Assess change'}</Button>
      <span className="sr-only" role="status">{loading ? 'Comparing the two versions on GitHub' : result ? 'Assessment ready' : ''}</span>
    </form>
    <div className="impact-output" aria-busy={loading}>
      {error ? <p className="impact-error" role="alert"><AlertTriangle size={14} />{error}</p>
        : result ? <ImpactResult result={result} />
          : !loading && <p className="impact-empty">Choose two versions to see which files changed and whether a person should review them.</p>}
    </div>
  </>
}
