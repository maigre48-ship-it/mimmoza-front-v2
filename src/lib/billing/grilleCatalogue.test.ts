// MC-0 : la grille affichée par le front (grille.ts, actionCosts.ts) est celle du catalogue unique partagé avec le
// serveur. Lancé par npm test (node --test).
import assert from 'node:assert/strict';
import test from 'node:test';
import {
  ACTES_EUROS,
  ACTES_JETONS,
  MODULES_MISSION,
  PACKS_JETONS as PACKS_CATALOGUE,
} from '../../../supabase/functions/_shared/billing/catalogue.ts';
import { ACTION_COSTS } from './actionCosts.ts';
import {
  JETON_VALEUR_EUR,
  MISSION_A_LA_CARTE,
  PACKS_JETONS,
  PAIEMENT_EN_LIGNE_DISPONIBLE,
  RAPPORT_FAISABILITE_PARCELLE,
  STUDIO_3D,
} from './grille.ts';

const prix = (code: string) => ACTES_EUROS.find((a) => a.code === code)!.prixHT;

test('grille ⇄ catalogue : packs de jetons identiques (200 / 1 000 / 2 500 / 5 000)', () => {
  assert.equal(PACKS_JETONS, PACKS_CATALOGUE);
  assert.deepEqual(PACKS_JETONS.map((p) => [p.jetons, p.prixHT]), [[200, 20], [1000, 95], [2500, 225], [5000, 425]]);
  assert.equal(JETON_VALEUR_EUR, 0.1);
});

test('grille ⇄ catalogue : prix à l’acte du Studio et rapport express', () => {
  for (const o of [...STUDIO_3D.aLActe, ...STUDIO_3D.depassements]) assert.equal(o.prixHT, prix(o.code), o.code);
  assert.equal(RAPPORT_FAISABILITE_PARCELLE.prixHT, 29);
});

test('grille ⇄ catalogue : coûts des actions IA en jetons', () => {
  assert.deepEqual({ ...ACTION_COSTS }, { ...ACTES_JETONS });
});

test('grille : mission à la carte exposée pour l’affichage, paiement en ligne toujours désactivé', () => {
  assert.equal(MISSION_A_LA_CARTE.modules, MODULES_MISSION);
  assert.deepEqual(MISSION_A_LA_CARTE.packs.map((p) => [p.code, p.prixHT, p.sommeModulesHT]), [
    // INTÉGRATION 14 (grille 2026-12-b) : M17 et M18 inclus (0 €) → somme des modules du Dossier banque 456 €.
    // Grille 2026-12-c (11/12/2026) : film à 149 € → Commercialisation 2 129 € pour 2 278 € de modules.
    ['express', 29, 33], ['faisabilite', 119, 150], ['dossier_banque', 479, 456], ['commercialisation', 2129, 2278],
  ]);
  assert.equal(PAIEMENT_EN_LIGNE_DISPONIBLE, false);
});
