// src/spaces/visite/maquetteProposee.ts
// =============================================================================
// CONVERGENCE-3D-1 — ouverture de la maquette 3D à la place du Studio (interrupteur CONVERGENCE_3D_SITE_ACTIF).
//   · proposition Mimmoza : plan proposé (planPropose.ts) → maquette meublée (amenagementAuto) → mémorisée sur
//     l'appareil (planLocal, comme un plan lu) → adresse /maquette-3d/<id> ;
//   · plan fourni (PDF vectoriel, DXF) : déposé en attente pour la page /maquette-3d, qui le lit sur l'appareil.
// Rien n'est envoyé ni écrit en base ici ; aucun jeton. MENAGE-2 (15/12/2026) : à l'ouverture de /maquette-3d/<id>, la
// page (VisiteMaquette3D → useSauvegardeMaquette, clé « plan:<id> », garderMaquette) garde ENSUITE la maquette entière,
// ses meubles, finitions et extérieur dans le compte (table public.maquettes_3d) si l'utilisateur est connecté : c'est
// ce que dit « enregistré dans votre compte ». Elle se rouvre sur un autre appareil par son lien /maquette-3d/<id>.
// =============================================================================

import { amenagerAutomatiquement } from "../../lib/maquette3d/amenagementAuto";
import { CATALOGUE_INTEGRE } from "../../lib/maquette3d/catalogue";
import { entreeDepuisPropositionMission, FICHIER_PROPOSITION, urlMaquettePlan, type PropositionMission } from "../../lib/maquette3d/convergence";
export { FICHIER_PROPOSITION };
import { deposerPlanEnAttente, memoriserPlan, nouvelIdPlan, planAccepte } from "../../lib/maquette3d/planLocal";
import { proposerPlan, type EntreePlanPropose } from "../../lib/maquette3d/planPropose";
import { unirParcelles } from "../../lib/maquette3d/unionParcelles";
import { memoriserBons, type BonRenduSite } from "../../lib/studio/bonsRenduMission";
import type { Feature, MultiPolygon, Polygon } from "geojson";

/**
 * Assiette en MultiPolygon (parcelles AI0001 + AI0002 d'une conception) : réunie en un contour (unionParcelles, même
 * tolérance que le champ « Parcelle(s) » de la maquette) — sinon seul le plus grand morceau serait pris.
 */
export function parcelleReunie(geo: unknown): unknown {
  const o = geo && typeof geo === "object" ? (geo as Record<string, unknown>) : null;
  const g = (o && o["type"] === "Feature" ? o["geometry"] : o) as { type?: string; coordinates?: unknown } | null;
  if (!g || g.type !== "MultiPolygon" || !Array.isArray(g.coordinates) || g.coordinates.length < 2) return geo;
  const morceaux = (g.coordinates as Polygon["coordinates"][]).map((c, i): { libelle: string; geo: Feature<Polygon | MultiPolygon> } => ({
    libelle: `partie ${i + 1}`, geo: { type: "Feature", properties: {}, geometry: { type: "Polygon", coordinates: c } },
  }));
  const u = unirParcelles(morceaux);
  return u.geo ?? geo;
}

export type OuvertureMaquette = { readonly ok: true; readonly url: string; readonly id: string } | { readonly ok: false; readonly erreur: string };

/** Construit, meuble et mémorise la proposition Mimmoza ; rend l'adresse de la maquette. */
export function preparerMaquetteProposee(entree: EntreePlanPropose, panneau?: "pro"): OuvertureMaquette {
  const r = proposerPlan(entree.parcelle ? { ...entree, parcelle: parcelleReunie(entree.parcelle) } : entree);
  if (!r.ok) return { ok: false, erreur: `Mimmoza n'a pas pu proposer de plan : ${r.erreur}.` };
  const a = amenagerAutomatiquement(r.maquette, [], CATALOGUE_INTEGRE);
  const maquette = { ...r.maquette, meubles: a.meubles };
  const id = nouvelIdPlan();
  const constats = [...r.constats, ...(a.notes.length ? [`Ameublement automatique : ${a.notes.slice(0, 3).join(" ; ")}`] : [])];
  if (!memoriserPlan({ id, fichier: FICHIER_PROPOSITION, date: new Date().toISOString(), statut: "exploitable", constats, maquette })) {
    return { ok: false, erreur: "La maquette n'a pas pu être gardée sur cet appareil (navigation privée ou place insuffisante)." };
  }
  return { ok: true, id, url: urlMaquettePlan(id, panneau) };
}

/**
 * LIVRABLES-UX-1 — maquette PROPOSÉE par M07 (carte « Ouvrir la maquette 3D » d'une mission à la carte) : dessinée depuis
 * SA proposition, meublée, gardée sur l'appareil, puis `naviguer(url)`. Rend null (ouverte) ou la raison. Même chemin que
 * l'écouteur de MimmozIAPage (extrait ici pour être testé de bout en bout).
 */
export function ouvrirPropositionMission(p: PropositionMission, panneau: "pro" | undefined, naviguer: (url: string) => void, bons: readonly BonRenduSite[] = []): string | null {
  const m = preparerMaquetteProposee(entreeDepuisPropositionMission(p), panneau);
  if (!m.ok) return m.erreur;
  // MISSION-IMAGES-1 : bons des rendus de la mission gardés pour CETTE maquette (lus par « Images & film pro »).
  if (bons.length) memoriserBons(m.id, bons);
  naviguer(m.url);
  return null;
}

/** Plan fourni : PDF vectoriel ou DXF lus par la maquette ; une image (photo, scan) reste pour le Studio (lecture serveur). */
export function planLisibleParLaMaquette(f: { name: string }): boolean {
  return planAccepte(f.name);
}

/** Dépose le plan pour la page /maquette-3d (lu sur l'appareil à l'arrivée). */
export function ouvrirPlanFourniDansLaMaquette(f: File): string {
  deposerPlanEnAttente(f);
  return "/maquette-3d";
}
