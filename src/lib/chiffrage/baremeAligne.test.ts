// src/lib/chiffrage/baremeAligne.test.ts — BAREME-UNIQUE-2 (26/12/2026). node --test (npm test).
// Quantitatif d'un collectif « au périmètre du barème » (option baremeAligne, constante QUANTITATIF_BAREME_ALIGNE
// éteinte) et contrôle du coût des travaux aligné (option `alignement`, interrupteur COPILOT_BAREME_ALIGNE éteint).
// Éteint = sorties identiques (testé ici) ; allumé = montants du journal docs/mon-petit-promoteur/BAREME-UNIQUE-2.md.
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { proposerPlan } from "../maquette3d/planPropose.ts";
import { ENTREE_ASCAIN } from "../maquette3d/__fixtures__/convergence-3d/ascain.ts";
import { QUANTITATIF_BAREME_ALIGNE, quantifierMaquette } from "../maquette3d-bim/quantitatifMaquette.ts";
import { chiffrerMaquette } from "../maquette3d-bim/chiffrageMaquetteBim.ts";
import { dossierDepuisEntree } from "../maquette3d-bim/dossierProposition.ts";
import { ENTREE_R4_30 } from "./comparaisonBaremes.ts";
import {
  BT01_GRILLE_SUR_BAREME, DEDUCTION_SDP_PARTIES_COMMUNES, INTERRUPTEUR_BAREME_ALIGNE, MENTION_CONTROLE, MENTION_CONTROLE_ALIGNE, baremeAligneActif, controlerCoutTravaux,
} from "../../../supabase/functions/_shared/finance/controleCoutTravaux.ts";
import type { BilanArrondi } from "../../../supabase/functions/_shared/finance/bilan/programme.ts";

// Proposition telle que M07 la passe (typologies non fournies), sur l'assiette synthétique d'Ascain.
const ASCAIN_M07 = { ...ENTREE_ASCAIN, programme: { nb_logements: 12, typologies: null, nb_lls: null } } as unknown as typeof ENTREE_ASCAIN;
const plan = (e: typeof ENTREE_ASCAIN) => { const r = proposerPlan(e); if (!r.ok) throw new Error(r.erreur); return r; };
const total = (e: typeof ENTREE_ASCAIN, o: Record<string, unknown>) => chiffrerMaquette(quantifierMaquette(plan(e).maquette, { meubles: [], ...o }), { departement: "64" }).totalHT;

describe("BAREME-UNIQUE-2 — interrupteurs", () => {
  it("serveur : seule la valeur exacte « actif » allume ; constante du quantitatif éteinte", () => {
    assert.equal(INTERRUPTEUR_BAREME_ALIGNE, "COPILOT_BAREME_ALIGNE");
    assert.equal(baremeAligneActif(() => undefined), false);
    assert.equal(baremeAligneActif((k) => (k === INTERRUPTEUR_BAREME_ALIGNE ? "true" : undefined)), false);
    assert.equal(baremeAligneActif((k) => (k === INTERRUPTEUR_BAREME_ALIGNE ? "actif" : undefined)), true);
    assert.equal(baremeAligneActif((k) => (k === "COPILOT_INTERRUPTEURS" ? "COPILOT_BAREME_ALIGNE" : undefined)), true);
    assert.equal(QUANTITATIF_BAREME_ALIGNE, false);
    assert.ok(Math.abs(BT01_GRILLE_SUR_BAREME.coef - 139.1 / 137.5) < 1e-12);
    assert.equal(DEDUCTION_SDP_PARTIES_COMMUNES, 0.1);
  });
});

