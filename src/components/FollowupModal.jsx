import { useEffect, useState } from 'react'
import { api } from '../api'
import { useApp } from '../App.jsx'
import EmailBox from './EmailBox.jsx'

// Shows a ready-to-copy follow-up email for one application, then records that you sent it.
export default function FollowupModal({ appId, onClose, onDone }) {
  const { toast } = useApp()
  const [email, setEmail] = useState(null)
  useEffect(() => {
    api(`/applications/${appId}/followup-email`).then(setEmail).catch((e) => { toast(e.message, 'err'); onClose() })
  }, [appId])

  const sent = async () => {
    try {
      await api(`/applications/${appId}/followup-sent`, { method: 'POST' })
      toast('Follow-up recorded in your applications sheet')
      onDone?.()
      onClose()
    } catch (e) {
      toast(e.message, 'err')
    }
  }

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="card modal" onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true">
        <div className="card-head">
          <h3>Follow-up email</h3>
          <button className="btn ghost small" onClick={onClose} aria-label="Close">✕</button>
        </div>
        <p className="muted small">Copy this into your email (best: reply in the same thread as your original application), send it, then click “I sent it”.</p>
        {!email ? <p className="muted">Loading…</p> : (
          <EmailBox email={email}>
            {() => (
              <div className="row-end">
                <button className="btn ghost" onClick={onClose}>Cancel</button>
                <button className="btn primary" onClick={sent}>✓ I sent it</button>
              </div>
            )}
          </EmailBox>
        )}
      </div>
    </div>
  )
}
