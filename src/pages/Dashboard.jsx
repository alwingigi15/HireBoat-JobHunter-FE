import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  Bar, BarChart, CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis,
} from 'recharts'
import { api, fmtDate, pct, cronText } from '../api'
import { useApp } from '../App.jsx'
import FollowupModal from '../components/FollowupModal.jsx'

// Dark-mode categorical slots in fixed order (validated reference palette): 1 Applied, 2 Jobs found, 3 Interviews.
const C = { applied: '#3987e5', found: '#d95926', interviews: '#199e70', surface: '#16181c' }
const AXIS = { fontSize: 12, fill: '#b4b8c0' }
const TIP = { borderRadius: 8, border: '1px solid #3a3f48', background: '#1d2025', color: '#ececf1' }
const LEGEND = { fontSize: 13, color: '#b4b8c0' }

function Delta({ now, prev }) {
  if (!prev && !now) return <span className="muted small">no activity yet</span>
  const diff = now - prev
  const cls = diff > 0 ? 'up' : diff < 0 ? 'down' : 'flat'
  const arrow = diff > 0 ? '▲' : diff < 0 ? '▼' : '■'
  const p = prev ? ` (${diff > 0 ? '+' : ''}${Math.round((diff / prev) * 100)}%)` : ''
  return <span className={`delta ${cls}`}>{arrow} {diff > 0 ? '+' : ''}{diff} vs last week{p}</span>
}

function Stat({ label, value, sub, to }) {
  const inner = (
    <>
      <div className="stat-label">{label}</div>
      <div className="stat-value">{value}</div>
      {sub && <div className="stat-sub">{sub}</div>}
    </>
  )
  return to ? <Link to={to} className="card stat link">{inner}</Link> : <div className="card stat">{inner}</div>
}

