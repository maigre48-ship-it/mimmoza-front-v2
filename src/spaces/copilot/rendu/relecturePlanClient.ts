// src/spaces/copilot/rendu/relecturePlanClient.ts
// RELECTURE-PLANS-1 — appel de l'Edge Function relire-plan-v1 avec la session de l'utilisateur (jamais la clé anon seule :
// la fonction refuse un appel sans compte connecté). La réponse est relue sans confiance par lireReponseRelecture.
// RELECTURE-PLANS-2 :
//   · la relecture envoie la pièce jointe et l'appel de lecture (mémoire du serveur : même page jamais refacturée) ;
//   · mémoire du serveur (table plan_relectures, RLS propriétaire) : lecture de la relecture d'un niveau, mise à jour des
//     décisions et du résultat de l'écriture dans le projet. Table absente (migration non appliquée) ou erreur : `null`,
//     le composant garde la mémoire locale ;
//   · écriture des corrections acceptées dans le projet : import-plans-v1 avec l'en-tête de la relecture validée.
// LECTURE-PLANS-16 : contexte de la relecture (niveaux de la carte, format) ; appel d'un LOT de tuiles (option désactivée).
import { supabase, SUPABASE_ANON_KEY, SUPABASE_URL } from '@/lib/supabaseClient';
import {
  corpsApplication, depuisLigneServeur, lireReponseApplication, lireReponseRelecture,
  type ApplicationProjet, type CorrectionProjet, type Decisions, type EntreeLecture, type PlanResume, type RelectureMemorisee, type ResultatApplication, type ResultatRelecture,
} from './relecturePlan';

export interface DemandeRelecture {
  readonly imagePngBase64: string; readonly plan: PlanResume; readonly page: number | null; readonly conversationId?: string | null;
  /** RELECTURE-PLANS-2 : chemin de la pièce jointe relue et appel de lecture (mémoire du serveur). */
  readonly pieceJointe?: string | null; readonly appelId?: string | null;
  /** LECTURE-PLANS-16 : contexte (hors empreinte : une page déjà relue n'est pas refacturée). */
  readonly contexte?: { readonly niveaux_carte: readonly string[]; readonly format: 'pdf' | 'image' | 'dxf' } | null;
}
/** LECTURE-PLANS-16 : un lot de tuiles d'une page (grille de relectureTuiles.ts). */
export interface DemandeLotTuiles extends Omit<DemandeRelecture, 'imagePngBase64'> {
  readonly tuiles: readonly { readonly indice: number; readonly x: number; readonly y: number; readonly base64: string }[];
  readonly grille: { readonly largeurPx: number; readonly hauteurPx: number; readonly pxParMm: number | null; readonly total: number };
  readonly lot: { readonly numero: number; readonly sur: number };
}

const base = () => (SUPABASE_URL ?? '').replace(/\/+$/, '');

const champsCommuns = (d: Omit<DemandeRelecture, 'imagePngBase64'>) => ({
  plan: d.plan, page: d.page,
  ...(d.conversationId ? { conversation_id: d.conversationId } : {}),
  ...(d.pieceJointe ? { piece_jointe: d.pieceJointe } : {}),
  ...(d.appelId ? { appel_id: d.appelId } : {}),
  ...(d.contexte ? { contexte: d.contexte } : {}),
});

async function poster(corps: Record<string, unknown>): Promise<ResultatRelecture> {
  const { data } = await supabase.auth.getSession();
  const jeton = data.session?.access_token;
  if (!jeton || !SUPABASE_URL) return lireReponseRelecture(401, null);
  try {
    const r = await fetch(`${base()}/functions/v1/relire-plan-v1`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${jeton}`, apikey: SUPABASE_ANON_KEY ?? '' },
      body: JSON.stringify(corps),
    });
    return lireReponseRelecture(r.status, await r.json().catch(() => null));
  } catch {
    return { ok: false, code: 'reseau', message: 'La relecture n’a pas pu être jointe (connexion). Aucun jeton n’a été débité.' };
  }
}

/** LECTURE-PLANS-16 : relecture d'un LOT de tuiles (refusée par le serveur tant que l'option n'est pas activée). */
export function appelerRelectureLot(d: DemandeLotTuiles): Promise<ResultatRelecture> {
  return poster({
    mode: 'tuiles', ...champsCommuns(d),
    grille: { largeur_px: d.grille.largeurPx, hauteur_px: d.grille.hauteurPx, px_par_mm: d.grille.pxParMm, total: d.grille.total },
    lot: d.lot, tuiles: d.tuiles.map((t) => ({ indice: t.indice, x: t.x, y: t.y, image_png_base64: t.base64 })),
  });
}

export function appelerRelecture(d: DemandeRelecture): Promise<ResultatRelecture> {
  return poster({ image_png_base64: d.imagePngBase64, ...champsCommuns(d) });
}

const COLONNES = 'id, page, relecture, decisions, application, cout_jetons, cout_jetons_reserves, cout_eur_ht, modele, cree_le';

/** Relecture mémorisée côté serveur pour un appel de lecture et un niveau ; null si aucune ou mémoire indisponible. */
export async function lireMemoireServeur(appelId: string, niveauId: string): Promise<RelectureMemorisee | null> {
  try {
    const { data, error } = await supabase.from('plan_relectures').select(COLONNES)
      .eq('appel_id', appelId).eq('niveau_id', niveauId).order('cree_le', { ascending: false }).limit(1).maybeSingle();
    if (error || !data) return null;
    return depuisLigneServeur(data);
  } catch { return null; }
}

/** Décisions de l'utilisateur (RLS : propriétaire ; seules les colonnes decisions et application sont modifiables). */
export async function ecrireDecisionsServeur(id: string, decisions: Decisions): Promise<boolean> {
  try { const { error } = await supabase.from('plan_relectures').update({ decisions }).eq('id', id); return !error; } catch { return false; }
}
export async function ecrireApplicationServeur(id: string, application: ApplicationProjet): Promise<boolean> {
  try { const { error } = await supabase.from('plan_relectures').update({ application }).eq('id', id); return !error; } catch { return false; }
}

/** Écrit les corrections ACCEPTÉES dans une nouvelle version du projet (import-plans-v1, en-tête de la relecture validée). */
export async function appliquerCorrectionsAuProjet(
  entree: EntreeLecture, corrections: readonly CorrectionProjet[],
  o: { conversationId?: string | null; modele?: string | null; date?: string | null; relectureId?: string | null },
): Promise<ResultatApplication> {
  const { data } = await supabase.auth.getSession();
  const jeton = data.session?.access_token;
  const maintenant = new Date().toISOString();
  if (!jeton || !SUPABASE_URL) return lireReponseApplication(401, null, maintenant);
  try {
    const r = await fetch(`${base()}/functions/v1/import-plans-v1`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${jeton}`, apikey: SUPABASE_ANON_KEY ?? '', 'x-mimmoza-relecture': 'validee' },
      body: JSON.stringify(corpsApplication(entree, corrections, o)),
    });
    return lireReponseApplication(r.status, await r.json().catch(() => null), maintenant);
  } catch {
    return { ok: false, message: 'Le projet n’a pas pu être joint (connexion). Rien n’a été modifié.' };
  }
}
