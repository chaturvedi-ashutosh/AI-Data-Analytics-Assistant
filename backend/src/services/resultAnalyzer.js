import { buildVisualization, numericValue } from './visualizationService.js'

const number = new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 })
const label = (value) => String(value).replace(/_/g, ' ')

function quantile(values, fraction) {
  const position = (values.length - 1) * fraction
  const lower = Math.floor(position)
  return values[lower] + (values[Math.ceil(position)] - values[lower]) * (position - lower)
}

export function analyzeResults({ question, sql, rows, columnMetadata = [], truncated = false, visualization }) {
  const chart = visualization || buildVisualization({ question, rows, columnMetadata, truncated })
  const { type, xAxis, yAxis, percentage } = chart
  const measure = label(yAxis)
  const format = (value) => number.format(value) + (percentage ? '%' : '')
  const observations = []
  const values = (chart.data || []).flatMap((row) => {
    const value = numericValue(row[yAxis])
    return value === null ? [] : [{ label: String(row[xAxis] ?? ''), value }]
  })

  if (!rows?.length) {
    observations.push('The query returned no rows for the requested filters.')
  } else if (type === 'kpi') {
    const subject = xAxis && chart.label != null ? ` for ${chart.label}` : ''
    observations.push(`The ${measure}${subject} is ${format(chart.value)}.`)
  } else if (type === 'line' && values.length > 1) {
    const first = values[0]
    const last = values.at(-1)
    const difference = last.value - first.value
    if (difference === 0) {
      observations.push(`The ${measure} was unchanged at ${format(first.value)} between ${first.label} and ${last.label}.`)
    } else {
      const direction = difference > 0 ? 'increased' : 'decreased'
      const change = percentage
        ? `${number.format(Math.abs(difference))} percentage points`
        : first.value > 0 ? `${(100 * Math.abs(difference) / first.value).toFixed(1)}%` : format(Math.abs(difference))
      observations.push(`The ${measure} ${direction} by ${change} from ${format(first.value)} in ${first.label} to ${format(last.value)} in ${last.label}.`)
    }
  } else if ((type === 'bar' || type === 'pie') && values.length) {
    const ranked = [...values].sort((a, b) => b.value - a.value)
    const highest = ranked[0]
    const lowest = ranked.at(-1)
    if (ranked.length === 1) {
      observations.push(`The ${measure} for ${highest.label} is ${format(highest.value)}.`)
    } else if (highest.value === lowest.value) {
      observations.push(`All ${ranked.length} returned groups have the same ${measure} (${format(highest.value)}).`)
    } else {
      const top = ranked.filter(({ value }) => value === highest.value)
      observations.push(top.length === 1
        ? `Among the returned rows, ${highest.label} has the highest ${measure} (${format(highest.value)}).`
        : `${top.length} returned groups tie for the highest ${measure} (${format(highest.value)}).`)
      const bottom = ranked.filter(({ value }) => value === lowest.value)
      observations.push(bottom.length === 1
        ? `${lowest.label} has the lowest ${measure} (${format(lowest.value)}).`
        : `${bottom.length} returned groups tie for the lowest ${measure} (${format(lowest.value)}).`)
    }

    if (ranked.length >= 4 && type === 'bar') {
      const sorted = ranked.map(({ value }) => value).reverse()
      const q1 = quantile(sorted, 0.25)
      const q3 = quantile(sorted, 0.75)
      const spread = q3 - q1
      const outliers = ranked.filter(({ value }) => value < q1 - 1.5 * spread || value > q3 + 1.5 * spread)
      if (outliers.length) {
        const examples = outliers.slice(0, 3).map((item) => `${item.label} (${format(item.value)})`).join(', ')
        observations.push(`Potential outlier${outliers.length === 1 ? '' : 's'} among the returned rows: ${examples}.`)
      }
    }
  }

  if (!observations.length) observations.push(`The query returned ${rows.length} ${rows.length === 1 ? 'row' : 'rows'}. Review the table for details.`)
  if (truncated) observations.push('The result set was capped; these observations describe only the returned rows.')
  return { insight: observations.join(' '), observations, question, sql }
}
