// src/spaces/visite/useSauvegardeMaquette.ts
// =============================================================================
// Sauvegarde SERVEUR de la maquette 3D (aménagement, finitions, extérieur ; maquette d'un plan déposé) dans la table
// public.maquettes_3d, pour la retrouver sur un autre appareil. Partie pure : src/lib/maquette3d/sauvegardeServeur.ts.
//   · à l'ouverture : si le compte a une version plus récente que celle de l'appareil, elle est reprise ;
//   · à chaque modification : horodatage local, puis enregistrement 2 s après la dernière modification ;
//   · sans connexion (visite publique), hors ligne ou table absente (migration non appliquée) : tout reste local,
//     sans message d'erreur.
// Supabase est chargé à la demande (la visite publique n'en a pas besoin).
// =============================================================================
import { useEffect, useRef, useState } from "react";
import type { Maquette } from "../../lib/maquette3d/modele";
import {
  TABLE_MAQUETTES, cleHorodatage, estTableAbsente, ligneAEcrire, lireLigne, serveurPlusRecent, type EtatMaquette,
} from "../../lib/maquette3d/sauvegardeServeur";

export type EtatSynchro = "local" | "chargement" | "enregistre" | "en_attente" | "erreur";

const lireHorodatage = (cle: string): number | null => {
  try {
    const v = Number(localStorage.getItem(cleHorodatage(cle)));
    return Number.isFinite(v) && v > 0 ? v : null;
  } catch {
    return null;
  }
};
const ecrireHorodatage = (cle: string, t: number): void => {
  try { localStorage.setItem(cleHorodatage(cle), String(t)); } catch { /* navigation privée */ }
};

async function client() {
  const { supabase } = await import("@/lib/supabaseClient");
  const { data } = await supabase.auth.getUser();
  return data.user ? { supabase, userId: data.user.id } : null;
}

/** Maquette d'un plan déposé, gardée dans le compte (ouverture sur un autre appareil). Null si absente. */
export async function chargerMaquetteServeur(cle: string): Promise<Maquette | null> {
  try {
    const c = await client();
    if (!c) return null;
    const { data, error } = await c.supabase.from(TABLE_MAQUETTES).select("cle, maquette, meubles, finitions, exterieur, mis_a_jour").eq("cle", cle).maybeSingle();
    if (error || !data) return null;
    return lireLigne(data, {})?.maquette ?? null;
  } catch {
    return null;
  }
}

export function useSauvegardeMaquette(o: {
  readonly cle: string;
  readonly maquette: Maquette;
  readonly etat: EtatMaquette;
  readonly appliquer: (e: EtatMaquette) => void;
  /** Garder aussi la maquette elle-même (maquette tirée d'un plan déposé). */
  readonly garderMaquette?: boolean;
}): EtatSynchro {
  const { cle, maquette, etat, appliquer, garderMaquette = false } = o;
  const [synchro, setSynchro] = useState<EtatSynchro>("chargement");
  const pret = useRef(false);
  const actif = useRef(false);
  const ignorer = useRef(false);
  const minuterie = useRef<ReturnType<typeof setTimeout> | null>(null);
  const appliquerRef = useRef(appliquer);
  appliquerRef.current = appliquer;
  const etatRef = useRef(etat);
  etatRef.current = etat;

  const enregistrer = async (): Promise<void> => {
    try {
      const c = await client();
      if (!c) { setSynchro("local"); return; }
      const ligne = { ...ligneAEcrire(cle, etatRef.current, { titre: maquette.titre, maquette: garderMaquette ? maquette : null }), user_id: c.userId };
      const { error } = await c.supabase.from(TABLE_MAQUETTES).upsert(ligne, { onConflict: "user_id,cle" });
      setSynchro(error ? (estTableAbsente(error) ? "local" : "erreur") : "enregistre");
    } catch {
      setSynchro("erreur");
    }
  };

  // Ouverture : version du compte, si plus récente.
  useEffect(() => {
    let annule = false;
    pret.current = false;
    actif.current = false;
    void (async () => {
      try {
        const c = await client();
        if (annule) return;
        if (!c) { setSynchro("local"); return; }
        const { data, error } = await c.supabase.from(TABLE_MAQUETTES).select("cle, maquette, meubles, finitions, exterieur, mis_a_jour").eq("cle", cle).maybeSingle();
        if (annule) return;
        if (error) { setSynchro(estTableAbsente(error) ? "local" : "erreur"); return; }
        actif.current = true;
        const ligne = data ? lireLigne(data, maquette) : null;
        if (ligne && serveurPlusRecent(ligne.mis_a_jour, lireHorodatage(cle))) {
          ignorer.current = true;
          ecrireHorodatage(cle, ligne.mis_a_jour);
          appliquerRef.current(ligne);
        }
        setSynchro("enregistre");
        // Maquette d'un plan déposé, pas encore dans le compte : on la garde tout de suite (ouverture sur un autre appareil).
        if (!data && garderMaquette) void enregistrer();
      } catch {
        if (!annule) setSynchro("local");
      } finally {
        if (!annule) pret.current = true;
      }
    })();
    return () => { annule = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cle, maquette]);

  // Modification : horodatage local, enregistrement différé.
  useEffect(() => {
    if (!pret.current) return;
    if (ignorer.current) { ignorer.current = false; return; }
    ecrireHorodatage(cle, Date.now());
    if (!actif.current) return;
    setSynchro("en_attente");
    if (minuterie.current) clearTimeout(minuterie.current);
    minuterie.current = setTimeout(() => { void enregistrer(); }, 2000);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [etat.meubles, etat.finitions, etat.exterieur]);

  useEffect(() => () => { if (minuterie.current) clearTimeout(minuterie.current); }, []);
  return synchro;
}
