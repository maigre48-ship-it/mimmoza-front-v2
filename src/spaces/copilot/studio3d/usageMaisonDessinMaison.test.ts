// FACADE-PMR-4 (décision d'Albé du 07/12/2026) — le choix « Usage de la maison » est MASQUÉ quand le dessin n'est pas une
// maison (collectif, autre bâtiment) ou quand aucun dessin n'est connu ; alors `usageMaison` n'est PAS envoyé au Studio.
// Règle : le modèle VALIDÉ du dessin en vigueur dit `type: 'maison'`. Cas AJOUTÉS (usageMaisonStudio.test.ts inchangé).
import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { validerModele, type ModeleBatiment } from '../../../lib/studio/modeleBatiment';
import { EXEMPLE_COLLECTIF_U, EXEMPLE_MAISON_BASQUE } from '../../../lib/studio/modeleBatimentExemples';
import { complementUsageMaison, estDessinMaison, TYPE_BATIMENT_MAISON, usageMaisonPourDessin, usageMaisonRetenu } from './usageMaisonStudio';

function valide(brut: unknown): ModeleBatiment {
  const v = validerModele(brut);
  if (!v.ok) throw new Error(v.erreur);
  return v.modele;
}

test('FP4-1 · maison reconnue : modèle validé de type « maison » ; collectif, autre ou aucun dessin : non', () => {
  assert.equal(TYPE_BATIMENT_MAISON, 'maison');
  const maison = valide(EXEMPLE_MAISON_BASQUE);
  const collectif = valide(EXEMPLE_COLLECTIF_U);
  assert.equal(maison.type, 'maison');
  assert.equal(collectif.type, 'collectif');
  assert.equal(estDessinMaison(maison), true);
  assert.equal(estDessinMaison(collectif), false);
  assert.equal(estDessinMaison({ ...maison, type: 'autre' }), false);
  // Aucun dessin connu, ou type indéterminable : pas une maison (choix masqué).
  assert.equal(estDessinMaison(null), false);
  assert.equal(estDessinMaison(undefined), false);
  assert.equal(estDessinMaison({}), false);
  assert.equal(estDessinMaison({ type: 'Maison' }), false);
});

test('FP4-2 · envoi : `usageMaison` seulement pour une maison ; sinon rien, même pour un projet de promoteur', () => {
  const maison = valide(EXEMPLE_MAISON_BASQUE);
  const collectif = valide(EXEMPLE_COLLECTIF_U);
  const retenu = usageMaisonRetenu(null, true).usage; // « vente ou location » par défaut (promoteur)
  assert.deepEqual(complementUsageMaison(usageMaisonPourDessin(maison, retenu)), { usageMaison: 'vente-location' });
  assert.deepEqual(complementUsageMaison(usageMaisonPourDessin(maison, 'propre-usage')), { usageMaison: 'propre-usage' });
  assert.deepEqual(complementUsageMaison(usageMaisonPourDessin(collectif, retenu)), {});
  assert.deepEqual(complementUsageMaison(usageMaisonPourDessin(collectif, 'propre-usage')), {});
  assert.deepEqual(complementUsageMaison(usageMaisonPourDessin({ ...maison, type: 'autre' }, retenu)), {});
  assert.deepEqual(complementUsageMaison(usageMaisonPourDessin(null, retenu)), {});
  assert.deepEqual(complementUsageMaison(usageMaisonPourDessin(maison, null)), {});
});

test('FP4-3 · MimmozIAPage : l’usage retenu passe par la règle « maison » du dessin envoyé', () => {
  const src = readFileSync(new URL('../MimmozIAPage.tsx', import.meta.url), 'utf8');
  assert.match(src, /const usage = usageMaisonPourDessin\(dessin\.modele, usageMaisonRetenu\(/);
  assert.match(src, /getActiveStudyId\(\), stockage\)\)\.usage\);/);
  assert.match(src, /\.\.\.complementUsageMaison\(usage\) \} \};/);
});

test('FP4-4 · carte « Habiller le projet » : groupe « Usage de la maison » affiché seulement pour un dessin de maison', () => {
  const src = readFileSync(new URL('./CarteHabillageProjet.tsx', import.meta.url), 'utf8');
  assert.match(src, /projetDeLaConversation\(conversationId\)/);
  assert.match(src, /const choixUsageVisible = estDessinMaison\(dessin\?\.modele\);/);
  assert.match(src, /\{choixUsageVisible && <div className="mz-hab__styles" role="group" aria-label="Usage de la maison">/);
  assert.equal((src.match(/aria-label="Usage de la maison"/g) ?? []).length, 1);
});
