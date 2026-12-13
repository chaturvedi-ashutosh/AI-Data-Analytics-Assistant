import { Lightbulb } from 'lucide-react'

export default function InsightCard({ insight, observations, explanation }) {
  const findings = Array.isArray(observations) && observations.length ? observations : insight ? [insight] : []
  if (!findings.length) return null
  return (
    <section className="insight-card" aria-label="Analysis insight">
      <div className="flex items-center gap-3">
        <span className="panel-icon"><Lightbulb size={17} aria-hidden="true" /></span>
        <h4 className="panel-title">Key insight</h4>
      </div>
      <p className="mt-3 break-words text-sm font-semibold leading-6 text-ink">{findings[0]}</p>
      {findings.length > 1 && (
        <ul className="mt-2 list-disc space-y-1.5 pl-4 text-sm leading-6 text-muted">
          {findings.slice(1).map((finding, index) => <li className="break-words marker:text-accent" key={index}>{finding}</li>)}
        </ul>
      )}
      {explanation && <p className="mt-4 border-t border-accent-line pt-3 text-xs leading-5 text-muted">{explanation}</p>}
    </section>
  )
}
