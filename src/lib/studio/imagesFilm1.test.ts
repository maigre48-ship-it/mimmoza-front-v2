// src/lib/studio/imagesFilm1.test.ts
// IMAGES-FILM-1 (12/12/2026) — sans réseau, sans navigateur, sans rendu, sans dépense :
//   1. film : définition RÉELLE du fichier lue dans le résultat du worker (jamais inventée), aperçu signalé, écart avec le
//      catalogue derrière la constante unique ; interrupteur éteint = résultat lu comme avant ;
//   2. suivi d'un rendu long : en file / en cours / terminé / en panne, machine hors ligne (signal de vie), relance ;
//   3. images de la mission : rapprochement commande / règlement par vue / livraison ;
//   4. reprise d'une commande d'images en cours retrouvée sur le compte ;
//   5. sections du rapport de mission (rendu serveur React) : sans les nouvelles propriétés, HTML identique à avant.
// Lancement (Windows) : node --import ./scripts/crochets-tests.mjs --test src/lib/studio/imagesFilm1.test.ts
// VM Linux : ESBUILD_MODULE=<esbuild Linux>/lib/main.js node --import ./scripts/crochets-tests.mjs --test <ce fichier>
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

import {
  ALERTE_APERCU_NON_DEMANDE, DEFINITION_FILM_ANNONCEE, NOTE_APERCU_DEMANDE, PHRASE_DEFINITION_NON_INDIQUEE,
  lireLivraisonFilm, noteEcartCatalogue, phraseDefinitionFilm, vueLivraisonFilm,
} from './filmLivraison.ts';
import { FILM_LIVRAISON_REELLE_SITE_ACTIF, filmLivraisonReelleSiteActif } from './filmSite.ts';
import { IMAGES_BILAN_SITE_ACTIF, REPRISE_COMMANDE_IMAGE_SITE_ACTIF, imagesBilanSiteActif, repriseCommandeImageSiteActif } from './imagesSite.ts';
import { lireTravail, livraisonDuResultatFilm, type ResultatFilm } from './travauxLogique.ts';
import {
  LIBELLES_ETAT_SUIVI, NOTE_ACTIONS, REPERE_FILM_60S, SUIVI_RENDU_LONG_SITE_ACTIF, ligneMachineMission, phrasePositionFile,
  suiviRenduLongSiteActif, vueSuiviLong,
} from './suiviRenduLong.ts';
import { commandeAReprendre } from './commandeImageReprise.ts';
import { bilanImagesMission, lireLigneImages, vueImagesMission } from '../../spaces/copilot/agent/images/imagesMissionLogique.ts';
import { travailDuFilmLivre, vueFilmMission } from '../../spaces/copilot/agent/film/filmMissionLogique.ts';
import { SectionFilmMission } from '../../spaces/copilot/agent/film/VueFilmMission.tsx';
import { SectionImagesMission } from '../../spaces/copilot/agent/images/VueImagesMission.tsx';

const fixture = (nom: string): { travail: { resultat: Record<string, unknown> }; job: { id: string; user_id: string } } =>
  JSON.parse(readFileSync(new URL(`./__fixtures__/film-essai-1/${nom}.json`, import.meta.url), 'utf8'));
const RESULTAT_WORKER = fixture('resultat-worker-chat').travail.resultat; // résultat RÉEL du worker (FILM-ESSAI-1), sans définition
const T0 = Date.parse('2026-12-12T10:00:00Z');
const iso = (ms: number) => new Date(ms).toISOString();

/* ───────────── 1. Film : ce qui est réellement livré ───────────── */

