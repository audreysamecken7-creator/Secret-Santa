import { useEffect } from 'react';
import { useCountdown } from '../hooks.js';

function Tile({ value, label }) {
  return (
    <div className="flex min-w-0 flex-col items-center rounded-2xl border border-gold/30 bg-pine-night/70 px-1 py-3 shadow-inner shadow-black/40 sm:min-w-[6rem] sm:px-5 sm:py-4">
      <span className="font-display text-3xl tabular-nums text-cream sm:text-5xl">{String(value).padStart(2, '0')}</span>
      <span className="mt-1 text-[0.6rem] uppercase tracking-[0.12em] text-gold sm:text-xs sm:tracking-[0.25em]">{label}</span>
    </div>
  );
}

/** Compte à rebours basé sur l'heure du serveur (offset). */
export default function Countdown({ target, offset = 0, onDone, doneLabel = 'C\'est le grand jour !', alignStartOnDesktop = false }) {
  const t = useCountdown(target, offset);
  const done = Boolean(t?.done);
  useEffect(() => {
    if (done) onDone?.();
  }, [done, onDone]);
  if (!t) {
    return <div className="h-24 animate-pulse rounded-2xl bg-white/5 sm:h-28" aria-hidden="true" />;
  }
  if (t.done) {
    return <p className="font-display text-3xl text-gold-light">{doneLabel}</p>;
  }
  return (
    <div
      className={`mx-auto grid max-w-sm grid-cols-4 gap-2 sm:flex sm:max-w-none sm:justify-center sm:gap-4 ${alignStartOnDesktop ? 'lg:justify-start' : ''}`}
      role="timer"
      aria-label={`${t.days} jours, ${t.hours} heures, ${t.minutes} minutes et ${t.seconds} secondes`}
    >
      <Tile value={t.days} label={t.days > 1 ? 'jours' : 'jour'} />
      <Tile value={t.hours} label="heures" />
      <Tile value={t.minutes} label="minutes" />
      <Tile value={t.seconds} label="secondes" />
    </div>
  );
}
