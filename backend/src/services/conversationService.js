const MAX_CONVERSATIONS = 200
const MAX_TURNS = 100
const TTL_MS = 30 * 60 * 1000
const conversations = new Map()

function pruneExpired(now = Date.now()) {
  for (const [id, state] of conversations) {
    if (now - state.updatedAt > TTL_MS) conversations.delete(id)
  }
  while (conversations.size > MAX_CONVERSATIONS) {
    conversations.delete(conversations.keys().next().value)
  }
}

export function getConversationContext(id) {
  if (!id) return []
  pruneExpired()
  const state = conversations.get(id)
  if (!state) return []
  state.updatedAt = Date.now()
  conversations.delete(id)
  conversations.set(id, state)
  return state.turns
}

export function saveConversationTurn(id, { question, sql, clarification, answer }) {
  if (!id) return
  const turns = getConversationContext(id)
  conversations.set(id, {
    turns: [...turns, {
      question: question.slice(0, 1000),
      ...(sql && { sql: sql.slice(0, 12000) }),
      ...(clarification && { clarification: clarification.slice(0, 1000) }),
      ...(answer && { answer: answer.slice(0, 600) }),
    }].slice(-MAX_TURNS),
    updatedAt: Date.now(),
  })
  pruneExpired()
}

