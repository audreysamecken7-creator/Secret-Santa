import fs from 'node:fs';
import pg from 'pg';

/**
 * Adaptateur minimal commun à PostgreSQL (pg) et PGlite (Postgres en WASM,
 * utilisé uniquement en développement local et dans les tests).
 * Toutes les requêtes passent par des paramètres liés ($1, $2…) : aucune
 * concaténation de valeurs utilisateur dans le SQL.
 */
export async function createDatabase(config) {
  if (config.databaseUrl) {
    const pool = new pg.Pool({
      connectionString: config.databaseUrl,
      ssl: config.databaseSsl ? { rejectUnauthorized: config.databaseSslRejectUnauthorized } : undefined,
      max: 10,
    });
    return {
      kind: 'postgres',
      query: (text, params) => pool.query(text, params),
      exec: (sql) => pool.query(sql),
      async tx(fn) {
        const client = await pool.connect();
        try {
          await client.query('BEGIN');
          const result = await fn({ query: (text, params) => client.query(text, params) });
          await client.query('COMMIT');
          return result;
        } catch (err) {
          await client.query('ROLLBACK').catch(() => {});
          throw err;
        } finally {
          client.release();
        }
      },
      close: () => pool.end(),
    };
  }

  if (config.isProd) throw new Error('DATABASE_URL est obligatoire en production.');

  let PGlite;
  try {
    ({ PGlite } = await import('@electric-sql/pglite'));
  } catch {
    throw new Error('DATABASE_URL absent et @electric-sql/pglite non installé (npm install).');
  }
  let db;
  if (config.pgliteDir === ':memory:') {
    db = new PGlite();
  } else {
    fs.mkdirSync(config.pgliteDir, { recursive: true });
    db = new PGlite(config.pgliteDir);
  }
  await db.waitReady;
  return {
    kind: 'pglite',
    query: (text, params) => db.query(text, params),
    exec: (sql) => db.exec(sql),
    tx: (fn) => db.transaction((tx) => fn({ query: (text, params) => tx.query(text, params) })),
    close: () => db.close(),
  };
}
