import crypto from 'node:crypto';
import { AppError } from '../lib/errors.js';
import { deriveAssignmentKey, normalizeRevealCode, openAssignment } from '../lib/crypto.js';
import { isValidEmail, normalizeEmail } from '../lib/validation.js';

const ATTEMPTS_BEFORE_LOCK = 5;
const BASE_LOCK_MS = 15 * 60 * 1000;
const MAX_LOCK_MS = 24 * 3600 * 1000;
const DUMMY_SALT = crypto.randomBytes(16);

export function createRevealService({ db, clock, settings, logger }) {
  async function status() {
    const s = await settings.get();
    const now = clock.now();
    return { locked: now < s.revealAt, revealAt: s.revealAt, serverTime: now };
  }

  /**
   * Seul point d'accès à une attribution. Exige : date ≥ heure de révélation
   * (horloge serveur), adresse e-mail ET code de révélation. Renvoie uniquement
   * le destinataire de la personne authentifiée.
   */
  async function reveal({ email, code }) {
    const { locked, revealAt } = await status();
    if (locked) {
      throw new AppError(423, 'NOT_YET', 'Patience... le Père Noël garde encore ton secret !', { revealAt });
    }

    const normalizedCode = normalizeRevealCode(code);
    if (!isValidEmail(email) || !normalizedCode) {
      throw new AppError(400, 'INVALID_INPUT', 'Saisis ton adresse e-mail et le code reçu par e-mail (20 caractères).');
    }

    const { rows } = await db.query(
      `SELECT p.id, p.first_name, a.kdf_salt, a.iv, a.ciphertext, a.auth_tag, a.locked_until
       FROM participants p JOIN assignments a ON a.giver_id = p.id
       WHERE p.email_normalized = $1`,
      [normalizeEmail(email)],
    );
    const row = rows[0];
    const invalid = new AppError(401, 'INVALID_CREDENTIALS', 'Adresse e-mail ou code incorrect.');

    if (!row) {
      // Même coût de calcul qu'une vraie tentative : pas d'énumération des adresses par le temps de réponse.
      (await deriveAssignmentKey(normalizedCode, DUMMY_SALT)).fill(0);
      throw invalid;
    }

    const now = clock.now();
    if (row.locked_until && new Date(row.locked_until) > now) {
      throw new AppError(429, 'LOCKED_OUT', 'Trop de tentatives. Réessaie plus tard.', { retryAt: row.locked_until });
    }

    const receiverName = await openAssignment({
      normalizedCode,
      giverId: row.id,
      salt: row.kdf_salt,
      iv: row.iv,
      ciphertext: row.ciphertext,
      authTag: row.auth_tag,
    });

    if (receiverName === null) {
      const upd = await db.query(
        `UPDATE assignments SET failed_attempts = failed_attempts + 1 WHERE giver_id = $1 RETURNING failed_attempts`,
        [row.id],
      );
      const failed = upd.rows[0].failed_attempts;
      if (failed % ATTEMPTS_BEFORE_LOCK === 0) {
        const rounds = failed / ATTEMPTS_BEFORE_LOCK;
        const lockMs = Math.min(BASE_LOCK_MS * 2 ** (rounds - 1), MAX_LOCK_MS);
        await db.query('UPDATE assignments SET locked_until = $2 WHERE giver_id = $1', [row.id, new Date(now.getTime() + lockMs)]);
      }
      logger.warn('reveal.failed', { participantId: row.id });
      throw invalid;
    }

    await db.query('UPDATE assignments SET failed_attempts = 0, locked_until = NULL WHERE giver_id = $1', [row.id]);
    logger.info('reveal.success');
    return { giverFirstName: row.first_name, receiverName };
  }

  return { status, reveal };
}
