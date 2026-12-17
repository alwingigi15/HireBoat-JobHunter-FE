import Logo from './Logo.jsx'

// Shared frame of the Login and Register pages.
export default function AuthCard({ title, subtitle, footer, children }) {
  return (
    <div className="auth-screen">
      <div className="auth-brand">
        <Logo size={40} /> HireBoat
      </div>
      <div className="card auth-card">
        <div>
          <h2>{title}</h2>
          {subtitle && <p className="muted">{subtitle}</p>}
        </div>
        {children}
      </div>
      {footer && <p className="muted auth-foot">{footer}</p>}
    </div>
  )
}
