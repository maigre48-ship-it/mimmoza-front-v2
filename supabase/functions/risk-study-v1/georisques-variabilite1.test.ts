// supabase/functions/risk-study-v1/georisques-variabilite1.test.ts — GEORISQUES-VARIABILITE-1 (10/12/2026).
// Constat en production, même question « Quels sont les risques au 29 avenue Georges Mandel, 75016 Paris ? »
// (75116000DT0032), sorties conservées dans copilot_tool_calls :
//   · 09/12 11:30Z et 17:00Z : commune_insee 75116, séisme zone 1, radon classe 1, 7 critères sur 9 ; le signal
//     « R111.3 - Anciennes carrières » venait de get_ppr_detail (appelé par le modèle).
//   · 10/12 10:43Z : « [Commune] geo.api INSEE 75116 injoignable, tentative reverse » (get_risks_georisques 4 197 ms
//     au lieu de 1 151–1 470 ms) → le reverse geo.api rend la COMMUNE 75056 → radon?code_insee=75056 et
//     zonage_sismique?code_insee=75056 vides → séisme et radon « non disponibles », 5 critères sur 9 ; get_ppr_detail
//     non appelé → plus aucune mention des anciennes carrières, alors que risk-study avait interrogé le PPRN AU POINT
//     (réponse : « R111.3 - Anciennes carrières ») et n'en gardait que le drapeau PPRI.
// Réponses Géorisques RÉELLES du 04/12 : ../_shared/georisques/fixtures/reel-risques4-20261204.ts.
// Node : node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --test <ce fichier>
import * as na from 'node:assert/strict';
import { codesInseeGeorisques, premierCodeNonVide } from '../_shared/georisques/insee.ts';
import { communeRetenue, insightsPprAuPoint, listeV1, pprAuPoint, pprDepuisGaspar, ppriAuPoint } from './georisques.ts';
import * as R from '../_shared/georisques/fixtures/reel-risques4-20261204.ts';

const REPONSES: Record<string, unknown> = {
  'radon:75116': R.RADON_75116, 'radon:75056': R.RADON_75056,
  'zonage_sismique:75116': R.SISMIQUE_75116, 'zonage_sismique:75056': R.SISMIQUE_75056,
};
const geo = (chemin: string) => async (code: string) => REPONSES[`${chemin}:${code}`];
const nonVide = (j: unknown) => listeV1(j).length > 0;
const REVERSE_PARIS = { code_insee: '75056', nom: 'Paris', departement: '75', region: 'Île-de-France', population: 2100000 };
const PAR_INSEE_75116 = { code_insee: '75116', nom: 'Paris 16e Arrondissement', departement: '75', region: 'Île-de-France', population: 160000 };

Deno.test('GEORISQUES-VARIABILITE-1 — geo.api INSEE muet : le code du payload (arrondissement) n’est JAMAIS remplacé par le reverse', async () => {
  // AVANT (resolveCommune) : geo.api INSEE KO → `return communeByLatLon` → 75056 → radon et séisme vides.
  const avant = REVERSE_PARIS.code_insee;
  const radonAvant = await premierCodeNonVide(codesInseeGeorisques(avant, 'radon'), geo('radon'), nonVide, () => true);
  const seismeAvant = await premierCodeNonVide(codesInseeGeorisques(avant, 'sismique'), geo('zonage_sismique'), nonVide, () => true);
  na.equal(listeV1(radonAvant.resultat).length, 0); na.equal(listeV1(seismeAvant.resultat).length, 0);

  // APRÈS : le code transmis (75116) est conservé ; le reverse n'enrichit que le nom et la région.
  const c = communeRetenue('75116', null, REVERSE_PARIS)!;
  na.equal(c.code_insee, '75116'); na.equal(c.departement, '75'); na.equal(c.region, 'Île-de-France');
  na.match(c.nom, /Paris/); na.match(c.nom, /75116/);
  const radon = await premierCodeNonVide(codesInseeGeorisques(c.code_insee, 'radon'), geo('radon'), nonVide, () => true);
  const seisme = await premierCodeNonVide(codesInseeGeorisques(c.code_insee, 'sismique'), geo('zonage_sismique'), nonVide, () => true);
  na.equal((listeV1(radon.resultat)[0] as { classe_potentiel: string }).classe_potentiel, '1');
  na.equal((listeV1(seisme.resultat)[0] as { code_zone: string }).code_zone, '1');

  // geo.api INSEE répond : inchangé. Reverse muet : commune minimale sur le code transmis. Sans code : le reverse.
  na.deepEqual(communeRetenue('75116', PAR_INSEE_75116, REVERSE_PARIS), PAR_INSEE_75116);
  na.equal(communeRetenue('75116', null, null)!.code_insee, '75116');
  na.equal(communeRetenue('75116', null, null)!.nom, '75116');
  na.deepEqual(communeRetenue(undefined, null, REVERSE_PARIS), REVERSE_PARIS);
  na.equal(communeRetenue(undefined, null, null), null);
  // Reverse dans la même commune : son nom ; dans une AUTRE commune : le code transmis reste, nom non emprunté.
  na.equal(communeRetenue('64065', null, { ...REVERSE_PARIS, code_insee: '64065', nom: 'Ascain', departement: '64' })!.nom, 'Ascain');
  const autre = communeRetenue('64065', null, REVERSE_PARIS)!;
  na.equal(autre.code_insee, '64065'); na.equal(autre.nom, '64065'); na.equal(autre.departement, '64');
});

