// src/components/billing/BoutonAchat.tsx
// STRIPE-SERVICE-1 (11/12/2026) — bouton « Choisir » / « Acheter » : crée la session Stripe (jeton de session envoyé
// par lancerAchat) puis redirige vers le paiement. Le style vient de l'écran appelant ; l'erreur s'affiche dessous.

import { Loader2 } from "lucide-react";
import { useState, type ReactNode } from "react";

import { ErreurAchat, messageErreurAchat, type PeriodiciteAchat } from "@/lib/billing/achat";
import { lancerAchat } from "@/lib/billing/subscriptions";

export function BoutonAchat(props: {
  produit: string;
  periodicite?: PeriodiciteAchat;
  /** Page où revenir après Stripe (défaut : page courante). */
  cheminRetour?: string;
  className: string;
  children: ReactNode;
}) {
  const { produit, periodicite, cheminRetour, className, children } = props;
  const [enCours, setEnCours] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);

  async function acheter() {
    setEnCours(true);
    setErreur(null);
    try {
      await lancerAchat({ produit, periodicite, cheminRetour });
      // La page est quittée : on laisse le bouton en attente.
    } catch (e) {
      setErreur(e instanceof ErreurAchat ? e.message : messageErreurAchat(null, null));
      setEnCours(false);
    }
  }

  return (
    <>
      <button type="button" onClick={() => void acheter()} disabled={enCours} className={`${className} disabled:opacity-60`}>
        {enCours && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
        {children}
      </button>
      {erreur && (
        <p role="alert" className="mt-2 text-[11px] leading-4 text-rose-600">
          {erreur}
        </p>
      )}
    </>
  );
}

export default BoutonAchat;
