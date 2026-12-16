// deno test --no-check supabase/functions/copilot-chat/agent/sortie-ecran.test.ts
// (sans Deno : node --experimental-transform-types --no-warnings
//    --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --test <ce fichier>)
// BANQUE-CHAT-PREP-1 — la clé `affichage` d'une sortie d'outil (écran seulement) n'est jamais transmise au modèle.
import * as na from 'node:assert/strict';
import { sansAffichage } from './sortie-ecran.ts';
import { calculateChatBilan } from '../../_shared/finance/chatBilan.ts';

// Forme annoncée par BANQUE-MOTEUR-1 (journal § 3 et § 7) : `affichage` hors `data`, sur le modèle de `mimmoza_plan`.
const sortieMoteur1 = () => ({
  status: 'ok',
  source: 'calculer_bilan_financier',
  data: { marge_sur_ca_pct: 12.3, tresorerie: { detail_mensuel: 'affichage.tresorerie_mensuelle (écran seulement)' } },
  affichage: { tresorerie_mensuelle: { unite: 'EUR', mois: [{ mois: 1, solde: -125000.37 }, { mois: 2, solde: -98000.12 }] } },
});

Deno.test('la clé `affichage` de premier niveau est retirée ; le reste est intact', () => {
  const s = sortieMoteur1();
  const m = sansAffichage(s) as Record<string, unknown>;
  na.equal('affichage' in m, false);
  na.deepEqual(m, { status: 'ok', source: 'calculer_bilan_financier', data: s.data });
  na.equal(JSON.stringify(m).includes('-125000.37'), false, 'aucun mois au centime ne part au modèle');
  na.ok('affichage' in s, 'la sortie d’origine (écran, enregistrement) n’est pas modifiée');
});

Deno.test('sans clé `affichage` : sortie rendue telle quelle (même objet) — aucun effet aujourd’hui', () => {
  const s = { status: 'ok', data: { a: 1 } };
  na.equal(sansAffichage(s), s);
  for (const v of [null, undefined, 'texte', 42, true]) na.equal(sansAffichage(v), v);
  const tableau = [{ affichage: 1 }];
  na.equal(sansAffichage(tableau), tableau, 'un tableau n’est pas touché');
});

Deno.test('seul le premier niveau est concerné : `data.affichage` ou `bloc_affichage` restent', () => {
  const s = { status: 'ok', data: { affichage: 'x', bloc_affichage: 'y' } };
  na.equal(sansAffichage(s), s);
});

Deno.test('calculer_bilan_financier ne produit pas encore `affichage` (le filtre est sans effet sur la sortie actuelle)', () => {
  const r = calculateChatBilan({ sdp_m2: 400, prix_vente_m2_eur: 5500, foncier_eur: 300000, base_prix_vente: 'TTC' });
  na.equal(Object.hasOwn(r as object, 'affichage'), false);
  na.equal(sansAffichage(r), r);
});

Deno.test('branchement : le filtre est appliqué aux 3 endroits où une sortie d’outil part au modèle', () => {
  const index = Deno.readTextFileSync(new URL('../index.ts', import.meta.url));
  na.ok(index.includes('tronquerSortieOutil(sansAffichage(output), '), 'tour courant (runOrchestrator)');
  na.ok(index.includes(': sansAffichage(row.tool_output), PRIOR_RESULT_MAX_CHARS)'), 'rappel des sorties précédentes');
  const mission = Deno.readTextFileSync(new URL('./mission.ts', import.meta.url));
  na.ok(mission.includes('JSON.stringify(sansAffichage(res))'), 'étapes de mission (executerOutilChat)');
});
