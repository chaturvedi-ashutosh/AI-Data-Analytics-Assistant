import { loadQueryHistory } from './storage.js'

const TITLE_LIMIT = 80
let connection

export function createChatId() {
  if (window.crypto.randomUUID) return window.crypto.randomUUID()
  const bytes = window.crypto.getRandomValues(new Uint8Array(16))
  bytes[6] = (bytes[6] & 15) | 64
  bytes[8] = (bytes[8] & 63) | 128
  const hex = [...bytes].map((byte) => byte.toString(16).padStart(2, '0')).join('')
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`
}

export function defaultChatTitle(question) {
  const title = question.trim().replace(/\s+/g, ' ')
  return title.length <= TITLE_LIMIT ? title : title.slice(0, TITLE_LIMIT - 1).trimEnd() + '…'
}

function importLegacyHistory(store) {
  const chats = new Map()
  const entries = loadQueryHistory().sort((a, b) => String(a.createdAt || '').localeCompare(String(b.createdAt || '')))
  for (const entry of entries) {
    const key = entry.conversationId || entry.id
    const createdAt = entry.createdAt || new Date().toISOString()
    const chat = chats.get(key) || {
      id: createChatId(), title: defaultChatTitle(entry.question), turns: [], pinned: false,
    }
    chat.pinned ||= Boolean(entry.pinned)
    chat.updatedAt = createdAt
    chat.turns.push({ id: entry.id, question: entry.question, createdAt, imported: true })
    chats.set(key, chat)
  }
  for (const chat of chats.values()) store.put(chat)
}

function openDatabase() {
  if (!connection) {
    connection = new Promise((resolve, reject) => {
      const request = window.indexedDB.open('asklytics-chats', 1)
      request.onupgradeneeded = () => importLegacyHistory(request.result.createObjectStore('chats', { keyPath: 'id' }))
      request.onsuccess = () => {
        const database = request.result
        database.onversionchange = () => {
          database.close()
          connection = null
        }
        resolve(database)
      }
      request.onerror = () => reject(request.error)
    }).catch((error) => {
      connection = null
      throw error
    })
  }
  return connection
}

async function transact(mode, operation) {
  const database = await openDatabase()
  return new Promise((resolve, reject) => {
    const transaction = database.transaction('chats', mode)
    const request = operation(transaction.objectStore('chats'))
    transaction.oncomplete = () => resolve(request.result)
    transaction.onabort = () => reject(transaction.error)
  })
}

function updateChat(id, update) {
  return transact('readwrite', (store) => {
    const request = store.get(id)
    request.onsuccess = () => {
      const next = update(request.result)
      if (next) store.put(next)
    }
    return request
  })
}

export function loadChat(id) {
  return transact('readonly', (store) => store.get(id))
}

export async function loadChats() {
  const chats = await transact('readonly', (store) => store.getAll())
  return chats.map((chat) => ({
    ...chat,
    turns: chat.turns.map(({ question }) => ({ question })),
  })).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
}

export function appendChatTurn(id, turn) {
  return updateChat(id, (chat) => ({
    id,
    title: defaultChatTitle(turn.question),
    pinned: false,
    ...chat,
    updatedAt: turn.createdAt,
    turns: [...(chat?.turns || []), turn],
  }))
}

export function saveChatResult(id, turnId, result) {
  return updateChat(id, (chat) => chat && {
    ...chat,
    turns: chat.turns.map((turn) => turn.id === turnId ? { ...turn, result } : turn),
  })
}

export async function renameChat(id, title) {
  const previous = await updateChat(id, (chat) => chat && { ...chat, title })
  if (!previous) throw new Error('This chat is no longer in history.')
}

export async function toggleChatPin(id) {
  const previous = await updateChat(id, (chat) => chat && { ...chat, pinned: !chat.pinned })
  return previous && !previous.pinned
}

export function clearChats() {
  return transact('readwrite', (store) => store.clear())
}

export function buildChatHistory(turns, currentQuestion) {
  const encoder = new TextEncoder()
  const numbered = /\b(?:turn|question|query)\s+(\d+)\b/i.exec(currentQuestion)
  const requested = numbered ? Number(numbered[1]) - 1 : -1
  const indices = new Set([
    requested,
    ...turns.slice(-4).map((_, index, recent) => turns.length - recent.length + index),
    0, 1, 2,
    ...turns.map((_, index) => index).reverse(),
  ])
  let remaining = 24000
  const selected = []
  for (const index of indices) {
    if (selected.length >= 100) break
    const previous = turns[index]
    if (!previous || (!previous.result && !previous.imported) || previous.result?.status === 'rejected') continue
    const { question, result } = previous
    const entry = {
      turn: index + 1,
      question: question.slice(0, 1000),
      ...(result?.sql && { sql: result.sql.slice(0, index >= turns.length - 4 || index < 3 || index === requested ? 1800 : 600) }),
      ...(result?.status === 'clarification_needed' && { clarification: result.explanation.slice(0, 1000) }),
      ...(result?.insight && { answer: result.insight.slice(0, 400) }),
    }
    const length = encoder.encode(JSON.stringify(entry)).length + 1
    if (length <= remaining) {
      selected.push(entry)
      remaining -= length
    }
  }
  return selected.sort((a, b) => a.turn - b.turn)
}
