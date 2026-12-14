// src/spaces/promoteur/shared/marche-melanges-5.test.ts — MARCHE-MELANGES-5 (14/12/2026)
// Lancement : node --import ./scripts/crochets-tests.mjs --test src/spaces/promoteur/shared/marche-melanges-5.test.ts
// Médianes DVF « tous biens » encore utilisées comme prix (Bilan : charge foncière « marché » ; Évaluation ; PDF ;
// mapper ; études enregistrées sans segments). VITE_ETUDE_MARCHE_SEGMENTS=actif → segment ou « insuffisant » dit ;
// éteint → expressions d'avant, à l'identique.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { messageReferenceAbsente, prixNeufSegmenteEtude, referenceMarchePourBilan } from "./prixNeufEtude";
import { carteAncienEvaluation, carteNeufEvaluation, ETIQUETTE_TOUS_BIENS, sourcePrixSortie } from "./marcheEvaluation";
import { estimerPrixNeufM2 } from "./prixNeuf";
import { cellulePrixAncienPdf, libellePrixMoyenTransactionsPdf } from "../services/promoteurPdf.prixAncien";
import { generatePromoteurSynthese } from "../services/generatePromoteurSynthese";
import { mapToPromoteurSynthese } from "../services/promoteurSynthese.mapper";
import type { PromoteurRawInput } from "../services/promoteurSynthese.types";
import { relanceSegmentsProposee, LIBELLE_BOUTON_RELANCE } from "../etudes/marche/utils/relanceSegments";

// Étude figée d'Ascain — chiffres de l'extrait RÉEL des tests MM3 (handler complet, vue dvf) : 44 ventes ; médiane tous biens
// 4 911, moyenne tous biens 6 904 ; neuf (VEFA) 0 vente lue par type ; ancien appartements 9 ventes (insuffisant) ;
// ancien maisons 4 110 (18 ventes). Vérifié contre le handler par market-study-promoteur-v1/marche-melanges-5.test.ts.
const SEG0 = { transactions: 0, statut: "insuffisant", mediane: null, fourchette: null, du: null, au: null };
const DVF_ASCAIN = { nb_transactions: 44, prix_m2_median: 4911, prix_m2_moyen: 6904, segments_dvf: { parType: { neuf: { Appartement: SEG0, Maison: SEG0 }, ancien: {} } } };
const SEG_APP = { segment: "ancien", type_local: "Appartement", statut: "insuffisant", transactions: 9, mediane: null };
const SEG_MAI = { segment: "ancien", type_local: "Maison", statut: "ok", transactions: 18, mediane: 4110 };
const rep = (mi: Record<string, unknown> | null, dvf: Record<string, unknown> = DVF_ASCAIN) =>
  ({ meta: { project_type: "logement" }, core: { dvf }, specific: { marche_immobilier: { prix_m2_neuf: null, ...(mi ?? { prix_m2_ancien: 4911 }) } } });
const etude = (mi: Record<string, unknown> | null, dvf?: Record<string, unknown>) => ({ prix_m2_median: 4911, prix_m2_neuf: null, prix_m2_ancien: null, raw_data: rep(mi, dvf) });
const AVANT = etude(null, { nb_transactions: 44, prix_m2_median: 4911, prix_m2_moyen: 6904 });
const COLLECTIF = etude({ prix_m2_ancien: null, prix_m2_ancien_statut: "insuffisant", prix_m2_ancien_type_local: "Appartement", prix_m2_ancien_segments: [SEG_APP] });
const MAISONS = etude({ prix_m2_ancien: 4110, prix_m2_ancien_statut: "ok", prix_m2_ancien_type_local: "Maison", prix_m2_ancien_segments: [SEG_MAI] });
const PAR_TYPE = etude({ prix_m2_ancien: null, prix_m2_ancien_statut: "par_type", prix_m2_ancien_type_local: null, prix_m2_ancien_segments: [SEG_APP, SEG_MAI] });
const NON_DISPO = etude({ prix_m2_ancien: null, prix_m2_ancien_statut: "non_disponible", prix_m2_ancien_type_local: null }, { nb_transactions: 0, prix_m2_median: null });
// Segment neuf publié : valeur FICTIVE (aucune vente réelle de nos extraits n'atteint le seuil de 10 VEFA) — test de logique.
const NEUF_FICTIF = { transactions: 12, statut: "ok", mediane: 5500, fourchette: null, du: null, au: null };
const COLLECTIF_NEUF_OK = etude({ prix_m2_ancien: null, prix_m2_ancien_statut: "insuffisant", prix_m2_ancien_type_local: "Appartement", prix_m2_ancien_segments: [SEG_APP] },
  { ...DVF_ASCAIN, segments_dvf: { parType: { neuf: { Appartement: NEUF_FICTIF, Maison: SEG0 }, ancien: {} } } });
