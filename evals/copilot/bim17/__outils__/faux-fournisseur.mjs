// evals/copilot/bim17/__outils__/faux-fournisseur.mjs
// ORCH-2 : remplace fetch vers api.anthropic.com par une réponse d'ERREUR fixe, pour vérifier l'arrêt net du banc
// SANS réseau ni clé réelle. Choix de l'erreur : variable FAUX_FOURNISSEUR = credit (400 réel du 01/12, défaut) |
// cle (401) | surcharge (529). Compte les appels dans FAUX_FOURNISSEUR_COMPTE (fichier) si défini.
//   node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs \
//        --import ./evals/copilot/bim17/__outils__/faux-fournisseur.mjs evals/copilot/bim17/banc-agent.ts --confirmer --plafond-usd 1
import { appendFileSync } from 'node:fs';

const CORPS = {
  credit: [400, '{"type":"error","error":{"type":"invalid_request_error","message":"Your credit balance is too low to access the Anthropic API. Please go to Plans & Billing to upgrade or purchase credits."},"request_id":"req_faux"}'],
  cle: [401, '{"type":"error","error":{"type":"authentication_error","message":"invalid x-api-key"}}'],
  surcharge: [529, '{"type":"error","error":{"type":"overloaded_error","message":"Overloaded"}}'],
};
const vrai = globalThis.fetch;
globalThis.fetch = async (url, init) => {
  if (String(url).startsWith('https://api.anthropic.com/')) {
    if (process.env.FAUX_FOURNISSEUR_COMPTE) appendFileSync(process.env.FAUX_FOURNISSEUR_COMPTE, '1\n');
    const [status, corps] = CORPS[process.env.FAUX_FOURNISSEUR ?? 'credit'] ?? CORPS.credit;
    return new Response(corps, { status, headers: { 'content-type': 'application/json' } });
  }
  return vrai(url, init);
};
