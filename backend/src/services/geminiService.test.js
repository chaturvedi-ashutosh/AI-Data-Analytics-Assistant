import assert from 'node:assert/strict'
import test from 'node:test'
import { requestGeminiCompletion } from './geminiService.js'

const structuredSql = JSON.stringify({
  sql: 'SELECT COUNT(*) FROM orders',
  explanation: 'Counts all orders.',
  clarificationNeeded: false,
})
const clientWith = (generateContent) => ({ models: { generateContent } })

test('sends structured instructions and follow-up SQL to Gemini without prior result insights', async () => {
  const priorSql = "SELECT COUNT(*) FROM orders WHERE status = 'cancelled'"
  const response = await requestGeminiCompletion('Break that down by region.', {}, {
    conversationContext: [{ question: 'How many orders were cancelled?', sql: priorSql, answer: 'PRIVATE_RESULT_SUMMARY' }],
    client: clientWith(async (request) => {
      assert.match(request.config.systemInstruction, /PostgreSQL/)
      assert.equal(request.config.responseMimeType, 'application/json')
      assert.deepEqual(request.config.responseJsonSchema.required, ['sql', 'explanation', 'clarificationNeeded'])
      assert.ok(request.contents.includes(priorSql))
      assert.ok(!request.contents.includes('PRIVATE_RESULT_SUMMARY'))
      return { text: structuredSql, candidates: [{ finishReason: 'STOP' }] }
    }),
  })
  assert.equal(response, structuredSql)
})

test('reports Gemini quota without retaining the original SDK error', async () => {
  await assert.rejects(requestGeminiCompletion('Count orders.', {}, {
    client: clientWith(async () => {
      throw Object.assign(new Error('PRIVATE_PROVIDER_DETAILS'), { status: 429 })
    }),
  }), (error) => {
    assert.equal(error.status, 429)
    assert.match(error.publicMessage, /quota/)
    assert.equal(error.cause, undefined)
    assert.ok(!error.message.includes('PRIVATE_PROVIDER_DETAILS'))
    return true
  })
})

test('rejects a clarification returned for a repair requiring SQL', async () => {
  await assert.rejects(requestGeminiCompletion('Break that down by region.', {}, {
    validationFeedback: { requireSql: true },
    client: clientWith(async () => ({
      text: JSON.stringify({ sql: null, explanation: 'Which region?', clarificationNeeded: true }),
    })),
  }), { status: 502 })
})
