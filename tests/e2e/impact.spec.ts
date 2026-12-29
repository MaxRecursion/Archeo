import { expect, test, type Page } from '@playwright/test'
import { CATEGORY_LABELS, IMPACT_LEVELS, type ImpactResponse } from '../../src/lib/validation/changeImpact'

const HEAD = 'a'.repeat(40)
const BASE = 'b'.repeat(40)
const analysis = {
  repository: { owner: 'sample', name: 'project', url: 'https://github.com/sample/project' },
  requestedBranch: 'main', commitSha: HEAD, commitUrl: `https://github.com/sample/project/commit/${HEAD}`,
  analyzedAt: '2026-10-28T08:00:00.000Z', analyzerVersion: '0.1.0', partial: false, warnings: [],
  counts: { discoveredFiles: 1, analyzedFiles: 1, skippedFiles: 0, sourceBytes: 20, modules: 1, internalDependencies: 0, externalDependencies: 0, unresolvedDependencies: 0 },
  languages: [{ name: 'TypeScript', files: 1 }], frameworks: [], packageManagers: ['npm'],
  files: [{ path: 'src/auth.ts', blobSha: BASE, size: 20, language: 'TypeScript', analyzed: true }],
  nodes: [{ id: 'project:root', type: 'project', label: 'project' }], edges: [],
}

const decision: NonNullable<ImpactResponse['decision']> = {
  model: 'deterministic-demo-v1',
  answers: {
    classification: { type: 'choice', choice: 'security_sensitive_change', confidence: 0.8, probabilities: Object.fromEntries(Object.keys(CATEGORY_LABELS).map((key) => [key, key === 'security_sensitive_change' ? 0.72 : 0.04])) as NonNullable<ImpactResponse['decision']>['answers']['classification']['probabilities'] },
    impact: { type: 'score', score: 2.5, legend: Object.fromEntries(IMPACT_LEVELS.map((level, index) => [String(index), level])) as NonNullable<ImpactResponse['decision']>['answers']['impact']['legend'], probabilities: { '0': 0, '1': 0, '2': 0.5, '3': 0.5, '4': 0 }, confidence: 0.7 },
    review: { type: 'noul', noul: 0.87 },
  },
  usage: { input_tokens: null, output_tokens: null },
}
const impact: ImpactResponse = {
  facts: { repository: { owner: 'sample', name: 'project' }, baseSha: BASE, headSha: HEAD, baseRef: 'main', headRef: HEAD, totalChangedFiles: 1, partial: false, warnings: [], files: [{ path: 'src/auth.ts', status: 'modified', additions: 12, deletions: 3, signals: ['security-boundary-path'] }] },
  mode: 'mock', decision, policy: { reviewRequired: true, reasons: ['A changed file looks security-related, based on its path.'], uncertain: true }, cached: false, latencyMs: 15,
}

async function openImpact(page: Page) {
  await page.route('**/api/analyze', (route) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(analysis) }))
  await page.goto('/')
  await page.getByRole('button', { name: 'Try sindresorhus/is' }).click()
  await page.getByRole('link', { name: 'Change impact' }).click()
  await expect(page.getByLabel('Base branch or commit')).toHaveValue('main')
}

test('simulated assessment is labelled, lists the changed files and explains its scores', async ({ page }) => {
  const requests: unknown[] = []
  await page.route('**/api/change-impact', async (route) => {
    requests.push(route.request().postDataJSON())
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(impact) })
  })
  await openImpact(page)
  await page.getByRole('button', { name: 'Assess change' }).click()
  expect(requests).toEqual([])
  await page.getByLabel('Head branch or commit').fill('feature')
  await page.keyboard.press('Enter')
  await expect(page.getByRole('heading', { name: 'Human review recommended' })).toBeVisible()
  await expect(page.getByText('Simulated assessment')).toBeVisible()
  expect(requests).toEqual([{ repository: 'sample/project', baseRef: 'main', headRef: 'feature', mode: 'mock', consent: false }])
  await expect(page.getByText('2.50', { exact: true })).toBeVisible()
  await expect(page.getByText('87%', { exact: true })).toBeVisible()
  await expect(page.getByRole('row', { name: /src\/auth\.ts modified \+12 −3 Security/i })).toBeVisible()
  await page.getByText('How the scores break down').click()
  await expect(page.getByText(/simulated from file paths to show/)).toBeVisible()
  await expect(page.getByRole('row', { name: 'Security-sensitive change 72%' })).toBeVisible()
  await page.locator('.impact-output').screenshot({ path: test.info().outputPath('change-impact-desktop.png') })

  // The comparison is part of the link, so a refresh shows it again.
  await expect(page).toHaveURL(/base=main&head=feature/)
  await page.reload()
  await expect(page.getByRole('heading', { name: 'Human review recommended' })).toBeVisible()
})