describe("BAREME-UNIQUE-2 — quantitatif", () => {
  it("éteint (défaut ou false) : quantitatif identique au centime (Ascain, R+4)", () => {
    for (const e of [ASCAIN_M07, ENTREE_R4_30 as typeof ENTREE_ASCAIN]) {
      const m = plan(e).maquette;
      assert.deepEqual(quantifierMaquette(m, { meubles: [], baremeAligne: false }), quantifierMaquette(m, { meubles: [] }));
      assert.deepEqual(quantifierMaquette(m, { meubles: [], baremeAligne: null }), quantifierMaquette(m, { meubles: [] }));
    }
    assert.equal(total(ASCAIN_M07, {}), 1_599_341.19);
    assert.equal(total(ENTREE_R4_30 as typeof ENTREE_ASCAIN, {}), 3_662_495.37);
  });

  it("allumé, Ascain : collectif complet + rive de plancher des façades + garde-corps de trémie + 24 placards", () => {
    const m = plan(ASCAIN_M07).maquette;
    const q = quantifierMaquette(m, { meubles: [], baremeAligne: true });
    const ch = chiffrerMaquette(q, { departement: "64" });
    assert.equal(ch.totalHT, 1_688_840.45);
    assert.equal(total(ASCAIN_M07, { collectifComplet: true }), 1_655_720.28, "socle : collectif complet d'ECART-COLLECTIF-1");
    const lot = (c: string) => Math.round(ch.lots.find((l) => l.code === c)!.montantHT ?? 0);
    assert.deepEqual([lot("06"), lot("08"), lot("10")], [111_990, 18_268, 60_811]);
    assert.equal(q.postes.find((p) => p.ouvrage === "placard")!.quantite, 24);
    // plus de ligne « garde-corps de trémie » sans quantité : elle est mesurée et chiffrée
    assert.equal(q.postes.filter((p) => p.lot === "08" && p.quantite === null).length, 0);
    for (const p of q.postes) if (p.hypotheses.some((h) => h.includes("BAREME-UNIQUE-2"))) assert.ok(p.ouvrage && p.quantite !== null && p.quantite > 0, p.id);
  });

  it("allumé, R+4 30 logements : 4 078 972,00 € HT (ascenseurs par cage compris)", () => {
    assert.equal(total(ENTREE_R4_30 as typeof ENTREE_ASCAIN, { baremeAligne: true }), 4_078_972);
  });

  it("dossier M12 : option absente = dossier identique ; option donnée = chiffrage aligné", () => {
    const a = dossierDepuisEntree(ASCAIN_M07, { emisLe: "2026-12-26", departement: "64" });
    const b = dossierDepuisEntree(ASCAIN_M07, { emisLe: "2026-12-26", departement: "64", baremeAligne: false });
    const c = dossierDepuisEntree(ASCAIN_M07, { emisLe: "2026-12-26", departement: "64", baremeAligne: true });
    assert.ok(a.ok && b.ok && c.ok);
    assert.equal(JSON.stringify(b.dossier), JSON.stringify(a.dossier));
    assert.equal(a.dossier.chiffrage.total_ht, 1_599_341.19);
    // BAREME-UNIQUE-3 (À VALIDER PAR ALBÉ) : + 51 volets roulants par défaut (D-BU2-3), 34 144,50 € HT.
    assert.equal(c.dossier.chiffrage.total_ht, 1_722_984.95);
  });
});

/** Bilan minimal (lots de DPGF) : seuls les postes et la marge comptent pour le contrôle. */
const bilan = (lots: Record<string, number>): BilanArrondi => ({
  ca_ht_eur: 2_978_480, marge_sur_ca_pct: 21.82, resultat_eur: 649_933, cout_total_eur: 2_328_547,
  postes: Object.entries(lots).map(([c, m]) => ({ cle: `travaux.lot.${c}`, label: `Lot ${c}`, montant_eur: m })),
} as unknown as BilanArrondi);

describe("BAREME-UNIQUE-2 — contrôle du coût des travaux", () => {
  const B = bilan({ "01": 61_917.68, "03": 1_552_925.36 });
  const entree = { sdpM2: 875.29, bilan: B, typologie: null, niveaux: 2, gamme: null, zoneAbc: "B1", placesSousSol: null, rejouer: null };

  it("alignement absent ou null : contrôle identique (constat de production : 1 774 €/m², 1 925 – 2 420, sous la fourchette)", () => {
    const avant = controlerCoutTravaux(entree);
    assert.deepEqual(controlerCoutTravaux({ ...entree, alignement: null }), avant);
    assert.equal(avant.verdict, "sous_fourchette");
    assert.equal(Math.round(avant.cout_retenu_eur_m2_sdp), 1774);
    assert.deepEqual([avant.reference.bas_eur_m2_sdp, avant.reference.central_eur_m2_sdp, avant.reference.haut_eur_m2_sdp], [1925, 2145, 2420]);
    assert.equal(avant.mention, MENTION_CONTROLE);
    assert.equal(avant.alignement, undefined);
  });

  it("aligné : même bâtiment (SDP 1 093 × 0,90), coefficient du chiffrage (×1,03), BT01 ; verdict dit, rien d'inventé", () => {
    const al = controlerCoutTravaux({ ...entree, alignement: { sdpBatimentM2: 1093, coefGeographique: 1.03, sourceGeographique: "coefficient régional Mimmoza du département 64", dateValeur: "2026-09" } });
    assert.equal(al.alignement!.sdp_reference_m2, 983.7);
    assert.deepEqual([al.reference.bas_eur_m2_sdp, al.reference.central_eur_m2_sdp, al.reference.haut_eur_m2_sdp], [1823.47, 2031.87, 2292.37]);
    assert.equal(Math.round(al.cout_retenu_eur_m2_sdp), 1579);
    assert.equal(al.verdict, "sous_fourchette");
    assert.equal(al.mention, MENTION_CONTROLE_ALIGNE);
    assert.ok(al.phrases.some((p) => p.includes("art. R.111-22") && p.includes("×1,03") && p.includes("B1 (×1,1)")));
    assert.ok(al.phrases.some((p) => p.includes("dépasse le programme du bilan (875 m²) de 12,4 %")));
    // garde : coefficient aberrant → alignement ignoré (contrôle d'avant)
    assert.deepEqual(controlerCoutTravaux({ ...entree, alignement: { sdpBatimentM2: 1093, coefGeographique: 3, sourceGeographique: "x", dateValeur: null } }), controlerCoutTravaux(entree));
  });
});
