import { loadConfig } from './config.js';
import { createDatabase } from './db/index.js';
import { migrate } from './db/migrate.js';
import { createLogger } from './lib/logger.js';
import { createMailer } from './lib/mailer.js';
import { createApp } from './app.js';

const logger = createLogger({ level: process.env.LOG_LEVEL || 'info' });

let config;
try {
  config = loadConfig();
} catch (err) {
  console.error(err.message);
  process.exit(1);
}

const db = await createDatabase(config);
await migrate(db, config);
const mailer = createMailer(config.mail);
let clock;
if (config.devSimulatedNow) {
  // Horloge décalée, mais qui continue d'avancer normalement.
  const offset = config.devSimulatedNow.getTime() - Date.now();
  clock = { now: () => new Date(Date.now() + offset) };
  logger.warn('dev.simulated_clock', { simulatedNow: config.devSimulatedNow.toISOString() });
}
const app = createApp({ db, config, mailer, logger, clock });

// Reprise des envois interrompus éventuels.
await app.locals.services.outbox.recover();

const server = app.listen(config.port, () => {
  logger.info('server.started', { port: config.port, env: config.env, database: db.kind, emailProvider: config.mail.provider });
});

async function shutdown(signal) {
  logger.info('server.stopping', { signal });
  server.close(async () => {
    await db.close().catch(() => {});
    process.exit(0);
  });
  setTimeout(() => process.exit(1), 10_000).unref();
}
process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
