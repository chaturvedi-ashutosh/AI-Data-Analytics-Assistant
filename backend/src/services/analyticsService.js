import { generateSqlForQuestion } from './sqlGenerationService.js'
import { validateSql } from './sqlValidator.js'
import { executeAnalyticsQuery } from './queryService.js'
import { analyzeResults } from './resultAnalyzer.js'
import { buildVisualization } from './visualizationService.js'
import { getReferencedTurns } from './promptService.js'

export async function analyzeQuestion(question, {
  conversationContext = null,
  generator = generateSqlForQuestion,
  queryExecutor = executeAnalyticsQuery,
} = {}) {
  let options = { conversationContext }
  let priorClarification
  for (const isRetry of [false, true]) {
    const generated = await generator(question, options)
    if (generated.status === 'clarification_needed') {
      // Some model drafts describe the SQL they would write without asking for missing information.
      const explanation = generated.explanation || ''
      const describesQuery = /\b(?:join|group|filter|aggregate|count|sum)\b/i.test(explanation)
      const hasReferencedSql = Array.isArray(conversationContext) &&
        getReferencedTurns(conversationContext, question).some(({ sql }) => sql)
      const unavailable = /\b(unavailable|not (?:available|provided|present|supported)|does not (?:contain|include|exist))\b/i.test(explanation)
      if (!isRetry && conversationContext?.length && !unavailable && describesQuery &&
          (hasReferencedSql || !explanation.includes('?'))) {
        priorClarification = { question, sql: null, explanation, status: generated.status }
        options = {
          conversationContext,
          schemaContext: generated.schemaContext,
          validationFeedback: {
            reason: 'The previous response described how to answer this follow-up but contained no SQL or question for the user. If the supplied schema supports the plan, write the SQL and set clarificationNeeded to false.',
            repairHint: 'Write a new SELECT against the live tables. Add the requested dimension through the listed foreign keys and retain the earlier metric and filters. Apply a row limit only if requested.',
            requireSql: hasReferencedSql,
          },
        }
        continue
      }
      return { question, sql: null, explanation: generated.explanation, status: generated.status }
    }

    let validatedQuery
    let execution
    try {
      validatedQuery = validateSql(generated.sql, generated.schemaContext)
      execution = await queryExecutor(validatedQuery)
    } catch (error) {
      const rejected = error.code === 'SQL_VALIDATION_FAILED'
      if (isRetry || (!rejected && !error.sqlRepairHint)) {
        if (priorClarification && (rejected || error.sqlRepairHint)) return priorClarification
        if (rejected) return { status: 'rejected', reason: error.message }
        throw error
      }
      options = {
        conversationContext,
        schemaContext: generated.schemaContext,
        validationFeedback: {
          sql: generated.sql,
          reason: rejected ? error.message : error.sqlRepairHint,
          repairHint: /JOIN must match/i.test(error.message)
            ? 'Use only the listed foreign keys. For percentages, use a window aggregate over the grouped totals.'
            : null,
        },
      }
      continue
    }

    const resultContext = { question, ...execution }
    const visualization = buildVisualization(resultContext)
    const { insight, observations } = analyzeResults({
      ...resultContext, sql: validatedQuery.sql, visualization,
    })

    return {
      question,
      sql: validatedQuery.sql,
      explanation: generated.explanation,
      ...execution,
      insight,
      observations,
      visualization,
      status: 'success',
    }
  }
}
