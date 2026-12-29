import { lazy, Suspense, useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { Link, Navigate, useNavigate } from 'react-router-dom'
import { AlertTriangle, ExternalLink, GitBranch, GitCommitHorizontal, LoaderCircle, PanelLeftClose, PanelLeftOpen, PanelRightClose, PanelRightOpen, X } from 'lucide-react'
import { Brand } from '@/components/Brand'
import { FileExplorer } from '@/components/explorer/FileExplorer'
import { ChangeImpactPanel } from '@/components/impact/ChangeImpactPanel'
import { DetailsPanel, MISSING_ID } from '@/components/insights/DetailsPanel'
import { ThemeToggle } from '@/components/ThemeToggle'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { repositoryName, useAnalysis } from '@/features/analysis/AnalysisContext'
import { useWorkspaceUrl } from '@/features/analysis/workspaceUrl'
import { analyzeRepository, ApiError } from '@/lib/api/client'
import type { GraphFilter, GraphView } from '@/lib/graph/transform'
import type { AnalysisResultData } from '@/lib/validation/schemas'

const loadGraph = () => import('@/components/architecture/ArchitectureGraph')
const ArchitectureGraph = lazy(() => loadGraph().then((module) => ({ default: module.ArchitectureGraph })))

/** Maps this small stay readable with packages and unresolved imports shown. */
const SMALL_MAP = 40
const isStacked = () => window.matchMedia('(max-width: 900px)').matches

export function WorkspacePage() {
  const { findAnalysis } = useAnalysis()
  const { state } = useWorkspaceUrl()
  const repository = state.repo ?? ''
  const branch = state.branch ?? 'main'
  const title = repository ? `${repository} · Archeo` : null
  useEffect(() => {
    if (!title) return
    const previous = document.title
    document.title = title
    return () => { document.title = previous }
  }, [title])

  if (!repository) return <Navigate to="/" replace />
  const analysis = findAnalysis(repository, branch)
  return analysis ? <Workspace key={repositoryName(analysis)} analysis={analysis} /> : <WorkspaceLoader key={`${repository}@${branch}`} repository={repository} branch={branch} />
}

/** Runs the analysis for a refreshed or shared link, holding the workspace layout while it does. */
function WorkspaceLoader({ repository, branch }: { repository: string; branch: string }) {
  const { saveAnalysis } = useAnalysis()
  const { update } = useWorkspaceUrl()
  const [error, setError] = useState('')
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    let current = true
    void loadGraph()
    analyzeRepository(repository, branch).then((result) => {
      if (!current) return
      saveAnalysis(result)
      update({ repo: repositoryName(result), branch: result.requestedBranch }, { replace: true })
    }).catch((cause: unknown) => {
      if (current) setError(cause instanceof ApiError ? cause.message : 'The analysis could not be completed. Try again.')
    })
    return () => { current = false }
  }, [attempt, branch, repository, saveAnalysis, update])

  return <main className="workspace-page">
    <header className="workspace-topbar"><Brand /><h1 className="repo-identity">{repository}</h1><div className="workspace-actions"><ThemeToggle /></div></header>
    {error ? <div className="workspace-failure" role="alert">
      <h2>{repository} could not be analyzed</h2><p>{error}</p>
      <div><Button onClick={() => { setError(''); setAttempt(attempt + 1) }}>Try again</Button><Link className="ui-button button-secondary button-default" to="/">Choose another repository</Link></div>
    </div> : <div className="workspace-grid" aria-busy="true">
      <div className="panel panel-left"><SkeletonRows count={12} /></div>
      <div className="workspace-center"><div className="map-toolbar" /><p className="map-empty" role="status"><LoaderCircle className="spin" size={16} />Analyzing {repository}…</p></div>
      <div className="panel panel-right"><SkeletonRows count={7} /></div>
    </div>}
  </main>
}

function SkeletonRows({ count }: { count: number }) {
  return <div className="skeleton" aria-hidden="true">{Array.from({ length: count }, (_, index) => <span key={index} style={{ width: `${85 - (index * 17) % 45}%` }} />)}</div>
}

