import { AppError } from '../lib/errors.js';
import { randomToken, sha256Hex, timingSafeEqualStrings } from '../lib/crypto.js';
import { cleanName, isValidEmail, normalizeEmail, parseParticipantList } from '../lib/validation.js';
import { emailChangedNotice, maskEmail, verificationEmail } from '../lib/emailTemplates.js';
import { getDrawState } from './settings.js';

const VERIFY_TTL_MS = 72 * 3600 * 1000;
const RESEND_THROTTLE_MS = 60 * 1000;
const MAX_IMPORT_ROWS = 500;

const PUBLIC_COLUMNS = `p.id, p.first_name, p.last_name, p.email, p.email_normalized, p.email_verified_at, p.mx_status, p.source,
  p.verification_sent_at, p.created_at,
  o.status AS mail_status, o.attempts AS mail_attempts, o.last_error AS mail_error,
  o.last_attempt_at AS mail_last_attempt_at, o.sent_at AS mail_sent_at`;

/** Représentation renvoyée à l'administratrice : aucune donnée de tirage. */
function toAdminView(row) {
  return {
    id: row.id,
    firstName: row.first_name,
    lastName: row.last_name,
    email: row.email,
    emailVerified: Boolean(row.email_verified_at),
    emailVerifiedAt: row.email_verified_at,
    mxStatus: row.mx_status,
    source: row.source,
    verificationSentAt: row.verification_sent_at,
    createdAt: row.created_at,
    mail: row.mail_status
      ? {
          status: row.mail_status,
          attempts: row.mail_attempts,
          lastError: row.mail_error,
          lastAttemptAt: row.mail_last_attempt_at,
          sentAt: row.mail_sent_at,
        }
      : null,
  };
}

export function validateParticipantInput(input) {
  const errors = {};
  const firstName = cleanName(input?.firstName);
  const lastName = cleanName(input?.lastName);
  const email = typeof input?.email === 'string' ? input.email.trim() : '';
  if (!firstName) errors.firstName = 'Prénom requis (lettres, espaces, apostrophes ou tirets ; 60 caractères max).';
  if (!lastName) errors.lastName = 'Nom requis (lettres, espaces, apostrophes ou tirets ; 60 caractères max).';
  if (!isValidEmail(email)) errors.email = 'Adresse e-mail invalide.';
  if (Object.keys(errors).length) throw new AppError(422, 'VALIDATION', 'Certains champs sont invalides.', errors);
  return { firstName, lastName, email, emailNormalized: normalizeEmail(email) };
}

function duplicateError(err) {
  if (err?.code !== '23505') return err;
  if (String(err.constraint || '').includes('full_name')) {
    return new AppError(409, 'NAME_TAKEN', 'Un participant porte déjà ce prénom et ce nom. Ajoute une précision au nom (ex. une initiale).');
  }
  return new AppError(409, 'EMAIL_TAKEN', 'Cette adresse e-mail est déjà inscrite.');
}

