// supabase/functions/_shared/marche/typeProjetDvf.test.ts — MARCHE-TYPE-1
// Type de projet → comparables DVF du bon type ; élargissement (périmètre, puis autre type) DIT ; neuf jamais remplacé
// par l'ancien. Données : jeux FICTIFS (__fixtures__/dvf-fictif.ts) et extrait RÉEL d'Ascain (__fixtures__/dvf-reel.ts),
// passés par le vrai moteur (etudeMarche.ts) puis par etudePourChat (forme relayée au modèle). Aucune valeur en dur
// hors de ce que le moteur calcule.
// Node : node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --test <ce fichier>
/* eslint-disable @typescript-eslint/no-explicit-any -- lecture libre des sorties dans les assertions */
// deno-lint-ignore-file no-explicit-any
import test from 'node:test';
import assert from 'node:assert/strict';
import { construireEtudeMarche, SEUILS, type ParametresEtude, type TypeProjet } from './etudeMarche.ts';
import { etudePourChat } from './blocEtudeMarche.ts';
import { normaliserTypeProjet, selectionParTypeProjet, SEUIL_VENTES_TYPE, typeLocalDuProjet } from './typeProjetDvf.ts';
import { GRANDE_VILLE_FICTIVE, grandeVilleFictive, SOURCE_FICTIVE } from './__fixtures__/dvf-fictif.ts';
import { ASCAIN, extraitReel, SOURCE_REELLE } from './__fixtures__/dvf-reel.ts';

const gv = (rayonM: number, typeProjet: TypeProjet | null) => JSON.parse(JSON.stringify(construireEtudeMarche(grandeVilleFictive(), {
  centre: { lat: GRANDE_VILLE_FICTIVE.lat, lon: GRANDE_VILLE_FICTIVE.lon }, centreOrigine: 'point', rayonM, mois: 24, aujourdhui: '2026-12-02',
  moisDisponibles: 72, commune: { insee: GRANDE_VILLE_FICTIVE.insee, nom: GRANDE_VILLE_FICTIVE.nom }, source: SOURCE_FICTIVE, typeProjet,
} as ParametresEtude)));
const ascain = (typeProjet: TypeProjet) => JSON.parse(JSON.stringify(construireEtudeMarche(extraitReel('ascain-64065-extrait.csv'), {
  centre: { lat: ASCAIN.lat, lon: ASCAIN.lon }, centreOrigine: 'point', rayonM: 1000, mois: 24, aujourdhui: '2026-12-02',
  moisDisponibles: 60, commune: { insee: ASCAIN.insee, nom: ASCAIN.nom }, source: SOURCE_REELLE, typeProjet,
})));

test('seuil recopié = SEUILS.robuste du moteur', () => {
  assert.equal(SEUIL_VENTES_TYPE, SEUILS.robuste);
});

test('normalisation : collectif / individuel / mixte et synonymes ; le reste est ignoré (null = comportement actuel)', () => {
  for (const v of ['collectif', 'Collectif', 'immeuble', 'appartements', 'petit collectif', 'habitat intermédiaire']) assert.equal(normaliserTypeProjet(v), 'collectif', v);
  for (const v of ['individuel', 'maisons', 'Maison individuelle', 'maisons groupées', 'lotissement']) assert.equal(normaliserTypeProjet(v), 'individuel', v);
  assert.equal(normaliserTypeProjet('mixte'), 'mixte');
  for (const v of [undefined, null, '', 'bureaux', 'commerce', 42]) assert.equal(normaliserTypeProjet(v), null, String(v));
  assert.equal(typeLocalDuProjet('collectif'), 'Appartement');
  assert.equal(typeLocalDuProjet('individuel'), 'Maison');
  assert.equal(typeLocalDuProjet('mixte'), null);
});

test('grande ville FICTIVE, collectif, 1 km : appartements suffisants en neuf et en ancien → aucun élargissement par type', () => {
  const e = gv(1000, 'collectif');
  const s = selectionParTypeProjet(etudePourChat(e), 'collectif');
  assert.equal(s.typeDemande, 'Appartement');
  assert.equal(s.neuf!.source, 'type_projet');
  assert.equal(s.neuf!.transactions, e.parType.neuf.Appartement.transactions);
  assert.equal(s.neuf!.mediane, e.parType.neuf.Appartement.mediane);
  assert.equal(s.ancien!.source, 'type_projet');
  assert.equal(s.ancien!.mediane, e.parType.ancien.Appartement.mediane);
  assert.deepEqual(s.substitutions, []);
  assert.equal(s.avertissementReference, null);
});

