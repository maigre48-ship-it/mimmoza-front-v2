// supabase/functions/_shared/finance/bilan/ombre.test.ts
// T3.5 — mode ombre : adaptateurs des moteurs actuels, résidu nul à règle égale, écarts de règle chiffrés
// (ce sont les chiffres du rapport docs/mon-petit-promoteur/T3.5-ecarts-bilans.md), journal.
// TOUTES LES VALEURS SONT DES VALEURS D'ESSAI, NON REPRÉSENTATIVES.
// Lancement : node --test supabase/functions/_shared/finance/bilan/ombre.test.ts
import test from 'node:test';
import assert from 'node:assert/strict';
import { calculateChatBilan } from '../chatBilan.ts';
import { calculerChargeFonciere } from '../../../copilot-chat/agent/rapport.ts';
import { calculerBilan } from '../../../../../src/spaces/copilot/agent/rapport/bilanCalcul.ts';
import { empreinte, executerOmbre, journaliserOmbre, lireJournalOmbre, ombreBilanSaisi, ombrePage, ombreRebours, viderJournalOmbre, type EntreeJournalOmbre } from './ombre.ts';
import { CAS_A, CAS_B, CAS_C, H, hypothesesPageParDefaut, hypothesesProFormaTauxEgaux, hypothesesRebours, shabDe } from './__fixtures__/casEssai.ts';
import { casDuRapport, ecartPrixMultiples, entreePage, entreesSite, hypothesesServeur } from './outils/rapportEcarts.ts';

const proche = (obtenu: number | null, attendu: number, tol = 0.01) =>
  assert.ok(obtenu !== null && Math.abs(obtenu - attendu) <= tol, `obtenu ${obtenu}, attendu ${attendu} (± ${tol})`);
const ecart = (o: EntreeJournalOmbre, debut: string) => o.ecarts.find((x) => x.indicateur.startsWith(debut))!;

test('ombre à rebours — à règle égale, l\'inversion du moteur unique redonne la formule fermée (cas A, B, C ; serveur et site)', () => {
  for (const c of [CAS_A, CAS_B, CAS_C]) {
    const s = calculerChargeFonciere(hypothesesServeur(c), {}, c.terrain);
    const o = ombreRebours('calculerChargeFonciere', hypothesesRebours(c), { ca: s.ca_ht, coutsHorsFoncier: s.couts_hors_foncier_ht, chargeFonciere: s.charge_fonciere_admissible_ht });
    assert.equal(ecart(o, 'CA HT').cause, 'aucune');
    assert.equal(ecart(o, 'Charge foncière — règle à rebours').cause, 'aucune', c.nom);
    const site = calculerBilan(entreesSite(c));
    const os = ombreRebours('bilanCalcul', hypothesesRebours(c), { ca: site.ca, coutsHorsFoncier: site.coutsHorsFoncier, chargeFonciere: site.chargeFonciere });
    proche(ecart(os, 'Charge foncière — règle à rebours').ecart, 0, 0.01);
  }
});

test('ombre à rebours — cas A : postes de la page (q. 3) −205 962,96 € ; encours (q. 1) +88 533,37 € ; total −117 429,59 €', () => {
  const site = calculerBilan(entreesSite(CAS_A));
  const o = ombreRebours('bilanCalcul', hypothesesRebours(CAS_A), { ca: site.ca, coutsHorsFoncier: site.coutsHorsFoncier, chargeFonciere: site.chargeFonciere });
  proche(ecart(o, 'Charge foncière — postes').ecart, -205_962.96);
  proche(ecart(o, 'Charge foncière — frais financiers').ecart, 88_533.37);
  proche(ecart(o, 'Charge foncière (actuelle').unique, 744_903.74);
  assert.equal(ecart(o, 'Charge foncière — postes').cause, 'regle');
});

