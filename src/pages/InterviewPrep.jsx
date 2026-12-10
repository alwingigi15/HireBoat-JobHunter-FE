import { useEffect, useMemo, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { api, fmtDate } from '../api'
import { useApp } from '../App.jsx'

const CATS = ['All', 'Technical', 'System Design', 'Behavioral', 'Role/Company-specific', 'HR']

function Prep({ id, onDeleted }) {
  const { toast } = useApp()
  const [p, setP] = useState(null)
  const [cat, setCat] = useState('All')
  const [open, setOpen] = useState({})
  const [showAll, setShowAll] = useState(false)

  useEffect(() => {
    setP(null)
    setCat('All')
    setOpen({})
    api(`/interview-preps/${id}`).then(setP).catch((e) => toast(e.message, 'err'))
  }, [id])

  const qs = useMemo(() => (p ? p.content.questions.filter((q) => cat === 'All' || q.category === cat) : []), [p, cat])
  if (!p) return <div className="card"><p className="muted">Loading…</p></div>
  const c = p.content

  const del = async () => {
    if (!confirm('Delete this interview prep?')) return
    await api(`/interview-preps/${id}`, { method: 'DELETE' })
    onDeleted()
  }

  return (
    <div className="stack">
      <div className="card">
        <div className="card-head">
          <div>
            <h2>{p.company}</h2>
            <div className="muted">{p.role} · prepared {fmtDate(p.created_at)}</div>
          </div>
          <div className="row">
            {p.job_id > 0 && <Link className="btn small" to={`/jobs/${p.job_id}`}>View job</Link>}
            <button className="btn small ghost" onClick={() => window.print()}>🖨 Print</button>
            <button className="btn small ghost" onClick={del}>Delete</button>
          </div>
        </div>
        <p>{c.company_overview}</p>
        <div className="grid-2">
          <div>
            <h4>Skills they prefer</h4>
            <ol className="small">{c.preferred_skills.map((s, i) => <li key={i}>{s}</li>)}</ol>
          </div>
          <div>
            <h4>Gaps to brush up on</h4>
            {c.skill_gaps.length ? <ul className="small">{c.skill_gaps.map((s, i) => <li key={i}>{s}</li>)}</ul> : <p className="muted small">None. Your résumé covers what they ask for.</p>}
          </div>
        </div>
        <h4>Tips</h4>
        <ul className="small">{c.tips.map((t, i) => <li key={i}>{t}</li>)}</ul>
      </div>

      <div className="card">
        <div className="card-head">
          <h3>Likely questions ({c.questions.length})</h3>
          <button className="btn small ghost" onClick={() => setShowAll((s) => !s)}>{showAll ? 'Collapse answers' : 'Expand all answers'}</button>
        </div>
        <div className="tabs small">
          {CATS.filter((x) => x === 'All' || c.questions.some((q) => q.category === x)).map((x) => (
            <button key={x} className={cat === x ? 'active' : ''} onClick={() => setCat(x)}>
              {x} <span className="muted">({x === 'All' ? c.questions.length : c.questions.filter((q) => q.category === x).length})</span>
            </button>
          ))}
        </div>
        <ol className="qa">
          {qs.map((q, i) => {
            const isOpen = showAll || open[q.question]
            return (
              <li key={i} className={isOpen ? 'open' : ''}>
                <button className="q" onClick={() => setOpen({ ...open, [q.question]: !open[q.question] })} aria-expanded={!!isOpen}>
                  <span>{q.question}</span>
                  <span className="q-meta"><span className="tag">{q.category}</span> <span className={`diff ${q.difficulty?.toLowerCase()}`}>{q.difficulty}</span></span>
                </button>
                {isOpen && <div className="a">{q.answer}</div>}
              </li>
            )
          })}
        </ol>
      </div>
    </div>
  )
}

export default function InterviewPrep() {
  const { id } = useParams()
  const navigate = useNavigate()
  const { toast } = useApp()
  const [list, setList] = useState(null)
  const [q, setQ] = useState('')

  const load = () => api('/interview-preps').then((l) => {
    setList(l)
    if (!id && l.length) navigate(`/interview-prep/${l[0].id}`, { replace: true })
  }).catch((e) => toast(e.message, 'err'))
  useEffect(() => { load() }, [])

  const filtered = (list || []).filter((p) => `${p.company} ${p.role}`.toLowerCase().includes(q.toLowerCase()))

  return (
    <div className="page">
      <header className="page-head">
        <div>
          <h1>Interview Prep</h1>
          <p className="muted">Questions each company is likely to ask, based on its job description, with model answers and tips. Prepare one from any job page.</p>
        </div>
      </header>
      {list && list.length === 0 ? (
        <div className="card empty">
          <p>No interview preps yet.</p>
          <p className="muted small">Open a job from <Link to="/jobs">Jobs</Link> and click <b>Generate interview questions</b>.</p>
        </div>
      ) : (
        <div className="prep-layout">
          <aside className="card company-list">
            <input placeholder="Filter companies…" value={q} onChange={(e) => setQ(e.target.value)} />
            <ul>
              {filtered.map((p) => (
                <li key={p.id}>
                  <Link to={`/interview-prep/${p.id}`} className={String(p.id) === id ? 'active' : ''}>
                    <b>{p.company}</b>
                    <span className="muted small">{p.role}</span>
                    <span className="muted small">{p.question_count} questions{p.job_status === 'applied' ? ' · applied' : ''}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </aside>
          <div>{id && <Prep id={id} onDeleted={() => { navigate('/interview-prep'); load() }} />}</div>
        </div>
      )}
    </div>
  )
}
