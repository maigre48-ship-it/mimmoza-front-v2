// scripts/sonde-handler-deploiement.mjs — TAILLE-CHAT-2 (19/12/2026)
// Sonde de BOUT EN BOUT d'un index.ts de copilot-chat (la SOURCE ou sa COPIE DE DÉPLOIEMENT) : le fichier est chargé
// sous le shim Deno/Node des tests, le gestionnaire passé à Deno.serve est capturé, puis six requêtes HTTP fixes lui sont
// envoyées (OPTIONS, GET, POST sans jeton, POST jeton utilisateur, POST clé de service « mission_tick », POST clé de
// service « mission_carte_avancer » sans secret). Statut, en-têtes, corps, journal console et appels réseau tentés sont
// écrits dans un JSON : la copie doit donner EXACTEMENT le même fichier que la source.
// Aucun réseau : fetch est remplacé (chaque appel est noté puis refusé) ; le client Supabase est le client factice du shim.
// Usage (racine du dépôt ; PowerShell comme bash) :
//   node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs
//     scripts/sonde-handler-deploiement.mjs <chemin de index.ts> <sortie.json>
// Les variables d'environnement de la fonction sont FIXÉES par la sonde (valeurs factices ci-dessous, interrupteurs
// éteints) : le résultat ne dépend pas du poste.
import { writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
const [entree, sortie] = process.argv.slice(2);
if (!entree || !sortie) { console.error('usage : sonde-handler-deploiement.mjs <index.ts> <sortie.json>'); process.exit(2); }
const CLE_SERVICE = 'cle-de-service-factice-0123456789';
for (const k of Object.keys(process.env)) if (/^(COPILOT_|SUPABASE_|ANTHROPIC_|OPENAI_|MIMMO)/.test(k)) delete process.env[k];
Object.assign(process.env, { SUPABASE_URL: 'https://exemple.invalid', SUPABASE_ANON_KEY: 'anon-factice', SUPABASE_SERVICE_ROLE_KEY: CLE_SERVICE });
let gestionnaire = null;
globalThis.Deno.serve = (a, b) => { gestionnaire = typeof a === 'function' ? a : b; return { finished: Promise.resolve(), shutdown: async () => {}, ref() {}, unref() {} }; };
const journal = [];
// Aucun réseau : chaque fetch est noté puis refusé (même erreur pour la source et la copie).
const appels = [];
globalThis.fetch = async (u, i) => { appels.push(`${i?.method ?? 'GET'} ${String(u instanceof Request ? u.url : u)}`); throw new TypeError('réseau coupé (sonde)'); };
for (const k of ['log', 'warn', 'error', 'info']) console[k] = (...x) => journal.push([k, x.map(String).join(' ')]);
await import(pathToFileURL(entree).href);
const U = 'https://local/functions/v1/copilot-chat';
const requetes = [
  ['OPTIONS', new Request(U, { method: 'OPTIONS' })],
  ['GET', new Request(U)],
  ['POST sans jeton', new Request(U, { method: 'POST', body: JSON.stringify({ message: 'Bonjour' }) })],
  ['POST jeton utilisateur', new Request(U, { method: 'POST', headers: { Authorization: 'Bearer jeton-utilisateur' }, body: JSON.stringify({ message: 'Bonjour' }) })],
  ['POST clé de service, tick', new Request(U, { method: 'POST', headers: { Authorization: `Bearer ${CLE_SERVICE}` }, body: JSON.stringify({ interne: 'mission_tick' }) })],
  ['POST clé de service, tranche sans secret', new Request(U, { method: 'POST', headers: { Authorization: `Bearer ${CLE_SERVICE}` }, body: JSON.stringify({ interne: 'mission_carte_avancer' }) })],
];
const resultat = { gestionnaire: typeof gestionnaire, reponses: {} };
for (const [nom, req] of requetes) {
  try {
    const r = await gestionnaire(req);
    resultat.reponses[nom] = { statut: r.status, entetes: [...r.headers].sort(), corps: await r.text() };
  } catch (e) { resultat.reponses[nom] = { exception: String(e) }; }
}
resultat.journal = journal;
resultat.appelsReseau = appels;
writeFileSync(sortie, JSON.stringify(resultat, null, 2));
