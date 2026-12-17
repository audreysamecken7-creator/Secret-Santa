/**
 * Journal JSON minimal.
 * Règle de conception : on n'y écrit JAMAIS de corps de requête, de code de
 * révélation, de nom de destinataire ni de jeton. Seuls des événements et
 * des compteurs sont journalisés.
 */
export function createLogger({ level = 'info', write = (line) => process.stdout.write(line + '\n') } = {}) {
  const levels = { debug: 10, info: 20, warn: 30, error: 40 };
  const threshold = levels[level] ?? 20;
  const log = (lvl, msg, fields = {}) => {
    if (levels[lvl] < threshold) return;
    write(JSON.stringify({ time: new Date().toISOString(), level: lvl, msg, ...fields }));
  };
  return {
    debug: (msg, fields) => log('debug', msg, fields),
    info: (msg, fields) => log('info', msg, fields),
    warn: (msg, fields) => log('warn', msg, fields),
    error: (msg, fields) => log('error', msg, fields),
  };
}
