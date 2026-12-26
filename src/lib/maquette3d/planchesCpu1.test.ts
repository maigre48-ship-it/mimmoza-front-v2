// src/lib/maquette3d/planchesCpu1.test.ts — PLANCHES-CPU-1 (26/12/2026) : recherche de pose de planPropose.ts
// accélérée SANS changer son résultat (incident « CPU Time exceeded » de mission-plans-v1 du 26/12).
//   · preparerDistanceSignee rend EXACTEMENT (Object.is) la valeur de distanceSignee ;
//   · proposerPlan donne la même maquette qu'avant sur la bande courbe synthétique (empreinte relevée sur mep-61).
import assert from "node:assert/strict";
import test from "node:test";
import { createHash } from "node:crypto";
import { distanceSignee, preparerDistanceSignee } from "./placementParcelle.ts";
import { proposerPlan } from "./planPropose.ts";
import { entreeDepuisPropositionMission, lirePropositionMission } from "./convergence.ts";
import { contoursBandeCourbe, BANDE_COURBE } from "../maquette3d-bim/__fixtures__/bandeCourbe.ts";
import { calculerUniteFonciere, type GeometrieUF } from "../../../supabase/functions/_shared/mission-carte/unite-fonciere.ts";
import type { Pt } from "./modele.ts";

let graine = 7;
const alea = () => { graine = (graine * 1103515245 + 12345) % 2147483648; return graine / 2147483648; };

test("preparerDistanceSignee : même valeur au bit près que distanceSignee (dedans, dehors, sur le bord, sommets, côtés nuls)", () => {
  const [p1, p2] = contoursBandeCourbe();
  const contours: Pt[][] = [
    p1, p2, [[0, 0], [10, 0], [10, 10], [0, 10]],
    [[0, 0], [10, 0], [10, 0], [10, 5], [0, 5]], // côté de longueur nulle
    [[0, 0], [30, 0], [30, 30], [20, 30], [20, 10], [10, 10], [10, 30], [0, 30]], // en U
  ];
  for (const c of contours) {
    const ds = preparerDistanceSignee(c);
    const xs = c.map((p) => p[0]), ys = c.map((p) => p[1]);
    const [x0, x1, y0, y1] = [Math.min(...xs) - 20, Math.max(...xs) + 20, Math.min(...ys) - 20, Math.max(...ys) + 20];
    const points: Pt[] = [...c, ...c.map((p, i) => [(p[0] + c[(i + 1) % c.length][0]) / 2, (p[1] + c[(i + 1) % c.length][1]) / 2] as Pt)];
    for (let k = 0; k < 4000; k++) points.push([x0 + alea() * (x1 - x0), y0 + alea() * (y1 - y0)]);
    for (const p of points) assert.ok(Object.is(ds(p[0], p[1]), distanceSignee(p, c)), `écart en ${p}`);
  }
  assert.ok(Number.isNaN(preparerDistanceSignee([[0, 0], [1, 0], [1, 1]])(Number.NaN, 0)), "valeur non finie : calcul d'origine");
});

test("proposerPlan : même maquette qu'avant le correctif sur la bande courbe (empreinte relevée sur mep-61)", () => {
  const p = lirePropositionMission(BANDE_COURBE())!;
  const u = calculerUniteFonciere(p.parcelles_geo.map((g, i) => ({ idu: p.parcelles[i], contenance_m2: null, geometrie: (g as { geometry: GeometrieUF }).geometry })));
  assert.ok(u.contigue && u.geometrie);
  const e = entreeDepuisPropositionMission(p);
  // À VALIDER PAR ALBÉ (PMR-OUVERTURE-1) : variante « aucune » donnée explicitement (la chambre accessible « économe » est
  // désormais le défaut) — l'empreinte relevée sur mep-61 reste la référence de la recherche de pose.
  const r = proposerPlan({ ...e, parcelle: { type: "Feature", properties: { idus: u.parcelles.map((x) => x.idu) }, geometry: u.geometrie }, variantes: { chambre_accessible: "aucune" } });
  assert.ok(r.ok);
  assert.equal(createHash("sha256").update(JSON.stringify(r)).digest("hex").slice(0, 16), "3f63d05042e4c28a");
});
