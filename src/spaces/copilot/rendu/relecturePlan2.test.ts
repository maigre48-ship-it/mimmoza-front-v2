// src/spaces/copilot/rendu/relecturePlan2.test.ts
// RELECTURE-PLANS-2 — logique pure du site : identifiants de pièce et page du niveau lus dans la carte, corrections
// acceptées → corrections du projet, réponse de l'écriture dans le projet, mémoire du serveur. Données FICTIVES.
// node --import ./scripts/crochets-tests.mjs --test src/spaces/copilot/rendu/relecturePlan2.test.ts
import { test } from 'node:test';
import * as na from 'node:assert/strict';
import { validerCartePlan } from './cartePlan.ts';
import {
  cleMemoire, corpsApplication, correctionsPourProjet, depuisLigneServeur, ecrireMemoire, entreeLecture, identifiantsStables, lireMemoire,
  lireReponseApplication, lireReponseRelecture, pageDuNiveau, planResumeDeNiveau, sourcesRelecturePlans, type Memoire,
} from './relecturePlan.ts';
import { validerReponse } from '../../../../supabase/functions/_shared/plans/relecture.ts';

const UID = '0a0a0a0a-0000-4000-8000-000000000001';
const carteBrute = (o: { ids?: boolean; page?: unknown } = {}) => ({
  statut: 'partiel', fichier: 'rdc.pdf', resume: 'Plan fictif', echelle: { valeur: 0.01, nature: 'lu' }, nombreNiveaux: 1,
  niveaux: [{ id: 'p2', libelle: 'Rez-de-chaussée', murs: 12, ouvertures: 5, ...(o.page !== undefined ? { page: o.page } : {}), pieces: [
    { ...(o.ids === false ? {} : { id: 'p2/piece-1' }), nom: 'Séjour', surface: 24.1, nature: 'lu', isolee: true },
    { ...(o.ids === false ? {} : { id: 'p2/piece-2' }), nom: 'Chambre', surface: 11.2, nature: 'mesure', isolee: true },
  ] }],
  incertitudes: [], questions: [],
});

test('carte : identifiants de pièce et page du document lus sans confiance', () => {
  const c = validerCartePlan(carteBrute({ page: 3 }))!;
  na.deepEqual(c.niveaux[0]!.pieces.map((p) => p.id), ['p2/piece-1', 'p2/piece-2']);
  na.equal(c.niveaux[0]!.page, 3);
  na.equal(validerCartePlan(carteBrute({ page: 0 }))!.niveaux[0]!.page, undefined);
  na.equal(validerCartePlan(carteBrute({ page: 'deux' }))!.niveaux[0]!.page, undefined);
  na.equal(validerCartePlan(carteBrute({ page: null }))!.niveaux[0]!.page, undefined);
  const ancienne = validerCartePlan(carteBrute({ ids: false }))!;
  na.equal(ancienne.niveaux[0]!.pieces[0]!.id, undefined);
  na.equal(identifiantsStables(ancienne.niveaux[0]!), false);
  na.equal(identifiantsStables(c.niveaux[0]!), true);
});

test('résumé de relecture : identifiants de la carte (repli p1, p2… pour une carte ancienne)', () => {
  const c = validerCartePlan(carteBrute())!;
  na.deepEqual(planResumeDeNiveau(c, c.niveaux[0]!).pieces.map((p) => p.id), ['p2/piece-1', 'p2/piece-2']);
  const a = validerCartePlan(carteBrute({ ids: false }))!;
  na.deepEqual(planResumeDeNiveau(a, a.niveaux[0]!).pieces.map((p) => p.id), ['p1', 'p2']);
  // Doublon d'identifiant : repli.
  const d = validerCartePlan({ ...carteBrute(), niveaux: [{ ...carteBrute().niveaux[0]!, pieces: carteBrute().niveaux[0]!.pieces.map((p) => ({ ...p, id: 'x' })) }] })!;
  na.deepEqual(planResumeDeNiveau(d, d.niveaux[0]!).pieces.map((p) => p.id), ['p1', 'p2']);
});