// TOUT-EN-LIGNE-1 (À VALIDER PAR ALBÉ) : hors essai local, chaque CONSTANTE seule décide (éteinte ou allumée).
test('interrupteurs IMAGES-FILM-1 : la constante décide en production ; essai local en développement seulement', () => {
  const constantes = [FILM_LIVRAISON_REELLE_SITE_ACTIF, SUIVI_RENDU_LONG_SITE_ACTIF, IMAGES_BILAN_SITE_ACTIF, REPRISE_COMMANDE_IMAGE_SITE_ACTIF];
  for (const c of constantes) assert.equal(typeof c, 'boolean');
  [filmLivraisonReelleSiteActif, suiviRenduLongSiteActif, imagesBilanSiteActif, repriseCommandeImageSiteActif].forEach((f, i) => assert.equal(f(), constantes[i]));
  assert.equal(filmLivraisonReelleSiteActif({ DEV: true, PROD: false, VITE_FILM_SITE_ESSAI_LOCAL: '1' }), true);
  assert.equal(filmLivraisonReelleSiteActif({ DEV: false, PROD: true, VITE_FILM_SITE_ESSAI_LOCAL: '1' }), FILM_LIVRAISON_REELLE_SITE_ACTIF, 'dans un build : la constante seule');
  assert.equal(suiviRenduLongSiteActif({ DEV: true, PROD: false, VITE_SUIVI_RENDU_ESSAI_LOCAL: '1' }), true);
  assert.equal(suiviRenduLongSiteActif({ DEV: true, PROD: true, VITE_SUIVI_RENDU_ESSAI_LOCAL: '1' }), SUIVI_RENDU_LONG_SITE_ACTIF);
  assert.equal(imagesBilanSiteActif({ DEV: true, PROD: false, VITE_IMAGES_SITE_ESSAI_LOCAL: '1' }), true);
  assert.equal(repriseCommandeImageSiteActif({ DEV: true, PROD: false, VITE_IMAGES_SITE_ESSAI_LOCAL: 'oui' }), REPRISE_COMMANDE_IMAGE_SITE_ACTIF, 'valeur exacte « 1 » (sinon la constante)');
});

test('film : le résultat actuel du worker ne porte ni définition ni qualité → « non indiquée », rien n’est inventé', () => {
  const l = lireLivraisonFilm(RESULTAT_WORKER);
  assert.deepEqual(l, { largeur: null, hauteur: null, tailleMo: null, qualiteRendu: null });
  const v = vueLivraisonFilm({ livraison: l, options: { duree_s: 60 } });
  assert.equal(v.definition, PHRASE_DEFINITION_NON_INDIQUEE);
  assert.equal(v.ecart, null, 'définition inconnue : aucun écart affirmé');
  assert.equal(v.alerte, null);
  assert.equal(v.titre, null);
  assert.equal(v.final, true);
});

test('film : définition lue dans les champs proposés au worker (video_largeur, video_hauteur, video_taille_mo)', () => {
  const l = lireLivraisonFilm({ ...RESULTAT_WORKER, video_largeur: 1920, video_hauteur: 1080, video_taille_mo: 38.44, qualite_rendu: 'finale' });
  assert.deepEqual(l, { largeur: 1920, hauteur: 1080, tailleMo: 38.44, qualiteRendu: 'finale' });
  assert.equal(phraseDefinitionFilm(l), 'Définition du fichier : 1920 × 1080 (1080p) · 38,4 Mo.');
  assert.equal(phraseDefinitionFilm(lireLivraisonFilm({ video_largeur: 3840, video_hauteur: 2160 })), 'Définition du fichier : 3840 × 2160 (4K (2160p)).');
  assert.equal(phraseDefinitionFilm(lireLivraisonFilm({ video_largeur: 1080, video_hauteur: 1920 })), 'Définition du fichier : 1080 × 1920 (1080p).', 'vertical : côté court');
  // Une seule cote, une cote absurde ou un texte : rien n'est retenu.
  for (const r of [{ video_largeur: 1920 }, { video_largeur: 1920, video_hauteur: 0 }, { video_largeur: '1920', video_hauteur: '1080' }, { video_largeur: 1920.5, video_hauteur: 1080 }, null, 'x']) {
    assert.equal(phraseDefinitionFilm(lireLivraisonFilm(r)), PHRASE_DEFINITION_NON_INDIQUEE);
  }
});

