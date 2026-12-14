// src/spaces/promoteur/shared/marche-melanges-4.test.ts — MARCHE-MELANGES-4 (14/12/2026)
// Lancement : node --import ./scripts/crochets-tests.mjs --test src/spaces/promoteur/shared/marche-melanges-4.test.ts
// Bilan et Synthèse promoteur : plus de médiane DVF « tous biens » sous l'étiquette « prix ancien » quand
// VITE_ETUDE_MARCHE_SEGMENTS=actif. Éteint : expressions d'avant, à l'identique.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { prixAncienPourBilan, prixAncienPourSynthese, prixAncienSegmenteEtude } from "./prixAncienEtude";
import { generatePromoteurSynthese } from "../services/generatePromoteurSynthese";
import type { PromoteurRawInput } from "../services/promoteurSynthese.types";

// Réponses enregistrées de market-study-promoteur-v1 (`study.marche.raw_data`) — chiffres de l'extrait réel d'Ascain des
// tests MARCHE-MELANGES-3 : tous biens 4 911 ; ancien maisons 4 110 (18 ventes) ; ancien appartements 9 ventes → insuffisant.
const SEG_APP = { segment: "ancien", type_local: "Appartement", statut: "insuffisant", transactions: 9, mediane: null };
const SEG_MAI = { segment: "ancien", type_local: "Maison", statut: "ok", transactions: 18, mediane: 4110 };
const reponse = (mi: Record<string, unknown> | null) => ({ core: { dvf: { prix_m2_median: 4911 } }, specific: { marche_immobilier: { prix_m2_neuf: null, ...(mi ?? { prix_m2_ancien: 4911 }) } } });
const etude = (prixAncien: number | null, mi: Record<string, unknown> | null) => ({ prix_m2_median: 4911, prix_m2_ancien: prixAncien, raw_data: reponse(mi) });
const AVANT = etude(4911, null); // étude enregistrée avant le prix par segment (prix_m2_ancien = médiane tous biens)
const COLLECTIF = etude(null, { prix_m2_ancien: null, prix_m2_ancien_statut: "insuffisant", prix_m2_ancien_type_local: "Appartement", prix_m2_ancien_segments: [SEG_APP], prix_m2_ancien_source: "DVF" });
const MAISONS = etude(4110, { prix_m2_ancien: 4110, prix_m2_ancien_statut: "ok", prix_m2_ancien_type_local: "Maison", prix_m2_ancien_segments: [SEG_MAI], prix_m2_ancien_source: "DVF" });
const PAR_TYPE = etude(null, { prix_m2_ancien: null, prix_m2_ancien_statut: "par_type", prix_m2_ancien_type_local: null, prix_m2_ancien_segments: [SEG_APP, SEG_MAI], prix_m2_ancien_source: "DVF" });
const NON_DISPO = etude(null, { prix_m2_ancien: null, prix_m2_ancien_statut: "non_disponible", prix_m2_ancien_type_local: null, prix_m2_ancien_source: "DVF non lu" });
const TOUS_BIENS = 4911;

test("Bilan éteint : identique à l'expression d'avant (prix_m2_ancien ?? médiane DVF du snapshot)", () => {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const avant = (study: any, dvfLS: any) => study?.marche?.prix_m2_ancien ?? (dvfLS?.prix_m2_median > 0 ? dvfLS.prix_m2_median : undefined) ?? undefined;
  const etudes = [undefined, null, {}, AVANT, COLLECTIF, MAISONS, PAR_TYPE, NON_DISPO, { prix_m2_ancien: 0 }];
  const snapshots = [undefined, null, {}, { prix_m2_median: TOUS_BIENS }, { prix_m2_median: 0 }, { prix_m2_median: null }];
  for (const m of etudes) for (const d of snapshots) {
    const r = prixAncienPourBilan(false, m, d?.prix_m2_median);
    assert.deepEqual(Object.keys(r), ["prix"], "éteint : aucune clé ajoutée");
    assert.equal(r.prix, avant(m === undefined ? undefined : { marche: m }, d));
  }
  // Le cas qui annulait la correction : étude allumée (null) → la médiane mêlée revenait. Éteint, c'est toujours le cas.
  assert.equal(prixAncienPourBilan(false, COLLECTIF, TOUS_BIENS).prix, TOUS_BIENS);
});

