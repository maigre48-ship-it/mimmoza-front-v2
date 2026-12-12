// supabase/functions/_shared/marche/selectionTypeBloc.test.ts — MARCHE-UI-1
// `selection_type` (MARCHE-TYPE-1) → champ `selectionType` du bloc `etude_marche` et logique d'affichage : type comparé,
// périmètre réellement utilisé, bandeau d'élargissement / de substitution de type, « insuffisant » SANS AUCUN CHIFFRE.
// Données : jeu FICTIF de la grande ville et extrait RÉEL d'Ascain, passés par le vrai moteur puis par
// selectionParTypeProjet (MARCHE-TYPE-1). Aucune valeur en dur hors de ce que le moteur calcule.
// Node : node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --test <ce fichier>
/* eslint-disable @typescript-eslint/no-explicit-any -- lecture libre des sorties dans les assertions */
// deno-lint-ignore-file no-explicit-any
import test from 'node:test';
import assert from 'node:assert/strict';
import { construireEtudeMarche, type ParametresEtude, type TypeProjet } from './etudeMarche.ts';
import { blocDepuisEtude, etudePourChat } from './blocEtudeMarche.ts';
import { selectionParTypeProjet } from './typeProjetDvf.ts';
import { validerBloc, type BlocEtudeMarche } from '../conversation/blocs.ts';
import { affichageSelection, avecSelectionType, blocPourAffichage, lignesSelectionDocument, MOTIF_INSUFFISANT, selectionTypeDepuisSortie } from './selectionTypeBloc.ts';
import { GRANDE_VILLE_FICTIVE, grandeVilleFictive, SOURCE_FICTIVE } from './__fixtures__/dvf-fictif.ts';
import { ASCAIN, extraitReel, SOURCE_REELLE } from './__fixtures__/dvf-reel.ts';

const REF = 'dvf-comparables-v1:essai';
const gv = (rayonM: number, typeProjet: TypeProjet | null) => JSON.parse(JSON.stringify(construireEtudeMarche(grandeVilleFictive(), {
  centre: { lat: GRANDE_VILLE_FICTIVE.lat, lon: GRANDE_VILLE_FICTIVE.lon }, centreOrigine: 'point', rayonM, mois: 24, aujourdhui: '2026-12-02',
  moisDisponibles: 72, commune: { insee: GRANDE_VILLE_FICTIVE.insee, nom: GRANDE_VILLE_FICTIVE.nom }, source: SOURCE_FICTIVE, typeProjet,
} as ParametresEtude)));
const ascain = (typeProjet: TypeProjet) => JSON.parse(JSON.stringify(construireEtudeMarche(extraitReel('ascain-64065-extrait.csv'), {
  centre: { lat: ASCAIN.lat, lon: ASCAIN.lon }, centreOrigine: 'point', rayonM: 1000, mois: 24, aujourdhui: '2026-12-02',
  moisDisponibles: 60, commune: { insee: ASCAIN.insee, nom: ASCAIN.nom }, source: SOURCE_REELLE, typeProjet,
})));
/** Bloc de la carte, comme le fabrique copilot-chat : étude compacte + selection_type de MARCHE-TYPE-1. */
const carte = (e: any, typeProjet: 'collectif' | 'individuel' | 'mixte' | null): BlocEtudeMarche => {
  const compacte = etudePourChat(e);
  const bloc = blocDepuisEtude(compacte, { ref: REF })!;
  return typeProjet ? avecSelectionType(bloc, selectionParTypeProjet(compacte, typeProjet), REF) : avecSelectionType(bloc, undefined, REF);
};
const valide = (b: BlocEtudeMarche) => { const r = validerBloc(JSON.parse(JSON.stringify(b))); assert.equal(r.erreur, null, JSON.stringify(r.erreur)); return r.bloc as BlocEtudeMarche; };

test('sans selection_type : même bloc (même référence), aucun champ ajouté, affichage nul, bloc d’affichage = bloc reçu', () => {
  const compacte = etudePourChat(gv(1000, null));
  const bloc = blocDepuisEtude(compacte, { ref: REF })!;
  for (const absent of [undefined, null, {}, 'collectif', { typeProjet: 'bureaux', statut: 'ok' }, { typeProjet: 'collectif' }]) {
    assert.equal(avecSelectionType(bloc, absent, REF), bloc);
    assert.equal(selectionTypeDepuisSortie(absent, REF), null);
  }
  assert.equal('selectionType' in bloc, false);
  assert.equal(affichageSelection(bloc), null);
  assert.deepEqual(lignesSelectionDocument(bloc), []);
  assert.equal(blocPourAffichage(bloc), bloc);
});

