// src/spaces/admin/pages/tarifs/PrixModifiables.tsx
// ─── Tarifs modifiables (TARIFS-ADMIN, 11/12/2026) ─────────────────────────────
// Administration › Tarifs : tout le catalogue se modifie ici — prix, libellés, statuts (ouvrir / fermer une offre),
// paliers, prix réduits, packs de jetons, abonnements (plateforme, Studio 3D, API) et remises. « Publier » crée une
// NOUVELLE grille et l'active aussitôt (fonction admin-tarifs-v1) ; le site la charge au démarrage, les fonctions
// serveur en moins d'une minute. Historique, avec « Réactiver » pour revenir à une grille précédente.
// La cohérence est vérifiée en direct, avec le même code que le serveur (grilleDynamique.ts) : un module ouvert ne
// peut pas exiger un module fermé, un pack ouvert doit faire économiser, etc.
// Seule la STRUCTURE reste dans le code (ajouter un module, changer le contenu d'un pack ou une dépendance).
// STRIPE-TARIFS-1 (11/12/2026) : après publication / réactivation, la fonction synchronise les prix Stripe (abonnements,
// packs de jetons) sans jamais bloquer ; l'état est affiché ici, avec « Resynchroniser Stripe » en cas d'échec.
// ──────────────────────────────────────────────────────────────────────────────

import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { AlertTriangle, CheckCircle2, CreditCard, History, Loader2, RefreshCw, RotateCcw, Save, Undo2, XCircle } from "lucide-react";

import { supabase } from "@/lib/supabase";
import { alerteCout } from "@/lib/billing/coutsStudio";
import { etatGrilleNavigateur } from "@/lib/billing/grilleActiveNavigateur";
import {
  ABONNEMENTS,
  ACTES_EUROS,
  ACTES_JETONS,
  ACTES_JETONS_LIBELLES,
  MODULES_MISSION,
  PACKS_JETONS,
  PACKS_MISSION,
  PARAMETRES,
  VERSION_GRILLE,
  empreinteCatalogue,
  lignesCatalogue,
  type CodeActeJetons,
  type FamilleAbonnement,
} from "../../../../../supabase/functions/_shared/billing/catalogue.ts";
import {
  calculerNouvelleGrille,
  validerChangements,
  type Champ,
  type DifferencePrix,
  type GenreModifiable,
  type LigneServeur,
  type Unite,
} from "../../../../../supabase/functions/_shared/billing/grilleDynamique.ts";

// ── Modèle d'affichage ────────────────────────────────────────────────────────

type Champ_ = { champ: Champ; quantite?: number; titre: string; unite: Unite; valeur: number | string | null; facultatif?: boolean };
type Ligne = { genre: GenreModifiable; code: string; nom: string; note?: string; champs: Champ_[] };
type Groupe = { titre: string; aide?: string; lignes: Ligne[] };

const NOMS_ACTIONS: Partial<Record<CodeActeJetons, string>> = {
  copilot_quick: "Copilote — question rapide",
  copilot_advanced: "Copilote — analyse approfondie",
  analyse_rapide: "Analyse rapide",
  facade_low: "Façade IA — qualité basse",
  facade_medium: "Façade IA — qualité moyenne",
  facade_high: "Façade IA — qualité haute",
  scan_opportunites: "Scan d'opportunités",
  refresh_veille: "Actualisation de la veille",
  rendu_ia: "Rendu IA avant / après",
  export_rapport_ia: "Export de rapport IA",
};

const LIB = (v: string): Champ_ => ({ champ: "libelle", titre: "Libellé", unite: "texte", valeur: v });

