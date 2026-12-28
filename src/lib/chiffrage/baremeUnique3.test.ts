// src/lib/chiffrage/baremeUnique3.test.ts — BAREME-UNIQUE-3 (28/12/2026). node --test (npm test).
// Décisions d'Albé D-BU2-1 (ligne « petit collectif simple »), D-BU2-3 (volets roulants par défaut dans un collectif
// proposé), D-BU2-4 (R+4 comparé sans parking, parking en poste à part). Tout est derrière COPILOT_BAREME_ALIGNE (éteint) :
// le contrôle ne lit ces règles qu'avec `alignement`, le quantitatif n'ajoute les volets qu'avec `voletsParDefaut`.
// Fixtures synthétiques seulement (assiette d'Ascain, terrain 60 × 40 m, maison de démonstration).
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { proposerPlan } from "../maquette3d/planPropose.ts";
import { ENTREE_ASCAIN } from "../maquette3d/__fixtures__/convergence-3d/ascain.ts";
import { EXTERIEUR_DEFAUT } from "../maquette3d/exterieur.ts";
import { HYP_VOLETS_DEFAUT, quantifierMaquette } from "../maquette3d-bim/quantitatifMaquette.ts";
import { chiffrerMaquette } from "../maquette3d-bim/chiffrageMaquetteBim.ts";
import { CONSTAT_VOLETS_DEFAUT, dossierDepuisEntree } from "../maquette3d-bim/dossierProposition.ts";
import { ENTREE_R4_30, maquettesCas } from "./comparaisonBaremes.ts";
import {
  BAREME_2026, BAREME_ALIGNE_3, COUT_PLACE_PARKING_ALIGNE, COUT_PLACE_SOUS_SOL, DEDUCTION_PARKING_R4, DERIVATION_PETIT_COLLECTIF, SEUIL_LOGEMENTS_PETIT_COLLECTIF,
  controlerCoutTravaux, ligneAlignee, type AlignementControle,
} from "../../../supabase/functions/_shared/finance/controleCoutTravaux.ts";
import type { BilanArrondi } from "../../../supabase/functions/_shared/finance/bilan/programme.ts";

const ASCAIN_M07 = { ...ENTREE_ASCAIN, programme: { nb_logements: 12, typologies: null, nb_lls: null } } as unknown as typeof ENTREE_ASCAIN;
const plan = (e: typeof ENTREE_ASCAIN) => { const r = proposerPlan(e); if (!r.ok) throw new Error(r.erreur); return r; };

describe("BAREME-UNIQUE-3 — lignes sourcées [H] : la dérivation écrite est celle du code", () => {
  it("petit collectif simple : 1 790 €/m² SU 2023 × 1,05 / 1,15 × BT01 137,5 / 130,125 = 1 727 → 1 730 ; largeur de la ligne R+2 standard", () => {
    const d = DERIVATION_PETIT_COLLECTIF;
    const bt2023 = [128.4, 129.7, 130.6, 130.5, 130.3, 130.3, 129.7, 130.6, 130.2, 130.3, 130.3, 130.6].reduce((a, b) => a + b, 0) / 12;
    assert.ok(Math.abs(bt2023 - d.bt01_moyenne_2023) < 1e-9);
    const centre = d.construction_eur_m2_su_2023 * (d.su_sur_shab / d.sdp_sur_shab) * (d.bt01_2026_04 / d.bt01_moyenne_2023);
    assert.equal(Math.round(centre), 1727);
    const L = BAREME_ALIGNE_3.collectif_petit_simple, r2 = BAREME_2026.collectif_r2.standard;
    assert.equal(L.central, Math.round(centre / 10) * 10);
    assert.equal(L.bas, Math.round((L.central * r2.bas) / r2.central / 10) * 10);
    assert.equal(L.haut, Math.round((L.central * r2.haut) / r2.central / 10) * 10);
    assert.ok(L.central < r2.central && L.haut <= r2.central, "plus basse que la ligne R+2 standard, qui reste");
  });

  it("R+4 sans parking : base − ½ place semi-enterrée (18 000 €) par logement de 66 m² SU (72,3 m² SDP) = −125 €/m²", () => {
    const p = DEDUCTION_PARKING_R4;
    assert.equal(p.cout_place_eur, COUT_PLACE_SOUS_SOL.bas);
    const sdpLogement = p.su_par_logement_m2 * DERIVATION_PETIT_COLLECTIF.sdp_sur_shab / DERIVATION_PETIT_COLLECTIF.su_sur_shab;
    assert.equal(Math.round((p.part_places_semi_enterrees * p.places_par_logement * p.cout_place_eur) / sdpLogement / 5) * 5, p.eur_m2_sdp);
    const b = BAREME_2026.collectif_r4.standard, s = BAREME_ALIGNE_3.collectif_r4_sans_parking;
    assert.deepEqual([s.bas, s.central, s.haut], [b.bas - p.eur_m2_sdp, b.central - p.eur_m2_sdp, b.haut - p.eur_m2_sdp]);
    assert.doesNotMatch(s.note, /enterré/, "plus de « parking partiellement enterré » dans la ligne comparée");
  });

  it("BAREME_2026 (copie de la base) inchangé", () => {
    assert.deepEqual([BAREME_2026.collectif_r2.standard.central, BAREME_2026.collectif_r4.standard.central], [1950, 2100]);
  });
});

