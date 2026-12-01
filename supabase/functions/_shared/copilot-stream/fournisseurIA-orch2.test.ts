// supabase/functions/_shared/copilot-stream/fournisseurIA-orch2.test.ts
// ORCH-2 (01/12/2026, soir) — panne BLOQUANTE du fournisseur d'IA : crédit épuisé (erreur RÉELLE du banc du 01/12),
// limite de dépense, clé refusée (401/403). Message clair à l'utilisateur, alerte administrateur, aucun débit.
// Deno : deno test --no-lock --no-check -A supabase/functions/_shared/copilot-stream/fournisseurIA-orch2.test.ts
// Node : node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --test <ce fichier>
import * as na from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  alerteAdminFournisseur, MESSAGE_FOURNISSEUR_CREDIT, MESSAGE_FOURNISSEUR_SURCHARGE, MESSAGE_MIMMO_INDISPONIBLE, messagePanneFournisseur,
  panneBloquante, panneFournisseurIA, questionPauseFournisseur,
} from './fournisseurIA.ts';

// Corps RÉEL rendu par l'API pendant le banc du 01/12 (R26d #2), tel que copilot-chat le met dans son erreur.
const CREDIT_REEL = 'Anthropic API 400 : {"type":"error","error":{"type":"invalid_request_error","message":"Your credit balance is too low to access the Anthropic API. Please go to Plans & Billing to upgrade or purchase credits."},"request_id":"req_011ChbYoxypuTCBWDvDz36QH"}';
const CLE_REFUSEE = 'Anthropic API 401 : {"type":"error","error":{"type":"authentication_error","message":"invalid x-api-key"}}';
const LIMITE = 'Anthropic API 400 : {"type":"error","error":{"type":"invalid_request_error","message":"You have reached your specified API usage limits. You will regain access on 2027-01-01 at 00:00 UTC."}}';

Deno.test('classification : crédit épuisé, limite de dépense, clé refusée = BLOQUANTES ; surcharge = passagère', () => {
  na.equal(panneFournisseurIA(CREDIT_REEL), 'credit_epuise');
  na.equal(panneFournisseurIA(LIMITE), 'credit_epuise');
  na.equal(panneFournisseurIA(CLE_REFUSEE), 'acces_refuse');
  na.equal(panneFournisseurIA('Anthropic API 403 : {"error":{"type":"permission_error"}}'), 'acces_refuse');
  na.equal(panneFournisseurIA('Anthropic rate limit : {"error":{"type":"rate_limit_error"}}'), 'surcharge');
  na.equal(panneFournisseurIA('Anthropic API 529 : {"error":{"type":"overloaded_error"}}'), 'surcharge');
  na.equal(panneBloquante('credit_epuise'), true);
  na.equal(panneBloquante('acces_refuse'), true);
  na.equal(panneBloquante('surcharge'), false);
  na.equal(panneBloquante(null), false);
});

Deno.test('le 401 de la SESSION de l’utilisateur n’est pas une panne du fournisseur', () => {
  na.equal(panneFournisseurIA('401 Unauthorized'), null);
  na.equal(panneFournisseurIA('JWT expired'), null);
  na.equal(panneFournisseurIA('insufficient_credits'), null);
  na.equal(panneFournisseurIA('Solde insuffisant'), null);
});

Deno.test('message à l’utilisateur : Mimmo indisponible, jetons non débités ; alerte admin nommée', () => {
  na.equal(messagePanneFournisseur(CREDIT_REEL), MESSAGE_MIMMO_INDISPONIBLE);
  na.equal(messagePanneFournisseur(CLE_REFUSEE), MESSAGE_MIMMO_INDISPONIBLE);
  na.equal(MESSAGE_FOURNISSEUR_CREDIT, MESSAGE_MIMMO_INDISPONIBLE);
  na.match(MESSAGE_MIMMO_INDISPONIBLE, /momentanément indisponible : Mimmo ne peut pas répondre/);
  na.match(MESSAGE_MIMMO_INDISPONIBLE, /Vos jetons ne sont pas débités/);
  na.doesNotMatch(MESSAGE_MIMMO_INDISPONIBLE, /Plans|Billing|Anthropic|credit/i, 'aucun détail technique du fournisseur');
  na.equal(messagePanneFournisseur('Anthropic API 529 overloaded'), MESSAGE_FOURNISSEUR_SURCHARGE);
  na.match(alerteAdminFournisseur('credit_epuise', 'x'), /^ALERTE ADMIN — crédit du compte API Anthropic épuisé/);
  na.match(alerteAdminFournisseur('acces_refuse', 'x'), /^ALERTE ADMIN — clé d'API Anthropic refusée .*ANTHROPIC_API_KEY/);
  na.match(questionPauseFournisseur('acces_refuse'), /accès au fournisseur refusé/);
});

Deno.test('copilot-chat (lecture du code) : panne → alerte admin dans le journal client_errors et réservation RENDUE, sans débit', () => {
  const src = readFileSync(new URL('../../copilot-chat/index.ts', import.meta.url), 'utf8');
  const i = src.indexOf('const panne = panneFournisseurIA(msg);');
  na.ok(i > 0);
  const bloc = src.slice(i, i + 14000);
  na.ok(bloc.indexOf('} else if (!settled)') > 0 && bloc.indexOf('if (billable && !settled && panne)') > 0);
  na.match(bloc, /code: CODE_JOURNAL_FOURNISSEUR[\s\S]*message: alerteAdminFournisseur\(panne, msg\)/);
  // Génération commencée et panne : remboursement intégral (refundCredits), aucun settleCredits sur ce chemin.
  const cheminPanne = bloc.slice(bloc.indexOf('if (billable && !settled && panne)'), bloc.indexOf('} else if (billable && !settled)'));
  na.match(cheminPanne, /refundCredits\(/);
  na.doesNotMatch(cheminPanne, /settleCredits\(/);
  na.match(cheminPanne, /creditsCost: 0/);
  // Échec avant toute génération (cas du crédit épuisé au premier appel) : remboursé aussi.
  na.match(bloc.slice(bloc.indexOf('} else if (!settled)')), /refundCredits\(\{ userId, reservationId, reason: 'failed before generation' \}\)/);
  // Le journal est écrit dans client_errors (table de la migration 20261022_suivi_erreurs.sql).
  const journal = readFileSync(new URL('./journal.ts', import.meta.url), 'utf8');
  na.match(journal, /from\('client_errors'\)\.insert/);
});
