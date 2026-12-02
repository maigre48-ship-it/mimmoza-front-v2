// supabase/functions/_shared/finance/bilan/programme.test.ts
// BILAN-2 (02/12/2026) — bilan « programme » du tchat. Cas réel de production (Ascain, 02/12) recalculé À LA MAIN dans
// docs/mon-petit-promoteur/BILAN-2-journal.md § 2 ; les intérêts sur l'encours sont recalculés par un script
// indépendant du moteur (même journal) : 30 783,08 €.
// Node : node --experimental-transform-types --no-warnings --test supabase/functions/_shared/finance/bilan/programme.test.ts
import test from 'node:test';
import assert from 'node:assert/strict';
import { arrondirBilan, bilanProgramme, entreesDepuisProgramme, enEuros, estIleDeFrance, type EntreesProgramme } from './programme.ts';
import { calculerBilanUnique } from './moteur.ts';
import { calculateChatBilan } from '../chatBilan.ts';

/** Ascain, 02/12 : « Sdp 350 m², prix de vente 5 500 €/m², foncier 500 100 € » ; coût 2 145 €/m² SDP de get_couts_construction. */
// Intégration 5 : le cas de référence garde la commercialisation à 2 % du CA, celle du calcul à la main de BILAN-2
// (journal § 2) ; le nouveau défaut (5 %, décision D2) est vérifié à part, plus bas (« Ascain — défaut D2 »).
const ASCAIN: EntreesProgramme = { titre: 'Ascain AI0001+AI0002', sdpM2: 350, prixVenteEurM2: 5500, foncierEur: 500_100, coutTravauxEurM2Sdp: 2145, provenances: { coutTravauxEurM2Sdp: 'outil' }, taux: { commercialisationPctCa: 2 } };
const poste = (r: ReturnType<typeof bilanProgramme>, cle: string) => r.bilan!.postes.find((x) => x.cle === cle)?.montant_eur;

test('Ascain — programme : SHAB = 350 × 0,85 = 297,5 m², 4 logements de 62 m² (arrondi inférieur)', () => {
  const r = bilanProgramme(ASCAIN);
  assert.equal(r.statut, 'ok');
  assert.deepEqual(r.programme, { sdp_m2: 350, ratio_shab_sdp: 0.85, shab_m2: 297.5, logements: 4, surface_moyenne_logement_m2: 62, logements_lls: 0, shab_lls_m2: 0, logements_libres: 4, shab_libre_m2: 297.5 });
  assert.ok(r.hypotheses.some((h) => h.cle === 'ratioShabSdp' && h.provenance === 'defaut' && h.source.startsWith('[H]')));
});

test('Ascain — prix TTC par défaut : CA TTC 1 636 250 €, CA HT 1 363 542 €, TVA 272 708 € ; la question TTC/HT est posée', () => {
  const r = bilanProgramme(ASCAIN);
  const b = r.bilan!;
  assert.equal(b.ca_ttc_eur, 1_636_250);           // 297,5 × 5 500
  assert.equal(b.ca_ht_eur, 1_363_542);            // 1 636 250 / 1,2 = 1 363 541,67
  assert.equal(b.tva_collectee_eur, 272_708);
  assert.match(r.question_unique ?? '', /5 500 €\/m² est-il TTC/);
  assert.ok(r.hypotheses.some((h) => h.cle === 'basePrixVente' && h.provenance === 'defaut' && h.valeur === 'TTC'));
});

