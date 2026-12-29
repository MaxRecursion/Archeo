// @vitest-environment node
import { analyzeRepository } from './analyze'
import type { GitHubTreeEntry } from '../github/client'

const COMMIT = 'a'.repeat(40)
const BLOB_MAIN = 'b'.repeat(40)
const BLOB_UTIL = 'c'.repeat(40)
const BLOB_MANIFEST = 'd'.repeat(40)
const BLOB_CONFIG = 'e'.repeat(40)

describe('analyzeRepository', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('pins source reads to the resolved commit and records import evidence', async () => {
    const entries: GitHubTreeEntry[] = [
      { path: 'src/index.ts', sha: BLOB_MAIN, size: 126, type: 'blob', mode: '100644' },
      { path: 'src/core/util.ts', sha: BLOB_UTIL, size: 28, type: 'blob', mode: '100644' },
      { path: 'package.json', sha: BLOB_MANIFEST, size: 58, type: 'blob', mode: '100644' },
      { path: 'tsconfig.json', sha: BLOB_CONFIG, size: 68, type: 'blob', mode: '100644' },
    ]
    mockGitHub(entries, {
      [BLOB_MAIN]: `import { value } from './core/util'\nimport React from 'react'\nimport fs from 'node:fs'\nimport './missing'\nexport { value }`,
      [BLOB_UTIL]: 'export const value = 42',
      [BLOB_MANIFEST]: JSON.stringify({ dependencies: { react: '^19.0.0' } }),
      [BLOB_CONFIG]: JSON.stringify({ compilerOptions: { baseUrl: '.', paths: { '@/*': ['src/*'] } } }),
    })

    const result = await analyzeRepository({ owner: 'acme', repository: 'demo', branch: 'main' })
    expect(result.commitSha).toBe(COMMIT)
    expect(result.counts.analyzedFiles).toBe(2)
    expect(result.frameworks).toContain('React')
    expect(result.packageManagers).toContain('npm (inferred from package.json)')
    expect(result.nodes.some((node) => node.id === `file:src/core/util.ts`)).toBe(true)
    expect(result.nodes.some((node) => node.id === 'package:npm:react')).toBe(true)
    expect(result.nodes.some((node) => node.id === 'package:builtin:node:fs' && node.packageKind === 'builtin')).toBe(true)
    expect(result.nodes.find((node) => node.id === 'file:src/index.ts')?.exports).toContain('value')
    const internal = result.edges.find((edge) => edge.source === 'file:src/index.ts' && edge.target === 'file:src/core/util.ts')
    expect(internal?.evidence[0]).toMatchObject({ path: 'src/index.ts', line: 1, specifier: './core/util', relation: 'static-import' })
    expect(result.edges.some((edge) => edge.status === 'unresolved' && edge.evidence[0]?.specifier === './missing')).toBe(true)
    expect(result.edges.some((edge) => edge.source === 'file:src/index.ts' && edge.target === 'file:src/core/util.ts' && edge.status === 'verified')).toBe(true)
    const urls = mockedUrls()
    expect(urls.some((url) => url.pathname.endsWith(`/git/trees/${COMMIT}`))).toBe(true)
    expect(urls.some((url) => url.pathname.endsWith(`/git/blobs/${BLOB_MAIN}`))).toBe(true)
  })

  it('marks oversized source files as skipped and partial', async () => {
    const large = { path: 'src/large.ts', sha: BLOB_MAIN, size: 90 * 1_024, type: 'blob' as const, mode: '100644' }
    const small = { path: 'src/small.ts', sha: BLOB_UTIL, size: 24, type: 'blob' as const, mode: '100644' }
    mockGitHub([large, small], { [BLOB_UTIL]: 'export const ok = true' })
    const result = await analyzeRepository({ owner: 'acme', repository: 'demo', branch: 'main' })
    expect(result.partial).toBe(true)
    expect(result.counts.discoveredFiles).toBe(2)
    expect(result.counts.analyzedFiles).toBe(1)
    expect(result.counts.skippedFiles).toBe(1)
    expect(result.warnings.join(' ')).toContain('skipped because of the size limits')
  })

  it('uses tsconfig path aliases to resolve imports without inventing matches', async () => {
    mockGitHub([
      { path: 'src/app.ts', sha: BLOB_MAIN, size: 36, type: 'blob', mode: '100644' },
      { path: 'src/lib/math.ts', sha: BLOB_UTIL, size: 23, type: 'blob', mode: '100644' },
      { path: 'tsconfig.json', sha: BLOB_CONFIG, size: 66, type: 'blob', mode: '100644' },
    ], {
      [BLOB_MAIN]: `import { add } from '@/lib/math'`,
      [BLOB_UTIL]: 'export const add = () => 1',
      [BLOB_CONFIG]: JSON.stringify({ compilerOptions: { baseUrl: '.', paths: { '@/*': ['src/*'] } } }),
    })
    const result = await analyzeRepository({ owner: 'acme', repository: 'demo', branch: 'main' })
    expect(result.edges.some((edge) => edge.source === 'file:src/app.ts' && edge.target === 'file:src/lib/math.ts' && edge.status === 'verified')).toBe(true)
  })

  it('keeps an undeclared bare import unresolved instead of naming an external package', async () => {
    mockGitHub([
      { path: 'src/app.ts', sha: BLOB_MAIN, size: 28, type: 'blob', mode: '100644' },
      { path: 'package.json', sha: BLOB_MANIFEST, size: 20, type: 'blob', mode: '100644' },
    ], { [BLOB_MAIN]: `import mystery from 'mystery-lib'`, [BLOB_MANIFEST]: JSON.stringify({ dependencies: {} }) })
    const result = await analyzeRepository({ owner: 'acme', repository: 'demo', branch: 'main' })
    expect(result.nodes.some((node) => node.id === 'package:npm:mystery-lib')).toBe(false)
    expect(result.edges.some((edge) => edge.status === 'unresolved' && edge.resolutionNote?.includes('No package.json declares this package'))).toBe(true)
  })

  describe('written .js and .jsx endings', () => {
    it('resolves .js to the TypeScript source with the same stem', async () => {
      const result = await analyzeFiles({
        'src/app.ts': `import './plain.js'\nimport './view.js'\nimport './types.js'\nimport './folder/index.js'\nexport * from '../lib/shared.js'`,
        'src/plain.ts': '', 'src/view.tsx': '', 'src/types.d.ts': '', 'src/folder/index.ts': '', 'lib/shared.ts': '',
      })
      expect(importsOf(result, 'src/app.ts')).toEqual({
        './plain.js': 'file:src/plain.ts', './view.js': 'file:src/view.tsx', './types.js': 'file:src/types.d.ts',
        './folder/index.js': 'file:src/folder/index.ts', '../lib/shared.js': 'file:lib/shared.ts',
      })
      expect(result.counts).toMatchObject({ internalDependencies: 5, unresolvedDependencies: 0 })
    })

    it('resolves .jsx to .tsx, then to a declaration file', async () => {
      const result = await analyzeFiles({
        'src/app.tsx': `import './view.jsx'\nimport './types.jsx'`,
        'src/view.tsx': '', 'src/view.d.ts': '', 'src/types.d.ts': '',
      })
      expect(importsOf(result, 'src/app.tsx')).toEqual({ './view.jsx': 'file:src/view.tsx', './types.jsx': 'file:src/types.d.ts' })
    })

    it('still resolves to a real .js or .jsx file', async () => {
      const result = await analyzeFiles({ 'src/app.js': `import './plain.js'\nimport './view.jsx'`, 'src/plain.js': '', 'src/view.jsx': '' })
      expect(importsOf(result, 'src/app.js')).toEqual({ './plain.js': 'file:src/plain.js', './view.jsx': 'file:src/view.jsx' })
    })

    it('prefers .ts, .tsx and .d.ts, in that order, over a real .js file, as TypeScript does', async () => {
      const result = await analyzeFiles({
        'src/app.ts': `import './a.js'\nimport './b.js'\nimport './c.js'\nimport './d.jsx'`,
        'src/a.ts': '', 'src/a.tsx': '', 'src/a.d.ts': '', 'src/a.js': '',
        'src/b.tsx': '', 'src/b.d.ts': '', 'src/b.js': '',
        'src/c.d.ts': '', 'src/c.js': '',
        'src/d.tsx': '', 'src/d.jsx': '',
      })
      expect(importsOf(result, 'src/app.ts')).toEqual({ './a.js': 'file:src/a.ts', './b.js': 'file:src/b.tsx', './c.js': 'file:src/c.d.ts', './d.jsx': 'file:src/d.tsx' })
    })

    it('applies the same rule to path aliases', async () => {
      const result = await analyzeFiles({
        'src/app.ts': `import '@/lib/math.js'\nimport '@/lib/view.jsx'\nimport '@/lib/gone.js'`,
        'src/lib/math.ts': '', 'src/lib/view.tsx': '',
        'tsconfig.json': JSON.stringify({ compilerOptions: { paths: { '@/*': ['./src/*'] } } }),
      })
      expect(importsOf(result, 'src/app.ts')).toEqual({ '@/lib/math.js': 'file:src/lib/math.ts', '@/lib/view.jsx': 'file:src/lib/view.tsx', '@/lib/gone.js': 'unresolved:@/lib/gone.js' })
    })

    it('still reports a missing file as unresolved', async () => {
      const result = await analyzeFiles({ 'src/app.ts': `import './gone.js'\nimport './gone.jsx'\nimport './near.jsx'`, 'src/near.js': '' })
      expect(importsOf(result, 'src/app.ts')).toEqual({ './gone.js': 'unresolved:./gone.js', './gone.jsx': 'unresolved:./gone.jsx', './near.jsx': 'unresolved:./near.jsx' })
      expect(result.edges.find((edge) => edge.target === 'unresolved:./gone.js')).toMatchObject({ status: 'unresolved', resolutionNote: 'No analyzed file matches this path.' })
      expect(result.counts.unresolvedDependencies).toBe(3)
    })
  })

  describe('assets', () => {
    it('leaves out imports of stylesheets, images and data that are in the repository', async () => {
      const result = await analyzeFiles({
        'src/app.ts': `import './styles/app.css'\nimport './logo.svg?react'\nimport data from '../data.json'\nimport '@/styles/app.css'`,
        'src/styles/app.css': '', 'src/logo.svg': '', 'data.json': '{}',
        'tsconfig.json': JSON.stringify({ compilerOptions: { paths: { '@/*': ['./src/*'] } } }),
      })
      expect(importsOf(result, 'src/app.ts')).toEqual({})
      expect(result.nodes.some((node) => node.type === 'unresolved')).toBe(false)
      expect(result).toMatchObject({ partial: false, warnings: [], counts: { unresolvedDependencies: 0 } })
    })

    it('reports an asset that is not in the repository, and code the analyzer cannot read', async () => {
      const result = await analyzeFiles({ 'src/app.ts': `import './gone.css'\nimport './App.vue'\nimport '../../outside.css'`, 'src/App.vue': '', 'outside.css': '' })
      expect(importsOf(result, 'src/app.ts')).toEqual({ './gone.css': 'unresolved:./gone.css', './App.vue': 'unresolved:./App.vue', '../../outside.css': 'unresolved:../../outside.css' })
    })

    it('resolves to code whose name only looks like an asset', async () => {
      const result = await analyzeFiles({ 'src/app.ts': `import { box } from './box.css'`, 'src/box.css.ts': 'export const box = 1', 'src/box.css': '' })
      expect(importsOf(result, 'src/app.ts')).toEqual({ './box.css': 'file:src/box.css.ts' })
    })
  })
})

