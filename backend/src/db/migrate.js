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