test('Ascain — chaque poste, calculé à la main (journal § 2), sort du moteur à l’euro', () => {
  const r = bilanProgramme(ASCAIN);
  const attendus: Record<string, number> = {
    'foncier.prix': 500_100, 'foncier.frais': 5_001, 'foncier.droitFixe': 125,              // 1 % [H] ; droit fixe 125 € (CGI 1594-0 G A)
    'travaux.base': 750_750, 'travaux.vrd': 45_045, 'travaux.exterieurs': 22_523, 'travaux.aleas': 22_523,
    'honoraires.moe': 75_075, 'honoraires.bet': 22_523, 'honoraires.do': 15_015,
    'honoraires.geometre': 6_000, 'honoraires.etudeSol': 12_000, 'honoraires.spsCtOpc': 15_000, 'honoraires.divers': 8_000,
    'taxes.amenagement': 23_415, 'taxes.rap': 1_249,                                         // 350 × 892 × 7,5 % ; × 0,4 %
    'commercial.pct': 27_271, 'financier.dossier': 8_000, 'financier.interets': 30_783,
  };
  for (const [cle, v] of Object.entries(attendus)) assert.equal(poste(r, cle), v, cle);
  assert.equal(r.bilan!.postes.length, Object.keys(attendus).length, 'aucun autre poste non nul');
  assert.deepEqual(r.bilan!.totaux_sections_eur, { foncier: 505_226, travaux: 840_841, honoraires: 153_613, taxes: 24_664, commercial: 27_271, financier: 38_783 });
  assert.equal(r.bilan!.cout_total_eur, 1_590_398);
  assert.equal(r.bilan!.resultat_eur, -226_856);
  assert.equal(r.bilan!.marge_sur_ca_pct, -16.6);
});

test('Ascain — intérêts : le moteur rejoint le calcul indépendant (30 783,08 €) au centime', () => {
  const r = calculerBilanUnique(entreesDepuisProgramme(ASCAIN).entrees);
  const i = r.couts.find((x) => x.cle === 'financier.interets')!.montantHT.valeur;
  assert.ok(Math.abs(i - 30_783.08) <= 0.01, String(i));
});

test('arrondis cohérents : total = Σ postes affichés, résultat = CA − coûts, a_citer = mêmes valeurs', () => {
  const r = bilanProgramme(ASCAIN);
  const b = r.bilan!;
  assert.equal(b.postes.reduce((s, x) => s + x.montant_eur, 0), b.cout_total_eur);
  assert.equal(b.ca_ht_eur - b.cout_total_eur, b.resultat_eur);
  for (const x of b.postes) assert.equal(r.a_citer[`poste.${x.cle}`], enEuros(x.montant_eur));
  assert.equal(r.a_citer.resultat_eur, '-226 856 €');
  assert.equal(r.a_citer.marge_sur_ca_pct, '-16,6 %');
  assert.equal(r.a_citer.ca_ht_eur, '1 363 542 €');
  assert.equal(r.a_citer['poste.travaux.aleas'], '22 523 €');   // 3 % × 750 750 = 22 522,5 : un seul arrondi, partout
  for (const s of r.scenarios!) assert.equal(s.recettes_eur - s.cout_total_eur, s.resultat_eur);
});

test('sensibilités : le moteur est rejoué — commercialisation suit le CA ; MOE, BET, DO, VRD, aléas suivent les travaux', () => {
  const r = bilanProgramme(ASCAIN);
  const [b0, v, t, vt] = r.scenarios!;
  assert.equal(b0.resultat_eur, -226_856);
  assert.equal(v.recettes_eur, 1_295_365);                 // 1 363 541,67 × 0,95
  assert.equal(v.commercialisation_eur, 25_907);           // 2 % × 1 295 364,58
  assert.equal(t.travaux_eur, 924_925);                    // 825 825 + 49 550 + 24 775 + 24 775
  assert.equal(t.honoraires_eur, 164_875);                 // 82 583 + 24 775 + 16 517 + 41 000 de forfaits
  assert.ok(t.financier_eur > b0.financier_eur, 'intérêts recalculés');
  assert.equal(vt.commercialisation_eur, v.commercialisation_eur);
  assert.equal(vt.travaux_eur, t.travaux_eur);
  assert.ok(vt.resultat_eur < t.resultat_eur && vt.resultat_eur < v.resultat_eur);
});

test('base HT dite par l’utilisateur : aucune conversion, aucune question TTC', () => {
  const r = bilanProgramme({ ...ASCAIN, basePrixVente: 'HT' });
  assert.equal(r.bilan!.ca_ht_eur, 1_636_250);
  assert.equal(r.question_unique, null);
});

