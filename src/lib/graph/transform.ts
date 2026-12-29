import type { AnalysisResultData } from '@/lib/validation/schemas'

export type GraphView = 'folders' | 'files'
export interface GraphFilter { packages: boolean; unresolved: boolean }
export interface PositionedNode { id: string; label: string; kind: string; detail: string; x: number; y: number }
export interface PositionedEdge { source: string; target: string; count: number; status?: string }

type SourceNode = AnalysisResultData['nodes'][number]
type Link = Pick<PositionedEdge, 'source' | 'target'>

export const PROJECT_ID = 'project:root'
export const NODE_WIDTH = 232
export const NODE_HEIGHT = 56
const COLUMN_STEP = NODE_WIDTH + 64
const ROW_STEP = NODE_HEIGHT + 16

export function countLabel(count: number, noun: string): string {
  return `${count.toLocaleString('en')} ${noun}${count === 1 ? '' : 's'}`
}

/** The map node that holds a file in the folder view. Files outside any folder belong to the repository root. */
export function folderIdOf(filePath: string): string {
  const slash = filePath.lastIndexOf('/')
  return slash < 0 ? PROJECT_ID : `module:${filePath.slice(0, slash)}`
}

export function selectGraph(result: AnalysisResultData, view: GraphView, filter: GraphFilter): { nodes: PositionedNode[]; edges: PositionedEdge[] } {
  const filePaths = new Map(result.nodes.flatMap((node) => node.type === 'file' && node.path ? [[node.id, node.path] as const] : []))
  const visible = new Map(result.nodes.filter((node) => {
    if (node.type === 'package') return filter.packages
    if (node.type === 'unresolved') return filter.unresolved
    return node.type === 'file' ? view === 'files' : view === 'folders'
  }).map((node) => [node.id, node]))
  const place = (id: string) => {
    const path = view === 'folders' ? filePaths.get(id) : undefined
    return path === undefined ? id : folderIdOf(path)
  }

  const merged = new Map<string, PositionedEdge>()
  for (const edge of result.edges) {
    // Each node already names its folder, so containment is not drawn as extra lines.
    if (edge.type === 'contains') continue
    const source = place(edge.source)
    const target = place(edge.target)
    if (source === target || !visible.has(source) || !visible.has(target)) continue
    const key = `${source}\u0000${target}`
    const prior = merged.get(key)
    if (prior) prior.count += edge.evidence.length
    else merged.set(key, { source, target, count: edge.evidence.length, ...(edge.status ? { status: edge.status } : {}) })
  }
  const edges = [...merged.values()]
  const linked = new Set(edges.flatMap((edge) => [edge.source, edge.target]))
  // The root is only informative when files in it import something, or when it is all there is.
  if (visible.size > 1 && !linked.has(PROJECT_ID)) visible.delete(PROJECT_ID)
  return { nodes: layoutGraph([...visible.values()], edges), edges }
}

/** Places importers left of what they import, then packages and unresolved imports. */
export function layoutGraph(nodes: SourceNode[], edges: Link[]): PositionedNode[] {
  const rows = Math.max(8, Math.ceil(Math.sqrt(nodes.length * .8)))
  const height = (rows - 1) * ROW_STEP
  const linked = new Set(edges.flatMap((edge) => [edge.source, edge.target]))
  const source = nodes.filter((node) => node.type !== 'package' && node.type !== 'unresolved')
  const connected = source.filter((node) => linked.has(node.id))
  const layers = importLayers(connected.map((node) => node.id), edges)
  const groups: SourceNode[][] = []
  for (const node of connected) (groups[layers.get(node.id)!] ??= []).push(node)
  groups.push(source.filter((node) => !linked.has(node.id)), nodes.filter((node) => node.type === 'package'), nodes.filter((node) => node.type === 'unresolved'))

  const importers = new Map<string, string[]>()
  for (const edge of edges) importers.set(edge.target, [...(importers.get(edge.target) ?? []), edge.source])
  const placed = new Map<string, PositionedNode>()
  let column = 0
  for (const group of groups) {
    if (!group?.length) continue
    // Keeping nodes level with their importers avoids most crossing lines.
    const level = new Map(group.map((node) => {
      const levels = (importers.get(node.id) ?? []).flatMap((id) => placed.get(id)?.y ?? [])
      return [node.id, levels.length ? levels.reduce((sum, y) => sum + y, 0) / levels.length : height / 2]
    }))
    const ordered = [...group].sort((a, b) => level.get(a.id)! - level.get(b.id)! || nodeName(a).localeCompare(nodeName(b)))
    const columns = Math.ceil(ordered.length / rows)
    const perColumn = Math.ceil(ordered.length / columns)
    ordered.forEach((node, index) => {
      const inColumn = Math.min(perColumn, ordered.length - Math.floor(index / perColumn) * perColumn)
      placed.set(node.id, {
        id: node.id, label: nodeName(node), kind: node.type, detail: nodeDetail(node),
        x: (column + Math.floor(index / perColumn)) * COLUMN_STEP,
        y: (height - (inColumn - 1) * ROW_STEP) / 2 + (index % perColumn) * ROW_STEP,
      })
    })
    column += columns
  }
  const top = Math.min(...[...placed.values()].map((node) => node.y))
  return [...placed.values()].map((node) => ({ ...node, y: node.y - top }))
}

/** Longest import distance from an entry point. Folders that import each other share a layer. */
function importLayers(ids: string[], links: Link[]): Map<string, number> {
  const targets = new Map(ids.map((id) => [id, [] as string[]]))
  for (const link of links) if (targets.has(link.target)) targets.get(link.source)?.push(link.target)
  const order = new Map<string, number>()
  const low = new Map<string, number>()
  const cycleOf = new Map<string, number>()
  const cycles: string[][] = []
  const stack: string[] = []
  const visit = (id: string) => {
    const position = order.size
    order.set(id, position)
    low.set(id, position)
    stack.push(id)
    for (const next of targets.get(id)!) {
      if (!order.has(next)) visit(next)
      if (!cycleOf.has(next)) low.set(id, Math.min(low.get(id)!, low.get(next)!))
    }
    if (low.get(id) !== position) return
    const members = stack.splice(stack.indexOf(id))
    for (const member of members) cycleOf.set(member, cycles.length)
    cycles.push(members)
  }
  for (const id of ids) if (!order.has(id)) visit(id)
  // Cycles are completed targets-first, so the reverse order reaches importers before their targets.
  const layers = cycles.map(() => 0)
  for (let cycle = cycles.length - 1; cycle >= 0; cycle -= 1) {
    for (const next of cycles[cycle].flatMap((id) => targets.get(id)!)) {
      const target = cycleOf.get(next)!
      if (target !== cycle) layers[target] = Math.max(layers[target], layers[cycle] + 1)
    }
  }
  return new Map(ids.map((id) => [id, layers[cycleOf.get(id)!]]))
}

function nodeName(node: SourceNode): string {
  return node.type === 'module' ? node.path ?? node.label : node.label
}

export function nodeDetail(node: SourceNode): string {
  if (node.type === 'module') return countLabel(node.fileCount ?? 0, 'file')
  if (node.type === 'file') return node.path?.includes('/') ? node.path.slice(0, node.path.lastIndexOf('/')) : 'Repository root'
  if (node.type === 'package') return node.packageKind === 'builtin' ? 'Node built-in' : 'Package'
  return node.type === 'unresolved' ? 'Unresolved import' : 'Repository root'
}
