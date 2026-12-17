import { createContext, useCallback, useContext, useEffect, useState } from 'react'
import { Navigate, NavLink, Route, Routes, useLocation } from 'react-router-dom'
import { api, LOGGED_OUT_EVENT } from './api'
import Login from './pages/Login.jsx'
import Register from './pages/Register.jsx'
import Welcome from './pages/Welcome.jsx'
import Dashboard from './pages/Dashboard.jsx'
import Jobs from './pages/Jobs.jsx'
import JobDetail from './pages/JobDetail.jsx'
import PasteJob from './pages/PasteJob.jsx'
import Resume from './pages/Resume.jsx'
import Applications from './pages/Applications.jsx'
import InterviewPrep from './pages/InterviewPrep.jsx'
import Settings from './pages/Settings.jsx'
import Logo from './components/Logo.jsx'

const AppCtx = createContext(null)
export const useApp = () => useContext(AppCtx)

function Toasts({ items }) {
  return (
    <div className="toasts" role="status" aria-live="polite">
      {items.map((t) => <div key={t.id} className={`toast ${t.type}`}>{t.msg}</div>)}
    </div>
  )
}

const NAV = [
  ['/jobs', 'Jobs for me', '🔎'],
  ['/paste-job', 'Paste a job', '📋'],
  ['/resume', 'My Résumé', '📄'],
  ['/applications', 'Applications Sheet', '🗂️'],
  ['/interview-prep', 'Interview Prep', '🎯'],
  ['/dashboard', 'Dashboard', '📊'],
  ['/settings', 'Settings', '⚙️'],
]

function Layout({ children }) {
  const { me, user, logout } = useApp()
  return (
    <div className="shell">
      <aside className="sidebar">
        <div className="brand"><Logo size={30} /> HireBoat</div>
        <nav>
          {NAV.map(([to, label, icon]) => (
            <NavLink key={to} to={to} className={({ isActive }) => (isActive ? 'active' : '')}>
              <span aria-hidden>{icon}</span> {label}
            </NavLink>
          ))}
        </nav>
        <div className="sidebar-foot">
          <div className="me">
            <div className="me-info">
              <span className="avatar">{(me?.name || user?.name || 'Y')[0].toUpperCase()}</span>
              <div>
                <div className="me-name">{me?.name || user?.name || 'Your profile'}</div>
                <div className="muted small">{user?.email}</div>
              </div>
            </div>
            <button className="btn ghost small" onClick={logout} title="Log out">Log out</button>
          </div>
        </div>
      </aside>
      <main className="content">{children}</main>
    </div>
  )
}

// Shown when you're not logged in. After login/register you land on the page you tried to open.
function AuthRoutes({ onAuth }) {
  const location = useLocation()
  const from = location.state?.from
  return (
    <Routes>
      <Route path="/login" element={<Login onAuth={onAuth} />} />
      <Route path="/register" element={<Register onAuth={onAuth} />} />
      <Route path="*" element={<Navigate to="/login" replace state={{ from: from || location.pathname }} />} />
    </Routes>
  )
}

// After logging in, /login and /register send you on to the page you originally opened.
function AfterAuth() {
  const from = useLocation().state?.from
  const ok = from && !['/login', '/register'].includes(from)
  return <Navigate to={ok ? from : '/jobs'} replace />
}

export default function App() {
  const [user, setUser] = useState(undefined) // undefined = checking, null = logged out
  const [me, setMe] = useState(null)
  const [error, setError] = useState('')
  const [toasts, setToasts] = useState([])

  const toast = useCallback((msg, type = 'ok') => {
    const id = Math.random()
    setToasts((t) => [...t, { id, msg, type }])
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), type === 'err' ? 7000 : 3500)
  }, [])

  const refreshMe = useCallback(async () => {
    try {
      setMe(await api('/me'))
      setError('')
    } catch (e) {
      if (e.status !== 401) setError(e.message)
    }
  }, [])

  // Who is logged in? (401 = nobody → login page)
  const checkLogin = useCallback(async () => {
    try {
      setUser(await api('/auth/user'))
      setError('')
      await refreshMe()
    } catch (e) {
      // 401 = not logged in. Backend not reachable (status 0) → still show the login page;
      // the error is shown as a message, and logging in tells you if the backend is still down.
      setUser(null)
      setError('')
      if (e.status !== 401) toast(e.message, 'err')
    }
  }, [refreshMe, toast])

  useEffect(() => { checkLogin() }, [checkLogin])

  // Session expired while using the app → back to the login page.
  useEffect(() => {
    const onLoggedOut = () => { setUser(null); setMe(null) }
    window.addEventListener(LOGGED_OUT_EVENT, onLoggedOut)
    return () => window.removeEventListener(LOGGED_OUT_EVENT, onLoggedOut)
  }, [])

  const onAuth = useCallback(async (u) => {
    setMe(null)
    setUser(u)
    await refreshMe()
  }, [refreshMe])

  const logout = useCallback(async () => {
    try { await api('/auth/logout', { method: 'POST' }) } catch { /* logged out anyway */ }
    setUser(null)
    setMe(null)
  }, [])

  if (error) {
    return (
      <div className="center-screen">
        <div className="card" style={{ maxWidth: 460 }}>
          <h3>Can't reach the HireBoat backend</h3>
          <p className="muted">{error}</p>
          <p className="muted small">Running locally? Start it with <code>go run .</code> in <code>backend</code>. On Render's free plan the backend sleeps when idle and needs up to a minute to wake up.</p>
          <button className="btn primary" onClick={checkLogin}>Retry</button>
        </div>
      </div>
    )
  }
  if (user === undefined) return <div className="center-screen">Loading…</div>
  if (user === null) {
    return (
      <AppCtx.Provider value={{ me: null, user: null, refreshMe, toast, logout }}>
        <Toasts items={toasts} />
        <AuthRoutes onAuth={onAuth} />
      </AppCtx.Provider>
    )
  }
  if (!me) return <div className="center-screen">Loading…</div>

  const ctx = { me, user, refreshMe, toast, logout }
  return (
    <AppCtx.Provider value={ctx}>
      <Toasts items={toasts} />
      {!me.has_resume ? (
        <Routes>
          <Route path="*" element={<Welcome />} />
        </Routes>
      ) : (
        <Layout>
          <Routes>
            <Route path="/" element={<Navigate to="/jobs" replace />} />
            <Route path="/login" element={<AfterAuth />} />
            <Route path="/register" element={<AfterAuth />} />
            <Route path="/jobs" element={<Jobs />} />
            <Route path="/jobs/:id" element={<JobDetail />} />
            <Route path="/paste-job" element={<PasteJob />} />
            <Route path="/resume" element={<Resume />} />
            <Route path="/applications" element={<Applications />} />
            <Route path="/interview-prep" element={<InterviewPrep />} />
            <Route path="/interview-prep/:id" element={<InterviewPrep />} />
            <Route path="/dashboard" element={<Dashboard />} />
            <Route path="/settings" element={<Settings />} />
            <Route path="*" element={<Navigate to="/jobs" replace />} />
          </Routes>
        </Layout>
      )}
    </AppCtx.Provider>
  )
}
