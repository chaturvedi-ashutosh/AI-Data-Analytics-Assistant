import { useState } from 'react'
import { Button, Input, Modal } from './ui/index.js'
import { renameChat } from '../lib/chats.js'

export default function RenameChatDialog({ chat, onRenamed, onClose }) {
  const [name, setName] = useState(chat.title)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  async function submit(event) {
    event.preventDefault()
    const title = name.trim()
    if (!title || saving) return
    setSaving(true)
    try {
      await renameChat(chat.id, title)
      onRenamed(title)
      onClose()
    } catch {
      setError('Could not save the chat name in this browser.')
      setSaving(false)
    }
  }

  return (
    <Modal open onClose={onClose} title="Rename chat">
      <form onSubmit={submit} className="space-y-4">
        <Input label="Chat name" autoFocus required maxLength={80} value={name} onChange={(event) => setName(event.target.value)} error={error} />
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={onClose}>Cancel</Button>
          <Button type="submit" disabled={saving || !name.trim()}>Save name</Button>
        </div>
      </form>
    </Modal>
  )
}
