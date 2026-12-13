import { GoogleGenAI } from '@google/genai'
import { config } from '../config/env.js'
import { buildMessages, sqlResponseFormat } from './promptService.js'
import { parseModelResponse } from './responseParser.js'

const gemini = config.geminiApiKey && new GoogleGenAI({
  apiKey: config.geminiApiKey,
  vertexai: false,
  httpOptions: { retryOptions: { attempts: 1 } },
})

let geminiStatus = gemini ? 'unknown' : 'unavailable'

export function getGeminiStatus() {
  return geminiStatus
}

function geminiError(status, publicMessage) {
  return Object.assign(new Error(publicMessage), { status, publicMessage })
}

export async function requestGeminiCompletion(question, schemaContext, {
  client = gemini,
  conversationContext = null,
  validationFeedback = null,
} = {}) {
  if (!client) {
    throw geminiError(503, 'Gemini is unavailable. Set GEMINI_API_KEY in the backend environment.')
  }

  const promptContext = conversationContext?.map(({ turn, question, sql, clarification }) => ({
    turn, question, sql, clarification,
  }))
  const [system, user] = buildMessages(question, schemaContext, promptContext, validationFeedback)
  const signal = AbortSignal.timeout(config.geminiTimeoutMs)
  let response
  try {
    response = await client.models.generateContent({
      model: config.geminiModel,
      contents: user.content,
      config: {
        systemInstruction: validationFeedback?.requireSql
          ? `${system.content}\nFor this repair, supply nonempty SQL and set clarificationNeeded to false.`
          : system.content,
        responseMimeType: 'application/json',
        responseJsonSchema: sqlResponseFormat,
        abortSignal: signal,
      },
    })
    geminiStatus = 'ok'
  } catch (error) {
    geminiStatus = 'unavailable'
    // SDK errors can contain request details. Keep them out of application logs.
    if (error.status === 429) {
      throw geminiError(429, 'Gemini quota is exhausted. Check your AI Studio quota or try again later.')
    }
    if ([400, 401, 403, 404].includes(error.status)) {
      throw geminiError(503, 'Gemini rejected the request. Check the backend API key, model name, and Free Tier access.')
    }
    if (signal.aborted || error.name === 'AbortError' || error.status === 504) {
      throw geminiError(504, 'Gemini did not respond in time. Try again.')
    }
    throw geminiError(503, 'Gemini is unavailable. Try again later.')
  }

  const finishReason = response.candidates?.[0]?.finishReason
  if (response.promptFeedback?.blockReason || (finishReason && finishReason !== 'STOP')) {
    throw geminiError(502, 'Gemini did not return a complete answer. Rephrase your question and try again.')
  }
  const raw = response.text
  try {
    const parsed = parseModelResponse(raw)
    if (validationFeedback?.requireSql && parsed.status !== 'generated') {
      throw new Error('Repair requires SQL.')
    }
  } catch {
    throw geminiError(502, 'Gemini returned an invalid analytics response. Rephrase your question and try again.')
  }
  return raw
}
