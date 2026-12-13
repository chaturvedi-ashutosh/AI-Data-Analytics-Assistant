import { useEffect, useId, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Download, Expand, Minimize2 } from 'lucide-react'
import {
  Bar, BarChart, CartesianGrid, Cell, Legend, Line, LineChart,
  Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis,
} from 'recharts'
import { loadUiPreferences } from '../lib/storage.js'

const COLORS = ['var(--chart-1)', 'var(--chart-2)', 'var(--chart-3)', 'var(--chart-4)', 'var(--chart-5)']
const number = new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 })
const compact = new Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: 1 })
const month = new Intl.DateTimeFormat('en-US', { month: 'short', year: 'numeric', timeZone: 'UTC' })

function fieldLabel(value) {
  return String(value || '').replace(/_/g, ' ').replace(/^./, (char) => char.toUpperCase())
}

function axisLabel(value) {
  const label = String(value)
  if (/^\d{4}-(?:0[1-9]|1[0-2])$/.test(label)) return month.format(new Date(label + '-01T00:00:00Z'))
  if (/^\d{4}-\d{2}-\d{2}T/.test(label)) return label.slice(0, 10)
  return label
}

function availableChartTypes(visualization) {
  if (!visualization || ['table', 'kpi'].includes(visualization.type)) return []
  const data = visualization.data || []
  const values = data.map((row) => row[visualization.yAxis])
  const sum = values.reduce((total, value) => total + Number(value), 0)
  const percentage = visualization.percentage ?? /percent|_pct\b/i.test(visualization.yAxis)
  const legacyPie = data.length >= 2 && data.length <= 8 && sum > 0 &&
    values.every((value) => value != null && Number.isFinite(Number(value)) && Number(value) >= 0) &&
    (!percentage || Math.abs(sum - 100) <= 0.1)
  return visualization.type === 'line'
    ? ['line', 'bar']
    : ['bar', ...((visualization.canUsePie ?? legacyPie) ? ['pie'] : [])]
}

function preferredChartType(visualization) {
  if (!visualization) return undefined
  const preference = loadUiPreferences().defaultChartType
  const supported = availableChartTypes(visualization)
  if (supported.includes(preference)) return preference
  return supported.includes(visualization.type) ? visualization.type : supported[0] || visualization.type
}

function ChartTooltip({ active, payload, label, metric, percentage }) {
  if (!active || !payload?.length) return null
  return <div className="chart-tooltip"><p className="mb-1 font-medium text-muted">{axisLabel(label ?? payload[0].name)}</p>{payload.map((item) => <p className="flex items-baseline gap-3 text-ink" key={item.dataKey}><span>{metric}</span><strong className="tabular-nums">{number.format(Number(item.value))}{percentage ? '%' : ''}</strong></p>)}</div>
}

