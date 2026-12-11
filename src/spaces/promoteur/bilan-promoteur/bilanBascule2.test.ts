// src/spaces/promoteur/bilan-promoteur/bilanBascule2.test.ts
// BILAN-BASCULE-2 (09/12/2026) — décisions d'Albé appliquées en modes « parallele » et « unique » :
//   q. 3 prix de vente de la page saisi et lu TTC (HT calculé avec la TVA du moteur unique) ;
//   q. 4 vrai champ « Fonds propres (€) » transmis au moteur unique (sans saisie : 30 % [H] signalé) ;
//   q. 5 Excel du rapport : en « unique », onglets « Bilan » et « Sensibilité » en valeurs du moteur unique.
// Le mode éteint (interrupteur non posé) reste identique : bilanBascule.test.ts (non modifié) le prouve,
// et les tests « éteint » ci-dessous vérifient les nouvelles fonctions dans ce mode.
// Ascain : données du message réel du 02/12 (SDP 350 m², 5 500 €/m², foncier 500 100 €, 2 145 €/m² SDP).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { computeProForma, type Assumptions } from '../../../../supabase/functions/_shared/finance/proForma.ts';
import { CAS_A, hypothesesPageParDefaut, hypothesesProFormaTauxEgaux, shabDe } from '../../../../supabase/functions/_shared/finance/bilan/__fixtures__/casEssai.ts';
import { entreesDepuisPage, type EntreePage } from '../../../../supabase/functions/_shared/finance/bilan/ombre.ts';
import { calculerBilanUnique } from '../../../../supabase/functions/_shared/finance/bilan/moteur.ts';
import { bilanProgramme } from '../../../../supabase/functions/_shared/finance/bilan/programme.ts';
import { calculerBilanPageUnique, ecartsIndicateurs, prixHtDepuisTtc, TVA_VENTE_PCT_MOTEUR } from './bilanMoteurUnique.ts';
import { cleFondsPropres, fondsPropresPourTri, hypothesesPrixHt, indicationCaLogements, indicationPrixHt, lireFondsPropresStockes, saisiesTtcActives } from './saisiesPageBilanUnique.ts';
import { construireModeleRapport, hypothesesTerrain, type ModeleRapport } from '../../copilot/agent/rapport/rapportModele.ts';
import { calculerBilan, entreesDepuisJeu } from '../../copilot/agent/rapport/bilanCalcul.ts';
import { construireClasseurBilan, FEUILLE_BILAN, FEUILLE_SENSI, LIGNES_BILAN } from '../../copilot/agent/rapport/bilanExcel.ts';
import { bilanReboursUnique, chargeFonciereSensibiliteUnique, FEUILLE_BILAN_UNIQUE, FEUILLE_MOTEUR_UNIQUE } from '../../copilot/agent/rapport/bilanExcelMoteurUnique.ts';

const lire = (rel: string) => readFileSync(fileURLToPath(new URL(rel, import.meta.url)), 'utf8');

/** Entrée de la page comme BilanPromoteurPage.tsx la construit : ancien calcul sur `assCalcul`, moteur unique sur le prix saisi. */
function entreePage(assSaisie: Assumptions, sdp: number, shab: number, mode: 'eteint' | 'parallele' | 'unique'): { entree: EntreePage; caAncien: number } {
  const assCalcul = hypothesesPrixHt(assSaisie, mode);
  const pf = computeProForma(assCalcul, sdp, shab, null, 1, 1, 6);
  const coutTotal = pf.coutTotal;
  const entree: EntreePage = {
    ass: { ...assCalcul, salePriceEurM2Hab: assSaisie.salePriceEurM2Hab }, sdpM2: sdp, surfaceVendableM2: shab, pf, terrassementEur: 0, parkingCost: 0,
    coutTotalAffiche: coutTotal, margeAffichee: pf.caTotal - coutTotal, foncierMaxAffiche: null, triAffichePct: null, dureeOperationMois: null,
  };
  return { entree, caAncien: pf.caTotal };
}