const TOUS_BIENS = [4911, 6904];

// ── 1. Bilan — référence de la charge foncière « marché » ────────────────────
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const avant = (study: any, marcheFromLS: any, dvfStudy: { prixMoyen: number | null }) =>
  study?.marche?.prix_m2_neuf ?? (marcheFromLS?.prices?.median_eur_m2 ?? null) ?? dvfStudy.prixMoyen ?? (marcheFromLS?.dvf?.prix_m2_median ?? null);

test("Bilan éteint : référence identique à l'expression d'avant (et même valeur pour le score)", () => {
  const etudes = [undefined, null, {}, AVANT, COLLECTIF, MAISONS, PAR_TYPE, NON_DISPO, COLLECTIF_NEUF_OK, { prix_m2_neuf: 6100 }, { prix_m2_neuf: 0 }];
  const ls = [null, {}, { prices: { median_eur_m2: 4500 } }, { dvf: { prix_m2_median: 4911 } }, { prices: { median_eur_m2: null }, dvf: { prix_m2_median: 0 } }];
  const moyennes = [null, 6904, 0];
  let n = 0;
  for (const m of etudes) for (const l of ls) for (const pm of moyennes) for (const choix of [false, true]) {
    const r = referenceMarchePourBilan(false, { prixNeufEtude: m?.prix_m2_neuf, medianePricesLS: l?.prices?.median_eur_m2, prixMoyenEtude: pm,
      medianeDvfLS: l?.dvf?.prix_m2_median, marcheEtude: m, prixVente: 5200, prixVenteCommeReference: choix });
    const attendu = avant(m === undefined ? undefined : { marche: m }, l, { prixMoyen: pm });
    assert.equal(r.prix, attendu); assert.equal(r.prixPourScore, attendu);
    assert.equal(r.detail, undefined); assert.equal(r.source, "avant");
    n++;
  }
  assert.equal(n, 330);
});

test("Bilan allumé, Ascain figé : AVANT 6 904 €/m² (moyenne tous biens) → charge foncière 1 035,6 €/m² SDP ; APRÈS aucune référence, « insuffisant » dit", () => {
  const entrees = { prixNeufEtude: COLLECTIF.prix_m2_neuf, medianePricesLS: undefined, prixMoyenEtude: 6904, medianeDvfLS: undefined, marcheEtude: COLLECTIF, prixVente: 5200 };
  const a = referenceMarchePourBilan(false, entrees);
  assert.equal(a.prix, 6904);
  assert.equal(Math.round(a.prix! * 0.15 * 10) / 10, 1035.6);
  const b = referenceMarchePourBilan(true, entrees);
  assert.deepEqual([b.prix, b.prixPourScore, b.source], [null, null, null]);
  assert.deepEqual(b.detail, { statut: "insuffisant", aSaisir: true, texte: "Neuf (VEFA) · appartements : insuffisant (0 vente VEFA DVF)" });
  assert.equal(messageReferenceAbsente(b.detail!), "Charge foncière de marché non calculée — Neuf (VEFA) · appartements : insuffisant (0 vente VEFA DVF) "
    + "(les ventes VEFA déclarées sans surface ne sont pas comptées par DVF). Saisissez votre prix de vente du neuf (champ « Prix de vente ») "
    + "et choisissez de le prendre comme référence, ou relancez l’étude de marché. Aucune médiane DVF « tous biens » n’est utilisée.");
});

