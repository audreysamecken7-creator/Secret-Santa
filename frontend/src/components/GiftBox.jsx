/**
 * Grand cadeau animé pour la page de révélation.
 *  - state="closed"  : le cadeau tremble doucement (impatience !)
 *  - state="opening" : le couvercle s'envole, un halo doré jaillit
 */
export default function GiftBox({ state = 'closed', className = '' }) {
  const opening = state === 'opening' || state === 'open';
  return (
    <div className={`relative mx-auto w-56 sm:w-64 ${className}`} aria-hidden="true">
      <div
        className="absolute inset-x-0 top-1/3 mx-auto h-56 w-56 rounded-full bg-gold/40 blur-3xl transition-all duration-1000"
        style={{ opacity: opening ? 1 : 0.25, transform: opening ? 'scale(1.6)' : 'scale(0.8)' }}
      />
      {opening && (
        <svg viewBox="-100 -100 200 200" className="absolute inset-x-0 -top-10 mx-auto h-72 w-72 animate-[spin_18s_linear_infinite] opacity-70">
          {Array.from({ length: 12 }, (_, i) => (
            <path key={i} d="M0 0 L-6 -95 L6 -95 Z" fill="#ECD3A0" opacity="0.5" transform={`rotate(${i * 30})`} />
          ))}
        </svg>
      )}
      <svg viewBox="0 0 200 200" overflow="visible" className={`relative ${state === 'closed' ? 'animate-wobble' : ''}`} style={{ transformOrigin: '50% 90%' }}>
        <g>
          <rect x="30" y="86" width="140" height="104" rx="6" fill="#A51D2D" />
          <rect x="30" y="86" width="140" height="104" rx="6" fill="url(#boxShade)" />
          <rect x="91" y="86" width="18" height="104" fill="#D6AD60" />
          <rect x="30" y="128" width="140" height="14" fill="#D6AD60" opacity="0.9" />
        </g>
        <g
          style={{
            transition: 'transform 1.1s cubic-bezier(.2,.9,.3,1.2)',
            transform: opening ? 'translate(18px, -120px) rotate(18deg)' : 'none',
            transformOrigin: '100px 80px',
          }}
        >
          <rect x="22" y="64" width="156" height="28" rx="6" fill="#8d1826" />
          <rect x="91" y="64" width="18" height="28" fill="#D6AD60" />
          <path d="M100 64 C 86 36, 52 34, 60 54 C 66 66, 88 64, 100 64Z" fill="#D6AD60" />
          <path d="M100 64 C 114 36, 148 34, 140 54 C 134 66, 112 64, 100 64Z" fill="#D6AD60" />
          <circle cx="100" cy="62" r="8" fill="#ECD3A0" />
        </g>
        <defs>
          <linearGradient id="boxShade" x1="0" x2="1">
            <stop offset="0" stopColor="#000" stopOpacity="0.15" />
            <stop offset="0.5" stopColor="#000" stopOpacity="0" />
            <stop offset="1" stopColor="#000" stopOpacity="0.2" />
          </linearGradient>
        </defs>
      </svg>
    </div>
  );
}
