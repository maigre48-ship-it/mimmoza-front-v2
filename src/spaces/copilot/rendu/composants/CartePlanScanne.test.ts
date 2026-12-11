// src/spaces/copilot/rendu/composants/CartePlanScanne.test.ts
// LECTURE-SITE-2 — rendu de la carte du chat pour un plan SCANNÉ non lu en ligne (paquet LECTURE-PLANS-24) : titre
// « Plan non exploitable », motif « Plan scanné : lecture complète dans le Studio ou par le service moteur. » affiché
// (résumé et incertitude bloquante), aucun aperçu, aucune relecture. Carte FICTIVE de la forme rendue par import-plans-v1
// (voir supabase/functions/import-plans-v1/tests/lecture-site-2.test.ts, qui la produit avec le vrai paquet).
// VM Linux : ESBUILD_MODULE=<esbuild Linux>/lib/main.js node --import ./scripts/crochets-tests.mjs --test <ce fichier>
import { test } from 'node:test';
import * as na from 'node:assert/strict';
import { register } from 'node:module';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { validerCartePlan } from '../cartePlan.ts';

// Le composant importe '../rendu.css' et '@shared/…' (Vite) : pour ce test seulement, la feuille de style devient un module
// vide et l'alias @shared/ pointe sur supabase/functions/_shared/ (comme vite.config.ts et tsconfig.app.json).
const SHARED = new URL('../../../../../supabase/functions/_shared/', import.meta.url).href;
register('data:text/javascript,' + encodeURIComponent(
  `export async function resolve(s, c, n) { return s.startsWith("@shared/") ? { url: ${JSON.stringify(SHARED)} + s.slice(8) + ".ts", shortCircuit: true } : n(s, c); }\n`
  + 'export async function load(u, c, n) { return u.endsWith(".css") ? { format: "module", source: "", shortCircuit: true } : n(u, c); }'));
const { CartesPlan } = await import('./CartePlanReconnu.tsx');

const MOTIF = 'Plan scanné : lecture complète dans le Studio ou par le service moteur. Si le plan existe en DXF ou en PDF issu du logiciel, déposez-le : il est lu tout de suite.';

test('carte d’un plan scanné non lu : motif affiché, ni aperçu ni relecture', () => {
  const carte = validerCartePlan({
    statut: 'non-exploitable', fichier: 'scan-rdc.pdf', resume: `Plan « scan-rdc.pdf » non lu : ${MOTIF}`, echelle: null, nombreNiveaux: null,
    niveaux: [], incertitudes: [{ gravite: 'bloquante', message: MOTIF }], questions: [],
  });
  na.ok(carte);
  const html = renderToStaticMarkup(createElement(CartesPlan, { cartes: [carte!], sources: [{ appelId: 'a1', chemin: 'u/c/20261211-090000-scan-rdc.pdf', type: 'pdf', recent: false }] }));
  na.match(html, /Plan non exploitable — scan-rdc\.pdf/);
  na.ok(html.includes('Plan scanné : lecture complète dans le Studio ou par le service moteur.'), html.slice(0, 400));
  na.match(html, /mzr-plan-incertitude--bloquante/);
  na.doesNotMatch(html, /mzr-plan-pieces|Aperçu du plan|<img /);
});
