// src/spaces/copilot/rendu/composants/RelecturePlan16.test.ts
// LECTURE-PLANS-16 — rendu du composant (serveur React, sans réseau) : contrôles de la page affichés avec le texte lu,
// alertes du code marquées « À vérifier » ; relecture antérieure sans contrôles : rien de plus ; relecture par tuiles
// (fusion) : nombre de tuiles et pièces écartées dits. Données FICTIVES.
// VM Linux : ESBUILD_MODULE=<esbuild Linux>/lib/main.js node --import ./scripts/crochets-tests.mjs --test <ce fichier>
import { test } from 'node:test';
import * as na from 'node:assert/strict';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { RelecturePlan } from './RelecturePlan.tsx';
import { validerCartePlan } from '../cartePlan.ts';
import { cleMemoire, ecrireMemoire, planResumeDeNiveau, type RelectureValidee, type SourceRelecture } from '../relecturePlan.ts';
import { validerReponse } from '../../../../../supabase/functions/_shared/plans/relecture.ts';

const carte = validerCartePlan({
  statut: 'partiel', fichier: 'planche.pdf', resume: 'Plan fictif', echelle: null, nombreNiveaux: 1,
  niveaux: [{ id: 'n0', libelle: 'Rez-de-chaussée', murs: 8, ouvertures: 3, pieces: [
    { id: 'n0/piece-1', nom: 'Séjour', surface: 24.1, nature: 'lu', isolee: true },
    { id: 'n0/piece-2', nom: 'Chambre', surface: 11.2, nature: 'mesure', isolee: true },
  ] }],
  incertitudes: [], questions: [],
})!;
const stock = new Map<string, string>();
(globalThis as { localStorage?: unknown }).localStorage = { getItem: (k: string) => stock.get(k) ?? null, setItem: (k: string, v: string) => { stock.set(k, v); } };
const UID = '0a0a0a0a-0000-4000-8000-000000000001';
const source = (appelId: string): SourceRelecture => ({ appelId, chemin: `${UID}/c/20261209-100000-planche.pdf`, type: 'pdf', recent: false });
const plan = planResumeDeNiveau(carte, carte.niveaux[0]!);
const rendre = (appelId: string, r: RelectureValidee) => {
  ecrireMemoire(globalThis.localStorage as Storage, cleMemoire(appelId, 'n0'), { page: 1, relecture: r, cout: { jetons: 1, jetonsReserves: 3, eurHT: 0.1 }, decisions: {}, envoye: false });
  return renderToStaticMarkup(createElement(RelecturePlan, { carte, niveau: carte.niveaux[0]!, indexNiveau: 0, source: source(appelId) }));
};

test('contrôles affichés : type de feuille, niveau, cotes, alertes du code « À vérifier »', () => {
  const v = validerReponse({ lisible: true, pieces: [], controles: {
    type_feuille: { type: 'coupe', texte_lu: 'COUPE AA', justification: null },
    niveaux: [{ nom: 'R+1', texte_lu: 'R+1' }],
    cotes: { presentes: true, exemple_lu: '2,70', justification: null },
    ouvertures_douteuses: [],
  } }, plan);
  if (!v.ok) throw new Error(v.erreur);
  const html = rendre('c1', v.relecture);
  na.match(html, /aria-label="Contrôles de la page"/);
  na.match(html, /Type de feuille : coupe — écrit : « COUPE AA »/);
  na.match(html, /Cotes : présentes \(par exemple « 2,70 »\)/);
  na.match(html, /<strong>À vérifier :<\/strong> La relecture voit une feuille de type « coupe »/);
  na.match(html, /<strong>À vérifier :<\/strong> Niveau écrit sur la page : « R\+1 »/);
  na.match(html, /<strong>À vérifier :<\/strong> Des cotes sont écrites/);
});

test('relecture antérieure sans contrôles : aucun bloc de contrôles ; fusion de tuiles : tuiles et pièces écartées dites', () => {
  const v = validerReponse({ lisible: true, pieces: [] }, plan);
  if (!v.ok) throw new Error(v.erreur);
  const html = rendre('c2', v.relecture);
  na.doesNotMatch(html, /Contrôles de la page/);
  const t = rendre('c3', { ...v.relecture, tuiles: { indices: [0, 1, 2, 3], total: 4, pxParMm: 4, lot: 1, lots: 1 }, conflits: ['n0/piece-2'] });
  na.match(t, /Relecture par tuiles : 4 tuile\(s\) sur 4 à 4 px\/mm\. 1 pièce\(s\) écartée\(s\) : les tuiles se contredisent\./);
});
