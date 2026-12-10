import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { api } from '../api'
import { useApp } from '../App.jsx'

// ---------- Best-effort detection of title / company / location from pasted job text ----------
// LinkedIn copies usually look like one of:
//   Acme Technologies                      Senior Golang Developer
//   Senior Golang Developer        or      Acme Technologies · Bengaluru, Karnataka, India (Hybrid)
//   Bengaluru, India · 2 days ago · 100 applicants
// Everything found here is only a suggestion: the fields stay editable.

const ROLE_RE = /\b(developer|engineer|programmer|manager|analyst|designer|intern|internship|lead|architect|consultant|specialist|executive|scientist|administrator|admin|officer|associate|tester|qa|sde|devops|director|head|coordinator|representative|trainee|technician|writer|accountant|recruiter|support)\b/i
const NOISE_RE = /^(save|saved|apply|easy apply|applied|promoted|promoted by hirer|actively recruiting|reposted.*|full[- ]time|part[- ]time|contract|temporary|internship|hybrid|remote|on[- ]site|entry level|mid[- ]senior level|associate|senior|director|executive|show more|show less|see more|more|share|report this job|about the job|job description|meet the hiring team|message|follow|\d+ (applicants?|clicks?).*|.*responses managed off linkedin.*|.*\bago\b.*)$/i
const TIME_RE = /\b(ago|applicants?|reposted|clicked apply|people clicked|over \d+)\b/i
const LABEL = {
  title: /^(job title|title|position|role|designation|job role|opening)\s*[:\-–]\s*(.+)$/i,
  company: /^(company|company name|organi[sz]ation|employer|client|hiring company)\s*[:\-–]\s*(.+)$/i,
  location: /^(location|job location|work location|place|based in)\s*[:\-–]\s*(.+)$/i,
}
const ABOUT_SKIP = /^about (the|this|us|you|our|role|job|company|position|opportunity|team)\b/i
const EMAIL_RE = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g
const URL_RE = /https?:\/\/[^\s)]+/i

const clean = (s) => s.replace(/\s+/g, ' ').replace(/^[\s•*\-–·]+|[\s•*\-–·]+$/g, '').trim()

export function detectJob(text) {
  const out = { title: '', company: '', location: '', apply_email: '', url: '' }
  if (!text.trim()) return out
  const lines = text.replace(/\r/g, '').split('\n').map(clean).filter(Boolean)

  // 1) "Title: …", "Company: …", "Location: …"
  for (const l of lines) {
    for (const k of Object.keys(LABEL)) {
      const m = LABEL[k].exec(l)
      if (m && !out[k] && m[2].length < 100) out[k] = clean(m[2])
    }
  }

  // 2) LinkedIn header: the lines before "About the job" (or the first few lines)
  let end = lines.findIndex((l) => /^(about the job|job description|description|about the role|responsibilities)\s*:?$/i.test(l))
  if (end <= 0 || end > 15) end = Math.min(lines.length, 8)
  // header lines are short labels, not sentences or "About …" headings
  const head = lines.slice(0, end).filter((l) => !/^about\b/i.test(l) && !/\bis hiring\b/i.test(l) && l.split(' ').length <= 12)

  let titleIdx = -1
  if (!out.title) {
    titleIdx = head.findIndex((l) => l.length <= 100 && !l.includes('·') && ROLE_RE.test(l) && !NOISE_RE.test(l) && !TIME_RE.test(l))
    if (titleIdx >= 0) out.title = head[titleIdx]
  }

  const dotLine = head.find((l) => l.includes('·'))
  if (dotLine) {
    const parts = dotLine.split('·').map(clean).filter(Boolean)
    if (parts.length >= 2 && TIME_RE.test(parts[1])) {
      // "Bengaluru, India · 2 days ago · …"
      if (!out.location) out.location = parts[0]
    } else if (parts.length >= 2) {
      // "Acme · Bengaluru, India (Hybrid)"
      if (!out.company) out.company = parts[0]
      if (!out.location && !TIME_RE.test(parts[1])) out.location = parts[1]
    }
  }

  // Company is usually the line just above the title
  if (!out.company && titleIdx > 0) {
    const prev = head[titleIdx - 1]
    if (prev.length <= 80 && !ROLE_RE.test(prev) && !NOISE_RE.test(prev) && !TIME_RE.test(prev)) out.company = prev
  }
  // "About Acme Technologies" / "Acme is hiring"
  if (!out.company) {
    for (const l of lines) {
      let m = /^about\s+(.{2,60})$/i.exec(l)
      if (m && !ABOUT_SKIP.test(l)) { out.company = clean(m[1]); break }
      m = /^(.{2,60}?)\s+is hiring\b/i.exec(l)
      if (m) { out.company = clean(m[1]); break }
    }
  }

  // "… is hiring a Software Engineer to …"
  if (!out.title) {
    const m = /\bhiring (?:an?|for an?|for)\s+(.{3,70}?)(?:\s+(?:to|for|in|at|with|who)\b|[.,!\n]|$)/im.exec(text)
    if (m && ROLE_RE.test(m[1])) out.title = clean(m[1])
  }

  const email = (text.match(EMAIL_RE) || []).find((e) => !/no-?reply|\.(png|jpe?g|gif)$/i.test(e))
  if (email) out.apply_email = email.replace(/\.$/, '')
  const url = URL_RE.exec(text)
  if (url) out.url = url[0]
  return out
}