const ASCAIN_SDP = 350, ASCAIN_SHAB = 297.5;
const assAscain = (): Assumptions => hypothesesProFormaTauxEgaux(CAS_A, 500_100, {
  salePriceEurM2Hab: 5500, notaryFeesPct: 7.5, worksCostEurM2Sdp: 2145, vrdPct: 6, extPct: 3, contingencyPct: 3, surveyorEur: 6000, geotechEur: 12000,
  moePct: 10, betPct: 3, spsCtOpcEur: 15000, insuranceDoPct: 2, miscEur: 8000, marketingPctCa: 5, financingRatePct: 4, financingFeesEur: 8000,
  taxeAmenagementEurM2Sdp: 80, targetMarginPct: 18,
});

// ── 1. Mode éteint : rien ne change ──────────────────────────────────────────

test('éteint : prix saisi passé tel quel (même objet), fonds propres 30 % avec le libellé d’origine', () => {
  const a = assAscain();
  assert.equal(saisiesTtcActives('eteint'), false);
  assert.equal(hypothesesPrixHt(a, 'eteint'), a);
  const fp = fondsPropresPourTri('eteint', 250_000, 1_000_000); // une valeur stockée est ignorée en mode éteint
  assert.equal(fp.montant, 0.3 * 1_000_000);
  assert.equal(fp.source, 'hypothese30');
  assert.match(fp.libelle, /^Fonds propres estimés 300.000 € \(30 % du coût\)$/);
});

