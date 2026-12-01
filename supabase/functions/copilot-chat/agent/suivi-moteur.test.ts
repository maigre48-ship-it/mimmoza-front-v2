// supabase/functions/copilot-chat/agent/suivi-moteur.test.ts
// Intégration MPP 3 — copilot-chat ↔ service moteur : le bloc de suivi (état réel des travaux de moteur_jobs de la
// conversation) n'est lu que pour le nouveau Mimmo (COPILOT_MIMMO_BIM17=actif), sous le JWT de l'UTILISATEUR, sans
// jamais bloquer ; sans travail il est vide (prompt inchangé, golden inchangé).
// Node : node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --test <ce fichier>
import * as na from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { CONSIGNE_ANALYSER_PLAN } from './outil-analyser-plan.ts';

const index = readFileSync(new URL('../index.ts', import.meta.url), 'utf8').replace(/^\s*\/\/.*$/gm, '');

Deno.test('suivi moteur : interrupteur BIM-17, client utilisateur, jamais bloquant, ajouté aux résultats précédents', () => {
  na.match(index, /mimmoBim17Actif\(\) && req\.headers\.get\('Authorization'\) \? buildSuiviMoteurBlock\(conversationId, req\.headers\.get\('Authorization'\) \?\? ''\) : Promise\.resolve\(''\)/);
  const f = index.slice(index.indexOf('async function buildSuiviMoteurBlock'), index.indexOf('async function buildEtatMissionsBlock'));
  na.match(f, /portMoteurSupabase\(getUserClient\(authHeader\)/);
  na.doesNotMatch(f, /getAdmin\(\)/, 'jamais la clé de service pour la file du moteur');
  na.match(f, /catch \{\s*return '';\s*\}/);
  na.match(index, /\[priorToolResults, savedStudioDraft, blocAgent, etatMissions, blocParcours, blocMoteur\]\.filter\(Boolean\)/);
});

Deno.test('consigne n° 16 : planche lourde confiée au service moteur, état dit tel quel, aucun délai promis', () => {
  na.match(CONSIGNE_ANALYSER_PLAN, /service moteur et dépend du PC moteur/);
  na.match(CONSIGNE_ANALYSER_PLAN, /« en file », « en cours », « échec »/);
  na.match(CONSIGNE_ANALYSER_PLAN, /sans délai promis/);
});
