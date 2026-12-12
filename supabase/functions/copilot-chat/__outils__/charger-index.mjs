// supabase/functions/copilot-chat/__outils__/charger-index.mjs — ALLÈGEMENT-1
// Charge un index.ts de copilot-chat (la SOURCE ou sa COPIE DE DÉPLOIEMENT) et écrit dans un fichier JSON ce que la
// fonction expose : noms exportés, TOOLS, outils par mode, prompts système (contexte fixe), REGISTRE, PLAN_POLICY.
// Sert à comparer la copie compacte à la source (allegement-1-deploiement.test.ts). Aucun réseau, aucune dépense.
// Usage :
//   node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs
//     supabase/functions/copilot-chat/__outils__/charger-index.mjs <chemin de index.ts> <fichier de sortie .json>
import { writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const [entree, sortie] = process.argv.slice(2);
if (!entree || !sortie) { console.error('usage : charger-index.mjs <index.ts> <sortie.json>'); process.exit(2); }
// index.ts appelle Deno.serve à l'import : neutralisé (comme dans registre-golden.test.ts).
globalThis.Deno.serve = () => ({ finished: Promise.resolve(), shutdown: async () => {}, ref() {}, unref() {} });
const index = await import(pathToFileURL(entree).href);
/** Forme EXACTE envoyée à Anthropic (même projection que registre-golden.test.ts). */
const charge = (outils) => outils.map((t) => ({ name: t.name, description: t.description, input_schema: t.input_schema }));
const resultat = { exports: Object.keys(index).sort(), tools: charge(index.TOOLS), outilsParMode: {}, prompts: {} };
for (const mode of ['quick', 'advanced', 'report']) {
  resultat.outilsParMode[mode] = charge(index.toolsForMode(mode));
  for (const vertical of ['promoteur', 'generique']) {
    resultat.prompts[`${vertical}-${mode}`] = index.buildSystemPrompt({ vertical, route: '/mimmozia' }, mode);
  }
}
resultat.registre = index.REGISTRE;
resultat.planPolicy = index.PLAN_POLICY;
// Une fonction rencontrée dans ces données est notée par son nom (elle ne se compare pas par son texte).
writeFileSync(sortie, JSON.stringify(resultat, (_cle, v) => (typeof v === 'function' ? `fonction:${v.name}` : v), 2));
