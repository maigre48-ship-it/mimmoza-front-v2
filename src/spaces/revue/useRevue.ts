// src/spaces/revue/useRevue.ts
// =============================================================================
// VIS-84 — État d'une revue (visite 360°, images ou film) : contexte (propriétaire / relecteur),
// fils de discussion, publication, réponses, statut, liens de relecture. Rafraîchi toutes les 20 s
// tant que la revue est ouverte (plusieurs relecteurs en même temps).
// Le dépôt Supabase n'est chargé qu'à l'ouverture (import dynamique) : la visite publique reste légère.
// =============================================================================

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { construireFils, nettoyerNom, nettoyerTexte, type Ancrage, type Commentaire, type Fil, type ModeRevue, type RoleRelecteur, type StatutCommentaire, type Support } from "../../lib/revue/modele";
import type { ContexteRevue, DepotRevue, LienRevue } from "../../lib/revue/depot";

export type EtatRevue =
  | { readonly type: "inactif" }
  | { readonly type: "chargement" }
  | { readonly type: "erreur"; readonly message: string }
  | { readonly type: "pret"; readonly ctx: ContexteRevue };

export interface OptionsRevue {
  readonly mode: ModeRevue;
  readonly support: Support;
  readonly visiteId?: string | null;
  readonly jobId?: string | null;
  /** Dépôt fourni (démonstration, tests) ; sinon Supabase. */
  readonly depot?: DepotRevue | null;
}

export interface Revue {
  readonly etat: EtatRevue;
  readonly fils: readonly Fil[];
  readonly nom: string;
  readonly setNom: (n: string) => void;
  readonly occupe: boolean;
  readonly erreur: string | null;
  readonly effacerErreur: () => void;
  readonly publier: (ancrage: Ancrage, texte: string) => Promise<boolean>;
  readonly repondre: (fil: Fil, texte: string) => Promise<boolean>;
  readonly basculerStatut: (fil: Fil) => Promise<void>;
  readonly modifier: (c: Commentaire, texte: string) => Promise<boolean>;
  readonly estMoi: (c: Commentaire) => boolean;
  readonly peutPartager: boolean;
  readonly creerLien: (libelle: string, role: RoleRelecteur, jours: number) => Promise<{ jeton: string; expireLe: string } | null>;
  readonly liens: readonly LienRevue[];
  readonly revoquer: (l: LienRevue) => Promise<void>;
  readonly depot: DepotRevue | null;
  readonly recharger: () => Promise<void>;
}

const CLE_NOM = "mimmoza-revue-nom";

async function depotParDefaut(o: OptionsRevue): Promise<DepotRevue | null> {
  if (o.depot) return o.depot;
  if (!o.mode || o.mode.type === "demo") return null;
  const [{ depotSupabase }, { createClient }] = await Promise.all([import("../../lib/revue/depot"), import("@supabase/supabase-js")]);
  const env = (import.meta as unknown as { env?: Record<string, string | undefined> }).env ?? {};
  if (o.mode.type === "relecteur") {
    // Client dédié SANS session : le jeton du lien voyage dans l'en-tête, la RLS fait le reste.
    const client = createClient(env.VITE_SUPABASE_URL ?? "", env.VITE_SUPABASE_ANON_KEY ?? "", {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false, storageKey: "mimmoza-revue-relecteur" },
      global: { headers: { "x-revue-jeton": o.mode.jeton } },
    });
    return depotSupabase({ client, mode: o.mode, urlFonctions: env.VITE_SUPABASE_URL ? `${env.VITE_SUPABASE_URL}/functions/v1` : null, cleAnon: env.VITE_SUPABASE_ANON_KEY ?? null });
  }
  const { supabase } = await import("../../lib/supabaseClient");
  return depotSupabase({ client: supabase, mode: { type: "proprietaire" }, visiteId: o.visiteId ?? null, jobId: o.jobId ?? null });
}

