// supabase/functions/commande-image-depot-v1/index.ts — IMAGES-3 (voir handler.ts). verify_jwt = false (config.toml) :
// l'appelant est la machine louée, sans compte ; l'autorisation est la capacité signée (RENDU_DEVIS_SECRET).
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { repondreDepot, traiterDepot } from './handler.ts';
import { portDepotSupabase } from '../_shared/rendu/depotSupabase.ts';

const env = (k: string) => Deno.env.get(k) ?? undefined;
const SUPABASE_URL = env('SUPABASE_URL') ?? '';

function premiereCleJson(raw: string | undefined): string | null {
  if (!raw) return null;
  try {
    const p = JSON.parse(raw);
    if (typeof p === 'string') return p;
    if (p && typeof p === 'object') { const v = Object.values(p).find((x) => typeof x === 'string'); return typeof v === 'string' ? v : null; }
  } catch { return raw; }
  return null;
}
const CLE_SERVEUR = premiereCleJson(env('SUPABASE_SECRET_KEYS')) ?? env('SUPABASE_SERVICE_ROLE_KEY') ?? env('SERVICE_ROLE_KEY') ?? '';

Deno.serve(async (req: Request) => {
  const secret = env('RENDU_DEVIS_SECRET') ?? '';
  if (!SUPABASE_URL || !CLE_SERVEUR || secret.length < 16) {
    return repondreDepot({ statutHttp: 503, corps: { ok: false, code: 'indisponible', message: 'Dépôt non ouvert.' } });
  }
  const serveur = createClient(SUPABASE_URL, CLE_SERVEUR, { auth: { persistSession: false, autoRefreshToken: false } });
  return await traiterDepot(req, { secret, maintenant: Date.now(), ...portDepotSupabase(serveur) });
});
