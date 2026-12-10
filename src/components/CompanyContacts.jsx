import { useState } from 'react'
import { api, copyText } from '../api'
import { useApp } from '../App.jsx'

const enc = encodeURIComponent
const KIND = {
  hr: { label: 'HR / careers', cls: 'ok' },
  person: { label: 'person', cls: '' },
  general: { label: 'general inbox', cls: '' },
  guess: { label: 'guess – not verified', cls: 'miss' },
}
const domainOf = (url) => {
  try {
    return new URL(url).hostname.replace(/^www\./, '')
  } catch {
    return ''
  }
}

// Official website, LinkedIn page and HR emails of the job's company, so you can send your résumé directly.
export default function CompanyContacts({ job, contacts, loading, onChange, onUseEmail, onSearch }) {
  const { toast } = useApp()
  const [edit, setEdit] = useState(false)
  const [site, setSite] = useState('')
  const [li, setLi] = useState('')
  const c = contacts || { emails: [], notes: [] }
  const domain = domainOf(c.website)
  const company = job.company

  const startEdit = () => {
    setSite(c.website || '')
    setLi(c.linkedin || '')
    setEdit(true)
  }
  const saveEdit = async () => {
    try {
      await api(`/jobs/${job.id}`, { method: 'PATCH', body: { company_website: site, company_linkedin: li } })
      setEdit(false)
      onChange({ ...c, website: site, linkedin: li })
      if (site.trim() && site.trim() !== c.website) onSearch(true) // new website: look for emails on it
    } catch (e) {
      toast(e.message, 'err')
    }
  }

  // Search links open in your browser (LinkedIn and Google don't allow apps to read them).
  const links = [
    ['LinkedIn: HR & recruiters', `https://www.linkedin.com/search/results/people/?keywords=${enc(`${company} HR recruiter talent acquisition`)}`],
    !c.linkedin && ['LinkedIn: company page', `https://www.linkedin.com/search/results/companies/?keywords=${enc(company)}`],
    domain
      ? ['Google: HR emails', `https://www.google.com/search?q=${enc(`"@${domain}" (hr OR careers OR recruitment OR hiring OR talent)`)}`]
      : ['Google: HR email', `https://www.google.com/search?q=${enc(`"${company}" HR email careers`)}`],
    !c.website && ['Google: official website', `https://www.google.com/search?q=${enc(`${company} official website`)}`],
    domain && ['Google: careers page', `https://www.google.com/search?q=${enc(`site:${domain} careers OR jobs OR "join us"`)}`],
  ].filter(Boolean)

  return (
    <div className="card">
      <div className="card-head">
        <h3>🏢 Contact {company} directly</h3>
        <button className="btn small ghost" onClick={() => onSearch(true)} disabled={loading} title="Search the company website again">
          {loading ? 'Searching…' : '↻ Search again'}
        </button>
      </div>

      {loading && !c.checked && <p className="muted small">Looking for the company's official website, HR emails and LinkedIn page… (up to ~25 s)</p>}

      {!edit ? (
        <div className="contact-rows">
          <div className="contact-row">
            <span className="muted small">Website</span>
            {c.website ? <a href={c.website} target="_blank" rel="noreferrer">{domain || c.website} ↗</a> : <span className="muted small">{c.checked ? 'not found' : '…'}</span>}
          </div>
          <div className="contact-row">
            <span className="muted small">LinkedIn</span>
            {c.linkedin ? (
              <a href={c.linkedin} target="_blank" rel="noreferrer">Company page ↗</a>
            ) : (
              <a className="small" href={`https://www.linkedin.com/search/results/companies/?keywords=${enc(company)}`} target="_blank" rel="noreferrer">Search on LinkedIn ↗</a>
            )}
          </div>
          <button className="btn small ghost" onClick={startEdit}>✎ Wrong or missing? Edit website / LinkedIn</button>
        </div>
      ) : (
        <div className="stack tight">
          <label className="small">Official website
            <input value={site} onChange={(e) => setSite(e.target.value)} placeholder="acme.com" />
          </label>
          <label className="small">LinkedIn company page
            <input value={li} onChange={(e) => setLi(e.target.value)} placeholder="https://www.linkedin.com/company/acme/" />
          </label>
          <div className="row">
            <button className="btn primary small" onClick={saveEdit}>Save{site.trim() && site.trim() !== c.website ? ' & find emails' : ''}</button>
            <button className="btn small ghost" onClick={() => setEdit(false)}>Cancel</button>
          </div>
        </div>
      )}

      {c.emails.length > 0 && (
        <>
          <h4 className="contact-sub">Emails to send your résumé to</h4>
          <ul className="contact-emails">
            {c.emails.map((e) => (
              <li key={e.address}>
                <div>
                  <b className={e.kind === 'guess' ? 'muted' : ''}>{e.address}</b>
                  <div className="small muted">
                    <span className={`chip ${KIND[e.kind]?.cls || ''}`}>{KIND[e.kind]?.label || e.kind}</span> {e.source}
                  </div>
                </div>
                <div className="row">
                  <button className="btn small" onClick={() => onUseEmail(e.address)} title="Put this address in the email's To field">Use</button>
                  <button className="btn small ghost" onClick={async () => { await copyText(e.address); toast('Email address copied') }}>Copy</button>
                </div>
              </li>
            ))}
          </ul>
          {c.emails.some((e) => e.kind === 'guess') && (
            <p className="muted small">"Guess" addresses are the usual HR inboxes for this domain (the domain accepts email, but the exact address isn't confirmed). Prefer a found address. If you use a guess, you can put the others in CC.</p>
          )}
        </>
      )}
      {c.checked && c.emails.length === 0 && !loading && <p className="muted small">No email found on the company website. Try the links below or message a recruiter on LinkedIn.</p>}

      {c.notes?.length > 0 && <ul className="small muted contact-notes">{c.notes.map((n) => <li key={n}>{n}</li>)}</ul>}

      <h4 className="contact-sub">Find more contacts</h4>
      <div className="row">
        {links.map(([label, href]) => (
          <a key={label} className="btn small" href={href} target="_blank" rel="noreferrer">{label} ↗</a>
        ))}
      </div>
      <p className="muted small">Tip: also send a short LinkedIn message to a recruiter or the hiring manager at {company} mentioning that you applied. It often gets a faster reply than email.</p>
    </div>
  )
}
