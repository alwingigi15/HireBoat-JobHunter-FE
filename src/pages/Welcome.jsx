import { useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { api } from '../api'
import { useApp } from '../App.jsx'
import Logo from '../components/Logo.jsx'

// First screen: upload your résumé → confirm roles & location → find jobs.
export default function Welcome() {
  const { toast, refreshMe } = useApp()
  const navigate = useNavigate()
  const fileRef = useRef()
  const [step, setStep] = useState(1)
  const [busy, setBusy] = useState('')
  const [resume, setResume] = useState(null)
  const [s, setS] = useState(null)
  const [dragging, setDragging] = useState(false)

  const upload = async (file) => {
    if (!file) return
    const form = new FormData()
    form.append('file', file)
    setBusy('upload')
    try {
      const r = await api('/resumes/upload', { method: 'POST', form })
      setResume(r)
      setS(await api('/settings'))
      setStep(2)
    } catch (e) {
      toast(e.message, 'err')
    } finally {
      setBusy('')
    }
  }

  const findJobs = async (e) => {
    e.preventDefault()
    setBusy('search')
    try {
      await api('/settings', { method: 'PUT', body: s })
      try {
        const r = await api('/jobs/search', { method: 'POST' })
        toast(`Found ${r.matched} jobs in India that match your skills`)
      } catch (err) {
        toast(err.message, 'err')
      }
      await refreshMe()
      navigate('/jobs')
    } finally {
      setBusy('')
    }
  }

  const set = (k, num) => (e) => setS({ ...s, [k]: num ? Number(e.target.value) : e.target.value })

  return (
    <div className="welcome">
      <div className="welcome-head">
        <h1 className="brand-title"><Logo size={48} /> HireBoat</h1>
        <p>Upload your résumé, see the jobs that suit your skills, and get a résumé matched to each job description. 100% free.</p>
      </div>

      {step === 1 && (
        <div
          className={`card dropzone ${dragging ? 'drag' : ''}`}
          onDragOver={(e) => { e.preventDefault(); setDragging(true) }}
          onDragLeave={() => setDragging(false)}
          onDrop={(e) => { e.preventDefault(); setDragging(false); upload(e.dataTransfer.files[0]) }}
        >
          <div className="drop-icon">📄</div>
          <h2>Step 1: Upload your résumé</h2>
          <p className="muted">PDF, DOCX or TXT · drag & drop it here or</p>
          <input ref={fileRef} type="file" accept=".pdf,.docx,.txt,.md" hidden onChange={(e) => upload(e.target.files[0])} />
          <button className="btn primary" onClick={() => fileRef.current.click()} disabled={busy === 'upload'}>
            {busy === 'upload' ? 'Reading your résumé…' : 'Choose file'}
          </button>
          <p className="muted small">Your résumé stays on this computer.</p>
        </div>
      )}

      {step === 2 && s && (
        <form className="card welcome-form" onSubmit={findJobs}>
          <h2>Step 2: What jobs should I look for?</h2>
          <div>
            <div className="muted small">Skills found in your résumé ({resume.skills.length}):</div>
            <div className="chips">{resume.skills.map((k) => <span key={k} className="chip ok">{k}</span>)}</div>
            {resume.skills.length === 0 && <p className="muted small">No skills detected. Check your résumé on the My Résumé page later.</p>}
          </div>
          <div className="form-grid">
            <label className="span-2">Job titles to search (comma separated). I suggested some from your skills.
              <input value={s.job_titles} onChange={set('job_titles')} placeholder="Golang Developer, Backend Developer" required />
            </label>
            <label>Location(s)
              <input value={s.locations} onChange={set('locations')} placeholder="Bangalore, Chennai, Remote" />
            </label>
            <label>Years of experience
              <input type="number" min={0} value={s.experience_years} onChange={set('experience_years', true)} />
            </label>
            <label>Your name<input value={s.full_name} onChange={set('full_name')} /></label>
            <label>Email<input type="email" value={s.email} onChange={set('email')} /></label>
            <label>Phone<input value={s.phone} onChange={set('phone')} /></label>
            <label>LinkedIn URL (optional)<input value={s.linkedin_url} onChange={set('linkedin_url')} /></label>
          </div>
          <p className="muted small">Name, email and phone are used in the email texts HireBoat writes for you. I filled them in from your résumé.</p>
          <button className="btn primary big" disabled={busy === 'search'}>{busy === 'search' ? 'Searching jobs for you… (up to a minute)' : '🔎 Find jobs for me'}</button>
        </form>
      )}
    </div>
  )
}
