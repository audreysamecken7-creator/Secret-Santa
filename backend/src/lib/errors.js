export class AppError extends Error {
  constructor(status, code, message, details) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export function errorHandler(logger) {
  // eslint-disable-next-line no-unused-vars
  return (err, req, res, next) => {
    if (err instanceof AppError) {
      return res.status(err.status).json({ error: { code: err.code, message: err.message, details: err.details } });
    }
    if (err?.type === 'entity.parse.failed') {
      return res.status(400).json({ error: { code: 'BAD_JSON', message: 'Requête invalide.' } });
    }
    if (err?.type === 'entity.too.large') {
      return res.status(413).json({ error: { code: 'TOO_LARGE', message: 'Requête trop volumineuse.' } });
    }
    if (typeof err?.message === 'string' && err.message.includes('SS_LOCKED')) {
      return res.status(409).json({ error: { code: 'LOCKED', message: 'Opération impossible : le tirage a déjà été effectué.' } });
    }
    if (err?.code === '23505') {
      return res.status(409).json({ error: { code: 'DUPLICATE', message: 'Ce participant existe déjà (même e-mail ou même nom).' } });
    }
    // On ne journalise ni le corps de la requête ni le détail SQL (qui peut contenir des valeurs).
    logger.error('request.failed', { method: req.method, path: req.path, errorName: err?.name, errorCode: err?.code, stack: err?.stack });
    return res.status(500).json({ error: { code: 'INTERNAL', message: 'Erreur interne du serveur.' } });
  };
}
