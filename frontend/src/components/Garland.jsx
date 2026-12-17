const COLORS = ['#D6AD60', '#A51D2D', '#FFF8ED', '#3FA46A'];

/** Guirlande lumineuse : un câble en festons et des ampoules qui scintillent. */
export default function Garland() {
  const segments = 8;
  const width = 1200;
  const seg = width / segments;
  let d = 'M0 6';
  for (let i = 0; i < segments; i++) d += ` Q ${seg * i + seg / 2} 46 ${seg * (i + 1)} 6`;

  const bulbs = [];
  for (let i = 0; i < segments; i++) {
    for (const t of [0.22, 0.5, 0.78]) {
      const x0 = seg * i;
      const x = x0 + seg * t;
      const y = (1 - t) * (1 - t) * 6 + 2 * (1 - t) * t * 46 + t * t * 6; // Bézier quadratique
      bulbs.push({ x, y, color: COLORS[bulbs.length % COLORS.length], delay: (bulbs.length * 0.37) % 2.4 });
    }
  }

  return (
    <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-0 z-10 h-14 overflow-hidden">
      <svg viewBox={`0 0 ${width} 56`} preserveAspectRatio="none" className="h-full w-full">
        <path d={d} fill="none" stroke="#0a2419" strokeWidth="2.5" />
        {bulbs.map((b, i) => (
          <g key={i} style={{ color: b.color }}>
            <rect x={b.x - 2.5} y={b.y - 1} width="5" height="5" rx="1" fill="#2a3a30" />
            <ellipse
              cx={b.x}
              cy={b.y + 10}
              rx="4.5"
              ry="7"
              fill={b.color}
              className="animate-twinkle"
              style={{ animationDelay: `${b.delay}s` }}
            />
          </g>
        ))}
      </svg>
    </div>
  );
}
