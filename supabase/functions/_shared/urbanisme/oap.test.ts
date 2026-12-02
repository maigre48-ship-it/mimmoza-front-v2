// supabase/functions/_shared/urbanisme/oap.test.ts — URBA-2 : OAP applicables (contenu cité, à défaut titre et lien).
import * as na from 'node:assert/strict';
import { motsCles, oapApplicables, orientationsCitees, pagesDeLOap } from './oap.ts';

// Pièce OAP FICTIVE (structure usuelle : une OAP par section, schéma + orientations à puces).
const PIECE = [
  'ORIENTATIONS D’AMÉNAGEMENT ET DE PROGRAMMATION\nSommaire\nOAP n°1 Secteur de la Gare ...... 3\nOAP n°2 Secteur du Bourg ...... 5',
  'Préambule : les OAP sont opposables en compatibilité.',
  'OAP n°1 — Secteur de la Gare\nContexte : friche ferroviaire.\n- Les constructions devront s’implanter à l’alignement de l’avenue.\n- Un programme d’environ 120 logements dont 30 % de logements sociaux est prévu.\n- Préserver le mail planté existant le long de la voie ferrée.',
  'OAP n°1 — Secteur de la Gare (suite)\nSchéma d’aménagement.\n• Les hauteurs seront dégressives vers les pavillons voisins (R+4 à R+2).',
  'OAP n°2 — Secteur du Bourg\n- Maintenir les venelles piétonnes existantes et créer une liaison vers l’école.',
];
const PIECES = [{ nom: '99999_orientations_amenagement_20250101.pdf', url: 'https://www.geoportail-urbanisme.gouv.fr/api/document/x/files/99999_orientations_amenagement_20250101.pdf' }];

Deno.test('mots-clés et pages de l’OAP : la section nommée et sa suite, pas le sommaire ni l’OAP voisine', () => {
  na.deepEqual(motsCles('OAP n°1 — Secteur de la Gare'), { mots: ['gare'], numero: '1' });
  na.deepEqual(pagesDeLOap(PIECE, 'OAP n°1 — Secteur de la Gare'), [3, 4]);
  na.deepEqual(pagesDeLOap(PIECE, 'OAP Secteur du Bourg'), [5]);
  na.deepEqual(pagesDeLOap(PIECE, 'OAP Secteur des Prés'), []);
});

Deno.test('orientations citées mot pour mot, avec leur page', () => {
  const o = orientationsCitees(PIECE, [3, 4]);
  na.equal(o[0].page, 3); na.match(o[0].texte, /^- Les constructions devront s’implanter à l’alignement/);
  na.ok(o.some((x) => x.page === 4 && /hauteurs seront dégressives/.test(x.texte)));
});

Deno.test('périmètre publié + pièce lue → contenu applicable ; pièce non lue → titre et lien, point non résolu', () => {
  const perimetres = [{ libelle: 'OAP n°1 — Secteur de la Gare', typepsc: '18' }];
  const lu = oapApplicables({ perimetres, pieces: PIECES, textes: [{ nom: PIECES[0].nom, pages: PIECE }] });
  na.equal(lu.oap[0].statut, 'contenu_lu'); na.match(lu.oap[0].lien!, /#page=3$/); na.ok(lu.oap[0].orientations.length >= 3);
  na.deepEqual(lu.non_resolues, []);
  const nonLu = oapApplicables({ perimetres, pieces: PIECES });
  na.equal(nonLu.oap[0].statut, 'piece_non_lue'); na.equal(nonLu.oap[0].orientations.length, 0);
  na.match(nonLu.non_resolues[0], /pièce non lue/);
});

Deno.test('aucun périmètre sur la parcelle : la pièce OAP est signalée (OAP thématiques), jamais « aucune OAP »', () => {
  const r = oapApplicables({ perimetres: [{ libelle: 'Espace boisé classé' }], pieces: PIECES });
  na.equal(r.oap.length, 1); na.equal(r.oap[0].origine, 'piece_ecrite'); na.match(r.oap[0].note, /OAP THÉMATIQUES/);
  na.equal(oapApplicables({ perimetres: [], pieces: [] }).oap.length, 0);
});
