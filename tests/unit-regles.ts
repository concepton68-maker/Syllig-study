// Garde-fou du référentiel des règles métier (referentiel/*.json, src/lib/rules.ts) : chaque fichier se lit, champs obligatoires,
// numéros uniques au format RM-XXX-000 et préfixe = domaine, chemins du code et des tests existants, règles liées existantes
// (un numéro ≥ 100, réservé à un autre référentiel, peut manquer : simple avertissement), fondement et couverture valides.
// Usage : npx tsx tests/unit-regles.ts (code de sortie 1 en cas d'échec)
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { checkReferentiel, loadRules, matches, DOMAINS } from '../src/lib/rules';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const { errors, warnings, count } = checkReferentiel(root);

// le chargement fusionne bien les fichiers et trouve chaque règle ; la recherche marche sur un chemin du code
const ref = loadRules(path.join(root, 'referentiel'));
if (ref.rules.length !== count) errors.push(`chargement : ${ref.rules.length} règles chargées pour ${count} écrites`);
for (const d of DOMAINS) if (!ref.domains.some(x => x.code === d.code)) errors.push(`domaine ${d.code} absent du chargement`);
const r = ref.rules.find(x => x.code.length);
if (r && !matches(r, r.code[0].split('/').pop()!.replace(/\.\w+$/, ''))) errors.push(`recherche : ${r.id} introuvable par son code`);

for (const w of warnings) console.log(`  ⚠ ${w}`);
for (const e of errors) console.log(`  ✗ ${e}`);
const per = ref.domains.map(d => `${d.code} ${d.rules.length}`).join(' · ');
console.log(`${count} règles (${per}) · ${errors.length} erreur(s) · ${warnings.length} avertissement(s)`);
process.exit(errors.length ? 1 : 0);