test('collectif, 1 km : appartements comparés, périmètre retenu, aucun bandeau ; le bloc passe le contrat', () => {
  const e = gv(1000, 'collectif');
  const b = valide(carte(e, 'collectif'));
  const a = affichageSelection(b)!;
  assert.equal(a.typeCompare, 'appartements (projet collectif)');
  assert.equal(a.nonDisponible, false);
  assert.deepEqual(a.lignes.map((l) => l.segment), ['neuf', 'ancien']);
  assert.ok(a.lignes[0].texte.startsWith(`appartements neufs — ${e.perimetre.libelle} (${e.parType.neuf.Appartement.transactions} ventes`));
  assert.ok(a.lignes[1].texte.startsWith(`appartements anciens — ${e.perimetre.libelle} (`));
  assert.ok(a.lignes.every((l) => !l.insuffisant && !l.horsTypeProjet));
  assert.deepEqual(a.bandeau, []);
  assert.equal(blocPourAffichage(b), b);
});

test('collectif, 500 m : périmètre ÉLARGI affiché pour le neuf, phrase « j’ai élargi à … » dans le bandeau, telle quelle', () => {
  const e = gv(500, 'collectif');
  const sel = selectionParTypeProjet(etudePourChat(e), 'collectif');
  assert.equal(sel.neuf!.source, 'type_projet_perimetre_elargi', 'pré-condition du jeu fictif');
  const b = valide(carte(e, 'collectif'));
  const a = affichageSelection(b)!;
  assert.ok(a.lignes[0].texte.startsWith(`appartements neufs — périmètre élargi : ${sel.neuf!.perimetre} (${sel.neuf!.transactions} ventes`));
  assert.ok(a.bandeau.includes(sel.neuf!.elargissement!));
  assert.match(a.bandeau.join(' '), /Pas assez de ventes d’appartements neufs .* j’ai élargi à /);
  assert.equal(a.lignes[0].horsTypeProjet, false);
});

test('individuel : aucune maison neuve → appartements neufs, « ce n’est pas le type du projet » sur la ligne et dans le bandeau', () => {
  const e = gv(1000, 'individuel');
  const sel = selectionParTypeProjet(etudePourChat(e), 'individuel');
  assert.equal(sel.neuf!.source, 'autre_type', 'pré-condition du jeu fictif');
  const b = valide(carte(e, 'individuel'));
  const a = affichageSelection(b)!;
  assert.equal(a.typeCompare, 'maisons (projet individuel)');
  assert.equal(a.lignes[0].horsTypeProjet, true);
  assert.match(a.lignes[0].texte, /^appartements neufs \(à défaut de maisons neuves\) — .* — ce n’est pas le type du projet$/);
  assert.ok(a.bandeau.includes(sel.neuf!.elargissement!));
  assert.match(a.bandeau.join(' '), /Ce n’est pas le type du projet/);
  assert.equal(a.lignes[1].horsTypeProjet, false);
});

test('Ascain RÉEL, collectif : neuf « insuffisant » — le mot, sans aucun chiffre, ni dans le bloc ni à l’affichage', () => {
  const e = ascain('collectif');
  const sel = selectionParTypeProjet(etudePourChat(e), 'collectif');
  assert.equal(sel.neuf!.source, 'insuffisant', 'pré-condition de l’extrait réel');
  const b = valide(carte(e, 'collectif'));
  const neuf = b.selectionType!.lignes!.find((l) => l.segment === 'neuf')!;
  assert.deepEqual([neuf.transactions, neuf.mediane, neuf.elargissement], [null, null, null]);
  assert.equal(b.selectionType!.substitutions.includes(sel.neuf!.elargissement!), false, 'la phrase chiffrée de l’insuffisant n’est pas reprise');
  const a = affichageSelection(b)!;
  assert.equal(a.lignes[0].insuffisant, true);
  assert.equal(a.lignes[0].texte, 'appartements neufs — insuffisant : aucun prix retenu, rien n’est estimé');
  assert.doesNotMatch(a.lignes[0].texte, /\d/);
  assert.doesNotMatch(lignesSelectionDocument(b)[1], /\d/);
  // L'ancien des appartements, suffisant, garde ses chiffres.
  assert.equal(a.lignes[1].insuffisant, false);
  assert.match(a.lignes[1].texte, /\d+ ventes/);
});

