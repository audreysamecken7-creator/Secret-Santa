import crypto from 'node:crypto';
import { promisify } from 'node:util';

const scryptAsync = promisify(crypto.scrypt);

// ---------------------------------------------------------------------
// Codes de révélation
// ---------------------------------------------------------------------

// Alphabet de Crockford (sans I, L, O, U) : lisible et sans ambiguïté.
const CODE_ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
const CODE_LENGTH = 20; // 20 × 5 bits = 100 bits d'entropie

/** Génère un code de révélation : 100 bits, format XXXXX-XXXXX-XXXXX-XXXXX. */
export function generateRevealCode() {
  let raw = '';
  for (let i = 0; i < CODE_LENGTH; i++) raw += CODE_ALPHABET[crypto.randomInt(CODE_ALPHABET.length)];
  return raw.match(/.{5}/g).join('-');
}

/** Normalise une saisie utilisateur ; renvoie null si le format est invalide. */
export function normalizeRevealCode(input) {
  if (typeof input !== 'string') return null;
  const cleaned = input
    .toUpperCase()
    .replace(/[\s-]/g, '')
    .replace(/O/g, '0')
    .replace(/[IL]/g, '1');
  if (cleaned.length !== CODE_LENGTH) return null;
  for (const ch of cleaned) if (!CODE_ALPHABET.includes(ch)) return null;
  return cleaned;
}

// ---------------------------------------------------------------------
// Chiffrement des attributions (clé dérivée du code, jamais stockée)
// ---------------------------------------------------------------------

const SCRYPT_PARAMS = { N: 2 ** 15, r: 8, p: 1, maxmem: 64 * 1024 * 1024 };
const NAME_PADDED_BYTES = 512; // taille fixe : la longueur du chiffré ne révèle rien

export async function deriveAssignmentKey(normalizedCode, salt) {
  return scryptAsync(normalizedCode, salt, 32, SCRYPT_PARAMS);
}

function padName(name) {
  const data = Buffer.from(name, 'utf8');
  if (data.length > NAME_PADDED_BYTES - 2) throw new Error('Nom trop long pour être chiffré');
  const out = crypto.randomBytes(NAME_PADDED_BYTES);
  out.writeUInt16BE(data.length, 0);
  data.copy(out, 2);
  return out;
}

function unpadName(buf) {
  const len = buf.readUInt16BE(0);
  if (len > buf.length - 2) throw new Error('Charge corrompue');
  return buf.subarray(2, 2 + len).toString('utf8');
}

function assignmentAad(giverId) {
  // Lie le chiffré à son donneur : impossible d'échanger deux lignes en base.
  return Buffer.from(`secret-santa-2026:assignment:${giverId}`, 'utf8');
}

export async function sealAssignment({ code, giverId, receiverName }) {
  const normalized = normalizeRevealCode(code);
  if (!normalized) throw new Error('Code de révélation invalide');
  const salt = crypto.randomBytes(16);
  const key = await deriveAssignmentKey(normalized, salt);
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  cipher.setAAD(assignmentAad(giverId));
  const ciphertext = Buffer.concat([cipher.update(padName(receiverName)), cipher.final()]);
  const authTag = cipher.getAuthTag();
  key.fill(0);
  return { salt, iv, ciphertext, authTag };
}

/** Renvoie le nom du destinataire, ou null si le code est faux. */
export async function openAssignment({ normalizedCode, giverId, salt, iv, ciphertext, authTag }) {
  const key = await deriveAssignmentKey(normalizedCode, Buffer.from(salt));
  try {
    const decipher = crypto.createDecipheriv('aes-256-gcm', key, Buffer.from(iv));
    decipher.setAAD(assignmentAad(giverId));
    decipher.setAuthTag(Buffer.from(authTag));
    const plain = Buffer.concat([decipher.update(Buffer.from(ciphertext)), decipher.final()]);
    return unpadName(plain);
  } catch {
    return null;
  } finally {
    key.fill(0);
  }
}

// ---------------------------------------------------------------------
// File d'envoi (charge temporaire, effacée après remise de l'e-mail)
// ---------------------------------------------------------------------

const QUEUE_PADDED_BYTES = 1024;

function queueAad(participantId) {
  return Buffer.from(`secret-santa-2026:outbox:${participantId}`, 'utf8');
}

export function sealQueuePayload(key, participantId, payload) {
  const data = Buffer.from(JSON.stringify(payload), 'utf8');
  if (data.length > QUEUE_PADDED_BYTES - 2) throw new Error('Charge trop longue');
  const padded = crypto.randomBytes(QUEUE_PADDED_BYTES);
  padded.writeUInt16BE(data.length, 0);
  data.copy(padded, 2);
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  cipher.setAAD(queueAad(participantId));
  const ct = Buffer.concat([cipher.update(padded), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), ct]);
}

export function openQueuePayload(key, participantId, sealed) {
  const buf = Buffer.from(sealed);
  const iv = buf.subarray(0, 12);
  const tag = buf.subarray(12, 28);
  const ct = buf.subarray(28);
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAAD(queueAad(participantId));
  decipher.setAuthTag(tag);
  const padded = Buffer.concat([decipher.update(ct), decipher.final()]);
  const len = padded.readUInt16BE(0);
  return JSON.parse(padded.subarray(2, 2 + len).toString('utf8'));
}

// ---------------------------------------------------------------------
// Jetons et mots de passe
// ---------------------------------------------------------------------

export function randomToken(bytes = 32) {
  return crypto.randomBytes(bytes).toString('base64url');
}

export function sha256Hex(value) {
  return crypto.createHash('sha256').update(value, 'utf8').digest('hex');
}

export function timingSafeEqualStrings(a, b) {
  const ha = crypto.createHash('sha256').update(String(a)).digest();
  const hb = crypto.createHash('sha256').update(String(b)).digest();
  return crypto.timingSafeEqual(ha, hb);
}

const PASSWORD_PARAMS = { N: 2 ** 16, r: 8, p: 1, maxmem: 128 * 1024 * 1024 };

export async function hashPassword(password) {
  const salt = crypto.randomBytes(16);
  const hash = await scryptAsync(password, salt, 64, PASSWORD_PARAMS);
  const { N, r, p } = PASSWORD_PARAMS;
  return `scrypt$${N}$${r}$${p}$${salt.toString('base64')}$${hash.toString('base64')}`;
}

export async function verifyPassword(password, stored) {
  const parts = String(stored).split('$');
  if (parts.length !== 6 || parts[0] !== 'scrypt') return false;
  const [, N, r, p, saltB64, hashB64] = parts;
  const expected = Buffer.from(hashB64, 'base64');
  const actual = await scryptAsync(String(password), Buffer.from(saltB64, 'base64'), expected.length, {
    N: Number(N),
    r: Number(r),
    p: Number(p),
    maxmem: 256 * 1024 * 1024,
  });
  return crypto.timingSafeEqual(actual, expected);
}