export function createParticipantService({ db, mailer, config, logger, checkMx, clock, settings }) {
  async function assertNotDrawn() {
    if ((await getDrawState(db)).done) {
      throw new AppError(409, 'DRAW_DONE', 'Le tirage a déjà été effectué : la liste des participants est figée.');
    }
  }

  async function checkDomain(email) {
    const status = await checkMx(email);
    if (status === 'invalid') {
      throw new AppError(422, 'VALIDATION', 'Ce domaine ne peut pas recevoir d\'e-mails.', { email: 'Le domaine de cette adresse ne reçoit pas d\'e-mails.' });
    }
    return status;
  }

  async function findById(id) {
    const { rows } = await db.query(
      `SELECT ${PUBLIC_COLUMNS} FROM participants p LEFT JOIN mail_outbox o ON o.participant_id = p.id WHERE p.id = $1`,
      [id],
    );
    if (!rows[0]) throw new AppError(404, 'NOT_FOUND', 'Participant introuvable.');
    return rows[0];
  }

  async function list() {
    const { rows } = await db.query(
      `SELECT ${PUBLIC_COLUMNS} FROM participants p LEFT JOIN mail_outbox o ON o.participant_id = p.id
       ORDER BY lower(p.last_name), lower(p.first_name), p.id`,
    );
    return rows.map(toAdminView);
  }

  async function sendVerification(row, options) {
    return (await sendVerificationDetailed(row, options)).status;
  }

  /** Comme sendVerification, avec la raison courte d'un échec (code SMTP/HTTP, jamais le contenu). */
  async function sendVerificationDetailed(row, { force = false } = {}) {
    if (row.email_verified_at) return { status: 'already_verified' };
    const now = clock.now();
    if (!force && row.verification_sent_at && now - new Date(row.verification_sent_at) < RESEND_THROTTLE_MS) {
      return { status: 'throttled' };
    }
    const token = randomToken(32);
    await db.query(
      `UPDATE participants SET verification_token_hash = $2, verification_expires_at = $3, verification_sent_at = $4
       WHERE id = $1 AND email_verified_at IS NULL`,
      [row.id, sha256Hex(token), new Date(now.getTime() + VERIFY_TTL_MS), now],
    );
    const verifyUrl = `${config.publicBaseUrl}/confirmer#token=${token}`;
    try {
      await mailer.send({ to: row.email, ...verificationEmail({ firstName: row.first_name, verifyUrl }) });
      logger.info('mail.verification.sent', { participantId: row.id });
      return { status: 'sent' };
    } catch (err) {
      logger.warn('mail.verification.failed', { participantId: row.id, reason: err.message });
      return { status: 'failed', error: err.message };
    }
  }

  async function insert(data, source, mxStatus) {
    try {
      const { rows } = await db.query(
        `INSERT INTO participants (first_name, last_name, email, email_normalized, mx_status, source)
         VALUES ($1, $2, $3, $4, $5, $6) RETURNING id`,
        [data.firstName, data.lastName, data.email, data.emailNormalized, mxStatus, source],
      );
      return findById(rows[0].id);
    } catch (err) {
      throw duplicateError(err);
    }
  }

  async function create(input, { sendVerificationEmail = true } = {}) {
    await assertNotDrawn();
    const data = validateParticipantInput(input);
    const mx = await checkDomain(data.email);
    const row = await insert(data, 'admin', mx);
    const sent = sendVerificationEmail ? await sendVerificationDetailed(row, { force: true }) : { status: 'not_sent' };
    logger.info('participant.created', { participantId: row.id, source: 'admin' });
    return { participant: toAdminView(await findById(row.id)), verification: sent.status, verificationError: sent.error ?? null };
  }

  async function update(id, input) {
    await assertNotDrawn();
    const existing = await findById(id);
    const data = validateParticipantInput({
      firstName: input?.firstName ?? existing.first_name,
      lastName: input?.lastName ?? existing.last_name,
      email: input?.email ?? existing.email,
    });
    const emailChanged = data.emailNormalized !== existing.email_normalized;
    const mx = emailChanged ? await checkDomain(data.email) : existing.mx_status;
    try {
      if (emailChanged) {
        await db.query(
          `UPDATE participants SET first_name = $2, last_name = $3, email = $4, email_normalized = $5, mx_status = $6,
             email_verified_at = NULL, verification_token_hash = NULL, verification_expires_at = NULL,
             verification_sent_at = NULL, updated_at = now()
           WHERE id = $1`,
          [id, data.firstName, data.lastName, data.email, data.emailNormalized, mx],
        );
      } else {
        await db.query(
          'UPDATE participants SET first_name = $2, last_name = $3, email = $4, updated_at = now() WHERE id = $1',
          [id, data.firstName, data.lastName, data.email],
        );
      }
    } catch (err) {
      throw duplicateError(err);
    }
    let verification = null;
    let verificationError = null;
    if (emailChanged) {
      // Prévenir l'ancienne adresse : une redirection silencieuse des e-mails serait détectée.
      try {
        await mailer.send({
          to: existing.email,
          ...emailChangedNotice({ firstName: existing.first_name, newEmailMasked: maskEmail(data.email) }),
        });
      } catch (err) {
        logger.warn('mail.email_changed_notice.failed', { participantId: id, reason: err.message });
      }
      ({ status: verification, error: verificationError = null } = await sendVerificationDetailed(await findById(id), { force: true }));
    }
    logger.info('participant.updated', { participantId: id, emailChanged });
    return { participant: toAdminView(await findById(id)), verification, verificationError };
  }

  async function remove(id) {
    await assertNotDrawn();
    const { rows } = await db.query('DELETE FROM participants WHERE id = $1 RETURNING id', [id]);
    if (!rows[0]) throw new AppError(404, 'NOT_FOUND', 'Participant introuvable.');
    logger.info('participant.deleted', { participantId: id });
  }

  async function importList(text) {
    await assertNotDrawn();
    const rows = parseParticipantList(text);
    if (!rows.length) throw new AppError(422, 'EMPTY_IMPORT', 'Aucune ligne exploitable. Format attendu : prénom ; nom ; e-mail.');
    if (rows.length > MAX_IMPORT_ROWS) throw new AppError(422, 'IMPORT_TOO_LARGE', `Import limité à ${MAX_IMPORT_ROWS} lignes.`);
    const mxCache = new Map();
    const results = [];
    for (const row of rows) {
      try {
        const data = validateParticipantInput(row);
        const domain = data.emailNormalized.split('@')[1];
        if (!mxCache.has(domain)) mxCache.set(domain, await checkMx(data.email));
        const mx = mxCache.get(domain);
        if (mx === 'invalid') throw new AppError(422, 'VALIDATION', 'Le domaine de cette adresse ne reçoit pas d\'e-mails.');
        const created = await insert(data, 'admin', mx);
        const verification = await sendVerification(created, { force: true });
        results.push({ line: row.line, status: 'added', name: `${data.firstName} ${data.lastName}`, verification });
      } catch (err) {
        if (!(err instanceof AppError)) throw err;
        const detail = err.details ? Object.values(err.details).join(' ') : err.message;
        results.push({ line: row.line, status: 'error', name: `${row.firstName} ${row.lastName}`.trim(), message: detail });
      }
    }
    logger.info('participant.imported', { added: results.filter((r) => r.status === 'added').length, errors: results.filter((r) => r.status === 'error').length });
    return results;
  }

  /** « Vérifier les adresses e-mail » : nouveau contrôle DNS + lien de confirmation aux non-confirmés. */
  async function verifyAll() {
    await assertNotDrawn();
    const { rows } = await db.query(`SELECT ${PUBLIC_COLUMNS} FROM participants p LEFT JOIN mail_outbox o ON o.participant_id = p.id ORDER BY p.id`);
    const summary = { checked: 0, mxInvalid: 0, verificationSent: 0, verificationFailed: 0, alreadyVerified: 0, throttled: 0 };
    for (const row of rows) {
      summary.checked++;
      const mx = await checkMx(row.email);
      if (mx !== row.mx_status) await db.query('UPDATE participants SET mx_status = $2 WHERE id = $1', [row.id, mx]);
      if (mx === 'invalid') summary.mxInvalid++;
      if (row.email_verified_at) {
        summary.alreadyVerified++;
        continue;
      }
      const result = await sendVerification(row);
      if (result === 'sent') summary.verificationSent++;
      else if (result === 'failed') summary.verificationFailed++;
      else if (result === 'throttled') summary.throttled++;
    }
    return summary;
  }

  async function resendVerification(id) {
    await assertNotDrawn();
    const row = await findById(id);
    if (row.email_verified_at) throw new AppError(409, 'ALREADY_VERIFIED', 'Cette adresse est déjà confirmée.');
    const { status: result, error } = await sendVerificationDetailed(row);
    if (result === 'throttled') throw new AppError(429, 'THROTTLED', 'Un e-mail vient déjà d\'être envoyé. Réessaie dans une minute.');
    if (result === 'failed') throw new AppError(502, 'MAIL_FAILED', `L'envoi de l'e-mail de confirmation a échoué : ${error}`);
    return toAdminView(await findById(id));
  }

  /** Inscription publique. Réponse identique que l'adresse existe ou non. */
  async function register(input) {
    const state = await getDrawState(db);
    const s = await settings.get();
    if (state.done || !s.registrationOpen) {
      throw new AppError(403, 'REGISTRATION_CLOSED', 'Les inscriptions sont closes.');
    }
    if (s.registrationCode && !timingSafeEqualStrings(String(input?.registrationCode ?? '').trim(), s.registrationCode)) {
      throw new AppError(403, 'BAD_REGISTRATION_CODE', 'Code d\'invitation incorrect.');
    }
    const data = validateParticipantInput(input);
    const { rows } = await db.query(
      `SELECT ${PUBLIC_COLUMNS} FROM participants p LEFT JOIN mail_outbox o ON o.participant_id = p.id
       WHERE p.email_normalized = $1`,
      [data.emailNormalized],
    );
    if (rows[0]) {
      if (!rows[0].email_verified_at) await sendVerification(rows[0]);
      return;
    }
    const mx = await checkDomain(data.email);
    const created = await insert(data, 'self', mx);
    await sendVerification(created, { force: true });
    logger.info('participant.created', { participantId: created.id, source: 'self' });
  }

  async function confirmEmail(token) {
    if (typeof token !== 'string' || token.length < 20 || token.length > 100) {
      throw new AppError(400, 'INVALID_TOKEN', 'Lien de confirmation invalide.');
    }
    const { rows } = await db.query(
      `UPDATE participants SET email_verified_at = $2, verification_token_hash = NULL, verification_expires_at = NULL
       WHERE verification_token_hash = $1 AND verification_expires_at > $2 AND email_verified_at IS NULL
       RETURNING first_name`,
      [sha256Hex(token), clock.now()],
    );
    if (!rows[0]) throw new AppError(400, 'INVALID_TOKEN', 'Ce lien de confirmation est invalide ou a expiré.');
    return { firstName: rows[0].first_name };
  }

  async function counts() {
    const { rows } = await db.query(
      `SELECT count(*)::int AS total,
              count(email_verified_at)::int AS verified,
              count(*) FILTER (WHERE mx_status = 'invalid')::int AS mx_invalid
       FROM participants`,
    );
    return { total: rows[0].total, verified: rows[0].verified, unverified: rows[0].total - rows[0].verified, mxInvalid: rows[0].mx_invalid };
  }

  return { list, create, update, remove, importList, verifyAll, resendVerification, register, confirmEmail, counts };
}
