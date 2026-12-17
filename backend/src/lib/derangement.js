import crypto from 'node:crypto';

/**
 * Permutation aléatoire sans point fixe (dérangement), uniforme parmi
 * tous les dérangements de taille n.
 *
 * Méthode : mélange de Fisher-Yates avec un générateur cryptographique
 * (crypto.randomInt), recommencé tant qu'il reste un point fixe. La probabilité
 * de succès à chaque essai tend vers 1/e ≈ 37 % : ~2,7 essais en moyenne.
 *
 * Renvoie `perm` tel que l'élément i offre à l'élément perm[i].
 */
export function randomDerangement(n, randomInt = crypto.randomInt) {
  if (!Number.isInteger(n) || n < 2) throw new Error('Il faut au moins 2 éléments pour un dérangement');
  for (let attempt = 0; attempt < 10_000; attempt++) {
    const perm = Array.from({ length: n }, (_, i) => i);
    for (let i = n - 1; i > 0; i--) {
      const j = randomInt(i + 1);
      [perm[i], perm[j]] = [perm[j], perm[i]];
    }
    if (perm.every((value, index) => value !== index)) return perm;
  }
  // Probabilité d'arriver ici : (1 - 1/e)^10000 ≈ 0 ; garde-fou contre un RNG défaillant.
  throw new Error('Impossible de générer un dérangement');
}

export function isDerangement(perm) {
  const n = perm.length;
  const seen = new Set(perm);
  return seen.size === n && perm.every((v, i) => Number.isInteger(v) && v >= 0 && v < n && v !== i);
}
