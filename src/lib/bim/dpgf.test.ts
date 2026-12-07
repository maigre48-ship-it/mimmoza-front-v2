// C2-BIM-CHIFFRAGE-1 — DPGF complète (lignes à renseigner, saisies, sources, CSV, montants pour la maquette).
// node --experimental-transform-types --no-warnings --test src/lib/bim/dpgf.test.ts
import assert from 'node:assert/strict';
import test from 'node:test';
import { chiffragePourMaquette, construireDpgf, lignesARenseigner, type Dpgf, type LigneDpgf } from './dpgf.ts';
import { dpgfEnCsv, nombreCsv } from './dpgfCsv.ts';
import { lireChiffrage } from './lectureChiffrage.ts';
import { chiffrageEssai } from './__fixtures__/chiffrageEssai.ts';
import type { Chiffrage, LigneQuantitatif, Quantitatif } from './contratChiffrage.ts';

const RAISON_ROBINET = 'aucun prix connu (ni grille Mimmoza ni prix utilisateur) pour « robinet-thermostatique » en U — ligne 14.robinet-thermostatique.b1 : prix à saisir';
const chiffrage = (o: Partial<Chiffrage> = {}): Chiffrage => chiffrageEssai({
  nonChiffre: [
    { lot: '17', ouvrage: 'ascenseur', raison: 'aucun ascenseur dans le modèle' },
    { lot: '14', ouvrage: 'robinet-thermostatique', raison: RAISON_ROBINET },
  ],
  ...o,
});
const lq = (id: string, lot: LigneQuantitatif['lot'], unite: LigneQuantitatif['unite'], quantite: number, source: LigneQuantitatif['source'] = 'mesure'): LigneQuantitatif =>
  ({ id, lot, ouvrage: id.split('.')[1]!, designation: `Ouvrage ${id}`, unite, quantite, source, regle: 'compté sur la maquette', elements: [`el-${id}`] });
const quantitatif = (empreinteModele = 'a1b2c3d4'): Quantitatif => ({
  format: 'mimmoza-quantitatif', version: 1, empreinteModele,
  lignes: [lq('03.voile-ext-20.b1', '03', 'm2', 1000), lq('03.dalle-20.b1', '03', 'm2', 800, 'estime'), lq('06.ite-enduit.b1', '06', 'm2', 1200),
    lq('01.vrd-reseaux.b1', '01', 'm2', 400), lq('14.robinet-thermostatique.b1', '14', 'U', 12)],
  nonQuantifie: [], hypotheses: [],
});
const ligne = (d: Dpgf, id: string): LigneDpgf => d.lots.flatMap((l) => l.lignes).find((l) => l.id === id)!;

test('DPGF du chiffrage seul : lignes chiffrées sourcées, totaux exacts, ouvrage non chiffré en « quantité et prix à renseigner »', () => {
  const d = construireDpgf(chiffrage());
  assert.deepEqual(d.lots.map((l) => l.code), ['01', '03', '06', '14', '17']);
  assert.deepEqual(d.lots.find((l) => l.code === '03')!.lignes.map((l) => l.numero), ['03.01', '03.02']);
  assert.equal(d.totalHT, 600_000);
  assert.equal(d.aleas.montantHT, 18_000);
  assert.equal(d.totalAvecAleasHT, 618_000);
  assert.equal(d.montantTVA, 123_600);
  assert.equal(d.totalTTC, 741_600);
  assert.equal(d.lignesChiffrees, 4);
  assert.equal(d.lignesARenseigner, 2);
  assert.equal(d.complet, false);
  assert.equal(d.lots.find((l) => l.code === '03')!.sousTotalHT, 400_000);
  assert.equal(d.lots.find((l) => l.code === '03')!.partMesuree, 0.75);
  assert.deepEqual(d.parProvenance, { 'grille-mimmoza': 520_000, utilisateur: 80_000, 'ratio-lot': 0 });
  const asc = d.lots.find((l) => l.code === '17')!.lignes[0]!;
  assert.equal(asc.statut, 'quantite-et-prix-a-renseigner');
  assert.equal(asc.prixUnitaireHT, null);
  assert.equal(asc.montantHT, null);
  assert.equal(asc.motif, 'aucun ascenseur dans le modèle');
  assert.match(asc.sourcePrix, /prix à renseigner/);
  const rob = ligne(d, '14.robinet-thermostatique.b1');      // id lu dans la raison du Studio
  assert.equal(rob.statut, 'quantite-et-prix-a-renseigner');
  assert.match(ligne(d, '03.voile-ext-20.b1').sourcePrix, /^Grille de référence Mimmoza .*valeur 2026-11/);
  assert.match(ligne(d, '01.vrd-reseaux.b1').sourcePrix, /Mes prix/);
  assert.ok(d.avertissements.some((a) => /2 ligne\(s\) à renseigner : total PARTIEL/.test(a)));
  assert.ok(!d.avertissements.some((a) => /Incohérence/.test(a)));
});

