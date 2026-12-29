import { useEffect, useRef, useState } from 'react'
import hljs from 'highlight.js/lib/core'
import javascript from 'highlight.js/lib/languages/javascript'
import typescript from 'highlight.js/lib/languages/typescript'
import json from 'highlight.js/lib/languages/json'
import { ApiError, fetchSource } from '@/lib/api/client'
import type { AnalysisResultData } from '@/lib/validation/schemas'

hljs.registerLanguage('javascript', javascript)
hljs.registerLanguage('typescript', typescript)
hljs.registerLanguage('json', json)

const LINE_HEIGHT = 20
const LINES_ABOVE = 3

/** Give this a `key` per file so a new file never shows the previous one's source. */
export function SourcePreview({ result, file, line }: { result: AnalysisResultData; file: AnalysisResultData['files'][number]; line: number | null }) {
  const [code, setCode] = useState<string | null>(null)
  const [error, setError] = useState('')
  const [attempt, setAttempt] = useState(0)
  const scrollRef = useRef<HTMLDivElement>(null)
  const { owner, name } = result.repository

  useEffect(() => {
    let current = true
    fetchSource({ owner, repository: name, commitSha: result.commitSha, path: file.path, blobSha: file.blobSha })
      .then((preview) => { if (current) setCode(preview.code) })
      .catch((cause: unknown) => { if (current) setError(cause instanceof ApiError ? cause.message : 'This file could not be loaded.') })
    return () => { current = false }
  }, [attempt, file.blobSha, file.path, name, owner, result.commitSha])

  useEffect(() => {
    if (code === null || line === null || !scrollRef.current) return
    scrollRef.current.scrollTop = (line - 1 - LINES_ABOVE) * LINE_HEIGHT
    scrollRef.current.scrollIntoView({ block: 'nearest' })
  }, [code, line])

  if (error) return <div className="source-message" role="alert"><p>{error}</p><button type="button" className="ui-button button-secondary button-sm" onClick={() => { setError(''); setAttempt(attempt + 1) }}>Try again</button></div>
  if (code === null) return <p className="source-message" role="status">Loading source…</p>
  const language = file.language === 'TypeScript' ? 'typescript' : file.language === 'JSON' ? 'json' : 'javascript'
  return <div className="source" ref={scrollRef} tabIndex={0} role="region" aria-label={`Source of ${file.path}`}>
    <div className="source-lines" aria-hidden="true">{code.split('\n').map((_, index) => <span key={index}>{index + 1}</span>)}</div>
    <pre className="source-code">
      {line !== null && <mark aria-hidden="true" style={{ top: (line - 1) * LINE_HEIGHT }} />}
      <code dangerouslySetInnerHTML={{ __html: hljs.highlight(code, { language }).value }} />
    </pre>
  </div>
}
