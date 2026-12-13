import { useEffect, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { ArrowUpRight, ChartNoAxesColumnIncreasing, Database, Layers3, Package, Pencil, Plus, ShieldCheck, Sparkles, TrendingUp } from 'lucide-react'
import { analyzeQuestion, getSchema } from '../services/analyticsApi.js'
import ChatInput from '../components/ChatInput.jsx'
import ChatMessage from '../components/ui/ChatMessage.jsx'
import ErrorMessage from '../components/ErrorMessage.jsx'
import LoadingIndicator from '../components/LoadingIndicator.jsx'
import RenameChatDialog from '../components/RenameChatDialog.jsx'
import ResultsPanel from '../components/ResultsPanel.jsx'
import { consumePendingNavigation, loadDashboardPins, saveDashboardPins } from '../lib/storage.js'
import { appendChatTurn, buildChatHistory, createChatId, defaultChatTitle, loadChat, saveChatResult } from '../lib/chats.js'

const ACTIVE_CHAT_KEY = 'asklytics-active-chat'
const FEEDBACK_STORAGE_KEY = 'asklytics-answer-feedback'

function formatTime(value) {
  return new Date(value).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })
}

function defaultResultTab(result) {
  return result?.visualization?.type === 'table' ? 'table' : 'chart'
}

function readFeedback() {
  try {
    const saved = JSON.parse(window.localStorage.getItem(FEEDBACK_STORAGE_KEY) || '{}')
    return saved && typeof saved === 'object' && !Array.isArray(saved)
      ? Object.fromEntries(Object.entries(saved).filter(([, value]) => value === 'up' || value === 'down'))
      : {}
  } catch {
    return {}
  }
}

const starterQuestionTemplates = [
  { title: 'Monthly revenue', question: 'Show monthly revenue', tables: ['orders'], icon: TrendingUp },
  { title: 'Top products', question: 'Which products generated the most revenue?', tables: ['products', 'order_items'], icon: Package },
  { title: 'Order status', question: 'Compare order counts by status', tables: ['orders'], icon: Layers3 },
  { title: 'Orders by region', question: 'Compare order counts by customer region', tables: ['orders', 'customers', 'regions'], icon: ChartNoAxesColumnIncreasing },
]

export default function WorkspacePage() {
  const [params, setParams] = useSearchParams()
  const [draftId] = useState(() => {
    try { return window.sessionStorage.getItem(ACTIVE_CHAT_KEY) || createChatId() }
    catch { return createChatId() }
  })
  const conversationId = params.get('chat') || draftId
  const [loaded, setLoaded] = useState(null)

  useEffect(() => {
    if (!params.has('chat')) setParams({ chat: conversationId }, { replace: true })
  }, [params, conversationId, setParams])

  useEffect(() => {
    let active = true
    try { window.sessionStorage.setItem(ACTIVE_CHAT_KEY, conversationId) } catch { /* The URL still identifies the chat. */ }
    loadChat(conversationId)
      .then((chat) => { if (active) setLoaded({ conversationId, chat }) })
      .catch(() => { if (active) setLoaded({ conversationId, error: 'Saved chats could not be loaded in this browser.' }) })
    return () => { active = false }
  }, [conversationId])

  if (loaded?.conversationId !== conversationId) {
    return <div className="page-frame"><LoadingIndicator /></div>
  }
  return (
    <ConversationWorkspace
      key={conversationId}
      conversationId={conversationId}
      savedChat={loaded.chat}
      loadError={loaded.error}
      onNewChat={() => setParams({ chat: createChatId() })}
    />
  )
}

