// src/lib/maquette3d-bim/__fixtures__/maquettesBim.ts — MAQUETTE-BIM-1 (11/12/2026) — données des tests (Vitest).
// Maquette AU FORMAT DU STUDIO (la maison de démonstration est lue par les tests eux-mêmes) : aucune
// maquette-3d.json réelle exportée par le Studio n'existe sur le poste (11/12) ; celle-ci reprend la forme de
// src/lib/maquette3d/formatStudio.test.ts (murs explicites façade / refend / cloison, dalles, balcon, trémie, gaines).
import { lireMaquette, type Maquette } from "../../maquette3d/modele";

const rect = (x0: number, y0: number, x1: number, y1: number): [number, number][] => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];

export const BRUT_STUDIO = {
  format: "mimmozia.maquette-3d", version: 1, titre: "Petit collectif (format du Studio)",
  niveaux: [{ niveau: 0, libelle: "Rez-de-chaussée", altitude_m: 0, hauteur_m: 2.6 }, { niveau: 1, libelle: "R+1", altitude_m: 2.8, hauteur_m: 2.6 }],
  pieces: [
    { id: "sejour0", titre: "Séjour", fonction: "sejour", niveau: 0, polygone_m: rect(0, 0, 6, 5) },
    { id: "sdb0", titre: "Salle de bains", fonction: "salle de bains", niveau: 0, polygone_m: rect(6, 0, 8, 5) },
    { id: "ch1", titre: "Chambre", fonction: "chambre", niveau: 1, polygone_m: rect(0, 0, 6, 5) },
    { id: "wc1", titre: "WC", fonction: "wc", niveau: 1, polygone_m: rect(6, 0, 8, 5) },
  ],
  murs: [
    ...[0, 1].flatMap((n) => [
      { niveau: n, a: [0, 0], b: [8, 0], epaisseur_m: 0.2, nature: "facade" },
      { niveau: n, a: [8, 0], b: [8, 5], epaisseur_m: 0.2, nature: "facade" },
      { niveau: n, a: [8, 5], b: [0, 5], epaisseur_m: 0.2, nature: "facade" },
      { niveau: n, a: [0, 5], b: [0, 0], epaisseur_m: 0.2, nature: "facade" },
      { niveau: n, a: [6, 0], b: [6, 3], epaisseur_m: 0.18, nature: "refend" },
      { niveau: n, a: [6, 3], b: [6, 5], epaisseur_m: 0.07, nature: "cloison" },
    ]),
  ],
  dalles: [
    { niveau: 0, polygone_m: rect(0, 0, 8, 5) },
    { niveau: 1, polygone_m: rect(0, 0, 8, 5), trous_m: [rect(1, 1, 2, 3)] },
    { niveau: 1, polygone_m: rect(0, 5, 8, 6.2), nature: "balcon" },
  ],
  ouvertures: [
    { niveau: 0, type: "fenetre", a: [1, 0], b: [2.2, 0], allege_m: 1, hauteur_m: 1.2 },
    { niveau: 0, type: "porte", a: [3, 0], b: [4, 0] },
    { niveau: 1, type: "baie", a: [2, 5], b: [4.4, 5] },
    { niveau: 1, type: "porte", a: [6, 3.6], b: [6, 4.5] },
  ],
  escaliers: [{ niveau: 0, polygone_m: rect(1, 1, 2, 3), montee: [0, 1], forme: "droit", marches: 15 }],
  gaines: [{ niveau: 0, polygone_m: rect(3, 1, 4.6, 2.6) }, { niveau: 1, polygone_m: rect(3, 1, 4.6, 2.6) }],
  meubles: [],
};

export function maquetteStudio(): Maquette {
  const r = lireMaquette(BRUT_STUDIO);
  if (!r.ok) throw new Error(r.erreur);
  return r.maquette;
}