Deno.test('GEORISQUES-VARIABILITE-1 — PPR retournés AU POINT : « Anciennes carrières » n’est plus jeté (seul le PPRI était lu)', () => {
  const auPoint = pprAuPoint(R.PPRN_POINT_PARIS_MANDEL)!;
  na.equal(ppriAuPoint(R.PPRN_POINT_PARIS_MANDEL), false); // comportement RISQUES-4 inchangé
  na.equal(auPoint.length, 1);
  na.equal(auPoint[0].id_gaspar, '75DGPR19880002'); na.equal(auPoint[0].libelle, 'R111.3 - Anciennes carrières');
  na.equal(auPoint[0].modele, 'PPRN-Mvt'); na.equal(auPoint[0].inondation, false);
  na.equal(pprAuPoint(null), null);
  na.deepEqual(pprAuPoint({ totalElements: 0, content: [] }), []);

  const ppr = pprDepuisGaspar([{ famille: 'pprn', json: R.PPRN_75056 }]).liste;
  const ins = insightsPprAuPoint({ auPoint, pprCommune: ppr, pointTeste: true, pointSurParcelle: true });
  na.equal(ins.length, 1);
  na.equal(ins[0].type, 'warning');
  na.match(ins[0].message, /R111\.3 - Anciennes carrières/);
  na.match(ins[0].message, /périmètre numérisé/);
  na.match(ins[0].message, /Mouvement de terrain|PPRN-Mvt/);
  na.match(ins[0].message, /zone réglementaire/);
  na.doesNotMatch(ins[0].message, /formellement|entièrement|la parcelle est dans/i);
  // Les PPR de la commune NON retournés au point sont nommés (gypse), jamais présentés comme exclus.
  na.match(ins[0].message, /Dissolution de gypse/);
  na.doesNotMatch(ins[0].message, /hors (du )?PPR|hors zone/i);
});

Deno.test('GEORISQUES-VARIABILITE-1 — recherche au point muette : « non disponible », les PPR connus restent nommés', () => {
  const ppr = pprDepuisGaspar([{ famille: 'pprn', json: R.PPRN_75056 }]).liste;
  const ins = insightsPprAuPoint({ auPoint: null, pprCommune: ppr, pointTeste: true, pointSurParcelle: true });
  na.equal(ins.length, 1);
  na.match(ins[0].message, /non disponible/);
  for (const n of ['Dissolution de gypse', 'Anciennes carrières', 'PPRi de Paris']) na.match(ins[0].message, new RegExp(n));
  na.doesNotMatch(ins[0].message, /aucun PPR|hors zone/i);
  // Point non testé (pas de coordonnées) ou centre de commune : aucune phrase « au point ».
  na.deepEqual(insightsPprAuPoint({ auPoint: null, pprCommune: ppr, pointTeste: false, pointSurParcelle: false }), []);
  na.deepEqual(insightsPprAuPoint({ auPoint: pprAuPoint(R.PPRN_POINT_PARIS_MANDEL), pprCommune: ppr, pointTeste: true, pointSurParcelle: false }), []);
  // Aucun PPR sur la commune, recherche muette : rien à ajouter. PPRI seul au point : déjà dit par l'insight PPRI.
  na.deepEqual(insightsPprAuPoint({ auPoint: null, pprCommune: [], pointTeste: true, pointSurParcelle: true }), []);
  na.deepEqual(insightsPprAuPoint({ auPoint: [{ id_gaspar: '75DGPR20130001', libelle: 'PPRi de Paris - Révision', modele: 'PPRN-I', inondation: true }], pprCommune: ppr, pointTeste: true, pointSurParcelle: true }), []);
});

Deno.test('GEORISQUES-VARIABILITE-1 — branchements dans risk-study-v1 (index.ts)', () => {
  const src = Deno.readTextFileSync(new URL('./index.ts', import.meta.url));
  const rc = src.slice(src.indexOf('async function resolveCommune('), src.indexOf('// GEORISQUES API CALLS'));
  na.match(rc, /communeRetenue\(/);
  // AVANT : `if (communeByLatLon) return communeByLatLon;` (le reverse remplaçait l'arrondissement par la commune).
  na.doesNotMatch(rc, /if \(communeByLatLon\) return communeByLatLon;/);
  na.match(src, /insightsPprAuPoint\(\{/);
  na.match(src, /ppr_au_point:/);
  // Le décompte des PPR nomme les plans (jamais un simple « 3 PPR »).
  na.match(src, /Plan\(s\) de Prévention des Risques applicable\(s\) sur la commune : \$\{/);
});