function ConversationWorkspace({ conversationId, savedChat, loadError, onNewChat }) {
  const [tables, setTables] = useState([])
  const [schemaLoading, setSchemaLoading] = useState(true)
  const [schemaError, setSchemaError] = useState('')
  const [question, setQuestion] = useState('')
  const [turns, setTurns] = useState(savedChat?.turns || [])
  const [title, setTitle] = useState(savedChat?.title || '')
  const [renaming, setRenaming] = useState(false)
  const [saveError, setSaveError] = useState('')
  const [selectedTurnId, setSelectedTurnId] = useState(() => savedChat?.turns.findLast((turn) => turn.result)?.id)
  const analysis = turns.find(({ id }) => id === selectedTurnId)?.result
  const lastTurn = turns.at(-1)
  const [analysisError, setAnalysisError] = useState('')
  const [loading, setLoading] = useState(false)
  const [dashboardPins, setDashboardPins] = useState(loadDashboardPins)
  const [pinError, setPinError] = useState('')
  const [answerFeedback, setAnswerFeedback] = useState(readFeedback)
  const [resultTab, setResultTab] = useState(() => defaultResultTab(analysis))
  const requestController = useRef(null)
  const threadEndRef = useRef(null)

  useEffect(() => {
    let active = true
    getSchema()
      .then((data) => { if (active) setTables(data.tables || []) })
      .catch((error) => { if (active) setSchemaError(error.message) })
      .finally(() => { if (active) setSchemaLoading(false) })
    return () => { active = false }
  }, [])

  useEffect(() => {
    const pending = consumePendingNavigation()
    if (pending?.type === 'insert' && typeof pending.value === 'string') setQuestion(pending.value)
  }, [])

  useEffect(() => () => {
    requestController.current?.abort()
    requestController.current = null
  }, [])

  useEffect(() => {
    try { window.localStorage.setItem(FEEDBACK_STORAGE_KEY, JSON.stringify(answerFeedback)) } catch { /* Keep feedback available for this session. */ }
  }, [answerFeedback])

  useEffect(() => {
    if (!turns.length) return
    const reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    const thread = threadEndRef.current?.parentElement
    thread?.scrollTo({ top: thread.scrollHeight, behavior: reducedMotion ? 'auto' : 'smooth' })
  }, [turns, loading])

  useEffect(() => {
    function handleShortcuts(event) {
      const modifier = event.ctrlKey || event.metaKey
      if (modifier && !event.shiftKey && event.key.toLowerCase() === 'k') {
        event.preventDefault()
        onNewChat()
      } else if (event.key === '/' && !modifier && !event.altKey && !event.shiftKey) {
        const target = event.target
        const isEditing = target instanceof HTMLElement && (target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName))
        if (!isEditing) {
          event.preventDefault()
          document.getElementById('analytics-question')?.focus()
        }
      } else if (event.key === 'Escape' && requestController.current) {
        cancelRequest()
      }
    }
    window.addEventListener('keydown', handleShortcuts)
    return () => {
      window.removeEventListener('keydown', handleShortcuts)
    }
  }, [onNewChat])

  function togglePinnedAnalysis() {
    if (analysis?.status !== 'success') return
    const existing = dashboardPins.find((item) => item.question === analysis.question && item.sql === analysis.sql)
    if (!existing && dashboardPins.length >= 20) {
      setPinError('The dashboard can hold up to 20 saved results. Remove one before pinning another.')
      return
    }
    const next = existing
      ? dashboardPins.filter((item) => item.id !== existing.id)
      : [{
          id: createChatId(), question: analysis.question || lastTurn?.question, sql: analysis.sql,
          columns: analysis.columns || [], columnMetadata: analysis.columnMetadata || [],
          rows: analysis.rows || [], insight: analysis.insight || '', observations: analysis.observations,
          visualization: analysis.visualization || null,
          truncated: Boolean(analysis.truncated), executionTime: analysis.executionTime, pinnedAt: new Date().toISOString(),
        }, ...dashboardPins]
    if (!saveDashboardPins(next)) {
      setPinError('The result could not be saved in this browser. Free some local storage space and try again.')
      return
    }
    setDashboardPins(next)
    setPinError('')
  }

  function cancelRequest() {
    if (!requestController.current) return
    requestController.current.abort()
    requestController.current = null
    setLoading(false)
    setAnalysisError('Request cancelled. You can retry this question. Work already started by the backend may continue.')
  }

  async function submitQuestion(event, overrideQuestion = '', { retry = false } = {}) {
    event?.preventDefault()
    const currentQuestion = (overrideQuestion || question).trim()
    if (!currentQuestion || requestController.current) return

    const turn = retry ? lastTurn : { id: createChatId(), question: currentQuestion, createdAt: new Date().toISOString() }
    const priorTurns = retry ? turns.slice(0, -1) : turns
    if (!retry) {
      setTurns((current) => [...current, turn])
      setTitle((current) => current || defaultChatTitle(turn.question))
    }
    setSelectedTurnId(turn.id)
    setQuestion('')
    setAnalysisError('')
    setPinError('')
    const controller = new AbortController()
    requestController.current = controller
    setLoading(true)

    function finish(result) {
      const savedResult = { ...result, answeredAt: new Date().toISOString() }
      setTurns((current) => current.map((item) => item.id === turn.id ? { ...item, result: savedResult } : item))
      setResultTab(defaultResultTab(result))
      void saveChatResult(conversationId, turn.id, savedResult)
        .catch(() => setSaveError('This answer could not be saved in your chat history.'))
    }

    try {
      if (!retry) {
        await appendChatTurn(conversationId, turn)
          .catch(() => setSaveError('This question could not be saved in your chat history.'))
      }
      if (requestController.current !== controller) return
      const result = await analyzeQuestion(currentQuestion, conversationId, {
        signal: controller.signal,
        history: buildChatHistory(priorTurns, currentQuestion),
      })
      if (requestController.current === controller) finish(result)
    } catch (error) {
      if (requestController.current !== controller) return
      if (error.payload?.status === 'rejected') {
        finish({ status: 'rejected', message: 'I could not safely answer that question with the available data. Try a specific table, metric, or time period.' })
      } else {
        setAnalysisError(error.message || 'Something went wrong. Please try again.')
      }
    } finally {
      if (requestController.current === controller) {
        requestController.current = null
        setLoading(false)
      }
    }
  }

  function selectResult(turn) {
    setSelectedTurnId(turn.id)
    setResultTab(defaultResultTab(turn.result))
    setPinError('')
  }

  function toggleAnswerFeedback(answerId, rating) {
    setAnswerFeedback((current) => {
      const next = { ...current }
      if (next[answerId] === rating) delete next[answerId]
      else next[answerId] = rating
      return next
    })
  }

  const availableTables = new Set(tables.map((table) => table.name))
  const starterQuestions = starterQuestionTemplates.filter(({ tables: requiredTables }) => requiredTables.every((table) => availableTables.has(table)))

  return (
    <div className="page-frame space-y-5">
      <section className="analysis-hero">
        <div className="relative max-w-xl">
          <h2 className="analysis-heading">Ask your data anything.</h2>
          <p className="mt-2 max-w-md text-sm leading-6 text-violet-100/85">Ask a question in plain language and explore the answer with charts, insights, and SQL.</p>
          <div className="mt-5 flex flex-wrap items-center gap-x-5 gap-y-2 text-xs font-medium text-violet-100">
            <span className="inline-flex items-center gap-2"><ShieldCheck size={15} aria-hidden="true" /> Read-only queries</span>
            {tables.length > 0 && <span className="inline-flex items-center gap-2"><Database size={14} aria-hidden="true" /> {tables.length} tables available</span>}
          </div>
        </div>
      </section>

      {(loadError || saveError) && <ErrorMessage message={saveError || loadError} />}
      {schemaError && <ErrorMessage message={`Schema could not be loaded: ${schemaError}`} />}

      <div className="grid items-stretch gap-5 min-[1080px]:grid-cols-[minmax(340px,4fr)_minmax(0,6fr)]">
        <section className="surface-card flex min-w-0 flex-col overflow-hidden" aria-label="Ask your data">
          <header className="flex items-center justify-between gap-3 border-b border-line px-4 py-4 sm:px-5">
            <div className="flex min-w-0 items-center gap-3">
              <span className="panel-icon"><Sparkles size={18} aria-hidden="true" /></span>
              <h3 className="panel-title wrap-anywhere">{title || 'New conversation'}</h3>
            </div>
            <div className="flex shrink-0 items-center gap-2">
              {title && <button className="icon-button" type="button" onClick={() => setRenaming(true)} aria-label="Rename chat" title="Rename chat"><Pencil size={14} aria-hidden="true" /></button>}
              <button className="button button-secondary button-sm" onClick={onNewChat} type="button"><Plus size={14} aria-hidden="true" />New chat</button>
            </div>
          </header>
          <div className="max-h-[min(54dvh,440px)] min-h-56 flex-1 space-y-4 overflow-y-auto overscroll-contain bg-canvas/60 p-4 sm:p-5" role="log" aria-label="Conversation" aria-relevant="additions" aria-live="polite">
            {!turns.length && <div className="flex min-h-48 flex-col justify-center py-2">
                <h4 className="font-display text-lg font-bold tracking-tight text-ink">Start with a question</h4>
                <p className="mt-1 text-sm leading-6 text-muted">Choose an example or write your own below.</p>
                {schemaLoading ? <p className="mt-2 text-xs text-muted" role="status">Loading examples from your schema...</p> : starterQuestions.length ? (
                  <div className="mt-4 grid grid-cols-2 gap-2.5">
                    {starterQuestions.map(({ title, question: example, icon: Icon }) => (
                      <button className="starter-question group" key={title} onClick={() => submitQuestion(null, example)} type="button">
                        <span className="flex w-full items-center justify-between gap-2 text-accent"><Icon size={17} aria-hidden="true" /><ArrowUpRight className="text-subtle transition group-hover:text-accent" size={14} aria-hidden="true" /></span>
                        {title}
                      </button>
                    ))}
                  </div>
                ) : <p className="mt-2 rounded-lg border border-dashed border-line px-3 py-2 text-xs text-muted" role="status">{schemaError ? 'Examples are unavailable because the schema could not be loaded.' : 'No matching example tables were found.'}</p>}
            </div>}
            {turns.map((turn) => {
              const result = turn.result
              const answerId = `${turn.id}:answer`
              return (
                <div className="space-y-3" key={turn.id}>
                  <ChatMessage role="user" text={turn.question} time={formatTime(turn.createdAt)} />
                  {result && <ChatMessage
                    id={answerId}
                    role="assistant"
                    text={result.insight || result.explanation || result.message || 'Your analysis is ready.'}
                    time={result.answeredAt && formatTime(result.answeredAt)}
                    feedback={answerFeedback[answerId]}
                    onFeedback={toggleAnswerFeedback}
                    onViewResult={result.status === 'success' ? () => selectResult(turn) : undefined}
                    resultSelected={selectedTurnId === turn.id}
                    resultDisabled={loading}
                  />}
                </div>
              )
            })}
            {loading && <LoadingIndicator />}
            <div ref={threadEndRef} aria-hidden="true" />
          </div>
          <div className="border-t border-line bg-surface p-4 sm:p-5">
            <ErrorMessage message={analysisError} onDismiss={() => setAnalysisError('')} onRetry={lastTurn && !lastTurn.result ? () => submitQuestion(null, lastTurn.question, { retry: true }) : undefined} />
            {!analysisError && !loading && lastTurn && !lastTurn.result && <button className="button button-secondary button-sm mb-3" type="button" onClick={() => submitQuestion(null, lastTurn.question, { retry: true })}>{lastTurn.imported ? 'Rerun last saved question' : 'Run last unanswered question'}</button>}
            <div className={analysisError ? 'mt-3' : ''}><ChatInput value={question} onChange={setQuestion} onSubmit={submitQuestion} onCancel={cancelRequest} loading={loading} placeholder={lastTurn?.result?.status === 'clarification_needed' ? 'Answer the clarification above...' : undefined} /></div>
          </div>
        </section>

          <ResultsPanel
            analysis={analysis}
            loading={loading}
            activeTab={resultTab}
            onTabChange={setResultTab}
            onFollowUp={(value) => {
              setQuestion(value)
              document.getElementById('analytics-question')?.focus()
            }}
            onPinResult={togglePinnedAnalysis}
            isPinned={Boolean(analysis && dashboardPins.some((item) => item.question === analysis.question && item.sql === analysis.sql))}
            pinError={pinError}
          />
      </div>
      {renaming && <RenameChatDialog chat={{ id: conversationId, title }} onRenamed={setTitle} onClose={() => setRenaming(false)} />}
    </div>
  )
}