test("Synthèse éteinte : identique à l'expression d'avant (médiane Évaluation ?? médiane de l'étude)", () => {
  for (const ev of [undefined, 3800, 0]) for (const et of [undefined, TOUS_BIENS]) {
    const r = prixAncienPourSynthese(false, ev, et, COLLECTIF);
    assert.deepEqual(Object.keys(r), ["prix"]);
    assert.equal(r.prix, ev ?? et);
  }
});

test("Bilan allumé, prix_m2_ancien null : plus de repli sur la médiane tous biens ; « insuffisant », « par type », « non disponible »", () => {
  const c = prixAncienPourBilan(true, COLLECTIF, TOUS_BIENS);
  assert.equal(c.prix, undefined);
  assert.deepEqual(c.detail, { statut: "insuffisant", aSaisir: true, texte: "Ancien · appartements : insuffisant (9 ventes DVF) — prix de l'ancien à saisir si nécessaire" });
  const p = prixAncienPourBilan(true, PAR_TYPE, TOUS_BIENS);
  assert.equal(p.prix, undefined);
  assert.equal(p.detail?.statut, "par_type");
  assert.equal(p.detail?.texte, `Ancien par type (type de projet non précisé) — appartements : insuffisant (9 ventes DVF) ; maisons : ${(4110).toLocaleString("fr-FR")} €/m²`);
  const n = prixAncienPourBilan(true, NON_DISPO, TOUS_BIENS);
  assert.deepEqual([n.prix, n.detail?.statut, n.detail?.texte], [undefined, "non_disponible", "Ancien : non disponible (DVF non lu)"]);
  // Sans étude du tout : rien (pas la médiane du snapshot).
  assert.equal(prixAncienPourBilan(true, undefined, TOUS_BIENS).prix, undefined);
});

test("Allumé, étude enregistrée avant le prix par segment : sa valeur (médiane tous biens) n'est pas reprise", () => {
  const r = prixAncienSegmenteEtude(AVANT);
  assert.equal(r.prix, undefined);
  assert.equal(r.detail.statut, "non_segmente");
  assert.equal(r.detail.aSaisir, true);
});

test("Allumé, segment disponible : prix du segment ancien du type, étiqueté", () => {
  const b = prixAncienPourBilan(true, MAISONS, TOUS_BIENS);
  assert.equal(b.prix, 4110);
  assert.deepEqual(b.detail, { statut: "ok", aSaisir: false, texte: `Ancien · maisons : ${(4110).toLocaleString("fr-FR")} €/m²` });
  const s = prixAncienPourSynthese(true, 3800, TOUS_BIENS, MAISONS);
  assert.deepEqual(s, b, "la Synthèse ne reprend plus la médiane de l'Évaluation ni celle de l'étude");
  for (const e of [AVANT, COLLECTIF, MAISONS, PAR_TYPE, NON_DISPO]) {
    for (const r of [prixAncienPourBilan(true, e, TOUS_BIENS), prixAncienPourSynthese(true, TOUS_BIENS, TOUS_BIENS, e)]) {
      assert.notEqual(r.prix, TOUS_BIENS, "jamais la médiane tous biens");
    }
  }
});

// ── Texte de la synthèse (generatePromoteurSynthese) ─────────────────────────
const brut = (marche: PromoteurRawInput["marche"]): PromoteurRawInput => ({
  foncier: { commune: "64065", surfaceTerrain: 1200, prixAcquisition: 300000 },
  conception: { surfacePlancher: 900, nbLogements: 12, nbNiveaux: 3, hauteurProjet: 10 },
  marche,
  evaluation: { prixVenteM2: 5200 },
  bilan: { coutFoncier: 300000, coutTravaux: 1800000, chiffreAffaires: 4300000, margeNette: 400000, margeNettePercent: 9.3 },
} as PromoteurRawInput);
const MARCHE = { prixNeufM2: 5200, nbTransactionsDvf: 44, prixMoyenDvf: 5000, absorptionMensuelle: 2 };
const moduleMarche = (s: ReturnType<typeof generatePromoteurSynthese>) => (s.qualiteParModule ?? []).find((m) => m.module === "Marché")!;