test('jamais de prix inventé : toute ligne sans saisie reste sans prix ni montant, et toute ligne chiffrée a une source', () => {
  const d = construireDpgf(chiffrage(), { quantitatif: quantitatif() });
  for (const l of d.lots.flatMap((x) => x.lignes)) {
    assert.ok(l.sourcePrix.length > 10, `source vide pour ${l.id}`);
    if (l.statut === 'chiffree') assert.ok(l.prixUnitaireHT !== null && l.montantHT !== null && l.provenancePrix !== null);
    else assert.ok(l.prixUnitaireHT === null && l.montantHT === null && l.provenancePrix === null, `prix inventé pour ${l.id}`);
  }
});

test('source documentée de la grille citée ligne par ligne', () => {
  const d = construireDpgf(chiffrage(), { grille: [{ ouvrage: 'voile-ext-20', unite: 'm2', source: 'Voile BA 20 cm, fourchette 175 – 270 € HT' }] });
  assert.match(ligne(d, '03.voile-ext-20.b1').sourcePrix, /— Voile BA 20 cm, fourchette 175 – 270 € HT$/);
  assert.doesNotMatch(ligne(d, '03.dalle-20.b1').sourcePrix, /fourchette/);
});

test('quantitatif fourni : la ligne sans prix garde sa quantité mesurée → « prix à renseigner », sans doublon', () => {
  const d = construireDpgf(chiffrage(), { quantitatif: quantitatif() });
  const lot14 = d.lots.find((l) => l.code === '14')!;
  assert.equal(lot14.lignes.length, 1);
  const rob = lot14.lignes[0]!;
  assert.equal(rob.statut, 'prix-a-renseigner');
  assert.equal(rob.quantite, 12);
  assert.equal(rob.unite, 'U');
  assert.equal(rob.sourceQuantite, 'mesure');
  assert.equal(rob.motif, RAISON_ROBINET);
  assert.deepEqual(rob.elements, ['el-14.robinet-thermostatique.b1']);
  assert.equal(d.totalHT, 600_000);
  assert.equal(lignesARenseigner(d).length, 2);
});

test('quantitatif d’un autre état du modèle : ignoré, et c’est dit', () => {
  const d = construireDpgf(chiffrage(), { quantitatif: quantitatif('ffff0000') });
  assert.equal(ligne(d, '14.robinet-thermostatique.b1').quantite, null);
  assert.ok(d.avertissements.some((a) => /autre état du modèle/.test(a)));
});