const AL: AlignementControle = { sdpBatimentM2: 1093, coefGeographique: 1.03, sourceGeographique: "coefficient régional Mimmoza du département 64", dateValeur: "2026-09" };
describe("BAREME-UNIQUE-3 — règle de choix de la ligne (testée)", () => {
  const ok = { ...AL, logements: 12, ascenseur: false, sousSol: false };
  it("Ascain (12 logements, R+1, ni ascenseur ni sous-sol) → petit collectif simple ; R+2 aussi", () => {
    assert.equal(ligneAlignee("collectif", "standard", 2, ok).ligne, "collectif_petit_simple");
    assert.equal(ligneAlignee("collectif", "standard", 3, ok).ligne, "collectif_petit_simple");
    assert.equal(ligneAlignee("collectif", "standard", 3, { ...ok, logements: SEUIL_LOGEMENTS_PETIT_COLLECTIF }).ligne, "collectif_petit_simple");
  });
  it("une condition manque ou est inconnue → ligne R+2 standard (collectif courant), raison dite", () => {
    for (const [al, mot] of [
      [{ ...ok, logements: 21 }, "21 logements"], [{ ...ok, logements: null }, "non connu"], [{ ...ok, ascenseur: true }, "ascenseur"],
      [{ ...ok, ascenseur: undefined }, "ascenseur non connu"], [{ ...ok, sousSol: true }, "sous-sol"], [{ ...ok, sousSol: null }, "sous-sol non connu"],
      [{ ...ok, parking: { places: 12, type: "semi_enterre" as const } }, "parking enterré"], [AL, "non connu"],
    ] as const) {
      const r = ligneAlignee("collectif", "standard", 2, al as AlignementControle);
      assert.equal(r.ligne, null);
      assert.match(r.raison, new RegExp(mot));
    }
    assert.equal(ligneAlignee("collectif", "standard", 2, { ...ok, parking: { places: 12, type: "aerien" } }).ligne, "collectif_petit_simple", "parking en surface : VRD, pas un sous-sol");
  });
  it("R+3 et plus → R+4 sans parking ; maison, gamme non standard ou niveaux inconnus → ligne de la base", () => {
    assert.equal(ligneAlignee("collectif", "standard", 4, ok).ligne, "collectif_r4_sans_parking");
    assert.equal(ligneAlignee("collectif", "standard", 5, AL).ligne, "collectif_r4_sans_parking");
    assert.equal(ligneAlignee("maison_individuelle", "standard", 2, ok).ligne, null);
    assert.equal(ligneAlignee("collectif", "premium", 2, ok).ligne, null);
    assert.equal(ligneAlignee("collectif", "standard", null, ok).ligne, null);
  });
});

