import { AppError } from '../lib/errors.js';
import { generateRevealCode, sealAssignment, sealQueuePayload } from '../lib/crypto.js';
import { randomDerangement } from '../lib/derangement.js';

/**
 * Nom affiché du destinataire : le prénom, ou « prénom nom » quand
 * plusieurs participants partagent le même prénom.
 */
export function buildDisplayNames(people) {
  const counts = new Map();
  for (const p of people) {
    const key = p.first_name.toLocaleLowerCase('fr');
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  const names = new Map();
  for (const p of people) {
    const shared = counts.get(p.first_name.toLocaleLowerCase('fr')) > 1;
    names.set(p.id, shared ? `${p.first_name} ${p.last_name}` : p.first_name);
  }
  return names;
}

/**
 * Tirage unique et définitif, exécuté entièrement côté serveur, dans une
 * transaction. Aucune valeur issue du tirage n'est renvoyée, journalisée ou
 * stockée en clair : la fonction ne renvoie que la date et le nombre de participants.
 */
export function createDrawService({ db, config, clock, logger, outbox }) {
  async function run() {
    const result = await db.tx(async (tx) => {
      const state = (await tx.query('SELECT drawn_at FROM draw_state WHERE id = 1 FOR UPDATE')).rows[0];
      if (state.drawn_at) throw new AppError(409, 'DRAW_ALREADY_DONE', 'Le tirage a déjà été effectué. Il ne peut pas être refait.');

      const people = (
        await tx.query('SELECT id, first_name, last_name, email_verified_at FROM participants ORDER BY id FOR UPDATE')
      ).rows;

      if (people.length < config.draw.minParticipants) {
        throw new AppError(422, 'NOT_ENOUGH_PARTICIPANTS', `Il faut au moins ${config.draw.minParticipants} participants pour lancer le tirage.`);
      }
      const unverified = people.filter((p) => !p.email_verified_at).length;
      if (unverified) {
        throw new AppError(422, 'EMAILS_NOT_VERIFIED', `${unverified} participant(s) n'ont pas encore confirmé leur adresse e-mail.`);
      }

      const names = buildDisplayNames(people);
      const perm = randomDerangement(people.length);

      const sealed = await Promise.all(
        people.map(async (giver, i) => {
          const receiverName = names.get(people[perm[i]].id);
          const code = generateRevealCode();
          const assignment = await sealAssignment({ code, giverId: giver.id, receiverName });
          const queued = sealQueuePayload(config.mailQueueKey, giver.id, { code, receiverName });
          return { giverId: giver.id, assignment, queued };
        }),
      );
      perm.fill(-1);

      for (const { giverId, assignment, queued } of sealed) {
        await tx.query(
          'INSERT INTO assignments (giver_id, kdf_salt, iv, ciphertext, auth_tag) VALUES ($1, $2, $3, $4, $5)',
          [giverId, assignment.salt, assignment.iv, assignment.ciphertext, assignment.authTag],
        );
        await tx.query(`INSERT INTO mail_outbox (participant_id, status, sealed_payload) VALUES ($1, 'pending', $2)`, [
          giverId,
          queued,
        ]);
      }

      const drawnAt = clock.now();
      await tx.query('UPDATE draw_state SET drawn_at = $1, participant_count = $2 WHERE id = 1', [drawnAt, people.length]);
      await tx.query('UPDATE settings SET registration_open = FALSE, updated_at = now() WHERE id = 1');
      return { drawnAt, participantCount: people.length };
    });

    logger.info('draw.completed', { participantCount: result.participantCount });
    outbox.processQueue();
    return result;
  }

  return { run };
}
