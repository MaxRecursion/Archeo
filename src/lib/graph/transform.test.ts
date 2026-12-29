import type { AnalysisResultData } from '@/lib/validation/schemas'
import { layoutGraph, PROJECT_ID, selectGraph } from './transform'

type Nodes = AnalysisResultData['nodes']
type Edges = AnalysisResultData['edges']

const file = (path: string): Nodes[number] => ({ id: `file:${path}`, type: 'file', label: path.split('/').at(-1)!, path })
const folder = (path: string): Nodes[number] => ({ id: `module:${path}`, type: 'module', label: path, path, fileCount: 1 })
const link = (source: string, target: string, lines: number[], status: 'verified' | 'unresolved' = 'verified'): Edges[number] => ({
  id: `${source}->${target}`, source, target, type: target.startsWith('package:') ? 'references-package' : 'imports', status,
  evidence: lines.map((line) => ({ path: source.slice(5), line, specifier: './x', relation: 'static-import' })),
})
const result = {
  nodes: [
    { id: PROJECT_ID, type: 'project', label: 'demo' }, folder('app'), folder('lib'),
    file('config.ts'), file('app/a.ts'), file('app/b.ts'), file('lib/c.ts'),
    { id: 'package:npm:react', type: 'package', packageKind: 'npm', label: 'react' },
    { id: 'unresolved:./gone', type: 'unresolved', label: './gone' },
  ],
  edges: [
    { id: 'contains', source: 'module:app', target: 'file:app/a.ts', type: 'contains', evidence: [] },
    link('file:app/a.ts', 'file:app/b.ts', [1]), link('file:app/a.ts', 'file:lib/c.ts', [2, 3]), link('file:app/b.ts', 'file:lib/c.ts', [1]),
    link('file:config.ts', 'file:lib/c.ts', [1]), link('file:lib/c.ts', 'package:npm:react', [1]), link('file:lib/c.ts', 'unresolved:./gone', [2], 'unresolved'),
  ],
} as unknown as AnalysisResultData
const nothingExtra = { packages: false, unresolved: false }

describe('selectGraph', () => {
  it('merges file imports into folder imports and keeps files outside any folder', () => {
    const { nodes, edges } = selectGraph(result, 'folders', nothingExtra)
    expect(nodes.map((node) => node.id).sort()).toEqual(['module:app', 'module:lib', PROJECT_ID])
    expect(edges).toEqual([
      { source: 'module:app', target: 'module:lib', count: 3, status: 'verified' },
      { source: PROJECT_ID, target: 'module:lib', count: 1, status: 'verified' },
    ])
  })

  it('shows files, packages and unresolved imports when asked', () => {
    expect(selectGraph(result, 'files', nothingExtra).nodes.map((node) => node.kind)).toEqual(['file', 'file', 'file', 'file'])
    const full = selectGraph(result, 'files', { packages: true, unresolved: true })
    expect(full.nodes.filter((node) => node.kind !== 'file').map((node) => node.label)).toEqual(['react', './gone'])
    expect(full.edges.find((edge) => edge.target === 'unresolved:./gone')?.status).toBe('unresolved')
  })
})

describe('layoutGraph', () => {
  it('places importers left of what they import, and gives every node its own place', () => {
    const { nodes } = selectGraph(result, 'files', { packages: true, unresolved: true })
    const x = (id: string) => nodes.find((node) => node.id === id)!.x
    expect(x('file:app/a.ts')).toBeLessThan(x('file:app/b.ts'))
    expect(x('file:app/b.ts')).toBeLessThan(x('file:lib/c.ts'))
    expect(x('file:lib/c.ts')).toBeLessThan(x('package:npm:react'))
    expect(new Set(nodes.map((node) => `${node.x},${node.y}`)).size).toBe(nodes.length)
  })

  it('handles folders that import each other and long chains', () => {
    const cycle = layoutGraph([folder('a'), folder('b'), folder('c')], [
      { source: 'module:a', target: 'module:b' }, { source: 'module:b', target: 'module:a' }, { source: 'module:b', target: 'module:c' },
    ])
    expect(cycle.find((node) => node.id === 'module:c')!.x).toBeGreaterThan(cycle.find((node) => node.id === 'module:a')!.x)
    const chain = Array.from({ length: 180 }, (_, index) => folder(`f${index}`))
    expect(layoutGraph(chain, chain.slice(1).map((node, index) => ({ source: chain[index].id, target: node.id })))).toHaveLength(180)
  })
})