test('film : écart avec le catalogue derrière la constante unique (aujourd’hui « 4K ») ; jamais sans définition connue', () => {
  assert.equal(DEFINITION_FILM_ANNONCEE, '4K', 'le libellé et le prix du catalogue ne sont pas changés par ce lot');
  const hd = lireLivraisonFilm({ video_largeur: 1920, video_hauteur: 1080 });
  assert.equal(noteEcartCatalogue(hd, false), 'Le catalogue annonce un film 4K : ce fichier est en 1080p, sans copie 4K.');
  assert.equal(noteEcartCatalogue(hd, true), null, 'une copie 4K accompagne le film');
  assert.equal(noteEcartCatalogue(hd, false, '1080p'), null, 'catalogue passé à 1080p : plus d’écart');
  assert.equal(noteEcartCatalogue(lireLivraisonFilm({ video_largeur: 3840, video_hauteur: 2160 }), false), null);
  assert.equal(noteEcartCatalogue(lireLivraisonFilm({}), false), null);
});

test('film : qualité « aperçu » — demandée (note) ou NON demandée (alerte, jamais présenté comme le film final)', () => {
  // Aperçu DEMANDÉ par le client (bouton « Aperçu ») : le worker écrit déjà `qualite: 'apercu'`.
  const demande = vueLivraisonFilm({ livraison: lireLivraisonFilm({ qualite: 'apercu', video_largeur: 960, video_hauteur: 540 }), options: { qualite: 'apercu' } });
  assert.equal(demande.titre, 'Aperçu du film — prêt');
  assert.equal(demande.note, NOTE_APERCU_DEMANDE);
  assert.equal(demande.alerte, null);
  assert.equal(demande.ecart, null, 'un aperçu n’est pas le produit du catalogue');
  assert.equal(demande.final, false);
  // Film FINAL demandé, rendu en aperçu par réglage du worker (WORKER_QUALITE_FILM=apercu) : champ `qualite_rendu` proposé.
  const subi = vueLivraisonFilm({ livraison: lireLivraisonFilm({ qualite_rendu: 'apercu', video_largeur: 960, video_hauteur: 540 }), options: { duree_s: 60 } });
  assert.equal(subi.alerte, ALERTE_APERCU_NON_DEMANDE);
  assert.match(subi.titre ?? '', /pas le film final/);
  assert.equal(subi.note, null);
  assert.equal(subi.final, false);
  // `qualite: 'apercu'` sans avoir été demandé (ancien worker) : même alerte.
  assert.equal(vueLivraisonFilm({ livraison: lireLivraisonFilm({ qualite: 'apercu' }), options: {} }).alerte, ALERTE_APERCU_NON_DEMANDE);
  // Qualité finale dite : film final.
  const fin = vueLivraisonFilm({ livraison: lireLivraisonFilm({ qualite_rendu: 'finale', video_largeur: 1920, video_hauteur: 1080 }), options: { duree_s: 60 } });
  assert.deepEqual([fin.titre, fin.note, fin.alerte, fin.final], [null, null, null, true]);
});

