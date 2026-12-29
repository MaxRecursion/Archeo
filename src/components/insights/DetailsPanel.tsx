import { useMemo } from 'react'
import { X } from 'lucide-react'
import { KindIcon } from '@/components/architecture/KindIcon'
import { GitHubMark } from '@/components/GitHubMark'
import { Button } from '@/components/ui/button'
import { useShowAll } from '@/components/ui/show-all'
import { folderIdOf, nodeDetail } from '@/lib/graph/transform'
import type { AnalysisResultData } from '@/lib/validation/schemas'
import { SourcePreview } from './SourcePreview'

type GraphNode = AnalysisResultData['nodes'][number]
type Evidence = AnalysisResultData['edges'][number]['evidence'][number]
type Select = (id: string | null, line?: number) => void

/** Lets the partial-map banner move focus to the list of what was left out. */
export const MISSING_ID = 'missing-files'

interface Relation { peer: GraphNode; evidence: Evidence[] }

export function DetailsPanel({ result, selectedId, line, onSelect }: { result: AnalysisResultData; selectedId: string | null; line: number | null; onSelect: Select }) {
  const file = selectedId?.startsWith('file:') ? result.files.find((entry) => entry.path === selectedId.slice(5)) : undefined
  const graphNode = result.nodes.find((entry) => entry.id === selectedId)
  // Manifests such as package.json can be read but are not part of the map.
  const node: GraphNode | undefined = graphNode ?? (file && { id: `file:${file.path}`, type: 'file', label: file.path.split('/').at(-1)!, path: file.path })
  if (!node) return <RepositorySummary result={result} />

  const skipped = Boolean(file && !file.analyzed && file.language !== 'JSON')
  return <>
    <div className="details-title">
      <KindIcon kind={node.type} />
      <div>
        <h2>{node.type === 'module' ? node.path ?? node.label : node.label}</h2>
        <p>{nodeDetail(node)}</p>
      </div>
      <Button variant="ghost" size="icon" onClick={() => onSelect(null)} aria-label="Clear selection" title="Clear selection"><X size={16} /></Button>
    </div>
    {file && <a className="details-link" href={`${result.repository.url}/blob/${result.commitSha}/${file.path.split('/').map(encodeURIComponent).join('/')}`} target="_blank" rel="noreferrer"><GitHubMark size={14} />View on GitHub</a>}
    {skipped && <p className="panel-note">This file was skipped, so its imports are not on the map.</p>}
    {graphNode && <NodeRelations key={graphNode.id} result={result} node={graphNode} onSelect={onSelect} />}
    {file && <section className="details-section details-source"><h3>Source</h3><SourcePreview key={file.path} result={result} file={file} line={line} /></section>}
  </>
}

function RepositorySummary({ result }: { result: AnalysisResultData }) {
  const { counts, warnings } = result
  const facts: [string, string][] = [
    ['Files analyzed', counts.analyzedFiles < counts.discoveredFiles ? `${counts.analyzedFiles} of ${counts.discoveredFiles}` : String(counts.analyzedFiles)],
    ['Folders', String(counts.modules)],
    ['Imports between files', String(counts.internalDependencies)],
    ['npm packages', String(counts.externalDependencies)],
    ['Unresolved imports', String(counts.unresolvedDependencies)],
    ['Languages', result.languages.map((language) => language.name).join(', ')],
    ['Frameworks', result.frameworks.join(', ')],
    ['Package manager', result.packageManagers.join(', ')],
  ]
  return <>
    <p className="panel-note">Select a folder or file to see its imports.</p>
    <dl className="details-facts">{facts.filter(([, value]) => value).map(([name, value]) => <div key={name}><dt>{name}</dt><dd>{value}</dd></div>)}</dl>
    {warnings.length > 0 && <section className="details-section" id={MISSING_ID} tabIndex={-1}><h3>What is missing</h3><Warnings warnings={warnings} /></section>}
  </>
}

