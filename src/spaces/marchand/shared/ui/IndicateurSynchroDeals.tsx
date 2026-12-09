// src/spaces/marchand/shared/ui/IndicateurSynchroDeals.tsx — DEALS-BASE-2
// Indicateur discret (coin bas gauche) de l'état de synchronisation des deals marchand avec la base.
// Interrupteur VITE_DEALS_EN_BASE éteint : ne rend RIEN. Allumé et tout à jour : ne rend rien non plus.
// DEALS-BASE-3 (D5) : propose aussi « Importer N deals trouvés sur ce navigateur ? » (ancienne clé nue), jamais d'import
// automatique.
import { useEffect, useState } from "react";
import { dealsEnBaseActif } from "../marchandDealsBase";
import { EVENEMENT_SYNCHRO, type StatutSynchro } from "../marchandDealsSync";
import {
  importerDealsNavigateur,
  marquerConflitsDealsVus,
  masquerImportDealsNavigateur,
  refuserImportDealsNavigateur,
  statutSynchroDeals,
} from "../marchandDealsSync.branchement";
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
  const [importEnCours, setImportEnCours] = useState(false);
  const [resultatImport, setResultatImport] = useState<string | null>(null);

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
  const importNu = statut?.importNu ?? 0;
  if (!message && conflits === 0 && importNu === 0 && !resultatImport) return null;

  const importer = async () => {
    setImportEnCours(true);
    try {
      const r = await importerDealsNavigateur();
      if (r) {
        const n = r.importes;
        setResultatImport(
          r.erreur && !r.confirme
            ? `${n} deal${n > 1 ? "s" : ""} importé${n > 1 ? "s" : ""} dans votre compte ; enregistrement en ligne en attente (${r.erreur}).`
            : `${n} deal${n > 1 ? "s" : ""} importé${n > 1 ? "s" : ""} dans votre compte.`,
        );
        setTimeout(() => setResultatImport(null), 8000);
      }
    } finally {
      setImportEnCours(false);
    }
  };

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
      {importNu > 0 && (
        <div className="space-y-1 rounded-2xl border border-sky-200 bg-sky-50/95 px-3 py-2 text-sky-900 shadow-sm">
          <div>
            Importer {importNu} deal{importNu > 1 ? "s" : ""} trouvé{importNu > 1 ? "s" : ""} sur ce navigateur ?
            <span className="block text-sky-700">
              Enregistré{importNu > 1 ? "s" : ""} ici avant la connexion à un compte ; ils seront ajoutés au vôtre.
            </span>
          </div>
          <div className="flex gap-3">
            <button type="button" className="font-semibold underline" disabled={importEnCours} onClick={() => void importer()}>
              {importEnCours ? "Import…" : "Importer"}
            </button>
            <button type="button" className="underline" disabled={importEnCours} onClick={() => masquerImportDealsNavigateur()}>
              Plus tard
            </button>
            <button type="button" className="underline" disabled={importEnCours} onClick={() => refuserImportDealsNavigateur()}>
              Ne plus proposer
            </button>
          </div>
        </div>
      )}
      {resultatImport && (
        <div className="rounded-2xl border border-emerald-200 bg-emerald-50/95 px-3 py-1 text-emerald-800 shadow-sm">
          {resultatImport}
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
