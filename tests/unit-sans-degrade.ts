// Garde-fou « Pas de dégradé » (décision du propriétaire, 30/11/2026, RM-AFF-014) : couleurs pleines partout.
// Échoue si un dégradé (linear-, radial-, conic-, repeating-…gradient(), classe Tailwind bg-gradient-* / bg-linear-* / bg-radial-*,
// dégradé SVG <linearGradient> / <radialGradient>) apparaît dans src/, sauf les visualisations de données listées ci-dessous.
// Usage : npx tsx tests/unit-sans-degrade.ts (code de sortie 1 en cas d'échec)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
// dégradés autorisés parce qu'ils portent une donnée (échelle d'un graphique) : « fichier relatif » → raison. Aucun aujourd'hui.
const ALLOWED: Record<string, string> = {};

const PATTERNS = [/gradient\s*\(/i, /\bbg-(gradient|linear|radial|conic)-/, /<(linear|radial)Gradient\b/, /\b(linear|radial)Gradient\s*\(/];
const errors: string[] = [];
let files = 0;
function walk(dir: string) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) { walk(p); continue; }
    if (!/\.(tsx?|css|mjs|js|svg)$/.test(e.name)) continue;
    files++;
    const rel = path.relative(root, p);
    if (ALLOWED[rel]) continue;
    fs.readFileSync(p, 'utf8').split('\n').forEach((line, i) => {
      if (PATTERNS.some(re => re.test(line))) errors.push(`${rel}:${i + 1} : ${line.trim().slice(0, 120)}`);
    });
  }
}
walk(path.join(root, 'src'));
for (const e of errors) console.log(`  ✗ dégradé : ${e}`);
console.log(`${files} fichiers lus dans src/ · ${errors.length} dégradé(s) · ${Object.keys(ALLOWED).length} exception(s) autorisée(s)`);
process.exit(errors.length ? 1 : 0);
