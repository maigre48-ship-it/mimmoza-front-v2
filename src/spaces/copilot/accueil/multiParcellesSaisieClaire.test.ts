// src/spaces/copilot/accueil/multiParcellesSaisieClaire.test.ts
// MULTI-PARCELLES-UI-2 — saisie de l'accueil : références écrites EN CLAIR, lues par le lecteur du serveur (mêmes cas que
// MULTI-PARCELLES-2), demande relue par ce même lecteur, messages sans vocabulaire de cadastre, annonce polie, confirmation.
//   node --import ./scripts/crochets-tests.mjs --test src/spaces/copilot/accueil/multiParcellesSaisieClaire.test.ts
import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import {
  AIDE_REFERENCE_CADASTRALE, MAX_PARCELLES_SAISIE, analyserSaisie, annonceSaisie, confirmationPreparation, demandeMissionParcelles, messagesSaisie,
  nomParcelle, saisieEnErreur,
} from './multiParcellesLogique.ts';
import { lireReferencesCadastrales, lireReferencesLigne } from '../../../../supabase/functions/_shared/mission-carte/references-cadastrales.ts';

const cles = (t: string) => analyserSaisie(t).parcelles.map((p) => p.idu || `${p.section}${p.numero}@${p.communeCle}`);
/** Références relues par le SERVEUR dans la demande préparée (même forme de clé). */
const relues = (t: string) => lireReferencesCadastrales(demandeMissionParcelles(analyserSaisie(t))).map((r) => (r.forme === 'idu' ? r.idu : `${r.section}${r.numero}@${r.commune}`));

// Les cas de MULTI-PARCELLES-2 (rapport § 1.4), tels quels.
const LUS: [string, string[]][] = [
  ['AI 2 et AK 14 à Ascain', ['AI0002@ascain', 'AK0014@ascain']],
  ['section AI n° 2, 3 et 5 à Ascain (64)', ['AI0002@ascain', 'AI0003@ascain', 'AI0005@ascain']],
  ['section AI n° 2, 3 et section AK n° 14 à Ascain (64)', ['AI0002@ascain', 'AI0003@ascain', 'AK0014@ascain']],
  ['parcelles AI 2, 3 et AK 14, 15 à Ascain 64310', ['AI0002@ascain', 'AI0003@ascain', 'AK0014@ascain', 'AK0015@ascain']],
  ['64065000AI0002 et parcelle AK 14 à Ascain', ['64065000AI0002', 'AK0014@ascain']],
];
const NON_LUS = ['12 rue de la Mairie, 64310 Ascain', 'RD 918 et RN 10 à Ascain', 'le 2 et la 14 à Ascain', 'AI 2 et AK 14', 'ZY 12 rue des Essais'];

test('références en clair : les cas lus par le serveur sont lus par la saisie, à l’identique, et la demande est relue par le serveur', () => {
  for (const [texte, attendu] of LUS) {
    assert.deepEqual(cles(texte), attendu, texte);
    assert.deepEqual(lireReferencesCadastrales(texte).map((r) => (r.forme === 'idu' ? r.idu : `${r.section}${r.numero}@${r.commune}`)), attendu, `serveur : ${texte}`);
    assert.equal(analyserSaisie(texte).pret, true, texte);
    assert.deepEqual(relues(texte), attendu, `demande relue : ${demandeMissionParcelles(analyserSaisie(texte))}`);
    assert.ok(demandeMissionParcelles(analyserSaisie(texte)).length < 400);
  }
});

test('rien n’est deviné : adresse, voies, mots courants, liste sans commune → illisible, la demande ne part pas', () => {
  for (const texte of NON_LUS) {
    const a = analyserSaisie(texte);
    assert.deepEqual(a.parcelles, [], texte);
    assert.deepEqual(a.illisibles, [texte.slice(0, 40)], texte);
    assert.equal(a.pret, false);
    assert.equal(demandeMissionParcelles(a), '');
    assert.equal(saisieEnErreur(a), true);
  }
});

test('une parcelle par ligne (« AI 2 à Ascain ») : admise dans la saisie dédiée, avec les garde-fous de la liste sans mot-clé', () => {
  assert.deepEqual(cles('AI 2 à Ascain\nAK 14 à Ascain (64)'), ['AI0002@ascain', 'AK0014@ascain']);
  assert.deepEqual(relues('AI 2 à Ascain\nAK 14 à Ascain (64)'), ['AI0002@ascain', 'AK0014@ascain']);
  assert.match(demandeMissionParcelles(analyserSaisie('AI 2 à Ascain\nAK 14 à Ascain (64)')), /ces 2 parcelles : AI 2, AK 14 à Ascain \(64\)\./);
  assert.deepEqual(lireReferencesLigne('RD 918 à Ascain'), [], 'abréviation de voie');
  assert.deepEqual(lireReferencesLigne('le 2 à Ascain'), [], 'mot courant');
  assert.deepEqual(lireReferencesLigne('AI 2'), [], 'sans commune');
  assert.deepEqual(lireReferencesLigne('AI 2 rue des Essais'), []);
  assert.equal(lireReferencesLigne('section A n° 12 à Ascain').length, 1, 'section d’une lettre : avec le mot « section »');
  // Le texte libre du chat n'est pas concerné : le lecteur du serveur ne lit toujours pas une référence seule sans mot-clé.
  assert.deepEqual(lireReferencesCadastrales('AI 2 à Ascain'), []);
});

