import { AppError } from '../lib/errors.js';
import { openQueuePayload } from '../lib/crypto.js';
import { drawEmail } from '../lib/emailTemplates.js';
import { MailError } from '../lib/mailer.js';

/**
 * Service d'e-mails du tirage. Il est le seul à pouvoir ouvrir la charge
 * chiffrée de la file d'envoi, et seulement pour l'e-mail du participant
 * concerné. La charge est effacée dès que l'envoi réussit.
 */
export function createOutbox({ db, mailer, config, logger, sleep = (ms) => new Promise((r) => setTimeout(r, ms)) }) {
  let running = null;

  async function deliver(participantId) {
    const claimed = await db.query(
      `UPDATE mail_outbox SET status = 'sending', attempts = attempts + 1, last_attempt_at = now()
       WHERE participant_id = $1 AND status IN ('pending', 'failed') AND sealed_payload IS NOT NULL
       RETURNING sealed_payload`,
      [participantId],
    );
    if (!claimed.rows[0]) return 'skipped';

    const fail = async (reason) => {
      await db.query(`UPDATE mail_outbox SET status = 'failed', last_error = $2 WHERE participant_id = $1`, [
        participantId,
        reason.slice(0, 200),
      ]);
      logger.warn('mail.draw.failed', { participantId, reason });
      return 'failed';
    };

    const { rows } = await db.query('SELECT first_name, email FROM participants WHERE id = $1', [participantId]);
    const participant = rows[0];

    let payload;
    try {
      payload = openQueuePayload(config.mailQueueKey, participantId, claimed.rows[0].sealed_payload);
    } catch {
      return fail('Charge illisible : MAIL_QUEUE_KEY a-t-elle changé ?');
    }

    const message = drawEmail({
      giverFirstName: participant.first_name,
      receiverName: payload.receiverName,
      revealCode: payload.code,
      revealUrl: `${config.publicBaseUrl}/revelation#code=${encodeURIComponent(payload.code)}`,
    });
    payload = null;

    try {
      await mailer.send({ to: participant.email, ...message });
    } catch (err) {
      return fail(err instanceof MailError ? err.message : 'Erreur d\'envoi inattendue');
    }

    await db.query(
      `UPDATE mail_outbox SET status = 'sent', sealed_payload = NULL, sent_at = now(), last_error = NULL
       WHERE participant_id = $1`,
      [participantId],
    );
    logger.info('mail.draw.sent', { participantId });
    return 'sent';
  }

  /** Traite toute la file « pending », un e-mail à la fois (limites des fournisseurs). */
  function processQueue() {
    if (running) return running;
    running = (async () => {
      const summary = { sent: 0, failed: 0 };
      try {
        for (;;) {
          const { rows } = await db.query(
            `SELECT participant_id FROM mail_outbox WHERE status = 'pending' ORDER BY participant_id LIMIT 1`,
          );
          if (!rows[0]) break;
          const result = await deliver(rows[0].participant_id);
          if (result === 'sent') summary.sent++;
          else if (result === 'failed') summary.failed++;
          if (config.mail.sendDelayMs > 0) await sleep(config.mail.sendDelayMs);
        }
      } catch (err) {
        logger.error('mail.queue.crashed', { errorName: err?.name, errorCode: err?.code });
      } finally {
        running = null;
      }
      logger.info('mail.queue.done', summary);
      return summary;
    })();
    return running;
  }

  async function retry(participantId) {
    const { rows } = await db.query('SELECT status FROM mail_outbox WHERE participant_id = $1', [participantId]);
    if (!rows[0]) throw new AppError(404, 'NOT_FOUND', 'Aucun e-mail de tirage pour ce participant.');
    if (rows[0].status === 'sent') throw new AppError(409, 'ALREADY_SENT', 'Cet e-mail a déjà été remis.');
    if (rows[0].status === 'sending') throw new AppError(409, 'IN_PROGRESS', 'Envoi déjà en cours.');
    const result = await deliver(participantId);
    if (result === 'skipped') throw new AppError(409, 'IN_PROGRESS', 'Envoi déjà en cours.');
    return result;
  }

  async function retryAllFailed() {
    const { rows } = await db.query(
      `UPDATE mail_outbox SET status = 'pending' WHERE status = 'failed' AND sealed_payload IS NOT NULL RETURNING participant_id`,
    );
    processQueue();
    return rows.length;
  }

  /** Au démarrage : reprendre les envois interrompus (crash pendant un envoi). */
  async function recover() {
    await db.query(`UPDATE mail_outbox SET status = 'pending' WHERE status = 'sending'`);
    processQueue();
  }

  async function counts() {
    const { rows } = await db.query(`SELECT status, count(*)::int AS n FROM mail_outbox GROUP BY status`);
    const out = { pending: 0, sending: 0, sent: 0, failed: 0 };
    for (const r of rows) out[r.status] = r.n;
    return out;
  }

  return { processQueue, retry, retryAllFailed, recover, counts, isRunning: () => Boolean(running) };
}
