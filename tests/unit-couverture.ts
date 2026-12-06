// Couverture du programme en pourcentages (RM-CRS-032) : valeurs attendues calculées à la main.
// Usage : npx tsx tests/unit-couverture.ts
import { shares } from '../src/lib/coverage-core';

let fails = 0;
const ok = (c: boolean, m: string) => { if (!c) { fails++; console.error('ÉCHEC :', m); } else console.log('  ✓', m); };
const a = shares({ cautionne: 1, controle: 5, a_rediger: 41, a_couvrir: 6 });   // 53 attendus : 1,89 · 9,43 · 77,36 · 11,32 → parties entières 1 + 9 + 77 + 11 = 98, les 2 points restants aux plus grands restes (0,89 puis 0,43)
ok(a.total === 53 && a.cautionne === 2 && a.controle === 10 && a.a_rediger === 77 && a.a_couvrir === 11, '53 attendus : 2 + 10 + 77 + 11 = 100 (plus grand reste)');
ok(a.ecrit === 12, 'écrit = vérifié + en vérification = 12 %');
const b = shares({ cautionne: 1, controle: 1, a_rediger: 1, a_couvrir: 0 });   // 33,33 × 3 : le reste va au premier
ok(b.cautionne + b.controle + b.a_rediger + b.a_couvrir === 100 && b.cautionne === 34 && b.a_couvrir === 0, 'trois tiers : 34 + 33 + 33, la somme fait 100');
const z = shares({ cautionne: 0, controle: 0, a_rediger: 0, a_couvrir: 0 });
ok(z.total === 0 && z.ecrit === 0, 'aucun attendu : tout à 0 (la carte ne s’affiche pas)');
if (fails) { console.error(`${fails} échec(s)`); process.exit(1); }
console.log('Couverture : OK');
