import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { api, copyText, fileUrl, fmtDate, hasSkill, pct } from '../api'
import { useApp } from '../App.jsx'
import EmailBox from '../components/EmailBox.jsx'
import CompanyContacts from '../components/CompanyContacts.jsx'

const KEY_LINE = '- Key skills for this role:'

// Adds a skill to the "Key skills for this role" line (or creates a Skills section).
function addSkill(md, skill) {
  const lines = md.split('\n')
  const i = lines.findIndex((l) => l.trim().startsWith(KEY_LINE))
  if (i >= 0) {
    lines[i] = lines[i].replace(/\s*$/, '') + (lines[i].trim() === KEY_LINE ? ' ' : ', ') + skill
    return lines.join('\n')
  }
  const s = lines.findIndex((l) => /^##\s+.*skill/i.test(l.trim()))
  if (s >= 0) {
    lines.splice(s + 1, 0, `${KEY_LINE} ${skill}`)
    return lines.join('\n')
  }
  return md.trimEnd() + `\n\n## Skills\n${KEY_LINE} ${skill}\n`
}

export default function JobDetail() {
  const { id } = useParams()
  const { toast } = useApp()
  const navigate = useNavigate()
  const [d, setD] = useState(null)
  const [text, setText] = useState('')
  const [saved, setSaved] = useState('')
  const [pdfVer, setPdfVer] = useState(Date.now())
  const [email, setEmail] = useState(null)
  const [busy, setBusy] = useState('')
  const [showJD, setShowJD] = useState(false)
  const [contacts, setContacts] = useState(null)
  const [findingContacts, setFindingContacts] = useState(false)
  const [pickedTo, setPickedTo] = useState(null)

  const load = async () => {
    try {
      const r = await api(`/jobs/${id}`)
      setD(r)
      setText(r.tailored?.content || '')
      setSaved(r.tailored?.content || '')
      return r
    } catch (e) {
      toast(e.message, 'err')
    }
  }
  // Company website, HR emails and LinkedIn page (searched automatically the first time you open a job).
  const findContacts = async (force) => {
    setFindingContacts(true)
    try {
      const c = await api(`/jobs/${id}/contacts${force ? '?force=1' : ''}`, { method: 'POST' })
      setContacts(c)
      if (c.emails[0]) setPickedTo({ address: c.emails[0].address, auto: true })
      if (force) toast(c.emails.length ? `Found ${c.emails.length} email address${c.emails.length > 1 ? 'es' : ''}` : 'No email found on the website')
    } catch (e) {
      toast(e.message, 'err')
    } finally {
      setFindingContacts(false)
    }
  }
  useEffect(() => {
    setContacts(null)
    setPickedTo(null)
    setEmail(null)
    load().then((r) => {
      if (!r) return
      setContacts(r.contacts)
      if (!r.contacts?.checked) findContacts(false)
      else if (r.contacts.emails[0]) setPickedTo({ address: r.contacts.emails[0].address, auto: true })
    })
  }, [id])

  // The email is written from the résumé shown on the left, so it follows your edits automatically
  // (about a second after you stop typing; no need to save first).
  const emailReq = useRef(0)
  const loaded = !!d && String(d.job.id) === String(id)
  useEffect(() => {
    if (!loaded) return
    const n = ++emailReq.current
    const t = setTimeout(() => {
      api(`/jobs/${id}/email`, { method: 'POST', body: { resume: text } })
        .then((e) => n === emailReq.current && setEmail(e))
        .catch(() => {})
    }, email ? 900 : 0)
    return () => clearTimeout(t)
  }, [text, loaded, id])

  const coverage = useMemo(() => {
    if (!d) return { have: [], miss: [] }
    const have = [], miss = []
    d.jd_skills.forEach((s) => (hasSkill(text, s) ? have : miss).push(s))
    return { have, miss }
  }, [d, text])

  if (!d) return <p className="muted">Loading…</p>
  const { job, tailored } = d
  const dirty = text !== saved
  const total = d.jd_skills.length
  const score = total ? coverage.have.length / total : 0

  const save = async () => {
    setBusy('save')
    try {
      const t = await api(`/tailored/${tailored.id}`, { method: 'PUT', body: { content: text } })
      setSaved(t.content)
      setPdfVer(Date.now())
      toast('Saved. Your PDF is updated.')
    } catch (e) {
      toast(e.message, 'err')
    } finally {
      setBusy('')
    }
  }
  const rebuild = async () => {
    if (dirty || saved !== tailored.content) {
      if (!confirm('Rebuild this résumé from your master résumé? Your edits for this job will be lost.')) return
    }
    setBusy('rebuild')
    try {
      await api(`/jobs/${id}/tailor`, { method: 'POST' })
      await load()
      setPdfVer(Date.now())
      toast('Rebuilt from your current master résumé')
    } catch (e) {
      toast(e.message, 'err')
    } finally {
      setBusy('')
    }
  }
  const markApplied = async (method, to) => {
    if (dirty) await save()
    try {
      await api(`/jobs/${id}/mark-applied`, { method: 'POST', body: { method, email: to || '' } })
      toast('Added to your Applications Sheet')
      load()
    } catch (e) {
      toast(e.message, 'err')
    }
  }
  const prep = async () => {
    setBusy('prep')
    try {
      const r = await api(`/jobs/${id}/interview-prep`, { method: 'POST' })
      navigate(`/interview-prep/${r.id}`)
    } catch (e) {
      toast(e.message, 'err')
      setBusy('')
    }
  }

  return (
    <div className="page">
      <Link to="/jobs" className="small">← All jobs</Link>
      <header className="page-head">
        <div>
          <h1>{job.title}</h1>
          <p className="muted">{job.company} · {job.location || 'Location n/a'} · <span className="tag">{job.source}</span> · found {fmtDate(job.found_at)}</p>
        </div>
        <div className="job-side">
          <span className="score big" title="How well your master résumé matches">{pct(job.match_score)} match</span>
          <span className={`status ${job.status}`}>{job.status}</span>
        </div>
      </header>

      <div className="grid-2 wide-left">
        <div className="stack">
          {/* ---------- Résumé for this job ---------- */}
          <div className="card">
            <div className="card-head">
              <h3>📄 Your résumé for this job</h3>
              {tailored && (
                <div className="row">
                  <a className="btn small" href={fileUrl(`/tailored/${tailored.id}/pdf?v=${pdfVer}`)} target="_blank" rel="noreferrer">View PDF</a>
                  <a className="btn small" href={fileUrl(`/tailored/${tailored.id}/pdf?download=1&v=${pdfVer}`)}>⬇ Download PDF</a>
                  <button className="btn small ghost" onClick={async () => { await copyText(text); toast('Résumé text copied') }}>Copy text</button>
                </div>
              )}
            </div>
            {!tailored ? (
              <p className="error">{d.tailored_error || 'Could not build a résumé for this job.'}</p>
            ) : (
              <>
                {total > 0 && (
                  <div className="meter-box">
                    <div className="row-between">
                      <b>Job keywords in this résumé: {coverage.have.length} of {total}</b>
                      <span className={`meter-label ${score >= 0.7 ? 'good' : score >= 0.4 ? 'mid' : 'low'}`}>
                        {score >= 0.7 ? '✓ Strong match' : score >= 0.4 ? '◐ Fair match' : '⚠ Weak match'} ({pct(score)})
                      </span>
                    </div>
                    <div className="meter"><span style={{ width: pct(score) }} /></div>
                    <div className="chips">
                      {coverage.have.map((s) => <span key={s.name} className="chip ok">✓ {s.name}</span>)}
                      {coverage.miss.map((s) => (
                        <button key={s.name} type="button" className="chip miss add" onClick={() => setText(addSkill(text, s.name))} title="Add only if you really have this skill">
                          + {s.name}
                        </button>
                      ))}
                    </div>
                    {coverage.miss.length > 0 && (
                      <p className="muted small">Grey skills are in the job description but not in this résumé. Click one to add it, <b>but only if you really have it</b>. You'll be asked about it in the interview.</p>
                    )}
                  </div>
                )}
                {tailored.changes.length > 0 && (
                  <details>
                    <summary>What HireBoat changed automatically ({tailored.changes.length})</summary>
                    <ul className="small">{tailored.changes.map((c, i) => <li key={i}>{c}</li>)}</ul>
                  </details>
                )}
                <textarea className="mono" rows={24} value={text} onChange={(e) => setText(e.target.value)} aria-label="Résumé for this job" />
                <p className="muted small">Format: <code># Name</code> · <code>## Section</code> · <code>### Role | Company | Dates</code> · <code>- bullet</code>. Edit freely: rewrite bullets using the job's own words, add numbers and results.</p>
                <div className="row-between">
                  <button className="btn ghost small" onClick={rebuild} disabled={!!busy}>{busy === 'rebuild' ? 'Rebuilding…' : '↻ Rebuild from my master résumé'}</button>
                  <button className="btn primary" onClick={save} disabled={!dirty || busy === 'save'}>{busy === 'save' ? 'Saving…' : dirty ? '💾 Save & update PDF' : '✓ Saved'}</button>
                </div>
              </>
            )}
          </div>

          {/* ---------- Key points ---------- */}
          <div className="card">
            <h3>🎯 Key points this job asks for</h3>
            {d.key_points.length === 0 ? <p className="muted small">No clear requirement lines found. Read the full description below.</p> : (
              <ul className="keypoints">
                {d.key_points.map((p, i) => {
                  const skills = d.jd_skills.filter((s) => hasSkill(p, s))
                  const missing = skills.filter((s) => !hasSkill(text, s))
                  const ok = skills.length > 0 && missing.length === 0
                  return (
                    <li key={i} className={ok ? 'ok' : skills.length ? 'gap' : ''}>
                      <span className="kp-icon">{ok ? '✓' : skills.length ? '!' : '•'}</span>
                      <div>
                        {p}
                        {missing.length > 0 && <div className="small kp-miss">Not in your résumé yet: {missing.map((s) => s.name).join(', ')}</div>}
                      </div>
                    </li>
                  )
                })}
              </ul>
            )}
            <p className="muted small">Tip: for each key point, make sure one bullet in your résumé shows you've done it, ideally using the same words.</p>
            <button className="btn ghost small" onClick={() => setShowJD((s) => !s)}>{showJD ? 'Hide' : 'Show'} full job description</button>
            {showJD && <div className="jd">{job.description || 'No description available.'}</div>}
          </div>
        </div>

        {/* ---------- Apply ---------- */}
        <div className="stack">
          <CompanyContacts
            job={job}
            contacts={contacts}
            loading={findingContacts}
            onChange={setContacts}
            onSearch={findContacts}
            onUseEmail={(address) => { setPickedTo({ address, auto: false }); toast(`${address} added to the email`) }}
          />
          <div className="card">
            <h3>✉️ Apply</h3>
            {d.application_id && <div className="banner ok-banner">✓ In your <Link to="/applications">Applications Sheet</Link></div>}
            {job.url && <a className="btn full" href={job.url} target="_blank" rel="noreferrer">Open the original job post ↗</a>}
            <p className="muted small">
              {job.apply_email
                ? 'An HR email was found in the post. Your email is ready below.'
                : contacts?.emails?.[0]?.kind === 'guess'
                  ? 'No HR email was published, so the To field has the usual HR address for the company domain (not verified). Also apply on the website, or message a recruiter on LinkedIn.'
                  : contacts?.emails?.length
                    ? 'No email in the post, so HireBoat used one from the company website. Click "Use" above to pick another.'
                    : 'No HR email found. Apply on the website, or paste an HR email you found.'}
            </p>
            <EmailBox email={email} pickedTo={pickedTo} syncNote="✨ This email updates automatically when you edit the résumé for this job (until you edit the email yourself)." attachmentHint={tailored ? <>Attach your PDF: <a href={fileUrl(`/tailored/${tailored.id}/pdf?download=1&v=${pdfVer}`)}>download it here</a>, then attach it to the email.</> : null}>
              {(f) => !d.application_id && (
                <div className="stack tight">
                  <button className="btn primary full" onClick={() => markApplied('email', f.to)} disabled={!f.to}>✓ I sent the email: add to my sheet</button>
                  <button className="btn full" onClick={() => markApplied('portal', f.to)}>✓ I applied on the website: add to my sheet</button>
                </div>
              )}
            </EmailBox>
          </div>
          <div className="card">
            <h3>🎯 Interview preparation</h3>
            <p className="muted small">Likely questions with answers, picked for this job's skills.</p>
            {d.prep_id && <Link className="btn full" to={`/interview-prep/${d.prep_id}`}>Open questions & answers</Link>}
            <button className="btn full" onClick={prep} disabled={busy === 'prep'}>{d.prep_id ? '↻ Rebuild questions' : 'Prepare interview questions'}</button>
          </div>
        </div>
      </div>
    </div>
  )
}
