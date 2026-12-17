import { rateLimit } from 'express-rate-limit';

/**
 * Défense CSRF : toute requête modifiante vers l'API doit porter l'en-tête
 * X-Requested-With. Un site tiers ne peut pas l'ajouter sans pré-requête CORS,
 * et l'API n'autorise aucune origine externe. Complète les cookies SameSite=Strict.
 */
export function csrfGuard(req, res, next) {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();
  if (req.get('X-Requested-With') !== 'SecretSanta') {
    return res.status(403).json({ error: { code: 'CSRF', message: 'Requête refusée.' } });
  }
  return next();
}

/** Les réponses de l'API ne doivent jamais être mises en cache (navigateur, proxy, CDN). */
export function noStore(req, res, next) {
  res.set('Cache-Control', 'no-store');
  res.set('Pragma', 'no-cache');
  next();
}

/** Journal d'accès : méthode, chemin, statut, durée. Ni corps, ni query string, ni cookies. */
export function accessLog(logger) {
  return (req, res, next) => {
    const start = process.hrtime.bigint();
    res.on('finish', () => {
      if (!req.path.startsWith('/api')) return;
      logger.info('http', {
        method: req.method,
        path: req.path,
        status: res.statusCode,
        ms: Number((process.hrtime.bigint() - start) / 1_000_000n),
      });
    });
    next();
  };
}

function limiter(windowMs, limit, message, extra = {}) {
  return rateLimit({
    windowMs,
    limit,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    handler: (req, res) => res.status(429).json({ error: { code: 'RATE_LIMITED', message } }),
    ...extra,
  });
}

/** Limiteurs créés par instance d'application (isolés dans les tests). */
export function createRateLimiters() {
  return {
    login: limiter(15 * 60 * 1000, 5, 'Trop de tentatives de connexion. Réessaie dans 15 minutes.', { skipSuccessfulRequests: true }),
    reveal: limiter(15 * 60 * 1000, 20, 'Trop de tentatives. Réessaie dans quelques minutes.'),
    register: limiter(60 * 60 * 1000, 10, 'Trop d\'inscriptions depuis cette connexion. Réessaie plus tard.'),
    confirm: limiter(60 * 60 * 1000, 30, 'Trop de tentatives. Réessaie plus tard.'),
    admin: limiter(15 * 60 * 1000, 600, 'Trop de requêtes.'),
  };
}
