// evals/copilot/fiabilite/__outils__/capture-serve.mjs — BANC-FIABILITE-1 (07/12/2026)
// Crochet de résolution AJOUTÉ APRÈS deno-node.mjs : le module « serve » de deno.land/std (http/server.ts) est
// remplacé par un module qui MÉMORISE le gestionnaire au lieu de démarrer un serveur. Le banc peut ainsi appeler
// le gestionnaire d'une Edge Function (risk-study-v1…) avec une Request construite à la main, sans réseau.
// Aucun code produit n'est modifié. Usage : node … --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs
//   --import ./evals/copilot/fiabilite/__outils__/capture-serve.mjs …
import { register } from 'node:module';
register(new URL('./capture-serve-hooks.mjs', import.meta.url));
