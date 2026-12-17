import { describe, expect, it } from 'vitest';
import { isDerangement, randomDerangement } from '../src/lib/derangement.js';
import { buildDisplayNames } from '../src/services/draw.js';

describe('randomDerangement', () => {
  it('produit une permutation sans point fixe pour n = 2 à 60', () => {
    for (let n = 2; n <= 60; n++) {
      for (let k = 0; k < 20; k++) {
        const perm = randomDerangement(n);
        expect(isDerangement(perm)).toBe(true);
        expect([...perm].sort((a, b) => a - b)).toEqual(Array.from({ length: n }, (_, i) => i));
      }
    }
  });

  it('refuse n < 2', () => {
    expect(() => randomDerangement(1)).toThrow();
    expect(() => randomDerangement(0)).toThrow();
  });

  it('est uniforme parmi les 9 dérangements de taille 4 (test du khi²)', () => {
    const counts = new Map();
    const trials = 18000;
    for (let i = 0; i < trials; i++) {
      const key = randomDerangement(4).join('');
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }
    expect(counts.size).toBe(9);
    const expected = trials / 9;
    const chi2 = [...counts.values()].reduce((s, c) => s + (c - expected) ** 2 / expected, 0);
    // 8 degrés de liberté : seuil à 0,1 % ≈ 26,1
    expect(chi2).toBeLessThan(26.1);
  });

  it('isDerangement détecte les permutations invalides', () => {
    expect(isDerangement([1, 0])).toBe(true);
    expect(isDerangement([0, 1])).toBe(false);
    expect(isDerangement([1, 1, 0])).toBe(false);
  });
});

describe('buildDisplayNames', () => {
  it('utilise le prénom seul, ou prénom + nom en cas d\'homonymie', () => {
    const names = buildDisplayNames([
      { id: 1, first_name: 'Alice', last_name: 'Martin' },
      { id: 2, first_name: 'alice', last_name: 'Bernard' },
      { id: 3, first_name: 'Bruno', last_name: 'Durand' },
    ]);
    expect(names.get(1)).toBe('Alice Martin');
    expect(names.get(2)).toBe('alice Bernard');
    expect(names.get(3)).toBe('Bruno');
  });
});