test("Synthèse éteinte (pas de détail) : textes d'avant — « Prix ancien : X », « Prix médian DVF : X »", () => {
  const s = generatePromoteurSynthese(brut({ ...MARCHE, prixAncienM2: TOUS_BIENS }));
  assert.ok(moduleMarche(s).donneesPresentes.includes(`Prix ancien : ${TOUS_BIENS.toLocaleString("fr-FR")} €/m²`));
  const t = JSON.stringify(s);
  assert.ok(t.includes(`Prix médian DVF : ${TOUS_BIENS.toLocaleString("fr-FR")} EUR/m².`));
  const vide = generatePromoteurSynthese(brut({ ...MARCHE }));
  assert.ok(moduleMarche(vide).donneesManquantes.includes("Prix ancien/m²"));
});

test("Synthèse allumée : segment ou « insuffisant » affiché ; jamais « Prix médian DVF » sous l'étiquette ancien", () => {
  const ins = prixAncienPourBilan(true, COLLECTIF, TOUS_BIENS);
  const s1 = generatePromoteurSynthese(brut({ ...MARCHE, prixAncienM2: ins.prix, prixAncienDetail: ins.detail }));
  assert.ok(moduleMarche(s1).donneesManquantes.includes(`Prix ancien/m² — ${ins.detail!.texte}`));
  assert.ok(!JSON.stringify(s1).includes("Prix médian DVF"));
  assert.ok(!JSON.stringify(s1).includes(TOUS_BIENS.toLocaleString("fr-FR") + " €/m²"));
  const ok = prixAncienPourBilan(true, MAISONS, TOUS_BIENS);
  const s2 = generatePromoteurSynthese(brut({ ...MARCHE, prixAncienM2: ok.prix, prixAncienDetail: ok.detail }));
  assert.ok(moduleMarche(s2).donneesPresentes.includes(ok.detail!.texte));
  assert.ok(!JSON.stringify(s2).includes("Prix médian DVF"));
  const par = prixAncienPourBilan(true, PAR_TYPE, TOUS_BIENS);
  const s3 = generatePromoteurSynthese(brut({ ...MARCHE, prixAncienM2: par.prix, prixAncienDetail: par.detail }));
  assert.ok(moduleMarche(s3).donneesManquantes.includes(`Prix ancien/m² — ${par.detail!.texte}`));
});

test("Pages : le Bilan et la Synthèse passent par les fonctions de prixAncienEtude (plus de repli mêlé en dur)", () => {
  const bilan = readFileSync(new URL("../bilan-promoteur/BilanPromoteurPage.tsx", import.meta.url), "utf8");
  assert.ok(bilan.includes("prixAncienPourBilan(ETUDE_MARCHE_SEGMENTS_ACTIF, study?.marche, dvfLS?.prix_m2_median)"));
  assert.ok(!bilan.includes("prixAncienM2: study?.marche?.prix_m2_ancien ?? (dvfLS?.prix_m2_median"));
  const syn = readFileSync(new URL("../pages/PromoteurSynthesePage.tsx", import.meta.url), "utf8");
  assert.ok(syn.includes("prixAncienPourSynthese(ETUDE_MARCHE_SEGMENTS_ACTIF, evaluationDvf?.prixMedianDvf, studyMarcheDvf!.prixMedianDvf, (study as any)?.marche)"));
  assert.ok(!/prixAncienM2:\s*evaluationDvf\?\.prixMedianDvf/.test(syn));
  for (const src of [bilan, syn]) assert.ok(src.includes("etudeMarcheSegmentsActive(import.meta.env)"));
});
