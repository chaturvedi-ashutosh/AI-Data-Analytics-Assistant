import { Ollama } from 'ollama'
import { config } from '../config/env.js'
import { buildMessages, sqlResponseFormat } from './promptService.js'

const ollama = new Ollama({
  host: config.ollamaHost,
  // The SDK's non-streaming chat method does not forward a request signal to fetch.
  fetch: (url, options) => fetch(url, { ...options, signal: AbortSignal.timeout(config.ollamaTimeoutMs) }),
})

export async function requestCompletion(question, schemaContext, { client = ollama, conversationContext = null, validationFeedback = null } = {}) {
  const format = validationFeedback?.requireSql
    ? { ...sqlResponseFormat, properties: {
        ...sqlResponseFormat.properties,
        sql: { type: 'string', minLength: 1 },
        clarificationNeeded: { type: 'boolean', const: false },
      } }
    : sqlResponseFormat
  try {
    const response = await client.chat({
      model: config.ollamaModel,
      messages: buildMessages(question, schemaContext, conversationContext, validationFeedback),
      format,
      stream: false,
      options: { temperature: config.ollamaTemperature, num_ctx: config.ollamaNumCtx },
    })
    return response.message?.content || ''
  } catch (error) {
    const timeout = error.name === 'TimeoutError' || error.name === 'AbortError'
    throw Object.assign(new Error(timeout ? 'Ollama request timed out' : 'Could not connect to Ollama; confirm it is running and the configured model is available'), {
      status: 503,
      publicMessage: timeout
        ? 'The local Ollama model timed out. Try again or increase OLLAMA_TIMEOUT_MS.'
        : 'Could not connect to Ollama. Confirm the service is running and OLLAMA_MODEL is available.',
      cause: error,
    })
  }
}
