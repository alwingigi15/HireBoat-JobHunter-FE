import { useEffect, useState } from 'react'
import { api, cronText } from '../api'
import { useApp } from '../App.jsx'

export default function Settings() {
  const { me, refreshMe, toast } = useApp()
  const [s, setS] = useState(null)
  const [busy, setBusy] = useState(false)

  useEffect(() => { api('/settings').then(setS).catch((e) => toast(e.message, 'err')) }, [])
  if (!s) return <p className="muted">Loading…</p>

  const set = (k, num) => (e) => setS({ ...s, [k]: e.target.type === 'checkbox' ? e.target.checked : num ? Number(e.target.value) : e.target.value })
  const save = async (e) => {
    e.preventDefault()
    setBusy(true)
    try {
      setS(await api('/settings', { method: 'PUT', body: s }))
      await refreshMe()
      toast('Settings saved')
    } catch (err) {
      toast(err.message, 'err')
    } finally {
      setBusy(false)
    }
  }
  const f = me.features

  return (
    <form className="page" onSubmit={save}>
      <header className="page-head">
        <div><h1>Settings</h1><p className="muted">Your details and job search preferences.</p></div>
        <button className="btn primary" disabled={busy}>{busy ? 'Saving…' : 'Save settings'}</button>
      </header>

      <div className="grid-2">
        <div className="card form-grid">
          <h3 className="span-2">🔎 Job search</h3>
          <label className="span-2">Job titles to search (comma separated)
            <input value={s.job_titles} onChange={set('job_titles')} placeholder="Golang Developer, Backend Developer, React Developer" />
          </label>
          <label className="span-2">Locations (comma separated)
            <input value={s.locations} onChange={set('locations')} placeholder="Bangalore, Chennai, Remote" />
          </label>
          <label>Years of experience<input type="number" min={0} value={s.experience_years} onChange={set('experience_years', true)} /></label>
          <div />
          <label className="check span-2"><input type="checkbox" checked={s.auto_search} onChange={set('auto_search')} /> Search automatically every morning & evening</label>
          <label className="check span-2"><input type="checkbox" checked={s.only_country} onChange={set('only_country')} /> Only show jobs located in {f.country || 'India'} (hide worldwide / other-country remote jobs)</label>
          <label className="check span-2"><input type="checkbox" checked={s.hide_senior} onChange={set('hide_senior')} /> Hide jobs that need much more experience than I have (e.g. 5+ years or Senior/Lead roles when I have 2)</label>
          {s.suggested_titles?.length > 0 && (
            <p className="small span-2">Suggested from your résumé: {s.suggested_titles.join(', ')}</p>
          )}
          <p className="muted small span-2">
            Schedule: <b>{cronText(f.schedule.morning)}</b> & <b>{cronText(f.schedule.evening)}</b> ({f.schedule.timezone}) · Job sources: {f.job_sources.length ? f.job_sources.join(', ') : 'none'} · Minimum match {Math.round(f.match_threshold * 100)}%
          </p>
          <p className="muted small span-2">💡 Fewer, focused titles give better results, and free API plans have monthly limits (each title × location = 1 request per source per search).</p>
        </div>

        <div className="card form-grid">
          <h3 className="span-2">👤 My details (used in your email texts)</h3>
          <label>Full name<input value={s.full_name} onChange={set('full_name')} /></label>
          <label>Email<input type="email" value={s.email} onChange={set('email')} /></label>
          <label>Phone<input value={s.phone} onChange={set('phone')} /></label>
          <label>LinkedIn URL<input value={s.linkedin_url} onChange={set('linkedin_url')} placeholder="linkedin.com/in/you" /></label>
          <label className="span-2">Email signature (optional, replaces the automatic one)
            <textarea rows={4} value={s.signature} onChange={set('signature')} placeholder={`${s.full_name || 'Your Name'}\n${s.phone || '+91 98765 43210'}\n${s.email || 'you@gmail.com'}`} />
          </label>
        </div>

        <div className="card form-grid">
          <h3 className="span-2">⏰ Follow-up reminders</h3>
          <label>First follow-up after (days)<input type="number" min={1} value={s.followup_days_1} onChange={set('followup_days_1', true)} /></label>
          <label>Second follow-up after (days)<input type="number" min={2} value={s.followup_days_2} onChange={set('followup_days_2', true)} /></label>
          <p className="muted small span-2">Applications still marked <b>applied</b> (no reply) after these days appear on the Dashboard and in the Applications Sheet with a ready-to-copy follow-up email.</p>
        </div>

        <div className="card">
          <h3>💸 Cost</h3>
          <p className="small">HireBoat is completely free: no AI subscription, no paid email service. Everything runs on your computer. You copy the email texts and send them from your own Gmail/Outlook.</p>
          <p className="muted small">Optional free job sources (JSearch for LinkedIn/Naukri/Indeed, and Adzuna) are enabled with keys in <code>backend/.env</code>. See README.</p>
        </div>
      </div>
    </form>
  )
}
