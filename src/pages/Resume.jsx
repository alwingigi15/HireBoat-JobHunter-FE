import { useEffect, useRef, useState } from 'react'
import { api, fileUrl, fmtDate } from '../api'
import { useApp } from '../App.jsx'

export default function Resume() {
  const { toast } = useApp()
  const [cur, setCur] = useState(null)
  const [versions, setVersions] = useState([])
  const [busy, setBusy] = useState('')
  const [edit, setEdit] = useState(false)
  const [text, setText] = useState('')
  const [skills, setSkills] = useState('')
  const [note, setNote] = useState('')
  const fileRef = useRef()

  const load = async () => {
    const [c, v] = await Promise.all([api('/resumes/current'), api('/resumes')])
    setCur(c)
    setVersions(v)
    setText(c?.content || '')
  }
  useEffect(() => { load().catch((e) => toast(e.message, 'err')) }, [])

  const upload = async (e) => {
    const file = e.target.files[0]
    if (!file) return
    const form = new FormData()
    form.append('file', file)
    setBusy('upload')
    try {
      await api('/resumes/upload', { method: 'POST', form })
      toast('Résumé uploaded. Skills were extracted and saved jobs re-scored.')
      await load()
    } catch (err) {
      toast(err.message, 'err')
    } finally {
      setBusy('')
      fileRef.current.value = ''
    }
  }

  const saveUpdate = async (onlySkills) => {
    setBusy('update')
    try {
      const add = skills.split(',').map((s) => s.trim()).filter(Boolean)
      await api('/resumes/update', { method: 'POST', body: { content: onlySkills ? '' : text, add_skills: add, note } })
      toast('New résumé version saved')
      setSkills('')
      setNote('')
      setEdit(false)
      await load()
    } catch (err) {
      toast(err.message, 'err')
    } finally {
      setBusy('')
    }
  }

  const activate = async (id) => {
    await api(`/resumes/${id}/activate`, { method: 'POST' })
    toast('Version activated')
    load()
  }

  return (
    <div className="page">
      <header className="page-head">
        <div>
          <h1>My Résumé</h1>
          <p className="muted">Your master résumé. Every tailored version is generated from the current one.</p>
        </div>
        <div className="row">
          <input ref={fileRef} type="file" accept=".pdf,.docx,.txt,.md" onChange={upload} hidden />
          <button className="btn primary" onClick={() => fileRef.current.click()} disabled={busy === 'upload'}>
            {busy === 'upload' ? 'Uploading & reading…' : cur ? '⬆ Upload new résumé' : '⬆ Upload my résumé'}
          </button>
        </div>
      </header>

      {!cur ? (
        <div className="card empty">
          <p><b>Upload your existing résumé to get started</b> (PDF, DOCX or TXT).</p>
          <p className="muted small">HireBoat reads it, extracts your skills, and uses them to find and score matching jobs.</p>
        </div>
      ) : (
        <div className="grid-2 wide-left">
          <div className="card">
            <div className="card-head">
              <h3>Current: version {cur.version} <span className="muted small">· {cur.filename} · {fmtDate(cur.created_at)}</span></h3>
              <button className="btn small ghost" onClick={() => setEdit((e) => !e)}>{edit ? 'Cancel' : '✎ Edit text'}</button>
            </div>
            {edit ? (
              <>
                <textarea className="mono" rows={26} value={text} onChange={(e) => setText(e.target.value)} />
                <label>What changed? (optional)<input value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. Added AWS certification, new project" /></label>
                <button className="btn primary" onClick={() => saveUpdate(false)} disabled={busy === 'update'}>Save as new version</button>
              </>
            ) : (
              <pre className="resume-preview">{cur.content}</pre>
            )}
          </div>
          <div className="stack">
            <div className="card">
              <h3>Your skills ({cur.skills.length})</h3>
              <div className="chips">{cur.skills.map((s) => <span key={s} className="chip ok">{s}</span>)}</div>
            </div>
            <div className="card">
              <h3>Learned something new?</h3>
              <p className="muted small">Add new skills and they're appended to your résumé as a new version. Job matching uses them straight away.</p>
              <input value={skills} onChange={(e) => setSkills(e.target.value)} placeholder="Kubernetes, AWS, System Design" />
              <button className="btn primary full" onClick={() => saveUpdate(true)} disabled={!skills.trim() || busy === 'update'}>+ Add skills</button>
            </div>
            <div className="card">
              <h3>Version history</h3>
              <ul className="list">
                {versions.map((v) => (
                  <li key={v.id}>
                    <div>
                      <b>v{v.version}</b> {v.is_current && <span className="pill">current</span>}
                      <div className="muted small">{fmtDate(v.created_at)} · {v.note || v.filename}</div>
                    </div>
                    <div className="row">
                      <a className="btn small ghost" href={fileUrl(`/resumes/${v.id}/download`)}>⬇</a>
                      {!v.is_current && <button className="btn small" onClick={() => activate(v.id)}>Use</button>}
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
