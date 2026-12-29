import { expect, test, type Page } from '@playwright/test'

const COMMIT = 'a'.repeat(40)
const fixture = {
  repository: { owner: 'sindresorhus', name: 'is', url: 'https://github.com/sindresorhus/is' },
  requestedBranch: 'main', commitSha: COMMIT, commitUrl: `https://github.com/sindresorhus/is/commit/${COMMIT}`,
  analyzedAt: '2026-10-28T08:00:00.000Z', analyzerVersion: '0.1.0', partial: false, warnings: [],
  counts: { discoveredFiles: 2, analyzedFiles: 2, skippedFiles: 0, sourceBytes: 58, modules: 1, internalDependencies: 1, externalDependencies: 1, unresolvedDependencies: 0 },
  languages: [{ name: 'TypeScript', files: 2 }], frameworks: [], packageManagers: ['npm'],
  files: [
    { path: 'src/index.ts', blobSha: 'b'.repeat(40), size: 33, language: 'TypeScript', analyzed: true },
    { path: 'src/helper.ts', blobSha: 'c'.repeat(40), size: 25, language: 'TypeScript', analyzed: true },
  ],
  nodes: [
    { id: 'project:root', type: 'project', label: 'is' },
    { id: 'module:src', type: 'module', label: 'src', path: 'src', fileCount: 2 },
    { id: 'file:src/index.ts', type: 'file', label: 'index.ts', path: 'src/index.ts' },
    { id: 'file:src/helper.ts', type: 'file', label: 'helper.ts', path: 'src/helper.ts' },
    { id: 'package:npm:chalk', type: 'package', packageKind: 'npm', label: 'chalk' },
  ],
  edges: [
    { id: 'contains:project->src', source: 'project:root', target: 'module:src', type: 'contains', evidence: [] },
    { id: 'contains:src->index', source: 'module:src', target: 'file:src/index.ts', type: 'contains', evidence: [] },
    { id: 'contains:src->helper', source: 'module:src', target: 'file:src/helper.ts', type: 'contains', evidence: [] },
    { id: 'imports:index->helper', source: 'file:src/index.ts', target: 'file:src/helper.ts', type: 'imports', status: 'verified', evidence: [{ path: 'src/index.ts', line: 1, specifier: './helper', relation: 'static-import' }] },
    { id: 'package:index->chalk', source: 'file:src/index.ts', target: 'package:npm:chalk', type: 'references-package', status: 'verified', evidence: [{ path: 'src/index.ts', line: 2, specifier: 'chalk', relation: 'static-import' }] },
  ],
}

async function mockAnalysis(page: Page) {
  const requests: unknown[] = []
  await page.route('**/api/analyze', async (route) => {
    requests.push(route.request().postDataJSON())
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(fixture) })
  })
  await page.route('**/api/source', async (route) => {
    const { path } = route.request().postDataJSON() as { path: string }
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ path, code: "import { helper } from './helper'\nimport chalk from 'chalk'\nexport const value = helper(chalk)", url: `https://github.com/sindresorhus/is/blob/${COMMIT}/${path}` }) })
  })
  return requests
}

async function openSample(page: Page) {
  await page.goto('/')
  await page.getByRole('button', { name: 'Try sindresorhus/is' }).click()
  await expect(page.getByRole('region', { name: 'Import map' })).toBeVisible()
}

test('sample repository opens a map whose files, source and export work', async ({ page }) => {
  const requests = await mockAnalysis(page)
  await page.goto('/')
  await expect(page.getByRole('heading', { name: 'Map any JavaScript or TypeScript codebase' })).toBeVisible()
  await page.getByRole('button', { name: 'Try sindresorhus/is' }).click()
  await expect(page.getByText('Files analyzed')).toBeVisible()
  expect(requests).toEqual([{ repository: 'sindresorhus/is', branch: 'main' }])

  await page.getByRole('treeitem', { name: 'src/index.ts' }).click()
  await expect(page.locator('.source-code')).toContainText('export const value')
  await expect(page.locator('.react-flow__node')).toHaveCount(3)
  await page.getByRole('button', { name: 'line 2' }).click()
  await expect(page).toHaveURL(/line=2/)
  await expect(page.locator('.source-code mark')).toBeVisible()

  // The folder view shows the folder that holds the selected file.
  await page.getByRole('button', { name: 'Folders', exact: true }).click()
  await expect(page.locator('.flow-card.is-selected')).toHaveText(/^src/)

  const downloadPromise = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Export SVG' }).click()
  expect((await downloadPromise).suggestedFilename()).toBe('is-architecture.svg')
})

