// src/spaces/promoteur/bilan-promoteur/bilanBascule.test.ts
// =============================================================================
// BILAN-BASCULE-1 — bascule des écrans de bilan sur le moteur de bilan unique,
// derrière VITE_BILAN_MOTEUR_UNIQUE (éteint par défaut).
//
// VALEURS D'ESSAI, NON REPRÉSENTATIVES : cas A, B, C et SYNTH-n de
// supabase/functions/_shared/finance/bilan/__fixtures__/casEssai.ts (repris des
// tests bilanReference) ; Ascain : données du message réel du 02/12 (SDP 350 m²,
// prix 5 500 €/m², foncier 500 100 €, 2 145 €/m² SDP du barème Mimmoza) posées sur
// les hypothèses par défaut de la page.
// Le tableau des écarts du journal s'imprime avec BILAN_BASCULE_TABLEAU=1.
// =============================================================================
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { computeFoncierMaxAdmissible, computeProForma, type Assumptions } from '../../../../supabase/functions/_shared/finance/proForma.ts';
import { CAS_A, CAS_B, CAS_C, H, hypothesesPageParDefaut, hypothesesProFormaTauxEgaux, shabDe, type Cas } from '../../../../supabase/functions/_shared/finance/bilan/__fixtures__/casEssai.ts';
import type { EntreePage } from '../../../../supabase/functions/_shared/finance/bilan/ombre.ts';
import { lireModeBilanMoteurUnique, modeBilanMoteurUnique } from './interrupteurBilanUnique.ts';
import {
  calculerBilanPageUnique, calculerBilanPageUniqueSur, computedAvecMoteurUnique, ecartsIndicateurs, ecartsPostes,
  interetsBilanSaisiUnique, lignesAvecMoteurUnique, NOTE_MOTEUR_UNIQUE, type BilanPageUnique, type LigneAffichee,
} from './bilanMoteurUnique.ts';
import { construireModeleRapport, type ModeleRapport } from '../../copilot/agent/rapport/rapportModele.ts';
import { calculerBilan, entreesDepuisJeu } from '../../copilot/agent/rapport/bilanCalcul.ts';
import { construireClasseurBilan, FEUILLE_BILAN, LIGNES_BILAN } from '../../copilot/agent/rapport/bilanExcel.ts';
import { bilanReboursUnique, FEUILLE_BILAN_UNIQUE, FEUILLE_MOTEUR_UNIQUE } from '../../copilot/agent/rapport/bilanExcelMoteurUnique.ts';

// ── Réplique de l'ANCIEN calcul de la page (synthèse l. 530-540, ÉV.1, ÉV.4-ÉV.5) ──
interface Ancien { entree: EntreePage; ca: number; coutTotal: number; marge: number; margePct: number; interets: number; totalFin: number; foncierMax: number; tri: number }
function ancienPage(ass: Assumptions, sdp: number, shab: number, parkingCost = 0, levels = 6): Ancien {
  const pf = computeProForma(ass, sdp, shab, null, 1, 1, levels);
  const terr = Number.isFinite(ass.terrassementEur) ? ass.terrassementEur : 0;
  const coutTotal = pf.coutTotal + terr;
  const marge = pf.caTotal - coutTotal;
  const foncierMax = computeFoncierMaxAdmissible({ ass, sdpEstimatedM2: sdp, surfaceVendableM2: shab, massing: null, regionFactor: 1, levelsCount: levels, terrassementEur: terr, parkingCost, targetMarginPct: ass.targetMarginPct });
  const duree = Math.round(Math.max(ass.dureeAcquisitionMois + ass.dureePermisMois + ass.dureePurgeMois + ass.dureeTravauxMois, ass.dureeCommercialisationMois));
  const fp = 0.3 * coutTotal;
  const tri = fp > 0 ? (fp + marge <= 0 ? -100 : (Math.pow((fp + marge) / fp, 1 / (duree / 12)) - 1) * 100) : 0;
  const entree: EntreePage = { ass, sdpM2: sdp, surfaceVendableM2: shab, pf, terrassementEur: terr, parkingCost, coutTotalAffiche: coutTotal, margeAffichee: marge, foncierMaxAffiche: null, triAffichePct: null, dureeOperationMois: duree };
  return { entree, ca: pf.caTotal, coutTotal, marge, margePct: pf.caTotal > 0 ? 100 * marge / pf.caTotal : 0, interets: pf.intercalaires, totalFin: pf.totalFin, foncierMax, tri };
}

