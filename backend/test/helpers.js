import crypto from 'node:crypto';
import request from 'supertest';
import { loadConfig } from '../src/config.js';
import { createDatabase } from '../src/db/index.js';
import { migrate } from '../src/db/migrate.js';
import { createApp } from '../src/app.js';
import { createLogger } from '../src/lib/logger.js';
import { hashPassword } from '../src/lib/crypto.js';
import { MailError } from '../src/lib/mailer.js';

export const ADMIN_EMAIL = 'organisatrice@example.org';
export const ADMIN_PASSWORD = 'un-mot-de-passe-solide-2026';
let cachedHash;

export function createFakeMailer() {
  const sent = [];
  const failFor = new Set();
  return {
    sent,
    failFor,
    async send(message) {
      if (failFor.has(message.to)) throw new MailError('Resend HTTP 500 (internal_server_error)');
      sent.push(message);
    },
  };
}

export function createFakeClock(iso) {
  let now = new Date(iso);
  return {
    now: () => new Date(now),
    set: (value) => {
      now = new Date(value);
    },
  };
}

export async function createTestContext({ now = '2026-12-17T10:00:00Z', mx = () => 'ok' } = {}) {
  cachedHash ??= await hashPassword(ADMIN_PASSWORD);
  const config = loadConfig({
    NODE_ENV: 'test',
    MAIL_QUEUE_KEY: crypto.randomBytes(32).toString('base64'),
    ADMIN_EMAIL,
    ADMIN_PASSWORD_HASH: cachedHash,
    EMAIL_SEND_DELAY_MS: '0',
    PUBLIC_BASE_URL: 'https://santa.example.org',
    PGLITE_DIR: ':memory:',
  });
  const db = await createDatabase(config);
  await migrate(db, config);
  const logLines = [];
  const logger = createLogger({ level: 'debug', write: (line) => logLines.push(line) });
  const mailer = createFakeMailer();
  const clock = createFakeClock(now);
  const app = createApp({ db, config, mailer, logger, clock, checkMx: async (email) => mx(email), sleep: async () => {} });
  const agent = request.agent(app);
  return { app, db, config, mailer, clock, logLines, agent, services: app.locals.services };
}

/** Requête modifiante avec l'en-tête anti-CSRF. */
export function send(agentOrApp, method, path) {
  const client = typeof agentOrApp === 'function' ? request(agentOrApp) : agentOrApp;
  const r = client[method](path);
  return r.set('X-Requested-With', 'SecretSanta');
}

export async function loginAdmin(agent) {
  const res = await send(agent, 'post', '/api/admin/login').send({ email: ADMIN_EMAIL, password: ADMIN_PASSWORD });
  if (res.status !== 200) throw new Error(`login failed ${res.status}`);
}

export function tokenFromMail(message) {
  return message.text.match(/#token=([A-Za-z0-9_-]+)/)[1];
}

export function codeFromMail(message) {
  return message.text.match(/code de révélation : ([0-9A-Z-]+)/)[1];
}

export function receiverFromMail(message) {
  return message.text.match(/🎁 (.+)\n/)[1];
}

/** Ajoute des participants via l'API admin puis confirme leurs adresses. */
export async function addVerifiedParticipants(ctx, people) {
  for (const p of people) {
    const res = await send(ctx.agent, 'post', '/api/admin/participants').send(p);
    if (res.status !== 201) throw new Error(`add failed ${res.status} ${JSON.stringify(res.body)}`);
    const mail = [...ctx.mailer.sent].reverse().find((m) => m.to === p.email);
    const confirm = await send(ctx.app, 'post', '/api/confirm-email').send({ token: tokenFromMail(mail) });
    if (confirm.status !== 200) throw new Error('confirm failed');
  }
}

export async function waitForQueue(ctx) {
  for (let i = 0; i < 200 && ctx.services.outbox.isRunning(); i++) await new Promise((r) => setTimeout(r, 10));
}

export const PEOPLE = [
  { firstName: 'Alice', lastName: 'Martin', email: 'alice@example.org' },
  { firstName: 'Bruno', lastName: 'Durand', email: 'bruno@example.org' },
  { firstName: 'Chloé', lastName: 'Lefèvre', email: 'chloe@example.org' },
  { firstName: 'David', lastName: "N'Diaye", email: 'david@example.org' },
  { firstName: 'Alice', lastName: 'Bernard', email: 'alice.b@example.org' },
];
