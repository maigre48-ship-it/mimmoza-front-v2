// src/lib/maquette3d/sauvegardeServeur.ts
// =============================================================================
// Sauvegarde SERVEUR de la maquette 3D — partie PURE, testée par sauvegardeServeur.test.ts.
// Table public.maquettes_3d (migration 20261211140000_maquettes_3d_amenagement.sql, APPLIQUÉE en production — constaté le
// 15/12/2026 par MENAGE-2 : table, RLS « propriétaire » sur les 4 opérations) : une ligne par
// utilisateur et par maquette (« cle ») avec l'aménagement, les finitions et l'extérieur ; pour une maquette tirée d'un
// plan déposé, la maquette elle-même (sinon elle ne vit que dans le navigateur où le plan a été lu).
// Règle de fusion : la version la plus récente gagne (horodatage local enregistré à chaque modification sur
// l'appareil, « mis_a_jour » côté serveur). Hors connexion ou table absente : tout reste local, sans message d'erreur.
// =============================================================================

import { lireMeubles, lireMaquette, type Maquette, type MeublePlace } from "./modele";
import { lireFinitions, type Finitions } from "./finitions";
import { lireExterieur, type ReglagesExterieur } from "./exterieur";

export const TABLE_MAQUETTES = "maquettes_3d";

export interface EtatMaquette {
  readonly meubles: readonly MeublePlace[];
  readonly finitions: Finitions;
  readonly exterieur: ReglagesExterieur;
}

export interface LigneMaquette {
  readonly cle: string;
  readonly titre: string | null;
  readonly maquette: unknown | null;
  readonly meubles: unknown;
  readonly finitions: unknown;
  readonly exterieur: unknown | null;
  readonly mis_a_jour: string;
}

/** Clé de la maquette : identifiant de visite, ou « plan:<id> » pour une maquette tirée d'un plan déposé. */
export function cleMaquette(visiteId: string): string {
  return visiteId.slice(0, 120);
}

export const cleHorodatage = (cle: string): string => `mimmoza.maquette3d.maj.v1.${cle}`;

/** Ligne à écrire (upsert sur (user_id, cle) ; user_id posé par la base). */
export function ligneAEcrire(cle: string, etat: EtatMaquette, o: { readonly titre?: string; readonly maquette?: Maquette | null } = {}): Omit<LigneMaquette, "mis_a_jour"> & { mis_a_jour: string } {
  return {
    cle: cleMaquette(cle),
    titre: o.titre?.slice(0, 200) ?? null,
    maquette: o.maquette ? versFormat(o.maquette) : null,
    meubles: etat.meubles,
    finitions: etat.finitions,
    exterieur: etat.exterieur,
    mis_a_jour: new Date().toISOString(),
  };
}

/** Maquette au format mimmozia.maquette-3d v1 (relisible par lireMaquette). */
export function versFormat(m: Maquette): Record<string, unknown> {
  const { source: _s, ...reste } = m;
  return { format: "mimmozia.maquette-3d", version: 1, ...reste };
}

/** Relit une ligne du serveur (valeurs invalides remplacées par celles de la maquette d'origine). */
export function lireLigne(brut: unknown, origine: Pick<Maquette, "finitions" | "exterieur">): (EtatMaquette & { readonly mis_a_jour: number; readonly maquette: Maquette | null }) | null {
  if (!brut || typeof brut !== "object") return null;
  const o = brut as Record<string, unknown>;
  const t = typeof o["mis_a_jour"] === "string" ? Date.parse(o["mis_a_jour"]) : NaN;
  if (!Number.isFinite(t)) return null;
  const m = o["maquette"] ? lireMaquette(o["maquette"]) : null;
  return {
    meubles: lireMeubles(o["meubles"]),
    finitions: o["finitions"] ? lireFinitions(o["finitions"]) : origine.finitions ?? {},
    exterieur: lireExterieur(o["exterieur"] ?? origine.exterieur),
    mis_a_jour: t,
    maquette: m && m.ok ? { ...m.maquette, source: "plan" } : null,
  };
}

/** Faut-il appliquer la version du serveur ? Oui si elle est plus récente que la dernière modification locale. */
export function serveurPlusRecent(serveur: number, local: number | null): boolean {
  return local === null || serveur > local + 1000;
}

/** Erreur « table absente » (migration non appliquée) : on se tait et on reste en local. */
export function estTableAbsente(e: { readonly code?: string; readonly message?: string } | null | undefined): boolean {
  if (!e) return false;
  return e.code === "42P01" || e.code === "PGRST205" || e.code === "PGRST202" || /relation .* does not exist|could not find the table/i.test(e.message ?? "");
}
