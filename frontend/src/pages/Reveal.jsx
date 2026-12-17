import { useCallback, useEffect, useState } from 'react';
import { api } from '../api.js';
import Countdown from '../components/Countdown.jsx';
import GiftBox from '../components/GiftBox.jsx';
import { formatDateTime, useHashParam, usePublicStatus } from '../hooks.js';

export default function Reveal() {
  const prefilledCode = useHashParam('code');
  const { status: publicStatus } = usePublicStatus();
  const [lock, setLock] = useState(null); // { locked, revealAt, offset }
  const [loadError, setLoadError] = useState('');
  const [form, setForm] = useState({ email: '', code: prefilledCode });
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [phase, setPhase] = useState('form'); // form | opening | revealed
  const [result, setResult] = useState(null);

  // Le verrou est décidé par le serveur ; le navigateur ne fait qu'afficher le compte à rebours.
  const loadLock = useCallback(async () => {
    try {
      const sentAt = Date.now();
      const data = await api('/reveal/status');
      const offset = new Date(data.serverTime).getTime() - (sentAt + Date.now()) / 2;
      setLock({ locked: data.locked, revealAt: data.revealAt, offset });
      setLoadError('');
    } catch (e) {
      setLoadError(e.message);
    }
  }, []);

  useEffect(() => {
    loadLock();
  }, [loadLock]);

  const onCountdownDone = useCallback(() => {
    // Laisse une seconde de marge puis redemande l'état au serveur.
    setTimeout(loadLock, 1200);
  }, [loadLock]);

  async function onSubmit(e) {
    e.preventDefault();
    setSubmitting(true);
    setError('');
    try {
      const data = await api('/reveal', { method: 'POST', body: form });
      setResult(data);
      setForm({ email: '', code: '' });
      setPhase('opening');
      setTimeout(() => setPhase('revealed'), 1700);
    } catch (err) {
      if (err.status === 423) {
        await loadLock();
      }
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  }

  const timezone = publicStatus?.timezone;

  return (
    <section className="mx-auto max-w-3xl px-4 py-12 text-center sm:px-6 sm:py-16">
      <h1 className="gold-text font-display text-4xl font-semibold leading-tight sm:text-6xl">
        {lock?.locked ? 'LE GRAND JOUR APPROCHE… 🎄' : 'LE GRAND JOUR EST ARRIVÉ ! 🎄'}
      </h1>

      {loadError && <p className="mt-10 text-red-200">{loadError}</p>}
      {!lock && !loadError && <div className="mx-auto mt-12 h-72 max-w-md animate-pulse rounded-3xl bg-white/5" />}

      {lock?.locked && (
        <div className="animate-fade-up">
          <GiftBox state="closed" className="mt-10" />
          <p className="mt-8 font-display text-2xl italic text-gold-light sm:text-3xl">Patience... le Père Noël garde encore ton secret !</p>
          <div className="mt-8">
            <Countdown target={lock.revealAt} offset={lock.offset} onDone={onCountdownDone} doneLabel="Ouverture…" />
          </div>
          {timezone && <p className="mt-5 text-sm text-cream/60">Ouverture le {formatDateTime(lock.revealAt, timezone)}</p>}
        </div>
      )}

      {lock && !lock.locked && phase === 'form' && (
        <div className="animate-fade-up">
          <GiftBox state="closed" className="mt-10" />
          <form onSubmit={onSubmit} className="glass-card mx-auto mt-8 max-w-md space-y-5 p-6 text-left sm:p-8">
            <p className="text-center text-cream/80">Identifie-toi pour ouvrir ton cadeau.</p>
            <div>
              <label htmlFor="email" className="field-label">
                Ton adresse e-mail
              </label>
              <input
                id="email"
                type="email"
                className="field-input"
                autoComplete="email"
                required
                value={form.email}
                onChange={(e) => setForm((f) => ({ ...f, email: e.target.value }))}
              />
            </div>
            <div>
              <label htmlFor="code" className="field-label">
                Code de vérification
              </label>
              <input
                id="code"
                className="field-input font-mono uppercase tracking-wider"
                autoComplete="off"
                spellCheck={false}
                required
                placeholder="XXXXX-XXXXX-XXXXX-XXXXX"
                value={form.code}
                onChange={(e) => setForm((f) => ({ ...f, code: e.target.value }))}
              />
              <p className="mt-1 text-xs text-cream/50">Le code personnel figurant dans l'e-mail de ton Secret Santa.</p>
            </div>
            {error && (
              <p role="alert" className="rounded-xl border border-red-300/30 bg-santa/20 px-4 py-3 text-sm text-red-100">
                {error}
              </p>
            )}
            <button type="submit" className="btn-primary w-full" disabled={submitting}>
              {submitting ? 'Vérification…' : 'Ouvrir mon cadeau 🎁'}
            </button>
          </form>
        </div>
      )}

      {phase !== 'form' && result && (
        <div className="mt-10">
          <GiftBox state="opening" />
          {phase === 'revealed' && (
            <div className="glass-card mx-auto -mt-6 max-w-lg animate-fade-up px-6 py-10 sm:px-10" aria-live="polite">
              <p className="text-sm uppercase tracking-[0.3em] text-gold">Joyeux Noël {result.giverFirstName}</p>
              <p className="mt-3 font-display text-4xl text-cream drop-shadow sm:text-5xl">SURPRISE ! 🎁</p>
              <p className="mt-6 text-lg text-cream/85">Cette année, tu dois gâter...</p>
              <p className="gold-text mt-4 font-display text-5xl font-semibold sm:text-6xl">{result.receiverName}</p>
              <p className="mt-6 font-display text-xl italic text-gold-light">À toi de rendre son Noël magique !</p>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