function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = filename
  document.body.append(anchor)
  anchor.click()
  anchor.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export default function ChartRenderer({ visualization }) {
  const chartDescriptionId = useId()
  const chartRef = useRef(null)
  const dialogRef = useRef(null)
  const expandButtonRef = useRef(null)
  const closeButtonRef = useRef(null)
  const [chartType, setChartType] = useState(() => preferredChartType(visualization))
  const [expanded, setExpanded] = useState(false)
  const [exportError, setExportError] = useState('')
  const axisColor = 'var(--muted)'
  const gridColor = 'var(--line)'

  useEffect(() => {
    setChartType(preferredChartType(visualization))
    setExpanded(false)
    setExportError('')
  }, [visualization])

  useEffect(() => {
    if (!expanded) return undefined
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    closeButtonRef.current?.focus()
    const handleDialogKeys = (event) => {
      if (event.key === 'Escape') {
        setExpanded(false)
        return
      }
      if (event.key !== 'Tab') return
      const focusable = [...(dialogRef.current?.querySelectorAll('button:not(:disabled)') || [])]
      if (!focusable.length) return
      const first = focusable[0]
      const last = focusable.at(-1)
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault()
        last.focus()
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault()
        first.focus()
      }
    }
    window.addEventListener('keydown', handleDialogKeys)
    return () => {
      document.body.style.overflow = previousOverflow
      window.removeEventListener('keydown', handleDialogKeys)
      requestAnimationFrame(() => expandButtonRef.current?.focus())
    }
  }, [expanded])

  if (!visualization) return null
  if (visualization.type === 'table') return null
  const metric = fieldLabel(visualization.yAxis)
  const percentage = visualization.percentage ?? /percent|_pct\b/i.test(visualization.yAxis)
  const formatTick = (value) => compact.format(value) + (percentage ? '%' : '')
  const categoryName = fieldLabel(visualization.xAxis)
  if (visualization.type === 'kpi') {
    return <div className="rounded-2xl border border-accent-line bg-accent-soft p-6 sm:p-8">
      <p className="text-sm font-semibold text-accent">{metric}</p>
      <p className="mt-2 break-words font-display text-4xl font-extrabold tracking-tight text-ink tabular-nums sm:text-5xl">{visualization.value == null ? '—' : number.format(visualization.value)}{visualization.value != null && percentage ? '%' : ''}</p>
      {visualization.xAxis && visualization.label != null && <p className="mt-2 text-sm text-muted">{axisLabel(visualization.label)}</p>}
    </div>
  }

  const data = visualization.data || []
  if (!data.length) return <p className="text-sm text-muted">There is not enough data to draw a chart.</p>
  const chartTypes = availableChartTypes(visualization)
  const horizontal = chartType === 'bar' && visualization.type !== 'line'
  const title = visualization.xAxis ? `${metric} by ${categoryName.toLowerCase()}` : metric
  const tooltip = <ChartTooltip metric={metric} percentage={percentage} />
  const labelWidth = horizontal && data.some((row) => axisLabel(row[visualization.xAxis]).length > 10) ? 106 : 74
  const height = horizontal ? Math.max(250, Math.min(450, 60 + data.length * 30)) : 300

  async function exportPng() {
    setExportError('')
    const svg = chartRef.current?.querySelector('svg')
    if (!svg) {
      setExportError('The chart is still rendering. Try again in a moment.')
      return
    }
    try {
      const bounds = svg.getBoundingClientRect()
      const width = Math.max(1, Math.round(bounds.width))
      const height = Math.max(1, Math.round(bounds.height))
      const clonedSvg = svg.cloneNode(true)
      clonedSvg.setAttribute('xmlns', 'http://www.w3.org/2000/svg')
      clonedSvg.setAttribute('width', String(width))
      clonedSvg.setAttribute('height', String(height))
      const rootStyle = getComputedStyle(document.documentElement)
      for (const name of ['--chart-1', '--chart-2', '--chart-3', '--chart-4', '--chart-5', '--muted', '--line']) {
        clonedSvg.style.setProperty(name, rootStyle.getPropertyValue(name).trim())
      }
      const svgBlob = new Blob([new XMLSerializer().serializeToString(clonedSvg)], { type: 'image/svg+xml;charset=utf-8' })
      const objectUrl = URL.createObjectURL(svgBlob)
      try {
        const image = new Image()
        await new Promise((resolve, reject) => {
          image.onload = resolve
          image.onerror = reject
          image.src = objectUrl
        })
        const scale = 2
        const canvas = document.createElement('canvas')
        canvas.width = width * scale
        const header = 48
        canvas.height = (height + header) * scale
        const context = canvas.getContext('2d')
        if (!context) throw new Error('Canvas export is unavailable in this browser.')
        context.scale(scale, scale)
        context.fillStyle = getComputedStyle(document.documentElement).getPropertyValue('--surface').trim() || '#ffffff'
        context.fillRect(0, 0, width, height + header)
        context.font = '600 16px system-ui'
        context.fillStyle = rootStyle.getPropertyValue('--ink').trim()
        context.fillText(title, 16, 31, width - 32)
        context.drawImage(image, 0, header, width, height)
        const png = await new Promise((resolve, reject) => canvas.toBlob((blob) => blob ? resolve(blob) : reject(new Error('Could not create a PNG file.')), 'image/png'))
        downloadBlob(png, 'asklytics-chart.png')
      } finally {
        URL.revokeObjectURL(objectUrl)
      }
    } catch {
      setExportError('Could not export this chart as PNG in the current browser.')
    }
  }

  const chart = (
    <div className={expanded ? 'chart-expanded fixed inset-0 z-50 flex flex-col p-4 sm:p-7' : 'w-full'} ref={dialogRef} role={expanded ? 'dialog' : undefined} aria-modal={expanded || undefined} aria-label={expanded ? 'Expanded chart' : undefined}>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <div className="mr-auto">
          <p className="font-display text-base font-bold tracking-tight text-ink">{title}</p>
          <p className="mt-0.5 text-xs text-muted">{data.length} {data.length === 1 ? 'data point' : 'data points'}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
        <div className="chart-type-control flex flex-wrap gap-1 rounded-lg p-1" role="group" aria-label="Chart type">
          {chartTypes.map((type) => (
            <button className={`chart-type-button rounded-md px-2.5 py-1.5 text-[11px] font-medium capitalize transition ${chartType === type ? 'chart-type-button-active' : ''}`} key={type} onClick={() => setChartType(type)} aria-pressed={chartType === type} type="button">{type}</button>
          ))}
        </div>
        <div className="flex items-center gap-1.5">
          <button className="button button-secondary button-sm inline-flex gap-1.5" onClick={exportPng} type="button" aria-label="Download chart as PNG"><Download size={13} /><span className="hidden sm:inline">PNG</span></button>
          <button className="button button-secondary button-sm inline-flex gap-1.5" onClick={() => setExpanded((value) => !value)} type="button" aria-label={expanded ? 'Close expanded chart' : 'Expand chart'} aria-expanded={expanded} ref={expanded ? closeButtonRef : expandButtonRef}>{expanded ? <Minimize2 size={13} /> : <Expand size={13} />}</button>
        </div>
        </div>
      </div>
      <div className={`${expanded ? 'min-h-0 flex-1' : ''} w-full min-w-0 rounded-xl border border-line bg-surface py-2`} style={expanded ? undefined : { height }} ref={chartRef} role="img" aria-label={title} aria-describedby={chartDescriptionId}>
        <ResponsiveContainer width="100%" height="100%" minWidth={0}>
          {chartType === 'line' ? (
            <LineChart data={data} margin={{ top: 12, right: 18, bottom: 6, left: 4 }}>
              <CartesianGrid stroke={gridColor} strokeDasharray="3 3" vertical={false} />
              <XAxis dataKey={visualization.xAxis} tick={{ fontSize: 11, fill: axisColor }} tickFormatter={axisLabel} minTickGap={18} tickLine={false} axisLine={{ stroke: gridColor }} />
              <YAxis width={64} tick={{ fontSize: 11, fill: axisColor }} tickFormatter={formatTick} tickLine={false} axisLine={false} />
              <Tooltip content={tooltip} />
              <Line type="linear" dataKey={visualization.yAxis} name={metric} stroke="var(--chart-1)" strokeWidth={2.5} dot={data.length <= 24 ? { r: 3, fill: 'var(--chart-1)' } : false} activeDot={{ r: 5 }} isAnimationActive={false} />
            </LineChart>
          ) : chartType === 'pie' ? (
            <PieChart>
              <Pie data={data} dataKey={visualization.yAxis} nameKey={visualization.xAxis} innerRadius="50%" outerRadius="81%" paddingAngle={2} isAnimationActive={false}>
                {data.map((entry, index) => <Cell fill={COLORS[index % COLORS.length]} stroke="var(--surface)" strokeWidth={2} key={`${entry[visualization.xAxis]}-${index}`} />)}
              </Pie>
              <Tooltip content={tooltip} /><Legend wrapperStyle={{ color: axisColor, fontSize: 11 }} iconType="circle" iconSize={8} />
            </PieChart>
          ) : (
            <BarChart data={data} layout={horizontal ? 'vertical' : 'horizontal'} margin={{ top: 10, right: 20, bottom: 6, left: 6 }}>
              <CartesianGrid stroke={gridColor} strokeDasharray="3 3" vertical={horizontal} horizontal={!horizontal} />
              <XAxis type={horizontal ? 'number' : 'category'} dataKey={horizontal ? undefined : visualization.xAxis} tick={{ fontSize: 11, fill: axisColor }} tickFormatter={horizontal ? formatTick : axisLabel} minTickGap={18} tickLine={false} axisLine={{ stroke: gridColor }} />
              <YAxis type={horizontal ? 'category' : 'number'} dataKey={horizontal ? visualization.xAxis : undefined} width={horizontal ? labelWidth : 64} tick={{ fontSize: 11, fill: axisColor }} tickFormatter={horizontal ? (value) => {
                const label = axisLabel(value)
                const limit = labelWidth > 74 ? 14 : 10
                return label.length > limit ? label.slice(0, limit - 1) + '…' : label
              } : formatTick} tickLine={false} axisLine={false} />
              <Tooltip content={tooltip} cursor={{ fill: 'var(--accent-soft)' }} />
              <Bar dataKey={visualization.yAxis} name={metric} fill="var(--chart-1)" radius={4} maxBarSize={26} isAnimationActive={false} />
            </BarChart>
          )}
        </ResponsiveContainer>
      </div>
      <p className="sr-only" id={chartDescriptionId}>{visualization.title || 'Analytics chart'}. {data.length} data points. Use the Table result view to inspect the underlying values.</p>
      {exportError && <p className="mt-2 text-xs text-rose-600 dark:text-rose-300" role="alert">{exportError}</p>}
    </div>
  )
  return expanded ? createPortal(chart, document.body) : chart
}