/** Analyzes a repository made of these files, given as path and source. */
async function analyzeFiles(files: Record<string, string>) {
  const rows = Object.entries(files).map(([path, source], index) => ({ path, source, sha: index.toString(16).padStart(40, '0') }))
  mockGitHub(
    rows.map(({ path, source, sha }) => ({ path, sha, size: Buffer.byteLength(source), type: 'blob', mode: '100644' })),
    Object.fromEntries(rows.map(({ sha, source }) => [sha, source])),
  )
  return analyzeRepository({ owner: 'acme', repository: 'demo', branch: 'main' })
}

/** Maps each specifier written in a file to the node its import edge points at. */
function importsOf(result: Awaited<ReturnType<typeof analyzeRepository>>, path: string): Record<string, string> {
  return Object.fromEntries(result.edges.filter((edge) => edge.type === 'imports' && edge.source === `file:${path}`).flatMap((edge) => edge.evidence.map((item) => [item.specifier, edge.target])))
}

function mockGitHub(entries: GitHubTreeEntry[], sources: Record<string, string>) {
  const urls: URL[] = []
  vi.stubGlobal('fetch', vi.fn(async (input: string | URL | Request) => {
    const url = new URL(typeof input === 'string' || input instanceof URL ? input.toString() : input.url)
    urls.push(url)
    if (url.pathname.endsWith('/repos/acme/demo')) return Response.json({ default_branch: 'main', private: false, size: 10 })
    if (url.pathname.endsWith('/branches/main')) return Response.json({ commit: { sha: COMMIT } })
    if (url.pathname.endsWith(`/git/trees/${COMMIT}`)) return Response.json({ truncated: false, tree: entries })
    const sha = url.pathname.split('/').at(-1) ?? ''
    if (sha in sources) return Response.json({ encoding: 'base64', size: Buffer.byteLength(sources[sha]!), content: Buffer.from(sources[sha]!).toString('base64') })
    return Response.json({ message: 'Not Found' }, { status: 404 })
  }))
  requestedUrls.current = urls
}

const requestedUrls: { current: URL[] } = { current: [] }
function mockedUrls(): URL[] { return requestedUrls.current }
