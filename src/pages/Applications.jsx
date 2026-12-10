import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { api, fileUrl, fmtDate } from '../api'
import { useApp } from '../App.jsx'
import FollowupModal from '../components/FollowupModal.jsx'

const STATUSES = ['applied', 'responded', 'interview', 'offer', 'rejected', 'closed']
const EMPTY = { company: '', role: '', company_email: '', location: '', source: '', job_url: '', applied_date: '', method: 'email', status: 'applied', notes: '' }

function EditRow({ initial, onSave, onCancel }) {
  const [f, setF] = useState({ ...EMPTY, ...initial })
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value })
  return (
    <form className="card form-grid" onSubmit={(e) => { e.preventDefault(); onSave(f) }}>
      <h3 className="span-2">{initial?.id ? `Edit: ${initial.company}` : 'Add an application'}</h3>
      <label>Company*<input value={f.company} onChange={set('company')} required /></label>
      <label>Role<input value={f.role} onChange={set('role')} /></label>
      <label>Company email<input type="email" value={f.company_email} onChange={set('company_email')} /></label>
      <label>Location<input value={f.location} onChange={set('location')} /></label>
      <label>Date applied<input type="date" value={f.applied_date} onChange={set('applied_date')} /></label>
      <label>Source<input value={f.source} onChange={set('source')} placeholder="LinkedIn, Naukri, Referral…" /></label>
      <label>Method
        <select value={f.method} onChange={set('method')}>{['email', 'portal', 'referral', 'other'].map((m) => <option key={m}>{m}</option>)}</select>
      </label>
      <label>Status
        <select value={f.status} onChange={set('status')}>{STATUSES.map((s) => <option key={s}>{s}</option>)}</select>
      </label>
      <label className="span-2">Job URL<input value={f.job_url} onChange={set('job_url')} /></label>
      <label className="span-2">Notes<textarea rows={3} value={f.notes} onChange={set('notes')} /></label>
      <div className="span-2 row-end">
        <button type="button" className="btn ghost" onClick={onCancel}>Cancel</button>
        <button className="btn primary">Save</button>
      </div>
    </form>
  )
}

export default function Applications() {
  const { toast } = useApp()
  const [rows, setRows] = useState(null)
  const [due, setDue] = useState([])
  const [filter, setFilter] = useState('')
  const [editing, setEditing] = useState(null)
  const [followupFor, setFollowupFor] = useState(null)

  const load = async () => {
    try {
      const [r, d] = await Promise.all([api(`/applications${filter ? `?status=${filter}` : ''}`), api('/followups/due')])
      setRows(r)
      setDue(d)
    } catch (e) {
      toast(e.message, 'err')
    }
  }
  useEffect(() => { load() }, [filter])

  const save = async (f) => {
    try {
      if (f.id) await api(`/applications/${f.id}`, { method: 'PUT', body: f })
      else await api('/applications', { method: 'POST', body: f })
      setEditing(null)
      toast('Saved')
      load()
    } catch (e) {
      toast(e.message, 'err')
    }
  }
  const setStatus = async (row, status) => {
    await save({ ...row, status })
  }
  const remove = async (row) => {
    if (!confirm(`Delete the application to ${row.company}?`)) return
    await api(`/applications/${row.id}`, { method: 'DELETE' })
    load()
  }
  const dueIds = new Set(due.map((d) => d.application_id))

  return (
    <div className="page">
      <header className="page-head">
        <div>
          <h1>Applications Sheet</h1>
          <p className="muted">Every job you've applied to. When a company replies, change the status so it stops showing follow-up reminders.</p>
        </div>
        <div className="row">
          <a className="btn" href={fileUrl('/applications/export?format=xlsx')}>⬇ Excel</a>
          <a className="btn" href={fileUrl('/applications/export?format=csv')}>⬇ CSV</a>
          <button className="btn primary" onClick={() => setEditing({})}>+ Add</button>
        </div>
      </header>

      {editing && <EditRow initial={editing} onSave={save} onCancel={() => setEditing(null)} />}

      {followupFor && <FollowupModal appId={followupFor} onClose={() => setFollowupFor(null)} onDone={load} />}

      {due.length > 0 && (
        <div className="banner info">
          ⏰ <b>{due.length}</b> application(s) with no reply are due for a follow-up ({due.filter((d) => d.bucket === '1 week').length} at 1 week, {due.filter((d) => d.bucket === '2 weeks').length} at 2 weeks). They're highlighted below. Click <b>⏰ Follow up</b> to get the email text.
        </div>
      )}

      <div className="filters">
        <select value={filter} onChange={(e) => setFilter(e.target.value)} aria-label="Status filter">
          <option value="">All statuses</option>
          {STATUSES.map((s) => <option key={s}>{s}</option>)}
        </select>
        <span className="muted small">{rows?.length ?? 0} rows</span>
      </div>

      {!rows ? <p className="muted">Loading…</p> : rows.length === 0 ? (
        <div className="card empty"><p className="muted">No applications yet. Send an application from Drafts or click “I applied through the website” on a job.</p></div>
      ) : (
        <div className="card table-wrap">
          <table className="sheet">
            <thead>
              <tr>
                <th>Date applied</th><th>Company</th><th>Role</th><th>Company email</th><th>Location</th><th>Source</th>
                <th>Status</th><th>Days</th><th>Follow-ups</th><th></th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id} className={dueIds.has(r.id) ? 'due' : ''}>
                  <td className="nowrap">{fmtDate(r.applied_date)}</td>
                  <td><b>{r.company}</b>{r.job_id && <> <Link to={`/jobs/${r.job_id}`} className="small">↗</Link></>}</td>
                  <td>{r.role}</td>
                  <td className="small">{r.company_email || <span className="muted">–</span>}</td>
                  <td className="small">{r.location}</td>
                  <td className="small">{r.source} <span className="muted">({r.method})</span></td>
                  <td>
                    <select className={`status-select ${r.status}`} value={r.status} onChange={(e) => setStatus(r, e.target.value)} aria-label="Status">
                      {STATUSES.map((s) => <option key={s}>{s}</option>)}
                    </select>
                  </td>
                  <td>{r.days_since}</td>
                  <td>{r.followup_count}{r.last_followup_at && <div className="muted small">{fmtDate(r.last_followup_at)}</div>}</td>
                  <td className="nowrap">
                    {r.status === 'applied' && (
                      <button className={`btn small ${dueIds.has(r.id) ? 'primary' : ''}`} onClick={() => setFollowupFor(r.id)} title="Get a follow-up email to copy">
                        {dueIds.has(r.id) ? '⏰ Follow up' : 'Follow up'}
                      </button>
                    )}
                    <button className="btn small ghost" onClick={() => setEditing(r)}>Edit</button>
                    <button className="btn small ghost" onClick={() => remove(r)}>Delete</button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}