/** Lignes de la page (libellés et sections de BilanPromoteurPage.tsx), hors détail des travaux. */
function lignesPage(a: Ancien): LigneAffichee[] {
  const pf = a.entree.pf as ReturnType<typeof computeProForma>;
  const L = (section: string, label: string, valueEur: number, kind?: string): LigneAffichee => ({ section, label, valueEur, ...(kind ? { kind } : {}) });
  return [
    L('RECETTES', 'CA logements', pf.caLogements), L('RECETTES', 'CA TOTAL', pf.caTotal, 'subtotal'),
    L('A) FONCIER', 'Prix foncier', pf.foncier), L('A) FONCIER', 'Frais notaire', pf.fraisNotaire), L('A) FONCIER', 'Droits / taxes acquisition', pf.taxesAcq), L('A) FONCIER', 'Total foncier', pf.totalFoncier, 'subtotal'),
    L('B) ÉTUDES & MONTAGE', 'Géomètre', pf.surveyor), L('B) ÉTUDES & MONTAGE', 'MOE / Architecte', pf.moe), L('B) ÉTUDES & MONTAGE', 'Total études & montage', pf.totalEtudes, 'subtotal'),
    L('C) TRAVAUX', 'Travaux principaux', pf.travauxBase), L('C) TRAVAUX', 'VRD / raccordements', pf.vrd),
    ...(a.entree.parkingCost > 0 ? [L('C) TRAVAUX', 'Parking', a.entree.parkingCost)] : []),
    L('C) TRAVAUX', 'Aléas travaux', pf.aleas), L('C) TRAVAUX', 'Total travaux', pf.totalTravaux + a.entree.terrassementEur + a.entree.parkingCost, 'subtotal'),
    L('D) TAXES', "Taxe d'aménagement", pf.taxeAmenagement), L('E) COMMERCIALISATION', 'Commercialisation (% CA)', pf.marketingPct),
    L('F) FINANCEMENT', 'Intérêts intercalaires', pf.intercalaires), L('F) FINANCEMENT', 'Frais dossier / garanties', pf.fraisFin), L('F) FINANCEMENT', 'Total financement', pf.totalFin, 'subtotal'),
    L('TOTAL', 'COÛT TOTAL OPÉRATION', a.coutTotal, 'total'), L('TOTAL', 'MARGE BRUTE', a.marge, 'total'),
  ];
}

/** Charge foncière à rebours arrondie à l'euro (862 333 €, 965 778 €, 1 462 222 € : chiffres du rapport T3.5). */
const cfRebours = (c: Cas) => Math.round(calculerBilan(entreesSite(c)).chargeFonciere!);
function entreesSite(c: Cas) {
  const f = (v: number) => v / 100;
  return {
    nb_logements: null, shab_m2: shabDe(c), sdp_m2: c.sdp, prix_vente_libre_eur_m2_shab: H.prix, part_lls_pct: f(c.lls), prix_cession_lls_eur_m2_shab: c.prixLls,
    cout_travaux_eur_m2_sdp: H.cout, honoraires_pct_travaux: f(H.hon), aleas_pct_travaux: f(H.ale), demolition_eur: H.demo, vrd_eur: H.vrd, taxes_urbanisme_eur: H.taxes,
    commercialisation_pct_ca: f(H.com), frais_financiers_pct_ca: f(H.ff), frais_acquisition_pct_foncier: f(H.fa), marge_cible_pct_ca: f(H.marge),
    surface_terrain_m2: c.terrain, prix_negocie_eur: null,
  };
}

// Hypothèses par défaut de la page au 09/12/2026 (DEFAULT_ASSUMPTIONS, BilanPromoteurPage.tsx l. 150-170), données Ascain.
const ASCAIN_SDP = 350, ASCAIN_SHAB = 297.5; // SHAB = 0,85 × SDP (shabSdpCoef « COLLECTIF »)
const assAscain = (): Assumptions => hypothesesProFormaTauxEgaux(CAS_A, 500_100, {
  salePriceEurM2Hab: 5500, notaryFeesPct: 7.5, worksCostEurM2Sdp: 2145, vrdPct: 6, extPct: 3, contingencyPct: 3, surveyorEur: 6000, geotechEur: 12000,
  moePct: 10, betPct: 3, spsCtOpcEur: 15000, insuranceDoPct: 2, miscEur: 8000, marketingPctCa: 5, financingRatePct: 4, financingFeesEur: 8000,
  taxeAmenagementEurM2Sdp: 80, targetMarginPct: 18,
});