test('ombre page — à règle égale, le moteur unique reproduit le coût total de la page au centime (A, B, C, défauts de la page)', () => {
  const cf = (c: typeof CAS_A) => calculerChargeFonciere(hypothesesServeur(c), {}, c.terrain).charge_fonciere_admissible_ht!;
  for (const c of [CAS_A, CAS_B, CAS_C]) {
    const o = ombrePage(entreePage(hypothesesProFormaTauxEgaux(c, cf(c)), c));
    proche(ecart(o, 'Coût total — règle').ecart, 0);
    assert.equal(ecart(o, 'CA HT').cause, 'aucune');
  }
  const d = ombrePage(entreePage(hypothesesPageParDefaut(CAS_A, cf(CAS_A)), CAS_A));
  proche(ecart(d, 'Coût total — règle').ecart, 0);
});

test('ombre page — cas A à taux égaux : frais financiers 63 660,59 € → 28 311,39 € sur l\'encours ; marge 16,63 % → 17,39 %', () => {
  const o = ombrePage(entreePage(hypothesesProFormaTauxEgaux(CAS_A, 862_333.33), CAS_A));
  proche(ecart(o, 'Frais financiers').actuel, 63_660.59, 0.02);
  proche(ecart(o, 'Frais financiers').unique, 28_311.39, 0.02);
  proche(ecart(o, 'Marge % CA').actuel, 16.63);
  proche(ecart(o, 'Marge % CA').unique, 17.39);
  proche(ecart(o, 'Foncier maximal').actuel, 930_494, 0);
});

test('ombre page — SYNTH-1 : DÉFAUT de la page, le parking n\'entre pas dans le coût total (60 000 € + 1 200 € d\'intérêts d\'assiette)', () => {
  const o = ombrePage(entreePage(hypothesesPageParDefaut(CAS_A, 862_333.33), CAS_A, 60_000));
  const p = ecart(o, 'Coût total — parking');
  assert.equal(p.cause, 'defaut');
  proche(p.ecart, 61_200);
});

test('ombre page — SYNTH-2 : chantier long, les intérêts sur l\'encours dépassent la règle sans durée de la page', () => {
  const court = ombrePage(entreePage(hypothesesPageParDefaut(CAS_A, 862_333.33), CAS_A));
  const long = ombrePage(entreePage(hypothesesPageParDefaut(CAS_A, 862_333.33, { dureeTravauxMois: 36, dureeCommercialisationMois: 48 }), CAS_A));
  assert.equal(ecart(court, 'Frais financiers').actuel, ecart(long, 'Frais financiers').actuel);   // la page ignore la durée
  assert.ok(ecart(long, 'Frais financiers').unique! > ecart(court, 'Frais financiers').unique!);
  assert.ok(ecart(long, 'Frais financiers').ecart! > 0);
});

test('ombre tchat — SYNTH-3 : addition des montants déclarés, aucun écart', () => {
  const tchat = casDuRapport().find((x) => x.id === 'SYNTH-3')!.entree;
  assert.ok(tchat.ecarts.every((x) => x.cause === 'aucune'));
  assert.equal(tchat.ecartMaxEur, 0);
});

test('ombre bilan saisi — SYNTH-4 : intérêts crédit × taux × durée (160 000 €) contre encours tiré ; TRI saisi conservé', () => {
  const o = ombreBilanSaisi({ prixFoncier: 900_000, coutTotal: 3_900_000, ca: 4_650_000, marge: 750_000, fondsPropres: 500_000, creditPromotion: 2_000_000, tauxCreditPct: 4, dureeMois: 24, interetsAffiches: 160_000, roiAffichePct: 150, triSaisiPct: 15 });
  assert.equal(ecart(o, 'Intérêts').actuel, 160_000);
  assert.ok(ecart(o, 'Intérêts').unique! < 160_000);
  assert.equal(ecart(o, 'Intérêts').cause, 'regle');
  assert.equal(ecart(o, 'TRI (%) saisi').actuel, 15);
  const vide = ombreBilanSaisi({ prixFoncier: null, coutTotal: null, ca: null, marge: null, fondsPropres: null, creditPromotion: null, tauxCreditPct: null, dureeMois: null, interetsAffiches: null, roiAffichePct: null, triSaisiPct: null });
  assert.equal(vide.ecarts[0].ecart, null);
});

