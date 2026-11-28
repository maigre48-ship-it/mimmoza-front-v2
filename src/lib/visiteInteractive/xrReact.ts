// src/lib/visiteInteractive/xrReact.ts
// =============================================================================
// VIS-84 — Crochet React des modes immersifs de la visite interactive :
// « Casque VR » (WebXR) et « Carton » (téléphone). Les modules three (xrSession, xrCarton)
// sont chargés À LA DEMANDE : la visite à l'écran ne paie rien tant qu'on n'entre pas.
// =============================================================================

import { useCallback, useEffect, useRef, useState } from "react";
import { cartonPossible, messageIndisponible, verifierCasque, type EtatCasque } from "./xrLogique";
import type { Ambiance, VisiteInteractive } from "./metadonnees";
import type { FinImmersion } from "./xrSession";

export interface OptionsImmersion {
  readonly visite: VisiteInteractive;
  readonly url: (nom: string) => string;
  readonly panorama: string;
  readonly ambiance: Ambiance;
  readonly nuitPossible: boolean;
  readonly mobile: boolean;
  /** Cap actuel du regard à l'écran (départ du mode carton). */
  readonly cap: () => number;
  /** Retour à l'écran : la page reprend la pièce, l'ambiance et le regard du visiteur. */
  readonly surRetour: (fin: FinImmersion) => void;
  readonly surMessage: (m: string) => void;
}

export interface Immersion {
  readonly casque: EtatCasque;
  readonly carton: boolean;
  readonly enCours: "casque" | "carton" | null;
  readonly entrerCasque: () => Promise<void>;
  readonly entrerCarton: () => Promise<void>;
  /** Texte d'aide (titre du bouton, message de repli). */
  readonly aide: string;
}

export function useImmersion(o: OptionsImmersion): Immersion {
  const [casque, setCasque] = useState<EtatCasque>({ etat: "verification" });
  const [enCours, setEnCours] = useState<"casque" | "carton" | null>(null);
  const opts = useRef(o);
  opts.current = o;
  const carton = cartonPossible(o.mobile, typeof window !== "undefined" && "DeviceOrientationEvent" in window);

  useEffect(() => {
    let vivant = true;
    void verifierCasque(typeof navigator !== "undefined" ? (navigator as never) : undefined, typeof window !== "undefined" && window.isSecureContext)
      .then((e) => { if (vivant) setCasque(e); });
    return () => { vivant = false; };
  }, []);

  const fin = useCallback((f: FinImmersion) => {
    setEnCours(null);
    opts.current.surRetour(f);
  }, []);

  const entrerCasque = useCallback(async () => {
    const c = opts.current;
    if (casque.etat !== "disponible") {
      c.surMessage(casque.etat === "indisponible" ? messageIndisponible(casque.raison, carton) : "Recherche du casque VR…");
      return;
    }
    try {
      const { SessionCasque } = await import("./xrSession");
      const s = new SessionCasque({ visite: c.visite, url: c.url, panorama: c.panorama, ambiance: c.ambiance, nuitPossible: c.nuitPossible, surFin: fin });
      setEnCours("casque");
      await s.demarrer();
    } catch (e) {
      setEnCours(null);
      c.surMessage(e instanceof Error && e.message.startsWith("Le ") ? e.message : "Le casque n'a pas pu démarrer la visite. Réessayez depuis le navigateur du casque.");
    }
  }, [casque, carton, fin]);

  const entrerCarton = useCallback(async () => {
    const c = opts.current;
    try {
      const { SessionCarton } = await import("./xrCarton");
      const s = new SessionCarton({ visite: c.visite, url: c.url, panorama: c.panorama, ambiance: c.ambiance, nuitPossible: c.nuitPossible, surFin: fin }, c.cap());
      setEnCours("carton");
      await s.demarrer();
    } catch (e) {
      setEnCours(null);
      c.surMessage(e instanceof Error && e.message.startsWith("Le ") ? e.message : "Le mode carton n'a pas pu démarrer.");
    }
  }, [fin]);

  const aide = casque.etat === "disponible"
    ? "Visiter au casque VR : gâchette sur une pastille pour avancer, poignée pour le menu des pièces"
    : casque.etat === "indisponible" ? messageIndisponible(casque.raison, carton) : "Recherche d'un casque VR…";

  return { casque, carton, enCours, entrerCasque, entrerCarton, aide };
}