interface CasPage { id: string; titre: string; a: Ancien }
function casPage(): CasPage[] {
  const pageA = (s: Partial<Assumptions> = {}, parking = 0) => ancienPage(hypothesesPageParDefaut(CAS_A, cfRebours(CAS_A), s), CAS_A.sdp, shabDe(CAS_A), parking);
  return [
    { id: 'P-A-defauts', titre: 'Page, postes par défaut, cas A (foncier 862 333 €)', a: pageA() },
    { id: 'P-B-defauts', titre: 'Page, postes par défaut, cas B (foncier 965 778 €)', a: ancienPage(hypothesesPageParDefaut(CAS_B, cfRebours(CAS_B)), CAS_B.sdp, shabDe(CAS_B)) },
    { id: 'P-C-taux-egaux', titre: 'Page, taux égaux au bilan à rebours, cas C (prix libre sur toute la SHAB)', a: ancienPage(hypothesesProFormaTauxEgaux(CAS_C, cfRebours(CAS_C)), CAS_C.sdp, shabDe(CAS_C)) },
    { id: 'SYNTH-1', titre: 'Page, cas A + 20 places de parking à 3 000 €', a: pageA({}, 60_000) },
    { id: 'SYNTH-2', titre: 'Page, cas A, travaux 36 mois, commercialisation 48 mois', a: pageA({ dureeTravauxMois: 36, dureeCommercialisationMois: 48 }) },
    { id: 'ASCAIN', titre: 'Page, défauts de la page, Ascain (SDP 350, 5 500 €/m², foncier 500 100 €, 2 145 €/m²)', a: ancienPage(assAscain(), ASCAIN_SDP, ASCAIN_SHAB) },
  ];
}

// ── 1. Interrupteur ──────────────────────────────────────────────────────────

test('interrupteur : seules « parallele » et « unique » allument ; tout le reste (et Node, sans Vite) = éteint', () => {
  assert.equal(lireModeBilanMoteurUnique(undefined), 'eteint');
  assert.equal(lireModeBilanMoteurUnique(''), 'eteint');
  assert.equal(lireModeBilanMoteurUnique('true'), 'eteint');
  assert.equal(lireModeBilanMoteurUnique('1'), 'eteint');
  assert.equal(lireModeBilanMoteurUnique(' Parallele '), 'parallele');
  assert.equal(lireModeBilanMoteurUnique('parallèle'), 'parallele');
  assert.equal(lireModeBilanMoteurUnique('UNIQUE'), 'unique');
  assert.equal(modeBilanMoteurUnique(), 'eteint');
});

// ── 2. Éteint = identique à aujourd'hui ──────────────────────────────────────

const lire = (rel: string) => readFileSync(fileURLToPath(new URL(rel, import.meta.url)), 'utf8');

