import type { ChangeFacts } from '../../../src/lib/validation/changeImpact.js'
import { pathSignals } from '../laya/policy.js'
import { GitHubClient } from '../github/client.js'
import { SafeError } from '../security/errors.js'
import { parseRepository, validateBranch, validateRepositoryPath } from '../security/validation.js'

export const MAX_CHANGED_FILES = 60
const EXCLUDED = /(^|\/)(node_modules|dist|build|coverage|vendor|\.git)(\/|$)|(^|\/)(\.env(?:\..*)?|[^/]*\.(?:pem|key|p12|pfx))$|(?:package-lock\.json|pnpm-lock\.yaml|yarn\.lock)$|\.min\.[cm]?js$|\.map$/i

export function normalizeComparison(raw: Record<string, unknown>, identity: { owner: string; repository: string }, baseRef: string, headRef: string, baseSha: string, headSha: string): ChangeFacts {
  if (!Array.isArray(raw.files) || typeof raw.status !== 'string') throw new SafeError('GITHUB_UNAVAILABLE', 'GitHub returned an incomplete comparison. Try again shortly.', 502)
  const warnings = ['Flags come from file paths only. File contents, dependencies and runtime behavior are not checked.']
  let partial = raw.files.length >= 300 || raw.files.length > MAX_CHANGED_FILES || raw.status === 'diverged' || raw.status === 'behind'
  if (raw.files.length >= 300) warnings.push('GitHub lists at most 300 changed files, so there may be more.')
  if (raw.status === 'diverged' || raw.status === 'behind') warnings.push('The base has commits that the head does not, so GitHub compares the head with their common ancestor.')
  const files: ChangeFacts['files'] = []
  for (const row of raw.files as unknown[]) {
    if (!row || typeof row !== 'object') { partial = true; continue }
    const file = row as Record<string, unknown>
    const path = file.filename
    if (typeof path !== 'string' || !validateRepositoryPath(path) || path.length > 300 || EXCLUDED.test(path)) { partial = true; continue }
    if (files.length >= MAX_CHANGED_FILES) { partial = true; continue }
    if (typeof file.status !== 'string' || !['added', 'removed', 'modified', 'renamed', 'copied', 'changed', 'unchanged'].includes(file.status)) { partial = true; continue }
    if (![file.additions, file.deletions].every((n) => typeof n === 'number' && Number.isInteger(n) && n >= 0 && n <= 10_000_000)) { partial = true; continue }
    const signals = pathSignals(path)
    if (file.status === 'renamed') {
      // A rename can conceal a previous security-sensitive path. Never infer safety from the new path alone.
      partial = true
      if (typeof file.previous_filename === 'string' && validateRepositoryPath(file.previous_filename)) signals.push(...pathSignals(file.previous_filename))
    }
    files.push({ path, status: file.status, additions: file.additions as number, deletions: file.deletions as number, signals: [...new Set(signals)] })
  }
  files.sort((a, b) => a.path.localeCompare(b.path))
  const omitted = raw.files.length - files.length
  if (omitted > 0) warnings.push(`${omitted} changed ${omitted === 1 ? 'file is' : 'files are'} not listed. Lockfiles, build output, secrets and anything past the first ${MAX_CHANGED_FILES} files are left out.`)
  if (files.some((file) => file.status === 'renamed')) warnings.push('Some files were renamed, so check their earlier paths too.')
  if (raw.files.length === 0) warnings.push('There are no changed files between these versions.')
  return { repository: { owner: identity.owner, name: identity.repository }, baseRef, headRef, baseSha, headSha, files, totalChangedFiles: raw.files.length, partial, warnings }
}

export async function collectChangeFacts(repository: string, baseRef: string, headRef: string): Promise<ChangeFacts> {
  const identity = { ...parseRepository(repository), branch: validateBranch(headRef) }
  validateBranch(baseRef)
  const client = new GitHubClient(Date.now() + 14_000)
  const repo = await client.repository(identity)
  if (repo.private) throw new SafeError('UNSUPPORTED_REPOSITORY', 'Only public repositories can be analyzed.', 403)
  const [baseSha, headSha] = await Promise.all([client.commit(identity, baseRef), client.commit(identity, headRef)])
  const raw = await client.compare(identity, baseSha, headSha)
  return normalizeComparison(raw, identity, baseRef, headRef, baseSha, headSha)
}
