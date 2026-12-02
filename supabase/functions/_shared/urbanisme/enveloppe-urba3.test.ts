// supabase/functions/_shared/urbanisme/enveloppe-urba3.test.ts — URBA-3 : enveloppe sur le contour RÉEL (concave)
// d'Ascain AP 350 ; prospect « (H - 3) » ; recul selon la largeur de la voie ; hauteur au plan.
import * as na from 'node:assert/strict';
import { anneauMetres, calculerEnveloppe, estConvexe, reculVoieSelonLargeur, retraitParAretes, zoneParEchantillonnage, type Geometrie } from './enveloppe.ts';
import { extraireRegles } from './regles.ts';
import { pagesAscainUC, rectangle } from './fixtures/jeux.ts';
import { CONTOUR_ASCAIN_AP350 } from './fixtures/reel-urba3-20261202.ts';

const geo = CONTOUR_ASCAIN_AP350 as unknown as Geometrie;
const reglesAscain = () => extraireRegles({ pages: pagesAscainUC(), zone: 'UC', document: { libelle: 'PLU Ascain', url: null } }).regles;

Deno.test('terrain concave réel : demi-plans → 0 m², échantillonnage → surface vraie (623 m² avec 10 / 5 / 3 m, vérifié à la main)', () => {
  const a = anneauMetres(geo)!;
  na.equal(estConvexe(a), false); na.equal(estConvexe(anneauMetres(rectangle(43.35, -1.62, 40, 30))!), true);
  const d = a.map((_, i) => ([3, 4, 5, 6].includes(i) ? 10 : i === 9 ? 5 : 3));
  na.deepEqual(retraitParAretes(a, d), []);                              // le défaut constaté au rejeu réel
  const z = zoneParEchantillonnage(a, d);
  na.ok(Math.abs(z.aire - 623) < 10, `aire ${z.aire}`);               // contrôle indépendant (Python, grille 0,2 m) : 623 m²
  na.ok(Math.abs(zoneParEchantillonnage(a, a.map((_, i) => ([3, 4, 5, 6].includes(i) ? 10 : i === 9 ? 5 : 4))).aire - 499) < 10);
});

Deno.test('recul selon la largeur : ≤ 10 m entre alignements → 5 m ; non tranché → 10 m par prudence (dit)', () => {
  const r = reglesAscain().find((x) => x.cle === 'recul_voie_m');
  na.equal(reculVoieSelonLargeur(r, { largeur_chaussee_m: 4, largeur_alignements_m: 4.4 })?.valeur, 5);
  na.equal(reculVoieSelonLargeur(r, { largeur_chaussee_m: 12, largeur_alignements_m: 14 })?.valeur, 10);
  const x = reculVoieSelonLargeur(r, { largeur_chaussee_m: 5, largeur_alignements_m: 11.4 })!;
  na.equal(x.valeur, 10); na.match(x.note, /non tranché.*prudence/);
});

Deno.test('prospect (H - 3) mini 3 m : deux lectures calculées, la plus grande SDP retenue, l’autre écrite ; jamais « conforme »', () => {
  // Façades réelles (voirie identifiée au rejeu du 02/12/2026) : Rue Burdin Bidea (arêtes 3 à 6), Chemin d'Izotzagerria (9).
  const f = (arete: number, voie: string, chaussee: number, alignements: number) => ({ arete, longueur_m: 5, voie, nature: 'Route à 1 chaussée', largeur_chaussee_m: chaussee, distance_axe_m: 5, largeur_alignements_m: alignements, methode_largeur: 'alignement_oppose_cadastre' as const, largeur_retenue_m: alignements });
  const voirie = { statut: 'identifiee' as const, facades: [3, 4, 5, 6].map((k) => f(k, 'Rue Burdin Bidea', 5, 11.4)).concat([f(9, "Chemin d' Izotzagerria", 4, 4.4)]), principale: 3, hypotheses: [], source: 'BD TOPO' };
  const e = calculerEnveloppe({ regles: reglesAscain(), surface_m2: 1487, geometrie: geo, voirie: voirie as never });
  na.equal(e.emprise_max_m2, 595); na.match(e.emprise_limitante!, /Emprise au sol 40/);   // était 0 m² au rejeu réel
  na.equal(e.hauteur_max_m, 6); na.equal(e.niveaux, 2); na.equal(e.surface_plancher_brute_m2, 1190);
  na.ok(e.emprise_candidats.some((c) => /10 m sur Rue Burdin Bidea, 5 m sur Chemin/.test(c.regle) && Math.abs(c.valeur - 623) < 10));
  na.ok(e.hypotheses.some((h) => /Terrain concave/.test(h)));
  na.ok(e.explications.some((x) => /autre lecture possible/.test(x)));
  na.ok(e.manquants.some((m) => /limite séparative admise/.test(m)));
  na.ok([...e.explications, ...e.hypotheses].every((x) => !/conforme/i.test(x)));
});

Deno.test('hauteur reportée au plan sans valeur et règle écrite non univoque : aucune hauteur calculée', () => {
  const regles = reglesAscain().map((r) => (r.cle === 'hauteur_max_m' ? { ...r, statut: 'ambigue' as const, valeur: null } : r));
  const e = calculerEnveloppe({ regles, surface_m2: 1200, geometrie: rectangle(43.35, -1.62, 40, 30), hauteurAuPlan: 'Hauteur plafond' });
  na.equal(e.hauteur_max_m, null); na.ok(e.manquants.some((m) => /Hauteur plafond/.test(m)));
});