test('« insuffisant » avec une médiane indicative (5 à 9 ventes) : les prix du segment sont retirés de l’affichage, les effectifs restent', () => {
  const b0 = carte(gv(1000, 'collectif'), 'collectif');
  // Même bloc, la sélection déclarant l'ancien ET le neuf des appartements insuffisants (cas 5 à 9 ventes de MARCHE-TYPE-1).
  const sel = { typeProjet: 'collectif', statut: 'ok', substitutions: ['Pas assez de ventes d’appartements neufs (7, moins de 10) … : médiane indicative seulement.'],
    neuf: { typeDemande: 'Appartement', typeRetenu: 'Appartement', source: 'insuffisant', perimetre: 'P', transactions: 7, mediane: 5000, elargissement: 'Pas assez de ventes d’appartements neufs (7, moins de 10) … : médiane indicative seulement.' },
    ancien: { typeDemande: 'Appartement', typeRetenu: 'Appartement', source: 'insuffisant', perimetre: 'P', transactions: 8, mediane: 4000, elargissement: 'x' } };
  const { selectionType: _a, ...nu } = b0;
  const b = valide(avecSelectionType(nu as BlocEtudeMarche, sel, REF));
  assert.deepEqual(b.selectionType!.substitutions, []);
  assert.ok(b.prixM2 && b.segments!.some((s) => s.segment === 'neuf' && s.typeBien === 'Appartement' && s.mediane), 'pré-condition : le bloc reçu porte des prix');
  const vu = blocPourAffichage(b);
  assert.notEqual(vu, b);
  assert.equal(vu.prixM2, null);
  for (const k of ['synthese', 'fourchette', 'evolution', 'serie']) assert.equal(k in vu, false, k);
  for (const s of vu.segments!.filter((x) => x.typeBien === 'Appartement')) {
    assert.deepEqual([s.mediane, s.moyenne, s.fourchette, s.motif], [null, null, null, MOTIF_INSUFFISANT]);
    assert.equal(s.transactions, b.segments!.find((x) => x.segment === s.segment && x.typeBien === 'Appartement')!.transactions);
  }
  // Les autres lignes (maisons, totaux) ne sont pas touchées ; le bloc reçu non plus.
  assert.deepEqual(vu.segments!.filter((x) => x.typeBien !== 'Appartement'), b.segments!.filter((x) => x.typeBien !== 'Appartement'));
  assert.ok(b.prixM2);
  assert.equal(validerBloc(JSON.parse(JSON.stringify(vu))).erreur, null);
});

test('contrat : une ligne « insuffisant » qui porte un chiffre est refusée ; clé inconnue refusée', () => {
  const b = carte(ascain('collectif'), 'collectif');
  const avecChiffre = JSON.parse(JSON.stringify(b));
  avecChiffre.selectionType.lignes[0].transactions = 3;
  assert.notEqual(validerBloc(avecChiffre).erreur, null);
  const cleInconnue = JSON.parse(JSON.stringify(b));
  cleInconnue.selectionType.consigne = 'x';
  assert.notEqual(validerBloc(cleInconnue).erreur, null);
});

test('mixte : les deux types, séparément ; type de référence ≠ type du projet : dit ; repli sans détail par type : dit', () => {
  const m = affichageSelection(valide(carte(gv(1000, null), 'mixte')))!;
  assert.equal(m.typeCompare, 'appartements et maisons, séparément (projet mixte)');
  assert.deepEqual(m.lignes, []);
  const e = gv(1000, null);
  const autre = e.reference.type === 'Appartement' ? 'individuel' : 'collectif';
  const a = affichageSelection(valide(carte(e, autre)))!;
  assert.match(a.bandeau[a.bandeau.length - 1], /^Les prix principaux de cette étude portent sur les (appartements|maisons) : ce n’est pas le type du projet \((maisons|appartements)\)\.$/);
  const repli = selectionTypeDepuisSortie({ typeProjet: 'collectif', typeDemande: 'Appartement', statut: 'non_disponible', substitutions: [], message: 'Source de repli (SmartScore) … Dis-le.' }, REF)!;
  assert.deepEqual(repli, { typeProjet: 'collectif', statut: 'non_disponible', substitutions: [] });
  assert.equal(affichageSelection({ selectionType: repli })!.nonDisponible, true);
});

test('phrase déjà dans les avertissements du bloc : pas répétée dans le bandeau', () => {
  const e = gv(200, 'collectif');
  assert.ok(e.perimetre.elargissements.length > 0, 'pré-condition : le moteur a élargi');
  const b = valide(carte(e, 'collectif'));
  const a = affichageSelection(b)!;
  for (const t of a.bandeau) assert.equal((b.avertissements ?? []).includes(t), false);
  assert.equal(new Set(a.bandeau).size, a.bandeau.length);
});