test('film : interrupteur éteint → travail lu EXACTEMENT comme avant (aucune clé `livraison`) ; allumé → clé lue', () => {
  const j = fixture('resultat-worker-chat');
  const ligne = {
    id: j.job.id, user_id: j.job.user_id, conversation_id: 'c', type: 'film', statut: 'termine', progression: 100, etape: 'Envoi du film',
    options: { duree_s: 30, ambiance: 'fin_de_journee', format: '16:9', interieurs: true, musique: true }, fiche: {},
    resultat: { ...j.travail.resultat, video_largeur: 1920, video_hauteur: 1080 }, erreur: null, elements_omis: [],
    cree_le: iso(T0), demarre_le: iso(T0), maj_le: iso(T0), termine_le: iso(T0),
  };
  const t = lireTravail(ligne);
  assert.ok(t && t.resultat, 'travail lisible');
  // TOUT-EN-LIGNE-1 (À VALIDER PAR ALBÉ) : la constante décide (éteinte : aucune clé de plus ; allumée : `livraison`).
  assert.equal('livraison' in (t.resultat as ResultatFilm), FILM_LIVRAISON_REELLE_SITE_ACTIF, 'éteint : aucune clé de plus');
  assert.deepEqual(livraisonDuResultatFilm(ligne.resultat, false), {});
  assert.deepEqual(livraisonDuResultatFilm(ligne.resultat, true), { livraison: { largeur: 1920, hauteur: 1080, tailleMo: null, qualiteRendu: null } });
});

test('film de la mission : identifiant du travail livré lu dans le point de reprise ; illisible → null', () => {
  const id = '0fe10000-0000-4000-8000-00000000c4a7';
  assert.equal(travailDuFilmLivre({ resultat: { donnees: { film: { travail_id: id, video_path: 'u/j/film.mp4' } } } }), id);
  for (const s of [null, {}, { resultat: { donnees: { film: { travail_id: 'x' } } } }, { resultat: { donnees: {} } }]) assert.equal(travailDuFilmLivre(s), null);
});

/* ───────────── 2. Suivi d'un rendu long ───────────── */

const film = (statut: string, plus: Record<string, unknown> = {}) => ({
  type: 'film', statut, cree_le: iso(T0), demarre_le: null, maj_le: iso(T0), termine_le: null,
  options: { duree_s: 60, ambiance: 'jour', format: '16:9', interieurs: true, musique: true }, ...plus,
});
const signal = (vuIlYaMs: number, etat = 'pret', maintenant = T0) => ({ vu_le: iso(maintenant - vuIlYaMs), etat, maintenant: iso(maintenant) });

test('suivi long : les quatre états dits au client (en file, en cours, terminé, en panne) + annulé', () => {
  const m = T0 + 60_000;
  assert.equal(vueSuiviLong({ travail: film('en_attente'), signal: null, maintenant: m }).libelle, 'En file');
  assert.equal(vueSuiviLong({ travail: film('en_cours', { demarre_le: iso(T0) }), signal: null, maintenant: m }).libelle, 'En cours');
  assert.equal(vueSuiviLong({ travail: film('termine'), signal: null, maintenant: m }).libelle, 'Terminé');
  assert.equal(vueSuiviLong({ travail: film('echec'), signal: null, maintenant: m }).libelle, 'En panne');
  assert.equal(vueSuiviLong({ travail: film('annule'), signal: null, maintenant: m }).libelle, 'Annulé');
  assert.equal(vueSuiviLong({ travail: null, signal: null, maintenant: m }).etat, 'lecture');
  assert.deepEqual(Object.keys(LIBELLES_ETAT_SUIVI).sort(), ['annule', 'en_cours', 'en_file', 'en_panne', 'lecture', 'termine']);
});

test('suivi long : PC de rendu éteint → « hors ligne depuis N » (signal de vie), certain ; le film démarrera seul', () => {
  const m = T0 + 45 * 60_000;
  const v = vueSuiviLong({ travail: film('en_attente'), signal: signal(42 * 60_000, 'pret', m), maintenant: m });
  assert.equal(v.etat, 'en_file');
  assert.equal(v.machineCertaine, true);
  assert.match(v.machine ?? '', /^Votre film attend la machine de rendu, hors ligne depuis 42 min\./);
  assert.match(v.machine ?? '', /démarrera automatiquement dès son retour, sans rien relancer/);
  assert.match(v.machine ?? '', /Rien n’est débité tant que le rendu n’a pas démarré\./);
  assert.deepEqual(v.actions.map((a) => a.code), ['verifier'], 'attente de plus de 10 min : vérification proposée');
  assert.equal(v.noteActions, NOTE_ACTIONS);
  assert.equal(v.duree, REPERE_FILM_60S);
});