test('saisies de l’utilisateur : complètent les lignes à renseigner, provenance « utilisateur » datée, totaux recalculés', () => {
  const d = construireDpgf(chiffrage(), {
    quantitatif: quantitatif(), saisiesLe: '2026-12-03',
    saisies: {
      '14.robinet-thermostatique.b1': { prixUnitaireHT: 85.5 },
      '17.ascenseur.a-renseigner-1': { quantite: 1, unite: 'U', prixUnitaireHT: 30_000 },
    },
  });
  const rob = ligne(d, '14.robinet-thermostatique.b1');
  assert.equal(rob.statut, 'chiffree');
  assert.equal(rob.montantHT, 1026);                         // 12 × 85,50
  assert.equal(rob.provenancePrix, 'utilisateur');
  assert.equal(rob.sourceQuantite, 'mesure');
  assert.match(rob.sourcePrix, /saisi par l’utilisateur dans la DPGF le 2026-12-03/);
  const asc = ligne(d, '17.ascenseur.a-renseigner-1');
  assert.equal(asc.sourceQuantite, 'saisi');
  assert.equal(asc.montantHT, 30_000);
  assert.equal(d.saisiesAppliquees, 2);
  assert.equal(d.complet, true);
  assert.equal(d.totalHT, 631_026);
  assert.equal(d.aleas.montantHT, 18_930.78);                // 3 % × 631 026
  assert.equal(d.totalAvecAleasHT, 649_956.78);
  assert.equal(d.totalTTC, 779_948.14);                      // 649 956,78 × 1,2 = 779 948,136
  assert.equal(d.parProvenance.utilisateur, 111_026);
  assert.ok(!d.avertissements.some((a) => /PARTIEL|Incohérence/.test(a)));
});

test('saisies refusées ou ignorées (négatif, NaN, ligne déjà chiffrée, ligne inconnue, quantité mesurée, unité contraire) : rien ne change, tout est dit', () => {
  const d = construireDpgf(chiffrage(), {
    quantitatif: quantitatif(),
    saisies: {
      '14.robinet-thermostatique.b1': { prixUnitaireHT: -5, quantite: 99, unite: 'm2' },
      '17.ascenseur.a-renseigner-1': { prixUnitaireHT: Number.NaN },
      '03.dalle-20.b1': { prixUnitaireHT: 1 },
      'inconnue.x': { prixUnitaireHT: 10 },
    },
  });
  assert.equal(d.totalHT, 600_000);
  assert.equal(d.saisiesAppliquees, 0);
  assert.equal(ligne(d, '14.robinet-thermostatique.b1').quantite, 12);
  assert.equal(ligne(d, '14.robinet-thermostatique.b1').prixUnitaireHT, null);
  assert.equal(ligne(d, '03.dalle-20.b1').prixUnitaireHT, 125);
  const a = d.avertissements.join('\n');
  assert.match(a, /Prix saisi refusé pour la ligne 14\.robinet-thermostatique\.b1/);
  assert.match(a, /Quantité saisie ignorée pour la ligne 14\.robinet-thermostatique\.b1 : la quantité est mesurée/);
  assert.match(a, /unité m2 différente de celle du métré \(U\)/);
  assert.match(a, /Prix saisi refusé pour la ligne 17\.ascenseur\.a-renseigner-1 \(NaN\)/);
  assert.match(a, /ligne 03\.dalle-20\.b1 : elle est déjà chiffrée/);
  assert.match(a, /aucune ligne « inconnue\.x »/);
});

test('prix saisi sans quantité connue : la ligne reste à renseigner (rien d’inventé), c’est dit', () => {
  const d = construireDpgf(chiffrage(), { saisies: { '17.ascenseur.a-renseigner-1': { prixUnitaireHT: 30_000 } } });
  assert.equal(ligne(d, '17.ascenseur.a-renseigner-1').montantHT, null);
  assert.ok(d.avertissements.some((a) => /en attente : unité à renseigner/.test(a)));
});

test('chiffrage incohérent (Σ lignes ≠ total) : signalé, jamais corrigé en silence', () => {
  const d = construireDpgf(chiffrage({ totalHT: 700_000 }));
  assert.ok(d.avertissements.some((a) => /Incohérence/.test(a)));
  assert.equal(d.totalHT, 600_000);
});

