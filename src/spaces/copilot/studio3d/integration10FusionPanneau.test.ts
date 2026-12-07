// INTEGRATION-10 — fusion de c2-site-chaine-2 sur mpp-integration-9 : seul conflit, FilmVisitePanel.tsx (2 zones).
// Les deux intentions sont gardées : « Commander en 4K » (IMAGES-2/4) et « Consigne pour l'IA » (VIS-94) d'un côté,
// la ligne de version des plans (SITE-CHAINE-1) de l'autre ; et le panneau ne relance pas de bouton « Lancer » (INTEGRATION-9).
// ESBUILD_MODULE=… node --import ./scripts/crochets-tests.mjs --test src/spaces/copilot/studio3d/integration10FusionPanneau.test.ts
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const panneau = readFileSync(new URL('./FilmVisitePanel.tsx', import.meta.url), 'utf8');

test('aucun marqueur de conflit ne reste', () => {
  assert.doesNotMatch(panneau, /^(<<<<<<<|=======|>>>>>>>)/m);
});

test('imports : commande 4K (IMAGES-2/4) ET ligne de version des plans (SITE-CHAINE-1), chacun une seule fois', () => {
  assert.equal(panneau.match(/import \{ CarteCommandeImage \} from '\.\/CarteCommandeImage';/g)?.length, 1);
  assert.equal(panneau.match(/import \{ commandeImage, lireSoldeJetons \} from '@\/lib\/studio\/commandeImage';/g)?.length, 1);
  assert.equal(panneau.match(/import \{ peutCommanderImage \} from '@\/lib\/studio\/commandeImageParcours';/g)?.length, 1);
  assert.equal(panneau.match(/import \{ LigneVersionPlans \} from '\.\/LigneVersionPlans';/g)?.length, 1);
});

test('feuille : habillage, puis « Consigne pour l’IA » (image), puis version des plans, puis message d’erreur', () => {
  const habillage = panneau.indexOf('<CarteHabillageProjet messageId={`local-espace3d-habillage-${conversationId}`} type={feuille} integree />');
  const consigne = panneau.indexOf("{feuille === 'image' && <label className=\"mzia-rendu__consigne-ia\">");
  const version = panneau.indexOf('<LigneVersionPlans conversationId={conversationId} type={feuille} className="mzia-rendu__estimation" />');
  const erreur = panneau.indexOf('{message && <p className="mzia-rendu__erreur" role="alert">{message}</p>}');
  for (const [nom, i] of Object.entries({ habillage, consigne, version, erreur })) assert.ok(i > 0, `${nom} absent`);
  assert.ok(habillage < consigne && consigne < version && version < erreur, 'ordre des blocs de la feuille');
  assert.equal(panneau.match(/<LigneVersionPlans /g)?.length, 1, 'une seule ligne de version');
});

test('INTEGRATION-9 tient toujours : pas de bouton « Lancer » revenu avec la fusion, 4K derrière le verrou de vente', () => {
  assert.doesNotMatch(panneau, /void lancer\(\)/);
  assert.doesNotMatch(panneau, /disabled=\{lancement \|\| terrainManquant \|\| !habillageComplet\(habillage\)\}/);
  assert.match(panneau, /venteOuverte && peutCommanderImage\(/);
});
