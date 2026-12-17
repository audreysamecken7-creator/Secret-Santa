import crypto from 'node:crypto';
import { describe, expect, it } from 'vitest';
import {
  generateRevealCode,
  hashPassword,
  normalizeRevealCode,
  openAssignment,
  openQueuePayload,
  sealAssignment,
  sealQueuePayload,
  verifyPassword,
} from '../src/lib/crypto.js';
import { cleanName, isValidEmail, parseParticipantList } from '../src/lib/validation.js';
import { zonedTimeToUtc } from '../src/lib/time.js';

describe('codes de révélation', () => {
  it('ont le format XXXXX-XXXXX-XXXXX-XXXXX et sont uniques', () => {
    const codes = new Set(Array.from({ length: 2000 }, generateRevealCode));
    expect(codes.size).toBe(2000);
    for (const c of codes) expect(c).toMatch(/^[0-9A-HJKMNP-TV-Z]{5}(-[0-9A-HJKMNP-TV-Z]{5}){3}$/);
  });

  it('tolèrent la casse, les espaces et les confusions O/0, I/1, L/1', () => {
    const code = '0K1AB-CDEFG-HJKMN-PQRST';
    expect(normalizeRevealCode('ok1ab cdefg-hjkmn pqrst')).toBe(code.replace(/-/g, ''));
    expect(normalizeRevealCode('OKIAB-CDEFG-HJKMN-PQRST')).toBe(code.replace(/-/g, ''));
    expect(normalizeRevealCode('trop-court')).toBeNull();
    expect(normalizeRevealCode('UUUUU-UUUUU-UUUUU-UUUUU')).toBeNull();
    expect(normalizeRevealCode(null)).toBeNull();
  });
});

describe('chiffrement des attributions', () => {
  it('se déchiffre avec le bon code uniquement', async () => {
    const code = generateRevealCode();
    const s = await sealAssignment({ code, giverId: 7, receiverName: 'Chloé' });
    const args = { giverId: 7, salt: s.salt, iv: s.iv, ciphertext: s.ciphertext, authTag: s.authTag };
    expect(await openAssignment({ ...args, normalizedCode: normalizeRevealCode(code) })).toBe('Chloé');
    expect(await openAssignment({ ...args, normalizedCode: normalizeRevealCode(generateRevealCode()) })).toBeNull();
  });

  it('est lié au donneur (une ligne déplacée ne se déchiffre pas)', async () => {
    const code = generateRevealCode();
    const s = await sealAssignment({ code, giverId: 7, receiverName: 'Chloé' });
    expect(
      await openAssignment({ giverId: 8, normalizedCode: normalizeRevealCode(code), salt: s.salt, iv: s.iv, ciphertext: s.ciphertext, authTag: s.authTag }),
    ).toBeNull();
  });

  it('produit des chiffrés de taille constante quel que soit le nom', async () => {
    const a = await sealAssignment({ code: generateRevealCode(), giverId: 1, receiverName: 'Al' });
    const b = await sealAssignment({ code: generateRevealCode(), giverId: 1, receiverName: 'Marie-Bérénice Delacroix-Fontaine' });
    expect(a.ciphertext.length).toBe(b.ciphertext.length);
    expect(a.ciphertext.includes(Buffer.from('Al'))).toBe(false);
  });

  it('file d\'envoi : aller-retour, liaison au participant et à la clé', () => {
    const key = crypto.randomBytes(32);
    const sealed = sealQueuePayload(key, 3, { code: 'X', receiverName: 'Bruno' });
    expect(openQueuePayload(key, 3, sealed)).toEqual({ code: 'X', receiverName: 'Bruno' });
    expect(() => openQueuePayload(key, 4, sealed)).toThrow();
    expect(() => openQueuePayload(crypto.randomBytes(32), 3, sealed)).toThrow();
    expect(sealQueuePayload(key, 3, { code: 'X', receiverName: 'B' }).length).toBe(sealed.length);
  });
});

describe('mots de passe', () => {
  it('hash scrypt vérifiable', async () => {
    const h = await hashPassword('correct horse battery');
    expect(h.startsWith('scrypt$')).toBe(true);
    expect(await verifyPassword('correct horse battery', h)).toBe(true);
    expect(await verifyPassword('mauvais', h)).toBe(false);
    expect(await verifyPassword('x', 'n\'importe quoi')).toBe(false);
  });
});

describe('validation', () => {
  it('e-mails', () => {
    for (const ok of ['a@b.fr', 'prenom.nom+noel@exemple.co.uk', 'x_y@sous.domaine.org']) expect(isValidEmail(ok)).toBe(true);
    for (const ko of ['', 'a@b', 'a@@b.fr', "' OR 1=1 --@x.fr", 'a b@c.fr', '.a@b.fr', 'a..b@c.fr', 'a@-b.fr', '<script>@x.fr', 'a@b.c']) {
      expect(isValidEmail(ko)).toBe(false);
    }
  });

  it('noms', () => {
    expect(cleanName('  Jean-Éloi   d\'Arc ')).toBe("Jean-Éloi d'Arc");
    expect(cleanName('<b>x</b>')).toBeNull();
    expect(cleanName('Robert\'); DROP TABLE participants;--')).toBeNull();
    expect(cleanName('x'.repeat(61))).toBeNull();
  });

  it('import CSV / collé', () => {
    const rows = parseParticipantList('Prénom;Nom;Email\nAlice;Martin;alice@x.fr\n\n"Bob, Jr";Durand;bob@x.fr\nChloé,Petit,chloe@x.fr');
    expect(rows).toEqual([
      { line: 2, firstName: 'Alice', lastName: 'Martin', email: 'alice@x.fr' },
      { line: 4, firstName: 'Bob, Jr', lastName: 'Durand', email: 'bob@x.fr' },
      { line: 5, firstName: 'Chloé', lastName: 'Petit', email: 'chloe@x.fr' },
    ]);
  });
});

describe('fuseau horaire', () => {
  it('25/12/2026 00:00 à Paris = 24/12/2026 23:00 UTC', () => {
    expect(zonedTimeToUtc('2026-12-25', '00:00', 'Europe/Paris').toISOString()).toBe('2026-12-24T23:00:00.000Z');
    expect(zonedTimeToUtc('2026-12-25', '09:30', 'America/New_York').toISOString()).toBe('2026-12-25T14:30:00.000Z');
  });
});
