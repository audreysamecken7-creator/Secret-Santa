/** Sapin stylisé, géométrique. */
export function Tree({ className = '', star = true, ...svgProps }) {
  return (
    <svg viewBox="0 0 120 170" className={className} aria-hidden="true" {...svgProps}>
      <rect x="53" y="140" width="14" height="24" rx="2" fill="#5a3a22" />
      <path d="M60 20 L104 92 H16 Z" fill="#1d6346" />
      <path d="M60 46 L112 128 H8 Z" fill="#164B35" />
      <path d="M60 78 L118 148 H2 Z" fill="#103a29" />
      <path d="M30 104 Q60 118 92 100" stroke="#D6AD60" strokeWidth="2" fill="none" opacity="0.8" />
      <path d="M22 134 Q62 150 104 128" stroke="#D6AD60" strokeWidth="2" fill="none" opacity="0.8" />
      {[
        [44, 74, '#A51D2D'],
        [74, 86, '#D6AD60'],
        [36, 116, '#D6AD60'],
        [82, 112, '#A51D2D'],
        [60, 98, '#FFF8ED'],
        [56, 136, '#A51D2D'],
      ].map(([cx, cy, fill], i) => (
        <circle key={i} cx={cx} cy={cy} r="3.6" fill={fill} className="animate-twinkle" style={{ color: fill, animationDelay: `${i * 0.4}s` }} />
      ))}
      {star && <path d="M60 4 l4.2 8.6 9.4 1.4 -6.8 6.6 1.6 9.4 -8.4 -4.4 -8.4 4.4 1.6 -9.4 -6.8 -6.6 9.4 -1.4z" fill="#D6AD60" />}
    </svg>
  );
}

function Gift({ x, y, w, h, box, ribbon, lid }) {
  const lidH = h * 0.2;
  return (
    <g>
      <rect x={x} y={y + lidH} width={w} height={h - lidH} rx="4" fill={box} />
      <rect x={x - 4} y={y} width={w + 8} height={lidH + 2} rx="4" fill={lid} />
      <rect x={x + w / 2 - w * 0.07} y={y} width={w * 0.14} height={h} fill={ribbon} />
      <rect x={x} y={y + lidH + (h - lidH) * 0.42} width={w} height={w * 0.1} fill={ribbon} opacity="0.85" />
      <path
        d={`M${x + w / 2} ${y} c ${-w * 0.08} ${-h * 0.32} ${-w * 0.42} ${-h * 0.3} ${-w * 0.3} ${-h * 0.06} c ${w * 0.08} ${h * 0.12} ${w * 0.24} ${h * 0.08} ${w * 0.3} ${h * 0.06}z
            M${x + w / 2} ${y} c ${w * 0.08} ${-h * 0.32} ${w * 0.42} ${-h * 0.3} ${w * 0.3} ${-h * 0.06} c ${-w * 0.08} ${h * 0.12} ${-w * 0.24} ${h * 0.08} ${-w * 0.3} ${h * 0.06}z`}
        fill={ribbon}
      />
      <circle cx={x + w / 2} cy={y + 1} r={w * 0.06} fill={ribbon} />
    </g>
  );
}

/** Illustration centrale : cadeaux au pied de sapins, sous les étoiles. */
export function GiftScene({ className = '' }) {
  return (
    <svg viewBox="0 0 420 300" className={className} role="img" aria-label="Cadeaux de Noël au pied des sapins">
      <defs>
        <radialGradient id="glow" cx="50%" cy="70%" r="60%">
          <stop offset="0%" stopColor="#D6AD60" stopOpacity="0.35" />
          <stop offset="100%" stopColor="#D6AD60" stopOpacity="0" />
        </radialGradient>
      </defs>
      <ellipse cx="210" cy="240" rx="200" ry="56" fill="url(#glow)" />
      <Tree x={6} y={110} width={110} height={156} opacity="0.9" />
      <Tree x={294} y={78} width={132} height={188} />
      <ellipse cx="210" cy="276" rx="180" ry="14" fill="#FFF8ED" opacity="0.12" />
      <g className="animate-float" style={{ transformOrigin: '210px 220px' }}>
        <Gift x={120} y={150} w={110} h={120} box="#A51D2D" lid="#8d1826" ribbon="#D6AD60" />
        <Gift x={222} y={190} w={84} h={80} box="#164B35" lid="#0f3a28" ribbon="#ECD3A0" />
        <Gift x={84} y={214} w={58} h={58} box="#FFF8ED" lid="#efe3cf" ribbon="#A51D2D" />
        <Gift x={292} y={226} w={48} h={46} box="#D6AD60" lid="#c39a4f" ribbon="#A51D2D" />
      </g>
      {[
        [60, 40],
        [150, 24],
        [250, 56],
        [380, 22],
        [200, 110],
      ].map(([cx, cy], i) => (
        <path
          key={i}
          d={`M${cx} ${cy - 6} L${cx + 1.6} ${cy - 1.6} L${cx + 6} ${cy} L${cx + 1.6} ${cy + 1.6} L${cx} ${cy + 6} L${cx - 1.6} ${cy + 1.6} L${cx - 6} ${cy} L${cx - 1.6} ${cy - 1.6}Z`}
          fill="#ECD3A0"
          className="animate-twinkle"
          style={{ color: '#ECD3A0', animationDelay: `${i * 0.5}s` }}
        />
      ))}
    </svg>
  );
}

/** Enveloppe animée : le rabat s'ouvre et la lettre glisse vers le haut. */
export function Envelope({ open = true, children }) {
  return (
    <div className="relative mx-auto h-44 w-64 [perspective:800px]" aria-hidden="true">
      <div
        className="absolute inset-x-4 bottom-6 z-10 flex h-36 items-start justify-center rounded-md bg-cream p-4 text-center font-display text-lg text-pine shadow-lg transition-transform delay-500 duration-1000 ease-out"
        style={{ transform: open ? 'translateY(-64px)' : 'translateY(0)' }}
      >
        {children}
      </div>
      <div className="absolute inset-0 top-10 z-20 overflow-hidden rounded-b-lg">
        <svg viewBox="0 0 256 136" className="h-full w-full">
          <path d="M0 0 L128 76 L256 0 V136 H0Z" fill="#A51D2D" />
          <path d="M0 136 L104 62 M256 136 L152 62" stroke="#7e1522" strokeWidth="2" />
        </svg>
      </div>
      <div
        className="absolute inset-x-0 top-10 z-30 h-20 origin-top transition-transform duration-700 ease-in-out [transform-style:preserve-3d]"
        style={{ transform: open ? 'rotateX(180deg)' : 'rotateX(0deg)', zIndex: open ? 0 : 30 }}
      >
        <svg viewBox="0 0 256 80" className="h-full w-full">
          <path d="M0 0 H256 L128 78Z" fill="#8d1826" />
        </svg>
      </div>
      <div className="absolute inset-x-0 top-10 z-0 h-[136px] rounded-lg bg-santa-dark" />
      <div className="absolute left-1/2 top-[86px] z-40 h-8 w-8 -translate-x-1/2 rounded-full bg-gold shadow ring-2 ring-gold-light/60 transition-opacity duration-300" style={{ opacity: open ? 0 : 1 }} />
    </div>
  );
}
