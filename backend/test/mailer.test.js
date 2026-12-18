import { afterEach, describe, expect, it, vi } from 'vitest';
import { createMailer, MailError } from '../src/lib/mailer.js';

const config = { provider: 'brevo', from: 'Secret Santa 2026 <noel@exemple.fr>', replyTo: '', brevoApiKey: 'xkeysib-test' };

afterEach(() => vi.unstubAllGlobals());

describe('fournisseur Brevo (API HTTP)', () => {
  it('envoie le bon corps et la clé API', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response('{"messageId":"x"}', { status: 201 }));
    vi.stubGlobal('fetch', fetchMock);
    await createMailer(config).send({ to: 'a@b.fr', subject: 'Sujet', html: '<p>h</p>', text: 't' });
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('https://api.brevo.com/v3/smtp/email');
    expect(init.headers['api-key']).toBe('xkeysib-test');
    expect(JSON.parse(init.body)).toEqual({
      sender: { name: 'Secret Santa 2026', email: 'noel@exemple.fr' },
      to: [{ email: 'a@b.fr' }],
      subject: 'Sujet',
      htmlContent: '<p>h</p>',
      textContent: 't',
    });
  });

  it('remonte une raison lisible en cas de refus', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('{"code":"unauthorized","message":"Key not found"}', { status: 401 })));
    const err = await createMailer(config).send({ to: 'a@b.fr', subject: 's', html: 'h', text: 't' }).catch((e) => e);
    expect(err).toBeInstanceOf(MailError);
    expect(err.message).toMatch(/Brevo HTTP 401 \(clé API Brevo refusée/);

    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('{"code":"invalid_parameter","message":"sender is not valid"}', { status: 400 })));
    const err2 = await createMailer(config).send({ to: 'a@b.fr', subject: 's', html: 'h', text: 't' }).catch((e) => e);
    expect(err2.message).toBe('Brevo HTTP 400 (invalid_parameter : sender is not valid)');
  });
});
