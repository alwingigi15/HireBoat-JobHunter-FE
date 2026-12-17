import { useState } from 'react'
import { Link } from 'react-router-dom'
import { api } from '../api'
import AuthCard from '../components/AuthCard.jsx'

// Log in with the email and password you registered with.
export default function Login({ onAuth }) {
  const [form, setForm] = useState({ email: '', password: '' })
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value })

  const submit = async (e) => {
    e.preventDefault()
    setError('')
    setBusy(true)
    try {
      const user = await api('/auth/login', { method: 'POST', body: form })
      await onAuth(user)
    } catch (err) {
      setError(err.message)
      setBusy(false)
    }
  }

  return (
    <AuthCard
      title="Log in"
      subtitle="Welcome back! Log in to see your jobs and applications."
      footer={<>New to HireBoat? <Link to="/register">Create an account</Link></>}
    >
      <form className="stack tight" onSubmit={submit} noValidate>
        {error && <div className="error" role="alert">{error}</div>}
        <label>
          Email
          <input type="email" autoComplete="email" value={form.email} onChange={set('email')} required autoFocus />
        </label>
        <label>
          Password
          <input type="password" autoComplete="current-password" value={form.password} onChange={set('password')} required />
        </label>
        <button className="btn primary full big" type="submit" disabled={busy || !form.email || !form.password}>
          {busy ? 'Logging in…' : 'Log in'}
        </button>
      </form>
    </AuthCard>
  )
}
