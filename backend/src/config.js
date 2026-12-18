import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));

function bool(value, fallback) {
  if (value === undefined || value === '') return fallback;
  return ['1', 'true', 'yes', 'on'].includes(String(value).toLowerCase());
}

function int(value, fallback) {
  if (value === undefined || value === '') return fallback;
  const n = Number.parseInt(value, 10);
  return Number.isFinite(n) ? n : fallback;
}

function parseTrustProxy(value, isProd) {
  if (value === undefined || value === '') return isProd ? 1 : false;
  if (value === 'true') return true;
  if (value === 'false') return false;
  const n = Number.parseInt(value, 10);
  return Number.isFinite(n) ? n : value;
}

/**
 * Nettoie une valeur secrète collée à la main dans un tableau de bord :
 * espaces, guillemets et préfixe « NOM= » recopié par erreur.
 */
export function cleanSecret(value, name) {
  if (typeof value !== 'string') return '';
  let v = value.trim();
  if (v.startsWith(`${name}=`)) v = v.slice(name.length + 1).trim();
  if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) v = v.slice(1, -1).trim();
  return v;
}

/**
 * Charge et valide la configuration. Lève une erreur listant tout ce qui manque,
 * afin qu'un serveur mal configuré ne démarre jamais à moitié.
 */
export function loadConfig(env = process.env) {
  const isProd = env.NODE_ENV === 'production';
  const isTest = env.NODE_ENV === 'test';
  const errors = [];

  let mailQueueKey = null;
  const rawKey = cleanSecret(env.MAIL_QUEUE_KEY, 'MAIL_QUEUE_KEY');
  if (rawKey) {
    mailQueueKey = Buffer.from(rawKey, 'base64');
    if (mailQueueKey.length !== 32) {
      errors.push(
        `MAIL_QUEUE_KEY doit encoder exactement 32 octets en base64 (npm run generate-key) : ` +
          `valeur reçue de ${rawKey.length} caractères (${mailQueueKey.length} octets), attendu 44 caractères se terminant par « = ».`,
      );
    }
  } else {
    errors.push('MAIL_QUEUE_KEY est obligatoire (npm run generate-key).');
  }

  const config = {
    env: env.NODE_ENV || 'development',
    isProd,
    isTest,
    port: int(env.PORT, 3000),
    trustProxy: parseTrustProxy(env.TRUST_PROXY, isProd),
    publicBaseUrl: (env.PUBLIC_BASE_URL || 'http://localhost:5173').replace(/\/+$/, ''),
    cookieSecure: bool(env.COOKIE_SECURE, isProd),

    databaseUrl: env.DATABASE_URL || null,
    databaseSsl: bool(env.DATABASE_SSL, false),
    databaseSslRejectUnauthorized: bool(env.DATABASE_SSL_REJECT_UNAUTHORIZED, true),
    pgliteDir: env.PGLITE_DIR || path.resolve(here, '../.data/pglite'),

    admin: {
      email: (env.ADMIN_EMAIL || '').trim().toLowerCase(),
      passwordHash: cleanSecret(env.ADMIN_PASSWORD_HASH, 'ADMIN_PASSWORD_HASH'),
      sessionHours: int(env.ADMIN_SESSION_HOURS, 8),
    },

    mailQueueKey,

    mail: {
      provider: (env.EMAIL_PROVIDER || '').toLowerCase(),
      from: env.EMAIL_FROM || '',
      replyTo: env.EMAIL_REPLY_TO || '',
      resendApiKey: env.RESEND_API_KEY || '',
      brevoApiKey: cleanSecret(env.BREVO_API_KEY, 'BREVO_API_KEY'),
      smtp: {
        host: env.SMTP_HOST || '',
        port: int(env.SMTP_PORT, 587),
        secure: bool(env.SMTP_SECURE, false),
        user: env.SMTP_USER || '',
        pass: env.SMTP_PASS || '',
      },
      sendDelayMs: int(env.EMAIL_SEND_DELAY_MS, 600),
      mxCheck: bool(env.EMAIL_MX_CHECK, true),
    },

    event: {
      year: 2026,
      date: '2026-12-25',
      timezone: env.APP_TIMEZONE || 'Europe/Paris',
      defaultRevealTime: env.DEFAULT_REVEAL_TIME || '00:00',
    },

    draw: {
      minParticipants: 3,
    },

    serveFrontend: bool(env.SERVE_FRONTEND, false),
    frontendDist: path.resolve(here, env.FRONTEND_DIST || '../../frontend/dist'),
  };

  if (!config.admin.email) errors.push('ADMIN_EMAIL est obligatoire.');
  if (!config.admin.passwordHash.startsWith('scrypt$')) {
    errors.push('ADMIN_PASSWORD_HASH est obligatoire (npm run hash-password).');
  }
  if (!/^\d{2}:\d{2}$/.test(config.event.defaultRevealTime)) errors.push('DEFAULT_REVEAL_TIME doit être au format HH:MM.');
  try {
    new Intl.DateTimeFormat('fr-FR', { timeZone: config.event.timezone });
  } catch {
    errors.push(`APP_TIMEZONE invalide : ${config.event.timezone}`);
  }

  if (!isTest) {
    if (!['brevo', 'resend', 'smtp'].includes(config.mail.provider)) errors.push('EMAIL_PROVIDER doit valoir "brevo", "resend" ou "smtp".');
    if (config.mail.provider === 'brevo' && !config.mail.brevoApiKey) errors.push('BREVO_API_KEY est obligatoire avec EMAIL_PROVIDER=brevo (Brevo → SMTP & API → Clés API).');
    if (!config.mail.from) errors.push('EMAIL_FROM est obligatoire.');
    if (config.mail.provider === 'resend' && !config.mail.resendApiKey) errors.push('RESEND_API_KEY est obligatoire avec EMAIL_PROVIDER=resend.');
    if (config.mail.provider === 'smtp' && !config.mail.smtp.host) errors.push('SMTP_HOST est obligatoire avec EMAIL_PROVIDER=smtp.');
  }

  // Outil de test local uniquement : fait « voyager dans le temps » l'horloge du serveur
  // (ex. DEV_SIMULATED_NOW=2026-12-25T10:00:00+01:00) pour essayer la révélation avant le jour J.
  config.devSimulatedNow = null;
  if (env.DEV_SIMULATED_NOW) {
    if (isProd) {
      errors.push('DEV_SIMULATED_NOW est interdit en production.');
    } else {
      const d = new Date(env.DEV_SIMULATED_NOW);
      if (Number.isNaN(d.getTime())) errors.push('DEV_SIMULATED_NOW doit être une date ISO valide.');
      else config.devSimulatedNow = d;
    }
  }

  if (isProd) {
    if (!config.databaseUrl) errors.push('DATABASE_URL est obligatoire en production.');
    if (!config.publicBaseUrl.startsWith('https://')) errors.push('PUBLIC_BASE_URL doit être en https:// en production.');
  }

  if (errors.length) {
    const err = new Error(`Configuration invalide :\n - ${errors.join('\n - ')}`);
    err.configErrors = errors;
    throw err;
  }
  return config;
}
