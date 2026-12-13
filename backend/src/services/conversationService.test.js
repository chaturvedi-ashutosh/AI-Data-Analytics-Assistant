import test from 'node:test'
import assert from 'node:assert/strict'
import { getConversationContext, saveConversationTurn } from './conversationService.js'

test('preserves chronological context and isolates new chats', () => {
  const id = 'f83a16cb-3925-40d9-97f6-0ace935e3fb9'
  saveConversationTurn(id, { question: 'Show monthly revenue', sql: 'SELECT month, SUM(total_amount) AS revenue FROM orders GROUP BY month' })
  saveConversationTurn(id, { question: 'Now compare it with last year' })
  assert.deepEqual(getConversationContext(id), [
    { question: 'Show monthly revenue', sql: 'SELECT month, SUM(total_amount) AS revenue FROM orders GROUP BY month' },
    { question: 'Now compare it with last year' },
  ])
  assert.deepEqual(getConversationContext('another-chat'), [])
})

test('keeps the pending question and the clarification the user is answering', () => {
  const id = 'clarification-flow'
  saveConversationTurn(id, { question: 'Show revenue', sql: 'SELECT SUM(total_amount) FROM orders' })
  saveConversationTurn(id, { question: 'Break that down by location', clarification: 'Do you mean customer region?' })
  const context = getConversationContext(id)
  assert.equal(context.at(-1).question, 'Break that down by location')
  assert.equal(context.at(-1).clarification, 'Do you mean customer region?')
  assert.equal(context[0].question, 'Show revenue')
})
