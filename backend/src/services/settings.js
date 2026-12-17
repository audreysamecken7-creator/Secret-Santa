import { AppError } from '../lib/errors.js';
import { isValidTime, utcToZonedTime, zonedTimeToUtc } from '../lib/time.js';

export function createSettingsService({ db, config }) {
  async function get() {
    const { rows } = await db.query(
      'SELECT reveal_at, registration_open, registration_code FROM settings WHERE id = 1',
    );
    const row = rows[0];
    return {
      revealAt: new Date(row.reveal_at),
      revealTime: utcToZonedTime(new Date(row.reveal_at), config.event.timezone),
      registrationOpen: row.registration_open,
      registrationCode: row.registration_code || '',
    };
  }

  async function update(input) {
    const current = await get();
    let revealAt = current.revealAt;
    if (input.revealTime !== undefined) {
      if (!isValidTime(input.revealTime)) throw new AppError(422, 'INVALID_TIME', 'Heure invalide (format HH:MM).');
      // La date est figée au 25 décembre 2026 : seule l'heure est réglable.
      revealAt = zonedTimeToUtc(config.event.date, input.revealTime, config.event.timezone);
    }
    let registrationOpen = current.registrationOpen;
    if (input.registrationOpen !== undefined) {
      if (typeof input.registrationOpen !== 'boolean') throw new AppError(422, 'INVALID_VALUE', 'registrationOpen doit être un booléen.');
      registrationOpen = input.registrationOpen;
    }
    let registrationCode = current.registrationCode;
    if (input.registrationCode !== undefined) {
      if (typeof input.registrationCode !== 'string' || input.registrationCode.trim().length > 64) {
        throw new AppError(422, 'INVALID_VALUE', 'Le code d\'invitation doit faire 64 caractères au plus.');
      }
      registrationCode = input.registrationCode.trim();
    }
    await db.query(
      'UPDATE settings SET reveal_at = $1, registration_open = $2, registration_code = $3, updated_at = now() WHERE id = 1',
      [revealAt, registrationOpen, registrationCode || null],
    );
    return get();
  }

  function eventStartAt() {
    return zonedTimeToUtc(config.event.date, '00:00', config.event.timezone);
  }

  return { get, update, eventStartAt };
}

export async function getDrawState(db) {
  const { rows } = await db.query('SELECT drawn_at, participant_count FROM draw_state WHERE id = 1');
  const row = rows[0];
  return { done: Boolean(row?.drawn_at), drawnAt: row?.drawn_at ? new Date(row.drawn_at) : null, participantCount: row?.participant_count ?? null };
}
