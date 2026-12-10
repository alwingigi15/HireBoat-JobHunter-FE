// HireBoat logo: a white sailboat on the brand-blue tile ("sail into your next job").
// Same drawing as public/favicon.svg.
export default function Logo({ size = 30, className = '' }) {
  return (
    <svg className={`logo-svg ${className}`} width={size} height={size} viewBox="0 0 64 64" role="img" aria-label="HireBoat logo">
      <rect width="64" height="64" rx="14" fill="#2a78d6" />
      {/* main sail and front sail */}
      <path d="M34 11 L34 38 L50 38 Z" fill="#fff" stroke="#fff" strokeWidth="2" strokeLinejoin="round" />
      <path d="M30 17 L30 38 L17 38 Z" fill="#fff" fillOpacity="0.85" stroke="#fff" strokeOpacity="0.85" strokeWidth="2" strokeLinejoin="round" />
      {/* hull */}
      <path d="M11 43 H53 L46 52 H18 Z" fill="#fff" stroke="#fff" strokeWidth="2" strokeLinejoin="round" />
    </svg>
  )
}
