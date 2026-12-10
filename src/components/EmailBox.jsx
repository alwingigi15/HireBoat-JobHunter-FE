import { useEffect, useRef, useState } from 'react'
import { copyText } from '../api'
import { useApp } from '../App.jsx'

// Ready-to-send email: edit it, copy it (or open it in Gmail/your mail app), attach the PDF and send it yourself.
// pickedTo = { address, auto }: an address chosen elsewhere (e.g. found on the company website).
// auto = true only fills the To field when it is still empty (never overwrites what you typed).
// When `email` changes (e.g. you edited the résumé), the new text replaces the old one automatically,
// unless you edited the subject/message yourself: then you're asked first, so your edits are never lost.
// syncNote: optional text shown while the email follows the résumé automatically.
export default function EmailBox({ email, pickedTo, attachmentHint, syncNote, children }) {
  const { toast } = useApp()
  const [f, setF] = useState(email)
  const [pending, setPending] = useState(null) // newer suggested text, waiting because you edited the email
  const base = useRef(email) // the suggested text currently shown (to detect your own edits)
  useEffect(() => {
    const prev = base.current
    if (prev === email) return
    const edited = f && prev && (f.subject !== prev.subject || f.body !== prev.body)
    if (edited && email) {
      setPending(email)
      return
    }
    base.current = email
    setPending(null)
    setF(email ? { ...email, to: f?.to || email.to || pickedTo?.address || '' } : email)
  }, [email])
  const applyPending = () => {
    base.current = pending
    setF({ ...pending, to: f.to || pending.to })
    setPending(null)
  }
  useEffect(() => {
    if (pickedTo) setF((cur) => (cur && (!pickedTo.auto || !cur.to) ? { ...cur, to: pickedTo.address } : cur))
  }, [pickedTo])
  if (!f) return null
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value })
  const copy = async (text, what) => {
    await copyText(text)
    toast(`${what} copied`)
  }
  const gmail = `https://mail.google.com/mail/?view=cm&fs=1&to=${encodeURIComponent(f.to || '')}&su=${encodeURIComponent(f.subject)}&body=${encodeURIComponent(f.body)}`
  const mailto = `mailto:${encodeURIComponent(f.to || '')}?subject=${encodeURIComponent(f.subject)}&body=${encodeURIComponent(f.body)}`

  return (
    <div className="emailbox">
      <label>To (HR / recruiter email)
        <div className="input-row">
          <input value={f.to || ''} onChange={set('to')} placeholder="hr@company.com" />
          <button type="button" className="btn small" onClick={() => copy(f.to, 'Email address')} disabled={!f.to}>Copy</button>
        </div>
        {!f.to && <span className="muted small">Empty: click "Use" next to an address in the 🏢 company contacts card above, or paste one you found.</span>}
      </label>
      <label>Subject
        <div className="input-row">
          <input value={f.subject} onChange={set('subject')} />
          <button type="button" className="btn small" onClick={() => copy(f.subject, 'Subject')}>Copy</button>
        </div>
      </label>
      {pending && (
        <div className="banner">
          Your résumé changed, so the suggested email changed too. You've edited this email yourself, so it wasn't replaced.
          <div className="row" style={{ marginTop: 6 }}>
            <button type="button" className="btn primary small" onClick={applyPending}>↻ Update email to match résumé</button>
            <button type="button" className="btn small ghost" onClick={() => setPending(null)}>Keep my text</button>
          </div>
        </div>
      )}
      <label>Message
        <textarea rows={12} value={f.body} onChange={set('body')} />
        {syncNote && !pending && f.body === base.current?.body && f.subject === base.current?.subject && <span className="muted small">{syncNote}</span>}
      </label>
      <div className="row">
        <button type="button" className="btn primary small" onClick={() => copy(f.body, 'Message')}>📋 Copy message</button>
        <a className="btn small" href={gmail} target="_blank" rel="noreferrer">Open in Gmail ↗</a>
        <a className="btn small" href={mailto}>Open in mail app</a>
      </div>
      {attachmentHint && <p className="muted small">📎 {attachmentHint}</p>}
      {children && children(f)}
    </div>
  )
}
