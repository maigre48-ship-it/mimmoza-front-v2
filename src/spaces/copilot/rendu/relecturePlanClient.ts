// src/spaces/copilot/rendu/relecturePlanClient.ts
// RELECTURE-PLANS-1 — appel de l'Edge Function relire-plan-v1 avec la session de l'utilisateur (jamais la clé anon seule :
// la fonction refuse un appel sans compte connecté). La réponse est relue sans confiance par lireReponseRelecture.
import { supabase, SUPABASE_ANON_KEY, SUPABASE_URL } from '@/lib/supabaseClient';
import { lireReponseRelecture, type PlanResume, type ResultatRelecture } from './relecturePlan';

export interface DemandeRelecture { readonly imagePngBase64: string; readonly plan: PlanResume; readonly page: number | null; readonly conversationId?: string | null }

export async function appelerRelecture(d: DemandeRelecture): Promise<ResultatRelecture> {
  const { data } = await supabase.auth.getSession();
  const jeton = data.session?.access_token;
  if (!jeton || !SUPABASE_URL) return lireReponseRelecture(401, null);
  try {
    const r = await fetch(`${SUPABASE_URL.replace(/\/+$/, '')}/functions/v1/relire-plan-v1`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${jeton}`, apikey: SUPABASE_ANON_KEY ?? '' },
      body: JSON.stringify({ image_png_base64: d.imagePngBase64, plan: d.plan, page: d.page, ...(d.conversationId ? { conversation_id: d.conversationId } : {}) }),
    });
    return lireReponseRelecture(r.status, await r.json().catch(() => null));
  } catch {
    return { ok: false, code: 'reseau', message: 'La relecture n’a pas pu être jointe (connexion). Aucun jeton n’a été débité.' };
  }
}
