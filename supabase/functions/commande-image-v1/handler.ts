// supabase/functions/commande-image-v1/handler.ts
// =============================================================================
// commande-image-v1 — IMAGES-1 : commander une image de commercialisation (devis en jetons, réservation, file de rendu,
// règlement au coût réel, livraison légendée). Logique : _shared/rendu/commande.ts ; ici, le routage HTTP seulement.
//
//   POST { action: 'devis', source_travail_id, vues: string[], ambiance?, conversation_id? }  → devis (rien réservé)
//   POST { action: 'devis', maquette_architecte, vues, ambiance? } → MAQUETTE-EXPORT : devis depuis la maquette 3D
//   POST { action: 'confirmer', jeton_devis }                                                 → commande, jetons réservés
//   POST { action: 'suivre', commande_id }       → état ; à la fin : règlement + livraison (texte, légende, images)
//   POST { action: 'annuler', commande_id }      → arrêt demandé ; remboursé si rien n'est livré
//   POST { action: 'capacites' }                 → INTEGRATION-8 : vues / ambiances que l'exécutant actif sait produire
//   POST { action: 'devis', bon_mission, maquette_architecte, ambiance?, interieurs? } → MISSION-IMAGES-1 : devis d'un BON
//        de mission (M14 : vues du bon ; M15 : film), prix ≤ forfait de la mission ; interrupteur COPILOT_MISSION_RENDUS_MAQUETTE
//   POST { action: 'devis_film', maquette_architecte, ambiance?, interieurs? } → MISSION-IMAGES-1 : film PAYANT hors mission,
//        seulement interrupteur COPILOT_FILM_MAQUETTE_PAYANT (ÉTEINT : refusé, le film reste lancé sans débit)
//
// Le prix ne vient JAMAIS du corps de la requête : il est recalculé depuis le catalogue (MC-0) et signé dans le devis.
//
// IMAGES-4 : le point d'entrée (index.ts) passe par traiterCommandeImageVerrouillee — vente FERMÉE par défaut
// (_shared/rendu/venteImages.ts) : « capacites » répond ouverte: false + raison ; « devis » et « confirmer » sont
// refusés (403 vente_fermee) AVANT toute lecture ou réservation ; « suivre » et « annuler » restent permis (une
// commande déjà passée doit pouvoir être suivie, réglée ou remboursée). traiterCommandeImage = cœur sans verrou.
// =============================================================================
import { annulerCommande, confirmerCommande, devisHorsVente, etablirDevis, etablirDevisBon, etablirDevisFilm, lireCapacites, suivreCommande, type DependancesCommande, type Reponse } from '../_shared/rendu/commande.ts';
import { etatVente, MESSAGE_VENTE_FERMEE, type VerrouVente } from '../_shared/rendu/venteImages.ts';

export const CORS: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

export function repondre(r: Reponse): Response {
  return new Response(JSON.stringify(r.corps), { status: r.statutHttp, headers: { ...CORS, 'Content-Type': 'application/json; charset=utf-8' } });
}

async function lireCorps(req: Request): Promise<{ ok: true; corps: Record<string, unknown> } | { ok: false; reponse: Response }> {
  if (req.method !== 'POST') return { ok: false, reponse: repondre({ statutHttp: 405, corps: { ok: false, code: 'methode', message: 'Méthode non permise.' } }) };
  try {
    const brut = await req.text();
    if (brut.length > 20000) throw new Error('trop long');
    const corps = JSON.parse(brut) as Record<string, unknown>;
    if (!corps || typeof corps !== 'object') throw new Error('objet attendu');
    return { ok: true, corps };
  } catch {
    return { ok: false, reponse: repondre({ statutHttp: 400, corps: { ok: false, code: 'json_invalide', message: 'Requête illisible.' } }) };
  }
}

