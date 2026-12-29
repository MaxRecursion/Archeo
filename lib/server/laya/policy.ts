import type { ChangeFacts, Decision, ImpactResponse } from '../../../src/lib/validation/changeImpact.js'

export const POLICY_VERSION = 'laya-review-policy-v1'

export function pathSignals(path: string): string[] {
  const signals: string[] = []
  if (/(?:^|[/_.-])(auth|authn|authz|authentication|authorization|oauth|login|permissions?|session|secrets?|credentials?|password|crypto|security|validation|middleware)(?:[/_.-]|$)/i.test(path)) signals.push('security-boundary-path')
  if (/(?:^|\/)(api|routes?|contracts?)(?:\/|\.)|openapi|swagger/i.test(path)) signals.push('api-contract-path')
  if (/(?:^|\/)(migrations?|schema|models?|prisma)(?:\/|\.)|\.sql$/i.test(path)) signals.push('data-model-path')
  if (/(?:^|\/)(package(?:-lock)?\.json|pnpm-lock\.yaml|yarn\.lock|requirements[^/]*|Cargo\.(?:toml|lock)|go\.(?:mod|sum))$/i.test(path)) signals.push('dependency-manifest')
  if (/(?:^|\/)(docs?|tests?|__tests__)(?:\/|$)|(?:\.test|\.spec)\.|\.(?:md|mdx|rst|txt)$/i.test(path)) signals.push('test-or-documentation-path')
  if (/(?:^|\/)(vite\.config|tsconfig|eslint|\.github|scripts?)(?:[/_.-]|$)/i.test(path)) signals.push('maintenance-path')
  return signals
}

export function applyChangeImpactPolicy(facts: ChangeFacts, decision: Decision | null): ImpactResponse['policy'] {
  const reasons: string[] = []
  let uncertain = facts.partial || facts.files.length === 0
  if (facts.partial) reasons.push('The comparison is incomplete.')
  if (facts.files.length === 0) reasons.push('None of the changed files could be assessed.')
  if (facts.files.some((file) => [...pathSignals(file.path), ...file.signals].includes('security-boundary-path'))) reasons.push('A changed file looks security-related, based on its path.')
  if (!decision) {
    uncertain = true
    reasons.push('The change could not be scored.')
  } else {
    const { classification, impact, review } = decision.answers
    if (impact.score >= 2.5) reasons.push('The impact score is 2.5 or higher.')
    if (review.noul >= 0.6) reasons.push('The likelihood of needing review is 60% or higher.')
    if (classification.choice === 'security_sensitive_change') reasons.push('The change was classified as security-sensitive.')
    if (classification.confidence < 0.6 || impact.confidence < 0.6 || (review.noul > 0.35 && review.noul < 0.65) || classification.choice === 'other_or_unclear') {
      uncertain = true
      reasons.push('The scores are not clear-cut.')
    }
    if ((review.noul < 0.35 && impact.score >= 2.5) || (review.noul >= 0.65 && impact.score < 1)) {
      uncertain = true
      reasons.push('The impact score and the likelihood of needing review disagree.')
    }
  }
  if (decision && decision.model !== 'deterministic-demo-v1') { uncertain = true; reasons.push('Laya is experimental, so a person must review every change it assesses, whatever the scores.') }
  const reviewRequired = reasons.length > 0
  if (!reviewRequired) reasons.push('No review threshold was reached. This does not mean the change is safe to merge.')
  return { reviewRequired, reasons, uncertain }
}
