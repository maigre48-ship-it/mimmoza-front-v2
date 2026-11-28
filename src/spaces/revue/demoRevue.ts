// src/spaces/revue/demoRevue.ts
// =============================================================================
// VIS-84 — Revue de DÉMONSTRATION (/visite/demo?revue=demo) : dépôt en mémoire, trois remarques
// d'exemple sur les premiers panoramas de la visite de démonstration. Aucune donnée envoyée.
// =============================================================================

import type { VisiteInteractive } from "../../lib/visiteInteractive/metadonnees";
import { depotMemoire } from "../../lib/revue/depotMemoire";
import type { ContexteRevue, DepotRevue } from "../../lib/revue/depot";
import type { Commentaire, Support } from "../../lib/revue/modele";

const JOB_DEMO = "00000000-0000-4000-8000-000000000d30";

export function contexteDemo(support: Support): ContexteRevue {
  return { jobId: JOB_DEMO, support, visiteId: "demo", role: "proprietaire", lienId: null, libelleLien: null, peutCommenter: true, userId: "demo", expireLe: null };
}

export function depotDemoVisite(visite: VisiteInteractive): DepotRevue {
  const ctx = contexteDemo("visite360");
  // Les deux premières remarques sont dans le panorama de départ conseillé (visibles dès l'ouverture).
  const conseille = visite.panoramas.find((x) => x.id === visite.departConseille) ?? visite.panoramas[0];
  const p = [conseille, ...visite.panoramas.filter((x) => x.id !== conseille.id)];
  const c = (id: string, i: number, texte: string, auteur: string, relecteur: boolean, cap: number, incl: number, o: Partial<Commentaire> = {}): Commentaire => ({
    id, jobId: JOB_DEMO, parentId: null, auteur, role: relecteur ? "relecteur" : "proprietaire", lienId: relecteur ? "lien-demo" : null, auteurId: relecteur ? null : "demo",
    support: "visite360", ancrage: { type: "panorama", panorama: p[Math.min(i, p.length - 1)].id, cap_deg: cap, inclinaison_deg: incl, ambiance: "jour" },
    texte, statut: "ouvert", creeLe: `2026-11-28T0${8 + i}:15:00.000Z`, traiteLe: null, ...o,
  });
  const p0 = p[0];
  const depart: Commentaire[] = [
    c("d1", 0, "Éclaircir le séjour : la pièce paraît sombre côté fenêtre.", "Architecte", true, (p0.cap_initial_deg + 15) % 360, 4),
    c("d2", 0, "Changer la faïence de la crédence pour un grès clair.", "M. et Mme Durand", true, (p0.cap_initial_deg + 330) % 360, -18),
    c("d3", 1, "Le canapé masque la porte-fenêtre, le décaler.", "Promoteur", false, p[Math.min(1, p.length - 1)].cap_initial_deg, -12),
    c("d4", 1, "Teinte des menuiseries validée.", "Architecte", true, 30, 0, { statut: "traite", traiteLe: "2026-11-28T12:00:00.000Z" }),
    { ...c("d5", 0, "D'accord, je le passe au Studio.", "Promoteur", false, 0, 0), parentId: "d2", ancrage: null, creeLe: "2026-11-28T10:40:00.000Z" },
  ];
  const d = depotMemoire(ctx, depart);
  return {
    ...d,
    async creerLien() {
      const hex = Array.from(crypto.getRandomValues(new Uint8Array(24)), (b) => b.toString(16).padStart(2, "0")).join("");
      return { jeton: hex, expireLe: new Date(Date.now() + 30 * 86400e3).toISOString() };
    },
    async liens() { return []; },
  };
}
