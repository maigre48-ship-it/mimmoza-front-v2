// supabase/functions/_shared/plans/pmr/pmr-articles-1.test.ts — PMR-ARTICLES-1 (18/12/2026) : citations juridiques et
// valeurs réglementaires de M10 (contrôle PMR) et M19 (pièces préparatoires au permis), vérifiées sur Légifrance /
// service-public / culture.gouv.fr (tableau : docs/mon-petit-promoteur/PMR-ARTICLES-1.md). Entrées SYNTHÉTIQUES.
// Node : node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --import ./scripts/crochets-tests.mjs --test <ce fichier>
import assert from 'node:assert/strict';
import test from 'node:test';
import { chambreAccueilleLitEtCercle, controlerPmr } from './controlePmr.ts';
import { preparerPiecesPermis, SOURCES_PERMIS, type EntreePiecesPermis } from '../../permis/piecesPermis.ts';
import { lirePropositionMission } from '../../../../../src/lib/maquette3d/convergence.ts';
import { dossierDepuisProposition } from '../../../../../src/lib/maquette3d-bim/dossierProposition.ts';
import { propositionEssai } from '../../permis/__fixtures__/propositionEssai.ts';

test('chambre (arrêté du 24/12/2015, art. 13) : passages des DEUX grands côtés + petit côté libre, cercle de 1,50 m hors lit', () => {
  // 0,90 + 1,40 + 0,90 = 3,20 m de large ; 1,90 + 1,50 = 3,40 m de long (cercle au pied du lit).
  assert.equal(chambreAccueilleLitEtCercle(3.2, 3.4), true);
  assert.equal(chambreAccueilleLitEtCercle(3.15, 3.4), false, 'moins de 0,90 m sur un grand côté');
  // Variante « 1,20 m sur les grands côtés, 0,90 m au pied » : 1,20 + 1,40 + 1,20 + cercle → 4,10 × 2,80.
  assert.equal(chambreAccueilleLitEtCercle(2.8, 4.1), true);
  assert.equal(chambreAccueilleLitEtCercle(2.75, 4.2), false, 'un seul passage de 0,90 m ne suffit plus (ancienne hypothèse M10)');
  assert.equal(chambreAccueilleLitEtCercle(2.2, 2.8), false);
  assert.equal(chambreAccueilleLitEtCercle(4.1, 6), true);
});

// À VALIDER PAR ALBÉ (PMR-OUVERTURE-1) : avant, la proposition d'essai gardait des chambres de 2,75 × 4,20 m (non conforme,
// mesure « 2,75 m × 4,20 m ») ; avec la chambre accessible « économe » par défaut, les logements désignés (A01, B01) ont une
// chambre de 2,85 × 4,20 m : conforme. La valeur réglementaire reste testée ci-dessus (2,75 × 4,20 → faux).
test('proposition d’essai : chambre accessible « économe » — logements désignés A01, B01, chambre de 2,85 × 4,20 m conforme', () => {
  const r = dossierDepuisProposition(lirePropositionMission(propositionEssai())!, { emisLe: '2026-12-18' });
  if (!r.ok) throw new Error(r.raison);
  const c = controlerPmr({ maquette: r.dossier.maquette, hauteurEtageM: r.dossier.bilan.hauteur_etage_m });
  const ch = c.points.find((p) => p.id === 'chambre')!;
  assert.equal(ch.statut, 'conforme');
  assert.match(ch.mesure, /2 pour 2 exigé\(s\) : A01, B01.*2,85 m × 4,20 m/);
  assert.match(ch.exigence, /deux grands côtés et 1,20 m au pied/);
});

test('citations M10 : CCH R.162-3 (ex-R.111-5) pour l’ascenseur, R.162-4 (ex-R.111-18-2) pour les 20 %, stationnement 5 %', () => {
  const c = controlerPmr({ maquette: { niveaux: [], pieces: [], ouvertures: [], escaliers: [] } });
  const p = (id: string) => c.points.find((x) => x.id === id)!;
  assert.match(p('ascenseur').article, /R\.162-3 \(ex-R\.111-5/);
  assert.match(p('ascenseur').article, /2019-305.*1er octobre 2019/);
  assert.match(p('ascenseur').exigence, /au-dessus ou au-dessous du rez-de-chaussée/);
  assert.match(p('logements_accessibles').article, /R\.162-4 \(ex-R\.111-18-2/);
  assert.match(p('logements_accessibles').exigence, /20 % \(et au moins un\).*desservis par ascenseur évolutifs/);
  assert.match(p('stationnement').exigence, /5 % des places des occupants et 5 % des places visiteurs/);
  assert.doesNotMatch(JSON.stringify(c.points), /R\.162-1 et suivants/);
});

const entree = (o: Partial<EntreePiecesPermis> = {}): EntreePiecesPermis => ({
  titre: 'Essai', commune: null, parcelles: ['64065000AI0002'],
  bilan: { logements: 12, niveaux: 2, hauteur_egout_m: 5.4, emprise_m2: 605, emprise_pct: 25.76, surface_parcelle_m2: 2349, sdp_approchee_m2: 120, shab_m2: 855, recul_min_mesure_m: 5.82 },
  urbanisme: { zone: null, hauteur_max_m: null, emprise_max_m2: null },
  situations: { abords_mh: 'constate', site: 'non_constate', spr: 'non_constate', ppr: 'non_constate' },
  pmr: null, perspective: false, ...o,
});

test('citations M19 : PC16-1 = R.431-16 j), site classé (R.423-31, L.341-10), dispense d’architecte pour soi-même', () => {
  const d = preparerPiecesPermis(entree());
  assert.equal(d.pieces.find((p) => p.code === 'PC16-1')!.article, 'R.431-16 j)');
  assert.equal(d.pieces.find((p) => p.code === 'Étude PPR')!.article, 'R.431-16 f)');
  const sp = d.pieces.find((p) => p.code === 'Secteur protégé')!;
  assert.match(sp.a_faire, /majoré d’un mois en abords et en site patrimonial remarquable \(art\. R\.423-24\)/);
  assert.match(sp.a_faire, /huit mois en site classé \(art\. R\.423-31\)/);
  assert.match(sp.a_faire, /L\.341-10/);
  assert.match(d.architecte.texte, /personne physique qui construit pour elle-même/);
  assert.match(d.architecte.texte, /seules les exploitations agricoles y échappent/);
  assert.match(d.notice.find((l) => l.libelle === 'À rédiger par l’architecte')!.valeur, /site classé.*\(art\. R\.431-14\)/);
  assert.ok(SOURCES_PERMIS.some((s) => s.url === 'https://www.legifrance.gouv.fr/codes/id/LEGISCTA000006143424'));
});
