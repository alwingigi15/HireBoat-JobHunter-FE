import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { api, fmtDate, pct, cronText } from '../api'
import { useApp } from '../App.jsx'
import PortalLinks from '../components/PortalLinks.jsx'
import SearchPanel from '../components/SearchPanel.jsx'

const STATUSES = [['', 'Open (not ignored)'], ['new', 'New'], ['tailored', 'Résumé ready'], ['applied', 'Applied'], ['ignored', 'Ignored'], ['all', 'All']]

export default function Jobs() {
  const { toast, me } = useApp()
  const [data, setData] = useState({ jobs: [], sources: [] })
  const [filters, setFilters] = useState({ status: '', source: '', q: '', min_score: '', has_email: false, sort: '', run: '' })
  const [loading, setLoading] = useState(true)
  const [searching, setSearching] = useState(false)
  const [settings, setSettings] = useState(null)
  const [showPortals, setShowPortals] = useState(false)
  const [box, setBox] = useState(null) // current roles / places / experience in the search box
  const [lastRun, setLastRun] = useState(null) // { roles, places } of the search you just ran

  useEffect(() => { api('/settings').then(setSettings).catch(() => {}) }, [])

  const load = async () => {
    setLoading(true)
    const p = new URLSearchParams()
    Object.entries(filters).forEach(([k, v]) => {
      if (k === 'has_email') v && p.set(k, '1')
      else if (v) p.set(k, v)
    })
    try {
      setData(await api(`/jobs?${p}`))
    } catch (e) {
      toast(e.message, 'err')
    } finally {
      setLoading(false)
    }
  }
  useEffect(() => { load() }, [filters.status, filters.source, filters.min_score, filters.has_email, filters.sort, filters.run])

  const search = async (opts) => {
    setSearching(true)
    try {
      const r = await api('/jobs/search', { method: 'POST', body: opts })
      const per = Object.entries(r.by_source || {}).map(([k, v]) => `${k} ${v}`).join(', ')
      toast(`Checked ${r.found} jobs · ${r.matched} match your skills (${per || 'none'}) · ${r.new} new${r.outside_country ? ` · ${r.outside_country} outside ${me.features.country || 'India'} skipped` : ''}${r.too_senior ? ` · ${r.too_senior} need much more experience` : ''}`)
      if (r.errors?.length) toast(`Some sources failed: ${r.errors.join(' | ').slice(0, 300)}`, 'err')
      if (opts.save) api('/settings').then(setSettings).catch(() => {})
      // Show only what this search found ("Show all jobs" goes back to everything).
      setLastRun({ roles: opts.roles, places: opts.locations })
      if (filters.run === String(r.run_id)) load()
      else setFilters({ ...filters, run: String(r.run_id) })
    } catch (e) {
      toast(e.message, 'err')
    } finally {
      setSearching(false)
    }
  }

  const setStatus = async (id, status) => {
    await api(`/jobs/${id}`, { method: 'PATCH', body: { status } })
    load()
  }
  const set = (k) => (e) => setFilters({ ...filters, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value })
  const sched = me.features.schedule

  return (
    <div className="page">
      <header className="page-head">
        <div>
          <h1>Jobs for me</h1>
          <p className="muted">Jobs that match the skills in your résumé, best matches first. New searches run automatically at <b>{cronText(sched.morning)}</b> and <b>{cronText(sched.evening)}</b> while HireBoat is running.</p>
        </div>
        <div className="row">
          <Link className="btn primary" to="/paste-job">📋 Paste a job description</Link>
        </div>
      </header>

      <SearchPanel
        settings={settings}
        country={me.features.country}
        suggestions={settings?.suggested_titles}
        searching={searching}
        onSearch={search}
        onChange={setBox}
      />

      <div className="row">
        <button className="btn ghost small" onClick={() => setShowPortals((v) => !v)}>{showPortals ? 'Hide' : 'Show'} one-click search on LinkedIn · Naukri · Indeed · Glassdoor</button>
      </div>
      {showPortals && settings && (
        <PortalLinks
          settings={box ? { ...settings, job_titles: box.roles.join(', '), locations: box.places.join(', '), experience_years: Number(box.exp) || 0 } : settings}
          country={me.features.country}
        />
      )}

      {filters.run && (
        <div className="banner row-between">
          <span>
            Showing the <b>{data.jobs.length}</b> matching job{data.jobs.length === 1 ? '' : 's'} found by your search
            {lastRun?.roles?.length ? <> for <b>{lastRun.roles.join(', ')}</b></> : null}
            {lastRun?.places?.length ? <> in <b>{lastRun.places.join(', ')}</b></> : null}.
          </span>
          <button className="btn small" onClick={() => setFilters({ ...filters, run: '' })}>Show all jobs</button>
        </div>
      )}

      <div className="filters">
        <form onSubmit={(e) => { e.preventDefault(); load() }} className="row">
          <input placeholder="Search title, company, location…" value={filters.q} onChange={set('q')} />
        </form>
        <select value={filters.status} onChange={set('status')} aria-label="Status">
          {STATUSES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
        </select>
        <select value={filters.source} onChange={set('source')} aria-label="Source">
          <option value="">All sources</option>
          {data.sources?.map((s) => <option key={s}>{s}</option>)}
        </select>
        <select value={filters.min_score} onChange={set('min_score')} aria-label="Minimum match">
          <option value="">Any match</option>
          <option value="0.5">≥ 50% match</option>
          <option value="0.7">≥ 70% match</option>
        </select>
        <select value={filters.sort} onChange={set('sort')} aria-label="Sort">
          <option value="">Best match first</option>
          <option value="date">Newest first</option>
        </select>
        <label className="check"><input type="checkbox" checked={filters.has_email} onChange={set('has_email')} /> Has HR email</label>
      </div>

      {loading ? <p className="muted">Loading…</p> : data.jobs.length === 0 ? (
        <div className="card empty">
          {filters.run ? (
            <>
              <p>This search found no matching jobs.</p>
              <p className="muted small">Try other roles (e.g. "Golang" instead of "Golang Developer"), add <b>Remote</b> or more places, or raise your experience. The one-click LinkedIn / Naukri / Indeed search below the box also works.</p>
            </>
          ) : (
            <>
              <p>No jobs yet.</p>
              <p className="muted small">Add roles and places in the search box above and click <b>Search</b>. If nothing shows up, add free job-source keys (see README).</p>
            </>
          )}
        </div>
      ) : (
        <div className="job-list">
          {data.jobs.map((j) => (
            <div key={j.id} className="card job">
              <div className="job-main">
                <Link to={`/jobs/${j.id}`} className="job-title">{j.title}</Link>
                <div className="muted">{j.company} · {j.location || 'Location n/a'}</div>
                <div className="chips">
                  {j.matched_skills.slice(0, 8).map((s) => <span key={s} className="chip ok">✓ {s}</span>)}
                  {j.missing_skills.slice(0, 5).map((s) => <span key={s} className="chip miss">{s}</span>)}
                </div>
                <div className="muted small">
                  <span className="tag">{j.source}</span> found {fmtDate(j.found_at)}
                  {j.apply_email && <> · ✉️ {j.apply_email}</>}
                  {j.min_years > 0 && <> · needs {j.min_years}+ yrs</>}
                  {j.has_prep && <> · 🎯 interview prep ready</>}
                </div>
              </div>
              <div className="job-side">
                <span className="score big" title="Skill match with your résumé">{pct(j.match_score)}</span>
                <span className={`status ${j.status}`}>{STATUSES.find(([v]) => v === j.status)?.[1] || j.status}</span>
                <div className="row">
                  <Link className="btn small primary" to={`/jobs/${j.id}`}>Open & tailor</Link>
                  {j.status !== 'ignored' && j.status !== 'applied' && <button className="btn small ghost" onClick={() => setStatus(j.id, 'ignored')}>Ignore</button>}
                  {j.status === 'ignored' && <button className="btn small ghost" onClick={() => setStatus(j.id, 'new')}>Restore</button>}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
