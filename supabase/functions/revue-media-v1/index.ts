// supabase/functions/revue-media-v1/index.ts
// =============================================================
// VIS-84 — Fichiers à relire pour un RELECTEUR (lien de revue, sans compte Mimmoza).
// Les images et le film livrés sont dans le compartiment PRIVÉ `studio-rendus` : le relecteur
// n'a ni session ni droit de lecture. Cette fonction vérifie le jeton (en-tête `x-revue-jeton`,
// empreinte SHA-256 comparée à revue_liens, lien non révoqué et non expiré) puis rend des adresses
// SIGNÉES (1 h) des seuls fichiers du livrable de ce lien. Rien d'autre n'est lisible.
// (Une visite 360° est déjà publique : compartiment `visites`.)
// NON DÉPLOYÉE : `supabase functions deploy revue-media-v1 --no-verify-jwt` après application de la migration VIS-84.
// =============================================================
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { mediasDuResultat, jetonValide, type Support } from '../../../src/lib/revue/modele.ts';

const CORS: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-revue-jeton',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const json = (status: number, corps: unknown) => new Response(JSON.stringify(corps), { status, headers: { ...CORS, 'content-type': 'application/json' } });

async function empreinte(jeton: string): Promise<string> {
  const h = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(jeton));
  return [...new Uint8Array(h)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method !== 'POST') return json(405, { erreur: 'méthode non autorisée' });
  const jeton = req.headers.get('x-revue-jeton');
  if (!jetonValide(jeton)) return json(401, { erreur: 'lien de revue invalide' });
  const url = Deno.env.get('SUPABASE_URL');
  const cle = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!url || !cle) return json(500, { erreur: 'configuration absente' });
  const admin = createClient(url, cle, { auth: { persistSession: false } });
  const { data: lien } = await admin.from('revue_liens').select('job_id, expire_le, revoque_le')
    .eq('jeton_empreinte', await empreinte(jeton)).maybeSingle();
  if (!lien || lien.revoque_le || new Date(lien.expire_le).getTime() <= Date.now()) return json(401, { erreur: 'lien de revue expiré ou révoqué' });
  const { data: job } = await admin.from('studio_jobs').select('type, statut, resultat').eq('id', lien.job_id).maybeSingle();
  if (!job || job.statut !== 'termine' || !['image', 'film'].includes(job.type)) return json(404, { erreur: 'aucun fichier à relire' });
  const medias = mediasDuResultat(job.type as Support, job.resultat);
  const signe = async (c: string) => (await admin.storage.from('studio-rendus').createSignedUrl(c, 3600)).data?.signedUrl ?? null;
  const sortie = [];
  for (const m of medias) {
    const u = await signe(m.chemin);
    if (u) sortie.push({ ...m, url: u, urlPoster: m.poster ? await signe(m.poster) : null });
  }
  return json(200, { medias: sortie });
});
