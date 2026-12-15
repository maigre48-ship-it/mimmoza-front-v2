// src/lib/studio/commandeImageLogique.ts
// =============================================================================
// IMAGES-1 (03/12/2026) — client PUR de la commande d'images de commercialisation (fonction commande-image-v1).
// Le transport est injecté (`invoke`) : commandeImage.ts le lie à Supabase ; les tests à un faux.
// Aucun prix n'est calculé ici : le devis du serveur fait foi (catalogue MC-0, signé).
// =============================================================================

export const FONCTION_COMMANDE_IMAGE = 'commande-image-v1';

export type Ambiance = 'jour' | 'fin_de_journee' | 'crepuscule';

/**
 * INTEGRATION-8 — ce que l'exécutant actif sait produire en 4K (envoyé par commande-image-v1 : action « capacites »
 * et réponse au devis). `null` : aucune restriction connue (comportement d'avant).
 */
export interface CapacitesCommande { vues: string[]; ambiances: Ambiance[] }

const AMBIANCES_CONNUES: readonly string[] = ['jour', 'fin_de_journee', 'crepuscule'];
/** Lecture prudente : forme inattendue → null (rien n'est restreint, le serveur et la machine tranchent). */
export function lireCapacites(c: unknown): CapacitesCommande | null {
  if (!c || typeof c !== 'object') return null;
  const o = c as Record<string, unknown>;
  if (!Array.isArray(o['vues']) || !Array.isArray(o['ambiances'])) return null;
  const vues = o['vues'].filter((v): v is string => typeof v === 'string');
  const ambiances = o['ambiances'].filter((a): a is Ambiance => typeof a === 'string' && AMBIANCES_CONNUES.includes(a));
  return vues.length && ambiances.length ? { vues, ambiances } : null;
}

/**
 * IMAGES-4 — la vente des images 4K est-elle ouverte pour ce compte ? (commande-image-v1, action « capacites » :
 * `ouverte` et, fermée, une raison en français). Fermée tant que l'offre n'est pas ouverte, sauf compte d'essai.
 */
export interface EtatVenteImages { ouverte: boolean; raison: string | null; capacites: CapacitesCommande | null }

/** Lecture prudente : seule une réponse explicite du serveur compte ; sinon null (inconnu : rien n'est proposé). */
export function lireVente(c: unknown): EtatVenteImages | null {
  if (!c || typeof c !== 'object') return null;
  const o = c as Record<string, unknown>;
  if (o['ok'] !== true || typeof o['ouverte'] !== 'boolean') return null;
  if (!o['ouverte']) {
    const raison = typeof o['raison'] === 'string' && o['raison'].trim() ? o['raison'].trim() : 'La commande d’images 4K sera bientôt disponible.';
    return { ouverte: false, raison, capacites: null };
  }
  return { ouverte: true, raison: null, capacites: lireCapacites(o['capacites']) };
}

export interface DevisAffiche {
  jetonDevis: string;
  jetons: number;
  prixHtEur: number;
  vues: string[];
  ambiance: Ambiance;
  expireLe: string;
  texte: string;
  note: string | null;
  /** INTEGRATION-8 — capacités de l'exécutant de ce devis (absent / null : aucune restriction). */
  capacites?: CapacitesCommande | null;
  /** MISSION-IMAGES-1 — devis d'un FILM (vues = ['film_60s']). */
  film?: boolean;
  /** MISSION-IMAGES-1 — devis issu d'un bon de mission : mission, module, forfait figé au devis de la mission. */
  mission?: { id: string; module: 'M14' | 'M15'; forfait: number } | null;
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
  /** MAQUETTE-EXPORT — état de l'exécutant (suivi) : en file ou en cours ; null : inconnu. */
  execution?: 'en_file' | 'en_cours' | null;
  /** MAQUETTE-EXPORT — étape réelle écrite par la machine de rendu (studio_jobs.etape). */
  etapeRendu?: string | null;
  /** MAQUETTE-EXPORT — travail studio_jobs créé pour la commande (PC d'Albé) : son état réel se suit directement. */
  travailId?: string | null;
  /** MISSION-IMAGES-1 — film commandé livré : lien signé du MP4 (et de l'affiche). Absent : pas un film, ou non livré. */
  film?: { url: string; affiche: string | null } | null;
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
    execution: c['execution'] === 'en_file' || c['execution'] === 'en_cours' ? c['execution'] : null,
    etapeRendu: typeof c['etape_rendu'] === 'string' ? c['etape_rendu'] : null,
    travailId: typeof c['travail_id'] === 'string' && /^[0-9a-f-]{36}$/i.test(c['travail_id']) ? c['travail_id'] : null,
    // MISSION-IMAGES-1 : clé ajoutée seulement pour un film livré (état d'avant inchangé pour les images).
    ...(filmLivre(l) ? { film: filmLivre(l) } : {}),
  };
}