function groupes(): Groupe[] {
  const abos = (f: FamilleAbonnement) => ABONNEMENTS.filter((a) => a.famille === f).map<Ligne>((a) => ({
    genre: "abonnement", code: a.code, nom: a.libelle,
    champs: [
      LIB(a.libelle),
      { champ: "prix", titre: "€ HT / mois", unite: "eur", valeur: a.prixMensuelHT },
      ...(f !== "studio" ? [{ champ: "prix_annuel" as Champ, titre: "€ / mois (annuel)", unite: "eur" as Unite, valeur: a.prixMensuelAnnuelHT, facultatif: true }] : []),
      ...(f === "plateforme" ? [{ champ: "jetons_mensuels" as Champ, titre: "Jetons / mois", unite: "nombre" as Unite, valeur: a.jetonsMensuels ?? 0 }] : []),
      ...(f === "api" ? [
        { champ: "credits" as Champ, titre: "Crédits / mois", unite: "nombre" as Unite, valeur: a.credits ?? 0 },
        { champ: "recharge" as Champ, titre: "€ / 1 000 crédits", unite: "eur" as Unite, valeur: a.rechargeParMilleHT ?? 0 },
      ] : []),
    ],
  }));
  const actes = (familles: string[]) => ACTES_EUROS.filter((a) => familles.includes(a.famille)).map<Ligne>((a) => ({
    genre: "acte_euros", code: a.code, nom: a.libelle, note: a.detail,
    champs: [LIB(a.libelle), { champ: "prix", titre: "€ HT", unite: "eur", valeur: a.prixHT }],
  }));
  return [
    { titre: "Formules de la plateforme", aide: "Prix annuel : laissez vide pour ne rien changer, « aucun » pour le retirer.", lignes: abos("plateforme") },
    { titre: "Studio 3D — abonnements", lignes: abos("studio") },
    {
      titre: "Studio 3D — remises (%)", aide: "L'offre pilote s'applique au pack lancement commercial.",
      lignes: PARAMETRES.map((p) => ({ genre: "parametre", code: p.code, nom: p.libelle, champs: [LIB(p.libelle), { champ: "valeur", titre: "%", unite: "pct", valeur: p.valeur }] })),
    },
    { titre: "Studio 3D — à l'unité", lignes: actes(["studio"]) },
    { titre: "Studio 3D — dépassements (abonnés)", lignes: actes(["studio_depassement"]) },
    { titre: "Rapports et particuliers", lignes: actes(["rapport", "particulier"]) },
    {
      titre: "Packs de jetons", aide: "1 jeton = 0,10 € HT. La remise affichée se recalcule ; la table d'achat (credit_packs) suit.",
      lignes: PACKS_JETONS.map((p) => ({
        genre: "pack_jetons", code: p.code, nom: p.libelle, note: `remise ${p.remisePct} %`,
        champs: [LIB(p.libelle), { champ: "prix", titre: "€ HT", unite: "eur", valeur: p.prixHT }, { champ: "jetons", titre: "Jetons", unite: "nombre", valeur: p.jetons }],
      })),
    },
    {
      titre: "Mission à la carte — modules",
      aide: "Ouvrir un module le rend commandable : vérifiez d'abord qu'il fonctionne. Un module ouvert ne peut pas exiger un module fermé.",
      lignes: MODULES_MISSION.map((m) => ({
        genre: "module_mission", code: m.code, nom: `${m.code} · ${m.libelle}`,
        champs: [
          LIB(m.libelle),
          { champ: "statut", titre: "Statut", unite: "statut", valeur: m.statutOffre },
          { champ: "prix", titre: "€ HT", unite: "eur", valeur: m.prixHT },
          ...(m.prixReduitHT !== undefined ? [{ champ: "prix_reduit" as Champ, titre: "Prix réduit", unite: "eur" as Unite, valeur: m.prixReduitHT }] : []),
          ...(m.paliers ?? []).map((p) => ({ champ: "palier" as Champ, quantite: p.quantite, titre: `Palier ${p.quantite}`, unite: "eur" as Unite, valeur: p.prixHT })),
        ],
      })),
    },
    {
      titre: "Mission à la carte — packs", aide: "Un pack ouvert doit coûter moins que ses modules, tous ouverts et payants.",
      lignes: PACKS_MISSION.map((p) => ({
        genre: "pack_mission", code: p.code, nom: p.libelle, note: p.modules.map((l) => (l.quantite > 1 ? `${l.quantite}×${l.code}` : l.code)).join(" + "),
        champs: [LIB(p.libelle), { champ: "statut", titre: "Statut", unite: "statut", valeur: p.statutOffre }, { champ: "prix", titre: "€ HT", unite: "eur", valeur: p.prixHT }],
      })),
    },
    {
      titre: "Actions IA (en jetons)", aide: "Débitées par les fonctions serveur (façades, rendus, exports, veille, copilote).",
      lignes: (Object.keys(ACTES_JETONS) as CodeActeJetons[]).map((c) => ({
        genre: "acte_jetons", code: c, nom: ACTES_JETONS_LIBELLES[c] !== c ? ACTES_JETONS_LIBELLES[c] : (NOMS_ACTIONS[c] ?? c),
        champs: [LIB(ACTES_JETONS_LIBELLES[c]), { champ: "prix", titre: "Jetons", unite: "jetons", valeur: ACTES_JETONS[c] }],
      })),
    },
  ];
}