test('éteint : la page garde le libellé « Prix vente (€/m² vend.) », le calcul d’origine et ses dépendances', () => {
  const src = lire('./BilanPromoteurPage.tsx');
  assert.match(src, /: <div><div style=\{labelStyle\}>Prix vente \(€\/m² vend\.\)<\/div>/);
  assert.match(src, /const assCalcul = useMemo\(\(\) => hypothesesPrixHt\(ass, modeBilan\), \[ass, modeBilan\]\);/);
  assert.match(src, /: <div style=\{kpiSub\}>Fonds propres estimés \{eur\(feasibility\.fondsPropres\)\} \(30 % du coût\)/);
  assert.match(src, /: `\$\{m2\(surfaceVendableM2\)\} × \$\{ass\.salePriceEurM2Hab\} €\/m²`/);
  // Le champ fonds propres n'existe qu'avec l'interrupteur allumé.
  assert.match(src, /\{saisiesTtcActives\(modeBilan\) && \(\n\s*<div><div style=\{labelStyle\}>Fonds propres \(€\)<\/div>/);
});

test('sans options, l’adaptateur rend exactement le calcul de BILAN-BASCULE-1 (prix HT, FP 30 %)', () => {
  const { entree } = entreePage(hypothesesPageParDefaut(CAS_A, 862_333), CAS_A.sdp, shabDe(CAS_A), 'eteint');
  const u0 = calculerBilanPageUnique(entree);
  const u1 = calculerBilanPageUnique(entree, { prixVenteTtc: false, fondsPropresSaisisEur: null });
  assert.deepEqual(u1, u0);
  assert.equal(u0.marge, 569_620.72);
  assert.equal(u0.prixVenteBase, 'HT');
  assert.equal(u0.fondsPropresSource, 'hypothese30');
});

// ── 2. Décision q. 3 — prix saisi TTC ────────────────────────────────────────

test('q. 3 — TVA du moteur unique (20 %) ; HT calculé et affiché à côté du champ ; libellé « Prix de vente TTC /m² »', () => {
  assert.equal(TVA_VENTE_PCT_MOTEUR, 20);
  assert.equal(Math.round(prixHtDepuisTtc(5500) * 100) / 100, 4583.33);
  assert.match(indicationPrixHt(5500), /^soit 4.583 €\/m² HT \(TVA 20 %, calculée\)$/);
  assert.match(indicationCaLogements('297,5 m²', 5500), /× 4.583 €\/m² HT \(5.500 €\/m² TTC saisis, TVA 20 %\)/);
  const src = lire('./BilanPromoteurPage.tsx');
  assert.match(src, />Prix de vente TTC \/m²</);
  assert.match(src, /\{indicationPrixHt\(ass\.salePriceEurM2Hab\)\}/);
  assert.match(src, /\{ prixVenteTtc: true, fondsPropresSaisisEur: fondsPropresSaisis \}/);
});

test('q. 3 — Ascain : la page (parallèle et unique) et le chat donnent le même CA HT, 1 363 542 €', () => {
  const chat = bilanProgramme({ titre: 'Ascain AI0001+AI0002', sdpM2: 350, prixVenteEurM2: 5500, foncierEur: 500_100, coutTravauxEurM2Sdp: 2145, provenances: { coutTravauxEurM2Sdp: 'outil' }, taux: { commercialisationPctCa: 2 } });
  assert.equal(chat.bilan!.ca_ht_eur, 1_363_542);
  for (const mode of ['parallele', 'unique'] as const) {
    const { entree, caAncien } = entreePage(assAscain(), ASCAIN_SDP, ASCAIN_SHAB, mode);
    const u = calculerBilanPageUnique(entree, { prixVenteTtc: true });
    assert.equal(u.caTotal, 1_363_541.67, `moteur unique, ${mode}`);
    assert.equal(Math.round(u.caTotal), chat.bilan!.ca_ht_eur);
    assert.equal(u.caTTC, 1_636_250);
    assert.equal(chat.bilan!.ca_ttc_eur, 1_636_250);
    // L'ancien calcul affiché en « parallele » part du même CA HT (plus d'écart de 20 % dû à la base du prix).
    assert.equal(Math.round(caAncien * 100) / 100, 1_363_541.67);
    assert.equal(u.prixVenteBase, 'TTC');
    assert.match(u.resultat.recettes[0].montantHT.formule, /TTC ÷ \(1 \+ 20 %\)/);
  }
  // Avant (éteint) : 5 500 lu HT → CA 1 636 250 (inchangé).
  assert.equal(entreePage(assAscain(), ASCAIN_SDP, ASCAIN_SHAB, 'eteint').caAncien, 1_636_250);
});

test('q. 3 — commercialisation partielle : le prix TTC est aussi ramené au HT (montant global)', () => {
  const a = { ...assAscain(), commercialisationPct: 50 };
  const { entree } = entreePage(a, ASCAIN_SDP, ASCAIN_SHAB, 'unique');
  assert.equal(calculerBilanPageUnique(entree, { prixVenteTtc: true }).caTotal, 681_770.83);
});

// ── 3. Décision q. 4 — fonds propres ─────────────────────────────────────────

test('q. 4 — fonds propres saisis transmis au moteur unique (encours, intérêts, TRI)', () => {
  const { entree } = entreePage(assAscain(), ASCAIN_SDP, ASCAIN_SHAB, 'unique');
  const sans = calculerBilanPageUnique(entree, { prixVenteTtc: true });
  const avec = calculerBilanPageUnique(entree, { prixVenteTtc: true, fondsPropresSaisisEur: 300_000 });
  const direct = calculerBilanUnique({ ...entreesDepuisPage(entree, { encours: true, parkingDansCout: true, fondsPropresEur: 300_000 }) });
  assert.equal(avec.fondsPropresSource, 'saisi');
  assert.equal(avec.fondsPropresTriEur, 300_000);
  assert.ok(avec.intercalaires < sans.intercalaires, 'l’apport réduit l’encours du crédit');
  assert.equal(direct.recettes[0].montantHT.valeur, 1_636_250); // sans la base TTC, le moteur lirait 5 500 HT
  assert.equal(avec.resultat.indicateurs.fondsPropres.valeur >= 300_000, true);
  assert.equal(avec.triFondsPropresPct, avec.resultat.tri.fondsPropres.valeurPct);
  assert.equal(sans.fondsPropresSource, 'hypothese30');
  assert.equal(sans.fondsPropresTriEur, Math.round(0.3 * sans.coutTotal * 100) / 100);
  assert.match(ecartsIndicateurs({ margePct: 0, foncierMax: 0, triPct: 0 }, avec)[2].libelle, /^TRI \(fonds propres saisis : 300.000 €\)$/);
  assert.equal(ecartsIndicateurs({ margePct: 0, foncierMax: 0, triPct: 0 }, sans)[2].libelle, 'TRI (fonds propres = 30 % du coût)');
});

test('q. 4 — sans saisie : 30 % du coût marqué [H] et signalé ; saisie stockée par étude', () => {
  const h = fondsPropresPourTri('unique', null, 1_000_000);
  assert.equal(h.montant, 300_000);
  assert.equal(h.source, 'hypothese30');
  assert.match(h.libelle, /\[H\] : hypothèse 30 % du coût, aucun montant saisi$/);
  const s = fondsPropresPourTri('parallele', 150_000, 1_000_000);
  assert.deepEqual([s.montant, s.source], [150_000, 'saisi']);
  assert.match(s.libelle, /^Fonds propres saisis 150.000 €$/);
  assert.equal(fondsPropresPourTri('parallele', 0, 1_000_000).source, 'hypothese30');
  assert.equal(cleFondsPropres('e1'), 'mimmoza.bilan.fonds_propres_eur.e1');
  assert.deepEqual([lireFondsPropresStockes(null), lireFondsPropresStockes(''), lireFondsPropresStockes('abc'), lireFondsPropresStockes('-5'), lireFondsPropresStockes('120000')], [null, null, null, null, 120_000]);
  const src = lire('./BilanPromoteurPage.tsx');
  assert.match(src, /const fpTri = fondsPropresPourTri\(modeBilan, fondsPropresSaisis, computed\.coutTotal\);\n\s*const fondsPropres = fpTri\.montant;/);
  assert.match(src, /placeholder="vide = 30 % du coût \[H\]"/);
});

// ── 4. Décision q. 5 — Excel du rapport ──────────────────────────────────────

function modeleCasA(): ModeleRapport {
  const m = construireModeleRapport({ objectif: null, type: 'conception' }, { titre: 'Essai', terrains: [{ idu: '93048000XX0001', commune: 'Montreuil', surface_m2: CAS_A.terrain }] })!;
  const f = (v: number) => v / 100;
  const e: Record<string, number | null> = {
    nb_logements: null, shab_m2: shabDe(CAS_A), sdp_m2: CAS_A.sdp, prix_vente_libre_eur_m2_shab: 5000, part_lls_pct: 0, prix_cession_lls_eur_m2_shab: null,
    cout_travaux_eur_m2_sdp: 2000, honoraires_pct_travaux: f(10), aleas_pct_travaux: f(5), demolition_eur: 30_000, vrd_eur: 50_000, taxes_urbanisme_eur: 100_000,
    commercialisation_pct_ca: f(2), frais_financiers_pct_ca: f(3), frais_acquisition_pct_foncier: f(8), marge_cible_pct_ca: f(15),
  };
  for (const k of Object.keys(m.hypotheses)) m.hypotheses[k as keyof typeof m.hypotheses] = { valeur: e[k] ?? null, source: 'cas A d’essai' };
  return m;
}
const formules = (ws: { eachRow: (f: (r: { eachCell: (g: (c: { value: unknown }) => void) => void }) => void) => void }) => {
  let n = 0; ws.eachRow((r) => r.eachCell((c) => { if (c.value && typeof c.value === 'object' && 'formula' in (c.value as object)) n++; })); return n;
};
function ligneDe(ws: { eachRow: (f: (r: { getCell: (i: number) => { value: unknown } }) => void) => void }, libelle: string) {
  let trouve: unknown[] | null = null;
  ws.eachRow((r) => { if (!trouve && r.getCell(1).value === libelle) trouve = [1, 2, 3, 4].map((i) => r.getCell(i).value); });
  return trouve as unknown[] | null;
}

test('q. 5 — Excel « unique » : onglet « Bilan » en valeurs du moteur unique (montant, mode de calcul, provenance), plus aucune formule', async () => {
  const m = modeleCasA();
  const u = construireClasseurBilan(m, 'unique');
  assert.deepEqual(u.worksheets.map((w) => w.name), ['Hypothèses', 'Bilan', 'Sensibilité', 'Sources & limites', FEUILLE_MOTEUR_UNIQUE, FEUILLE_BILAN_UNIQUE]);
  const b = u.getWorksheet(FEUILLE_BILAN)!;
  assert.equal(formules(b), 0);
  const cf = ligneDe(b, 'Charge foncière admissible')!;
  assert.equal(cf[1], 744_903.74);
  assert.match(String(cf[2]), /\S/); // formule de calcul en texte
  assert.match(String(cf[3]), /^calculé \(marge cible 15 % du CA\)$/);
  const interets = ligneDe(b, 'Intérêts sur l\'encours')!;
  assert.ok(typeof interets[1] === 'number' && interets[1] > 0);
  assert.match(String(interets[2]), /\S/);
  let h = 0; b.eachRow((r) => { if (String(r.getCell(4).value).startsWith('[H]')) h++; });
  assert.ok(h > 0, 'les défauts du moteur sont marqués [H]');
  assert.equal(ligneDe(b, 'Chiffre d’affaires HT')![1], bilanReboursUnique(calculerBilanEntrees(m)).bilan!.indicateurs.caHT.valeur);
  // Sensibilité : valeurs du moteur unique, case centrale = charge foncière de l'onglet « Bilan ».
  const s = u.getWorksheet(FEUILLE_SENSI)!;
  assert.equal(formules(s), 0);
  assert.equal(s.getCell(4 + 1 + 2, 3 + 2).value, 744_903.74);
  assert.equal(s.getCell(5, 3).value, chargeFonciereSensibiliteUnique(calculerBilanEntrees(m), -0.1, -0.1));
  // Le classeur s'écrit (cellules fusionnées cohérentes).
  const buf = await u.xlsx.writeBuffer();
  assert.ok(buf.byteLength > 1000);
});

test('q. 5 — Excel « parallele » : onglet « Bilan » toujours en formules (ancienne règle) + onglet d’écarts', () => {
  const m = modeleCasA();
  const p = construireClasseurBilan(m, 'parallele');
  assert.ok(formules(p.getWorksheet(FEUILLE_BILAN)!) > 20);
  assert.ok(formules(p.getWorksheet(FEUILLE_SENSI)!) > 20);
  assert.equal(Math.round((p.getWorksheet(FEUILLE_BILAN)!.getCell(LIGNES_BILAN.chargeFonciere, 4).value as { result: number }).result), 862_333);
  assert.ok(p.getWorksheet(FEUILLE_MOTEUR_UNIQUE));
  assert.equal(p.getWorksheet(FEUILLE_BILAN_UNIQUE), undefined);
});

test('q. 5 — Excel « unique », hypothèse indispensable vide : « Bilan incomplet », manques listés, aucune charge foncière inventée', () => {
  const m = modeleCasA();
  m.hypotheses.prix_vente_libre_eur_m2_shab = { valeur: null, source: null } as never;
  const b = construireClasseurBilan(m, 'unique').getWorksheet(FEUILLE_BILAN)!;
  let incomplet = false; b.eachRow((r) => { if (String(r.getCell(1).value).startsWith('Bilan incomplet')) incomplet = true; });
  assert.ok(incomplet);
  assert.equal(ligneDe(b, 'Charge foncière admissible'), null);
  assert.equal(calculerBilan(calculerBilanEntrees(m)).chargeFonciere, null);
});

function calculerBilanEntrees(m: ModeleRapport) { const t = m.terrains[0]; return entreesDepuisJeu(hypothesesTerrain(m, t), t.surface_m2); }