test('suivi long : sans signal de vie, l’état de la machine est une DÉDUCTION (jamais affirmé)', () => {
  const m = T0 + 25 * 60_000;
  const v = vueSuiviLong({ travail: film('en_attente'), signal: null, maintenant: m });
  assert.equal(v.machineCertaine, false);
  assert.match(v.machine ?? '', /elle est peut-être éteinte/);
  assert.match(v.machine ?? '', /attend depuis 25 min/);
});

test('suivi long : machine en ligne → le film va démarrer ; position dans la file datée quand elle est connue', () => {
  const m = T0 + 2 * 60_000;
  const v = vueSuiviLong({ travail: film('en_attente'), positionFile: 2, signal: signal(20_000, 'occupe', m), maintenant: m });
  assert.match(v.machine ?? '', /est dans la file : il démarrera après le rendu en cours/);
  assert.equal(v.position, 'Position dans la file (dernière vérification par Mimmo) : 2 rendus devant le vôtre.');
  assert.deepEqual(v.actions, [], 'attente courte : aucun bouton');
  assert.equal(phrasePositionFile(0), 'Position dans la file (dernière vérification par Mimmo) : aucun rendu devant le vôtre.');
  for (const p of [null, undefined, -1, 1.5]) assert.equal(phrasePositionFile(p), null);
});

test('suivi long : rendu en cours — temps écoulé, repère mesuré (film final de 60 s seulement), machine muette signalée', () => {
  const m = T0 + 72 * 60_000;
  const enCours = film('en_cours', { demarre_le: iso(T0), maj_le: iso(m - 30_000) });
  const v = vueSuiviLong({ travail: enCours, signal: signal(15_000, 'occupe', m), maintenant: m });
  assert.equal(v.duree, `Rendu démarré il y a 1 h 12. ${REPERE_FILM_60S}`);
  assert.equal(v.machine, null);
  assert.deepEqual(v.actions, []);
  // Machine muette depuis 20 min pendant le rendu : dit, et vérification proposée.
  const muet = vueSuiviLong({ travail: enCours, signal: signal(20 * 60_000, 'occupe', m), maintenant: m });
  assert.match(muet.machine ?? '', /^La machine de rendu ne répond plus depuis 20 min : le rendu du film est peut-être interrompu\./);
  assert.deepEqual(muet.actions.map((a) => a.message), ['Où en est mon film ?']);
  // Film de 30 s ou aperçu : aucun repère mesuré n'est avancé.
  const court = vueSuiviLong({ travail: film('en_cours', { demarre_le: iso(T0), options: { duree_s: 30 } }), signal: null, maintenant: m });
  assert.equal(court.duree, 'Rendu démarré il y a 1 h 12.');
  const apercu = vueSuiviLong({ travail: film('en_attente', { options: { duree_s: 60, qualite: 'apercu' } }), signal: null, maintenant: T0 });
  assert.equal(apercu.duree, null);
  // Au-delà d'une fois et demie le repère : dit.
  const long = vueSuiviLong({ travail: enCours, signal: null, maintenant: T0 + 4 * 3_600_000 });
  assert.match(long.duree ?? '', /Celui-ci est plus long que ce repère\.$/);
});

test('suivi long : en panne ou annulé → relance possible par un message à Mimmo (aucun rendu lancé hors du chat)', () => {
  const v = vueSuiviLong({ travail: film('echec'), signal: null, maintenant: T0 });
  assert.deepEqual(v.actions, [{ code: 'relancer', libelle: 'Relancer le film', message: 'Relance le rendu du film.' }]);
  assert.equal(v.noteActions, NOTE_ACTIONS);
  const image = vueSuiviLong({ travail: { type: 'image', statut: 'annule', cree_le: iso(T0) }, signal: null, maintenant: T0 });
  assert.deepEqual(image.actions.map((a) => a.libelle), ['Relancer l’image']);
  assert.deepEqual(vueSuiviLong({ travail: film('termine'), signal: null, maintenant: T0 }).actions, []);
});