test('éteint : la page Bilan promoteur affiche `computedAncien` tel quel ; foncier max, TRI, sensibilité et journal d’ombre inchangés', () => {
  const src = lire('./BilanPromoteurPage.tsx');
  assert.match(src, /const computed = useMemo\(\(\) => \(modeBilan === "unique" && bilanUnique\s*\? computedAvecMoteurUnique\(computedAncien, bilanUnique, [^)]*\)\s*: computedAncien\)/);
  assert.match(src, /modeBilan === "eteint" \? null : calculerBilanPageUniqueSur\(/);
  assert.match(src, /const foncierMaxExact = modeBilan === "unique" && bilanUnique \? .* : computeFoncierMaxAdmissible\(\{/);
  assert.match(src, /if \(modeBilan === "unique" && bilanUnique && bilanUnique\.triFondsPropresPct !== null\) triPromoteurPct = .*;\n\s*else if \(fondsPropres > 0\) \{/);
  assert.match(src, /const sensitivity = useMemo\(\(\) => \{\n\s*if \(modeBilan === "unique" && bilanUnique\) \{/);
  assert.match(src, /modeBilan === "parallele" && bilanUnique \? \{/);
  // Le journal d'ombre lit toujours l'ancien calcul (identique à `computed` quand l'interrupteur est éteint).
  assert.match(src, /pf: computedAncien,/);
});

test('éteint : la page Bilan (saisie) affiche les mêmes intérêts', () => {
  const src = lire('../pages/Bilan.tsx');
  assert.match(src, /const interetsAffiches = modeBilan === "unique" && interetsUnique != null \? interetsUnique : computed\.interets;/);
  assert.match(src, /modeBilan === "eteint" \? null : interetsBilanSaisiUnique\(/);
});

function modeleCasA(): ModeleRapport {
  const m = construireModeleRapport({ objectif: null, type: 'conception' }, { titre: 'Essai', terrains: [{ idu: '93048000XX0001', commune: 'Montreuil', surface_m2: CAS_A.terrain }] })!;
  const e = entreesSite(CAS_A) as unknown as Record<string, number | null>;
  for (const k of Object.keys(m.hypotheses)) m.hypotheses[k as keyof typeof m.hypotheses] = { valeur: e[k] ?? null, source: 'cas A d’essai' };
  return m;
}
const valeursFeuille = (ws: { eachRow: (f: (r: { values: unknown }, n: number) => void) => void }) => { const out: string[] = []; ws.eachRow((r, n) => out.push(`${n}:${JSON.stringify(r.values)}`)); return out; };

test('éteint : le classeur Excel du bilan est identique (mêmes onglets, mêmes cellules)', () => {
  const m = modeleCasA();
  const parDefaut = construireClasseurBilan(m);
  const eteint = construireClasseurBilan(m, 'eteint');
  assert.deepEqual(parDefaut.worksheets.map((w) => w.name), ['Hypothèses', 'Bilan', 'Sensibilité', 'Sources & limites']);
  assert.deepEqual(eteint.worksheets.map((w) => w.name), parDefaut.worksheets.map((w) => w.name));
  for (const w of parDefaut.worksheets) assert.deepEqual(valeursFeuille(eteint.getWorksheet(w.name)!), valeursFeuille(w));
});

// ── 3. Adaptateur de la page ─────────────────────────────────────────────────

test('adaptateur page — cas A, postes par défaut : chiffres du rapport T3.5 § 3 (moteur unique, règles D-5)', () => {
  const [a] = casPage();
  const u = calculerBilanPageUnique(a.a.entree);
  assert.equal(u.caTotal, 4_649_400);
  assert.equal(u.coutTotal, 4_079_779.28);
  assert.equal(u.marge, 569_620.72);
  assert.equal(u.margePct, 12.25);
  assert.equal(u.foncierMax, 622_852.11);
  assert.equal(u.triProjetPct, 52.77);
  assert.equal(u.intercalaires, 39_703.3);
  assert.equal(u.fraisFin, 8000);
  assert.equal(u.totalFin, 47_703.3);
  // Postes identiques à l'ancien calcul (mêmes hypothèses) : seuls les intérêts changent.
  const pf = a.a.entree.pf as ReturnType<typeof computeProForma>;
  for (const k of ['fraisNotaire', 'moe', 'bet', 'insuranceDo', 'vrd', 'ext', 'aleas', 'taxeAmenagement', 'marketingPct', 'totalEtudes', 'totalTaxes', 'totalCom', 'totalFoncier'] as const) {
    assert.ok(Math.abs(u[k] - pf[k]) < 0.01, `${k} : ${u[k]} ≠ ${pf[k]}`);
  }
  // Cohérence : coût total = somme des sous-totaux.
  assert.ok(Math.abs(u.coutTotal - (u.totalFoncier + u.totalEtudes + u.totalTravaux + u.totalTaxes + u.totalCom + u.totalFin + u.structure)) < 0.02);
});

test('adaptateur page — mêmes lignes, mêmes libellés, même ordre ; détail des travaux inchangé ; intérêts renommés « encours »', () => {
  const a = casPage()[0].a;
  const u = calculerBilanPageUnique(a.entree);
  const avant = lignesPage(a);
  const apres = lignesAvecMoteurUnique(avant, u);
  assert.deepEqual(apres.map((l) => [l.section, l.label, l.kind]), avant.map((l) => [l.section, l.label, l.kind]));
  assert.equal(apres.find((l) => l.label === 'Travaux principaux')!.valueEur, avant.find((l) => l.label === 'Travaux principaux')!.valueEur);
  assert.match(apres.find((l) => l.label === 'Intérêts intercalaires')!.hint!, /4,0 % \/ an sur l'encours mensuel \(moteur unique\)/);
  assert.equal(apres.find((l) => l.label === 'MARGE BRUTE')!.valueEur, 569_620.72);
});

test('adaptateur page — provenance : une valeur par défaut du moteur porte « [H] »', () => {
  const a = casPage()[0].a;
  const u = calculerBilanPageUnique(a.entree);
  const avecDefaut: BilanPageUnique = { ...u, postes: { ...u.postes, 'Géomètre': { ...u.postes['Géomètre'], source: 'defaut' } } };
  const l = lignesAvecMoteurUnique([{ section: 'B', label: 'Géomètre', valueEur: 6000, hint: 'forfait' }], avecDefaut);
  assert.equal(l[0].hint, 'forfait [H]');
  const sansHint = lignesAvecMoteurUnique([{ section: 'B', label: 'Géomètre', valueEur: 6000 }], avecDefaut);
  assert.equal(sansHint[0].hint, '[H]');
});

test('adaptateur page — parking (SYNTH-1) : compté dans le coût total par le moteur unique (défaut de l’ancien calcul)', () => {
  const s1 = casPage().find((c) => c.id === 'SYNTH-1')!.a;
  const base = casPage()[0].a;
  assert.equal(s1.coutTotal, base.coutTotal); // ancien : le parking n'entre pas dans le coût total
  const u1 = calculerBilanPageUnique(s1.entree), u0 = calculerBilanPageUnique(base.entree);
  assert.ok(u1.coutTotal - u0.coutTotal > 60_000); // 60 000 € + intérêts sur ce montant
  assert.equal(u1.postes['Parking'].valeur, 60_000);
});

test('adaptateur page — `computed` en mode unique : mêmes champs, valeurs du moteur unique, note ajoutée', () => {
  const a = casPage()[0].a;
  const u = calculerBilanPageUnique(a.entree);
  const ancien = { ...a.entree.pf, coutTotal: a.coutTotal, marge: a.marge, margePct: a.margePct, lines: lignesPage(a), notes: ['note existante'], parkingCost: 0, nbParkingsEff: 0 };
  const c = computedAvecMoteurUnique(ancien, u, { sdpM2: CAS_A.sdp, surfaceVendableM2: shabDe(CAS_A), nbLogements: 15 });
  for (const k of Object.keys(ancien)) assert.ok(k in c, `champ ${k} perdu`);
  assert.equal(c.coutTotal, u.coutTotal);
  assert.equal(c.marge, u.marge);
  assert.equal(c.intercalaires, u.intercalaires);
  assert.equal(c.parkingCost, 0);
  assert.deepEqual(c.notes, ['note existante', NOTE_MOTEUR_UNIQUE]);
  assert.equal(c.margeParLogement, u.marge / 15);
});

test('mode parallèle — écarts poste par poste (cas A) : intérêts, total financement, coût total, marge', () => {
  const a = casPage()[0].a;
  const u = calculerBilanPageUnique(a.entree);
  const avant = lignesPage(a);
  const e = ecartsPostes(avant, lignesAvecMoteurUnique(avant, u));
  assert.deepEqual(e.map((x) => x.label), ['Intérêts intercalaires', 'Total financement', 'COÛT TOTAL OPÉRATION', 'MARGE BRUTE']);
  assert.equal(e[3].unique, 569_620.72);
  assert.ok(e.every((x) => x.explication !== 'à analyser'));
  const ind = ecartsIndicateurs({ margePct: a.margePct, foncierMax: a.foncierMax, triPct: a.tri }, u);
  assert.equal(ind[1].ancien, 580_176);
  assert.equal(ind[1].unique, 622_852.11);
});

test('adaptateur sûr : une entrée cassée rend null (la page garde l’ancien calcul)', () => {
  assert.equal(calculerBilanPageUniqueSur(null as unknown as EntreePage), null);
});

test('bilan saisi (SYNTH-4) : intérêts 160 000 € → 129 197,17 € sur l’encours tiré ; null si données manquantes', () => {
  // Jeu SYNTH-4 du rapport T3.5 (outils/rapportEcarts.ts).
  const x = { prixFoncier: 900_000, coutTotal: 3_900_000, ca: 4_650_000, marge: 750_000, fondsPropres: 500_000, creditPromotion: 2_000_000, tauxCreditPct: 4, dureeMois: 24, interetsAffiches: 160_000, roiAffichePct: 150, triSaisiPct: 15 };
  assert.equal(interetsBilanSaisiUnique(x), 129_197.17);
  assert.equal(interetsBilanSaisiUnique({ ...x, ca: null }), null);
});

// ── 4. Rapport Excel ─────────────────────────────────────────────────────────

test('Excel — parallèle : onglet d’écarts ajouté, onglet « Bilan » inchangé ; cas A 862 333 € → 744 903,74 €', () => {
  const m = modeleCasA();
  const eteint = construireClasseurBilan(m, 'eteint');
  const par = construireClasseurBilan(m, 'parallele');
  assert.deepEqual(par.worksheets.map((w) => w.name), [...eteint.worksheets.map((w) => w.name), FEUILLE_MOTEUR_UNIQUE]);
  assert.deepEqual(valeursFeuille(par.getWorksheet(FEUILLE_BILAN)!), valeursFeuille(eteint.getWorksheet(FEUILLE_BILAN)!));
  const cf = par.getWorksheet(FEUILLE_BILAN)!.getCell(LIGNES_BILAN.chargeFonciere, 4).value as { result: number };
  assert.equal(Math.round(cf.result), 862_333);
  const r = bilanReboursUnique(entreesDepuisJeu(Object.fromEntries(Object.entries(m.hypotheses)) as never, CAS_A.terrain));
  assert.equal(r.chargeFonciereUnique, 744_903.74);
  const w = par.getWorksheet(FEUILLE_MOTEUR_UNIQUE)!;
  let trouve = false;
  w.eachRow((row) => { if (String(row.getCell(1).value).startsWith('Charge foncière (actuelle → moteur unique D-5)')) { trouve = true; assert.equal(row.getCell(3).value, 744_903.74); } });
  assert.ok(trouve);
});

test('Excel — unique : détail du bilan du moteur unique en valeurs (provenance), cas B et C de bilanReference', () => {
  const m = modeleCasA();
  const u = construireClasseurBilan(m, 'unique');
  assert.ok(u.getWorksheet(FEUILLE_MOTEUR_UNIQUE));
  const b = u.getWorksheet(FEUILLE_BILAN_UNIQUE)!;
  const libelles: string[] = []; b.eachRow((r) => libelles.push(String(r.getCell(1).value)));
  assert.ok(libelles.includes('Intérêts sur l\'encours'));
  assert.ok(libelles.includes('Charge foncière admissible (moteur unique)'));
  assert.equal(bilanReboursUnique(entreesSite(CAS_B)).chargeFonciereUnique, 841_057.35);
  assert.equal(bilanReboursUnique(entreesSite(CAS_C)).chargeFonciereUnique, 1_212_933.57);
});

// ── 5. Tableau des écarts du journal (BILAN_BASCULE_TABLEAU=1) ───────────────

test('tableau des écarts ancien / unique (6 cas page + 3 cas rapport + bilan saisi)', () => {
  const fr = (v: number | null, d = 0) => (v === null ? '—' : v.toLocaleString('fr-FR', { minimumFractionDigits: d, maximumFractionDigits: d }));
  const lignes: string[] = ['| Cas | Indicateur | Ancien | Moteur unique | Écart |', '|---|---|---:|---:|---:|'];
  for (const c of casPage()) {
    const u = calculerBilanPageUnique(c.a.entree);
    const rows: [string, number, number | null, number][] = [
      ['CA HT', c.a.ca, u.caTotal, 0], ['Frais financiers', c.a.totalFin, u.totalFin, 0], ['Coût total', c.a.coutTotal, u.coutTotal, 0],
      ['Marge', c.a.marge, u.marge, 0], ['Marge % CA', c.a.margePct, u.margePct, 2], ['Foncier maximal', c.a.foncierMax, u.foncierMax, 0], ['TRI % (FP 30 %)', c.a.tri, u.triFondsPropresPct, 2],
    ];
    for (const [k, av, ap, d] of rows) lignes.push(`| ${c.id} | ${k} | ${fr(av, d)} | ${fr(ap, d)} | ${ap === null ? '—' : fr(ap - av, d)} |`);
    assert.equal(u.caTotal, Math.round(c.a.ca * 100) / 100, `${c.id} : CA identique`);
  }
  for (const c of [CAS_A, CAS_B, CAS_C]) {
    const r = bilanReboursUnique(entreesSite(c));
    for (const e of r.ecarts.ecarts) lignes.push(`| Rapport/Excel ${c.nom[0]} | ${e.indicateur} | ${fr(e.actuel, 2)} | ${fr(e.unique, 2)} | ${fr(e.ecart, 2)} |`);
  }
  if (process.env.BILAN_BASCULE_TABLEAU === '1') console.log(lignes.join('\n'));
  assert.ok(lignes.length > 40);
});