test('grande ville FICTIVE, collectif, 500 m : appartements neufs insuffisants → périmètre élargi DIT (« pas assez de ventes d’appartements neufs, j’ai élargi à … »)', () => {
  const e = gv(500, 'collectif');
  const n = e.parType.neuf.Appartement;
  assert.ok(n.transactions < SEUILS.robuste && n.elargi, 'pré-condition du jeu fictif');
  const s = selectionParTypeProjet(etudePourChat(e), 'collectif');
  assert.equal(s.neuf!.source, 'type_projet_perimetre_elargi');
  assert.equal(s.neuf!.typeRetenu, 'Appartement');
  assert.equal(s.neuf!.perimetre, n.elargi.perimetre);
  assert.equal(s.neuf!.transactions, n.elargi.stats.transactions);
  assert.equal(s.neuf!.mediane, n.elargi.stats.mediane);
  assert.equal(s.neuf!.ventesTypeProjet, n.transactions);
  assert.match(s.neuf!.elargissement!, new RegExp(`^Pas assez de ventes d’appartements neufs sur .* \\(${n.transactions}, moins de 10\\) : j’ai élargi à ${n.elargi.perimetre} \\(${n.elargi.stats.transactions} ventes d’appartements neufs\\)\\.$`));
  assert.ok(s.substitutions.includes(s.neuf!.elargissement!));
});

test('grande ville FICTIVE, individuel : aucune maison neuve → substitution par les appartements neufs, annoncée comme autre type', () => {
  const e = gv(1000, 'individuel');
  assert.equal(e.reference.type, 'Maison');
  const s = selectionParTypeProjet(etudePourChat(e), 'individuel');
  assert.equal(s.neuf!.source, 'autre_type');
  assert.equal(s.neuf!.typeDemande, 'Maison');
  assert.equal(s.neuf!.typeRetenu, 'Appartement');
  assert.equal(s.neuf!.transactions, e.parType.neuf.Appartement.transactions);
  assert.match(s.neuf!.elargissement!, /^Pas assez de ventes de maisons neuves .*: j’ai élargi aux appartements neufs \(\d+ ventes\)\. Ce n’est pas le type du projet/);
  // L'ancien des maisons suffit : pas de substitution.
  assert.equal(s.ancien!.source, 'type_projet');
  assert.equal(s.ancien!.typeRetenu, 'Maison');
});

test('Ascain RÉEL, collectif : aucun appartement neuf → insuffisant, jamais remplacé par l’ancien ; ancien des appartements retenu', () => {
  const e = ascain('collectif');
  const s = selectionParTypeProjet(etudePourChat(e), 'collectif');
  assert.equal(s.neuf!.source, 'insuffisant');
  assert.equal(s.neuf!.mediane, null);
  assert.match(s.neuf!.elargissement!, /^Pas assez de ventes d’appartements neufs .*aucun prix du neuf publié, et je ne l’estime pas depuis l’ancien\.$/);
  assert.equal(s.ancien!.source, 'type_projet');
  assert.equal(s.ancien!.transactions, e.parType.ancien.Appartement.transactions);
  assert.equal(s.ancien!.mediane, e.parType.ancien.Appartement.mediane);
});

test('élargissement de périmètre déjà fait par le moteur : repris en tête des substitutions', () => {
  const e = gv(200, 'collectif');
  assert.ok(e.perimetre.elargissements.length > 0, 'pré-condition : le moteur a élargi');
  const s = selectionParTypeProjet(etudePourChat(e), 'collectif');
  assert.deepEqual(s.substitutions.slice(0, e.perimetre.elargissements.length), e.perimetre.elargissements);
});

test('type de référence de l’étude ≠ type du projet (fonction pas encore redéployée) : dit', () => {
  const e = gv(1000, null); // référence « majoritaire »
  const autre = e.reference.type === 'Appartement' ? 'individuel' : 'collectif';
  const s = selectionParTypeProjet(etudePourChat(e), autre);
  assert.match(s.avertissementReference!, /pas sur le type du projet : prends selection_type/);
});

test('mixte : pas de type imposé ; sans étude par type : non_disponible, dit', () => {
  const m = selectionParTypeProjet(etudePourChat(gv(1000, null)), 'mixte');
  assert.equal(m.typeDemande, null);
  assert.match(m.message!, /SÉPARÉMENT/);
  const n = selectionParTypeProjet(undefined, 'collectif');
  assert.equal(n.statut, 'non_disponible');
  assert.match(n.message!, /PAS filtrés par type de projet/);
});
