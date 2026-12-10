// One-click searches on LinkedIn, Naukri, Indeed and Glassdoor for your titles, locations and experience.
// These open the sites in your browser (free, allowed, and they show the freshest jobs).
// Found something good? Use "+ Add job" to paste it into HireBoat and get a matching résumé.

const enc = encodeURIComponent
const slug = (s) => s.toLowerCase().trim().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')
const isRemote = (l) => /^remote$/i.test(l.trim())

function linkedin(t, l, exp, country) {
  // f_E: 1 internship, 2 entry, 3 associate, 4 mid-senior · f_TPR: posted in the last 7 days · f_WT=2: remote
  const level = exp <= 1 ? '1,2' : exp <= 4 ? '2,3' : '3,4'
  const loc = l && !isRemote(l) ? l : country
  return `https://www.linkedin.com/jobs/search/?keywords=${enc(t)}&location=${enc(loc)}&f_TPR=r604800&f_E=${enc(level)}${l && isRemote(l) ? '&f_WT=2' : ''}`
}
function naukri(t, l, exp) {
  const where = l && !isRemote(l) ? `-in-${slug(l)}` : ''
  return `https://www.naukri.com/${slug(t)}-jobs${where}?experience=${exp}${l && isRemote(l) ? '&wfhType=2' : ''}`
}
function indeed(t, l, india) {
  return `https://${india ? 'in.' : 'www.'}indeed.com/jobs?q=${enc(t)}&l=${enc(l || '')}&fromage=7`
}
function glassdoor(t, l, india) {
  return `https://www.glassdoor.${india ? 'co.in' : 'com'}/Job/jobs.htm?sc.keyword=${enc(t)}&locKeyword=${enc(l || '')}`
}

export default function PortalLinks({ settings, country }) {
  const titles = settings.job_titles.split(',').map((s) => s.trim()).filter(Boolean)
  const locs = settings.locations.split(',').map((s) => s.trim()).filter(Boolean)
  const exp = settings.experience_years || 0
  const india = /india/i.test(country || '')
  const firstLoc = locs[0] || ''
  if (!titles.length) return null
  return (
    <div className="card">
      <div className="card-head">
        <h3>Search directly on the job sites</h3>
        <span className="muted small">opens in a new tab · last 7 days · {exp} yrs experience</span>
      </div>
      <p className="muted small">These sites have the most jobs but don't allow apps to search them, so these buttons open the search for you. Found a good one? Click <b>+ Add job</b> and paste it to get a matching résumé.</p>
      <div className="portal-grid">
        {titles.map((t) => (
          <div key={t} className="portal-row">
            <b>{t}</b>
            <div className="row">
              {(locs.length ? locs : ['']).map((l) => (
                <span key={l} className="row portal-loc">
                  {locs.length > 1 && <span className="muted small">{l}:</span>}
                  <a className="btn small" href={linkedin(t, l, exp, country)} target="_blank" rel="noreferrer">LinkedIn</a>
                  {india && <a className="btn small" href={naukri(t, l, exp)} target="_blank" rel="noreferrer">Naukri</a>}
                  <a className="btn small" href={indeed(t, l || firstLoc, india)} target="_blank" rel="noreferrer">Indeed</a>
                  <a className="btn small" href={glassdoor(t, l || firstLoc, india)} target="_blank" rel="noreferrer">Glassdoor</a>
                </span>
              ))}
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}
