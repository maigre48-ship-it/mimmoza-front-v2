// src/lib/studio/commandeImageLogique.ts
// =============================================================================
// IMAGES-1 (03/12/2026) — client PUR de la commande d'images de commercialisation (fonction commande-image-v1).
// Le transport est injecté (`invoke`) : commandeImage.ts le lie à Supabase ; les tests à un faux.
// Aucun prix n'est calculé ici : le devis du serveur fait foi (catalogue MC-0, signé).
// =============================================================================

export const FONCTION_COMMANDE_IMAGE = 'commande-image-v1';

export type Ambiance = 'jour' | 'fin_de_journee' | 'crepuscule';

export interface DevisAffiche {
  jetonDevis: string;
  jetons: number;
  prixHtEur: number;
  vues: string[];
  ambiance: Ambiance;
  expireLe: string;
  texte: string;
  note: string | null;
}

export interface ImageLivree { vue: string; libelle: string; url: string; legende: string }

export interface EtatCommande {
  commandeId: string;
  statut: 'reservee' | 'soumise' | 'livree' | 'echec' | 'annulee';
  final: boolean;
  texte: string;
  progression: number | null;
  jetonsFactures: number | null;
  jetonsRembourses: number | null;
  images: ImageLivree[];
  /** Phrase qui dit ce qu'est l'image (synthèse ou photomontage), à afficher sous les images. */
  nature: string | null;
  /** IMAGES-2 — jetons réservés (réponse de confirmation seulement). */
  jetonsReserves?: number | null;
  /** IMAGES-2 — solde après réservation (réponse de confirmation seulement ; null : inconnu). */
  soldeRestant?: number | null;
}

export type Resultat<T> = { ok: true; valeur: T } | { ok: false; code: string; message: string };

/** Transport : corps JSON envoyé, corps JSON reçu (même en erreur HTTP) ; lève seulement sur une panne réseau. */
export type Invoquer = (corps: Record<string, unknown>) => Promise<Record<string, unknown>>;

type Obj = Record<string, unknown>;
const echec = (c: Obj): Resultat<never> => ({ ok: false, code: String(c['code'] ?? 'erreur'), message: String(c['message'] ?? 'La commande n’a pas pu être traitée.') });

async function appeler(invoke: Invoquer, corps: Obj): Promise<Obj> {
  try { return await invoke(corps); } catch { return { ok: false, code: 'reseau', message: 'Connexion impossible : réessayez dans un instant.' }; }
}

export function lireEtat(c: Obj): EtatCommande {
  const l = (c['livraison'] ?? null) as Obj | null;
  const statut = String(c['statut']) as EtatCommande['statut'];
  return {
    commandeId: String(c['commande_id']),
    statut,
    final: statut === 'livree' || statut === 'echec' || statut === 'annulee',
    texte: String(l?.['texte'] ?? c['texte'] ?? ''),
    progression: typeof c['progression'] === 'number' ? c['progression'] : null,
    jetonsFactures: typeof c['jetons_factures'] === 'number' ? c['jetons_factures'] : null,
    jetonsRembourses: typeof c['jetons_rembourses'] === 'number' ? c['jetons_rembourses'] : null,
    images: Array.isArray(l?.['images']) ? (l!['images'] as ImageLivree[]) : [],
    nature: typeof l?.['nature'] === 'string' ? l['nature'] as string : null,
    jetonsReserves: typeof c['jetons_reserves'] === 'number' ? c['jetons_reserves'] : null,
    soldeRestant: typeof c['solde_restant'] === 'number' ? c['solde_restant'] : null,
  };
}

export type ClientCommandeImage = ReturnType<typeof clientCommandeImage>;

export function clientCommandeImage(invoke: Invoquer) {
  return {
    async devis(p: { sourceTravailId: string; vues: string[]; ambiance?: Ambiance; conversationId?: string | null }): Promise<Resultat<DevisAffiche>> {
      const c = await appeler(invoke, { action: 'devis', source_travail_id: p.sourceTravailId, vues: p.vues, ambiance: p.ambiance, conversation_id: p.conversationId ?? null });
      if (c['ok'] !== true) return echec(c);
      const d = c['devis'] as Obj;
      return { ok: true, valeur: {
        jetonDevis: String(c['jeton_devis']), jetons: Number(d['jetons']), prixHtEur: Number(d['prix_ht_eur']), vues: d['vues'] as string[],
        ambiance: d['ambiance'] as Ambiance, expireLe: String(d['expire_le']), texte: String(c['texte']), note: (c['note'] as string | null) ?? null,
      } };
    },
    async confirmer(jetonDevis: string): Promise<Resultat<EtatCommande>> {
      const c = await appeler(invoke, { action: 'confirmer', jeton_devis: jetonDevis });
      return c['ok'] === true ? { ok: true, valeur: lireEtat(c) } : echec(c);
    },
    async suivre(commandeId: string): Promise<Resultat<EtatCommande>> {
      const c = await appeler(invoke, { action: 'suivre', commande_id: commandeId });
      return c['ok'] === true ? { ok: true, valeur: lireEtat(c) } : echec(c);
    },
    async annuler(commandeId: string): Promise<Resultat<EtatCommande>> {
      const c = await appeler(invoke, { action: 'annuler', commande_id: commandeId });
      return c['ok'] === true ? { ok: true, valeur: lireEtat(c) } : echec(c);
    },
  };
}
