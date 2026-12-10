import { createContext, useCallback, useContext, useEffect, useState } from 'react'
import { Navigate, NavLink, Route, Routes } from 'react-router-dom'
import { api } from './api'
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
  const { me } = useApp()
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
            <span className="avatar">{(me?.name || 'Y')[0].toUpperCase()}</span>
            <div>
              <div className="me-name">{me?.name || 'Your profile'}</div>
              <div className="muted small">{me?.email || 'Add your details in Settings'}</div>
            </div>
          </div>
        </div>
      </aside>
      <main className="content">{children}</main>
    </div>
  )
}

export default function App() {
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
      setError(e.message)
    }
  }, [])

  useEffect(() => { refreshMe() }, [refreshMe])

  if (error) {
    return (
      <div className="center-screen">
        <div className="card" style={{ maxWidth: 460 }}>
          <h3>Can't reach the HireBoat backend</h3>
          <p className="muted">Start it first: open a terminal in <code>backend</code> and run <code>go run .</code>, then refresh this page.</p>
          <button className="btn primary" onClick={refreshMe}>Retry</button>
        </div>
      </div>
    )
  }
  if (!me) return <div className="center-screen">Loading…</div>

  const ctx = { me, refreshMe, toast }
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
