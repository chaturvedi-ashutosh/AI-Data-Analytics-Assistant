const DATE_TYPES = new Set([1082, 1114, 1184])
const NUMERIC_TYPES = new Set([20, 21, 23, 26, 700, 701, 1700])
const PERCENTAGE = /percent|(?:^|_)pct(?:_|$)/i
const SHARE = /share|proportion/i
const normalizeWords = (text) => (text.toLowerCase().match(/[a-z]+/g) || [])
  .map((word) => word.replace(/^(order|count|customer|product|unit)s$/, '$1'))

export function numericValue(value) {
  if (typeof value === 'number' && Number.isFinite(value)) return value
  if (typeof value === 'string' && value.trim() && Number.isFinite(Number(value))) return Number(value)
  return null
}

function timeValue(value) {
  if (value instanceof Date) return value.getTime()
  const label = String(value ?? '')
  if (/^\d{4}$/.test(label)) return Date.parse(label + '-01-01')
  return /^\d{4}-\d{2}(?:$|-\d{2})/.test(label) ? Date.parse(label) : NaN
}

export function isPieCompatible({ data, yAxis, percentage }) {
  if (data.length < 2 || data.length > 8) return false
  const values = data.map((row) => numericValue(row[yAxis]))
  if (values.some((value) => value === null || value < 0)) return false
  const sum = values.reduce((total, value) => total + value, 0)
  return sum > 0 && (!percentage || Math.abs(sum - 100) <= 0.1)
}

export function buildVisualization({ question = '', rows = [], columns, columnMetadata = [], truncated = false }) {
  const names = columns?.length ? columns : Object.keys(rows[0] || {})
  const table = { type: 'table', title: 'Query results', xAxis: null, yAxis: null, data: rows }
  if (!rows.length || /\b(details?|detailed|records?|all rows|list (?:each|every))\b/i.test(question)) return table

  const types = new Map(columnMetadata.map(({ name, dataTypeId }) => [name, dataTypeId]))
  const date = names.find((name) => DATE_TYPES.has(types.get(name)) || (
    /(?:^|_)(date|day|week|month|year|period)(?:_|$)/i.test(name) &&
    rows.some((row) => Number.isFinite(timeValue(row[name])))
  ))
  const identifier = (name) => /^(id|.*_id|.*_key|.*_code|.*_rank|rank)$/i.test(name)
  const numeric = (name) => types.has(name)
    ? NUMERIC_TYPES.has(types.get(name))
    : rows.some((row) => numericValue(row[name]) !== null)
  const metrics = names.filter((name) => name !== date && !identifier(name) && numeric(name) &&
    rows.some((row) => numericValue(row[name]) !== null))
  const category = names.find((name) => name !== date && !identifier(name) && !numeric(name))
  const composition = /\b(share|composition|proportion|percentage of (?:the )?total)\b/i.test(question)
  const questionWords = normalizeWords(question)
  const phrase = ` ${questionWords.join(' ')} `
  const words = new Set(questionWords)
  const shareMetric = (name) => PERCENTAGE.test(name) || SHARE.test(name)
  const yAxis = (composition && metrics.find(shareMetric))
    || metrics.find((name) => !shareMetric(name) && name.includes('_') &&
      phrase.includes(` ${normalizeWords(name).join(' ')} `))
    || metrics.find((name) => !shareMetric(name) && name.split('_').some((word) =>
      /^(revenue|sales|orders?|customers?|quantity|units?|count|amount|average)$/.test(word) && words.has(word)))
    || metrics.find((name) => !shareMetric(name)) || metrics[0]
  if (!yAxis) return table

  const xAxis = date || category || null
  const percentage = PERCENTAGE.test(yAxis)
  if (rows.length === 1 && metrics.length === 1) {
    return {
      type: 'kpi', title: question || yAxis, label: xAxis ? rows[0][xAxis] : yAxis,
      xAxis, yAxis, percentage, value: numericValue(rows[0][yAxis]), data: rows,
    }
  }
  // Repeated labels indicate a second grouping that a single series cannot represent.
  if (!xAxis || new Set(rows.map((row) => String(row[xAxis]))).size !== rows.length) return table

  const data = rows.map((row) => ({
    [xAxis]: row[xAxis],
    [yAxis]: numericValue(row[yAxis]),
  })).filter((row) => row[xAxis] != null && (!date || Number.isFinite(timeValue(row[xAxis]))))
  if (!data.some((row) => row[yAxis] !== null)) return table

  if (date) data.sort((a, b) => timeValue(a[xAxis]) - timeValue(b[xAxis]))
  const canUsePie = !date && !truncated && !/\b(top|bottom|first|last)\s+\d+\b/i.test(question) &&
    data.length === rows.length && isPieCompatible({ data, yAxis, percentage })
  const type = date ? 'line' : composition && canUsePie ? 'pie' : 'bar'
  return { type, title: question || yAxis, xAxis, yAxis, percentage, canUsePie, data }
}
