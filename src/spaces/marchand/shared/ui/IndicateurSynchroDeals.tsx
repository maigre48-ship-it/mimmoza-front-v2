// src/spaces/marchand/shared/ui/IndicateurSynchroDeals.tsx — DEALS-BASE-2
// Indicateur discret (coin bas gauche) de l'état de synchronisation des deals marchand avec la base.
// Interrupteur VITE_DEALS_EN_BASE éteint : ne rend RIEN. Allumé et tout à jour : ne rend rien non plus.
import { useEffect, useState } from "react";
import { dealsEnBaseActif } from "../marchandDealsBase";
import { EVENEMENT_SYNCHRO, type StatutSynchro } from "../marchandDealsSync";
import { marquerConflitsDealsVus, statutSynchroDeals } from "../marchandDealsSync.branchement";
import { MARCHAND_ECRITURE_REFUSEE_EVENT } from "../marchandSnapshot.store";

function texte(s: StatutSynchro): string | null {
  const n = s.enAttente;
  const modifs = `${n} modification${n > 1 ? "s" : ""}`;
  switch (s.etat) {
    case "hors_ligne":
      return n > 0 ? `Hors ligne — ${modifs} en attente (gardées dans ce navigateur)` : "Hors ligne";
    case "en_cours":
      return `Enregistrement en ligne… (${n})`;
    case "en_attente":
      return `${modifs} en attente d'enregistrement en ligne`;
    case "erreur":
      return `${s.erreurs} deal${s.erreurs > 1 ? "s" : ""} non enregistré${s.erreurs > 1 ? "s" : ""} en ligne${s.derniereErreur ? ` : ${s.derniereErreur}` : ""}`;
    default:
      return null;
  }
}

export default function IndicateurSynchroDeals() {
  const actif = dealsEnBaseActif();
  const [statut, setStatut] = useState<StatutSynchro | null>(() => (actif ? statutSynchroDeals() : null));
  const [refus, setRefus] = useState(false);

  useEffect(() => {
    if (!actif) return;
    const surStatut = (e: Event) => setStatut((e as CustomEvent<StatutSynchro>).detail ?? statutSynchroDeals());
    let minuteur: ReturnType<typeof setTimeout> | undefined;
    const surRefus = () => {
      setRefus(true);
      clearTimeout(minuteur);
      minuteur = setTimeout(() => setRefus(false), 6000);
    };
    window.addEventListener(EVENEMENT_SYNCHRO, surStatut);
    window.addEventListener(MARCHAND_ECRITURE_REFUSEE_EVENT, surRefus);
    return () => {
      window.removeEventListener(EVENEMENT_SYNCHRO, surStatut);
      window.removeEventListener(MARCHAND_ECRITURE_REFUSEE_EVENT, surRefus);
      clearTimeout(minuteur);
    };
  }, [actif]);

  if (!actif) return null;
  const message = refus ? "Non enregistré : connectez-vous pour enregistrer vos deals" : statut ? texte(statut) : null;
  const conflits = statut?.conflitsNonVus ?? 0;
  if (!message && conflits === 0) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-3 left-3 z-50 max-w-sm space-y-1 text-[11px] leading-snug"
    >
      {message && (
        <div className="rounded-full border border-slate-200 bg-white/95 px-3 py-1 text-slate-600 shadow-sm">
          <span className={statut?.etat === "erreur" || refus ? "text-rose-600" : "text-amber-600"}>●</span> {message}
        </div>
      )}
      {conflits > 0 && (
        <div className="flex items-center gap-2 rounded-2xl border border-amber-200 bg-amber-50/95 px-3 py-1 text-amber-800 shadow-sm">
          <span>
            {conflits} conflit{conflits > 1 ? "s" : ""} réglé{conflits > 1 ? "s" : ""} : la version la plus récente a été
            gardée, l'autre est conservée dans ce navigateur.
          </span>
          <button type="button" className="font-semibold underline" onClick={() => marquerConflitsDealsVus()}>
            OK
          </button>
        </div>
      )}
    </div>
  );
}