test('régimes d’acquisition : promoteur (droit fixe 125 € + 1 % [H]) contre droit commun (1 % + 6,32 % [H])', () => {
  const dc = bilanProgramme({ ...ASCAIN, regimeAcquisition: 'droit_commun' });
  assert.equal(poste(dc, 'foncier.frais'), 5_001);
  assert.equal(poste(dc, 'foncier.droits'), 31_606);       // 6,32 % × 500 100 = 31 606,32
  assert.equal(poste(dc, 'foncier.droitFixe'), undefined);
  const pr = bilanProgramme({ ...ASCAIN, regimeAcquisition: 'promoteur' });
  assert.equal(poste(pr, 'foncier.droitFixe'), 125);
  assert.equal(poste(pr, 'foncier.droits'), undefined);
});

test('taxe d’aménagement et RAP : barème 2026, taux connus, Île-de-France, abattement LLS', () => {
  const connus = bilanProgramme({ ...ASCAIN, taxeAmenagement: { tauxCommunalPct: 4, tauxDepartementalPct: 2 } });
  assert.equal(poste(connus, 'taxes.amenagement'), 18_732);   // 350 × 892 × 6 % = 18 732
  const idf = bilanProgramme({ ...ASCAIN, taxeAmenagement: { ileDeFrance: true } });
  assert.equal(poste(idf, 'taxes.amenagement'), 26_539);      // 350 × 1 011 × 7,5 % = 26 538,75
  assert.equal(poste(idf, 'taxes.rap'), 1_415);               // 350 × 1 011 × 0,4 % = 1 415,4
  assert.equal(estIleDeFrance('92064'), true);
  assert.equal(estIleDeFrance('64065'), false);
  // LLS 2 logements sur 4 : 175 m² de SDP abattus de 50 % → assiette (350 − 87,5) × 892.
  const lls = bilanProgramme({ ...ASCAIN, basePrixVente: 'TTC', lls: { nombre: 2, prixEurM2Ht: 2500 } });
  assert.equal(poste(lls, 'taxes.amenagement'), 17_561);      // 262,5 × 892 × 7,5 % = 17 561,25
});

test('cohérence du programme : 12 logements sur 297,5 m² SHAB sont signalés ; LLS comptés sur le vrai nombre de logements', () => {
  const douze = bilanProgramme({ ...ASCAIN, nombreLogements: 12, lls: { partPct: 60, prixEurM2Ht: 2500 } });
  assert.match(douze.reserves.join(' '), /Programme incohérent : 12 logements sur 297,5 m² de SHAB = 24,79 m²/);
  assert.equal(douze.programme.logements_lls, 8);               // 60 % × 12 = 7,2 → 8 (minimum de la servitude)
  const estime = entreesDepuisProgramme({ ...ASCAIN, lls: { partPct: 60, prixEurM2Ht: 2500 } });
  assert.equal(estime.programme.logements, 4);
  assert.equal(estime.programme.logements_lls, 3);              // 60 % × 4 = 2,4 → 3
});

test('deux prix de vente : libre TTC converti, LLS en bloc HT (TVA 10 % [H]) non converti', () => {
  const r = bilanProgramme({ ...ASCAIN, basePrixVente: 'TTC', lls: { nombre: 2, prixEurM2Ht: 2500 } });
  const [libre, social] = r.bilan!.recettes;
  assert.equal(libre.montant_ht_eur, 681_771);                  // 148,75 × 5 500 / 1,2 = 681 770,83
  assert.equal(social.montant_ht_eur, 371_875);                 // 148,75 × 2 500
  assert.equal(social.tva_pct, 10);
  assert.equal(r.bilan!.ca_ht_eur, 1_053_646);
});

