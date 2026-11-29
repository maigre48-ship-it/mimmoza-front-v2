// src/lib/revue/depot.ts
// =============================================================================
// VIS-84 — Accès aux commentaires de revue (tables `revue_liens` / `revue_commentaires`,
// migration 20261128230000_vis84_revue_collaborative.sql, NON appliquée à ce jour).
//   * PROPRIÉTAIRE : client Supabase du site (session), RLS « propriétaire du projet ».
//   * RELECTEUR    : client dédié, SANS session, qui envoie le jeton du lien dans l'en-tête
//                    `x-revue-jeton` ; la RLS ne lui ouvre que le livrable de ce lien, et l'écriture
//                    de SES commentaires. Sans jeton valide : rien (aucun accès anonyme).
// Le module n'est chargé qu'à l'ouverture de la revue (import dynamique depuis la visite).
// =============================================================================

import type { SupabaseClient } from "@supabase/supabase-js";
import {
  lireCommentaire, mediasDuResultat, type Ancrage, type Commentaire, type LigneCommentaire, type MediaRevue, type RoleRelecteur,
  type StatutCommentaire, type Support,
} from "./modele";

export const EN_TETE_JETON = "x-revue-jeton";

export interface ContexteRevue {
  readonly jobId: string;
  readonly support: Support;
  readonly visiteId: string | null;
  readonly role: "proprietaire" | "relecteur";
  /** Lien du relecteur (ses commentaires portent ce lien). */
  readonly lienId: string | null;
  readonly libelleLien: string | null;
  readonly peutCommenter: boolean;
  readonly userId: string | null;
  readonly expireLe: string | null;
}

export interface NouveauCommentaire {
  readonly jobId: string;
  readonly support: Support;
  readonly parentId: string | null;
  readonly ancrage: Ancrage | null;
  readonly texte: string;
  readonly auteur: string;
}

export interface LienRevue {
  readonly id: string;
  readonly libelle: string;
  readonly role: RoleRelecteur;
  readonly expireLe: string;
  readonly revoqueLe: string | null;
  readonly creeLe: string;
}

export interface DepotRevue {
  contexte(): Promise<ContexteRevue | null>;
  lister(jobId: string): Promise<Commentaire[]>;
  ajouter(c: NouveauCommentaire, ctx: ContexteRevue): Promise<Commentaire>;
  changerStatut(id: string, statut: StatutCommentaire): Promise<void>;
  modifierTexte(id: string, texte: string): Promise<void>;
  /** Propriétaire seulement. Le jeton en clair n'est rendu qu'UNE fois (seule son empreinte est stockée). */
  creerLien?(jobId: string, libelle: string, role: RoleRelecteur, jours: number): Promise<{ jeton: string; expireLe: string }>;
  liens?(jobId: string): Promise<LienRevue[]>;
  revoquer?(lienId: string): Promise<void>;
  /** Adresses des médias livrés (images, film), signées pour une heure. */
  medias?(ctx: ContexteRevue): Promise<Array<MediaRevue & { url: string; urlPoster: string | null }>>;
}

export class ErreurRevue extends Error {}

const COLONNES = "id, job_id, parent_id, auteur_id, lien_id, auteur_nom, support, ancrage, texte, statut, cree_le, maj_le, traite_le";

function message(e: { message?: string; code?: string } | null, defaut: string): string {
  if (!e) return defaut;
  // VIS-85 : migration de la revue non appliquée — table absente (42P01, ou PGRST205 « table introuvable » de PostgREST)
  // ou fonction absente (42883, ou PGRST202 « fonction introuvable ») : même message clair, jamais une erreur technique.
  if (e.code === "42P01" || e.code === "PGRST205" || e.code === "42883" || e.code === "PGRST202"
    || /relation .* does not exist|Could not find the (table|function) /.test(e.message ?? "")) return "La revue n'est pas encore activée sur ce projet.";
  if (e.code === "42501" || /row-level security/.test(e.message ?? "")) return "Ce lien de revue ne permet pas cette action (lien expiré ou révoqué ?).";
  return defaut;
}

export interface OptionsSupabase {
  readonly client: SupabaseClient;
  readonly mode: { readonly type: "relecteur"; readonly jeton: string } | { readonly type: "proprietaire" };
  /** Visite 360° (propriétaire) : le livrable se retrouve par son identifiant de visite. */
  readonly visiteId?: string | null;
  /** Images / film (propriétaire) : livrable connu. */
  readonly jobId?: string | null;
  /** Signature des fichiers pour le RELECTEUR (fonction Edge revue-media-v1) ; le propriétaire signe lui-même. */
  readonly urlFonctions?: string | null;
  readonly cleAnon?: string | null;
}

