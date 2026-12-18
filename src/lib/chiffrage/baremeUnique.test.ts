// src/lib/chiffrage/baremeUnique.test.ts — BAREMES-UNIQUES-1 (17/12/2026). node --test (npm test).
// Module pur supabase/functions/_shared/finance/baremeUnique.ts + option `repereBareme` de dossierDepuisEntree
// (absente partout : dossier identique à l'octet).
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  baremeUniqueActif, baremeUniqueSiteActif, INTERRUPTEUR_BAREME_UNIQUE, referenceBareme, repereBareme, SDP_SUR_SHAB_HYPOTHESE,
  SEUIL_ECART_BAREMES_PCT, surfacesSdpShab,
} from "../../../supabase/functions/_shared/finance/baremeUnique.ts";
import { fourchetteReference } from "../../../supabase/functions/_shared/finance/controleCoutTravaux.ts";
import { dossierDepuisEntree } from "../maquette3d-bim/dossierProposition.ts";
import { ENTREE_ASCAIN } from "../maquette3d/__fixtures__/convergence-3d/ascain.ts";

describe("BAREMES-UNIQUES-1 — interrupteurs", () => {
  it("serveur et site : seule la valeur exacte « actif » allume", () => {
    assert.equal(baremeUniqueActif(() => undefined), false);
    assert.equal(baremeUniqueActif((k) => (k === INTERRUPTEUR_BAREME_UNIQUE ? "oui" : undefined)), false);
    assert.equal(baremeUniqueActif((k) => (k === INTERRUPTEUR_BAREME_UNIQUE ? "actif" : undefined)), true);
    assert.equal(baremeUniqueActif((k) => (k === "COPILOT_INTERRUPTEURS" ? "COPILOT_BAREME_UNIQUE" : undefined)), true);
    assert.equal(baremeUniqueSiteActif(undefined), false);
    assert.equal(baremeUniqueSiteActif({ VITE_BAREME_UNIQUE: "Actif" }), false);
    assert.equal(baremeUniqueSiteActif({ VITE_BAREME_UNIQUE: "actif" }), true);
    assert.equal(SEUIL_ECART_BAREMES_PCT, 10);
  });
});

describe("BAREMES-UNIQUES-1 — surfaces et référence", () => {
  it("SHAB ↔ SDP : mesurées, sinon déduites par l'hypothèse (dite)", () => {
    const m = surfacesSdpShab("collectif", { sdpM2: 1095, shabM2: 855 })!;
    assert.deepEqual([m.source, m.ratio_sdp_sur_shab], ["mesure", 1.28]);
    const h = surfacesSdpShab("collectif", { shabM2: 1000 })!;
    assert.deepEqual([h.source, h.sdp_m2, h.ratio_sdp_sur_shab], ["hypothese", 1280, SDP_SUR_SHAB_HYPOTHESE.collectif]);
    assert.match(h.phrase, /hypothèse Mimmoza collectif, à valider/);
    assert.equal(surfacesSdpShab("maison", { sdpM2: 110 })!.shab_m2, 110);
    assert.equal(surfacesSdpShab("maison", {}), null);
    assert.equal(surfacesSdpShab("maison", { sdpM2: -3, shabM2: Number.NaN }), null);
  });

  it("la référence est la fourchette du contrôle du coût (même fonction), indexation en plus seulement si donnée", () => {
    for (const [t, n, z] of [["collectif", 2, "B1"], ["collectif", 5, "A"], ["maison", 2, "C"], ["collectif", null, null]] as const) {
      const r = referenceBareme({ typologie: t, niveaux: n, zone: z });
      const f = fourchetteReference(t === "maison" ? "maison_individuelle" : "collectif", n, null, z);
      assert.deepEqual([r.bas_eur_m2_sdp, r.central_eur_m2_sdp, r.haut_eur_m2_sdp], [f.bas_eur_m2_sdp, f.central_eur_m2_sdp, f.haut_eur_m2_sdp]);
      assert.ok(r.suppositions.includes("valeur avril 2026 non réindexée (BT01)"));
    }
    const k = referenceBareme({ typologie: "collectif", niveaux: 2, zone: "B2", coefIndexation: 1.1 });
    assert.equal(k.central_eur_m2_sdp, 2145);
  });

  it("repère barème d'Ascain (B1) : 1 404 €/m² SDP hors lots 01 et 18, −35 % du centre, sous la fourchette", () => {
    const r = repereBareme({ montantHT: 1599341.19, lotsExclusHT: 61917.62, sdpM2: 1095, shabM2: 855, typologie: "collectif", niveaux: 2, zone: "B1" })!;
    assert.equal(r.montant_compare_eur, 1537423.57);
    assert.equal(r.cout_eur_m2_sdp, 1404.04);
    assert.equal(r.cout_eur_m2_shab, 1798.16);
    assert.equal(r.reference.central_eur_m2_sdp, 2145);
    assert.equal(r.reference.central_eur_m2_shab, Math.round(2145 * 1.28 * 100) / 100);
    assert.equal(r.position, "sous_fourchette");
    assert.equal(r.hors_seuil, true);
    assert.equal(r.ecart_au_central_pct, -34.5);
    assert.match(r.phrases[0], /1 404 €\/m² SDP et 1 798 €\/m² SHAB/);
    assert.match(r.phrases.at(-1)!, /à valider par un économiste/);
    assert.equal(repereBareme({ montantHT: 0, sdpM2: 100, typologie: "maison", niveaux: 1 }), null);
  });
});

describe("BAREMES-UNIQUES-1 — dossier de la proposition (M12a / vue BIM)", () => {
  const o = { emisLe: "2026-12-17T10:00:00.000Z", departement: "64" };
  it("option absente ou nulle : dossier IDENTIQUE (interrupteur éteint = sortie d'avant)", () => {
    const avant = dossierDepuisEntree(ENTREE_ASCAIN, o);
    assert.deepEqual(dossierDepuisEntree(ENTREE_ASCAIN, { ...o, repereBareme: null }), avant);
    assert.ok(avant.ok && !("repere_bareme" in avant.dossier));
    assert.equal(JSON.stringify(dossierDepuisEntree(ENTREE_ASCAIN, o)), JSON.stringify(avant));
  });
  it("option donnée : repère ajouté, deux constats en plus, AUCUN montant changé", () => {
    const avant = dossierDepuisEntree(ENTREE_ASCAIN, o);
    const apres = dossierDepuisEntree(ENTREE_ASCAIN, { ...o, repereBareme: { zone: "B1" } });
    assert.ok(avant.ok && apres.ok);
    assert.deepEqual(apres.dossier.chiffrage, avant.dossier.chiffrage);
    assert.deepEqual(apres.dossier.dpgf, avant.dossier.dpgf);
    assert.equal(apres.dossier.constats.length, avant.dossier.constats.length + 2);
    const r = apres.dossier.repere_bareme!;
    assert.equal(r.surfaces.source, "mesure");
    assert.equal(r.cout_eur_m2_sdp, 1406.61); // À VALIDER PAR ALBÉ (ESCALIER-1) : 1 404,04 avant (SDP approchée 1 095 → 1 093 m², trémies de 4,48 m)
    assert.equal(r.lots_exclus_eur, 61917.62);
    assert.ok(r.phrases.some((p) => /Non compté dans le chiffrage détaillé/.test(p)));
  });
});