function filmLivre(l: Obj | null): { url: string; affiche: string | null } | null {
  const f = l?.['film'];
  if (!f || typeof f !== 'object') return null;
  const o = f as Obj;
  return typeof o['url'] === 'string' && /^https:\/\//.test(o['url']) ? { url: o['url'], affiche: typeof o['affiche'] === 'string' ? o['affiche'] : null } : null;
}

function devisDepuis(c: Obj): DevisAffiche {
  const d = c['devis'] as Obj;
  const m = c['mission'] as Obj | undefined;
  return {
    jetonDevis: String(c['jeton_devis']), jetons: Number(d['jetons']), prixHtEur: Number(d['prix_ht_eur']), vues: d['vues'] as string[],
    ambiance: d['ambiance'] as Ambiance, expireLe: String(d['expire_le']), texte: String(c['texte']), note: (c['note'] as string | null) ?? null,
    ...(c['capacites'] !== undefined ? { capacites: lireCapacites(c['capacites']) } : {}),
    ...(d['film'] === true ? { film: true } : {}),
    ...(m && (m['module'] === 'M14' || m['module'] === 'M15') ? { mission: { id: String(m['id']), module: m['module'], forfait: Number(m['forfait']) } } : {}),
  };
}

export type ClientCommandeImage = ReturnType<typeof clientCommandeImage>;

export function clientCommandeImage(invoke: Invoquer) {
  return {
    /** MAQUETTE-EXPORT : `maquetteArchitecte` (fiche.maquette_architecte) remplace l'aperçu de départ. */
    async devis(p: { sourceTravailId?: string; maquetteArchitecte?: unknown; vues: string[]; ambiance?: Ambiance; conversationId?: string | null }): Promise<Resultat<DevisAffiche>> {
      const c = await appeler(invoke, {
        action: 'devis', source_travail_id: p.sourceTravailId, vues: p.vues, ambiance: p.ambiance, conversation_id: p.conversationId ?? null,
        ...(p.maquetteArchitecte ? { maquette_architecte: p.maquetteArchitecte } : {}),
      });
      if (c['ok'] !== true) return echec(c);
      const d = c['devis'] as Obj;
      return { ok: true, valeur: {
        jetonDevis: String(c['jeton_devis']), jetons: Number(d['jetons']), prixHtEur: Number(d['prix_ht_eur']), vues: d['vues'] as string[],
        ambiance: d['ambiance'] as Ambiance, expireLe: String(d['expire_le']), texte: String(c['texte']), note: (c['note'] as string | null) ?? null,
        ...(c['capacites'] !== undefined ? { capacites: lireCapacites(c['capacites']) } : {}),
      } };
    },
    /**
     * MISSION-IMAGES-1 — devis d'un BON de mission (M14 : vues du bon ; M15 : film) sur la maquette déposée ; prix ≤ forfait
     * de la mission ; rien n'est réservé.
     */
    async devisBon(p: { bon: string; maquetteArchitecte: unknown; ambiance?: Ambiance; interieurs?: boolean }): Promise<Resultat<DevisAffiche>> {
      const c = await appeler(invoke, { action: 'devis', bon_mission: p.bon, maquette_architecte: p.maquetteArchitecte, ambiance: p.ambiance, interieurs: p.interieurs === true });
      return c['ok'] === true ? { ok: true, valeur: devisDepuis(c) } : echec(c);
    },
    /** INTEGRATION-8 — capacités de l'exécutant actif ; échec (réseau, ancienne fonction) : null, rien n'est restreint. */
    async capacites(): Promise<CapacitesCommande | null> {
      const c = await appeler(invoke, { action: 'capacites' });
      return c['ok'] === true ? lireCapacites(c['capacites']) : null;
    },
    /** IMAGES-4 — vente ouverte ou non pour ce compte (+ capacités) ; null : inconnu (réseau, ancienne fonction). */
    async vente(): Promise<EtatVenteImages | null> {
      return lireVente(await appeler(invoke, { action: 'capacites' }));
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