test("Bilan allumé : jamais de repli sur une médiane / moyenne tous biens, quel que soit le statut", () => {
  for (const m of [AVANT, COLLECTIF, MAISONS, PAR_TYPE, NON_DISPO, undefined]) {
    const r = referenceMarchePourBilan(true, { prixNeufEtude: 6100, medianePricesLS: 4500, prixMoyenEtude: 6904, medianeDvfLS: 4911, marcheEtude: m, prixVente: 5200 });
    assert.equal(r.prix, null); assert.equal(r.prixPourScore, null);
    assert.ok(r.detail!.aSaisir);
  }
  assert.equal(prixNeufSegmenteEtude(AVANT).detail.statut, "non_segmente");
  assert.equal(prixNeufSegmenteEtude(MAISONS).detail.texte, "Neuf (VEFA) · maisons : insuffisant (0 vente VEFA DVF)");
  assert.equal(prixNeufSegmenteEtude(PAR_TYPE).detail.texte, "Neuf (VEFA) par type (type de projet non précisé) — appartements : insuffisant (0 vente VEFA DVF) ; maisons : insuffisant (0 vente VEFA DVF)");
  assert.equal(prixNeufSegmenteEtude(NON_DISPO).detail.texte, "Neuf : non disponible (DVF non lu)");
});

test("Bilan allumé : segment neuf publié → référence (et score) ; prix de vente seulement sur choix, jamais pour le score", () => {
  const ok = referenceMarchePourBilan(true, { prixNeufEtude: null, medianePricesLS: null, prixMoyenEtude: 6904, medianeDvfLS: null, marcheEtude: COLLECTIF_NEUF_OK, prixVente: 5200 });
  assert.deepEqual([ok.prix, ok.prixPourScore, ok.source], [5500, 5500, "neuf_segment"]);
  assert.equal(ok.detail!.texte, `Neuf (VEFA) · appartements : ${(5500).toLocaleString("fr-FR")} €/m² (12 ventes VEFA DVF)`);
  const choisi = referenceMarchePourBilan(true, { prixNeufEtude: null, medianePricesLS: null, prixMoyenEtude: 6904, medianeDvfLS: null, marcheEtude: COLLECTIF, prixVente: 5200, prixVenteCommeReference: true });
  assert.deepEqual([choisi.prix, choisi.prixPourScore, choisi.source], [5200, null, "prix_vente_choisi"]);
  const pasChoisi = referenceMarchePourBilan(true, { prixNeufEtude: null, medianePricesLS: null, prixMoyenEtude: 6904, medianeDvfLS: null, marcheEtude: COLLECTIF, prixVente: 5200, prixVenteCommeReference: false });
  assert.equal(pasChoisi.prix, null);
  assert.equal(referenceMarchePourBilan(true, { prixNeufEtude: null, medianePricesLS: null, prixMoyenEtude: null, medianeDvfLS: null, marcheEtude: COLLECTIF, prixVente: 0, prixVenteCommeReference: true }).prix, null);
});

test("Page Bilan : la référence passe par referenceMarchePourBilan ; le score prix lit prixPourScore", () => {
  const src = readFileSync(new URL("../bilan-promoteur/BilanPromoteurPage.tsx", import.meta.url), "utf8");
  assert.ok(src.includes("const refMarche = referenceMarchePourBilan(ETUDE_MARCHE_SEGMENTS_ACTIF, {"));
  assert.ok(src.includes("const marketPriceRef = refMarche.prix;"));
  assert.ok(src.includes("const hasPrix = !!(marketPriceRefScore && marketPriceRefScore > 0 && ass.salePriceEurM2Hab > 0);"));
  assert.ok(src.includes("(ass.salePriceEurM2Hab / (marketPriceRefScore as number) - 1)"));
  assert.ok(!src.includes("(marcheFromLS?.dvf?.prix_m2_median ?? null);"), "plus de repli mêlé en dur");
  assert.ok(src.includes("const chargeFonciereMarcheEurM2Sdp = marketPriceRef && marketPriceRef > 0 ? marketPriceRef * 0.15 : null;"), "formule inchangée");
});

