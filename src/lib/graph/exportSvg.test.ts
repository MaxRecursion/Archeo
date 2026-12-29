import { renderGraphSvg } from './exportSvg'
import type { PositionedEdge, PositionedNode } from './transform'

describe('renderGraphSvg', () => {
  it('exports nodes, highlighted import counts, and escaped source names', () => {
    const nodes: PositionedNode[] = [
      { id: 'project', label: 'demo & app', kind: 'project', detail: 'Repository root', x: 10, y: 20 },
      { id: 'file', label: 'index.ts', kind: 'file', detail: 'src/app', x: 340, y: 20 },
    ]
    const edges: PositionedEdge[] = [{ source: 'project', target: 'file', count: 3 }]
    const svg = renderGraphSvg(nodes, edges, 'light', new Set(edges))
    expect(svg.startsWith('<svg')).toBe(true)
    expect(svg).toContain('demo &amp; app')
    expect(svg).toContain('src/app')
    expect(svg).toContain('>3 imports</text>')
    expect(renderGraphSvg(nodes, edges)).not.toContain('3 imports')
    expect(svg).toContain('<path d=')
  })

  it('keeps dark exports readable and treats source labels as text', () => {
    const sourceLabel = '<script>alert("source")</script>'
    const kinds = ['project', 'module', 'file', 'package', 'unresolved']
    const nodes = kinds.map((kind, index) => ({ id: kind, kind, label: sourceLabel, detail: 'src/a&b.ts', x: index * 330, y: 20 }))
    const edges: PositionedEdge[] = [{ source: 'project', target: 'file', count: 2 }]
    const darkSvg = renderGraphSvg(nodes, edges, 'dark', new Set(edges))
    const document = new DOMParser().parseFromString(darkSvg, 'image/svg+xml')
    const canvas = document.querySelector('svg > rect')!.getAttribute('fill')!

    expect(document.querySelector('parsererror')).toBeNull()
    expect(document.querySelector('script')).toBeNull()
    expect(luminance(canvas)).toBeLessThan(.1)
    const boxes = [...document.querySelectorAll('g > g')]
    expect(boxes).toHaveLength(kinds.length)
    for (const group of boxes) {
      const fill = group.querySelector('rect')!.getAttribute('fill')!
      const labels = [...group.querySelectorAll('text')]
      expect(labels.map((label) => label.textContent)).toContain(sourceLabel)
      expect(labels.map((label) => label.textContent)).toContain('src/a&b.ts')
      for (const label of labels) expect(contrast(fill, label.getAttribute('fill')!)).toBeGreaterThanOrEqual(4.5)
    }
    const relation = [...document.querySelectorAll('text')].find((label) => label.textContent === '2 imports')!
    expect(contrast(canvas, relation.getAttribute('fill')!)).toBeGreaterThanOrEqual(4.5)
    expect(renderGraphSvg(nodes, edges)).toBe(renderGraphSvg(nodes, edges, 'light'))
    expect(darkSvg).not.toBe(renderGraphSvg(nodes, edges, 'light'))
  })
})

function luminance(hex: string) {
  const channels = [1, 3, 5].map((offset) => parseInt(hex.slice(offset, offset + 2), 16) / 255)
    .map((channel) => channel <= .04045 ? channel / 12.92 : ((channel + .055) / 1.055) ** 2.4)
  return channels[0] * .2126 + channels[1] * .7152 + channels[2] * .0722
}

function contrast(first: string, second: string) {
  const values = [luminance(first), luminance(second)].sort((a, b) => b - a)
  return (values[0] + .05) / (values[1] + .05)
}