test('page relue : celle de la carte quand elle existe dans le fichier, sinon par rang', () => {
  const n3 = validerCartePlan(carteBrute({ page: 3 }))!.niveaux[0]!;
  na.deepEqual(pageDuNiveau(n3, 0, 4, 1), { page: 3, certaine: true, source: 'carte' });
  na.deepEqual(pageDuNiveau(n3, 0, 2, 1), { page: 1, certaine: false, source: 'rang' });
  const sans = validerCartePlan(carteBrute())!.niveaux[0]!;
  na.deepEqual(pageDuNiveau(sans, 1, 3, 3), { page: 2, certaine: true, source: 'rang' });
});

const relecture = () => {
  const c = validerCartePlan(carteBrute())!;
  const v = validerReponse({ lisible: true, pieces: [
    { piece_id: 'p2/piece-1', verdict: 'surface_a_corriger', valeur_vue: '24,70', texte_lu: 'Séjour 24,70 m²', justification: 'Étiquette au centre.' },
    { piece_id: 'p2/piece-2', verdict: 'piece_en_trop', valeur_vue: null, texte_lu: null, justification: 'Aucune pièce visible à cet endroit.' },
    { piece_id: null, verdict: 'piece_manquante', valeur_vue: 'WC', surface_vue: '1,60', texte_lu: 'WC 1,60 m²', justification: 'Près de l’entrée.' },
  ] }, planResumeDeNiveau(c, c.niveaux[0]!));
  if (!v.ok) throw new Error(v.erreur);
  return { c, r: v.relecture };
};

test('corrections du projet : seulement les propositions ACCEPTÉES, pièces désignées par leur identifiant et leur nom lu', () => {
  const { c, r } = relecture();
  const n = c.niveaux[0]!;
  na.deepEqual(correctionsPourProjet(n, r, {}), []);
  const corr = correctionsPourProjet(n, r, { 'p2/piece-1': 'accepte', 'p2/piece-2': 'refuse', 'manquante-1': 'accepte' });
  na.deepEqual(corr, [
    { niveauId: 'p2', texteLu: 'Séjour 24,70 m²', justification: 'Étiquette au centre.', pieceId: 'p2/piece-1', nomAttendu: 'Séjour', genre: 'surface_ecrite', surfaceM2: 24.7 },
    { niveauId: 'p2', texteLu: 'WC 1,60 m²', justification: 'Près de l’entrée.', pieceId: null, genre: 'piece_manquante', nom: 'WC', surfaceM2: 1.6 },
  ]);
  na.equal(correctionsPourProjet(n, r, { 'p2/piece-2': 'accepte' })[0]!.genre, 'piece_en_trop');
  // Carte ancienne (sans identifiants) : rien ne peut être écrit dans le projet.
  const a = validerCartePlan(carteBrute({ ids: false }))!;
  na.deepEqual(correctionsPourProjet(a.niveaux[0]!, r, { 'p2/piece-1': 'accepte' }), []);
  // Corps envoyé : mêmes fichiers, adresse et réponses que la lecture.
  const e = entreeLecture({ pieces_jointes: [`${UID}/c/20261203-100000-rdc.pdf`], reponses: { nombreNiveaux: 2 }, adresse: '1 rue Fictive' })!;
  const b = corpsApplication(e, corr, { conversationId: 'c', modele: 'claude-sonnet-4-6', date: '2026-12-03T10:00:00Z', relectureId: null });
  na.deepEqual(b, { pieces_jointes: [`${UID}/c/20261203-100000-rdc.pdf`], adresse: '1 rue Fictive', reponses: { nombreNiveaux: 2 }, conversation_id: 'c', corrections: corr, relecture: { modele: 'claude-sonnet-4-6', date: '2026-12-03T10:00:00Z', relectureId: null } });
  na.equal(entreeLecture({ pieces_jointes: [] }), null);
  na.equal(entreeLecture(null), null);
});