test('refreshing or going back restores the selection and filters', async ({ page }) => {
  const requests = await mockAnalysis(page)
  await openSample(page)
  await page.getByRole('treeitem', { name: 'src/index.ts' }).click()
  await page.getByRole('complementary', { name: 'Details' }).getByRole('button', { name: /^helper\.ts/ }).click()
  await expect(page.locator('.details-title')).toContainText('helper.ts')
  await page.goBack()
  await expect(page.locator('.details-title')).toContainText('index.ts')
  await page.getByLabel('Packages').uncheck()
  await expect(page.locator('.react-flow__node')).toHaveCount(2)
  await page.reload()
  await expect(page.locator('.details-title')).toContainText('index.ts')
  await expect(page.getByLabel('Packages')).not.toBeChecked()
  expect(requests.length).toBeGreaterThan(1)
  await page.getByRole('button', { name: 'Clear selection' }).click()
  await expect(page.getByText('Select a folder or file to see its imports.')).toBeVisible()
})

test('map nodes can be selected with the keyboard', async ({ page }) => {
  await mockAnalysis(page)
  await openSample(page)
  await page.getByRole('button', { name: 'src, 2 files' }).focus()
  await page.keyboard.press('Enter')
  await expect(page.locator('.details-title')).toContainText('src')
  await expect(page).toHaveURL(/node=module%3Asrc/)
})

test('a link that cannot be analyzed explains why and can be retried', async ({ page }) => {
  let fail = true
  await page.route('**/api/analyze', (route) => fail
    ? route.fulfill({ status: 404, contentType: 'application/json', body: JSON.stringify({ error: 'Public repository not found. Check the repository name and visibility.', code: 'NOT_FOUND' }) })
    : route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(fixture) }))
  await page.goto('/explore?repo=sindresorhus/is&branch=main')
  await expect(page.getByRole('alert')).toContainText('Public repository not found')
  fail = false
  await page.getByRole('button', { name: 'Try again' }).click()
  await expect(page.getByRole('region', { name: 'Import map' })).toBeVisible()
})

test('invalid repository input returns a useful validation message', async ({ page }) => {
  await page.goto('/')
  await page.getByLabel('Public GitHub repository').fill('https://github.com.attacker.example/owner/repo')
  await page.getByRole('button', { name: 'Analyze repository' }).click()
  await expect(page.getByRole('alert')).toContainText('public GitHub repository URL')
})

test('workspace panels stay readable on a phone viewport', async ({ page }) => {
  await mockAnalysis(page)
  await page.setViewportSize({ width: 390, height: 844 })
  await openSample(page)
  await expect(page.locator('.map-canvas')).toBeInViewport()
  await expect(page.getByRole('complementary', { name: 'Details' })).toBeVisible()
  await page.getByRole('button', { name: 'Show files' }).click()
  await page.getByRole('treeitem', { name: 'src/index.ts' }).click()
  await expect(page.locator('.details-title')).toBeInViewport()
  await expect(page.getByRole('button', { name: 'Reanalyze' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'New analysis' })).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)
})

test('map controls remain usable on a tablet viewport', async ({ page }) => {
  await mockAnalysis(page)
  await page.setViewportSize({ width: 768, height: 1024 })
  await openSample(page)
  await page.getByRole('button', { name: 'Files', exact: true }).click()
  await expect(page.locator('.react-flow__node')).toHaveCount(3)
  await page.getByLabel('Find on map').fill('helper')
  await expect(page.locator('.flow-card.is-match')).toHaveCount(1)
  await page.keyboard.press('Enter')
  await expect(page.locator('.details-title')).toContainText('helper.ts')
  const downloadPromise = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Export SVG' }).click()
  expect((await downloadPromise).suggestedFilename()).toBe('is-architecture.svg')
})
