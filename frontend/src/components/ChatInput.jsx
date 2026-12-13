import { ArrowUp, Ban } from 'lucide-react'

export default function ChatInput({ value, onChange, onSubmit, onCancel, loading, placeholder }) {
  return (
    <form className="rounded-xl border border-line bg-surface p-2 shadow-panel transition focus-within:border-accent focus-within:ring-4 focus-within:ring-accent/10" onSubmit={onSubmit}>
      <label className="sr-only" htmlFor="analytics-question">Ask an analytics question</label>
      <textarea
        className="block min-h-16 w-full resize-y border-0 bg-transparent px-2.5 py-2 text-sm leading-6 text-ink outline-none placeholder:text-subtle focus-visible:outline-none"
        rows={2}
        id="analytics-question"
        onChange={(event) => onChange(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
            event.preventDefault()
            onSubmit(event)
          }
        }}
        placeholder={placeholder || 'How did revenue change this year?'}
        value={value}
        disabled={loading}
      />
      <div className="flex items-center justify-between gap-2 border-t border-line px-1 pt-2">
        <span className="text-[11px] text-subtle"><kbd className="font-sans">Enter</kbd> to send</span>
        {loading
          ? <button className="inline-flex items-center gap-2 rounded-xl border border-rose-200 px-4 py-2.5 text-xs font-semibold text-rose-700 transition hover:bg-rose-50 dark:border-rose-900 dark:text-rose-300 dark:hover:bg-rose-950/50" onClick={onCancel} type="button"><Ban size={14} aria-hidden="true" /> Cancel</button>
          : <button className="button button-primary button-sm inline-flex gap-2" disabled={!value.trim()} type="submit">Ask <ArrowUp size={15} aria-hidden="true" /></button>}
      </div>
    </form>
  )
}
