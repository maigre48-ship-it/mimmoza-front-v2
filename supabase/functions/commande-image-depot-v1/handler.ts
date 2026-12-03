// supabase/functions/commande-image-depot-v1/handler.ts
// =============================================================================
// commande-image-depot-v1 — IMAGES-3 : la machine louée (RunPod) demande, juste avant de déposer une vue, une URL de
// téléversement FRAÎCHE (Supabase la limite à 2 h). Pas de JWT utilisateur (la machine n'en a pas) : l'appel porte une
// CAPACITÉ signée par le serveur à la soumission de la commande (_shared/rendu/renouvellementDepot.ts).
//
//   POST { contrat: 'mimmoza-rendu-depot-v1', commande_id, vue, jeton } → { ok: true, vue, chemin, url } | { ok: false, code }
// =============================================================================
import { renouvelerDepot, type DependancesDepot, type ReponseDepot } from '../_shared/rendu/renouvellementDepot.ts';

const ENTETES = { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' };

export function repondreDepot(r: ReponseDepot): Response {
  return new Response(JSON.stringify(r.corps), { status: r.statutHttp, headers: ENTETES });
}

export async function traiterDepot(req: Request, d: DependancesDepot): Promise<Response> {
  if (req.method !== 'POST') return repondreDepot({ statutHttp: 405, corps: { ok: false, code: 'methode', message: 'Méthode non permise.' } });
  let corps: Record<string, unknown>;
  try {
    const brut = await req.text();
    if (brut.length > 4000) throw new Error('trop long');
    corps = JSON.parse(brut) as Record<string, unknown>;
    if (!corps || typeof corps !== 'object' || Array.isArray(corps)) throw new Error('objet attendu');
  } catch {
    return repondreDepot({ statutHttp: 400, corps: { ok: false, code: 'json_invalide', message: 'Requête illisible.' } });
  }
  try {
    return repondreDepot(await renouvelerDepot(corps, d));
  } catch {
    // Jamais de détail (ni jeton, ni chemin, ni message de la base) vers l'appelant.
    return repondreDepot({ statutHttp: 503, corps: { ok: false, code: 'indisponible', message: 'Dépôt momentanément indisponible.' } });
  }
}
