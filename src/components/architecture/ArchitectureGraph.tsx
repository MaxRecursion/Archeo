import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react'
import { Background, Controls, Handle, MarkerType, MiniMap, Position, ReactFlow, useReactFlow, useStore, useStoreApi, type Edge, type Node, type NodeProps } from '@xyflow/react'
import { Download, Search } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { useTheme } from '@/features/theme/ThemeContext'
import { renderGraphSvg } from '@/lib/graph/exportSvg'
import { graphPalettes } from '@/lib/graph/palette'
import { countLabel, folderIdOf, NODE_HEIGHT, NODE_WIDTH, selectGraph, type GraphFilter, type GraphView, type PositionedNode } from '@/lib/graph/transform'
import type { AnalysisResultData } from '@/lib/validation/schemas'
import { KindIcon } from './KindIcon'

type ArchNode = Node<{ label: string; kind: string; detail: string; matches: boolean }, 'arch'>
const nodeTypes = { arch: ArchNodeView }
const MARGIN = 32
const MINIMAP = { width: 160, height: 104 }
/** Below this zoom node labels stop being readable. */
const READABLE_ZOOM = .85

function ArchNodeView({ data, selected }: NodeProps<ArchNode>) {
  const { theme } = useTheme()
  const tone = graphPalettes[theme].nodes[data.kind]
  return <div className={`flow-card ${selected ? 'is-selected' : ''} ${data.matches ? 'is-match' : ''}`} style={{ borderColor: tone.border, background: tone.fill }} title={data.label}>
    <Handle type="target" position={Position.Left} />
    <KindIcon kind={data.kind} />
    <strong><bdi>{data.label}</bdi></strong>
    <small style={{ color: tone.text }}><bdi>{data.detail}</bdi></small>
    <Handle type="source" position={Position.Right} />
  </div>
}

interface ArchitectureGraphProps {
  result: AnalysisResultData
  selectedId: string | null
  view: GraphView
  filter: GraphFilter
  onSelect: (id: string | null) => void
  onViewChange: (view: GraphView) => void
  onFilterChange: (filter: Partial<GraphFilter>) => void
}

export function ArchitectureGraph({ result, selectedId, view, filter, onSelect, onViewChange, onFilterChange }: ArchitectureGraphProps) {
  const { theme } = useTheme()
  const palette = graphPalettes[theme]
  const [query, setQuery] = useState('')
  const { packages, unresolved } = filter
  const graph = useMemo(() => selectGraph(result, view, { packages, unresolved }), [result, view, packages, unresolved])
  const kinds = useMemo(() => new Set(result.nodes.map((node) => node.type)), [result.nodes])

  // In the folder view, a selected file is shown by the folder that holds it.
  const activeId = view === 'folders' && selectedId?.startsWith('file:') ? folderIdOf(selectedId.slice(5)) : selectedId
  const matches = useMemo(() => {
    const text = query.trim().toLowerCase()
    return text ? graph.nodes.filter((node) => `${node.kind === 'file' ? `${node.detail}/` : ''}${node.label}`.toLowerCase().includes(text)).map((node) => node.id) : null
  }, [graph.nodes, query])
  const nodes = useMemo<ArchNode[]>(() => graph.nodes.map(({ id, x, y, ...node }) => ({
    id, type: 'arch', position: { x, y }, width: NODE_WIDTH, height: NODE_HEIGHT,
    data: { ...node, matches: matches?.includes(id) ?? false },
    selected: id === activeId, ariaRole: 'button', ariaLabel: `${node.label}, ${node.detail}`,
  })), [graph.nodes, matches, activeId])
  const highlighted = useMemo(() => new Set(graph.edges.filter((edge) => edge.source === activeId || edge.target === activeId)), [graph.edges, activeId])
  const edges = useMemo<Edge[]>(() => graph.edges.map((edge) => {
    const active = highlighted.has(edge)
    const color = active ? palette.primary : edge.status === 'unresolved' ? palette.unresolved : palette.edge
    return {
      id: `${edge.source}->${edge.target}`, source: edge.source, target: edge.target,
      label: active && edge.count > 1 ? countLabel(edge.count, 'import') : undefined,
      zIndex: active ? 1 : 0, focusable: false,
      // The Details panel lists the same imports by name.
      domAttributes: { 'aria-hidden': true },
      markerEnd: { type: MarkerType.ArrowClosed, color, width: 16, height: 16 },
      style: { stroke: color, strokeWidth: 1.5, strokeDasharray: edge.status === 'unresolved' ? '4 4' : undefined, opacity: active || !highlighted.size ? 1 : .35 },
      labelStyle: { fill: palette.ink, fontSize: 12 },
      labelBgStyle: { fill: palette.canvas },
      labelBgPadding: [4, 2] as [number, number],
    }
  }), [graph.edges, highlighted, palette])

  function exportSvg() {
    const svg = renderGraphSvg(graph.nodes, graph.edges, theme, highlighted)
    const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml;charset=utf-8' }))
    const link = document.createElement('a')
    link.href = url
    link.download = `${result.repository.name}-architecture.svg`
    link.click()
    URL.revokeObjectURL(url)
  }

  function selectNextMatch(event: KeyboardEvent) {
    if (event.key !== 'Enter' || !matches?.length) return
    onSelect(matches[(matches.indexOf(activeId ?? '') + 1) % matches.length])
  }

  function selectFocusedNode(event: KeyboardEvent) {
    const id = event.target instanceof HTMLElement && event.target.classList.contains('react-flow__node') ? event.target.dataset.id : undefined
    if (!id || (event.key !== 'Enter' && event.key !== ' ')) return
    event.preventDefault()
    onSelect(id)
  }

  return <section className="map" aria-label="Import map">
    <div className="map-toolbar">
      {kinds.has('module') && <div className="segmented" role="group" aria-label="Map detail">
        <button type="button" aria-pressed={view === 'folders'} onClick={() => onViewChange('folders')}>Folders</button>
        <button type="button" aria-pressed={view === 'files'} onClick={() => onViewChange('files')}>Files</button>
      </div>}
      {kinds.has('package') && <label className="map-filter"><input type="checkbox" checked={packages} onChange={(event) => onFilterChange({ packages: event.target.checked })} /><KindIcon kind="package" />Packages</label>}
      {kinds.has('unresolved') && <label className="map-filter"><input type="checkbox" checked={unresolved} onChange={(event) => onFilterChange({ unresolved: event.target.checked })} /><KindIcon kind="unresolved" />Unresolved imports</label>}
      <div className="map-search">
        <Input icon={<Search size={14} />} value={query} onChange={(event) => setQuery(event.target.value)} onKeyDown={selectNextMatch} aria-label="Find on map" placeholder="Find on map" />
        <span role="status">{matches && (matches.length ? matches.length : 'No match')}</span>
      </div>
      <Button className="map-export" variant="secondary" size="sm" onClick={exportSvg}><Download size={14} />Export SVG</Button>
    </div>
    <div className="map-canvas" onKeyDown={selectFocusedNode}>
      {nodes.length === 0 ? <p className="map-empty">No {view} to show.</p> : <ReactFlow
        nodes={nodes}
        edges={edges}
        nodeTypes={nodeTypes}
        colorMode={theme}
        onNodeClick={(_, node) => onSelect(node.id)}
        onPaneClick={() => onSelect(null)}
        minZoom={0.08}
        maxZoom={1.5}
        nodesConnectable={false}
        nodesDraggable={false}
        deleteKeyCode={null}
        ariaLabelConfig={{ 'node.a11yDescription.default': 'Press Enter to see its imports.' }}
      >
        <Background color={palette.dots} gap={22} size={1} />
        <MapViewport nodes={graph.nodes} focusId={matches?.[0] ?? activeId} />
        <Controls showInteractive={false} />
      </ReactFlow>}
    </div>
  </section>
}

