import { Router } from 'express';

export function revealRouter({ services, limiters }) {
  const router = Router();

  /** État du verrou, calculé avec l'horloge du serveur. */
  router.get('/status', async (req, res) => {
    res.json(await services.reveal.status());
  });

  /** Révélation individuelle : e-mail + code de révélation. */
  router.post('/', limiters.reveal, async (req, res) => {
    const result = await services.reveal.reveal({ email: req.body?.email, code: req.body?.code });
    res.json(result);
  });

  return router;
}
