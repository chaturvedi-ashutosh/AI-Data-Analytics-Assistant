import { asyncHandler } from '../middleware/asyncHandler.js'
import { checkDatabaseConnection } from '../db/pool.js'
import { getGeminiStatus } from '../services/geminiService.js'

export const getHealth = asyncHandler(async (_request, response) => {
  const database = await checkDatabaseConnection().then(() => 'ok', () => 'unavailable')
  const gemini = getGeminiStatus()
  const healthy = database === 'ok' && gemini !== 'unavailable'
  const payload = {
    status: healthy ? 'ok' : 'degraded',
    services: { api: 'ok', database, gemini },
    timestamp: new Date().toISOString(),
  }

  if (database !== 'ok') payload.message = 'Database is unavailable or DATABASE_URL is not configured.'
  else if (gemini === 'unavailable') {
    payload.message = 'Gemini is unavailable. Check the backend key and recent Gemini requests.'
  }

  response.status(healthy ? 200 : 503).json(payload)
})
