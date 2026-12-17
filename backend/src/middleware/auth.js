import { AppError } from '../lib/errors.js';
import { randomToken, sha256Hex, timingSafeEqualStrings, verifyPassword } from '../lib/crypto.js';
import { normalizeEmail } from '../lib/validation.js';

export const SESSION_COOKIE = 'ss_admin';

/**
 * Authentification de l'organisatrice : un seul compte, défini par variables
 * d'environnement (e-mail + hash scrypt du mot de passe). Sessions opaques
 * stockées hachées en base, cookie httpOnly + SameSite=Strict.
 */
export function createAdminAuth({ db, config, clock, logger }) {
  // Verrou global : protège contre une attaque distribuée sur plusieurs IP.
  const globalFailures = [];
  const GLOBAL_WINDOW_MS = 15 * 60 * 1000;
  const GLOBAL_MAX = 30;

  function cookieOptions() {
    return {
      httpOnly: true,
      secure: config.cookieSecure,
      sameSite: 'strict',
      path: '/api',
      maxAge: config.admin.sessionHours * 3600 * 1000,
    };
  }

  async function login(req, res) {
    const now = clock.now().getTime();
    while (globalFailures.length && now - globalFailures[0] > GLOBAL_WINDOW_MS) globalFailures.shift();
    if (globalFailures.length >= GLOBAL_MAX) {
      throw new AppError(429, 'RATE_LIMITED', 'Connexion temporairement bloquée après trop d\'échecs.');
    }

    const email = normalizeEmail(req.body?.email);
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    // Le mot de passe est toujours vérifié, même si l'e-mail est faux (temps constant).
    const passwordOk = password.length > 0 && password.length <= 256 && (await verifyPassword(password, config.admin.passwordHash));
    const emailOk = timingSafeEqualStrings(email, config.admin.email);
    if (!passwordOk || !emailOk) {
      globalFailures.push(now);
      logger.warn('admin.login.failed', { ip: req.ip });
      throw new AppError(401, 'INVALID_CREDENTIALS', 'Identifiants incorrects.');
    }

    const token = randomToken(32);
    const expiresAt = new Date(now + config.admin.sessionHours * 3600 * 1000);
    await db.query('DELETE FROM admin_sessions WHERE expires_at < $1', [new Date(now)]);
    await db.query('INSERT INTO admin_sessions (token_hash, expires_at) VALUES ($1, $2)', [sha256Hex(token), expiresAt]);
    res.cookie(SESSION_COOKIE, token, cookieOptions());
    logger.info('admin.login.success', { ip: req.ip });
    res.json({ ok: true, email: config.admin.email, expiresAt });
  }

  async function logout(req, res) {
    const token = req.cookies?.[SESSION_COOKIE];
    if (token) await db.query('DELETE FROM admin_sessions WHERE token_hash = $1', [sha256Hex(token)]);
    res.clearCookie(SESSION_COOKIE, { ...cookieOptions(), maxAge: undefined });
    res.json({ ok: true });
  }

  async function requireAdmin(req, res, next) {
    const token = req.cookies?.[SESSION_COOKIE];
    if (typeof token !== 'string' || token.length < 20 || token.length > 100) {
      return next(new AppError(401, 'UNAUTHENTICATED', 'Connexion requise.'));
    }
    const { rows } = await db.query('SELECT expires_at FROM admin_sessions WHERE token_hash = $1', [sha256Hex(token)]);
    if (!rows[0] || new Date(rows[0].expires_at) <= clock.now()) {
      return next(new AppError(401, 'UNAUTHENTICATED', 'Session expirée. Reconnecte-toi.'));
    }
    return next();
  }

  return { login, logout, requireAdmin };
}
