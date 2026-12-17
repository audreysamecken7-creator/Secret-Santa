// Génère ADMIN_PASSWORD_HASH à partir d'un mot de passe saisi au clavier (non affiché).
import readline from 'node:readline';
import { hashPassword } from '../src/lib/crypto.js';

function ask(question) {
  return new Promise((resolve) => {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: true });
    rl._writeToOutput = (s) => {
      if (s.includes(question)) rl.output.write(s);
    };
    rl.question(question, (answer) => {
      rl.close();
      process.stdout.write('\n');
      resolve(answer);
    });
  });
}

const fromEnv = process.env.ADMIN_PASSWORD;
const password = fromEnv ?? (await ask('Mot de passe administrateur (12 caractères min.) : '));
if (!password || password.length < 12) {
  console.error('Le mot de passe doit contenir au moins 12 caractères.');
  process.exit(1);
}
if (!fromEnv) {
  const confirm = await ask('Confirmation : ');
  if (confirm !== password) {
    console.error('Les deux saisies ne correspondent pas.');
    process.exit(1);
  }
}
console.log(`\nADMIN_PASSWORD_HASH=${await hashPassword(password)}`);
