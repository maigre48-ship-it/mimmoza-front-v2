// src/spaces/copilot/rendu/composants/RelecturePlan.test.ts
// RELECTURE-PLANS-1 — rendu du composant de revue (serveur React, sans réseau ni navigateur) : relecture mémorisée →
// coût en jetons, propositions avec « Accepter » / « Refuser », bouton d'envoi désactivé tant que rien n'est accepté ;
// sans relecture et sans récence : bouton « Faire relire ce plan » (aucun lancement automatique). Données FICTIVES.
// VM Linux : ESBUILD_MODULE=<esbuild Linux>/lib/main.js node --import ./scripts/crochets-tests.mjs --test <ce fichier>
import { test } from 'node:test';
import * as na from 'node:assert/strict';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { RelecturePlan } from './RelecturePlan.tsx';
import { validerCartePlan } from '../cartePlan.ts';
import { cleMemoire, ecrireMemoire, planResumeDeNiveau, type SourceRelecture } from '../relecturePlan.ts';
import { validerReponse } from '../../../../../supabase/functions/_shared/plans/relecture.ts';

const carte = validerCartePlan({
  statut: 'partiel', fichier: 'rdc.pdf', resume: 'Plan fictif', echelle: null, nombreNiveaux: 1,
  niveaux: [{ id: 'n0', libelle: 'Rez-de-chaussée', murs: 8, ouvertures: 3, pieces: [{ nom: 'Séjour', surface: 24.1, nature: 'lu', isolee: true }, { nom: 'Chambre', surface: 11.2, nature: 'mesure', isolee: true }] }],
  incertitudes: [], questions: [],
})!;
const niveau = carte.niveaux[0];
const stock = new Map<string, string>();
(globalThis as { localStorage?: unknown }).localStorage = { getItem: (k: string) => stock.get(k) ?? null, setItem: (k: string, v: string) => { stock.set(k, v); } };
const rendre = (source: SourceRelecture) => renderToStaticMarkup(createElement(RelecturePlan, { carte, niveau, indexNiveau: 0, source, envoyer: () => undefined }));

test('relecture mémorisée : coût, propositions à valider, envoi désactivé sans acceptation', () => {
  const v = validerReponse({ lisible: true, pieces: [
    { piece_id: 'p1', verdict: 'surface_a_corriger', valeur_vue: '24,70', texte_lu: 'Séjour 24,70 m²', justification: 'Étiquette au centre.' },
    { piece_id: 'p2', verdict: 'ok', valeur_vue: null, texte_lu: null, justification: 'Concorde.' },
  ] }, planResumeDeNiveau(carte, niveau));
  if (!v.ok) throw new Error(v.erreur);
  ecrireMemoire(globalThis.localStorage as Storage, cleMemoire('a1', 'n0'), { page: 1, relecture: v.relecture, cout: { jetons: 1, jetonsReserves: 3, eurHT: 0.1 }, decisions: {}, envoye: false });
  const html = rendre({ appelId: 'a1', chemin: 'u/c/20261203-100000-rdc.pdf', type: 'pdf', recent: true });
  na.match(html, /Relecture : 1 jeton \(0,10 € HT\)/);
  na.match(html, /2 jeton\(s\) réservé\(s\) rendu\(s\)/);
  na.match(html, /Surface à corriger/);
  na.match(html, /Séjour → surface 24,7 m²/);
  na.match(html, /1 pièce\(s\) conforme\(s\)/);
  na.equal((html.match(/>Accepter</g) ?? []).length, 1);
  na.equal((html.match(/>Refuser</g) ?? []).length, 1);
  na.match(html, /<button[^>]*disabled=""[^>]*>Envoyer les corrections validées \(0\)/);
});

test('sans relecture mémorisée et plan ancien : bouton, rien de lancé', () => {
  const html = rendre({ appelId: 'a2', chemin: 'u/c/20261203-100000-rdc.pdf', type: 'pdf', recent: false });
  na.match(html, /Faire relire ce plan/);
  na.ok(!html.includes('Accepter'));
});
