import { useEffect, useState } from 'react'
import { ArrowUpRight, Clock3, MessageSquareText, Pencil, Pin, Search, Trash2 } from 'lucide-react'
import { Link } from 'react-router-dom'
import PageFrame from '../components/layout/PageFrame.jsx'
import RenameChatDialog from '../components/RenameChatDialog.jsx'
import { Button, Card, EmptyState, IconButton, Input } from '../components/ui/index.js'
import { clearChats, loadChats, toggleChatPin } from '../lib/chats.js'

function formatDate(value) {
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? 'Date unavailable' : date.toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })
}

export default function HistoryPage() {
  const [items, setItems] = useState([])
  const [loading, setLoading] = useState(true)
  const [search, setSearch] = useState('')
  const [showPinned, setShowPinned] = useState(false)
  const [renaming, setRenaming] = useState(null)
  const [error, setError] = useState('')
  const normalizedSearch = search.trim().toLocaleLowerCase()
  const filtered = items.filter((item) =>
    (!showPinned || item.pinned) && (!normalizedSearch || item.title.toLocaleLowerCase().includes(normalizedSearch) ||
      item.turns.some(({ question }) => question.toLocaleLowerCase().includes(normalizedSearch))),
  )

  useEffect(() => {
    let active = true
    loadChats()
      .then((chats) => { if (active) setItems(chats) })
      .catch(() => { if (active) setError('Could not load chat history in this browser.') })
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [])

  function updateList(id, changes) {
    setItems((current) => current.map((entry) => entry.id === id ? { ...entry, ...changes } : entry))
    setError('')
  }

  async function togglePin(id) {
    try {
      const pinned = await toggleChatPin(id)
      updateList(id, { pinned })
    } catch {
      setError('Could not update this chat in history.')
    }
  }

  async function clearHistory() {
    if (!window.confirm('Clear all saved chats from this browser?')) return
    try {
      await clearChats()
      setItems([])
      setError('')
    } catch {
      setError('Could not clear chat history in this browser.')
    }
  }

  return (
    <PageFrame title="Chat history" description="Open a saved conversation to revisit its results or ask a follow-up.">
      <Card className="overflow-hidden">
        <div className="flex flex-col gap-4 border-b border-line p-4 sm:flex-row sm:items-end sm:justify-between sm:p-5">
          <div className="w-full max-w-xl">
            <Input label="Search chats" type="search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search chat names and questions" />
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button variant={showPinned ? 'primary' : 'secondary'} size="sm" aria-pressed={showPinned} onClick={() => setShowPinned((value) => !value)}><Pin size={13} aria-hidden="true" />{showPinned ? 'Pinned only' : 'All chats'}</Button>
            <Button variant="ghost" size="sm" disabled={!items.length} onClick={clearHistory}><Trash2 size={13} aria-hidden="true" />Clear history</Button>
          </div>
        </div>

        {error && <p className="mx-4 mt-4 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800 dark:border-rose-900/70 dark:bg-rose-950/40 dark:text-rose-200 sm:mx-5" role="alert">{error}</p>}
        {loading ? (
          <p className="p-5 text-sm text-muted" role="status">Loading chats…</p>
        ) : !items.length ? (
          <EmptyState className="min-h-64" icon={Clock3} title="No saved chats" description="Send your first question in Workspace to start a chat." action={<Link className="button button-primary" to="/"><MessageSquareText size={15} aria-hidden="true" />Go to Workspace</Link>} />
        ) : filtered.length ? (
          <ul className="divide-y divide-line" aria-label="Saved chats">
            {filtered.map((item) => (
              <li className="flex flex-col gap-3 p-4 transition-colors hover:bg-surface-raised/60 sm:flex-row sm:items-center sm:justify-between sm:px-5" key={item.id}>
                <Link className="group flex min-w-0 flex-1 items-center gap-3 rounded-lg" to={`/?chat=${encodeURIComponent(item.id)}`}>
                  <span className="panel-icon"><MessageSquareText size={17} aria-hidden="true" /></span>
                  <span className="min-w-0">
                    <span className="block wrap-anywhere text-sm font-semibold leading-6 text-ink group-hover:text-accent">{item.title}<ArrowUpRight size={13} className="ml-1.5 inline text-subtle" aria-hidden="true" /></span>
                    <span className="mt-1 block text-[11px] text-muted">
                      {item.turns.length} {item.turns.length === 1 ? 'question' : 'questions'} · <time dateTime={item.updatedAt}>{formatDate(item.updatedAt)}</time>
                    </span>
                  </span>
                </Link>
                <div className="flex shrink-0 items-center gap-2">
                  <IconButton label={`Rename chat: ${item.title}`} title="Rename chat" onClick={() => setRenaming(item)}><Pencil size={15} aria-hidden="true" /></IconButton>
                  <IconButton label={`${item.pinned ? 'Unpin' : 'Pin'} chat: ${item.title}`} title={item.pinned ? 'Unpin chat' : 'Pin chat'} aria-pressed={Boolean(item.pinned)} onClick={() => togglePin(item.id)}>
                    <Pin size={15} aria-hidden="true" className={item.pinned ? 'fill-current text-accent' : ''} />
                  </IconButton>
                </div>
              </li>
            ))}
          </ul>
        ) : (
          <EmptyState className="min-h-64" icon={Search} title={showPinned && !normalizedSearch ? 'No pinned chats' : 'No matching chats'} description={normalizedSearch ? 'Try a different search phrase.' : 'Pin a chat to keep it easy to find.'} />
        )}
        <footer className="border-t border-line px-4 py-3 text-[11px] text-subtle sm:px-5">{items.length} saved {items.length === 1 ? 'chat' : 'chats'} · Stored in this browser</footer>
      </Card>
      {renaming && <RenameChatDialog chat={renaming} onRenamed={(title) => updateList(renaming.id, { title })} onClose={() => setRenaming(null)} />}
    </PageFrame>
  )
}