export function depotSupabase(o: OptionsSupabase): DepotRevue {
  const db = o.client;
  return {
    async contexte() {
      if (o.mode.type === "relecteur") {
        const { data, error } = await db.rpc("revue_lien_info");
        if (error) throw new ErreurRevue(message(error, "Le lien de revue n'a pas pu être vérifié."));
        const l = (Array.isArray(data) ? data[0] : data) as Record<string, unknown> | null;
        if (!l?.job_id) return null;
        return {
          jobId: String(l.job_id), support: l.support as Support, visiteId: (l.visite_id as string | null) ?? null, role: "relecteur",
          lienId: String(l.lien_id), libelleLien: (l.libelle as string) ?? null, peutCommenter: l.peut_commenter !== false, userId: null,
          expireLe: (l.expire_le as string) ?? null,
        };
      }
      const { data: u } = await db.auth.getUser();
      const userId = u?.user?.id ?? null;
      if (!userId) return null;
      let q = db.from("studio_jobs").select("id, type, resultat").eq("user_id", userId).eq("statut", "termine");
      if (o.jobId) q = q.eq("id", o.jobId);
      else if (o.visiteId) q = q.eq("type", "visite360").eq("resultat->>visite_id", o.visiteId);
      else return null;
      const { data, error } = await q.order("termine_le", { ascending: false }).limit(1);
      if (error || !data?.length) return null;
      const j = data[0] as { id: string; type: Support; resultat: Record<string, unknown> | null };
      return {
        jobId: j.id, support: j.type, visiteId: typeof j.resultat?.visite_id === "string" ? j.resultat.visite_id : null, role: "proprietaire",
        lienId: null, libelleLien: null, peutCommenter: true, userId, expireLe: null,
      };
    },
    async lister(jobId) {
      const { data, error } = await db.from("revue_commentaires").select(COLONNES).eq("job_id", jobId).order("cree_le").limit(1000);
      if (error) throw new ErreurRevue(message(error, "Les commentaires n'ont pas pu être chargés."));
      return (data as LigneCommentaire[]).map(lireCommentaire).filter((c): c is Commentaire => c !== null);
    },
    async ajouter(c, ctx) {
      const ligne: Record<string, unknown> = {
        job_id: c.jobId, support: c.support, parent_id: c.parentId, ancrage: c.parentId ? {} : c.ancrage, texte: c.texte, auteur_nom: c.auteur,
        ...(ctx.role === "relecteur" ? { lien_id: ctx.lienId } : { auteur_id: ctx.userId }),
      };
      const { data, error } = await db.from("revue_commentaires").insert(ligne).select(COLONNES).single();
      if (error || !data) throw new ErreurRevue(message(error, "Le commentaire n'a pas pu être publié."));
      const lu = lireCommentaire(data as LigneCommentaire);
      if (!lu) throw new ErreurRevue("Le commentaire publié est illisible.");
      return lu;
    },
    async changerStatut(id, statut) {
      const { error } = await db.from("revue_commentaires").update({ statut }).eq("id", id);
      if (error) throw new ErreurRevue(message(error, "Le statut n'a pas pu être changé."));
    },
    async modifierTexte(id, texte) {
      const { error } = await db.from("revue_commentaires").update({ texte }).eq("id", id);
      if (error) throw new ErreurRevue(message(error, "Le commentaire n'a pas pu être modifié."));
    },
    ...(o.mode.type === "proprietaire" ? {
      async creerLien(jobId: string, libelle: string, role: RoleRelecteur, jours: number) {
        const { data, error } = await db.rpc("revue_creer_lien", { p_job: jobId, p_libelle: libelle, p_role: role, p_jours: jours });
        const l = (Array.isArray(data) ? data[0] : data) as { jeton?: string; expire_le?: string } | null;
        if (error || !l?.jeton) throw new ErreurRevue(message(error, "Le lien de revue n'a pas pu être créé."));
        return { jeton: l.jeton, expireLe: l.expire_le ?? "" };
      },
      async liens(jobId: string) {
        const { data, error } = await db.from("revue_liens").select("id, libelle, role, expire_le, revoque_le, cree_le").eq("job_id", jobId).order("cree_le", { ascending: false });
        if (error) throw new ErreurRevue(message(error, "Les liens n'ont pas pu être chargés."));
        return (data as Array<Record<string, string | null>>).map((l) => ({
          id: l.id!, libelle: l.libelle!, role: l.role as RoleRelecteur, expireLe: l.expire_le!, revoqueLe: l.revoque_le, creeLe: l.cree_le!,
        }));
      },
      async revoquer(lienId: string) {
        const { error } = await db.from("revue_liens").update({ revoque_le: new Date().toISOString() }).eq("id", lienId);
        if (error) throw new ErreurRevue(message(error, "Le lien n'a pas pu être révoqué."));
      },
    } : {}),
    async medias(ctx) {
      if (ctx.role === "relecteur") {
        if (!o.urlFonctions || o.mode.type !== "relecteur") return [];
        const rep = await fetch(`${o.urlFonctions.replace(/\/+$/, "")}/revue-media-v1`, {
          method: "POST",
          headers: { "content-type": "application/json", ...(o.cleAnon ? { apikey: o.cleAnon, authorization: `Bearer ${o.cleAnon}` } : {}), [EN_TETE_JETON]: o.mode.jeton },
          body: "{}",
        });
        // VIS-85 : fonction revue-media-v1 pas encore déployée (404) — dit clairement, sans promettre de fichier.
        if (rep.status === 404) throw new ErreurRevue("La relecture des images et du film n'est pas encore activée (service de fichiers non déployé). Les visites 360° se relisent déjà par leur lien.");
        if (!rep.ok) throw new ErreurRevue("Les fichiers à relire ne sont pas accessibles.");
        const j = (await rep.json()) as { medias?: Array<MediaRevue & { url: string; urlPoster: string | null }> };
        return j.medias ?? [];
      }
      const { data } = await db.from("studio_jobs").select("type, resultat").eq("id", ctx.jobId).single();
      const liste = mediasDuResultat(ctx.support, (data as { resultat?: unknown } | null)?.resultat);
      return Promise.all(liste.map(async (m) => {
        const signe = async (c: string) => (await db.storage.from("studio-rendus").createSignedUrl(c, 3600)).data?.signedUrl ?? null;
        const url = await signe(m.chemin);
        if (!url) throw new ErreurRevue("Le fichier n'est pas encore accessible.");
        return { ...m, url, urlPoster: m.poster ? await signe(m.poster) : null };
      }));
    },
  };
}
