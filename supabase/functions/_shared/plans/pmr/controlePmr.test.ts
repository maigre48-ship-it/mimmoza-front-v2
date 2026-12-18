// supabase/functions/_shared/plans/pmr/controlePmr.test.ts — M10-M19-PERMIS-1 : contrôle PMR indicatif des plans de
// principe. Fixtures SYNTHÉTIQUES (rectangles posés à la main, et la proposition d'essai des tests de mission-plans-v1).
// Node : node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --import ./scripts/crochets-tests.mjs --test <ce fichier>
import assert from 'node:assert/strict';
import test from 'node:test';
import { chambreAccueilleLitEtCercle, controlerPmr, cotesRectangle, diametreInscrit, logementDe, RESERVE_PMR, type EntreeControlePmr } from './controlePmr.ts';
import { lirePropositionMission } from '../../../../../src/lib/maquette3d/convergence.ts';
import { dossierDepuisProposition } from '../../../../../src/lib/maquette3d-bim/dossierProposition.ts';
import { propositionEssai } from '../../permis/__fixtures__/propositionEssai.ts';

type Pt = readonly [number, number];
const rect = (x0: number, y0: number, x1: number, y1: number): Pt[] => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];

/** Petit immeuble synthétique : une cage commune (3 m) et un T2 par niveau, `n` niveaux. */
function immeuble(o: { niveaux?: number; porteLogement?: number; largeurSde?: number; gaine?: boolean; marches?: number; volee?: number } = {}): EntreeControlePmr['maquette'] {
  const n = o.niveaux ?? 2;
  const niveaux = Array.from({ length: n }, (_, i) => ({ niveau: i, libelle: i ? `R+${i}` : 'Rez-de-chaussée', altitude_m: i * 2.7, hauteur_m: 2.5 }));
  const pieces = niveaux.flatMap(({ niveau }) => [
    { id: `c${niveau}`, titre: niveau ? 'Palier commun · bâtiment A' : 'Hall d’entrée commun · bâtiment A', fonction: niveau ? 'palier commun' : 'hall commun', niveau, surface_m2: 33, polygone_m: rect(0, 0, 2.8, 11.7) },
    { id: `s${niveau}`, titre: `Séjour · A0${niveau + 1} (T2)`, fonction: 'séjour', niveau, surface_m2: 26, polygone_m: rect(3, 0, 9, 4.3) },
    { id: `e${niveau}`, titre: `Salle d'eau · A0${niveau + 1} (T2)`, fonction: "salle d'eau", niveau, surface_m2: 4, polygone_m: rect(9 - (o.largeurSde ?? 2.2), 4.4, 9, 6.3) },
    { id: `k${niveau}`, titre: `Cuisine · A0${niveau + 1} (T2)`, fonction: 'cuisine', niveau, surface_m2: 8, polygone_m: rect(3, 4.4, 6.7, 6.3) },
    { id: `d${niveau}`, titre: `Entrée / dégagement · A0${niveau + 1} (T2)`, fonction: 'entrée / dégagement', niveau, surface_m2: 6, polygone_m: rect(3, 6.4, 9, 7.5) },
    { id: `h${niveau}`, titre: `Chambre · A0${niveau + 1} (T2)`, fonction: 'chambre', niveau, surface_m2: 24, polygone_m: rect(3, 7.6, 9, 11.7) },
  ]);
  const ouvertures = niveaux.flatMap(({ niveau }) => [
    ...(niveau === 0 ? [{ niveau, type: 'porte' as const, a: [0.7, -0.05] as Pt, b: [2.1, -0.05] as Pt }] : []),
    { niveau, type: 'porte' as const, a: [2.9, 6.5] as Pt, b: [2.9, 6.5 + (o.porteLogement ?? 0.9)] as Pt },
    { niveau, type: 'porte' as const, a: [5, 7.55] as Pt, b: [5.8, 7.55] as Pt },
  ]);
  const longueur = o.volee ?? 4.48, marches = o.marches ?? 16;
  const escaliers = niveaux.slice(0, -1).map(({ niveau }) => ({ niveau, polygone_m: rect(0.8, 7, 2, 7 + longueur), montee: [0, -1] as Pt, forme: 'droit' as const, largeur_m: 1.2, marches }));
  return { niveaux, pieces, ouvertures, escaliers, ...(o.gaine ? { gaines: [{ niveau: 0, polygone_m: rect(0.2, 0.5, 1.6, 2) }] } : {}) };
}
const statut = (e: EntreeControlePmr['maquette'], id: string) => controlerPmr({ maquette: e }).points.find((p) => p.id === id);