const bilan = (lots: Record<string, number>, extra: Record<string, number> = {}): BilanArrondi => ({
  ca_ht_eur: 2_978_480, marge_sur_ca_pct: 21.82, resultat_eur: 649_933, cout_total_eur: 2_328_547,
  postes: [...Object.entries(lots).map(([c, m]) => ({ cle: `travaux.lot.${c}`, label: `Lot ${c}`, montant_eur: m })), ...Object.entries(extra).map(([c, m]) => ({ cle: c, label: c, montant_eur: m }))],
} as unknown as BilanArrondi);

describe("BAREME-UNIQUE-3 — contrôle aligné", () => {
  const B = bilan({ "01": 61_917.68, "03": 1_552_925.36 });
  const entree = { sdpM2: 875.29, bilan: B, typologie: null, niveaux: 2, gamme: null, zoneAbc: "B1", placesSousSol: null, rejouer: null };
  it("sans `alignement` : contrôle d'avant (1 925 – 2 420) ; alignement sans programme : ligne R+2 standard de BAREME-UNIQUE-2", () => {
    const avant = controlerCoutTravaux(entree);
    assert.deepEqual([avant.reference.bas_eur_m2_sdp, avant.reference.haut_eur_m2_sdp], [1925, 2420]);
    assert.equal(avant.parking_a_part, undefined);
    assert.ok(!avant.phrases.some((p) => p.includes("BAREME-UNIQUE-3")));
    const bu2 = controlerCoutTravaux({ ...entree, alignement: AL });
    assert.deepEqual([bu2.reference.bas_eur_m2_sdp, bu2.reference.central_eur_m2_sdp, bu2.reference.haut_eur_m2_sdp], [1823.47, 2031.87, 2292.37]);
  });
  it("Ascain aligné, programme connu : petit collectif simple × 1,03 × BT01 = 1 615 – 1 803 – 2 032 ; phrase de la ligne", () => {
    const c = controlerCoutTravaux({ ...entree, alignement: { ...AL, logements: 12, ascenseur: false, sousSol: false } });
    assert.deepEqual([c.reference.bas_eur_m2_sdp, c.reference.central_eur_m2_sdp, c.reference.haut_eur_m2_sdp], [1615.08, 1802.63, 2031.87]);
    assert.equal(c.reference.typologie, "petit collectif simple (R+1 / R+2)");
    assert.equal(Math.round(c.cout_retenu_eur_m2_sdp), 1579);
    assert.equal(c.verdict, "sous_fourchette", "ce bilan minimal n'a pas les ouvrages ajoutés : aucun chiffre forcé");
    assert.ok(c.phrases.some((p) => p.startsWith("Ligne de référence (BAREME-UNIQUE-3) : ligne « petit collectif simple » : 12 logements, R+1")));
  });
  it("R+4 aligné : ligne sans parking ; parking du programme = poste à part (compté ou non dans le bilan), jamais dans le bâtiment comparé", () => {
    const e4 = { ...entree, niveaux: 5, alignement: { ...AL, logements: 30, ascenseur: true, sousSol: false } };
    const c = controlerCoutTravaux(e4);
    assert.equal(c.reference.central_eur_m2_sdp, Math.round(1975 * 1.03 * (139.1 / 137.5) * 100) / 100);
    assert.equal(c.parking_a_part, undefined);
    assert.ok(!c.phrases.some((p) => /partiellement enterré/.test(p)));
    const p = controlerCoutTravaux({ ...e4, alignement: { ...e4.alignement, parking: { places: 30, type: "sous_sol" } } });
    assert.equal(p.cout_retenu_eur_m2_sdp, c.cout_retenu_eur_m2_sdp, "le parking ne change pas le coût du bâtiment comparé");
    assert.deepEqual([p.parking_a_part!.bas_eur, p.parking_a_part!.central_eur, p.parking_a_part!.haut_eur], [600_000, 750_000, 1_200_000]);
    assert.equal(p.parking_a_part!.compte_dans_bilan, false);
    assert.ok(p.phrases.some((x) => x.startsWith("Stationnement : 30 place(s) en sous-sol, poste à part NON compté dans le bilan : ordre de grandeur 750 000 € HT")));
    const compte = controlerCoutTravaux({ ...e4, bilan: bilan({ "01": 61_917.68, "03": 1_552_925.36 }, { "travaux.stationnements": 700_000 }), placesSousSol: 30 });
    assert.equal(compte.parking_a_part!.type, "sous_sol");
    assert.equal(compte.parking_a_part!.compte_dans_bilan, true);
    assert.ok(compte.phrases.some((x) => x.includes("poste à part déjà compté dans le bilan")));
    assert.ok(!compte.phrases.some((x) => x.includes("ne comptez pas deux fois")), "plus la phrase d'avant sur le parking déjà dans le barème");
    assert.equal(COUT_PLACE_PARKING_ALIGNE.aerien.haut, 5000);
  });
});