/** Opens the map at a readable size and brings the focused node into view, without moving it when it is already visible. */
function MapViewport({ nodes, focusId }: { nodes: PositionedNode[]; focusId: string | null }) {
  const { theme } = useTheme()
  const { setViewport } = useReactFlow()
  const store = useStoreApi()
  const ready = useStore((state) => state.width > 0 && state.panZoom !== null)
  const shown = useRef<PositionedNode[] | null>(null)
  const [overflows, setOverflows] = useState(false)

  useEffect(() => {
    if (!ready) return
    const { width, height, transform } = store.getState()
    let [x, y, zoom] = transform
    if (shown.current !== nodes) {
      shown.current = nodes
      const mapWidth = Math.max(...nodes.map((node) => node.x)) + NODE_WIDTH
      const mapHeight = Math.max(...nodes.map((node) => node.y)) + NODE_HEIGHT
      zoom = Math.min(1, Math.max(READABLE_ZOOM, Math.min((width - MARGIN * 2) / mapWidth, (height - MARGIN * 2) / mapHeight)))
      // A map that is too wide starts at its left edge, where imports begin.
      x = Math.max(MARGIN, (width - mapWidth * zoom) / 2)
      y = (height - mapHeight * zoom) / 2
      setOverflows(mapWidth * zoom > width || mapHeight * zoom > height)
    }
    const focus = nodes.find((node) => node.id === focusId)
    if (focus) {
      const left = focus.x * zoom + x
      const top = focus.y * zoom + y
      const right = left + NODE_WIDTH * zoom
      const bottom = top + NODE_HEIGHT * zoom
      const underMinimap = right > width - MINIMAP.width - MARGIN && bottom > height - MINIMAP.height - MARGIN
      const visible = left >= 0 && top >= 0 && right <= width && bottom <= height && !underMinimap
      if (!visible) {
        x = width / 2 - (focus.x + NODE_WIDTH / 2) * zoom
        y = height / 2 - (focus.y + NODE_HEIGHT / 2) * zoom
      }
    }
    if (x !== transform[0] || y !== transform[1] || zoom !== transform[2]) void setViewport({ x, y, zoom })
  }, [focusId, nodes, ready, setViewport, store])

  if (!overflows) return null
  const palette = graphPalettes[theme]
  return <MiniMap style={MINIMAP} pannable zoomable ariaLabel="Map overview" nodeColor={(node) => palette.minimapNodes[String(node.data.kind)] ?? palette.edge} maskColor={palette.minimapMask} />
}