test('écriture dans le projet : réponse relue sans confiance, version dite ou raison du non-enregistrement', () => {
  const T = '2026-12-03T10:30:00Z';
  const ok = lireReponseApplication(200, { ok: true, enregistrement: { enregistre: true, version: { n: 4 } }, resultat: { data: { corrections: { appliquees: [{}, {}], refusees: [{ raison: 'pièce absente' }] } } } }, T);
  na.deepEqual(ok, { ok: true, application: { enregistre: true, versionN: 4, appliquees: 2, refusees: ['pièce absente'], message: '2 corrections enregistrées dans la version 4 du projet (les versions précédentes restent).', date: T } });
  const non = lireReponseApplication(200, { ok: true, enregistrement: { enregistre: false, raison: 'conversation non rattachée à un projet : le plan est lu, rien n’est enregistré' }, resultat: { data: {} } }, T);
  na.equal(non.ok && non.application.enregistre, false);
  na.match(non.ok ? non.application.message : '', /^Corrections non enregistrées : conversation non rattachée/);
  const err = lireReponseApplication(422, { ok: false, message: 'Cette planche est lue par le service moteur…' }, T);
  na.deepEqual(err, { ok: false, message: 'Cette planche est lue par le service moteur…' });
  na.match((lireReponseApplication(401, null, T) as { message: string }).message, /reconnectez-vous/);
});

test('mémoire du serveur : relecture retrouvée sans débit ; ligne de la table relue ; mémoire locale complétée', () => {
  const { r } = relecture();
  const rep = lireReponseRelecture(200, { ok: true, relecture: r, cout: { jetons: 1, jetons_reserves: 3, eur_ht: 0.1, modele: 'claude-sonnet-4-6' }, debit_jetons: 0, deja_relue: true, memoire: { id: 'id-1', cree_le: '2026-12-03T10:00:00Z', decisions: { 'p2/piece-1': 'accepte', x: 'peut-être' } } });
  na.equal(rep.ok, true);
  if (rep.ok) na.deepEqual(rep.serveur, { serveurId: 'id-1', dejaRelue: true, modele: 'claude-sonnet-4-6', date: '2026-12-03T10:00:00Z', decisions: { 'p2/piece-1': 'accepte' } });
  const ligne = { id: 'id-1', page: 3, relecture: r, decisions: { 'manquante-1': 'refuse' }, application: { enregistre: true, versionN: 4, appliquees: 1, refusees: [], message: '1 correction enregistrée dans la version 4 du projet (les versions précédentes restent).', date: 'x' }, cout_jetons: 1, cout_jetons_reserves: 3, cout_eur_ht: '0.1000', modele: 'claude-sonnet-4-6', cree_le: '2026-12-03T10:00:00Z' };
  const m = depuisLigneServeur(ligne)!;
  na.equal(m.page, 3); na.equal(m.cout.eurHT, 0.1); na.equal(m.serveurId, 'id-1'); na.equal(m.dejaRelue, true); na.equal(m.application?.versionN, 4);
  na.deepEqual(m.decisions, { 'manquante-1': 'refuse' });
  na.equal(depuisLigneServeur({ ...ligne, relecture: { version: 'autre' } }), null);
  na.equal(depuisLigneServeur(null), null);
  const stock = new Map<string, string>();
  const mem: Memoire = { getItem: (k) => stock.get(k) ?? null, setItem: (k, v) => { stock.set(k, v); } };
  ecrireMemoire(mem, cleMemoire('a1', 'p2'), m);
  const lu = lireMemoire(mem, cleMemoire('a1', 'p2'))!;
  na.equal(lu.serveurId, 'id-1'); na.equal(lu.application?.enregistre, true); na.equal(lu.dejaRelue, true);
});

test('sources : entrée de la lecture jointe sur demande seulement (forme RELECTURE-PLANS-1 inchangée sinon)', () => {
  const calls = [{ id: 'a1', status: 'success', name: 'analyser_plan', input: { pieces_jointes: [`${UID}/c/20261203-095900-rdc.pdf`], reponses: { nombreNiveaux: 1 } }, output: { mimmoza_plan: carteBrute() } }];
  const T0 = Date.parse('2026-12-03T10:00:00Z');
  na.deepEqual(sourcesRelecturePlans(calls, T0, T0)[0], { chemin: `${UID}/c/20261203-095900-rdc.pdf`, type: 'pdf', appelId: 'a1', recent: true });
  na.deepEqual(sourcesRelecturePlans(calls, T0, T0, { avecEntree: true })[0]?.entree, { pieces_jointes: [`${UID}/c/20261203-095900-rdc.pdf`], reponses: { nombreNiveaux: 1 } });
});
