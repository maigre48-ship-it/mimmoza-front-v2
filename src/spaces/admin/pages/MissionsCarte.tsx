// src/spaces/admin/pages/MissionsCarte.tsx
// MISSION-CHAT-1 (manque 3) — tableau de bord des missions à la carte RÉELLES (lot M-6) : missions lancées, taux de
// réussite, durées, livraisons et remboursements par module, raisons de panne. Lecture seule, par la RPC
// administrateur `admin_missions_carte_tableau_bord` (migration À DÉCIDER). Route posée seulement si
// VITE_ADMIN_MISSIONS_CARTE=actif. Calculs : ../lib/tableauBordMissions.ts (testé), rien d'estimé.
import { useCallback, useEffect, useMemo, useState } from "react";
import { Loader2, RefreshCw } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { JETON_VALEUR_EUR } from "@/lib/billing/mission";
import { construireTableauBord, dureeCourte, eurosJetons, pourcent, tableauVide, type MissionBrute, type ModuleBrut } from "../lib/tableauBordMissions";

const JOURS = [7, 30, 90, 365] as const;
// MISSION-CHAT-3 : valeur du jeton lue dans le catalogue (JETON_VALEUR_EUR), plus écrite en dur.
const euros = (j: number) => eurosJetons(j, JETON_VALEUR_EUR);

export default function MissionsCartePage() {
  const [jours, setJours] = useState<number>(90);
  const [donnees, setDonnees] = useState<{ missions: MissionBrute[]; modules: ModuleBrut[] } | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  const [charge, setCharge] = useState(false);

  const charger = useCallback(async (j: number) => {
    setCharge(true); setErreur(null);
    const depuis = new Date(Date.now() - j * 86_400_000).toISOString();
    const { data, error } = await supabase.rpc("admin_missions_carte_tableau_bord", { p_depuis: depuis });
    if (error) {
      setErreur(/function .* does not exist|PGRST202/i.test(`${error.message} ${error.code}`)
        ? "La fonction admin_missions_carte_tableau_bord n’est pas en base : migration à décider (supabase/migrations_a_decider)."
        : `Lecture impossible : ${error.message}`);
      setDonnees(null);
    } else {
      const d = (data ?? {}) as { missions?: unknown; modules?: unknown };
      setDonnees({ missions: Array.isArray(d.missions) ? d.missions as MissionBrute[] : [], modules: Array.isArray(d.modules) ? d.modules as ModuleBrut[] : [] });
    }
    setCharge(false);
  }, []);

  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { void charger(jours); }, [charger, jours]);
  const tb = useMemo(() => (donnees ? construireTableauBord(donnees.missions, donnees.modules) : null), [donnees]);

  return (
    <div className="space-y-6">
      <section className="rounded-[32px] border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
        <p className="text-sm font-semibold uppercase tracking-[0.18em] text-sky-700">Missions à la carte</p>
        <h1 className="mt-1 text-2xl font-semibold text-slate-950">Missions réelles : réussite, durée, remboursements</h1>
        <p className="mt-2 max-w-2xl text-sm text-slate-600">Comptage des missions de type « mission à la carte » sorties du devis. Aucune estimation : une valeur absente s’affiche « — ».</p>
        <div className="mt-6 flex flex-wrap items-center gap-2" role="group" aria-label="Période">
          {JOURS.map((j) => (
            <button key={j} type="button" aria-pressed={j === jours} onClick={() => setJours(j)}
              className={`rounded-xl border px-3 py-1.5 text-sm ${j === jours ? "border-sky-600 bg-sky-50 text-sky-800" : "border-slate-200 text-slate-700"}`}>
              {j} jours
            </button>
          ))}
          <button type="button" disabled={charge} onClick={() => void charger(jours)}
            className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-60">
            {charge ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <RefreshCw className="h-4 w-4" aria-hidden="true" />} Actualiser
          </button>
        </div>
        {erreur && <p role="alert" className="mt-4 text-sm text-red-700">{erreur}</p>}
        {/* MISSION-CHAT-3 : sans mission sur la période, pas de tuiles à « 0 » / « — » : un seul message, plus bas. */}
        {tb && !tableauVide(tb) && (
          <div className="mt-6 grid gap-3 sm:grid-cols-4">
            {[
              ["Missions lancées", `${tb.lancees}`, `${tb.missions} créées · ${tb.utilisateurs} compte(s)`],
              ["Taux de réussite", pourcent(tb.tauxReussite), `${tb.reussies} réussie(s) · ${tb.completes} complète(s)`],
              ["Durée médiane", dureeCourte(tb.dureeMedianeS), `max ${dureeCourte(tb.dureeMaxS)}`],
              ["Remboursé", euros(tb.jetonsRembourses), `débité ${euros(tb.jetonsDebites)}`],
            ].map(([titre, valeur, detail]) => (
              <div key={titre} className="rounded-2xl border border-slate-200 p-4">
                <p className="text-xs uppercase tracking-wide text-slate-500">{titre}</p>
                <p className="mt-1 text-2xl font-semibold text-slate-900">{valeur}</p>
                <p className="mt-1 text-xs text-slate-500">{detail}</p>
              </div>
            ))}
          </div>
        )}
      </section>

      {tb && tb.modules.length > 0 && (
        <section className="rounded-2xl border border-slate-200 bg-white p-6">
          <h2 className="text-lg font-semibold text-slate-900">Par module</h2>
          {/* UI-CAPTURES-1 : le tableau défile dans son cadre au lieu d'élargir la page ; en-têtes de colonnes déclarés. */}
          <div className="overflow-x-auto">
          <table className="mt-3 w-full text-sm">
            <caption className="sr-only">Commandes, livraisons et remboursements par module</caption>
            <thead><tr className="whitespace-nowrap text-left text-slate-500">{["Module", "Commandés", "Livrés", "Non livrés", "En cours", "Taux de livraison", "Remboursé"].map((t) => <th key={t} scope="col" className="pr-4 font-medium">{t}</th>)}</tr></thead>
            <tbody>
              {tb.modules.map((m) => (
                <tr key={m.code} className="border-t border-slate-100">
                  <th scope="row" className="py-1.5 pr-4 text-left font-medium">{m.code}</th><td>{m.commandes}</td><td>{m.livres}</td><td>{m.nonLivres}</td>
                  <td>{m.enCours}</td><td>{pourcent(m.tauxLivraison)}</td><td className="whitespace-nowrap">{euros(m.jetonsRembourses)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          </div>
        </section>
      )}

      {tb && tb.raisons.length > 0 && (
        <section className="rounded-2xl border border-slate-200 bg-white p-6">
          <h2 className="text-lg font-semibold text-slate-900">Raisons de non-livraison les plus fréquentes</h2>
          <ul className="mt-3 list-disc pl-5 text-sm text-slate-700">
            {tb.raisons.map((r) => <li key={r.raison}>{r.raison} — {r.nombre} fois</li>)}
          </ul>
        </section>
      )}

      {tb && tableauVide(tb) && !erreur && (
        <p role="status" className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-600">Aucune mission à la carte sur les {jours} derniers jours. Choisissez une période plus longue pour remonter plus loin.</p>
      )}
    </div>
  );
}