test('loading and rate-limit errors remain useful and preserve the map', async ({ page }) => {
  let release: () => void = () => {}
  const paused = new Promise<void>((resolve) => { release = resolve })
  await page.route('**/api/change-impact', async (route) => {
    await paused
    await route.fulfill({ status: 429, contentType: 'application/json', body: JSON.stringify({ error: 'Analysis rate limit reached. Try again later.', code: 'RATE_LIMITED' }) })
  })
  await openImpact(page)
  await page.getByLabel('Head branch or commit').fill('feature')
  await page.getByRole('button', { name: 'Assess change' }).click()
  await expect(page.getByRole('button', { name: 'Assessing…' })).toBeDisabled()
  await expect(page.getByRole('status')).toContainText('Comparing the two versions')
  release()
  await expect(page.getByRole('alert')).toContainText('Analysis rate limit reached')
  await expect(page.getByRole('button', { name: 'Assess change' })).toBeEnabled()
  await page.getByRole('link', { name: 'Map', exact: true }).click()
  await expect(page.getByRole('region', { name: 'Import map' })).toBeVisible()
})

test('unavailable service still lists the changed files and what is missing', async ({ page }) => {
  const unavailable: ImpactResponse = { ...impact, mode: 'unavailable', decision: null, facts: { ...impact.facts, partial: true, totalChangedFiles: 3, warnings: ['2 changed files are not listed.'] }, policy: { ...impact.policy, reasons: ['The comparison is incomplete.', 'The change could not be scored.'] }, error: { code: 'LAYA_UNAVAILABLE', message: 'Laya is temporarily unavailable.' } }
  await page.route('**/api/change-impact', (route) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(unavailable) }))
  await openImpact(page)
  await page.getByLabel('Head branch or commit').fill('feature')
  await page.getByRole('button', { name: 'Assess change' }).click()
  await expect(page.getByText('Assessment unavailable')).toBeVisible()
  await expect(page.getByRole('alert')).toContainText('Laya is temporarily unavailable')
  await expect(page.getByText('The comparison is incomplete.')).toBeVisible()
  await expect(page.getByText('2 changed files are not listed.')).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Changed files 1 of 3' })).toBeVisible()
})

test('live mode requires consent and an access token, and keeps the token out of the body and link', async ({ page }) => {
  let request: unknown
  let authorization: string | undefined
  await page.route('**/api/change-impact', async (route) => {
    request = route.request().postDataJSON()
    authorization = route.request().headers().authorization
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ...impact, mode: 'live', decision: { ...decision, model: 'typed-decisions' } }) })
  })
  await openImpact(page)
  await page.getByLabel('Head branch or commit').fill('feature')
  await page.getByLabel('Use the live Laya model').check()
  await page.getByRole('button', { name: 'Assess change' }).click()
  await page.getByLabel('Access token', { exact: true }).fill('test-operator-token')
  await page.getByRole('button', { name: 'Assess change' }).click()
  expect(request).toBeUndefined()
  await page.getByLabel(/I agree to send this comparison/).check()
  await page.getByRole('button', { name: 'Assess change' }).click()
  await expect(page.getByRole('heading', { name: 'Human review recommended' })).toBeVisible()
  await expect(page.getByText('Simulated assessment')).toHaveCount(0)
  expect(authorization).toBe('Bearer test-operator-token')
  expect(request).toEqual({ repository: 'sample/project', baseRef: 'main', headRef: 'feature', mode: 'live', consent: true })
  expect(page.url()).not.toContain('test-operator-token')
})

test('empty comparisons remain readable on a phone', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.route('**/api/change-impact', (route) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ...impact, facts: { ...impact.facts, files: [], totalChangedFiles: 0 } }) }))
  await openImpact(page)
  await page.getByLabel('Head branch or commit').fill('main')
  await page.getByRole('button', { name: 'Assess change' }).click()
  await expect(page.getByText(/Nothing changed from main/)).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)
  await page.locator('.impact-output').screenshot({ path: test.info().outputPath('change-impact-phone.png') })
  await page.getByLabel('Base branch or commit').fill('feature')
  await expect(page.getByText(/Nothing changed from main/)).toHaveCount(0)
})