test('niveau « lot » sans SDP : les 19 corps d’état à renseigner, total 0, rien d’inventé', () => {
  const vide = chiffrageEssai({
    niveau: 'lot', lignes: [], lots: [], totalHT: 0, aleas: { taux: 0.05, montantHT: 0 }, totalAvecAleasHT: 0, totalTTC: 0,
    nonChiffre: ['00', '01', '02', '03', '04', '05', '06', '07', '08', '09', '10', '11', '12', '13', '14', '15', '16', '17', '18']
      .map((c) => ({ lot: c as Chiffrage['lots'][number]['lot'], ouvrage: `ratio-lot-${c}`, raison: 'SDP inconnue : le niveau « lot » chiffre SDP × ratio' })),
  });
  const d = construireDpgf(vide);
  assert.equal(d.lots.length, 19);
  assert.equal(d.lignesARenseigner, 19);
  assert.equal(d.totalHT, 0);
  assert.equal(d.totalTTC, 0);
  assert.ok(!d.avertissements.some((a) => /Incohérence/.test(a)));
});

test('déterministe : même entrée → même DPGF', () => {
  const o = { quantitatif: quantitatif(), saisies: { '14.robinet-thermostatique.b1': { prixUnitaireHT: 85.5 } }, saisiesLe: '2026-12-03' };
  assert.deepEqual(construireDpgf(chiffrage(), o), construireDpgf(chiffrage(), o));
  assert.doesNotMatch(JSON.stringify(construireDpgf(chiffrage(), o)), /NaN|Infinity/);
});

test('CSV : BOM, « ; », virgule décimale, cellules vides pour les prix à renseigner, sous-totaux et totaux, pas de formule injectée', () => {
  const c = chiffrage();
  const piege = { ...c, lignes: c.lignes.map((l, i) => (i === 0 ? { ...l, designation: '=HYPERLINK("http://x")' } : l)) };
  const d = construireDpgf(piege, { quantitatif: quantitatif(), saisies: { '14.robinet-thermostatique.b1': { prixUnitaireHT: 85.5 } } });
  const csv = dpgfEnCsv(d, { nom: 'Résidence d’essai' });
  assert.ok(csv.startsWith('﻿DPGF — Résidence d’essai\r\n'));
  const lignes = csv.split('\r\n');
  assert.ok(lignes.includes('N°;Lot;Désignation;Ouvrage;Unité;Quantité;Origine de la quantité;Prix unitaire HT (€);Origine du prix;Source du prix;Montant HT (€);Statut'));
  assert.ok(lignes.some((l) => l.startsWith('14.01;14;Ouvrage 14.robinet-thermostatique.b1;robinet-thermostatique;U;12;mesurée sur la maquette;85,5;prix de l’utilisateur;') && l.endsWith(';1026;chiffrée')));
  assert.ok(lignes.some((l) => /^17\.01;17;ascenseur;ascenseur;;;;;;Aucun prix connu.*;;quantité et prix à renseigner$/.test(l)));
  assert.ok(lignes.some((l) => l.includes(`"'=HYPERLINK(""http://x"")"`)));
  assert.ok(lignes.includes(';Total HT (partiel);;;;;;;;;601026;'));
  assert.ok(lignes.includes(';Aléas et imprévus 3 %;;;;;;;;;18030,78;'));
  assert.ok(lignes.some((l) => /^Attention : 1 ligne\(s\) à renseigner/.test(l)));
  assert.equal(nombreCsv(1234.5), '1234,5');
  assert.equal(nombreCsv(-0.001), '0');
});

test('montants pour la maquette : lots de la DPGF (saisies comprises), relus comme un chiffrage cohérent', () => {
  const d = construireDpgf(chiffrage(), { quantitatif: quantitatif(), saisies: { '14.robinet-thermostatique.b1': { prixUnitaireHT: 85.5 } } });
  const m = chiffragePourMaquette(d, chiffrage());
  assert.deepEqual(m.lots.map((l) => [l.lot, l.montantHT]), [['01', 80_000], ['03', 400_000], ['06', 120_000], ['14', 1026]]);
  assert.equal(m.totalHT, 601_026);
  assert.deepEqual(m.nonChiffre.map((n) => n.ouvrage), ['ascenseur']);
  assert.equal(m.ratios.parM2SDP, 1502.57);                  // SDP 400 m² (600 000 / 1 500) → 601 026 / 400
  const relu = lireChiffrage(m);
  assert.ok(relu, 'le chiffrage pour la maquette doit passer la lecture sans confiance (totaux cohérents)');
  assert.equal(relu?.totalHT, 601_026);
});
