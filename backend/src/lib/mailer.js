import nodemailer from 'nodemailer';

export class MailError extends Error {
  constructor(message) {
    super(message);
    this.name = 'MailError';
  }
}

/** « Nom <adresse> » → { name, email } (format attendu par l'API Brevo). */
export function parseAddress(value) {
  const m = /^\s*"?([^"<]*?)"?\s*<\s*([^>\s]+)\s*>\s*$/.exec(value || '');
  if (m) return { name: m[1].trim() || undefined, email: m[2] };
  return { email: String(value || '').trim() };
}

const BREVO_HINTS = {
  401: 'clé API Brevo refusée : vérifier BREVO_API_KEY',
  403: 'accès refusé par Brevo : compte non activé ou adresse IP non autorisée',
};

function smtpHint(err) {
  if (['ETIMEDOUT', 'ECONNECTION', 'ESOCKET', 'ECONNREFUSED'].includes(err.code)) {
    return "serveur SMTP injoignable : port bloqué par l'hébergeur (Render gratuit bloque le SMTP), utiliser EMAIL_PROVIDER=brevo";
  }
  if (err.code === 'EAUTH' || err.responseCode === 535) return 'identifiants SMTP refusés : vérifier SMTP_USER et SMTP_PASS';
  if (err.responseCode === 550 || err.responseCode === 553) return 'expéditeur refusé : vérifier EMAIL_FROM (expéditeur validé chez le fournisseur)';
  return '';
}

/**
 * Transport d'e-mails : Brevo (API HTTP), Resend (API HTTP) ou SMTP (OVH, Gmail…).
 * Les messages d'erreur conservés sont volontairement courts et génériques
 * (code HTTP / code SMTP) : jamais le contenu de l'e-mail.
 */
export function createMailer(mailConfig) {
  const base = { from: mailConfig.from, replyTo: mailConfig.replyTo || undefined };

  if (mailConfig.provider === 'brevo') {
    const sender = parseAddress(base.from);
    const replyTo = base.replyTo ? parseAddress(base.replyTo) : undefined;
    return {
      async send({ to, subject, html, text }) {
        let res;
        try {
          res = await fetch('https://api.brevo.com/v3/smtp/email', {
            method: 'POST',
            headers: { 'api-key': mailConfig.brevoApiKey, 'Content-Type': 'application/json', Accept: 'application/json' },
            body: JSON.stringify({ sender, to: [{ email: to }], replyTo, subject, htmlContent: html, textContent: text }),
            signal: AbortSignal.timeout(15000),
          });
        } catch (err) {
          throw new MailError(`Brevo injoignable (${err.name})`);
        }
        if (!res.ok) {
          let detail = '';
          try {
            const body = await res.json();
            detail = [body?.code, body?.message].filter(Boolean).join(' : ');
          } catch {
            /* corps non JSON */
          }
          const hint = BREVO_HINTS[res.status] || detail.slice(0, 160);
          throw new MailError(`Brevo HTTP ${res.status}${hint ? ` (${hint})` : ''}`);
        }
      },
    };
  }

  if (mailConfig.provider === 'resend') {
    return {
      async send({ to, subject, html, text }) {
        let res;
        try {
          res = await fetch('https://api.resend.com/emails', {
            method: 'POST',
            headers: {
              Authorization: `Bearer ${mailConfig.resendApiKey}`,
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({
              from: base.from,
              to: [to],
              reply_to: base.replyTo,
              subject,
              html,
              text,
            }),
            signal: AbortSignal.timeout(15000),
          });
        } catch (err) {
          throw new MailError(`Resend injoignable (${err.name})`);
        }
        if (!res.ok) {
          let name = '';
          try {
            name = (await res.json())?.name ?? '';
          } catch {
            /* corps non JSON */
          }
          throw new MailError(`Resend HTTP ${res.status}${name ? ` (${String(name).slice(0, 60)})` : ''}`);
        }
      },
    };
  }

  if (mailConfig.provider === 'smtp') {
    const transport = nodemailer.createTransport({
      host: mailConfig.smtp.host,
      port: mailConfig.smtp.port,
      secure: mailConfig.smtp.secure,
      auth: mailConfig.smtp.user ? { user: mailConfig.smtp.user, pass: mailConfig.smtp.pass } : undefined,
      connectionTimeout: 15000,
      greetingTimeout: 15000,
      socketTimeout: 20000,
    });
    return {
      async send({ to, subject, html, text }) {
        try {
          await transport.sendMail({ ...base, to, subject, html, text });
        } catch (err) {
          const code = err.responseCode ? `SMTP ${err.responseCode}` : err.code || 'SMTP';
          const hint = smtpHint(err);
          throw new MailError(`Échec SMTP (${code})${hint ? ` : ${hint}` : ''}`);
        }
      },
    };
  }

  throw new Error(`Fournisseur d'e-mails inconnu : ${mailConfig.provider}`);
}
