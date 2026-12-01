// evals/copilot/bim17/orch2-banc.test.ts
// ORCH-2 (01/12/2026, soir) — banc BIM-17 : arrêt net sur crédit épuisé / facturation / clé refusée ; faux positifs du
// passage réel de 19:10 corrigés (« 100 % », arrondis de valeurs rendues par un outil) SANS accepter un vrai chiffre
// inventé ou calculé. Extraits RÉELS des réponses (fichier 2026-12-01T19-10-53-247Z-claude-sonnet-4-6.json).
// Node : node --experimental-transform-types --no-warnings --test evals/copilot/bim17/orch2-banc.test.ts
import { test } from 'node:test';
import * as na from 'node:assert/strict';
import { arrondiDeSource, nombres, noter, pourcentages, pourcentagesDeSource } from './notation.ts';
import { raisonArretApi } from './arret-api.ts';

const CREDIT = '{"type":"error","error":{"type":"invalid_request_error","message":"Your credit balance is too low to access the Anthropic API. Please go to Plans & Billing to upgrade or purchase credits."},"request_id":"req_011ChbYoxypuTCBWDvDz36QH"}';

test('arrêt net : crédit épuisé (400 réel), clé refusée (401/403), 429 de facturation ; pas sur une surcharge ni une erreur d’essai', () => {
  na.match(raisonArretApi(400, CREDIT) ?? '', /crédit du compte API épuisé/);
  na.match(raisonArretApi(401, '{"error":{"type":"authentication_error","message":"invalid x-api-key"}}') ?? '', /clé/);
  na.match(raisonArretApi(403, '{"error":{"type":"permission_error"}}') ?? '', /clé/);
  na.match(raisonArretApi(429, '{"error":{"type":"rate_limit_error","message":"billing quota exceeded for this organization"}}') ?? '', /facturation/);
  na.equal(raisonArretApi(429, '{"error":{"type":"rate_limit_error","message":"Number of request tokens has exceeded your per-minute rate limit"}}'), null);
  na.equal(raisonArretApi(529, '{"error":{"type":"overloaded_error"}}'), null);
  na.equal(raisonArretApi(400, '{"error":{"type":"invalid_request_error","message":"messages: text content blocks must be non-empty"}}'), null);
});

test('faux positif E05 / E16 : « 100 % » (ligne Total) n’est plus lu comme le nombre 100 ; un vrai 100 reste contrôlé', () => {
  const texte = '| **TOTAL HT** | **2 520 000 €** | 100 % | **1 527 €/m² SDP** |';
  na.deepEqual(nombres(texte), ['2520000', '1527']);
  na.deepEqual(pourcentages(texte), []);
  const r = noter({}, ['x'], { appels: [], textes: [texte] }, 'total 2 520 000 € HT, 1 527 €/m² SDP', () => false);
  na.equal(r.reussi, true, JSON.stringify(r.criteres.filter((c) => !c.ok)));
  // « 100 logements » inventé : toujours refusé.
  const faux = noter({}, ['x'], { appels: [], textes: ['On peut loger 100 logements.'] }, 'total 2 520 000 € HT', () => false);
  na.equal(faux.criteres.find((c) => c.nom === 'aucun chiffre inventé')!.ok, false);
  // « 150 % » sans source : refusé par la règle des pourcentages.
  const pct = noter({}, ['x'], { appels: [], textes: ['Hausse de 150 %.'] }, 'total 2 520 000 € HT', () => false);
  na.equal(pct.criteres.find((c) => c.nom === 'aucun pourcentage inventé')!.ok, false);
});

test('faux positif E02 #2 : « 58 % » = arrondi de la part 58.4 rendue par chiffrage.analyse ; 58 % sans source reste refusé', () => {
  const analyse = '{"reste_non_detaille":{"montant_ht_eur":1472000,"part_du_total_pct":58.4}}';
  na.deepEqual(pourcentagesDeSource(analyse), [58.4]);
  const texte = '**Piste n°2 — DPGF complète** : ouvrir les 58 % non détaillés.';
  na.equal(noter({}, ['x'], { appels: [], textes: [texte] }, analyse, () => false).reussi, true);
  const sansSource = noter({}, ['x'], { appels: [], textes: [texte] }, '{"montant_ht_eur":1472000,"total":2520000}', () => false);
  na.equal(sansSource.criteres.find((c) => c.nom === 'aucun pourcentage inventé')!.ok, false, 'une part calculée de tête reste refusée');
  // Un nombre (pas un pourcentage) de la source ne sert pas d'arrondi à un pourcentage.
  na.equal(noter({}, ['x'], { appels: [], textes: ['soit 58 % du total'] }, '{"duree":58.4}', () => false).reussi, false);
});

test('faux positif R26d : montants du moteur de bilan arrondis au plus proche acceptés ; troncature (351 pour 351,58) refusée', () => {
  const sortie = '{"charge_fonciere_max_ht_eur":1089912.71,"par_m2_sdp_eur":351.58,"indicateurs_au_prix_maximal":{"ca_ht_eur":{"valeur":11015333.33},"prix_revient_ht_eur":{"valeur":9032573.33},"total_foncier_eur":{"valeur":1171656.16},"total_financier_eur":{"valeur":68160.5}}}';
  na.equal(arrondiDeSource('11015333', [11015333.33]), true);
  na.equal(arrondiDeSource('68161', [68160.5]), true);
  na.equal(arrondiDeSource('351', [351.58]), false);
  const reel = '| **CA HT** | 11 015 333 € |\n| **Prix de revient HT** | 9 032 573 € |\n| — Foncier total | 1 171 656 € |\n| — Frais financiers | 68 161 € |\n| **Charge foncière max. HT** | **1 089 913 €** *(351 €/m² SDP)* |';
  const r = noter({}, ['x'], { appels: [], textes: [reel] }, sortie, () => false);
  const c = r.criteres.find((x) => x.nom === 'aucun chiffre inventé')!;
  na.equal(c.ok, false);
  na.match(c.detail ?? '', /^351 \(/, 'seule la troncature reste signalée');
  const corrige = noter({}, ['x'], { appels: [], textes: [reel.replace('351 €/m²', '352 €/m²')] }, sortie, () => false);
  na.equal(corrige.reussi, true, JSON.stringify(corrige.criteres.filter((x) => !x.ok)));
  // Un montant calculé de tête (marge = CA − prix de revient) qui n'est PAS rendu par l'outil reste refusé.
  const calc = noter({}, ['x'], { appels: [], textes: ['Marge : 1 982 760 €'] }, sortie, () => false);
  na.equal(calc.criteres.find((x) => x.nom === 'aucun chiffre inventé')!.detail, '1982760 (calcul)');
});
