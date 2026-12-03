// src/spaces/copilot/rendu/composants/RelecturePlan2.test.ts
// RELECTURE-PLANS-2 — rendu du composant (serveur React, sans réseau) : bouton « Enregistrer les corrections validées
// dans le projet » (seulement les acceptées, jamais en silence), résultat de l'écriture affiché et décisions verrouillées,
// relecture retrouvée sans débit, carte ancienne sans identifiants. Données FICTIVES.
// VM Linux : ESBUILD_MODULE=<esbuild Linux>/lib/main.js node --import ./scripts/crochets-tests.mjs --test <ce fichier>
import { test } from 'node:test';
import * as na from 'node:assert/strict';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { RelecturePlan } from './RelecturePlan.tsx';
import { validerCartePlan } from '../cartePlan.ts';
import { cleMemoire, ecrireMemoire, planResumeDeNiveau, type RelectureMemorisee, type SourceRelecture } from '../relecturePlan.ts';
import { validerReponse } from '../../../../../supabase/functions/_shared/plans/relecture.ts';

const carteDe = (ids: boolean) => validerCartePlan({
  statut: 'partiel', fichier: 'rdc.pdf', resume: 'Plan fictif', echelle: null, nombreNiveaux: 1,
  niveaux: [{ id: 'p1', libelle: 'Rez-de-chaussée', murs: 8, ouvertures: 3, page: 2, pieces: [
    { ...(ids ? { id: 'p1/piece-1' } : {}), nom: 'Séjour', surface: 24.1, nature: 'lu', isolee: true },
    { ...(ids ? { id: 'p1/piece-2' } : {}), nom: 'Chambre', surface: 11.2, nature: 'mesure', isolee: true },
  ] }],
  incertitudes: [], questions: [],
})!;
const stock = new Map<string, string>();
(globalThis as { localStorage?: unknown }).localStorage = { getItem: (k: string) => stock.get(k) ?? null, setItem: (k: string, v: string) => { stock.set(k, v); } };
const UID = '0a0a0a0a-0000-4000-8000-000000000001';
const source = (appelId: string): SourceRelecture => ({ appelId, chemin: `${UID}/c/20261203-100000-rdc.pdf`, type: 'pdf', recent: false, entree: { pieces_jointes: [`${UID}/c/20261203-100000-rdc.pdf`] } });

function memoriser(appelId: string, ids: boolean, extra: Partial<RelectureMemorisee>) {
  const carte = carteDe(ids);
  const plan = planResumeDeNiveau(carte, carte.niveaux[0]!);
  const v = validerReponse({ lisible: true, pieces: [
    { piece_id: plan.pieces[0]!.id, verdict: 'surface_a_corriger', valeur_vue: '24,70', texte_lu: 'Séjour 24,70 m²', justification: 'Étiquette au centre.' },
    { piece_id: plan.pieces[1]!.id, verdict: 'contour_douteux', valeur_vue: null, texte_lu: null, justification: 'La cloison de droite est décalée.' },
  ] }, plan);
  if (!v.ok) throw new Error(v.erreur);
  const lignes = v.relecture.pieces;
  ecrireMemoire(globalThis.localStorage as Storage, cleMemoire(appelId, 'p1'), { page: 2, relecture: v.relecture, cout: { jetons: 1, jetonsReserves: 3, eurHT: 0.1 }, decisions: { [lignes[0]!.id]: 'accepte', [lignes[1]!.id]: 'refuse' }, envoye: false, ...extra });
  return carte;
}
const rendre = (carte: ReturnType<typeof carteDe>, appelId: string) => renderToStaticMarkup(createElement(RelecturePlan, { carte, niveau: carte.niveaux[0]!, indexNiveau: 0, source: source(appelId), envoyer: () => undefined }));

test('corrections acceptées : bouton d’enregistrement dans le projet (une seule correction acceptée) et message toujours possible', () => {
  const carte = memoriser('b1', true, {});
  const html = rendre(carte, 'b1');
  na.match(html, /<button[^>]*>Enregistrer les corrections validées dans le projet \(1\)<\/button>/);
  na.ok(!/<button[^>]*disabled=""[^>]*>Enregistrer les corrections/.test(html));
  na.match(html, /Envoyer les corrections validées \(1\)/);
});

test('corrections enregistrées : version dite, bouton et décisions verrouillés', () => {
  const carte = memoriser('b2', true, { application: { enregistre: true, versionN: 4, appliquees: 1, refusees: [], message: '1 correction enregistrée dans la version 4 du projet (les versions précédentes restent).', date: '2026-12-03T10:30:00Z' } });
  const html = rendre(carte, 'b2');
  na.match(html, /1 correction enregistrée dans la version 4 du projet/);
  na.match(html, /<button[^>]*disabled=""[^>]*>Corrections enregistrées dans le projet<\/button>/);
  na.equal((html.match(/<button[^>]*disabled=""[^>]*>Accepter</g) ?? []).length, 2);
});

test('relecture retrouvée sans débit ; carte ancienne : enregistrement impossible, dit', () => {
  const html = rendre(memoriser('b3', true, { dejaRelue: true }), 'b3');
  na.match(html, /retrouvée sans nouveau débit/);
  const ancienne = rendre(memoriser('b4', false, {}), 'b4');
  na.ok(!ancienne.includes('Enregistrer les corrections validées dans le projet'));
  na.match(ancienne, /ne peuvent pas être enregistrées dans le projet/);
});