// ── Formatage et saisie ───────────────────────────────────────────────────────

const STATUTS: Record<string, string> = { disponible: "Ouvert", bientot: "Bientôt", retire: "Retiré" };
const cleChamp = (genre: string, code: string, c: Pick<Champ_, "champ" | "quantite">) => `${genre}|${code}|${c.champ}|${c.quantite ?? ""}`;
const fmtEur = (n: number) => `${n.toLocaleString("fr-FR", { minimumFractionDigits: 0, maximumFractionDigits: 2 })} €`;
function fmt(v: number | string | null, u: Unite): string {
  if (v === null) return "aucun";
  if (typeof v === "string") return u === "statut" ? (STATUTS[v] ?? v) : `« ${v} »`;
  if (u === "eur") return fmtEur(v);
  if (u === "jetons") return `${v.toLocaleString("fr-FR")} jetons`;
  if (u === "pct") return `${v.toLocaleString("fr-FR")} %`;
  return v.toLocaleString("fr-FR");
}
const fmtDate = (iso: string) => new Date(iso).toLocaleString("fr-FR", { dateStyle: "medium", timeStyle: "short" });
const AUCUN = /^(aucun|-|—)$/i;

/** Valeur saisie → valeur du changement (undefined : pas de changement ; NaN : saisie illisible). */
function lire(s: string | undefined, c: Champ_): number | string | null | undefined {
  if (s == null) return undefined;
  if (c.unite === "texte" || c.unite === "statut") {
    const t = s.trim();
    return t === "" || t === c.valeur ? undefined : t;
  }
  const t = s.trim();
  if (t === "") return undefined;
  if (c.facultatif && AUCUN.test(t)) return c.valeur === null ? undefined : null;
  const n = Number(t.replace(/\s/g, "").replace(",", "."));
  return n === c.valeur ? undefined : n;
}

type Version = { version_grille: string; active: boolean; cree_le: string };
type SynchroStripe = { etat: "ok" | "a_resynchroniser" | "non_configure"; message: string; le: string; version: string; erreurs: { lookupKey: string; message: string }[] };
type Journal = { id: number; version_grille: string; action: "publication" | "reactivation"; version_precedente: string | null; auteur: string | null; changements: DifferencePrix[]; cree_le: string };