function FollowList({ title, items, onFollow }) {
  return (
    <div className="card">
      <h3>{title} <span className="pill neutral">{items.length}</span></h3>
      {items.length === 0 ? (
        <p className="muted small">Nothing here. Companies you applied to will show up when they haven't replied for this long.</p>
      ) : (
        <ul className="list">
          {items.map((x) => (
            <li key={x.application_id}>
              <div>
                <b>{x.company}</b> <span className="muted">· {x.role}</span>
                <div className="muted small">
                  Applied {fmtDate(x.applied_date)} · {x.days_ago} days ago · {x.followup_count} follow-up{x.followup_count === 1 ? '' : 's'} sent
                </div>
              </div>
              <button className="btn small" onClick={() => onFollow(x.application_id)}>Follow-up email</button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

export default function Dashboard() {
  const { toast, me } = useApp()
  const [d, setD] = useState(null)
  const [followupFor, setFollowupFor] = useState(null)
  const [searching, setSearching] = useState(false)
  const [showTable, setShowTable] = useState(false)

  const load = () => api('/dashboard').then(setD).catch((e) => toast(e.message, 'err'))
  useEffect(() => { load() }, [])

  const searchNow = async () => {
    setSearching(true)
    try {
      const r = await api('/jobs/search', { method: 'POST' })
      toast(`Search finished: ${r.found} found, ${r.matched} matched your skills, ${r.new} new.`)
      if (r.errors?.length) toast(`Some sources failed: ${r.errors[0]}`, 'err')
      load()
    } catch (e) {
      toast(e.message, 'err')
    } finally {
      setSearching(false)
    }
  }

  if (!d) return <div className="muted">Loading dashboard…</div>
  const t = d.totals
  const daily = d.daily.map((x) => ({ ...x, label: x.date.slice(5) }))
  const sched = me.features.schedule

  return (
    <div className="page">
      {followupFor && <FollowupModal appId={followupFor} onClose={() => setFollowupFor(null)} onDone={load} />}
      <header className="page-head">
        <div>
          <h1>Dashboard</h1>
          <p className="muted">
            Auto-search runs at <b>{cronText(sched.morning)}</b> and <b>{cronText(sched.evening)}</b> ({sched.timezone}).
            {d.last_search && <> Last search: {fmtDate(d.last_search.started_at)} ({d.last_search.trigger}): {d.last_search.new_jobs} new jobs.</>}
          </p>
        </div>
        <button className="btn primary" onClick={searchNow} disabled={searching}>{searching ? 'Searching…' : '🔎 Search jobs now'}</button>
      </header>

      <section className="stats">
        <Stat label="Applied today" value={t.applied_today} sub={`${t.applied_total} applications in total`} to="/applications" />
        <Stat label="Applied this week" value={t.applied_this_week} sub={<Delta now={t.applied_this_week} prev={t.applied_last_week} />} />
        <Stat label="Jobs found today" value={t.jobs_found_today} sub={<Delta now={t.found_this_week} prev={t.found_last_week} />} to="/jobs" />
        <Stat label="Response rate" value={pct(t.response_rate)} sub={`${t.responses} of ${t.applied_total} replied`} />
        <Stat label="Interview rate" value={pct(t.interview_rate)} sub={`${t.interviews} interviews · ${t.offers} offers`} />
        <Stat label="Follow-ups due" value={d.followups_due} sub={`${t.awaiting_response} awaiting a response`} />
        <Stat label="Job-matched résumés" value={t.tailored_resumes} sub={`${t.interview_preps} interview preps`} />
      </section>

      <section className="grid-2">
        <div className="card">
          <div className="card-head">
            <h3>Daily activity: last 30 days</h3>
            <button className="btn ghost small" onClick={() => setShowTable((s) => !s)}>{showTable ? 'Show chart' : 'Show table'}</button>
          </div>
          {showTable ? (
            <div className="table-wrap tall">
              <table>
                <thead><tr><th>Date</th><th>Applied</th><th>Jobs found</th></tr></thead>
                <tbody>{[...d.daily].reverse().map((x) => <tr key={x.date}><td>{fmtDate(x.date)}</td><td>{x.applied}</td><td>{x.found}</td></tr>)}</tbody>
              </table>
            </div>
          ) : (
            <ResponsiveContainer width="100%" height={260}>
              <LineChart data={daily} margin={{ top: 8, right: 16, left: -16, bottom: 0 }}>
                <CartesianGrid stroke="#2b2f36" vertical={false} />
                <XAxis dataKey="label" tick={AXIS} tickLine={false} axisLine={{ stroke: '#3a3f48' }} interval={4} />
                <YAxis allowDecimals={false} tick={AXIS} tickLine={false} axisLine={false} />
                <Tooltip contentStyle={TIP} labelFormatter={(l, p) => fmtDate(p?.[0]?.payload?.date)} />
                <Legend iconType="plainline" wrapperStyle={LEGEND} />
                <Line isAnimationActive={false} type="linear" dataKey="applied" name="Applied" stroke={C.applied} strokeWidth={2} dot={false} activeDot={{ r: 5, strokeWidth: 2, stroke: C.surface, fill: C.applied }} />
                <Line isAnimationActive={false} type="linear" dataKey="found" name="Jobs found" stroke={C.found} strokeWidth={2} dot={false} activeDot={{ r: 5, strokeWidth: 2, stroke: C.surface, fill: C.found }} />
              </LineChart>
            </ResponsiveContainer>
          )}
        </div>

        <div className="card">
          <div className="card-head">
            <h3>Week-by-week comparison</h3>
            <span className="muted small">weeks start Monday</span>
          </div>
          <ResponsiveContainer width="100%" height={260}>
            <BarChart data={d.weekly} margin={{ top: 8, right: 16, left: -16, bottom: 0 }} barGap={2}>
              <CartesianGrid stroke="#2b2f36" vertical={false} />
              <XAxis dataKey="label" tick={AXIS} tickLine={false} axisLine={{ stroke: '#3a3f48' }} />
              <YAxis allowDecimals={false} tick={AXIS} tickLine={false} axisLine={false} />
              <Tooltip cursor={{ fill: 'rgba(255,255,255,0.04)' }} contentStyle={TIP} labelFormatter={(l) => `Week of ${l}`} />
              <Legend wrapperStyle={LEGEND} />
              <Bar isAnimationActive={false} dataKey="applied" name="Applied" fill={C.applied} radius={[4, 4, 0, 0]} maxBarSize={18} />
              <Bar isAnimationActive={false} dataKey="interviews" name="Interviews / offers" fill={C.interviews} radius={[4, 4, 0, 0]} maxBarSize={18} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </section>

      <section className="grid-2">
        <FollowList title={`Applied ${d.followup_days[0]}+ days ago, no response`} items={d.followups_1_week} onFollow={setFollowupFor} />
        <FollowList title={`Applied ${d.followup_days[1]}+ days ago, no response`} items={d.followups_2_weeks} onFollow={setFollowupFor} />
      </section>

      <section className="grid-2">
        <div className="card">
          <h3>Application outcomes</h3>
          {d.status_breakdown.length === 0 ? <p className="muted small">No applications yet.</p> : (
            <ul className="bars">
              {d.status_breakdown.map((s) => (
                <li key={s.name}>
                  <span className={`status ${s.name}`}>{s.name}</span>
                  <span className="bar-track"><span className="bar-fill" style={{ width: `${(s.value / t.applied_total) * 100}%` }} /></span>
                  <b>{s.value}</b>
                </li>
              ))}
            </ul>
          )}
          <h3 className="mt">Jobs by source</h3>
          {d.source_breakdown.length === 0 ? <p className="muted small">Run a search to see sources.</p> : (
            <ul className="bars">
              {d.source_breakdown.map((s) => (
                <li key={s.name}>
                  <span>{s.name}</span>
                  <span className="bar-track"><span className="bar-fill" style={{ width: `${(s.value / Math.max(1, t.jobs_found)) * 100}%` }} /></span>
                  <b>{s.value}</b>
                </li>
              ))}
            </ul>
          )}
        </div>
        <div className="card">
          <div className="card-head"><h3>Latest top matches</h3><Link to="/jobs" className="small">All jobs →</Link></div>
          {d.top_matches.length === 0 ? <p className="muted small">No open matches yet. Upload your résumé, set target roles in Settings, then search.</p> : (
            <ul className="list">
              {d.top_matches.map((j) => (
                <li key={j.id}>
                  <div>
                    <Link to={`/jobs/${j.id}`}><b>{j.title}</b></Link>
                    <div className="muted small">{j.company} · {j.location} · {j.source}</div>
                  </div>
                  <span className="score" title="Skill match">{pct(j.match_score)}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>
    </div>
  )
}