test('q. 6 — cas C : pro forma à prix unique 12 300 000 € contre 10 824 000 € par type de lot', () => {
  const q = ecartPrixMultiples(CAS_C);
  proche(q.proForma, 12_300_000);
  proche(q.unique, 10_824_000);
});

test('rapport — tous les cas produisent des écarts classés (aucune, règle, défaut), sans résidu inexpliqué à règle égale', () => {
  const cas = casDuRapport();
  assert.equal(cas.length, 14);
  for (const c of cas) {
    for (const e of c.entree.ecarts) assert.ok(['aucune', 'regle', 'defaut'].includes(e.cause), `${c.id} ${e.indicateur}`);
    const residu = c.entree.ecarts.find((e) => e.indicateur.includes('règle') && e.indicateur.includes('reproduite'));
    if (residu) assert.equal(residu.cause, 'aucune', `${c.id} : résidu ${residu.ecart}`);
  }
});

// ── Journal ─────────────────────────────────────────────────────────────────

test('journal — dédoublonné par moteur et clé, borné, lisible ; silencieux hors navigateur sans BILAN_OMBRE_JOURNAL', () => {
  viderJournalOmbre();
  const e: EntreeJournalOmbre = { moteur: 'chatBilan', cle: 'x', ecarts: [], ecartMaxEur: 0 };
  journaliserOmbre(e); journaliserOmbre(e);
  assert.equal(lireJournalOmbre().length, 1);
  for (let i = 0; i < 250; i++) journaliserOmbre({ ...e, cle: `k${i}` });
  assert.equal(lireJournalOmbre().length, 200);
  viderJournalOmbre();
});

test('journal — executerOmbre n\'interrompt jamais l\'appelant, même si le calcul d\'ombre échoue', () => {
  viderJournalOmbre();
  assert.doesNotThrow(() => executerOmbre('proForma', 'boom', () => { throw new Error('panne simulée'); }, true));
  assert.equal(lireJournalOmbre().length, 0);
  executerOmbre('proForma', 'ok', () => ({ moteur: 'proForma', cle: 'ok', ecarts: [], ecartMaxEur: 0 }), true);
  assert.equal(lireJournalOmbre().length, 1);
  viderJournalOmbre();
});

test('branchement — les moteurs actuels alimentent le journal sans changer leurs montants (tchat, serveur, site)', async () => {
  viderJournalOmbre();
  const s = calculerChargeFonciere(hypothesesServeur(CAS_B), {}, CAS_B.terrain);
  assert.equal(s.charge_fonciere_admissible_ht, 965_778);
  const site = calculerBilan(entreesSite(CAS_B));
  assert.equal(Math.round(site.chargeFonciere!), 965_778);
  const b = calculateChatBilan({ base_montants: 'HT', recettes_eur: 1_000_000, foncier_eur: 100_000, frais_acquisition_eur: 8000, travaux_eur: 500_000, honoraires_eur: 50_000, assurances_eur: 0, taxes_eur: 10_000, commercialisation_eur: 20_000, financement_eur: 15_000, aleas_eur: 25_000, autres_couts_eur: 0 });
  assert.equal((b as unknown as { data: { resultat_eur: number } }).data.resultat_eur, 272_000);
  await new Promise((r) => setTimeout(r, 20));                           // le mode ombre est différé
  const moteurs = new Set(lireJournalOmbre().map((x) => x.moteur));
  for (const m of ['calculerChargeFonciere', 'bilanCalcul', 'chatBilan'] as const) assert.ok(moteurs.has(m), `journal sans ${m}`);
  assert.ok(lireJournalOmbre().filter((x) => x.moteur === 'chatBilan').every((x) => x.ecartMaxEur === 0));
  viderJournalOmbre();
});

test('empreinte — déterministe et sensible au contenu', () => {
  assert.equal(empreinte({ a: 1 }), empreinte({ a: 1 }));
  assert.notEqual(empreinte({ a: 1 }), empreinte({ a: 2 }));
  assert.equal(shabDe(CAS_A), 929.88);
  assert.equal(H.marge, 15);
});
