import { layoutGraph } from './transform'

/** Part of this app's own folder map, shown on the home page. Drawn by the real layout and SVG code. */
const folders: [string, number][] = [
  ['src/app', 3], ['src/components/architecture', 2], ['src/components/explorer', 1], ['src/components/impact', 2],
  ['src/components/ui', 3], ['src/features/analysis', 2], ['src/features/theme', 3], ['src/lib/graph', 6],
]
const imports: [string, string[]][] = [
  ['src/app', ['src/components/architecture', 'src/components/explorer', 'src/components/impact', 'src/components/ui', 'src/features/analysis', 'src/features/theme', 'src/lib/graph']],
  ['src/components/architecture', ['src/components/ui', 'src/features/theme', 'src/lib/graph']],
  ['src/components/explorer', ['src/components/ui']],
  ['src/components/impact', ['src/components/ui', 'src/features/analysis']],
]

export const exampleEdges = imports.flatMap(([source, targets]) => targets.map((target) => ({ source, target, count: 1 })))
export const exampleNodes = layoutGraph(folders.map(([path, fileCount]) => ({ id: path, type: 'module' as const, label: path, path, fileCount })), exampleEdges)
