// M09-M11-BIM-1 — maquette SYNTHÉTIQUE (aucun plan réel) : un plot de 18 × 12 m sur deux niveaux, deux refends,
// une cloison, une trémie d'escalier, quatre ouvertures portées et une ouverture « orpheline », deux logements.
import type { Maquette } from "../../maquette3d/modele.ts";

const facades = (niveau: number) => [
  { niveau, a: [0, 0] as const, b: [18, 0] as const, epaisseur_m: 0.3, nature: "facade" as const },
  { niveau, a: [18, 0] as const, b: [18, 12] as const, epaisseur_m: 0.3, nature: "facade" as const },
  { niveau, a: [18, 12] as const, b: [0, 12] as const, epaisseur_m: 0.3, nature: "facade" as const },
  { niveau, a: [0, 12] as const, b: [0, 0] as const, epaisseur_m: 0.3, nature: "facade" as const },
  { niveau, a: [6, 0] as const, b: [6, 12] as const, epaisseur_m: 0.2, nature: "refend" as const },
  { niveau, a: [9, 0] as const, b: [9, 12] as const, epaisseur_m: 0.2, nature: "refend" as const },
  { niveau, a: [13, 0] as const, b: [13, 6] as const, epaisseur_m: 0.1, nature: "cloison" as const },
];
const contour = [[-0.15, -0.15], [18.15, -0.15], [18.15, 12.15], [-0.15, 12.15]] as const;

export const MAQUETTE_SYNTHETIQUE_BIM1: Maquette = {
  titre: "Essai synthétique — Résidence « L'Été »",
  source: "plan",
  niveaux: [
    { niveau: 0, libelle: "Rez-de-chaussée", altitude_m: 0, hauteur_m: 2.5 },
    { niveau: 1, libelle: "R+1", altitude_m: 2.7, hauteur_m: 2.5 },
  ],
  murs: [...facades(0), ...facades(1)],
  dalles: [
    { niveau: 0, polygone_m: contour },
    { niveau: 1, polygone_m: contour, trous_m: [[[6.5, 1], [8.5, 1], [8.5, 5], [6.5, 5]]] },
  ],
  ouvertures: [
    { niveau: 0, type: "porte", a: [7, 0], b: [8.2, 0] },
    { niveau: 0, type: "fenetre", a: [18, 3], b: [18, 4.2], allege_m: 1, hauteur_m: 1.25 },
    { niveau: 0, type: "porte", a: [13, 2], b: [13, 2.9] },
    { niveau: 1, type: "baie", a: [2, 12], b: [4.4, 12] },
    { niveau: 1, type: "fenetre", a: [30, 30], b: [31, 30] },
  ],
  escaliers: [{ niveau: 0, polygone_m: [[6.6, 1], [8.4, 1], [8.4, 5], [6.6, 5]], montee: [0, 1], forme: "droit", marches: 15 }],
  meubles: [],
  pieces: [
    { id: "0-b1n0-cage", titre: "Hall d'entrée commun · bâtiment A", fonction: "hall commun", niveau: 0, surface_m2: 36, polygone_m: [[6, 0], [9, 0], [9, 12], [6, 12]] },
    { id: "0-b1n0/A01-sejour", titre: "Séjour · A01 (T3)", fonction: "séjour", niveau: 0, surface_m2: 54, polygone_m: [[9, 0], [18, 0], [18, 6], [9, 6]] },
    { id: "0-b1n0/A01-ch1", titre: "Chambre 1 · A01 (T3)", fonction: "chambre 1", niveau: 0, surface_m2: 54, polygone_m: [[9, 6], [18, 6], [18, 12], [9, 12]] },
    { id: "1-b1n1/A11-sejour", titre: "Séjour · A11 (T2)", fonction: "séjour", niveau: 1, surface_m2: 72, polygone_m: [[0, 0], [6, 0], [6, 12], [0, 12]] },
  ],
  parcelle_m: [[-10, -10], [30, -10], [30, 25], [-10, 25]],
};
