import { useState } from 'react'
import { Link } from 'react-router-dom'
import { api } from '../api'
import AuthCard from '../components/AuthCard.jsx'

// Create an account: name, email and password only.
export default function Register({ onAuth }) {
  const [form, setForm] = useState({ name: '', email: '', password: '' })
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value })

  const submit = async (e) => {
    e.preventDefault()
    setError('')
    if (form.password.length < 8) {
      setError('Password must be at least 8 characters')
      return
    }
    setBusy(true)
    try {
      const user = await api('/auth/register', { method: 'POST', body: form })
      await onAuth(user)
    } catch (err) {
      setError(err.message)
      setBusy(false)
    }
  }

  return (
    <AuthCard
      title="Create your account"
      subtitle="Free forever. Your résumé, jobs and applications are saved to your account."
      footer={<>Already have an account? <Link to="/login">Log in</Link></>}
    >
      <form className="stack tight" onSubmit={submit} noValidate>
        {error && <div className="error" role="alert">{error}</div>}
        <label>
          Name
          <input autoComplete="name" value={form.name} onChange={set('name')} maxLength={100} required autoFocus />
        </label>
        <label>
          Email
          <input type="email" autoComplete="email" value={form.email} onChange={set('email')} required />
        </label>
        <label>
          Password
          <input type="password" autoComplete="new-password" value={form.password} onChange={set('password')} minLength={8} maxLength={72} required />
          <span className="muted small">At least 8 characters</span>
        </label>
        <button className="btn primary full big" type="submit" disabled={busy || !form.name.trim() || !form.email || !form.password}>
          {busy ? 'Creating account…' : 'Create account'}
        </button>
      </form>
    </AuthCard>
  )
}