// ── 2. Évaluation, PDF, mapper ───────────────────────────────────────────────
test("Évaluation éteinte : cartes d'avant (titre, valeur, libellé de l'estimation) ; source du prix de sortie identique", () => {
  for (const med of [4911, null]) for (const m of [undefined, AVANT, COLLECTIF, MAISONS]) {
    assert.deepEqual(carteAncienEvaluation(false, m, med), { titre: "Médian ancien DVF", lignes: [{ libelle: null, prix: med, mention: null }], note: null });
    const est = estimerPrixNeufM2(null, med);
    assert.deepEqual(carteNeufEvaluation(false, m, med), { titre: "Prix marché neuf", lignes: [{ libelle: null, prix: est ? est.prixM2 : null, mention: null }], note: est ? est.label : null });
  }
  for (const o of ["étude marché", "DVF étude marché", "DVF local"]) assert.equal(sourcePrixSortie(false, "Estimé : médiane DVF ancien +20 %", o), `Estimé : médiane DVF ancien +20 % (${o})`);
});

test("Évaluation allumée : segment ancien / neuf de l'étude, ou médiane étiquetée « tous biens » ; « insuffisant » au lieu de « — »", () => {
  const c1 = carteAncienEvaluation(true, AVANT, 4911);
  assert.deepEqual(c1, { titre: "Médian DVF tous biens", lignes: [{ libelle: null, prix: 4911, mention: null }], note: ETIQUETTE_TOUS_BIENS });
  assert.deepEqual(carteAncienEvaluation(true, MAISONS, 4911).lignes, [{ libelle: "Ancien · maisons", prix: 4110, mention: null }]);
  assert.deepEqual(carteAncienEvaluation(true, COLLECTIF, 4911).lignes, [{ libelle: "Ancien · appartements", prix: null, mention: "insuffisant" }]);
  assert.equal(carteAncienEvaluation(true, PAR_TYPE, 4911).lignes.length, 2);
  const n1 = carteNeufEvaluation(true, COLLECTIF, 4911);
  assert.equal(n1.lignes[0].prix, 5893);
  assert.equal(n1.note, "Estimé : médiane DVF tous biens (neuf et ancien mêlés) +20 % — Neuf (VEFA) · appartements : insuffisant (0 vente VEFA DVF)");
  assert.deepEqual(carteNeufEvaluation(true, COLLECTIF, null).lignes[0], { libelle: null, prix: null, mention: "insuffisant" });
  assert.deepEqual(carteNeufEvaluation(true, NON_DISPO, null).lignes[0].mention, "non disponible");
  assert.equal(carteNeufEvaluation(true, COLLECTIF_NEUF_OK, 4911).lignes[0].prix, 5500);
  assert.equal(sourcePrixSortie(true, "Estimé : médiane DVF ancien +20 %", "DVF étude marché"), "Estimé : médiane DVF tous biens (neuf et ancien mêlés) +20 % (DVF étude marché)");
  const ev = readFileSync(new URL("../pages/EvaluationPage.tsx", import.meta.url), "utf8");
  assert.ok(ev.includes("const ETUDE_MARCHE_SEGMENTS_ACTIF = etudeMarcheSegmentsActive(import.meta.env);"));
  assert.ok(ev.includes("{!ETUDE_MARCHE_SEGMENTS_ACTIF ? ("));
});

test("PDF : sans statut → « Prix ancien moyen » / « N/A » (d'avant) ; avec statut → segment ou « insuffisant » / « non disponible »", () => {
  const f = (n: number) => n.toLocaleString("fr-FR");
  assert.deepEqual(cellulePrixAncienPdf({ prixAncienMoyenM2: 0 }, f), { label: "Prix ancien moyen", valeur: "N/A", present: false });
  assert.deepEqual(cellulePrixAncienPdf({ prixAncienMoyenM2: 4911 }, f), { label: "Prix ancien moyen", valeur: `${f(4911)} EUR/m2`, present: true });
  assert.deepEqual(cellulePrixAncienPdf({ prixAncienMoyenM2: 0, prixAncienStatut: "insuffisant" }, f), { label: "Prix ancien (segment DVF)", valeur: "insuffisant", present: false });
  assert.equal(cellulePrixAncienPdf({ prixAncienMoyenM2: 0, prixAncienStatut: "non_segmente" }, f).valeur, "non disponible");
  assert.equal(cellulePrixAncienPdf({ prixAncienMoyenM2: 0, prixAncienStatut: "par_type" }, f).valeur, "par type");
  assert.equal(cellulePrixAncienPdf({ prixAncienMoyenM2: 4110, prixAncienStatut: "ok" }, f).valeur, `${f(4110)} EUR/m2`);
  assert.equal(libellePrixMoyenTransactionsPdf({}), "Prix moyen");
  assert.equal(libellePrixMoyenTransactionsPdf({ prixAncienStatut: "ok" }), "Prix moyen tous biens");
});

