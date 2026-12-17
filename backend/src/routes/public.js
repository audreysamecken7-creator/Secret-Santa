import { Router } from 'express';
import { getDrawState } from '../services/settings.js';

export function publicRouter({ db, config, clock, services, limiters }) {
  const router = Router();

  /** Informations publiques : horloge serveur, dates, état des inscriptions. Aucune donnée personnelle. */
  router.get('/status', async (req, res) => {
    const s = await services.settings.get();
    const draw = await getDrawState(db);
    const { total } = await services.participants.counts();
    res.json({
      serverTime: clock.now(),
      eventStartAt: services.settings.eventStartAt(),
      revealAt: s.revealAt,
      timezone: config.event.timezone,
      registrationOpen: s.registrationOpen && !draw.done,
      requiresRegistrationCode: Boolean(s.registrationCode),
      drawDone: draw.done,
      participantCount: total,
    });
  });

  router.post('/register', limiters.register, async (req, res) => {
    await services.participants.register(req.body ?? {});
    res.status(202).json({
      ok: true,
      message: 'Si cette adresse est valide, un e-mail de confirmation vient de t\'être envoyé. Pense à vérifier tes indésirables.',
    });
  });

  router.post('/confirm-email', limiters.confirm, async (req, res) => {
    const { firstName } = await services.participants.confirmEmail(req.body?.token);
    res.json({ ok: true, firstName });
  });

  return router;
}
