import { Fragment } from 'react'
import { AlertTriangle, ExternalLink } from 'lucide-react'
import { useShowAll } from '@/components/ui/show-all'
import { CATEGORY_LABELS, IMPACT_LEVELS, type ChangeCategory, type Decision, type ImpactResponse } from '@/lib/validation/changeImpact'

const percent = new Intl.NumberFormat('en', { style: 'percent', maximumFractionDigits: 1 })
const flagLabels: Record<string, string> = {
  'security-boundary-path': 'Security', 'api-contract-path': 'API', 'data-model-path': 'Data model',
  'dependency-manifest': 'Dependencies', 'test-or-documentation-path': 'Tests or docs', 'maintenance-path': 'Build or tooling',
}
const refName = (ref: string, sha: string) => ref.toLowerCase() === sha ? sha.slice(0, 7) : `${ref} (${sha.slice(0, 7)})`

export function ImpactResult({ result }: { result: ImpactResponse }) {
  const { facts, policy, mode, decision } = result
  const { visible, toggle } = useShowAll(facts.files, 15, 'files')
  const versions = `${refName(facts.baseRef, facts.baseSha)} to ${refName(facts.headRef, facts.headSha)}`
  if (facts.totalChangedFiles === 0) return <p className="impact-empty">Nothing changed from {versions}. Choose a different base or head.</p>

  return <article className="impact-result">
    <header>
      <h2>{policy.reviewRequired ? 'Human review recommended' : 'No review trigger found'}</h2>
      {mode === 'mock' && <span className="badge badge-warning">Simulated assessment</span>}
      {mode === 'unavailable' && <span className="badge badge-error">Assessment unavailable</span>}
    </header>
    {result.error && <p className="impact-error" role="alert"><AlertTriangle size={14} />{result.error.message}</p>}
    <ul className="impact-reasons">{policy.reasons.map((reason) => <li key={reason}>{reason}</li>)}</ul>
    {decision && <dl className="impact-scores">
      <div><dt>Type of change</dt><dd>{CATEGORY_LABELS[decision.answers.classification.choice]}</dd></div>
      <div><dt>Impact, from 0 (localized) to 4 (critical)</dt><dd>{decision.answers.impact.score.toFixed(2)}</dd></div>
      <div><dt>Likelihood of needing review</dt><dd>{percent.format(decision.answers.review.noul)}</dd></div>
    </dl>}
    <section className="impact-files">
      <h3>Changed files <span>{facts.files.length < facts.totalChangedFiles ? `${facts.files.length} of ${facts.totalChangedFiles}` : facts.totalChangedFiles}</span>
        <a className="text-link" href={`https://github.com/${facts.repository.owner}/${facts.repository.name}/compare/${facts.baseSha}...${facts.headSha}`} target="_blank" rel="noreferrer">View {versions} on GitHub<ExternalLink size={12} aria-hidden="true" /></a>
      </h3>
      {facts.warnings.map((warning) => <p className="impact-note" key={warning}>{warning}</p>)}
      {visible.length > 0 && <div className="table-scroll" tabIndex={0} role="region" aria-label="Changed files"><table>
        <thead><tr><th scope="col">File</th><th scope="col">Status</th><th scope="col" className="number">Lines</th><th scope="col">Flags</th></tr></thead>
        <tbody>{visible.map((file) => <tr key={file.path}><th scope="row"><code>{file.path.split('/').map((part, index) => <Fragment key={index}>{index > 0 && <>/<wbr /></>}{part}</Fragment>)}</code></th><td className="status">{file.status}</td><td className="number">+{file.additions} −{file.deletions}</td><td>{file.signals.map((signal) => flagLabels[signal] ?? signal.replaceAll('-', ' ')).join(', ')}</td></tr>)}</tbody>
      </table></div>}
      {toggle}
    </section>
    {decision && <ScoreDetails decision={decision} simulated={mode === 'mock'} />}
  </article>
}

function ScoreDetails({ decision, simulated }: { decision: Decision; simulated: boolean }) {
  const { classification, impact } = decision.answers
  const types = (Object.entries(classification.probabilities) as [ChangeCategory, number][]).sort((a, b) => b[1] - a[1])
  return <details className="impact-details">
    <summary>How the scores break down</summary>
    <p>{simulated ? 'These values are simulated from file paths to show what a live assessment contains.' : 'The impact score is the average level, weighted by probability. Review thresholds have not been calibrated for this model.'}</p>
    <div className="impact-tables">
      <table><thead><tr><th scope="col">Impact level</th><th scope="col" className="number">Probability</th></tr></thead><tbody>{IMPACT_LEVELS.map((level, index) => <tr key={level}><th scope="row">{index}. {level}</th><td className="number">{percent.format(impact.probabilities[String(index) as keyof typeof impact.probabilities])}</td></tr>)}</tbody></table>
      <table><thead><tr><th scope="col">Type of change</th><th scope="col" className="number">Probability</th></tr></thead><tbody>{types.map(([type, probability]) => <tr key={type}><th scope="row">{CATEGORY_LABELS[type]}</th><td className="number">{percent.format(probability)}</td></tr>)}</tbody></table>
    </div>
    {!simulated && <p>Concentration is {percent.format(classification.confidence)} for the type and {percent.format(impact.confidence)} for the impact. It shows how focused each answer is, and does not measure the chance of being right. Model: <code>{decision.model}</code>{decision.usage.input_tokens !== null && `, ${decision.usage.input_tokens} input tokens`}{decision.usage.output_tokens !== null && `, ${decision.usage.output_tokens} output tokens`}.</p>}
  </details>
}