const SOURCES = ['LinkedIn', 'Naukri', 'Indeed', 'Glassdoor', 'Company website', 'Referral', 'Other']

export default function PasteJob() {
  const { toast } = useApp()
  const navigate = useNavigate()
  const [jd, setJd] = useState('')
  const [f, setF] = useState({ title: '', company: '', location: '', apply_email: '', url: '', source: 'LinkedIn' })
  const [touched, setTouched] = useState({}) // fields you typed yourself are never overwritten by detection
  const [busy, setBusy] = useState(false)

  const onJd = (e) => {
    const text = e.target.value
    setJd(text)
    const found = detectJob(text)
    setF((cur) => {
      const next = { ...cur }
      for (const k of Object.keys(found)) if (!touched[k]) next[k] = found[k]
      return next
    })
  }
  const set = (k) => (e) => {
    setTouched((t) => ({ ...t, [k]: true }))
    setF({ ...f, [k]: e.target.value })
  }

  const submit = async (e) => {
    e.preventDefault()
    if (jd.trim().length < 50) {
      toast('Paste the full job description first', 'err')
      return
    }
    setBusy(true)
    try {
      const r = await api('/jobs', { method: 'POST', body: { ...f, source: f.source === 'Other' ? 'Manual' : f.source, description: jd } })
      toast('Résumé tailored and email drafted')
      navigate(`/jobs/${r.id}`)
    } catch (err) {
      toast(err.message, 'err')
      setBusy(false)
    }
  }

  return (
    <div className="page">
      <header className="page-head">
        <div>
          <h1>Paste a job description</h1>
          <p className="muted">Found a job on LinkedIn (or anywhere else)? Copy the whole job post and paste it below. HireBoat picks out the key points, rearranges your résumé to match them, and writes an application email for you.</p>
        </div>
      </header>

      <form className="card form-grid" onSubmit={submit}>
        <label className="span-2">Job description*
          <textarea
            rows={14}
            value={jd}
            onChange={onJd}
            autoFocus
            placeholder={'Tip: on LinkedIn, open the job, select everything from the company name down to the end of "About the job", copy it (Ctrl+C) and paste it here (Ctrl+V).'}
          />
        </label>
        <p className="muted small span-2">HireBoat fills in the details below from the text it detects. Check them and fix anything that's wrong.</p>
        <label>Job title*<input value={f.title} onChange={set('title')} required placeholder="e.g. Golang Developer" /></label>
        <label>Company*<input value={f.company} onChange={set('company')} required placeholder="e.g. Acme Technologies" /></label>
        <label>Location<input value={f.location} onChange={set('location')} /></label>
        <label>Found on
          <select value={f.source} onChange={set('source')}>
            {SOURCES.map((s) => <option key={s}>{s}</option>)}
          </select>
        </label>
        <label>HR / recruiter email<input type="email" value={f.apply_email} onChange={set('apply_email')} placeholder="detected from the text if it's there" /></label>
        <label>Job URL<input value={f.url} onChange={set('url')} placeholder="https://www.linkedin.com/jobs/view/…" /></label>
        <div className="span-2 banner small">
          <b>What you get next:</b> your résumé reordered for this job (matching skills first, most relevant bullet points on top, a summary aimed at this role) as a PDF you can edit,
          the key points the job asks for with any gaps highlighted, and an application email you can copy or open straight in Gmail.
        </div>
        <div className="span-2 row-end">
          <button className="btn primary" disabled={busy}>{busy ? 'Tailoring…' : '✨ Tailor my résumé & draft email'}</button>
        </div>
      </form>
    </div>
  )
}