describe("BAREME-UNIQUE-3 — volets roulants par défaut (D-BU2-3)", () => {
  it("option absente : quantitatif identique ; réglages « Extérieur » donnés ou maison : option sans effet", () => {
    const m = plan(ASCAIN_M07).maquette;
    assert.deepEqual(quantifierMaquette(m, { meubles: [], voletsParDefaut: null }), quantifierMaquette(m, { meubles: [] }));
    assert.deepEqual(quantifierMaquette(m, { meubles: [], voletsParDefaut: "roulants", exterieur: EXTERIEUR_DEFAUT }), quantifierMaquette(m, { meubles: [], exterieur: EXTERIEUR_DEFAUT }));
    const demo = JSON.parse(readFileSync(new URL("../../../public/visite-demo/maquette-3d.json", import.meta.url), "utf8")) as Record<string, unknown>;
    const maison = maquettesCas(demo).maison.maquette;
    assert.deepEqual(quantifierMaquette(maison, { meubles: [], voletsParDefaut: "roulants" }), quantifierMaquette(maison, { meubles: [] }));
  });
  it("collectif proposé d'Ascain : 51 volets roulants (1 par fenêtre ou baie, 650 € × 1,03) = 34 144,50 € HT, hypothèse dite", () => {
    const m = plan(ASCAIN_M07).maquette;
    const q0 = quantifierMaquette(m, { meubles: [], baremeAligne: true }), q = quantifierMaquette(m, { meubles: [], baremeAligne: true, voletsParDefaut: "roulants" });
    const v = q.postes.filter((p) => p.ouvrage === "volet-roulant");
    assert.equal(v.reduce((t, p) => t + (p.quantite ?? 0), 0), 51);
    assert.ok(v.every((p) => p.hypotheses.includes(HYP_VOLETS_DEFAUT)));
    const d = chiffrerMaquette(q, { departement: "64" }).totalHT - chiffrerMaquette(q0, { departement: "64" }).totalHT;
    assert.equal(Math.round(d * 100) / 100, 34_144.5);
  });
  it("dossier M12 : avec `baremeAligne`, constat « volets roulants inclus par défaut » ; sans, dossier d'avant", () => {
    const a = dossierDepuisEntree(ASCAIN_M07, { emisLe: "2026-12-28", departement: "64" });
    const c = dossierDepuisEntree(ASCAIN_M07, { emisLe: "2026-12-28", departement: "64", baremeAligne: true });
    assert.ok(a.ok && c.ok);
    assert.ok(!a.dossier.constats.some((x) => x.startsWith(CONSTAT_VOLETS_DEFAUT)));
    assert.ok(c.dossier.constats.includes("Volets roulants inclus par défaut : 51 (un par fenêtre ou baie de façade), 34 145 € HT ; modifiables (réglages « Extérieur »)."));
    assert.equal(c.dossier.chiffrage.total_ht, 1_722_984.95);
    const r4 = dossierDepuisEntree(ENTREE_R4_30, { emisLe: "2026-12-28", departement: "64", baremeAligne: true });
    assert.ok(r4.ok);
    assert.equal(r4.dossier.chiffrage.total_ht, 4_167_346);
  });
});
