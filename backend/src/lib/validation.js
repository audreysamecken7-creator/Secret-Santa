import dns from 'node:dns/promises';

const EMAIL_RE =
  /^[A-Za-z0-9.!#$%&*+/=?^_`{|}~-]+@[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?(?:\.[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?)*\.[A-Za-z]{2,63}$/;

export function normalizeEmail(value) {
  return typeof value === 'string' ? value.trim().toLowerCase() : '';
}

export function isValidEmail(value) {
  if (typeof value !== 'string') return false;
  const email = value.trim();
  if (email.length > 254) return false;
  const at = email.lastIndexOf('@');
  if (at < 1 || at > 64) return false;
  const local = email.slice(0, at);
  if (local.startsWith('.') || local.endsWith('.') || local.includes('..')) return false;
  return EMAIL_RE.test(email);
}

const NAME_RE = /^[\p{L}\p{M}][\p{L}\p{M}' .-]*$/u;

/** Prénom / nom : lettres (accents compris), espaces, apostrophes, tirets, points. */
export function cleanName(value) {
  if (typeof value !== 'string') return null;
  const name = value.normalize('NFC').replace(/\s+/g, ' ').trim();
  if (name.length < 1 || name.length > 60) return null;
  if (!NAME_RE.test(name)) return null;
  return name;
}

/**
 * Vérifie qu'un domaine peut recevoir des e-mails (MX, ou A/AAAA implicite).
 * Renvoie 'ok', 'invalid' ou 'unknown' (erreur réseau / délai dépassé).
 */
export function createMxChecker({ enabled = true, timeoutMs = 5000, resolver = dns } = {}) {
  return async function checkMx(email) {
    if (!enabled) return 'unknown';
    const domain = email.split('@').pop();
    const withTimeout = (p) =>
      Promise.race([p, new Promise((_, reject) => setTimeout(() => reject(Object.assign(new Error('timeout'), { code: 'ETIMEOUT' })), timeoutMs))]);
    try {
      const mx = await withTimeout(resolver.resolveMx(domain));
      if (Array.isArray(mx) && mx.some((r) => r.exchange && r.exchange !== '.')) return 'ok';
      return 'invalid';
    } catch (err) {
      if (err.code === 'ENOTFOUND' || err.code === 'NXDOMAIN') return 'invalid';
      if (err.code === 'ENODATA') {
        try {
          const a = await withTimeout(resolver.resolve4(domain));
          return a.length ? 'ok' : 'invalid';
        } catch (e2) {
          return e2.code === 'ENODATA' || e2.code === 'ENOTFOUND' ? 'invalid' : 'unknown';
        }
      }
      return 'unknown';
    }
  };
}

/**
 * Analyse un CSV / texte collé : une ligne par participant,
 * colonnes prénom ; nom ; e-mail (séparateur « ; », « , » ou tabulation).
 * Gère les guillemets. Ignore une ligne d'en-tête éventuelle.
 */
export function parseParticipantList(text) {
  if (typeof text !== 'string') return [];
  const lines = text.replace(/^﻿/, '').split(/\r?\n/);
  const rows = [];
  lines.forEach((line, index) => {
    if (!line.trim()) return;
    const sep = line.includes(';') ? ';' : line.includes('\t') ? '\t' : ',';
    const cells = splitCsvLine(line, sep).map((c) => c.trim());
    const lower = cells.map((c) => c.toLowerCase());
    if (index === 0 && lower.some((c) => /^(e-?mail|courriel|adresse)/.test(c))) return;
    rows.push({ line: index + 1, firstName: cells[0] ?? '', lastName: cells[1] ?? '', email: cells[2] ?? '' });
  });
  return rows;
}

function splitCsvLine(line, sep) {
  const out = [];
  let cur = '';
  let quoted = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (quoted) {
      if (ch === '"' && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else if (ch === '"') {
        quoted = false;
      } else {
        cur += ch;
      }
    } else if (ch === '"') {
      quoted = true;
    } else if (ch === sep) {
      out.push(cur);
      cur = '';
    } else {
      cur += ch;
    }
  }
  out.push(cur);
  return out;
}
