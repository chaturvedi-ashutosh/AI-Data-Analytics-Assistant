import { Router } from 'express'
import { z } from 'zod'
import { analyzeQuestion } from '../controllers/analytics.controller.js'
import { validateRequest } from '../middleware/validateRequest.js'

const router = Router()
const requestSchema = z.object({
  question: z.string().trim().min(3).max(1000),
  conversationId: z.string().uuid().optional(),
  history: z.array(z.object({
    turn: z.number().int().positive().optional(),
    question: z.string().trim().min(1).max(1000),
    sql: z.string().max(12000).optional(),
    clarification: z.string().max(1000).optional(),
    answer: z.string().max(600).optional(),
  }).strict()).max(100).optional(),
}).strict()

router.post('/', validateRequest({ body: requestSchema }), analyzeQuestion)

export default router