const brut = (marche: PromoteurRawInput["marche"]): PromoteurRawInput => ({
  foncier: { commune: "64065", surfaceTerrain: 1200, prixAcquisition: 300000 },
  conception: { surfacePlancher: 900, nbLogements: 12, nbNiveaux: 3, hauteurProjet: 10 },
  marche, evaluation: { prixVenteM2: 5200 },
  bilan: { coutFoncier: 300000, coutTravaux: 1800000, chiffreAffaires: 4300000, margeNette: 400000, margeNettePercent: 9.3 },
} as PromoteurRawInput);
const DETAIL = { statut: "insuffisant" as const, texte: "Ancien · appartements : insuffisant (9 ventes DVF) — prix de l'ancien à saisir si nécessaire", aSaisir: true };

test("Synthèse : `prixAncienStatut` seulement avec le détail (allumé) ; mapper : le segment ne remplace plus la moyenne de toutes les ventes", () => {
  const off = generatePromoteurSynthese(brut({ prixNeufM2: 5200, prixAncienM2: 4911, nbTransactionsDvf: 44 }));
  assert.ok(!("prixAncienStatut" in off.marche));
  const on = generatePromoteurSynthese(brut({ prixNeufM2: 5200, nbTransactionsDvf: 44, prixAncienDetail: DETAIL }));
  assert.equal((on.marche as { prixAncienStatut?: string }).prixAncienStatut, "insuffisant");
  // mapper (non appelé par l'application à ce jour) : éteint, `prixMoyenDvf ?? prixAncien` ; allumé, pas de segment à la place.
  assert.equal(mapToPromoteurSynthese(brut({ prixAncienM2: 4911 })).marche.transactionsRecentes.prixMoyenM2, 4911);
  assert.equal(mapToPromoteurSynthese(brut({ prixAncienM2: 4911, prixMoyenDvf: 6904 })).marche.transactionsRecentes.prixMoyenM2, 6904);
  assert.equal(mapToPromoteurSynthese(brut({ prixAncienM2: 4110, prixAncienDetail: { ...DETAIL, statut: "ok", aSaisir: false } })).marche.transactionsRecentes.prixMoyenM2, 0);
});

// ── 3. Études enregistrées sans segments : bouton de relance ─────────────────
test("Marché : relance proposée seulement allumé, étude « logement » avec ventes et sans segments ; jamais automatique", () => {
  assert.equal(relanceSegmentsProposee(false, AVANT.raw_data), false);
  assert.equal(relanceSegmentsProposee(true, AVANT.raw_data), true);
  for (const e of [COLLECTIF, MAISONS, PAR_TYPE, NON_DISPO]) assert.equal(relanceSegmentsProposee(true, e.raw_data), false);
  assert.equal(relanceSegmentsProposee(true, { ...AVANT.raw_data, meta: { project_type: "ehpad" } }), false);
  assert.equal(relanceSegmentsProposee(true, { ...AVANT.raw_data, core: { dvf: { nb_transactions: 0 } } }), false);
  assert.equal(relanceSegmentsProposee(true, null), false);
  const src = readFileSync(new URL("../etudes/marche/MarchePage.tsx", import.meta.url), "utf8");
  assert.ok(src.includes("<MarketStudyResults data={analysisResult} onRelancer={ETUDE_MARCHE_SEGMENTS_ACTIF ? handleSubmit : undefined} />"));
  assert.ok(src.includes("{onRelancer && relanceSegmentsProposee(ETUDE_MARCHE_SEGMENTS_ACTIF, data) && ("));
  assert.ok(src.includes("<button type=\"button\" onClick={onRelancer}"), "un clic, aucun appel automatique");
  assert.equal((src.match(/onRelancer\b/g) ?? []).length, 5, "aucun autre usage (pas d'appel dans un effet)");
  assert.equal(LIBELLE_BOUTON_RELANCE, "Relancer l'étude de marché pour obtenir le prix par segment");
  for (const v of TOUS_BIENS) assert.ok(!JSON.stringify(carteNeufEvaluation(true, COLLECTIF, null)).includes(String(v)));
});
