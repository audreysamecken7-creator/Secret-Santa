import { useEffect, useRef } from 'react';
import { usePrefersReducedMotion } from '../hooks.js';

/** Neige subtile sur canvas (léger, sans dépendance). Désactivée si « réduire les animations ». */
export default function Snowfall({ density = 1 }) {
  const ref = useRef(null);
  const reduced = usePrefersReducedMotion();

  useEffect(() => {
    if (reduced) return undefined;
    const canvas = ref.current;
    const ctx = canvas.getContext('2d');
    let width = 0;
    let height = 0;
    let flakes = [];
    let frame = 0;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);

    const makeFlake = (initial) => ({
      x: Math.random() * width,
      y: initial ? Math.random() * height : -10,
      r: 0.6 + Math.random() * 2.2,
      speed: 0.25 + Math.random() * 0.8,
      drift: Math.random() * Math.PI * 2,
      sway: 0.2 + Math.random() * 0.6,
      alpha: 0.35 + Math.random() * 0.5,
    });

    const resize = () => {
      width = window.innerWidth;
      height = window.innerHeight;
      canvas.width = width * dpr;
      canvas.height = height * dpr;
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const count = Math.round(Math.min(140, (width * height) / 14000) * density);
      flakes = Array.from({ length: count }, () => makeFlake(true));
    };

    const tick = () => {
      ctx.clearRect(0, 0, width, height);
      for (const f of flakes) {
        f.drift += 0.01;
        f.y += f.speed;
        f.x += Math.sin(f.drift) * f.sway * 0.5;
        if (f.y > height + 10) Object.assign(f, makeFlake(false));
        ctx.beginPath();
        ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(255, 248, 237, ${f.alpha})`;
        ctx.fill();
      }
      frame = requestAnimationFrame(tick);
    };

    resize();
    tick();
    window.addEventListener('resize', resize);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('resize', resize);
    };
  }, [reduced, density]);

  if (reduced) return null;
  return <canvas ref={ref} aria-hidden="true" className="pointer-events-none fixed inset-0 z-0" />;
}
