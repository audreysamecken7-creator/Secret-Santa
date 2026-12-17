import { beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import {
  addVerifiedParticipants,
  ADMIN_EMAIL,
  codeFromMail,
  createTestContext,
  loginAdmin,
  PEOPLE,
  receiverFromMail,
  send,
  tokenFromMail,
  waitForQueue,
} from './helpers.js';

const drawMails = (ctx) => ctx.mailer.sent.filter((m) => m.subject.includes('Ton Secret Santa 2026 est prêt'));

describe('Scénario complet : tirage, e-mails, révélation', () => {
  let ctx;
  const codes = new Map(); // email -> code (connu seulement via la boîte mail simulée)
  const receivers = new Map(); // email -> nom du destinataire

  beforeAll(async () => {
    ctx = await createTestContext();
    await loginAdmin(ctx.agent);
    await addVerifiedParticipants(ctx, PEOPLE);
  });

  it('l\'aperçu admin autorise le tirage quand tout est confirmé', async () => {
    const res = await ctx.agent.get('/api/admin/overview');
    expect(res.status).toBe(200);
    expect(res.body.participants).toMatchObject({ total: 5, verified: 5, unverified: 0 });
    expect(res.body.canDraw).toBe(true);
  });

  it('exige une confirmation explicite', async () => {
    const res = await send(ctx.agent, 'post', '/api/admin/draw').send({});
    expect(res.status).toBe(400);
  });

  it('lance le tirage et ne renvoie que la date et le nombre de participants', async () => {
    const res = await send(ctx.agent, 'post', '/api/admin/draw').send({ confirm: 'TIRAGE' });
    expect(res.status).toBe(201);
    expect(Object.keys(res.body).sort()).toEqual(['drawnAt', 'participantCount']);
    expect(res.body.participantCount).toBe(5);
    await waitForQueue(ctx);
  });

  it('envoie un e-mail individuel à chacun, avec un seul destinataire', () => {
    const mails = drawMails(ctx);
    expect(mails).toHaveLength(5);
    expect(new Set(mails.map((m) => m.to))).toEqual(new Set(PEOPLE.map((p) => p.email)));
    for (const m of mails) {
      expect(m.text.match(/🎁/g)).toHaveLength(1);
      codes.set(m.to, codeFromMail(m));
      receivers.set(m.to, receiverFromMail(m));
    }
  });

  it('les attributions forment une permutation sans point fixe', () => {
    const displayOf = (p) => (p.firstName === 'Alice' ? `${p.firstName} ${p.lastName}` : p.firstName);
    const all = PEOPLE.map(displayOf);
    const got = PEOPLE.map((p) => receivers.get(p.email));
    expect([...got].sort()).toEqual([...all].sort()); // chacun reçoit exactement une fois
    PEOPLE.forEach((p) => expect(receivers.get(p.email)).not.toBe(displayOf(p))); // personne ne se tire
  });

  it('la base ne contient aucun destinataire en clair et la file d\'envoi est purgée', async () => {
    const { rows } = await ctx.db.query('SELECT * FROM assignments');
    expect(rows).toHaveLength(5);
    expect(Object.keys(rows[0]).some((k) => /receiver|recipient/.test(k))).toBe(false);
    const dump = rows.map((r) => Buffer.from(r.ciphertext).toString('latin1')).join('');
    for (const p of PEOPLE) expect(dump.includes(p.firstName)).toBe(false);
    const outbox = await ctx.db.query('SELECT status, sealed_payload FROM mail_outbox');
    expect(outbox.rows.every((r) => r.status === 'sent' && r.sealed_payload === null)).toBe(true);
  });

  it('aucune réponse de l\'espace admin ne contient de donnée de tirage', async () => {
    const bodies = [
      (await ctx.agent.get('/api/admin/overview')).text,
      (await ctx.agent.get('/api/admin/participants')).text,
    ];
    for (const body of bodies) {
      expect(body).not.toMatch(/receiver|assignment|ciphertext|sealed|revealCode/i);
      for (const code of codes.values()) expect(body).not.toContain(code);
    }
  });

  it('les journaux ne contiennent ni code ni destinataire', () => {
    const logs = ctx.logLines.join('\n');
    for (const code of codes.values()) expect(logs).not.toContain(code);
    expect(logs).not.toMatch(/receiver|🎁/i);
    expect(logs).toContain('draw.completed');
  });

  it('le tirage ne peut pas être refait', async () => {
    const res = await send(ctx.agent, 'post', '/api/admin/draw').send({ confirm: 'TIRAGE' });
    expect(res.status).toBe(409);
  });

  it('les participants sont figés après le tirage', async () => {
    const list = (await ctx.agent.get('/api/admin/participants')).body.participants;
    const id = list[0].id;
    expect((await send(ctx.agent, 'post', '/api/admin/participants').send({ firstName: 'Eve', lastName: 'Roux', email: 'eve@example.org' })).status).toBe(409);
    expect((await send(ctx.agent, 'patch', `/api/admin/participants/${id}`).send({ email: 'pirate@example.org' })).status).toBe(409);
    expect((await send(ctx.agent, 'delete', `/api/admin/participants/${id}`)).status).toBe(409);
  });

  it('la base elle-même refuse de modifier les attributions ou d\'annuler le tirage', async () => {
    await expect(ctx.db.query("UPDATE assignments SET ciphertext = '\\x00'::bytea")).rejects.toThrow(/SS_LOCKED/);
    await expect(ctx.db.query('DELETE FROM assignments')).rejects.toThrow(/SS_LOCKED/);
    await expect(ctx.db.query('TRUNCATE assignments CASCADE')).rejects.toThrow(/SS_LOCKED/);
    await expect(ctx.db.query('UPDATE draw_state SET drawn_at = NULL')).rejects.toThrow(/SS_LOCKED/);
    await expect(ctx.db.query("UPDATE participants SET email = 'x@y.fr'")).rejects.toThrow(/SS_LOCKED/);
    await expect(ctx.db.query("UPDATE mail_outbox SET sealed_payload = '\\x00'::bytea")).rejects.toThrow(/SS_LOCKED/);
  });

  it('la révélation est verrouillée avant le 25 décembre (horloge serveur)', async () => {
    const status = await request(ctx.app).get('/api/reveal/status');
    expect(status.body.locked).toBe(true);
    const [email, code] = [...codes.entries()][0];
    const res = await send(ctx.app, 'post', '/api/reveal').send({ email, code });
    expect(res.status).toBe(423);
    expect(res.body.error.message).toContain('Patience');

    ctx.clock.set('2026-12-24T22:59:59Z'); // 23:59:59 à Paris
    expect((await send(ctx.app, 'post', '/api/reveal').send({ email, code })).status).toBe(423);
  });

  it('à partir du 25 décembre, chacun ne voit que son propre destinataire', async () => {
    ctx.clock.set('2026-12-24T23:00:00Z'); // 25/12 00:00 à Paris
    expect((await request(ctx.app).get('/api/reveal/status')).body.locked).toBe(false);
    for (const [email, code] of codes) {
      const res = await send(ctx.app, 'post', '/api/reveal').send({ email: email.toUpperCase(), code: code.toLowerCase() });
      expect(res.status).toBe(200);
      expect(Object.keys(res.body).sort()).toEqual(['giverFirstName', 'receiverName']);
      expect(res.body.receiverName).toBe(receivers.get(email));
    }
  });

  it('le code d\'une autre personne ne fonctionne pas', async () => {
    const [[emailA], [, codeB]] = [...codes.entries()];
    const res = await send(ctx.app, 'post', '/api/reveal').send({ email: emailA, code: codeB });
    expect(res.status).toBe(401);
  });

  it('une adresse inconnue reçoit la même réponse qu\'un mauvais code', async () => {
    const res = await send(ctx.app, 'post', '/api/reveal').send({ email: 'inconnu@example.org', code: [...codes.values()][0] });
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('INVALID_CREDENTIALS');
  });

  it('verrouille le compte après 5 codes faux, même avec le bon code ensuite', async () => {
    const [email, code] = [...codes.entries()][2];
    const wrong = 'ABCDE-FGHJK-MNPQR-STVWX';
    for (let i = 0; i < 4; i++) {
      expect((await send(ctx.app, 'post', '/api/reveal').send({ email, code: wrong })).status).toBe(401);
    }
    expect((await send(ctx.app, 'post', '/api/reveal').send({ email, code: wrong })).status).toBe(401);
    expect((await send(ctx.app, 'post', '/api/reveal').send({ email, code })).status).toBe(429);
    ctx.clock.set('2026-12-24T23:16:00Z');
    expect((await send(ctx.app, 'post', '/api/reveal').send({ email, code })).status).toBe(200);
  });

  it('les entrées malformées sont rejetées sans toucher la base', async () => {
    const res = await send(ctx.app, 'post', '/api/reveal').send({ email: "x' OR '1'='1", code: "' OR 1=1 --" });
    expect(res.status).toBe(400);
  });
});

describe('Échec d\'envoi et relance sans nouveau tirage', () => {
  let ctx;
  beforeAll(async () => {
    ctx = await createTestContext();
    await loginAdmin(ctx.agent);
    await addVerifiedParticipants(ctx, PEOPLE.slice(0, 3));
    ctx.mailer.failFor.add('bruno@example.org');
    await send(ctx.agent, 'post', '/api/admin/draw').send({ confirm: 'TIRAGE' });
    await waitForQueue(ctx);
  });

  it('signale l\'échec dans le tableau de bord', async () => {
    const overview = (await ctx.agent.get('/api/admin/overview')).body;
    expect(overview.emails).toMatchObject({ sent: 2, failed: 1 });
    const bruno = (await ctx.agent.get('/api/admin/participants')).body.participants.find((p) => p.email === 'bruno@example.org');
    expect(bruno.mail.status).toBe('failed');
    expect(bruno.mail.lastError).toContain('Resend HTTP 500');
    expect(drawMails(ctx).some((m) => m.to === 'bruno@example.org')).toBe(false);
  });

  it('relance l\'envoi avec la même attribution', async () => {
    const before = (await ctx.db.query('SELECT giver_id, ciphertext FROM assignments ORDER BY giver_id')).rows;
    const bruno = (await ctx.agent.get('/api/admin/participants')).body.participants.find((p) => p.email === 'bruno@example.org');

    const stillFailing = await send(ctx.agent, 'post', `/api/admin/emails/${bruno.id}/retry`);
    expect(stillFailing.body.status).toBe('failed');

    ctx.mailer.failFor.clear();
    const ok = await send(ctx.agent, 'post', `/api/admin/emails/${bruno.id}/retry`);
    expect(ok.status).toBe(200);
    expect(ok.body).toEqual({ status: 'sent' });

    const after = (await ctx.db.query('SELECT giver_id, ciphertext FROM assignments ORDER BY giver_id')).rows;
    expect(after.map((r) => Buffer.from(r.ciphertext).toString('hex'))).toEqual(before.map((r) => Buffer.from(r.ciphertext).toString('hex')));

    const mail = drawMails(ctx).find((m) => m.to === 'bruno@example.org');
    expect(mail).toBeDefined();
    const outbox = (await ctx.db.query('SELECT sealed_payload FROM mail_outbox WHERE participant_id = $1', [bruno.id])).rows[0];
    expect(outbox.sealed_payload).toBeNull();

    expect((await send(ctx.agent, 'post', `/api/admin/emails/${bruno.id}/retry`)).status).toBe(409);

    ctx.clock.set('2026-12-25T10:00:00Z');
    const reveal = await send(ctx.app, 'post', '/api/reveal').send({ email: 'bruno@example.org', code: codeFromMail(mail) });
    expect(reveal.status).toBe(200);
    expect(reveal.body.receiverName).toBe(receiverFromMail(mail));
  });

  it('« relancer tous les échecs » remet en file uniquement les échecs', async () => {
    await loginAdmin(ctx.agent); // l'horloge a avancé au 25/12 : session précédente expirée
    const res = await send(ctx.agent, 'post', '/api/admin/emails/retry-failed');
    expect(res.body.queued).toBe(0);
  });
});

describe('Sécurité de l\'espace administrateur', () => {
  let ctx;
  beforeAll(async () => {
    ctx = await createTestContext();
  });

  it('refuse l\'accès sans session', async () => {
    expect((await request(ctx.app).get('/api/admin/participants')).status).toBe(401);
    expect((await request(ctx.app).get('/api/admin/overview')).status).toBe(401);
    expect((await send(ctx.app, 'post', '/api/admin/draw').send({ confirm: 'TIRAGE' })).status).toBe(401);
  });

  it('refuse les requêtes modifiantes sans en-tête anti-CSRF', async () => {
    const res = await request(ctx.app).post('/api/admin/login').send({ email: ADMIN_EMAIL, password: 'x' });
    expect(res.status).toBe(403);
  });

  it('pose un cookie httpOnly SameSite=Strict', async () => {
    const agent = request.agent(ctx.app);
    const res = await send(agent, 'post', '/api/admin/login').send({ email: ADMIN_EMAIL, password: 'un-mot-de-passe-solide-2026' });
    expect(res.status).toBe(200);
    const cookie = res.headers['set-cookie'][0];
    expect(cookie).toMatch(/HttpOnly/);
    expect(cookie).toMatch(/SameSite=Strict/);
    expect((await agent.get('/api/admin/me')).status).toBe(200);
  });

  it('la déconnexion invalide la session côté serveur', async () => {
    const res = await send(ctx.app, 'post', '/api/admin/login').send({ email: ADMIN_EMAIL, password: 'un-mot-de-passe-solide-2026' });
    const cookie = res.headers['set-cookie'][0].split(';')[0];
    expect((await request(ctx.app).get('/api/admin/me').set('Cookie', cookie)).status).toBe(200);
    await send(ctx.app, 'post', '/api/admin/logout').set('Cookie', cookie);
    expect((await request(ctx.app).get('/api/admin/me').set('Cookie', cookie)).status).toBe(401);
  });

  it('la session expire', async () => {
    const res = await send(ctx.app, 'post', '/api/admin/login').send({ email: ADMIN_EMAIL, password: 'un-mot-de-passe-solide-2026' });
    const cookie = res.headers['set-cookie'][0].split(';')[0];
    ctx.clock.set('2026-12-17T19:00:01Z');
    expect((await request(ctx.app).get('/api/admin/me').set('Cookie', cookie)).status).toBe(401);
    ctx.clock.set('2026-12-17T10:00:00Z');
  });

  it('limite les tentatives de connexion', async () => {
    const fresh = await createTestContext();
    const statuses = [];
    for (let i = 0; i < 6; i++) {
      statuses.push((await send(fresh.app, 'post', '/api/admin/login').send({ email: ADMIN_EMAIL, password: 'mauvais' })).status);
    }
    expect(statuses.slice(0, 5)).toEqual([401, 401, 401, 401, 401]);
    expect(statuses[5]).toBe(429);
  });
});

describe('Gestion des participants (avant tirage)', () => {
  let ctx;
  beforeAll(async () => {
    ctx = await createTestContext({ mx: (email) => (email.endsWith('@domaine-mort.test') ? 'invalid' : 'ok') });
    await loginAdmin(ctx.agent);
  });

  it('ajoute un participant et lui envoie un lien de confirmation', async () => {
    const res = await send(ctx.agent, 'post', '/api/admin/participants').send({ firstName: 'Zoé', lastName: "O'Brien", email: 'zoe@example.org' });
    expect(res.status).toBe(201);
    expect(res.body.participant).toMatchObject({ firstName: 'Zoé', lastName: "O'Brien", emailVerified: false, mxStatus: 'ok' });
    expect(res.body.verification).toBe('sent');
  });

  it('refuse les doublons d\'e-mail et de nom', async () => {
    expect((await send(ctx.agent, 'post', '/api/admin/participants').send({ firstName: 'Autre', lastName: 'Nom', email: 'ZOE@example.org' })).body.error.code).toBe('EMAIL_TAKEN');
    expect((await send(ctx.agent, 'post', '/api/admin/participants').send({ firstName: 'zoé', lastName: "o'brien", email: 'z2@example.org' })).body.error.code).toBe('NAME_TAKEN');
  });

  it('rejette injections SQL, HTML et domaines sans e-mail', async () => {
    const bad = [
      { firstName: 'Robert', lastName: 'Tables', email: "' OR 1=1 --" },
      { firstName: "Robert'); DROP TABLE participants;--", lastName: 'X', email: 'r@example.org' },
      { firstName: '<img src=x onerror=alert(1)>', lastName: 'X', email: 'x@example.org' },
      { firstName: 'Mort', lastName: 'Domaine', email: 'a@domaine-mort.test' },
    ];
    for (const p of bad) expect((await send(ctx.agent, 'post', '/api/admin/participants').send(p)).status).toBe(422);
    const { rows } = await ctx.db.query('SELECT count(*)::int AS n FROM participants');
    expect(rows[0].n).toBe(1);
  });

  it('importe une liste et rapporte les erreurs ligne par ligne', async () => {
    const text = 'prénom;nom;email\nYann;Le Goff;yann@example.org\nXavier;Petit;pas-un-email\nWilliam;Moreau;w@example.org';
    const res = await send(ctx.agent, 'post', '/api/admin/participants/import').send({ text });
    expect(res.status).toBe(200);
    expect(res.body.results.map((r) => r.status)).toEqual(['added', 'error', 'added']);
  });

  it('bloque le tirage tant que des adresses ne sont pas confirmées', async () => {
    const overview = (await ctx.agent.get('/api/admin/overview')).body;
    expect(overview.canDraw).toBe(false);
    expect(overview.drawBlockers.join(' ')).toMatch(/non confirmée/);
    expect((await send(ctx.agent, 'post', '/api/admin/draw').send({ confirm: 'TIRAGE' })).body.error.code).toBe('EMAILS_NOT_VERIFIED');
  });

  it('changer l\'e-mail prévient l\'ancienne adresse et exige une nouvelle confirmation', async () => {
    const zoe = (await ctx.agent.get('/api/admin/participants')).body.participants.find((p) => p.firstName === 'Zoé');
    const mail = [...ctx.mailer.sent].reverse().find((m) => m.to === 'zoe@example.org');
    await send(ctx.app, 'post', '/api/confirm-email').send({ token: tokenFromMail(mail) });

    const res = await send(ctx.agent, 'patch', `/api/admin/participants/${zoe.id}`).send({ email: 'zoe.nouvelle@example.org' });
    expect(res.status).toBe(200);
    expect(res.body.participant.emailVerified).toBe(false);
    const notice = ctx.mailer.sent.find((m) => m.to === 'zoe@example.org' && m.subject.includes('modifiée'));
    expect(notice.text).toContain('zo');
    expect(ctx.mailer.sent.some((m) => m.to === 'zoe.nouvelle@example.org')).toBe(true);
  });

  it('supprime un participant avant le tirage', async () => {
    const w = (await ctx.agent.get('/api/admin/participants')).body.participants.find((p) => p.firstName === 'William');
    expect((await send(ctx.agent, 'delete', `/api/admin/participants/${w.id}`)).status).toBe(204);
    expect((await send(ctx.agent, 'delete', `/api/admin/participants/${w.id}`)).status).toBe(404);
  });

  it('« vérifier les adresses » relance les confirmations en attente', async () => {
    ctx.clock.set('2026-12-17T11:00:00Z');
    const res = await send(ctx.agent, 'post', '/api/admin/participants/verify');
    expect(res.status).toBe(200);
    expect(res.body.summary.verificationSent).toBe(2);
  });

  it('règle l\'heure de révélation du 25 décembre', async () => {
    const res = await send(ctx.agent, 'put', '/api/admin/settings').send({ revealTime: '08:30' });
    expect(res.status).toBe(200);
    expect(new Date(res.body.settings.revealAt).toISOString()).toBe('2026-12-25T07:30:00.000Z');
    expect((await send(ctx.agent, 'put', '/api/admin/settings').send({ revealTime: '25:00' })).status).toBe(422);
  });
});

describe('Inscription publique', () => {
  let ctx;
  beforeAll(async () => {
    ctx = await createTestContext({ mx: (email) => (email.endsWith('.invalid') ? 'invalid' : 'ok') });
    await loginAdmin(ctx.agent);
  });

  const reg = (body) => send(ctx.app, 'post', '/api/register').send(body);

  it('inscrit et envoie un lien de confirmation à usage unique', async () => {
    const res = await reg({ firstName: 'Léa', lastName: 'Rossi', email: 'lea@example.org' });
    expect(res.status).toBe(202);
    const token = tokenFromMail(ctx.mailer.sent.at(-1));
    expect((await send(ctx.app, 'post', '/api/confirm-email').send({ token })).body).toEqual({ ok: true, firstName: 'Léa' });
    expect((await send(ctx.app, 'post', '/api/confirm-email').send({ token })).status).toBe(400);
  });

  it('ne révèle pas si une adresse est déjà inscrite', async () => {
    const res = await reg({ firstName: 'Léa', lastName: 'Rossi', email: 'lea@example.org' });
    expect(res.status).toBe(202);
    const { rows } = await ctx.db.query('SELECT count(*)::int AS n FROM participants');
    expect(rows[0].n).toBe(1);
  });

  it('refuse un domaine qui ne reçoit pas d\'e-mails', async () => {
    expect((await reg({ firstName: 'Max', lastName: 'Faux', email: 'max@nulle-part.invalid' })).status).toBe(422);
  });

  it('respecte le code d\'invitation', async () => {
    await send(ctx.agent, 'put', '/api/admin/settings').send({ registrationCode: 'Sapin2026' });
    expect((await request(ctx.app).get('/api/status')).body.requiresRegistrationCode).toBe(true);
    expect((await reg({ firstName: 'Tom', lastName: 'Blanc', email: 'tom@example.org', registrationCode: 'faux' })).status).toBe(403);
    expect((await reg({ firstName: 'Tom', lastName: 'Blanc', email: 'tom@example.org', registrationCode: 'Sapin2026' })).status).toBe(202);
  });

  it('refuse les inscriptions closes', async () => {
    await send(ctx.agent, 'put', '/api/admin/settings').send({ registrationOpen: false });
    expect((await reg({ firstName: 'Sam', lastName: 'Noir', email: 'sam@example.org', registrationCode: 'Sapin2026' })).status).toBe(403);
  });

  it('le statut public n\'expose aucune donnée personnelle', async () => {
    const body = (await request(ctx.app).get('/api/status')).text;
    expect(body).not.toMatch(/@|Léa|Rossi|Sapin2026/);
  });
});
