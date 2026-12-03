// supabase/functions/commande-image-v1/handler.ts
// =============================================================================
// commande-image-v1 — IMAGES-1 : commander une image de commercialisation (devis en jetons, réservation, file de rendu,
// règlement au coût réel, livraison légendée). Logique : _shared/rendu/commande.ts ; ici, le routage HTTP seulement.
//
//   POST { action: 'devis', source_travail_id, vues: string[], ambiance?, conversation_id? }  → devis (rien réservé)
//   POST { action: 'confirmer', jeton_devis }                                                 → commande, jetons réservés
//   POST { action: 'suivre', commande_id }       → état ; à la fin : règlement + livraison (texte, légende, images)
//   POST { action: 'annuler', commande_id }      → arrêt demandé ; remboursé si rien n'est livré
//   POST { action: 'capacites' }                 → INTEGRATION-8 : vues / ambiances que l'exécutant actif sait produire
//
// Le prix ne vient JAMAIS du corps de la requête : il est recalculé depuis le catalogue (MC-0) et signé dans le devis.
// =============================================================================
import { annulerCommande, confirmerCommande, etablirDevis, lireCapacites, suivreCommande, type DependancesCommande, type Reponse } from '../_shared/rendu/commande.ts';

export const CORS: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

export function repondre(r: Reponse): Response {
  return new Response(JSON.stringify(r.corps), { status: r.statutHttp, headers: { ...CORS, 'Content-Type': 'application/json; charset=utf-8' } });
}

export async function traiterCommandeImage(req: Request, userId: string, d: DependancesCommande): Promise<Response> {
  if (req.method !== 'POST') return repondre({ statutHttp: 405, corps: { ok: false, code: 'methode', message: 'Méthode non permise.' } });
  let corps: Record<string, unknown>;
  try {
    const brut = await req.text();
    if (brut.length > 20000) throw new Error('trop long');
    corps = JSON.parse(brut) as Record<string, unknown>;
    if (!corps || typeof corps !== 'object') throw new Error('objet attendu');
  } catch {
    return repondre({ statutHttp: 400, corps: { ok: false, code: 'json_invalide', message: 'Requête illisible.' } });
  }
  switch (corps['action']) {
    case 'devis':
      return repondre(await etablirDevis(userId, {
        sourceTravailId: String(corps['source_travail_id'] ?? ''),
        vues: Array.isArray(corps['vues']) ? corps['vues'] : [],
        ambiance: corps['ambiance'],
        conversationId: typeof corps['conversation_id'] === 'string' ? corps['conversation_id'] : null,
      }, d));
    case 'confirmer':
      return repondre(await confirmerCommande(userId, corps['jeton_devis'], d));
    case 'suivre':
      return repondre(await suivreCommande(userId, corps['commande_id'], d));
    case 'annuler':
      return repondre(await annulerCommande(userId, corps['commande_id'], d));
    case 'capacites':
      return repondre(lireCapacites(d));
    default:
      return repondre({ statutHttp: 400, corps: { ok: false, code: 'action_inconnue', message: 'Action inconnue.' } });
  }
}