test('géométrie : rectangle, cercle inscrit dans la pièce vide, lecture du logement dans le titre', () => {
  assert.deepEqual(cotesRectangle(rect(0, 0, 2.2, 1.9)), { l: 1.9, L: 2.2 });
  assert.equal(cotesRectangle([[0, 0], [1, 0], [0, 1]]), null);
  assert.ok(Math.abs(diametreInscrit(rect(0, 0, 2.2, 1.9)) - 1.9) <= 0.06);
  assert.deepEqual(logementDe({ titre: 'Séjour · A01 (T4)' }), { id: 'A01', typo: 'T4' });
  assert.equal(logementDe({ titre: 'Hall d’entrée commun · bâtiment A' }), null);
  // À VALIDER PAR ALBÉ (PMR-ARTICLES-1) : l'art. 13 exige un passage sur les DEUX grands côtés du lit (0,90 m, et 1,20 m
  // au pied, ou l'inverse) ; 2,75 m de large ne loge plus 0,90 + 1,40 + 0,90 = 3,20 m.
  assert.equal(chambreAccueilleLitEtCercle(2.75, 4.2), false);
  assert.equal(chambreAccueilleLitEtCercle(2.2, 2.8), false);
});

test('immeuble conforme sur ce qui se mesure : chaque point a sa valeur mesurée, réserve portée, aucun verdict global', () => {
  const c = controlerPmr({ maquette: immeuble() });
  assert.equal(c.reserve, RESERVE_PMR);
  assert.match(RESERVE_PMR, /contrôleur technique ou un architecte/);
  assert.ok(!('conforme' in c) && !('verdict' in c), 'jamais de « conforme » global');
  for (const p of c.points) { assert.ok(p.mesure.length > 5, p.id); assert.match(p.article, /arrêté du 24 décembre 2015|CCH/); }
  const s = Object.fromEntries(c.points.map((p) => [p.id, p.statut]));
  assert.equal(s.circulations_communes, 'conforme');
  assert.equal(s.portes_palieres, 'conforme');
  assert.equal(s.portes_interieures, 'conforme');
  assert.equal(s.escalier_contremarche, 'conforme'); // 2,70 ÷ 16 = 16,9 cm
  assert.equal(s.escalier_giron, 'conforme'); // 4,48 ÷ 16 = 28 cm
  assert.equal(s.ascenseur, 'conforme');
  for (const id of ['cheminement_exterieur', 'acces_batiment', 'stationnement', 'logements_accessibles', 'wc']) assert.equal(s[id], 'non_controlable', id);
  assert.equal(s.salle_d_eau, 'non_controlable', 'le cercle tient dans la pièce vide, équipements non posés');
  assert.equal(c.compte.conforme + c.compte.non_conforme + c.compte.non_controlable, c.points.length);
  assert.equal(c.logements.concernes, 1, 'sans ascenseur ni obligation : le logement du rez-de-chaussée seulement');
});

test('non-conformités mesurées : porte palière 0,80 m, salle d’eau trop étroite, escalier 15 marches de 27 cm', () => {
  assert.equal(statut(immeuble({ porteLogement: 0.8 }), 'portes_palieres')?.statut, 'non_conforme');
  assert.match(statut(immeuble({ porteLogement: 0.8 }), 'portes_palieres')!.mesure, /0,80 m/);
  assert.equal(statut(immeuble({ largeurSde: 1.4 }), 'salle_d_eau')?.statut, 'non_conforme');
  const e = immeuble({ marches: 15, volee: 4.05 });
  assert.equal(statut(e, 'escalier_contremarche')?.statut, 'non_conforme');
  assert.match(statut(e, 'escalier_contremarche')!.mesure, /18 cm \(2,70 m d’étage ÷ 15 marches\)/);
  assert.equal(statut(e, 'escalier_giron')?.statut, 'non_conforme');
});

test('ascenseur : R+3 sans ascenseur → non conforme et tous les logements concernés ; dessiné → conforme', () => {
  const sans = controlerPmr({ maquette: immeuble({ niveaux: 4 }) });
  assert.equal(sans.points.find((p) => p.id === 'ascenseur')?.statut, 'non_conforme');
  assert.equal(sans.logements.ascenseur_exige, true);
  assert.equal(sans.logements.concernes, 4);
  const avec = controlerPmr({ maquette: immeuble({ niveaux: 4, gaine: true }) });
  assert.equal(avec.points.find((p) => p.id === 'ascenseur')?.statut, 'conforme');
  assert.equal(controlerPmr({ maquette: immeuble({ niveaux: 3 }) }).logements.ascenseur_exige, false, 'R+2 : pas d’obligation');
});

// À VALIDER PAR ALBÉ (ESCALIER-1) : la proposition dessine désormais 16 marches de 16,9 cm, giron 28 cm (15 de 18 cm, giron 27 cm avant).
test('plans de principe de la proposition d’essai (même dessin que M08) : escalier de 16 marches conforme (ESCALIER-1)', () => {
  const r = dossierDepuisProposition(lirePropositionMission(propositionEssai())!, { emisLe: '2026-12-18' });
  if (!r.ok) throw new Error(r.raison);
  const c = controlerPmr({ maquette: r.dossier.maquette, hauteurEtageM: r.dossier.bilan.hauteur_etage_m });
  const s = Object.fromEntries(c.points.map((p) => [p.id, p.statut]));
  assert.equal(s.escalier_contremarche, 'conforme');
  assert.equal(s.escalier_giron, 'conforme');
  assert.equal(s.portes_palieres, 'conforme');
  assert.equal(c.logements.total, r.dossier.bilan.logements_places);
});