test('ligne lue en partie : signalée, jamais acceptée à moitié ; commune répétée sur une ligne : signalée', () => {
  const a = analyserSaisie('64065000AI0002, n’importe quoi');
  assert.deepEqual(a.parcelles.map((p) => p.idu), ['64065000AI0002']);
  assert.deepEqual(a.illisibles, ['n’importe quoi']);
  const b = analyserSaisie('AI 2 à Ascain et AK 14 à Ascain');
  assert.equal(b.pret, false, 'le serveur ne lirait que la première : la saisie le dit');
  assert.deepEqual(b.illisibles, ['AI 2 à Ascain et AK 14 à Ascain']);
});

test('mélange identifiants + références en clair, doublons, communes différentes, plus de 8', () => {
  const m = analyserSaisie('64065000AI0002\nAK 14 et AK 15 à Saint-Pée-sur-Nivelle 64310\nak 14 à saint-pée-sur-nivelle');
  assert.deepEqual(m.parcelles.map((p) => p.idu || `${p.section}${p.numero}`), ['64065000AI0002', 'AK0014', 'AK0015']);
  assert.equal(m.doublons, 1);
  assert.equal(m.pret, true);
  assert.equal(nomParcelle(m.parcelles[0]), 'section AI n° 2');
  assert.equal(nomParcelle(m.parcelles[1]), 'section AK n° 14 à Saint-Pée-sur-Nivelle 64310');
  assert.match(demandeMissionParcelles(m), /ces 3 parcelles : 64065000AI0002, parcelles AK 14, AK 15 à Saint-Pée-sur-Nivelle 64310\./);
  assert.deepEqual(relues('64065000AI0002\nAK 14 et AK 15 à Saint-Pée-sur-Nivelle 64310'), ['64065000AI0002', 'AK0014@saint-pee-sur-nivelle', 'AK0015@saint-pee-sur-nivelle']);
  assert.equal(nomParcelle(analyserSaisie('ai 2 et ak 14 à ascain').parcelles[0]), 'section AI n° 2 à Ascain', 'commune écrite en minuscules : majuscule rendue');
  const deux = analyserSaisie('AI 2 à Ascain\nZB 4 à Urrugne');
  assert.deepEqual(deux.communesNommees, ['Ascain', 'Urrugne']);
  assert.equal(deux.pret, false);
  assert.match(messagesSaisie(deux).join(' '), /Parcelles sur 2 communes \(Ascain, Urrugne\) : .* Faites une demande par commune\./);
  const neuf = analyserSaisie(`section AI n° ${Array.from({ length: MAX_PARCELLES_SAISIE + 1 }, (_, i) => i + 1).join(', ')} à Ascain`);
  assert.equal(neuf.parcelles.length, MAX_PARCELLES_SAISIE);
  assert.equal(neuf.enTrop, 1);
  assert.equal(neuf.pret, false);
});

test('messages sans vocabulaire de cadastre ; aide « où trouver la référence » sans lien ; annonce et confirmation', () => {
  const tout = [
    ...messagesSaisie(analyserSaisie('AI 3 Ascain')), ...messagesSaisie(analyserSaisie('64065000AI0002, 2A004000AB0012')),
    ...messagesSaisie(analyserSaisie('64065000AI0002')), ...AIDE_REFERENCE_CADASTRALE, confirmationPreparation(3),
    ...analyserSaisie('64065000AI0002, 64065123AI0003').parcelles.map(nomParcelle),
  ].join(' ');
  assert.doesNotMatch(tout, /INSEE|préfixe|14 caractères|IDU/i);
  assert.doesNotMatch(AIDE_REFERENCE_CADASTRALE.join(' '), /https?:|www\./);
  assert.match(AIDE_REFERENCE_CADASTRALE.join(' '), /avis de taxe foncière/);
  assert.match(AIDE_REFERENCE_CADASTRALE.join(' '), /acte de vente/);
  assert.match(AIDE_REFERENCE_CADASTRALE.join(' '), /cadastre\.gouv\.fr/);
  assert.equal(annonceSaisie(analyserSaisie('')), '');
  assert.equal(annonceSaisie(analyserSaisie('AI 2 et AK 14 à Ascain')), '2 parcelles lues. Vous pouvez préparer la demande.');
  assert.match(annonceSaisie(analyserSaisie('AI 3 Ascain')), /^Aucune parcelle lue\. Référence illisible : « AI 3 Ascain »/);
  assert.match(confirmationPreparation(3), /Demande préparée pour 3 parcelles : elle est écrite dans la zone de saisie du chat\..* qu’après votre validation du devis\./);
});

test('composant : plus d’alerte à chaque frappe (zone polie, après pause), confirmation après « Préparer la demande », aide dépliable', () => {
  const src = readFileSync(new URL('./SaisieMultiParcelles.tsx', import.meta.url), 'utf8');
  assert.doesNotMatch(src, /role=\{?['"]alert['"]|role=\{analyse/);
  assert.match(src, /<p aria-live="polite" role="status" style=\{CACHE\}>\{annonce\}<\/p>/);
  assert.match(src, /window\.setTimeout\(\(\) => setAnnonce\(resume\), PAUSE_ANNONCE_MS\)/);
  assert.match(src, /onPreparer\(demandeMissionParcelles\(analyse\)\); setPreparee\(analyse\.parcelles\.length\); setOuvert\(false\);/);
  assert.match(src, /confirmationPreparation\(preparee\)/);
  assert.match(src, /<summary[^>]*>Où trouver la référence cadastrale d’une parcelle \?<\/summary>/);
  assert.doesNotMatch(src, /INSEE|préfixe|14 caractères|href=/);
});