test('LLS sans prix : BLOQUANT, avec le prix HT d’équilibre exact (le moteur rejoué y donne un résultat ≥ 0, et < 0 un euro plus bas)', () => {
  const p: EntreesProgramme = { ...ASCAIN, basePrixVente: 'TTC', lls: { partPct: 60 } };
  const r = bilanProgramme(p);
  assert.equal(r.statut, 'bloquant');
  assert.equal(r.bilan, undefined);
  const eq = r.bloquant_lls!.prix_lls_equilibre_m2_ht_eur!;
  assert.ok(eq > 0);
  const res = (prix: number) => arrondirBilan(calculerBilanUnique(entreesDepuisProgramme({ ...p, lls: { partPct: 60, prixEurM2Ht: prix } }).entrees)).resultat_eur;
  assert.ok(res(eq) >= 0);
  assert.ok(res(eq - 1) < 0);
  assert.equal(r.a_citer.prix_lls_equilibre_m2_ht_eur, enEuros(eq, '€/m² HT'));
  assert.match(r.question_unique ?? '', /bailleur social/);
});

test('calculer_bilan_financier en mode programme : postes déclarés refusés ; fiche compatible ; montants du moteur', () => {
  const refus = calculateChatBilan({ sdp_m2: 350, prix_vente_m2_eur: 5500, foncier_eur: 500_100, frais_acquisition_eur: 40_000, aleas_eur: 75_000 });
  assert.equal(refus.status, 'error');
  const ok = calculateChatBilan({ titre: 'Ascain', sdp_m2: 350, prix_vente_m2_eur: 5500, foncier_eur: 500_100, cout_travaux_eur_m2_sdp: 2145, cout_travaux_source: 'get_couts_construction' });
  assert.equal(ok.status, 'ok');
  // deno-lint-ignore no-explicit-any
  const d = (ok as unknown as { data: Record<string, any> }).data; // eslint-disable-line @typescript-eslint/no-explicit-any
  assert.equal(d.kind, 'chat_bilan_vente_v1');
  assert.equal(d.base_montants, 'HT');
  assert.equal(d.recettes_eur, 1_363_542);
  // Défaut D2 (5 %) : 1 590 398 + 40 906 (commercialisation) + 2 609 (intérêts) — voir le test « Ascain — défaut D2 ».
  assert.equal(d.cout_total_eur, 1_633_913);
  assert.equal(d.resultat_eur, -270_371);
  assert.ok(Math.abs(d.recettes_eur - d.cout_total_eur - d.resultat_eur) <= 1, 'contrôle de la fiche (rendu/adaptateurs/bilan.ts)');
  assert.equal(d.a_citer.resultat_eur, '-270 371 €');
  assert.match(String(d.question_unique), /TTC/);
  assert.ok((d.hypotheses as unknown as string[]).every((x) => typeof x === 'string'));
  assert.ok((d.hypotheses as unknown as string[]).some((x) => /Coût des travaux : 2145 €\/m² SDP HT — get_couts_construction/.test(x)));
  assert.doesNotMatch(String((ok as { source: string }).source), /fiscalité du résultat/);
  const sansFoncier = calculateChatBilan({ sdp_m2: 350, prix_vente_m2_eur: 5500 });
  assert.equal(sansFoncier.status, 'partial');
});

test('Ascain — défaut D2 (intégration 5) : commercialisation 5 % du CA ; écart au cas à 2 % recalculé à la main', () => {
  const { taux: _taux, ...sansTaux } = ASCAIN;
  const d2 = bilanProgramme(sansTaux), ref = bilanProgramme(ASCAIN);
  // Commercialisation : 5 % × 1 363 541,67 = 68 177,08 → 68 177 (contre 2 % → 27 271 ; écart 40 906).
  assert.equal(poste(d2, 'commercial.pct'), 68_177);
  assert.equal(poste(ref, 'commercial.pct'), 27_271);
  // Intérêts : la commercialisation est financée pendant les ventes → 30 783,08 € devient 33 392,12 € (écart 2 609).
  const i = calculerBilanUnique(entreesDepuisProgramme(sansTaux).entrees).couts.find((x) => x.cle === 'financier.interets')!.montantHT.valeur;
  assert.ok(Math.abs(i - 33_392.12) <= 0.01, String(i));
  // Résultat : −226 856 − 40 906 − 2 609 = −270 371 €.
  assert.equal(d2.bilan!.resultat_eur, -270_371);
  assert.equal(d2.a_citer.resultat_eur, '-270 371 €');
});
