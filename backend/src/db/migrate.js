import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { zonedTimeToUtc } from '../lib/time.js';

const here = path.dirname(fileURLToPath(import.meta.url));

/** Applique le schéma (idempotent) et crée la ligne de paramètres par défaut. */
export async function migrate(db, config) {
  const sql = fs.readFileSync(path.join(here, 'schema.sql'), 'utf8');
  await db.exec(sql);
  const defaultRevealAt = zonedTimeToUtc(config.event.date, config.event.defaultRevealTime, config.event.timezone);
  await db.query(
    'INSERT INTO settings (id, reveal_at) VALUES (1, $1) ON CONFLICT (id) DO NOTHING',
    [defaultRevealAt],
  );
  // Plus d'étape de confirmation par e-mail : les participants déjà ajoutés sont inscrits
  // d'office et les anciens liens de confirmation deviennent inutilisables.
  // (Uniquement avant le tirage : la liste est ensuite figée par les triggers.)
  await db.query(
    `UPDATE participants
        SET email_verified_at = COALESCE(email_verified_at, now()),
            verification_token_hash = NULL, verification_expires_at = NULL
      WHERE (email_verified_at IS NULL OR verification_token_hash IS NOT NULL)
        AND NOT EXISTS (SELECT 1 FROM draw_state WHERE id = 1 AND drawn_at IS NOT NULL)`,
  );
}

// Exécution directe : `npm run db:migrate`
if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const { loadConfig } = await import('../config.js');
  const { createDatabase } = await import('./index.js');
  const config = loadConfig();
  const db = await createDatabase(config);
  try {
    await migrate(db, config);
    console.log(`Schéma appliqué (${db.kind}).`);
  } finally {
    await db.close();
  }
}
