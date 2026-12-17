// Tiny fetch wrapper for the HireBoat Go API. The login is an HttpOnly cookie, sent automatically.
//
// Always same-origin "/api/...":
//  - local development: vite.config.js proxies /api to the Go backend on :8082
//  - Vercel: vercel.json proxies /api/* to the Render backend
// The browser therefore only talks to the frontend's own domain: no CORS, and the login cookie works.
// (Don't call the Render URL directly from the browser – it is another site, so CORS and cookies break.)
const API_BASE = ''

export class ApiError extends Error {
  constructor(message, status) {
    super(message)
    this.status = status // 0 = the request never got an answer (backend down / blocked by CORS)
  }
}

// Fired when the backend says "not logged in" (401) – App clears the user and shows the login page.
export const LOGGED_OUT_EVENT = 'hireboat:logged-out'

// Requests where a 401 just means "wrong email/password", not "you are logged out".
const AUTH_SUBMISSIONS = ['/auth/login', '/auth/register']

// App listens for this event and sends you to the login page (keeping the page you were on to return to).
function handleUnauthorized() {
  window.dispatchEvent(new Event(LOGGED_OUT_EVENT))
}

export async function api(path, { method = 'GET', body, form } = {}) {
  const headers = {}
  let payload
  if (form) payload = form
  else if (body !== undefined) {
    headers['Content-Type'] = 'application/json'
    payload = JSON.stringify(body)
  }

  let res
  try {
    res = await fetch(`${API_BASE}/api${path}`, { method, headers, body: payload, credentials: 'same-origin' })
  } catch {
    throw new ApiError("Can't reach the HireBoat backend (it may be starting up – try again in a minute).", 0)
  }

  if (res.status === 204) return null
  const data = await res.json().catch(() => null)
  if (!res.ok) {
    if (res.status === 401 && !AUTH_SUBMISSIONS.includes(path)) handleUnauthorized()
    throw new ApiError(data?.error || `Request failed (${res.status})`, res.status)
  }
  // The backend answers {"message": "...", "data": ...} (utils.SuccessResponse): return just the data.
  return data && typeof data === 'object' && 'data' in data ? data.data : data
}

// URL for downloads/previews opened in a new tab.
export const fileUrl = (path) => `${API_BASE}/api${path}`

export const pct = (v) => `${Math.round((v || 0) * 100)}%`

export const fmtDate = (s) => {
  if (!s) return ''
  let iso = s
  if (s.length === 10) iso = s + 'T00:00:00' // plain date → local midnight
  else if (!/[zZ]|[+-]\d\d:?\d\d$/.test(s)) iso = s.replace(' ', 'T') + 'Z' // SQLite UTC timestamp
  const d = new Date(iso)
  return isNaN(d) ? s : d.toLocaleDateString(undefined, { day: '2-digit', month: 'short', year: 'numeric' })
}

export async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text)
  } catch {
    // Fallback for browsers that block the clipboard API
    const ta = document.createElement('textarea')
    ta.value = text
    document.body.appendChild(ta)
    ta.select()
    document.execCommand('copy')
    ta.remove()
  }
}

// Does `text` mention a skill? Uses the same spellings (aliases) as the backend matcher.
export function hasSkill(text, skill) {
  if (skill.name === 'Go' && /(^|[^A-Za-z0-9])Go($|[^A-Za-z0-9\-'])/.test(text)) return true
  const lower = text.toLowerCase()
  return skill.aliases.some((a) => {
    const esc = a.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    return new RegExp(`(^|[^a-z0-9+#])${esc}($|[^a-z0-9+#])`).test(lower)
  })
}

// "0 8 * * *" → "8:00 AM" (falls back to the raw text for complex schedules)
export function cronText(spec) {
  const m = /^(\d{1,2})\s+(\d{1,2})\s+\*\s+\*\s+\*$/.exec((spec || '').trim())
  if (!m) return spec
  const h = Number(m[2]), min = m[1].padStart(2, '0')
  return `${h % 12 || 12}:${min} ${h < 12 ? 'AM' : 'PM'}`
}
