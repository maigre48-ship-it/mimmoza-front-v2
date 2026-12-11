// src/lib/billing/grilleActiveNavigateur.ts
// =============================================================================
// TARIFS-ADMIN (11/12/2026) — au démarrage du site (main.tsx), AVANT de charger l'application : lit la grille de prix
// active (billing_catalogue, lecture publique) et l'applique au catalogue partagé, pour que /tarifs, le configurateur
// de mission, le Studio, etc. affichent les prix publiés depuis Administration › Tarifs.
// Jamais bloquant au-delà de DELAI_MAX_MS : en cas de lenteur ou de panne, les prix du code s'affichent (et une
// réponse arrivée trop tard est ignorée, pour ne pas changer les prix sous les yeux de l'utilisateur).
// =============================================================================

import { supabase } from "@/lib/supabase";
import { appliquerGrilleServeur, type LigneServeur, type ResultatApplication } from "../../../supabase/functions/_shared/billing/grilleDynamique.ts";

export const DELAI_MAX_MS = 1500;

type GrilleLue = { version: string; empreinte: string; lignes: LigneServeur[] };

let dernier: ResultatApplication | null = null;

/** Résultat de l'application au démarrage (Administration › Tarifs l'affiche). null : prix du code. */
export function etatGrilleNavigateur(): ResultatApplication | null {
  return dernier;
}

/** Lit la version active et ses lignes (lecture publique). null : aucune version active ou erreur. */
export async function lireGrilleActive(): Promise<GrilleLue | null> {
  const { data: v, error: ev } = await supabase
    .from("billing_catalogue_versions").select("version_grille,empreinte").eq("active", true).maybeSingle();
  if (ev || !v) return null;
  const { data: lignes, error: el } = await supabase
    .from("billing_catalogue").select("genre,code,libelle,prix_ht_eur,prix_jetons,jetons_credites,statut_offre,details").eq("version_grille", v.version_grille);
  if (el || !lignes) return null;
  return { version: v.version_grille as string, empreinte: v.empreinte as string, lignes: lignes as LigneServeur[] };
}

export async function chargerGrilleActiveNavigateur(delaiMs = DELAI_MAX_MS): Promise<ResultatApplication | null> {
  try {
    const g = await Promise.race([
      lireGrilleActive().catch(() => null),
      new Promise<null>((ok) => window.setTimeout(() => ok(null), delaiMs)),
    ]);
    if (!g) return (dernier = null);
    dernier = appliquerGrilleServeur(g.version, g.empreinte, g.lignes);
    if (!dernier.ok) console.warn(`[grille] prix du code affichés : ${dernier.detail}`);
  } catch {
    dernier = null;
  }
  return dernier;
}