/** Cœur SANS verrou de vente (tests du parcours) ; la fonction déployée passe par traiterCommandeImageVerrouillee. */
export async function traiterCommandeImage(req: Request, userId: string, d: DependancesCommande): Promise<Response> {
  const l = await lireCorps(req);
  return l.ok ? await router(l.corps, userId, d) : l.reponse;
}

/**
 * IMAGES-4 — point d'entrée de la fonction déployée : même routage, derrière le verrou de vente (fermée par défaut,
 * ouverte si M14 est « disponible » dans la grille en vigueur ou si le compte est dans la liste d'essai).
 */
export async function traiterCommandeImageVerrouillee(req: Request, userId: string, d: DependancesCommande, verrou: VerrouVente): Promise<Response> {
  const l = await lireCorps(req);
  if (!l.ok) return l.reponse;
  const vente = etatVente(userId, verrou);
  const action = l.corps['action'];
  if (action === 'capacites') {
    if (!vente.ouverte) return repondre({ statutHttp: 200, corps: { ok: true, etape: 'capacites', ouverte: false, raison: vente.raison, capacites: null } });
    const r = lireCapacites(d);
    return repondre({ statutHttp: r.statutHttp, corps: { ...r.corps, ouverte: true } });
  }
  // MISSION-IMAGES-1 : un bon de mission (vente déjà faite dans la mission, vérifié plus loin) et le film (son propre
  // interrupteur) ne relèvent pas du verrou de vente des images ; tout le reste : verrou d'avant, inchangé.
  const horsVente = (action === 'devis' && l.corps['bon_mission'] !== undefined) || action === 'devis_film'
    || (action === 'confirmer' && !vente.ouverte && await devisHorsVente(l.corps['jeton_devis'], userId, d));
  if ((action === 'devis' || action === 'confirmer') && !vente.ouverte && !horsVente) {
    return repondre({ statutHttp: 403, corps: { ok: false, code: 'vente_fermee', message: MESSAGE_VENTE_FERMEE } });
  }
  return await router(l.corps, userId, d);
}

async function router(corps: Record<string, unknown>, userId: string, d: DependancesCommande): Promise<Response> {
  switch (corps['action']) {
    case 'devis':
      // MISSION-IMAGES-1 : bon de mission présent → devis du bon (jamais les vues ni le prix du corps).
      if (corps['bon_mission'] !== undefined) {
        return repondre(await etablirDevisBon(userId, { bon: corps['bon_mission'], maquetteArchitecte: corps['maquette_architecte'], ambiance: corps['ambiance'], interieurs: corps['interieurs'] }, d));
      }
      return repondre(await etablirDevis(userId, {
        sourceTravailId: String(corps['source_travail_id'] ?? ''),
        vues: Array.isArray(corps['vues']) ? corps['vues'] : [],
        ambiance: corps['ambiance'],
        conversationId: typeof corps['conversation_id'] === 'string' ? corps['conversation_id'] : null,
        // MAQUETTE-EXPORT : « Images & film pro » depuis la maquette 3D (à la place d'un aperçu terminé).
        ...(corps['maquette_architecte'] !== undefined ? { maquetteArchitecte: corps['maquette_architecte'] } : {}),
      }, d));
    case 'confirmer':
      return repondre(await confirmerCommande(userId, corps['jeton_devis'], d));
    case 'suivre':
      return repondre(await suivreCommande(userId, corps['commande_id'], d));
    case 'annuler':
      return repondre(await annulerCommande(userId, corps['commande_id'], d));
    case 'capacites':
      return repondre(lireCapacites(d));
    case 'devis_film':
      return repondre(await etablirDevisFilm(userId, {
        maquetteArchitecte: corps['maquette_architecte'], ambiance: corps['ambiance'], interieurs: corps['interieurs'],
        conversationId: typeof corps['conversation_id'] === 'string' ? corps['conversation_id'] : null,
      }, d));
    default:
      return repondre({ statutHttp: 400, corps: { ok: false, code: 'action_inconnue', message: 'Action inconnue.' } });
  }
}
