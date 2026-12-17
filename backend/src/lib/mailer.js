import nodemailer from 'nodemailer';

export class MailError extends Error {
  constructor(message) {
    super(message);
    this.name = 'MailError';
  }
}

/**
 * Transport d'e-mails : Resend (API HTTP) ou SMTP (Brevo, OVH, Gmail…).
 * Les messages d'erreur conservés sont volontairement courts et génériques
 * (code HTTP / code SMTP) : jamais le contenu de l'e-mail.
 */
export function createMailer(mailConfig) {
  const base = { from: mailConfig.from, replyTo: mailConfig.replyTo || undefined };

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
          throw new MailError(`Échec SMTP (${code})`);
        }
      },
    };
  }

  throw new Error(`Fournisseur d'e-mails inconnu : ${mailConfig.provider}`);
}
