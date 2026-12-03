// INTEGRATION-9 — principe validé par Albé (UX-IMAGES-1, défaut n° 4) : « un seul endroit pour lancer, dans le fil du
// chat ; le panneau de droite montre, il ne commande pas ». Le bouton « Lancer » de la feuille du panneau est retiré ;
// « Commander en 4K » (IMAGES-4, verrou de vente) n'est PAS un lancement de rendu : il reste tel quel.
// ESBUILD_MODULE=… node --import ./scripts/crochets-tests.mjs --test src/spaces/copilot/studio3d/integration9LancementChat.test.ts
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { phraseLancementDansLeChat } from './defilementPanneau.ts';

const panneau = readFileSync(new URL('./FilmVisitePanel.tsx', import.meta.url), 'utf8');

test('panneau : plus aucun bouton « Lancer » dans la feuille, une phrase renvoie au chat', () => {
  assert.doesNotMatch(panneau, /void lancer\(\)/, 'plus de clic « Lancer » dans le panneau');
  assert.doesNotMatch(panneau, /const lancer = async/);
  assert.doesNotMatch(panneau, />\s*Lancer\s*</);
  assert.doesNotMatch(panneau, /'Lancer'/);
  assert.match(panneau, /phraseLancementDansLeChat\(terrainManquant, enAttenteTerrain !== null\)/);
  // Le lancement commandé par le chat (UX-IMAGES-1) passe toujours par la même fonction.
  assert.match(panneau, /const typeLance = commandeLanceType\(commande, fraiche, filmParScenario\);/);
  assert.match(panneau, /void lancerTravail\('image'/);
});

test('panneau : « Commander en 4K » (IMAGES-4) gardé, toujours derrière le verrou de vente', () => {
  assert.match(panneau, /venteOuverte && peutCommanderImage\(t\)/);
  assert.match(panneau, /onCommanderImage=\{indispo \|\| !venteOuverte \? undefined : setCommandeSource\}/);
  assert.match(panneau, /<CarteCommandeImage key=\{commandeSource\.id\}/);
});

test('terrain manquant au lancement demandé par le chat : mis en attente, part dès le terrain confirmé', () => {
  assert.match(panneau, /else \{ setTerrainManquant\(true\); setEnAttenteTerrain\(\{ type, options \}\); \}/);
  assert.match(panneau, /if \(enAttenteTerrain && parcelleRetenue\(conversationId\)\) \{[\s\S]{0,160}void lancerTravail\(attente\.type, attente\.options\);/);
  // Une relance (rendu en échec) ne se met pas en attente : elle rouvre la feuille, comme avant.
  assert.match(panneau, /if \(relanceDe\) ouvrirFeuille\(type\); else \{/);
});

test('phrases : en français, sans nom interne, renvoient à la conversation', () => {
  const phrases = [phraseLancementDansLeChat(false, false), phraseLancementDansLeChat(true, false), phraseLancementDansLeChat(true, true)];
  assert.match(phrases[0], /dans la conversation/);
  assert.match(phrases[1], /Confirmez le terrain/);
  assert.match(phrases[2], /partira aussitôt/);
  for (const p of phrases) assert.doesNotMatch(p, /[a-z]+_[a-z]+|studio_|FilmVisite|feuille/);
  assert.equal(new Set(phrases).size, 3);
});
