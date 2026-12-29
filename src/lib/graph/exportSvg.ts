import { countLabel, NODE_HEIGHT, NODE_WIDTH, type PositionedEdge, type PositionedNode } from './transform'
import { graphPalettes, type GraphTheme } from './palette'

const MARGIN = 24
const MAX_LABEL = 36

/** Edges in `highlighted` carry their import count when it is above one, matching what the map shows for a selection. */
export function renderGraphSvg(nodes: PositionedNode[], edges: PositionedEdge[], theme: GraphTheme = 'light', highlighted: ReadonlySet<PositionedEdge> = new Set()): string {
  const palette = graphPalettes[theme]
  const width = Math.max(NODE_WIDTH, ...nodes.map((node) => node.x + NODE_WIDTH)) + MARGIN * 2
  const height = Math.max(NODE_HEIGHT, ...nodes.map((node) => node.y + NODE_HEIGHT)) + MARGIN * 2
  const byId = new Map(nodes.map((node) => [node.id, node]))
  const lines = edges.flatMap((edge) => {
    const from = byId.get(edge.source)
    const to = byId.get(edge.target)
    if (!from || !to) return []
    const startX = from.x + NODE_WIDTH
    const startY = from.y + NODE_HEIGHT / 2
    const endX = to.x - 2
    const endY = to.y + NODE_HEIGHT / 2
    const bend = Math.max(40, Math.abs(endX - startX) / 2)
    const unresolved = edge.status === 'unresolved'
    const color = unresolved ? palette.unresolved : palette.edge
    const path = `<path d="M ${startX} ${startY} C ${startX + bend} ${startY}, ${endX - bend} ${endY}, ${endX} ${endY}" fill="none" stroke="${color}" stroke-width="1.5"${unresolved ? ' stroke-dasharray="4 4"' : ''} marker-end="url(#${unresolved ? 'arrow-unresolved' : 'arrow'})"/>`
    return highlighted.has(edge) && edge.count > 1 ? [path, `<text x="${(startX + endX) / 2}" y="${(startY + endY) / 2 - 6}" fill="${palette.muted}" font-size="12" text-anchor="middle">${countLabel(edge.count, 'import')}</text>`] : [path]
  }).join('')
  const boxes = nodes.map((node) => {
    const tone = palette.nodes[node.kind] ?? palette.nodes.unresolved
    return `<g><rect x="${node.x}" y="${node.y}" width="${NODE_WIDTH}" height="${NODE_HEIGHT}" rx="8" fill="${tone.fill}" stroke="${tone.border}"/><text x="${node.x + 14}" y="${node.y + 24}" fill="${palette.ink}" font-size="13" font-weight="500">${escapeXml(shorten(node.label))}</text><text x="${node.x + 14}" y="${node.y + 42}" fill="${tone.text}" font-size="12">${escapeXml(shorten(node.detail))}</text></g>`
  }).join('')
  const marker = (id: string, color: string) => `<marker id="${id}" markerWidth="8" markerHeight="8" refX="7" refY="4" orient="auto"><path d="M0,0 L8,4 L0,8 z" fill="${color}"/></marker>`
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" font-family="Inter Variable, Inter, system-ui, sans-serif"><defs>${marker('arrow', palette.edge)}${marker('arrow-unresolved', palette.unresolved)}</defs><rect width="100%" height="100%" fill="${palette.canvas}"/><g transform="translate(${MARGIN} ${MARGIN})">${lines}${boxes}</g></svg>`
}

/** Keeps the end of long paths, which is the part that tells them apart. */
function shorten(value: string): string {
  return value.length > MAX_LABEL ? `…${value.slice(1 - MAX_LABEL)}` : value
}

function escapeXml(value: string): string {
  return value.replace(/[&<>"']/g, (character) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' })[character]!)
}
