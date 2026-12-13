import { useState } from 'react'
import { ArrowRight, BarChart3, Clock3, PinOff, Table2, Trash2 } from 'lucide-react'
import { Link } from 'react-router-dom'
import ChartCard from '../components/ui/ChartCard.jsx'
import DataTable from '../components/ui/DataTable.jsx'
import EmptyState from '../components/ui/EmptyState.jsx'
import InsightCard from '../components/InsightCard.jsx'
import SqlBlock from '../components/ui/SqlBlock.jsx'
import { Button, IconButton } from '../components/ui/index.js'
import { loadDashboardPins, saveDashboardPins } from '../lib/storage.js'

function formatPinnedDate(value) {
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? '' : date.toLocaleDateString([], { dateStyle: 'medium' })
}

export default function DashboardPage() {
  const [items, setItems] = useState(loadDashboardPins)
  const [error, setError] = useState('')

  function updatePins(next) {
    if (!saveDashboardPins(next)) {
      setError('Could not update your dashboard in this browser.')
      return
    }
    setItems(next)
    setError('')
  }

  function clearPins() {
    if (window.confirm('Remove all saved results from this dashboard?')) updatePins([])
  }

  return (
    <div className="page-frame space-y-5">
      <section className="analysis-hero">
        <div className="relative max-w-xl">
          <h2 className="analysis-heading">Saved analyses</h2>
          <p className="mt-2 text-sm leading-6 text-violet-100/85">Revisit the charts, findings, and SQL you pinned from Workspace.</p>
          <Link className="button hero-action mt-5" to="/">Open Workspace <ArrowRight size={15} aria-hidden="true" /></Link>
        </div>
      </section>

      {error && <p className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800 dark:border-rose-900/70 dark:bg-rose-950/40 dark:text-rose-200" role="alert">{error}</p>}
      {items.length ? (
        <section aria-label="Pinned results">
          <header className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm text-muted"><span className="font-semibold text-ink">{items.length} pinned {items.length === 1 ? 'result' : 'results'}</span> · Saved in this browser</p>
            <Button variant="ghost" size="sm" onClick={clearPins}><Trash2 size={14} aria-hidden="true" />Clear board</Button>
          </header>
          <div className="grid items-start gap-5 min-[1080px]:grid-cols-2">
            {items.map((item) => {
              const saved = formatPinnedDate(item.pinnedAt)
              const showChart = item.visualization && item.visualization.type !== 'table'
              return (
                <article className="surface-card min-w-0 overflow-hidden" key={item.id}>
                  <header className="flex items-start justify-between gap-4 border-b border-line p-4 sm:p-5">
                    <div className="min-w-0">
                      <h3 className="break-words font-display text-base font-bold leading-6 text-ink">{item.question}</h3>
                      <p className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted">
                        {saved && <><Clock3 size={13} aria-hidden="true" />{saved}<span aria-hidden="true">·</span></>}
                        {item.rows.length} {item.rows.length === 1 ? 'row' : 'rows'}{item.truncated ? ' · capped' : ''}
                      </p>
                    </div>
                    <IconButton className="shrink-0" label={`Remove pinned result: ${item.question}`} title="Remove from dashboard" onClick={() => updatePins(items.filter(({ id }) => id !== item.id))}><PinOff size={15} aria-hidden="true" /></IconButton>
                  </header>
                  <div className="space-y-4 p-4 sm:p-5">
                    {showChart && <ChartCard title="Saved chart" visualization={item.visualization} className="saved-chart" />}
                    <InsightCard insight={item.insight} observations={item.observations} />
                    <details className="rounded-xl border border-line">
                      <summary className="cursor-pointer rounded-xl px-4 py-3 text-xs font-semibold text-ink">
                        <span className="ml-2 inline-flex items-center gap-2"><Table2 size={14} className="text-accent" aria-hidden="true" />View saved rows and SQL</span>
                      </summary>
                      <div className="space-y-4 border-t border-line p-3 sm:p-4">
                        <DataTable columns={item.columns} rows={item.rows} truncated={item.truncated} />
                        {item.sql && <SqlBlock sql={item.sql} />}
                      </div>
                    </details>
                  </div>
                </article>
              )
            })}
          </div>
        </section>
      ) : (
        <div className="surface-card p-4 sm:p-5">
          <div className="result-placeholder grid min-h-72 place-items-center rounded-2xl border border-dashed border-line">
            <EmptyState icon={BarChart3} title="No pinned results yet" description="Run a question in Workspace, then choose Pin result to save it here." />
          </div>
        </div>
      )}
    </div>
  )
}