export function useRevue(o: OptionsRevue, actif: boolean): Revue {
  const [etat, setEtat] = useState<EtatRevue>({ type: "inactif" });
  const [commentaires, setCommentaires] = useState<Commentaire[]>([]);
  const [liens, setLiens] = useState<LienRevue[]>([]);
  const [occupe, setOccupe] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);
  const [nom, setNomEtat] = useState(() => (typeof localStorage !== "undefined" ? localStorage.getItem(CLE_NOM) : null) ?? "");
  const depot = useRef<DepotRevue | null>(null);
  const ctxRef = useRef<ContexteRevue | null>(null);
  const opts = useRef(o);
  opts.current = o;
  const cleOptions = `${o.mode?.type ?? "-"}|${o.mode?.type === "relecteur" ? o.mode.jeton : ""}|${o.visiteId ?? ""}|${o.jobId ?? ""}|${o.depot ? "d" : ""}`;

  const setNom = useCallback((n: string) => {
    setNomEtat(n);
    try { localStorage.setItem(CLE_NOM, n); } catch { /* navigation privée */ }
  }, []);

  const recharger = useCallback(async () => {
    const d = depot.current, ctx = ctxRef.current;
    if (!d || !ctx) return;
    try {
      setCommentaires(await d.lister(ctx.jobId));
      if (ctx.role === "proprietaire" && d.liens) setLiens(await d.liens(ctx.jobId));
    } catch (e) {
      setErreur(e instanceof Error ? e.message : "Les commentaires n'ont pas pu être chargés.");
    }
  }, []);

  useEffect(() => {
    if (!actif || !o.mode) return;
    let vivant = true;
    setEtat({ type: "chargement" });
    (async () => {
      try {
        const d = await depotParDefaut(opts.current);
        if (!d) throw new Error("La revue n'est pas disponible ici.");
        const ctx = await d.contexte();
        if (!vivant) return;
        if (!ctx) {
          setEtat({ type: "erreur", message: opts.current.mode?.type === "relecteur"
            ? "Ce lien de revue n'est plus valable (expiré ou révoqué). Demandez un nouveau lien au promoteur."
            : "Connectez-vous avec le compte qui a commandé ce rendu pour voir et partager ses commentaires." });
          return;
        }
        depot.current = d;
        ctxRef.current = ctx;
        if (!nom && ctx.libelleLien) setNomEtat(ctx.libelleLien);
        setEtat({ type: "pret", ctx });
        await recharger();
      } catch (e) {
        if (vivant) setEtat({ type: "erreur", message: e instanceof Error ? e.message : "La revue n'a pas pu être ouverte." });
      }
    })();
    const t = window.setInterval(() => void recharger(), 20000);
    return () => { vivant = false; window.clearInterval(t); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [actif, cleOptions, recharger]);

  const fils = useMemo(() => construireFils(commentaires), [commentaires]);

  const auteur = useCallback(() => nettoyerNom(nom) ?? (ctxRef.current?.role === "proprietaire" ? "Promoteur" : ctxRef.current?.libelleLien ?? "Relecteur"), [nom]);

  const ecrire = useCallback(async (parentId: string | null, ancrage: Ancrage | null, texte: string) => {
    const d = depot.current, ctx = ctxRef.current;
    const t = nettoyerTexte(texte);
    if (!d || !ctx) return false;
    if (!t) { setErreur("Écrivez un commentaire (2 000 caractères au plus)."); return false; }
    setOccupe(true);
    try {
      const c = await d.ajouter({ jobId: ctx.jobId, support: ctx.support, parentId, ancrage, texte: t, auteur: auteur() }, ctx);
      setCommentaires((l) => [...l.filter((x) => x.id !== c.id), c]);
      return true;
    } catch (e) {
      setErreur(e instanceof Error ? e.message : "Le commentaire n'a pas pu être publié.");
      return false;
    } finally {
      setOccupe(false);
    }
  }, [auteur]);

  const estMoi = useCallback((c: Commentaire) => {
    const ctx = ctxRef.current;
    if (!ctx) return false;
    return ctx.role === "relecteur" ? c.lienId === ctx.lienId : c.role === "proprietaire" && c.auteurId === ctx.userId;
  }, []);

  return {
    etat, fils, nom, setNom, occupe, erreur, effacerErreur: () => setErreur(null), depot: depot.current, recharger,
    publier: (a, t) => ecrire(null, a, t),
    repondre: (f, t) => ecrire(f.racine.id, null, t),
    basculerStatut: async (f) => {
      const d = depot.current;
      if (!d) return;
      const statut: StatutCommentaire = f.racine.statut === "ouvert" ? "traite" : "ouvert";
      try {
        await d.changerStatut(f.racine.id, statut);
        setCommentaires((l) => l.map((c) => (c.id === f.racine.id ? { ...c, statut, traiteLe: statut === "traite" ? new Date().toISOString() : null } : c)));
      } catch (e) {
        setErreur(e instanceof Error ? e.message : "Le statut n'a pas pu être changé.");
      }
    },
    modifier: async (c, texte) => {
      const d = depot.current;
      const t = nettoyerTexte(texte);
      if (!d || !t) return false;
      try {
        await d.modifierTexte(c.id, t);
        setCommentaires((l) => l.map((x) => (x.id === c.id ? { ...x, texte: t } : x)));
        return true;
      } catch (e) {
        setErreur(e instanceof Error ? e.message : "Le commentaire n'a pas pu être modifié.");
        return false;
      }
    },
    estMoi,
    peutPartager: etat.type === "pret" && etat.ctx.role === "proprietaire" && !!depot.current?.creerLien,
    creerLien: async (libelle, role, jours) => {
      const d = depot.current, ctx = ctxRef.current;
      if (!d?.creerLien || !ctx) return null;
      try {
        const r = await d.creerLien(ctx.jobId, libelle, role, jours);
        await recharger();
        return r;
      } catch (e) {
        setErreur(e instanceof Error ? e.message : "Le lien n'a pas pu être créé.");
        return null;
      }
    },
    liens,
    revoquer: async (l) => {
      try {
        await depot.current?.revoquer?.(l.id);
        await recharger();
      } catch (e) {
        setErreur(e instanceof Error ? e.message : "Le lien n'a pas pu être révoqué.");
      }
    },
  };
}