function Warnings({ warnings }: { warnings: string[] }) {
  const { visible, toggle } = useShowAll(warnings, 6, 'notes')
  return <><ul className="details-warnings">{visible.map((warning) => <li key={warning}>{warning}</li>)}</ul>{toggle}</>
}

function NodeRelations({ result, node, onSelect }: { result: AnalysisResultData; node: GraphNode; onSelect: Select }) {
  const { importers, imports, notes } = useMemo(() => relationsOf(result, node), [result, node])
  const exported = useShowAll(node.exports ?? [], 20, 'exports')
  return <>
    {notes.length > 0 && <ul className="details-warnings">{notes.map((note) => <li key={note}>{note}</li>)}</ul>}
    {exported.visible.length > 0 && <section className="details-section"><h3>Exports <span>{node.exports?.length}</span></h3><ul className="details-exports">{exported.visible.map((name) => <li key={name}><code>{name}</code></li>)}</ul>{exported.toggle}</section>}
    <RelationList title="Imported by" empty="No analyzed file imports this." relations={importers} node={node} onSelect={onSelect} />
    {node.type !== 'package' && node.type !== 'unresolved' && <RelationList title="Imports" empty="Imports no code or packages." relations={imports} node={node} onSelect={onSelect} />}
  </>
}

function RelationList({ title, empty, relations, node, onSelect }: { title: string; empty: string; relations: Relation[]; node: GraphNode; onSelect: Select }) {
  const { visible, toggle } = useShowAll(relations, 12, 'entries')
  return <section className="details-section">
    <h3>{title} <span>{relations.length}</span></h3>
    {relations.length === 0 ? <p className="panel-note">{empty}</p> : <ul className="relations">{visible.map(({ peer, evidence }) => <li key={peer.id}>
      <button type="button" className="relation-peer" onClick={() => onSelect(peer.id)} title={peer.path ?? peer.label}><KindIcon kind={peer.type} /><span>{peer.label}</span>{peer.type === 'file' && <small>{nodeDetail(peer)}</small>}</button>
      <span className="relation-lines">{evidence.map((item) => <button type="button" key={`${item.path}:${item.line}`} onClick={() => onSelect(`file:${item.path}`, item.line)} title={`Open ${item.path} at line ${item.line}`}>{item.path === peer.path || item.path === node.path ? 'line ' : `${item.path.split('/').at(-1)}:`}{item.line}</button>)}</span>
    </li>)}</ul>}
    {toggle}
  </section>
}

/** Groups import evidence by the node on the other end. A folder's own internal imports are left out, as on the map. */
function relationsOf(result: AnalysisResultData, node: GraphNode) {
  const byId = new Map(result.nodes.map((entry) => [entry.id, entry]))
  const own = new Set([node.id])
  if (node.type === 'module' || node.type === 'project') for (const file of result.files) if (folderIdOf(file.path) === node.id) own.add(`file:${file.path}`)
  const importers = new Map<string, Relation>()
  const imports = new Map<string, Relation>()
  const notes = new Set<string>()
  for (const edge of result.edges) {
    if (edge.type === 'contains' || own.has(edge.source) === own.has(edge.target)) continue
    const outgoing = own.has(edge.source)
    const peer = byId.get(outgoing ? edge.target : edge.source)
    if (!peer) continue
    if (node.type === 'unresolved' && edge.resolutionNote) notes.add(edge.resolutionNote)
    const group = outgoing ? imports : importers
    const relation = group.get(peer.id) ?? { peer, evidence: [] }
    relation.evidence.push(...edge.evidence)
    group.set(peer.id, relation)
  }
  const sorted = (group: Map<string, Relation>) => [...group.values()].sort((a, b) => rank(a.peer) - rank(b.peer) || a.peer.label.localeCompare(b.peer.label))
  return { importers: sorted(importers), imports: sorted(imports), notes: [...notes] }
}

const rank = (node: GraphNode) => ['file', 'package', 'unresolved'].indexOf(node.type)