export default function PrixModifiables() {
  const [saisies, setSaisies] = useState<Record<string, string>>({});
  const [confirmer, setConfirmer] = useState(false);
  const [occupe, setOccupe] = useState<string | null>(null);
  const [message, setMessage] = useState<{ ton: "ok" | "erreur"; texte: string } | null>(null);
  const [versions, setVersions] = useState<Version[]>([]);
  const [journal, setJournal] = useState<Journal[] | null>(null);
  const [active, setActive] = useState<string | null>(null);
  const [moi, setMoi] = useState<string | null>(null);
  const [stripe, setStripe] = useState<{ configure: boolean; synchro: SynchroStripe | null } | null>(null);

  const g = useMemo(groupes, []);
  const etat = etatGrilleNavigateur();

  const charger = useCallback(async () => {
    const [{ data: v }, { data: j, error: ej }, { data: u }] = await Promise.all([
      supabase.from("billing_catalogue_versions").select("version_grille,active,cree_le").order("version_grille", { ascending: false }),
      supabase.from("billing_grille_journal").select("*").order("cree_le", { ascending: false }).limit(100),
      supabase.auth.getUser(),
    ]);
    setVersions((v ?? []) as Version[]);
    setActive(((v ?? []) as Version[]).find((x) => x.active)?.version_grille ?? null);
    setJournal(ej ? null : ((j ?? []) as Journal[]));
    setMoi(u.user?.id ?? null);
    // État Stripe : jamais bloquant (fonction pas encore redéployée → rien d'affiché).
    const { data: es } = await supabase.functions.invoke("admin-tarifs-v1", { body: { action: "etat_stripe" } }).catch(() => ({ data: null }));
    const e = es as { ok?: boolean; configure?: boolean; stripe?: SynchroStripe | null } | null;
    setStripe(e?.ok ? { configure: !!e.configure, synchro: e.stripe ?? null } : null);
  }, []);
  useEffect(() => { void charger(); }, [charger]);

  // Changements saisis, puis contrôle complet avec le code du serveur (calcul local, catalogue en mémoire intact).
  const { changements, illisibles } = useMemo(() => {
    const ch: { genre: GenreModifiable; code: string; champ: Champ; quantite?: number; valeur: number | string | null }[] = [];
    const ill = new Set<string>();
    for (const gr of g) for (const l of gr.lignes) for (const c of l.champs) {
      const k = cleChamp(l.genre, l.code, c);
      const v = lire(saisies[k], c);
      if (v === undefined) continue;
      if (typeof v === "number" && !Number.isFinite(v)) { ill.add(k); continue; }
      ch.push({ genre: l.genre, code: l.code, champ: c.champ, ...(c.quantite !== undefined ? { quantite: c.quantite } : {}), valeur: v });
    }
    return { changements: ch, illisibles: ill };
  }, [saisies, g]);

  const apercu = useMemo(() => {
    if (!changements.length) return null;
    try {
      const valides = validerChangements(changements);
      const base = { version: VERSION_GRILLE, empreinte: empreinteCatalogue(), lignes: lignesCatalogue() as unknown as LigneServeur[] };
      return { ok: true as const, ...calculerNouvelleGrille(base, valides, "2000-01-a") };
    } catch (e) {
      return { ok: false as const, erreur: (e as Error).message };
    }
  }, [changements]);

  const desync = active != null && active !== VERSION_GRILLE;
  const incompatible = etat != null && !etat.ok;
  const bloque = !!occupe || desync || incompatible || illisibles.size > 0 || !apercu || !apercu.ok;

  async function appeler(corps: Record<string, unknown>, succes: (v: string) => string) {
    setMessage(null);
    const { data, error } = await supabase.functions.invoke("admin-tarifs-v1", { body: corps });
    setOccupe(null); setConfirmer(false);
    const r = (data ?? (await (error as { context?: Response } | null)?.context?.json?.().catch(() => null))) as { ok?: boolean; version?: string; message?: string; stripe?: SynchroStripe } | null;
    if (!r?.ok) { setMessage({ ton: "erreur", texte: r?.message ?? "Opération impossible (fonction admin-tarifs-v1 déployée ?)." }); return; }
    if (r.stripe) setStripe((s) => ({ configure: r.stripe!.etat !== "non_configure", synchro: r.stripe! }));
    // Stripe en échec : pas de rechargement automatique, pour laisser lire l'état et resynchroniser.
    const stripeOk = !r.stripe || r.stripe.etat !== "a_resynchroniser";
    const resync = corps.action === "resynchroniser_stripe";
    const suite = resync ? (r.stripe?.message ?? "") : stripeOk ? "La page se recharge pour afficher les nouveaux tarifs partout." : "Rechargez la page après la resynchronisation Stripe.";
    setMessage({ ton: resync && !stripeOk ? "erreur" : "ok", texte: `${succes(r.version ?? "")} ${suite}` });
    if (stripeOk && !resync) window.setTimeout(() => window.location.reload(), 2500);
  }
  const resynchroniser = () => { setOccupe("Synchronisation des prix Stripe…"); void appeler({ action: "resynchroniser_stripe" }, () => "Synchronisation Stripe terminée."); };
  const publier = () => { setOccupe("Publication de la nouvelle grille…"); void appeler({ action: "publier", version_attendue: active, changements }, (v) => `Grille ${v} publiée et active.`); };
  const reactiver = (version: string) => { setOccupe(`Réactivation de la grille ${version}…`); void appeler({ action: "reactiver", version_attendue: active, version }, () => `Grille ${version} réactivée.`); };

  const alerteLigne = (l: Ligne): string | null => {
    const prix = l.champs.find((c) => c.champ === "prix");
    if (!prix || (l.genre !== "acte_euros" && l.genre !== "abonnement")) return null;
    const v = lire(saisies[cleChamp(l.genre, l.code, prix)], prix);
    return alerteCout(l.code, typeof v === "number" ? v : (prix.valeur as number));
  };

  return (
    <div className="space-y-6">
      <div className="rounded-[32px] border border-slate-200 bg-white p-6 shadow-sm">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="max-w-3xl">
            <h2 className="text-lg font-semibold text-slate-900">Tarifs modifiables</h2>
            <p className="mt-1 text-sm text-slate-500">
              Grille active : <strong className="text-slate-800">{active ?? "…"}</strong>. Modifiez ce que vous voulez puis
              publiez : une nouvelle grille est créée et activée aussitôt (site au prochain chargement, serveur en moins
              d'une minute). Les devis de mission déjà proposés devront être refaits.
            </p>
          </div>
          <button type="button" disabled={bloque} onClick={() => setConfirmer(true)}
            className="inline-flex items-center gap-2 rounded-full bg-indigo-600 px-4 py-2 text-sm font-semibold text-white shadow-sm disabled:cursor-not-allowed disabled:bg-slate-300">
            <Save className="h-4 w-4" /> Publier {apercu?.ok ? `${apercu.differences.length} changement${apercu.differences.length > 1 ? "s" : ""}` : ""}
          </button>
        </div>

        {(desync || incompatible) && (
          <Bandeau ton="alerte">
            Le site affiche les tarifs du code (grille {VERSION_GRILLE}) : la grille active en base ({active}) ne correspond pas au
            code déployé{etat && !etat.ok ? ` (${etat.detail})` : ""}. Appliquez la grille 2026-12-c et redéployez avant de modifier les tarifs.
          </Bandeau>
        )}
        {apercu && !apercu.ok && <Bandeau ton="erreur">Publication impossible : {apercu.erreur}</Bandeau>}
        {apercu?.ok && apercu.alertes.length > 0 && (
          <Bandeau ton="alerte"><ul className="space-y-0.5">{apercu.alertes.map((a) => <li key={a}>{a}</li>)}</ul></Bandeau>
        )}
        {message && <Bandeau ton={message.ton === "ok" ? "ok" : "erreur"}>{message.texte}</Bandeau>}
        {stripe && (
          <div className="mt-4 flex flex-wrap items-center gap-3 rounded-2xl border border-slate-200 px-4 py-2 text-sm text-slate-700">
            <CreditCard className="h-4 w-4 text-slate-400" />
            <span>
              Prix Stripe :{" "}
              {stripe.synchro?.etat === "ok" ? <strong className="text-emerald-700">à jour</strong>
                : stripe.synchro?.etat === "a_resynchroniser" ? <strong className="text-rose-700">à resynchroniser</strong>
                : !stripe.configure ? <strong className="text-slate-500">Stripe non configuré</strong>
                : <strong className="text-amber-700">jamais synchronisés</strong>}
              {stripe.synchro && <span className="text-slate-500"> — {stripe.synchro.message} (grille {stripe.synchro.version}, {fmtDate(stripe.synchro.le)})</span>}
              {stripe.synchro?.erreurs?.length ? <span className="block text-xs text-rose-700">{stripe.synchro.erreurs.map((x) => `${x.lookupKey} : ${x.message}`).join(" · ")}</span> : null}
            </span>
            <button type="button" disabled={!!occupe || !stripe.configure} onClick={resynchroniser}
              title={stripe.configure ? "Vérifie tous les prix Stripe et crée ceux qui manquent ou ont changé" : "Posez d'abord STRIPE_SECRET_KEY dans les secrets des fonctions"}
              className="ml-auto inline-flex items-center gap-1 rounded-full border border-slate-300 px-3 py-1 text-xs hover:bg-slate-50 disabled:opacity-50">
              <RefreshCw className="h-3.5 w-3.5" /> Resynchroniser Stripe
            </button>
          </div>
        )}
        {occupe && <p className="mt-4 flex items-center gap-2 text-sm text-slate-600" role="status"><Loader2 className="h-4 w-4 animate-spin" /> {occupe}</p>}

        {confirmer && apercu?.ok && (
          <div className="mt-4 rounded-2xl border border-indigo-200 bg-indigo-50 p-4 text-sm text-slate-800">
            <p className="mb-2 font-semibold">Publier ces changements (nouvelle grille, active immédiatement) ?</p>
            <ul className="mb-3 space-y-1">
              {apercu.differences.map((d) => (
                <li key={`${d.genre}${d.code}${d.champ}${d.quantite ?? ""}`}>
                  {d.libelle} — {d.champ === "palier" ? `palier ${d.quantite}` : d.champ.replace("_", " ")} :{" "}
                  <span className="text-slate-500 line-through">{fmt(d.avant, d.unite)}</span> → <strong>{fmt(d.apres, d.unite)}</strong>
                </li>
              ))}
            </ul>
            <div className="flex gap-2">
              <button type="button" onClick={publier} disabled={!!occupe} className="rounded-full bg-indigo-600 px-4 py-1.5 font-semibold text-white">Confirmer la publication</button>
              <button type="button" onClick={() => setConfirmer(false)} className="rounded-full border border-slate-300 bg-white px-4 py-1.5">Annuler</button>
            </div>
          </div>
        )}

        <div className="mt-6 space-y-8">
          {g.map((gr) => (
            <section key={gr.titre}>
              <h3 className="text-sm font-semibold uppercase tracking-wide text-slate-500">{gr.titre}</h3>
              {gr.aide && <p className="mt-1 text-xs text-slate-500">{gr.aide}</p>}
              <div className="mt-2 divide-y divide-slate-100">
                {gr.lignes.map((l) => {
                  const a = alerteLigne(l);
                  return (
                    <div key={`${l.genre}${l.code}`} className="flex flex-wrap items-end gap-x-4 gap-y-2 py-3">
                      <div className="w-56 shrink-0">
                        <div className="text-sm font-medium text-slate-800">{l.nom}</div>
                        <div className="font-mono text-[11px] text-slate-400">{l.code}{l.note ? <span className="font-sans"> · {l.note}</span> : null}</div>
                      </div>
                      {l.champs.map((c) => {
                        const k = cleChamp(l.genre, l.code, c);
                        const saisie = saisies[k];
                        const change = lire(saisie, c) !== undefined;
                        const faux = illisibles.has(k);
                        const classe = `rounded-lg border px-2 py-1 text-sm ${faux ? "border-rose-400 bg-rose-50" : change ? "border-indigo-400 bg-indigo-50" : "border-slate-300"}`;
                        return (
                          <label key={k} className="flex flex-col text-[11px] text-slate-500">
                            {c.titre}
                            {c.unite === "statut" ? (
                              <select value={saisie ?? String(c.valeur)} onChange={(e) => setSaisies((s) => ({ ...s, [k]: e.target.value }))} className={classe}>
                                {Object.entries(STATUTS).map(([v, t]) => <option key={v} value={v}>{t}</option>)}
                              </select>
                            ) : (
                              <input
                                value={saisie ?? ""}
                                placeholder={c.valeur === null ? "aucun" : typeof c.valeur === "number" ? String(c.valeur).replace(".", ",") : c.valeur}
                                inputMode={c.unite === "texte" ? "text" : "decimal"}
                                onChange={(e) => setSaisies((s) => ({ ...s, [k]: e.target.value }))}
                                className={`${classe} ${c.unite === "texte" ? "w-64" : "w-28 text-right"}`}
                              />
                            )}
                          </label>
                        );
                      })}
                      {l.champs.some((c) => saisies[cleChamp(l.genre, l.code, c)] !== undefined) && (
                        <button type="button" aria-label={`Annuler les saisies : ${l.nom}`} title="Annuler les saisies de cette ligne"
                          onClick={() => setSaisies((s) => { const n = { ...s }; for (const c of l.champs) delete n[cleChamp(l.genre, l.code, c)]; return n; })}
                          className="mb-1.5 text-slate-400 hover:text-slate-700"><Undo2 className="h-4 w-4" /></button>
                      )}
                      {a && <span className="mb-1.5 inline-flex items-center gap-1 text-xs text-amber-700"><AlertTriangle className="h-3.5 w-3.5" /> {a}</span>}
                    </div>
                  );
                })}
              </div>
            </section>
          ))}
        </div>
      </div>

      <div className="rounded-[32px] border border-slate-200 bg-white p-6 shadow-sm">
        <h2 className="mb-4 flex items-center gap-2 text-lg font-semibold text-slate-900"><History className="h-4 w-4 text-indigo-500" /> Historique des grilles</h2>
        {journal === null && <p className="mb-3 text-xs text-slate-500">Journal des publications indisponible (migration 20261211145000_tarifs_admin non appliquée ?).</p>}
        <table className="w-full text-left text-sm">
          <thead className="text-xs uppercase tracking-wide text-slate-400">
            <tr><th className="py-2 pr-4">Grille</th><th className="py-2 pr-4">Créée le</th><th className="py-2 pr-4">Changements</th><th className="py-2 pr-4" /></tr>
          </thead>
          <tbody className="divide-y divide-slate-100 text-slate-700">
            {versions.map((v) => {
              const pub = (journal ?? []).find((j) => j.version_grille === v.version_grille && j.action === "publication");
              return (
                <tr key={v.version_grille}>
                  <td className="py-2 pr-4 font-mono text-xs">
                    {v.version_grille} {v.active && <span className="ml-1 rounded-full bg-emerald-100 px-2 py-0.5 font-sans text-[11px] font-semibold text-emerald-700">active</span>}
                  </td>
                  <td className="py-2 pr-4 whitespace-nowrap">{fmtDate(v.cree_le)}</td>
                  <td className="py-2 pr-4 text-xs">
                    {pub
                      ? <>{pub.changements.map((d) => `${d.libelle} ${d.champ && d.champ !== "prix" ? `(${d.champ === "palier" ? `palier ${d.quantite}` : d.champ.replace("_", " ")}) ` : ""}${fmt(d.avant, d.unite)} → ${fmt(d.apres, d.unite)}`).join(" · ")}<span className="text-slate-400"> — par {pub.auteur === moi ? "vous" : (pub.auteur ?? "?").slice(0, 8)}</span></>
                      : <span className="text-slate-400">Publiée par migration</span>}
                  </td>
                  <td className="py-2 pr-4 text-right">
                    {!v.active && (
                      <button type="button" disabled={!!occupe || !active} onClick={() => reactiver(v.version_grille)}
                        className="inline-flex items-center gap-1 rounded-full border border-slate-300 px-3 py-1 text-xs hover:bg-slate-50 disabled:opacity-50">
                        <RotateCcw className="h-3.5 w-3.5" /> Réactiver
                      </button>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        {(journal ?? []).some((j) => j.action === "reactivation") && (
          <ul className="mt-4 space-y-1 text-xs text-slate-500">
            {(journal ?? []).filter((j) => j.action === "reactivation").map((j) => (
              <li key={j.id}>{fmtDate(j.cree_le)} : grille {j.version_grille} réactivée (avant : {j.version_precedente}) par {j.auteur === moi ? "vous" : (j.auteur ?? "?").slice(0, 8)}</li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

function Bandeau({ ton, children }: { ton: "ok" | "alerte" | "erreur"; children: ReactNode }) {
  const styles = { ok: "border-emerald-200 bg-emerald-50 text-emerald-800", alerte: "border-amber-200 bg-amber-50 text-amber-800", erreur: "border-rose-200 bg-rose-50 text-rose-800" }[ton];
  const Icone = ton === "ok" ? CheckCircle2 : ton === "alerte" ? AlertTriangle : XCircle;
  return (
    <div className={`mt-4 flex items-start gap-2 rounded-2xl border px-4 py-3 text-sm ${styles}`} role="status">
      <Icone className="mt-0.5 h-4 w-4 shrink-0" /><div>{children}</div>
    </div>
  );
}
