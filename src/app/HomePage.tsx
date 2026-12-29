import { useMemo, useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import { GitBranch, LoaderCircle } from 'lucide-react'
import { Brand } from '@/components/Brand'
import { GitHubMark } from '@/components/GitHubMark'
import { ThemeToggle } from '@/components/ThemeToggle'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { repositoryName, useAnalysis } from '@/features/analysis/AnalysisContext'
import { workspacePath } from '@/features/analysis/workspaceUrl'
import { useTheme } from '@/features/theme/ThemeContext'
import { analyzeRepository, ApiError } from '@/lib/api/client'
import { exampleEdges, exampleNodes } from '@/lib/graph/example'
import { renderGraphSvg } from '@/lib/graph/exportSvg'

const SAMPLE = 'sindresorhus/is'

export function HomePage() {
  const navigate = useNavigate()
  const { theme } = useTheme()
  const { saveAnalysis } = useAnalysis()
  const [repository, setRepository] = useState('')
  const [branch, setBranch] = useState('main')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const example = useMemo(() => renderGraphSvg(exampleNodes, exampleEdges, theme), [theme])

  async function runAnalysis(value: string, selectedBranch: string) {
    if (loading) return
    setError('')
    setLoading(true)
    void import('@/components/architecture/ArchitectureGraph')
    try {
      const result = await analyzeRepository(value, selectedBranch)
      saveAnalysis(result)
      navigate(workspacePath(repositoryName(result), result.requestedBranch))
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : 'The analysis could not be completed. Try again.')
      setLoading(false)
    }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    void runAnalysis(repository.trim(), branch.trim())
  }

  function runSample() {
    setRepository(SAMPLE)
    setBranch('main')
    void runAnalysis(SAMPLE, 'main')
  }

  return <div className="home">
    <header className="home-header"><Brand /><div><ThemeToggle /><a className="ui-button button-ghost button-sm" href="https://github.com/MaxRecursion/Archeo" target="_blank" rel="noreferrer"><GitHubMark />GitHub</a></div></header>
    <main className="home-main">
      <div className="home-task">
        <h1>Map any JavaScript or TypeScript <em>codebase</em></h1>
        <p className="home-summary">See which folders, files and packages import each other, and open the exact line.</p>
        <form onSubmit={submit} aria-busy={loading}>
          <label className="field home-repository">Public GitHub repository<Input icon={<GitHubMark />} value={repository} onChange={(event) => setRepository(event.target.value)} placeholder="owner/repository or GitHub URL" autoComplete="url" autoCapitalize="none" spellCheck={false} aria-describedby={error ? 'analysis-error' : undefined} aria-invalid={Boolean(error)} disabled={loading} required /></label>
          <label className="field">Branch<Input icon={<GitBranch size={16} />} value={branch} onChange={(event) => setBranch(event.target.value)} autoCapitalize="none" spellCheck={false} disabled={loading} required /></label>
          <Button type="submit" disabled={loading}>{loading ? <><LoaderCircle className="spin" size={16} />Analyzing…</> : 'Analyze repository'}</Button>
        </form>
        {error && <p className="home-error" id="analysis-error" role="alert">{error}</p>}
        {loading ? <p className="home-note" role="status">Reading source files from GitHub. Large repositories take up to 30 seconds.</p>
          : <p className="home-note">No repository in mind? <Button variant="link" onClick={runSample}>Try {SAMPLE}</Button></p>}
      </div>
      <figure className="home-example">
        <div role="img" aria-label="Example map of eight folders and the imports between them" dangerouslySetInnerHTML={{ __html: example }} />
        <figcaption>Example: part of Archeo’s own source</figcaption>
      </figure>
    </main>
  </div>
}
