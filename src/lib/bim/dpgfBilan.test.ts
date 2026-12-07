// C2-BIM-CHIFFRAGE-1 — DPGF → poste « travaux » du bilan (moteur unique, bilan « programme » du tchat BILAN-2).
// node --experimental-transform-types --no-warnings --test src/lib/bim/dpgfBilan.test.ts
import assert from 'node:assert/strict';
import test from 'node:test';
import { construireDpgf } from './dpgf.ts';
import { baseTravauxDepuisDpgf, lotsTravauxDepuisDpgf, programmeAvecDpgf } from './dpgfVersBilan.ts';
import { chiffrageEssai } from './__fixtures__/chiffrageEssai.ts';
import { bilanProgramme, type EntreesProgramme } from '../../../supabase/functions/_shared/finance/bilan/programme.ts';
import { calculerBilanUnique } from '../../../supabase/functions/_shared/finance/bilan/moteur.ts';
import type { EntreesBilan } from '../../../supabase/functions/_shared/finance/bilan/types.ts';

const ESSAI: EntreesProgramme = { titre: 'Essai DPGF', sdpM2: 400, prixVenteEurM2: 5500, foncierEur: 300_000, coutTravauxEurM2Sdp: 2145, taux: { commercialisationPctCa: 2 } };
const dpgf = () => construireDpgf(chiffrageEssai());
const poste = (r: ReturnType<typeof bilanProgramme>, cle: string) => r.bilan!.postes.find((x) => x.cle === cle)?.montant_eur;

test('postes par corps d’état : sous-totaux de la DPGF avec leur origine', () => {
  const lots = lotsTravauxDepuisDpgf(dpgf());
  assert.deepEqual(lots.map((l) => [l.code, l.montantHT]), [['01', 80_000], ['03', 400_000], ['06', 120_000]]);   // lot 17 à renseigner : absent, pas à 0
  assert.match(lots[1]!.origine!, /^DPGF fnv1a32:0badc0de · 2 ligne\(s\) · 75 % mesuré$/);
  assert.deepEqual(baseTravauxDepuisDpgf(dpgf()), { mode: 'lots', lots });
});

test('bilan programme : travaux = DPGF (lots), VRD neutralisés (lot 01 chiffré), aléas au taux de la DPGF, ratio retiré et dit', () => {
  const { programme, applique, notes } = programmeAvecDpgf(ESSAI, dpgf());
  assert.equal(applique, true);
  assert.equal(programme.coutTravauxEurM2Sdp, undefined);
  assert.match(notes.join('\n'), /2145 €\/m² SDP\) remplacé par la DPGF de la maquette \(600 000 € HT\)/);
  assert.match(notes.join('\n'), /PARTIEL/);
  const r = bilanProgramme(programme);
  assert.equal(r.statut, 'ok');
  assert.equal(poste(r, 'travaux.lot.01'), 80_000);
  assert.equal(poste(r, 'travaux.lot.03'), 400_000);
  assert.equal(poste(r, 'travaux.lot.06'), 120_000);
  assert.equal(poste(r, 'travaux.base'), undefined);          // plus de ratio
  assert.ok(!poste(r, 'travaux.vrd'));                         // lot 01 chiffré : pas de double compte
  assert.equal(poste(r, 'travaux.exterieurs'), 18_000);       // lot 18 absent : défaut 3 % de 600 000, conservé
  assert.equal(poste(r, 'travaux.aleas'), 18_000);            // 3 % (taux de la DPGF) × 600 000
  assert.equal(poste(r, 'honoraires.moe'), 60_000);           // 10 % × 600 000 : recalculé par le moteur
  const h = r.hypotheses.find((x) => x.cle === 'travauxParLot')!;
  assert.equal(h.valeur, 600_000);
  assert.equal(h.provenance, 'outil');
  assert.match(h.source, /^DPGF de la maquette 3D \(chiffrage fnv1a32:0badc0de/);
  assert.equal(r.hypotheses.find((x) => x.cle === 'taux.aleasPct')!.valeur, 3);
  const [base, , travaux10] = r.scenarios!;
  assert.equal(base!.travaux_eur, 636_000);                   // 600 000 + 18 000 + 18 000
  assert.equal(travaux10!.travaux_eur, 699_600);              // sensibilité rejouée par le moteur sur les lots
});

test('aléas donnés par l’utilisateur : gardés ; montant de travaux donné : retiré, avertissement si passé quand même', () => {
  const { programme, notes } = programmeAvecDpgf({ ...ESSAI, coutTravauxEurM2Sdp: undefined, travauxEur: 900_000, taux: { aleasPct: 5 } }, dpgf());
  assert.equal(programme.travauxEur, undefined);
  assert.equal(programme.taux?.aleasPct, 5);
  assert.match(notes.join('\n'), /Montant de travaux donné \(900 000 €\) remplacé/);
  assert.equal(poste(bilanProgramme(programme), 'travaux.aleas'), 30_000);   // 5 % × 600 000
  const direct = bilanProgramme({ ...programme, travauxEur: 900_000 });
  assert.equal(poste(direct, 'travaux.lot.03'), 400_000);
  assert.ok(direct.avertissements.some((a) => /la DPGF fait foi/.test(a)));
});

test('sans DPGF, ou DPGF sans montant : le programme est inchangé (comportement BILAN-2 intact)', () => {
  assert.deepEqual(programmeAvecDpgf(ESSAI, null), { programme: ESSAI, applique: false, notes: [] });
  const vide = construireDpgf(chiffrageEssai({ lignes: [], lots: [], totalHT: 0, aleas: { taux: 0.03, montantHT: 0 }, totalAvecAleasHT: 0, totalTTC: 0 }));
  const r = programmeAvecDpgf(ESSAI, vide);
  assert.equal(r.applique, false);
  assert.equal(r.programme, ESSAI);
  assert.equal(poste(bilanProgramme(r.programme), 'travaux.base'), 858_000);   // 400 × 2 145
});

test('moteur unique : la base « lots » de la DPGF donne les mêmes travaux que la base « chiffrage » du même chiffrage', () => {
  const commun = { foncier: { prixEur: 300_000 }, surfaces: { sdpM2: 400 }, recettes: [{ type: 'libre' as const, surfaceM2: 328, prixEurM2: 5000 }] };
  const parChiffrage = calculerBilanUnique({ ...commun, construction: { base: { mode: 'chiffrage', chiffrage: chiffrageEssai() } } } as EntreesBilan);
  const parDpgf = calculerBilanUnique({ ...commun, construction: { base: baseTravauxDepuisDpgf(dpgf()), aleasPct: 3 } } as EntreesBilan);
  const travaux = (r: typeof parChiffrage) => r.couts.filter((c) => c.cle.startsWith('travaux.')).map((c) => [c.cle, c.montantHT.valeur]);
  assert.deepEqual(travaux(parDpgf), travaux(parChiffrage));
  assert.equal(parDpgf.indicateurs.totalTravaux.valeur, parChiffrage.indicateurs.totalTravaux.valeur);
});
