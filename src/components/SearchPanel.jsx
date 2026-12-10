import { useEffect, useState } from 'react'

const ROLE_PICKS = ['Golang', 'DevOps', 'Java', 'PHP', 'Python', 'React', 'Node.js', '.NET', 'Full Stack', 'Android', 'Flutter', 'Data Analyst', 'QA / Testing', 'Cloud / AWS']
const PLACE_PICKS_INDIA = ['Remote', 'Bengaluru', 'Kochi', 'Chennai', 'Hyderabad', 'Pune', 'Mumbai', 'Delhi NCR', 'Trivandrum', 'Coimbatore']
const PLACE_PICKS = ['Remote']
const STORE = 'hireboat.searchBox'

const split = (s) => (s || '').split(',').map((x) => x.trim()).filter(Boolean)
const has = (list, v) => list.some((x) => x.toLowerCase() === v.toLowerCase())

// Type a value and press Enter (or comma) to add it; click × to remove; click a quick pick to add it.
function ChipInput({ label, values, onChange, picks, placeholder }) {
  const [draft, setDraft] = useState('')
  const add = (v) => {
    v = v.trim().replace(/,$/, '').trim()
    if (v && !has(values, v)) onChange([...values, v])
    setDraft('')
  }
  const onKey = (e) => {
    if (e.key === 'Enter' || e.key === ',') {
      e.preventDefault()
      add(draft)
    } else if (e.key === 'Backspace' && !draft && values.length) {
      onChange(values.slice(0, -1))
    }
  }
  const rest = picks.filter((p) => !has(values, p))
  return (
    <div className="sp-field">
      <span className="sp-label">{label}</span>
      <div className="chip-input" onClick={(e) => e.currentTarget.querySelector('input')?.focus()}>
        {values.map((v) => (
          <span key={v} className="chip ok sp-chip">
            {v}
            <button type="button" aria-label={`Remove ${v}`} onClick={() => onChange(values.filter((x) => x !== v))}>×</button>
          </span>
        ))}
        <input value={draft} onChange={(e) => setDraft(e.target.value)} onKeyDown={onKey} onBlur={() => draft && add(draft)} placeholder={values.length ? 'add more…' : placeholder} />
      </div>
      {rest.length > 0 && (
        <div className="chips sp-picks">
          {rest.map((p) => <button key={p} type="button" className="chip miss add" onClick={() => add(p)}>+ {p}</button>)}
        </div>
      )}
    </div>
  )
}

// Search box on the Jobs page: roles/skills, places and experience for this search.
// Starts with your Settings and remembers what you last searched in this browser.
export default function SearchPanel({ settings, country, suggestions, searching, onSearch, onChange }) {
  const india = /india/i.test(country || '')
  const [roles, setRoles] = useState([])
  const [places, setPlaces] = useState([])
  const [exp, setExp] = useState(0)
  const [save, setSave] = useState(false)
  const [ready, setReady] = useState(false)

  useEffect(() => {
    if (!settings || ready) return
    let saved = null
    try {
      saved = JSON.parse(localStorage.getItem(STORE) || 'null')
    } catch {}
    setRoles(saved?.roles ?? split(settings.job_titles))
    setPlaces(saved?.places ?? split(settings.locations))
    setExp(saved?.exp ?? settings.experience_years ?? 0)
    setReady(true)
  }, [settings])

  useEffect(() => {
    if (!ready) return
    localStorage.setItem(STORE, JSON.stringify({ roles, places, exp }))
    onChange?.({ roles, places, exp })
  }, [roles, places, exp, ready])

  const reset = () => {
    setRoles(split(settings.job_titles))
    setPlaces(split(settings.locations))
    setExp(settings.experience_years || 0)
  }
  const submit = (e) => {
    e.preventDefault()
    onSearch({ roles, locations: places, experience_years: Number(exp) || 0, save })
  }
  if (!settings) return null
  const rolePicks = [...(suggestions || []), ...ROLE_PICKS].filter((v, i, a) => a.findIndex((x) => x.toLowerCase() === v.toLowerCase()) === i)

  return (
    <form className="card search-panel" onSubmit={submit}>
      <div className="sp-grid">
        <ChipInput label="Roles / skills" values={roles} onChange={setRoles} picks={rolePicks.slice(0, 14)} placeholder="e.g. Golang, DevOps, Java… press Enter" />
        <ChipInput label="Places" values={places} onChange={setPlaces} picks={india ? PLACE_PICKS_INDIA : PLACE_PICKS} placeholder="e.g. Remote, Bengaluru… (empty = anywhere)" />
        <div className="sp-field sp-exp">
          <span className="sp-label">Experience</span>
          <div className="row">
            <input type="number" min="0" max="40" value={exp} onChange={(e) => setExp(e.target.value === '' ? '' : Math.max(0, Math.min(40, Number(e.target.value))))} aria-label="Years of experience" />
            <span className="muted small">years</span>
          </div>
          <span className="muted small">{settings.hide_senior ? 'Jobs needing much more experience are hidden.' : 'Senior jobs are shown too (Settings).'}</span>
        </div>
      </div>
      <div className="row-between">
        <div className="row">
          <label className="check small"><input type="checkbox" checked={save} onChange={(e) => setSave(e.target.checked)} /> Also use these for my automatic morning/evening searches</label>
          <button type="button" className="btn small ghost" onClick={reset} title="Go back to the roles, places and experience in Settings">↺ Reset to my settings</button>
        </div>
        <button className="btn primary" disabled={searching || roles.length === 0}>
          {searching ? 'Searching… (up to a minute)' : `🔎 Search ${roles.length ? roles.length + ' role' + (roles.length > 1 ? 's' : '') : ''}${places.length ? ` in ${places.length} place${places.length > 1 ? 's' : ''}` : ''}`}
        </button>
      </div>
    </form>
  )
}
