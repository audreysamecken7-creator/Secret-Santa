import { Router } from 'express';
import { AppError } from '../lib/errors.js';
import { getDrawState } from '../services/settings.js';

function parseId(value) {
  const id = Number(value);
  if (!Number.isInteger(id) || id <= 0) throw new AppError(400, 'BAD_ID', 'Identifiant invalide.');
  return id;
}

/**
 * Espace d'administration.
 *
 * IMPORTANT : aucune route ici ne lit les tables `assignments` ni la charge
 * `mail_outbox.sealed_payload`. L'organisatrice gère les participants, lance
 * le tirage et suit les statuts d'envoi, sans jamais accéder aux résultats.
 */
export function adminRouter({ db, config, services, auth, limiters }) {
  const router = Router();

  router.post('/login', limiters.login, auth.login);
  router.post('/logout', auth.logout);

  router.use(limiters.admin, auth.requireAdmin);

  router.get('/me', (req, res) => res.json({ email: config.admin.email }));

  router.get('/overview', async (req, res) => {
    const [participants, draw, emails, settings] = await Promise.all([
      services.participants.counts(),
      getDrawState(db),
      services.outbox.counts(),
      services.settings.get(),
    ]);
    const blockers = [];
    if (!draw.done) {
      if (participants.total < config.draw.minParticipants) blockers.push(`Il faut au moins ${config.draw.minParticipants} participants.`);
      if (participants.unverified > 0) blockers.push(`${participants.unverified} adresse(s) e-mail non confirmée(s).`);
    }
    res.json({
      participants,
      draw,
      emails,
      canDraw: !draw.done && blockers.length === 0,
      drawBlockers: blockers,
      settings: {
        revealAt: settings.revealAt,
        revealTime: settings.revealTime,
        registrationOpen: settings.registrationOpen,
        registrationCode: settings.registrationCode,
        eventDate: config.event.date,
        timezone: config.event.timezone,
      },
    });
  });

  router.get('/participants', async (req, res) => {
    res.json({ participants: await services.participants.list() });
  });

  router.post('/participants', async (req, res) => {
    const result = await services.participants.create(req.body ?? {}, { sendVerificationEmail: req.body?.sendVerification !== false });
    res.status(201).json(result);
  });

  router.post('/participants/import', async (req, res) => {
    const results = await services.participants.importList(req.body?.text);
    res.json({ results });
  });

  router.post('/participants/verify', async (req, res) => {
    res.json({ summary: await services.participants.verifyAll() });
  });

  router.post('/participants/:id/verification', async (req, res) => {
    res.json({ participant: await services.participants.resendVerification(parseId(req.params.id)) });
  });

  router.patch('/participants/:id', async (req, res) => {
    res.json(await services.participants.update(parseId(req.params.id), req.body ?? {}));
  });

  router.delete('/participants/:id', async (req, res) => {
    await services.participants.remove(parseId(req.params.id));
    res.status(204).end();
  });

  router.put('/settings', async (req, res) => {
    const updated = await services.settings.update(req.body ?? {});
    res.json({ settings: updated });
  });

  router.post('/draw', async (req, res) => {
    if (req.body?.confirm !== 'TIRAGE') {
      throw new AppError(400, 'CONFIRMATION_REQUIRED', 'Confirme le tirage en saisissant « TIRAGE ».');
    }
    const result = await services.draw.run();
    // Seuls la date et le nombre de participants sont renvoyés.
    res.status(201).json({ drawnAt: result.drawnAt, participantCount: result.participantCount });
  });

  router.post('/emails/retry-failed', async (req, res) => {
    const queued = await services.outbox.retryAllFailed();
    res.json({ queued });
  });

  router.post('/emails/:id/retry', async (req, res) => {
    const status = await services.outbox.retry(parseId(req.params.id));
    res.json({ status });
  });

  return router;
}
