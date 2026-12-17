// Génère une clé aléatoire de 32 octets pour MAIL_QUEUE_KEY.
import crypto from 'node:crypto';

console.log(`MAIL_QUEUE_KEY=${crypto.randomBytes(32).toString('base64')}`);
