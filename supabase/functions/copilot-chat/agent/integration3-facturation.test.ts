// supabase/functions/copilot-chat/agent/integration3-facturation.test.ts
// =============================================================================
// Intégration MPP 3 — conflits de SENS entre ORCH-2 (pannes du fournisseur) et MC-0 / MC-0b (catalogue, mission à la
// carte, remboursement). Les deux branches ont fusionné sans conflit textuel ; ce test fige la résolution qui garde
// LES DEUX intentions :
//   1. aucun débit de jetons quand le FOURNISSEUR d'IA est en panne (tour du chat : réservation rendue ; mission :
//      pause, l'étape perdue n'est pas débitée) — ORCH-2 / VIS-21 ;
//   2. catalogue UNIQUE : valeur du jeton, marge et taux lus dans _shared/billing/catalogue.ts (chat, veille proactive,
//      front) — MC-0 ;
//   3. pas de remboursement quand l'utilisateur a pu voir une partie du résultat — règle d'Albé (MC-0) : module de
//      mission à la carte montré = débité même en échec ou à la clôture d'une mission restée en pause ; tour du chat
//      interrompu pour une AUTRE cause que le fournisseur = le partiel vu est facturé (chemin inchangé).
// Préséance, là où 1 et 3 se rencontrent : une panne du fournisseur ne DÉBITE rien de NOUVEAU (l'étape ou le tour
// perdu) ; elle ne REMBOURSE pas non plus ce qui a déjà été montré (un module visible reste dû à la clôture).
// Node : node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --test <ce fichier>
// =============================================================================
import * as na from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { decisionModule } from '../../_shared/billing/mission.ts';
import { MESSAGE_MIMMO_INDISPONIBLE, MESSAGE_FOURNISSEUR_SURCHARGE, questionPauseFournisseur } from '../../_shared/copilot-stream/fournisseurIA.ts';
import { JETON_VALEUR_EUR, MARGE_CHAT, USD_VERS_EUR } from '../../_shared/billing/catalogue.ts';
import { debitJetons } from '../../agent-proactif-v1/logique.ts';

const lire = (rel: string) => readFileSync(new URL(rel, import.meta.url), 'utf8');
const sansCommentaires = (s: string) => s.replace(/^\s*\/\/.*$/gm, '');

Deno.test('1 — panne du fournisseur : tour du chat remboursé en entier, aucun settle ; mission en pause, étape non débitée', () => {
  const index = sansCommentaires(lire('../index.ts'));
  const debut = index.indexOf('if (billable && !settled && panne) {');
  const fin = index.indexOf('} else if (billable && !settled) {', debut);
  na.ok(debut > 0 && fin > debut, 'branche « panne pendant la génération » présente');
  const branche = index.slice(debut, fin);
  na.match(branche, /refundCredits\(\{ userId, reservationId, reason: `fournisseur IA indisponible/);
  na.doesNotMatch(branche, /settleCredits\(/, 'aucun débit sur panne du fournisseur');
  na.match(branche, /creditsCost: 0/);
  na.match(MESSAGE_MIMMO_INDISPONIBLE, /Vos jetons ne sont pas débités/);
  na.match(MESSAGE_FOURNISSEUR_SURCHARGE, /Vos jetons ne sont pas débités/);
  na.match(questionPauseFournisseur('credit_epuise'), /Aucun jeton n’est débité pour l’étape interrompue/);
  const mission = sansCommentaires(lire('./mission.ts'));
  na.match(mission, /panneBloquante\(panne\) \|\| n >= ERREURS_IDENTIQUES_MAX/);
  na.match(mission, /issue: 'pause_fournisseur'/);
});

Deno.test('2 — catalogue unique : chat et veille proactive lisent jeton, marge et taux dans le catalogue', () => {
  for (const f of ['../index.ts', '../../agent-proactif-v1/logique.ts']) {
    const src = sansCommentaires(lire(f));
    na.match(src, /from '\.\.\/_shared\/billing\/catalogue\.ts'/, f);
    na.doesNotMatch(src, /\b(MARGIN|USD_TO_EUR|JETON_VALUE_EUR)\s*=\s*\d/, f);
  }
  // Débit inchangé par le report (mêmes valeurs) : 60 000 entrées + 4 096 sorties en sonnet = 7 jetons.
  na.deepEqual([JETON_VALEUR_EUR, MARGE_CHAT, USD_VERS_EUR], [0.1, 3, 0.95]);
  na.equal(debitJetons('sonnet', 60_000, 4_096, 0), 7);
});

Deno.test('3 — résultat vu = pas de remboursement (mission à la carte), même après une pause pour panne du fournisseur', () => {
  // Module montré puis mission close pendant la pause (ou en échec) : débité, jamais remboursé.
  na.equal(decisionModule({ code: 'M03', statut: 'en_cours', resultat_visible_le: '2026-12-01T20:00:00Z' }, true).action, 'debiter');
  na.equal(decisionModule({ code: 'M03', statut: 'echec', resultat_visible_le: '2026-12-01T20:00:00Z' }).action, 'debiter');
  // Rien de montré avant la panne : remboursé (aucun débit pour un résultat que l'utilisateur n'a pas vu).
  na.equal(decisionModule({ code: 'M04', statut: 'en_cours', resultat_visible_le: null }, true).action, 'rembourser');
  na.equal(decisionModule({ code: 'M04', statut: 'echec' }).action, 'rembourser');
  // Inscrit en base (migration MC-0, non appliquée) : resultat_visible_le renseigné ⇒ aucun remboursement.
  const sql = lire('../../../migrations/20261201120000_mc0_catalogue_facturation.sql');
  na.match(sql, /check \(resultat_visible_le is null or \(jetons_rembourses = 0 and statut <> 'rembourse'\)\)/);
  // Tour du chat interrompu pour une AUTRE cause (délai, réseau) : le partiel vu est facturé, pas remboursé.
  const index = sansCommentaires(lire('../index.ts'));
  const debut = index.indexOf('} else if (billable && !settled) {');
  const fin = index.indexOf('} else if (!settled) {', debut);
  const branche = index.slice(debut, fin);
  na.match(branche, /settleCredits\(\{/);
  na.doesNotMatch(branche, /refundCredits\(/);
});