function Workspace({ analysis }: { analysis: AnalysisResultData }) {
  const navigate = useNavigate()
  const { saveAnalysis, clearAnalyses } = useAnalysis()
  const { state, update, linkTo } = useWorkspaceUrl()
  const [branch, setBranch] = useState(analysis.requestedBranch)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [filesOpen, setFilesOpen] = useState(() => !isStacked())
  const [detailsOpen, setDetailsOpen] = useState(true)
  const detailsRef = useRef<HTMLElement>(null)
  const tab = state.tab === 'impact' ? 'impact' : 'map'
  const [mapOpened, setMapOpened] = useState(tab === 'map')
  if (tab === 'map' && !mapOpened) setMapOpened(true)

  const hasFolders = analysis.nodes.some((node) => node.type === 'module')
  const view: GraphView = state.view === 'files' || state.view === 'folders' ? state.view : hasFolders ? 'folders' : 'files'
  const small = analysis.nodes.length <= SMALL_MAP
  const filter: GraphFilter = { packages: state.packages ? state.packages === '1' : small, unresolved: state.unresolved ? state.unresolved === '1' : small }
  const filePath = state.node?.startsWith('file:') ? state.node.slice(5) : null
  const known = state.node && (analysis.nodes.some((node) => node.id === state.node) || analysis.files.some((file) => file.path === filePath))
  const selectedId = known ? state.node : null
  const line = Number(state.line) > 0 ? Math.floor(Number(state.line)) : null

  function select(id: string | null, atLine?: number) {
    const node = analysis.nodes.find((entry) => entry.id === id)
    update({
      node: id,
      line: atLine ? String(atLine) : null,
      // Selecting something the map is not showing turns on the view that shows it.
      ...(node?.type === 'file' ? { view: 'files' } : node?.type === 'module' || node?.type === 'project' ? { view: 'folders' } : {}),
      ...(node?.type === 'package' && !filter.packages ? { packages: '1' } : {}),
      ...(node?.type === 'unresolved' && !filter.unresolved ? { unresolved: '1' } : {}),
    })
    if (isStacked() && id) requestAnimationFrame(() => detailsRef.current?.scrollIntoView({ block: 'start' }))
  }

  async function reanalyze(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (loading) return
    setLoading(true)
    setError('')
    try {
      const result = await analyzeRepository(repositoryName(analysis), branch.trim())
      saveAnalysis(result)
      update({ branch: result.requestedBranch }, { replace: result.requestedBranch === analysis.requestedBranch })
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : 'The analysis could not be completed. Try again.')
    } finally { setLoading(false) }
  }

  function showMissing() {
    setDetailsOpen(true)
    update({ node: null, line: null })
    requestAnimationFrame(() => document.getElementById(MISSING_ID)?.focus())
  }

  const name = repositoryName(analysis)
  return <main className="workspace-page">
    <header className="workspace-topbar">
      <Brand />
      <h1 className="repo-identity"><a href={analysis.repository.url} target="_blank" rel="noreferrer">{analysis.repository.owner}/<wbr />{analysis.repository.name}<ExternalLink size={12} aria-hidden="true" /></a></h1>
      <form className="branch-form" onSubmit={reanalyze} aria-busy={loading}>
        <Input icon={<GitBranch size={14} />} aria-label="Branch" value={branch} onChange={(event) => setBranch(event.target.value)} disabled={loading} required maxLength={200} />
        <Button type="submit" variant="secondary" size="sm" disabled={loading}>{loading ? <><LoaderCircle className="spin" size={14} />Analyzing…</> : 'Reanalyze'}</Button>
      </form>
      <a className="commit-link" href={analysis.commitUrl} target="_blank" rel="noreferrer" aria-label={`Commit ${analysis.commitSha.slice(0, 7)} on GitHub`}><GitCommitHorizontal size={14} aria-hidden="true" /><code>{analysis.commitSha.slice(0, 7)}</code></a>
      <nav className="workspace-tabs" aria-label="Workspace">
        <Link to={linkTo({ tab: null })} aria-current={tab === 'map' ? 'page' : undefined}>Map</Link>
        <Link to={linkTo({ tab: 'impact' })} aria-current={tab === 'impact' ? 'page' : undefined}>Change impact</Link>
      </nav>
      <div className="workspace-actions"><ThemeToggle /><Button variant="ghost" size="sm" onClick={() => { clearAnalyses(); navigate('/') }}>New analysis</Button></div>
    </header>
    {error && <div className="banner banner-error" role="alert"><AlertTriangle size={14} />{error}<Button variant="ghost" size="icon" onClick={() => setError('')} aria-label="Dismiss error"><X size={14} /></Button></div>}
    {mapOpened && <div className={`workspace-grid ${filesOpen ? '' : 'files-closed'} ${detailsOpen ? '' : 'details-closed'}`} hidden={tab !== 'map'}>
      <aside className="panel panel-left" aria-label="Files">
        <PanelHeader title="Files" open={filesOpen} onToggle={() => setFilesOpen(!filesOpen)} openIcon={<PanelLeftOpen size={16} />} closeIcon={<PanelLeftClose size={16} />} />
        {filesOpen && <FileExplorer files={analysis.files} selectedPath={known ? filePath : null} onSelect={(path) => select(`file:${path}`)} />}
      </aside>
      <div className="workspace-center">
        {analysis.partial && <div className="banner banner-warning"><AlertTriangle size={14} /><span>This map covers {analysis.counts.analyzedFiles} of {analysis.counts.discoveredFiles} source files.</span><Button variant="link" size="sm" onClick={showMissing}>See what is missing</Button></div>}
        <Suspense fallback={<div className="map-empty" />}><ArchitectureGraph result={analysis} selectedId={selectedId} view={view} filter={filter} onSelect={select} onViewChange={(next) => update({ view: next }, { replace: true })} onFilterChange={(next) => update(Object.fromEntries(Object.entries(next).map(([key, on]) => [key, on ? '1' : '0'])), { replace: true })} /></Suspense>
      </div>
      <aside className="panel panel-right" aria-label="Details" ref={detailsRef}>
        <PanelHeader title="Details" open={detailsOpen} onToggle={() => setDetailsOpen(!detailsOpen)} openIcon={<PanelRightOpen size={16} />} closeIcon={<PanelRightClose size={16} />} />
        {detailsOpen && <div className="panel-body"><DetailsPanel result={analysis} selectedId={selectedId} line={line} onSelect={select} /></div>}
      </aside>
    </div>}
    <div className="impact-view" hidden={tab !== 'impact'}>
      <ChangeImpactPanel key={`${name}@${analysis.commitSha}`} analysis={analysis} baseRef={state.base} headRef={state.head} onCompare={(base, head) => update({ base, head }, { replace: true })} />
    </div>
  </main>
}

function PanelHeader({ title, open, onToggle, openIcon, closeIcon }: { title: string; open: boolean; onToggle: () => void; openIcon: ReactNode; closeIcon: ReactNode }) {
  const label = `${open ? 'Hide' : 'Show'} ${title.toLowerCase()}`
  return <div className="panel-header"><h2>{title}</h2><Button variant="ghost" size="icon" aria-expanded={open} aria-label={label} title={label} onClick={onToggle}>{open ? closeIcon : openIcon}</Button></div>
}
