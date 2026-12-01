// src/spaces/copilot/rendu/medias.ts
// UI-2 — Résolution des médias du contrat vers une URL : seaux privés `studio-rendus` et `bim-livrables` → URL signée
// (1 h, mise en cache), seau public `visites` → URL publique. Aucune autre origine n'est possible (contrat).
import { supabase } from '@/lib/supabaseClient';
import type { RefMedia } from '@shared/conversation/blocs';

const DUREE_S = 3600;
const cache = new Map<string, { url: string; expire: number }>();

export async function resoudreMediaSupabase(ref: RefMedia, telecharger?: string): Promise<string | null> {
  if (ref.url && !telecharger) return ref.url;
  const cle = `${ref.seau}/${ref.chemin}|${telecharger ?? ''}`;
  const c = cache.get(cle);
  if (c && c.expire > Date.now() + 60_000) return c.url;
  try {
    if (ref.seau === 'visites') {
      const url = supabase.storage.from(ref.seau).getPublicUrl(ref.chemin).data.publicUrl;
      cache.set(cle, { url, expire: Number.MAX_SAFE_INTEGER });
      return url;
    }
    const { data, error } = await supabase.storage.from(ref.seau).createSignedUrl(ref.chemin, DUREE_S, telecharger ? { download: telecharger } : undefined);
    if (error || !data?.signedUrl) return null;
    cache.set(cle, { url: data.signedUrl, expire: Date.now() + DUREE_S * 1000 });
    return data.signedUrl;
  } catch {
    return null;
  }
}