test('mission en attente : la ligne « machine » n’est dite que si le signal de vie l’établit (hors ligne, indisponible)', () => {
  assert.equal(ligneMachineMission(null, T0, 'film'), null, 'pas de signal : rien (aucune déduction dans le rapport)');
  assert.equal(ligneMachineMission(signal(30_000), T0, 'film'), null, 'machine en ligne : rien à dire');
  const l = ligneMachineMission(signal(2 * 3_600_000 + 5 * 60_000), T0, 'image');
  assert.match(l ?? '', /^Machine de rendu hors ligne depuis 2 h 05 \(dernier signal le /);
  assert.match(l ?? '', /Le rendu reprendra automatiquement à son retour, sans rien relancer\.$/);
  assert.match(ligneMachineMission({ ...signal(10_000), etat: 'degrade', diagnostic: { unreal: false } }, T0, 'film') ?? '', /indisponible \(moteur 3D introuvable\)/);
});

/* ───────────── 3. Images de la mission : commande / règlement par vue / livraison ───────────── */

const suiviImages = (livrees: unknown[], nonLivrees: unknown[]) => ({ resultat: { donnees: { images: { qualite: 'finale', livrees, non_livrees: nonLivrees } } } });
/** Espaces insécables de `toLocaleString('fr-FR')` (milliers) ramenées à l'espace ordinaire, pour comparer des phrases. */
const net = (x: string): string => x.replace(/[\u202f\u00a0]/g, ' ');
const netBilan = (b: { lignes: readonly string[]; alertes: readonly string[] } | null) => (b ? { lignes: b.lignes.map(net), alertes: b.alertes.map(net) } : null);
const vueL = (vue: string, libelle: string, ok = true) => ({ vue, libelle, jpeg_path: ok ? `u/j/${vue}.jpg` : 'illisible' });

test('images de la mission : tout livré → vues et forfait rapprochés, aucune alerte', () => {
  const ligne = lireLigneImages({ statut: 'livre', raison: null, jetons_rembourses: 0, jetons_debites: 4470, prix_jetons: 4470 });
  const b = bilanImagesMission(ligne, suiviImages([vueL('face', 'Façade'), vueL('aerienne', 'Vue aérienne'), vueL('rue', 'Depuis la rue')], []));
  assert.deepEqual(netBilan(b), {
    lignes: ['3 vues commandées : 3 livrées en définition finale.', 'Règlement : 4 470 jetons débités sur les 4 470 jetons du devis.'],
    alertes: [],
  });
});

test('images de la mission : livraison partielle → vue non livrée dite, jetons non débités dits', () => {
  const ligne = lireLigneImages({ statut: 'livre', raison: 'x', jetons_rembourses: 0, jetons_debites: 2980, prix_jetons: 4470 });
  const suivi = suiviImages([vueL('face', 'Façade'), vueL('aerienne', 'Vue aérienne')], [{ vue: 'rue', libelle: 'Depuis la rue', raison: 'vue non produite par la machine de rendu' }]);
  const b = bilanImagesMission(ligne, suivi);
  assert.deepEqual(netBilan(b)?.lignes, [
    '3 vues commandées : 2 livrées en définition finale, 1 non livrée.',
    'Règlement : 2 980 jetons débités sur les 4 470 jetons du devis ; 1 490 jetons non débités pour la vue non livrée.',
  ]);
  assert.deepEqual(b?.alertes, []);
  // Même chiffre que la section existante (jetons rendus) : les deux affichages se recoupent.
  const v = vueImagesMission(ligne, suivi);
  assert.equal(v.etat === 'livre' ? v.jetonsRendus : -1, 1490);
});

test('images de la mission : ce qui ne se rapproche pas est SIGNALÉ, jamais corrigé', () => {
  const partiel = suiviImages([vueL('face', 'Façade')], [{ vue: 'rue', libelle: 'Depuis la rue', raison: 'r' }]);
  const entier = bilanImagesMission(lireLigneImages({ statut: 'livre', jetons_debites: 2980, prix_jetons: 2980 }), partiel);
  assert.match(entier?.alertes[0] ?? '', /forfait entier apparaît débité/);
  const trop = bilanImagesMission(lireLigneImages({ statut: 'livre', jetons_debites: 5000, prix_jetons: 2980 }), partiel);
  assert.match(trop?.alertes[0] ?? '', /dépasse le forfait du devis/);
  const inconnu = bilanImagesMission(lireLigneImages({ statut: 'livre', jetons_debites: 0, prix_jetons: 2980 }), partiel);
  assert.equal(inconnu?.lignes[1], 'Règlement : montant débité non indiqué ici (voir votre historique de consommation).');
  const illisible = bilanImagesMission(lireLigneImages({ statut: 'livre', jetons_debites: 2980, prix_jetons: 2980 }), suiviImages([vueL('face', 'Façade'), vueL('rue', 'Depuis la rue', false)], []));
  assert.equal(illisible?.lignes[0], '2 vues commandées : 2 livrées en définition finale.');
  assert.match(illisible?.alertes[0] ?? '', /^1 vue livrée dont le fichier n’est pas lisible ici/);
  // Hors livraison lisible : pas de bilan.
  assert.equal(bilanImagesMission(lireLigneImages({ statut: 'en_cours' }), partiel), null);
  assert.equal(bilanImagesMission(lireLigneImages({ statut: 'livre', jetons_debites: 1 }), {}), null);
  assert.equal(bilanImagesMission(null, partiel), null);
});

/* ───────────── 4. Reprise d'une commande d'images interrompue ───────────── */

test('reprise : la commande EN COURS la plus récente de cet aperçu est retrouvée ; une commande finie ne l’est jamais', () => {
  const src = '11111111-1111-4111-8111-111111111111';
  const autre = '22222222-2222-4222-8222-222222222222';
  const id = (n: number) => `aaaaaaaa-aaaa-4aaa-8aaa-00000000000${n}`;
  const lignes = [
    { id: id(1), source_travail_id: src, statut: 'livree', cree_le: '2026-12-12T09:00:00Z' },
    { id: id(2), source_travail_id: src, statut: 'reservee', cree_le: '2026-12-12T07:00:00Z' },
    { id: id(3), source_travail_id: src, statut: 'soumise', cree_le: '2026-12-12T08:00:00Z' },
    { id: id(4), source_travail_id: autre, statut: 'soumise', cree_le: '2026-12-12T09:30:00Z' },
    { id: 'pas-un-uuid', source_travail_id: src, statut: 'soumise', cree_le: '2026-12-12T09:40:00Z' },
    { id: id(5), source_travail_id: src, statut: 'soumise', cree_le: 'date illisible' },
    null,
  ];
  assert.equal(commandeAReprendre(lignes, src), id(3));
  assert.equal(commandeAReprendre(lignes, autre), id(4));
  assert.equal(commandeAReprendre(lignes.slice(0, 1), src), null, 'livrée : « Nouvelle commande » reste possible');
  assert.equal(commandeAReprendre([{ id: id(6), source_travail_id: src, statut: 'annulee', cree_le: '2026-12-12T09:00:00Z' }, { id: id(7), source_travail_id: src, statut: 'echec', cree_le: '2026-12-12T09:00:00Z' }], src), null);
  for (const l of [null, undefined, {}, 'x']) assert.equal(commandeAReprendre(l, src), null);
  assert.equal(commandeAReprendre(lignes, 'x'), null);
});

/* ───────────── 5. Sections du rapport de mission ───────────── */

const rendre = (el: Parameters<typeof renderToStaticMarkup>[0]) => renderToStaticMarkup(el);

test('rapport de mission, film : sans les nouvelles propriétés, HTML identique à avant ; avec, définition et alerte dites', () => {
  const vue = vueFilmMission({ statut: 'livre', raison: null, jetons_rembourses: 0 }, { resultat: { donnees: { film: { video_path: 'u/j/film.mp4', poster_path: null, duree_s: 60, qualite: 'finale' } } } });
  const liens = { video: 'https://exemple.invalid/film.mp4', affiche: null };
  const avant = rendre(createElement(SectionFilmMission, { vue, liens }));
  assert.equal(rendre(createElement(SectionFilmMission, { vue, liens, livraison: null, machine: null })), avant);
  assert.match(avant, /Film final \(MP4\)\./);
  const hd = vueLivraisonFilm({ livraison: lireLivraisonFilm({ video_largeur: 1920, video_hauteur: 1080, qualite_rendu: 'finale' }), options: { duree_s: 60 } });
  const apres = rendre(createElement(SectionFilmMission, { vue, liens, livraison: hd }));
  assert.match(apres, /Définition du fichier : 1920 × 1080 \(1080p\)\./);
  assert.match(apres, /Le catalogue annonce un film 4K : ce fichier est en 1080p, sans copie 4K\./);
  assert.match(apres, /Film final \(MP4\)\./);
  const bas = vueLivraisonFilm({ livraison: lireLivraisonFilm({ qualite_rendu: 'apercu' }), options: { duree_s: 60 } });
  const alerte = rendre(createElement(SectionFilmMission, { vue, liens, livraison: bas }));
  assert.match(alerte, /role="alert"[^>]*>Ce film a été rendu en qualité APERÇU/);
  assert.doesNotMatch(alerte, /Film final \(MP4\)/, 'un aperçu n’est jamais présenté comme le film final');
  // Attente : ligne « machine » seulement si elle est fournie.
  const attente = vueFilmMission({ statut: 'en_cours', raison: null, jetons_rembourses: 0 }, { travail: { etat: 'attente_moteur' } });
  const sans = rendre(createElement(SectionFilmMission, { vue: attente, liens: null }));
  assert.equal(rendre(createElement(SectionFilmMission, { vue: attente, liens: null, machine: null })), sans);
  assert.match(rendre(createElement(SectionFilmMission, { vue: attente, liens: null, machine: 'Machine de rendu hors ligne depuis 2 h 05.' })), /Machine de rendu hors ligne depuis 2 h 05\./);
});

test('rapport de mission, images : sans bilan, HTML identique à avant ; avec, commande et règlement dits', () => {
  const ligne = lireLigneImages({ statut: 'livre', raison: null, jetons_rembourses: 0, jetons_debites: 2980, prix_jetons: 4470 });
  const suivi = suiviImages([vueL('face', 'Façade'), vueL('aerienne', 'Vue aérienne')], [{ vue: 'rue', libelle: 'Depuis la rue', raison: 'vue non produite' }]);
  const vue = vueImagesMission(ligne, suivi);
  const avant = rendre(createElement(SectionImagesMission, { vue, liens: null }));
  assert.equal(rendre(createElement(SectionImagesMission, { vue, liens: null, bilan: null, machine: null })), avant);
  const apres = rendre(createElement(SectionImagesMission, { vue, liens: null, bilan: bilanImagesMission(ligne, suivi) }));
  assert.match(net(apres), /3 vues commandées : 2 livrées en définition finale, 1 non livrée\./);
  assert.match(net(apres), /1 490 jetons non débités pour la vue non livrée\./);
  assert.match(apres, /Depuis la rue : vue non produite/, 'la raison de la vue non livrée reste dite');
});
