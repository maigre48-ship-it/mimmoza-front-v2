// supabase/functions/_shared/urbanisme/regles-urba3.test.ts — URBA-3 : extraction sur EXTRAITS RÉELS (collecte du
// 02/12/2026, voir fixtures/reel-urba3-20261202.ts) des trois règlements que le rejeu réel lisait mal.
import * as na from 'node:assert/strict';
import { extraireRegles } from './regles.ts';
import { PAGES_LYON_UPR1, PAGES_PARIS_UG, PAGES_SAINT_CLOUD_UA } from './fixtures/reel-urba3-20261202.ts';

const pages = (r: Record<number, string>) => Object.entries(r).map(([p, texte]) => ({ page: Number(p), texte }));
const doc = { libelle: 'règlement (extraits réels)', url: null };

Deno.test('Saint-Cloud UA (PLU 2012, « Art. UA 9. ») : articles repérés, valeurs du PDF, largeur de voie jamais prise pour une hauteur', () => {
  const r = extraireRegles({ pages: pages(PAGES_SAINT_CLOUD_UA), zone: 'UA', document: doc });
  const v = (c: string) => r.regles.find((x) => x.cle === c);
  na.equal(v('emprise_sol_max_pct')?.valeur, 65); na.equal(v('emprise_sol_max_pct')?.citation.page, 21);
  na.equal(v('hauteur_max_m')?.valeur, 17); na.equal(v('hauteur_max_m')?.mesure, 'point le plus haut');
  na.ok(!v('hauteur_max_m')!.valeurs.some((x) => x.valeur === 10), '« voies dont la largeur est supérieure à 10 mètres » n’est pas une hauteur');
  na.equal(v('niveaux_max')?.valeur, 5);
  na.equal(v('recul_voie_m')?.valeur, 0); na.equal(v('recul_voie_m')?.statut, 'a_verifier'); // « limites figurées au plan »
  na.ok(!v('recul_voie_m')!.valeurs.some((x) => x.valeur === 2 || x.valeur === 3), 'retrait des étages et pan coupé exclus');
  const l = v('recul_limites_m')!;
  na.equal(l.statut, 'ambigue'); na.deepEqual([...new Set(l.valeurs.map((x) => x.valeur))].sort(), [3, 6]); na.equal(l.formule, '(H - 3)');
  na.ok(!l.valeurs.some((x) => x.valeur === 2), '« recul d’au moins 2 m » des constructions existantes = exception');
  na.equal(v('pleine_terre_min_pct')?.valeur, 20); na.equal(v('stationnement_par_logement')?.valeur, 1);
});

Deno.test('Lyon UPr1 (PLU-H, sections « 2.5 - Hauteur… ») : limite de référence, ordre continu, hauteur au plan, exceptions écartées', () => {
  const r = extraireRegles({ pages: pages(PAGES_LYON_UPR1), zone: 'UPr1', document: doc });
  const v = (c: string) => r.regles.find((x) => x.cle === c);
  na.equal(v('recul_voie_m')?.valeur, 0); na.equal(v('recul_voie_m')?.citation.page, 405);
  na.equal(v('recul_limites_m')?.valeur, 0); na.match(v('recul_limites_m')!.mesure!, /ordre continu/);
  na.ok(!v('hauteur_max_m'), 'hauteur fixée au document graphique : aucune valeur inventée (ni les 20 m des sections de pente)');
  na.ok(r.non_resolues.some((n) => n.sujet === 'Hauteur maximale' && /document graphique/.test(n.raison) && n.page === 411));
  na.ok(!v('emprise_sol_max_pct'));
});

Deno.test('Paris UG (PLU bioclimatique, « UG.3.1.1 … ») : implantation à la limite de la voie (à vérifier : filet au plan), clôtures écartées', () => {
  const r = extraireRegles({ pages: pages(PAGES_PARIS_UG), zone: 'UG', document: doc });
  const v = (c: string) => r.regles.find((x) => x.cle === c);
  na.equal(v('recul_voie_m')?.valeur, 0); na.equal(v('recul_voie_m')?.statut, 'a_verifier'); na.equal(v('recul_voie_m')?.citation.page, 61);
  na.ok(v('recul_limites_m')!.valeurs.some((x) => x.valeur === 0 && x.mesure === 'en limite séparative'));
  const h = v('hauteur_max_m')!;
  na.deepEqual(h.valeurs.map((x) => x.valeur), [15]); na.equal(h.valeurs[0].bande, 'secondaire'); // « au-delà de la bande de constructibilité principale »
});
