import { useCallback, useEffect, useState } from 'react';
import { api } from './api.js';

/**
 * Statut public + décalage entre l'horloge du navigateur et celle du serveur.
 * Le compte à rebours s'appuie sur l'heure du serveur, pas sur celle du poste.
 */
export function usePublicStatus() {
  const [status, setStatus] = useState(null);
  const [error, setError] = useState(null);
  const [offset, setOffset] = useState(0);

  const load = useCallback(async () => {
    try {
      const sentAt = Date.now();
      const data = await api('/status');
      const receivedAt = Date.now();
      setOffset(new Date(data.serverTime).getTime() - (sentAt + receivedAt) / 2);
      setStatus(data);
      setError(null);
    } catch (e) {
      setError(e);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  return { status, error, offset, reload: load };
}

/** Temps restant jusqu'à `target` (Date|string), recalculé chaque seconde. */
export function useCountdown(target, offset = 0) {
  const targetMs = target ? new Date(target).getTime() : null;
  const compute = useCallback(() => (targetMs === null ? null : Math.max(0, targetMs - (Date.now() + offset))), [targetMs, offset]);
  const [remaining, setRemaining] = useState(compute);

  useEffect(() => {
    setRemaining(compute());
    const id = setInterval(() => setRemaining(compute()), 1000);
    return () => clearInterval(id);
  }, [compute]);

  if (remaining === null) return null;
  const s = Math.floor(remaining / 1000);
  return {
    total: remaining,
    days: Math.floor(s / 86400),
    hours: Math.floor((s % 86400) / 3600),
    minutes: Math.floor((s % 3600) / 60),
    seconds: s % 60,
    done: remaining <= 0,
  };
}

export function usePrefersReducedMotion() {
  const [reduced, setReduced] = useState(() => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false);
  useEffect(() => {
    const mq = window.matchMedia?.('(prefers-reduced-motion: reduce)');
    if (!mq) return undefined;
    const onChange = () => setReduced(mq.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);
  return reduced;
}

/** Lit puis efface un paramètre du fragment d'URL (#code=… / #token=…). */
export function useHashParam(name) {
  const [value] = useState(() => new URLSearchParams(window.location.hash.slice(1)).get(name) ?? '');
  useEffect(() => {
    // Le secret ne reste ni dans la barre d'adresse ni dans l'historique.
    if (value) window.history.replaceState(null, '', window.location.pathname + window.location.search);
  }, [value]);
  return value;
}

export function formatDateTime(value, timeZone) {
  return new Intl.DateTimeFormat('fr-FR', { dateStyle: 'full', timeStyle: 'short', timeZone }).format(new Date(value));
}
