import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import { errorHandler } from './lib/errors.js';
import { systemClock } from './lib/time.js';
import { createMxChecker } from './lib/validation.js';
import { accessLog, createRateLimiters, csrfGuard, noStore } from './middleware/security.js';
import { createAdminAuth } from './middleware/auth.js';
import { createSettingsService } from './services/settings.js';
import { createParticipantService } from './services/participants.js';
import { createOutbox } from './services/outbox.js';
import { createDrawService } from './services/draw.js';
import { createRevealService } from './services/reveal.js';
import { publicRouter } from './routes/public.js';
import { revealRouter } from './routes/reveal.js';
import { adminRouter } from './routes/admin.js';

export function createServices({ db, config, mailer, logger, clock = systemClock, checkMx, sleep }) {
  const settings = createSettingsService({ db, config });
  const outbox = createOutbox({ db, mailer, config, logger, sleep });
  const participants = createParticipantService({
    db,
    mailer,
    config,
    logger,
    clock,
    settings,
    checkMx: checkMx ?? createMxChecker({ enabled: config.mail.mxCheck }),
  });
  const draw = createDrawService({ db, config, clock, logger, outbox });
  const reveal = createRevealService({ db, clock, settings, logger });
  return { settings, outbox, participants, draw, reveal };
}

export function createApp({ db, config, mailer, logger, clock = systemClock, checkMx, sleep }) {
  const services = createServices({ db, config, mailer, logger, clock, checkMx, sleep });
  const auth = createAdminAuth({ db, config, clock, logger });
  const limiters = createRateLimiters();
  const ctx = { db, config, clock, services, auth, limiters };

  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', config.trustProxy);

  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'self'"],
          scriptSrc: ["'self'"],
          styleSrc: ["'self'", "'unsafe-inline'"],
          imgSrc: ["'self'", 'data:'],
          fontSrc: ["'self'", 'data:'],
          connectSrc: ["'self'"],
          frameAncestors: ["'none'"],
          formAction: ["'self'"],
          baseUri: ["'self'"],
          objectSrc: ["'none'"],
        },
      },
      referrerPolicy: { policy: 'no-referrer' },
    }),
  );
  app.use(accessLog(logger));

  app.use('/api', noStore, express.json({ limit: '256kb' }), cookieParser(), csrfGuard);
  app.get('/api/health', (req, res) => res.json({ ok: true }));
  app.use('/api', publicRouter(ctx));
  app.use('/api/reveal', revealRouter(ctx));
  app.use('/api/admin', adminRouter(ctx));
  app.use('/api', (req, res) => res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Route inconnue.' } }));

  if (config.serveFrontend) {
    const indexHtml = path.join(config.frontendDist, 'index.html');
    if (!fs.existsSync(indexHtml)) throw new Error(`SERVE_FRONTEND=true mais ${indexHtml} est introuvable (npm run build dans frontend/).`);
    app.use(express.static(config.frontendDist, { index: false, maxAge: '1h' }));
    app.get('/{*splat}', (req, res) => {
      res.set('Cache-Control', 'no-cache');
      res.sendFile(indexHtml);
    });
  }

  app.use(errorHandler(logger));
  app.locals.services = services;
  return app;
}
