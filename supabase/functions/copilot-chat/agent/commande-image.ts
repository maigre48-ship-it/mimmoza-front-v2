// supabase/functions/copilot-chat/agent/commande-image.ts
// =============================================================================
// INTEGRATION-7 — commande d'IMAGES DE COMMERCIALISATION depuis le chat (point d'extension IMAGES-1 § 8.2).
// Interrupteur COPILOT_COMMANDE_IMAGES=actif (comparaison stricte), ÉTEINT par défaut : éteint, l'outil n'existe pas
// (TOOLS, registre, prompt et goldens inchangés) et le devis d'aperçu garde sa phrase d'avant.
//
// Parcours (tout le calcul est fait par la fonction commande-image-v1, déployée à part) :
//   1. « devis »     : vues + ambiance sur un APERÇU TERMINÉ du compte → prix catalogue (M14) en jetons, jeton signé
//                       (rien n'est réservé). Le modèle présente le devis et DEMANDE l'accord.
//   2. « confirmer » : accepté seulement si (a) le devis a été établi dans une requête PRÉCÉDENTE (jamais devis et
//                       confirmation dans le même message) et (b) le message REÇU de l'utilisateur donne un accord
//                       explicite (lu par le serveur, jamais dans les paramètres du modèle). Alors réservation des jetons.
//   3. « suivre »    : état réel ; à la fin, règlement au réel (vues livrées seulement) et livraison légendée.
//   4. « annuler »   : seulement si le message REÇU le demande.
// IDENTITÉ : l'appel part avec l'en-tête Authorization de l'utilisateur (JWT du chat) ; commande-image-v1 revérifie ce
// JWT (auth.getUser()) et en tire SEUL l'identité. Aucun identifiant d'utilisateur n'est jamais mis dans le corps.
// Module PUR (transport injecté) : testé par commande-image.test.ts.
// =============================================================================
import { valeurInterrupteur } from '../../_shared/config/interrupteurs.ts';
import type { OutilDef, ResultatOutil } from './types.ts';

type Obj = Record<string, unknown>;

export const OUTIL_COMMANDE_IMAGE = 'commander_image';
export const FONCTION_COMMANDE_IMAGE = 'commande-image-v1';
const SOURCE = 'commande-image';

/** Interrupteur : COPILOT_COMMANDE_IMAGES=actif (comparaison stricte), éteint par défaut. */
export function commandeImagesActive(lire: (k: string) => string | undefined): boolean {
  return valeurInterrupteur(lire, 'COPILOT_COMMANDE_IMAGES') === 'actif';
}

/** Phrase du devis d'un APERÇU d'image quand l'interrupteur est allumé (remplace « les rendus ne sont pas facturés »). */
export const COUT_APERCU_AVEC_COMMANDE = 'Aucun jeton débité pour cet aperçu (seul ce message du chat est compté, comme d’habitude). '
  + 'Les images de commercialisation (qualité finale, légende « Rendu du projet — non contractuel ») se commandent ensuite en jetons, '
  + 'sur devis et avec votre accord explicite.';

export const OUTIL_COMMANDE_IMAGE_DEF: OutilDef = {
  name: OUTIL_COMMANDE_IMAGE,
  description:
    'Commande une IMAGE DE COMMERCIALISATION payante en jetons (qualité finale, légendée « non contractuel ») à partir d’un APERÇU d’image TERMINÉ '
    + 'du projet (identifiant du travail de rendu donné par studio_etat_rendu). Deux temps OBLIGATOIRES : operation « devis » (rien n’est réservé : '
    + 'présente le prix en jetons, les vues et la validité, puis DEMANDE l’accord) ; puis, seulement si le message SUIVANT de l’utilisateur donne '
    + 'son accord, operation « confirmer » avec le jeton_devis (les jetons sont réservés ; seules les vues livrées sont débitées). '
    + '« suivre » donne l’état et, à la fin, la livraison ; « annuler » seulement à la demande de l’utilisateur. Ne cite jamais un prix de mémoire.',
  input_schema: {
    type: 'object',
    properties: {
      operation: { type: 'string', enum: ['devis', 'confirmer', 'suivre', 'annuler'] },
      source_travail_id: { type: 'string', description: 'devis : identifiant (UUID) de l’aperçu d’image TERMINÉ à reprendre.' },
      vues: { type: 'array', items: { type: 'string' }, description: 'devis : identifiants des vues du catalogue (1 à 6), comme pour studio_lancer_rendu.' },
      ambiance: { type: 'string', enum: ['jour', 'fin_de_journee', 'crepuscule'] },
      jeton_devis: { type: 'string', description: 'confirmer : jeton renvoyé par le devis présenté au message précédent.' },
      commande_id: { type: 'string', description: 'suivre / annuler : identifiant de la commande.' },
    },
    required: ['operation'],
  },
  available_in_modes: ['quick', 'advanced', 'report'],
};

export function outilsCommandeImage(lire: (k: string) => string | undefined): OutilDef[] {
  return commandeImagesActive(lire) ? [OUTIL_COMMANDE_IMAGE_DEF] : [];
}

const sansAccents = (t: string): string => t.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[’]/g, "'");
const RE_PERTINENT = /\b(images?|visuels?|perspectives?|rendus?|commercialisation|4k|commande[rz]?|devis|jetons?)\b/;
/** Le tour (ou la réponse précédente de Mimmo) parle d'images ou d'une commande. Toujours faux interrupteur éteint. */
export function commandeImagePertinente(textes: readonly string[], lire: (k: string) => string | undefined): boolean {
  if (!commandeImagesActive(lire)) return false;
  return textes.some((t) => typeof t === 'string' && RE_PERTINENT.test(sansAccents(t)));
}

const RE_ACCORD = /^\s*(oui|ok|okay|d'accord|daccord|vas[- ]y|go|je confirme|confirme[rz]?|je valide|valide[rz]?|je commande|commande[rz]?|c'est bon|banco)\b/;
const RE_RESERVE = /\?|\b(non|pas|attends?|attendez|annule[rz]?|plus tard|combien)\b/;
/** Accord EXPLICITE dans le message reçu : commence par un accord, sans question ni réserve. Pur. */
export function accordExplicite(texteRecu: string): boolean {
  const t = sansAccents(texteRecu ?? '').trim();
  return t.length > 0 && t.length <= 200 && RE_ACCORD.test(t) && !RE_RESERVE.test(t);
}
const RE_ANNULER = /\b(annule[rz]?|annulation|arrete[rz]?|stoppe[rz]?|stop)\b/;

/** Jetons de devis établis PENDANT la requête en cours (clé : contexte du tour) : jamais confirmés dans la même requête. */
const DEVIS_DU_TOUR = new WeakMap<object, Set<string>>();

export interface DependancesCommandeImage {
  /** Appel de commande-image-v1 avec le JWT de l'utilisateur (index.ts) ; null = session absente. */
  appeler: ((corps: Obj) => Promise<{ statut: number; corps: Obj | null }>) | null;
  /** Texte du message de l'utilisateur REÇU à ce tour (jamais les paramètres du modèle). */
  texteRecu: string;
  /** Contexte du tour (une requête HTTP = un message de l'utilisateur). */
  tour: object;
  conversationId: string | null;
}

const err = (message: string): ResultatOutil => ({ status: 'error', source: SOURCE, message });
const tx = (v: unknown, max = 400): string | null => (typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : null);

async function appel(d: DependancesCommandeImage, corps: Obj): Promise<{ ok: true; j: Obj } | { ok: false; r: ResultatOutil }> {
  if (!d.appeler) return { ok: false, r: err('Session requise pour commander une image.') };
  let r: { statut: number; corps: Obj | null };
  try { r = await d.appeler(corps); } catch (e) {
    return { ok: false, r: err(`Commande d’image momentanément impossible (${e instanceof Error && e.name === 'TimeoutError' ? 'délai dépassé' : 'service injoignable'}). Rien n’a été réservé.`) };
  }
  const j = r.corps;
  if (r.statut < 200 || r.statut >= 300 || !j || j['ok'] !== true) {
    const message = tx(j?.['message']) ?? `service indisponible (${r.statut})`;
    return { ok: false, r: { status: 'error', source: SOURCE, message: `${message}${r.statut === 402 ? ' (solde de jetons insuffisant)' : ''}`, data: { code: tx(j?.['code'], 60) } } };
  }
  return { ok: true, j };
}

/** Exécution de l'outil (interrupteur vérifié par l'appelant). */
export async function executerOutilCommandeImage(input: Obj, d: DependancesCommandeImage): Promise<ResultatOutil> {
  const operation = input['operation'];
  if (operation === 'devis') {
    const source = tx(input['source_travail_id'], 64);
    if (!source) return err('Indique l’aperçu d’image terminé à reprendre (source_travail_id, donné par studio_etat_rendu). Rien n’a été réservé.');
    const a = await appel(d, {
      action: 'devis', source_travail_id: source, vues: Array.isArray(input['vues']) ? input['vues'].slice(0, 12) : [],
      ...(typeof input['ambiance'] === 'string' ? { ambiance: input['ambiance'] } : {}),
      ...(d.conversationId ? { conversation_id: d.conversationId } : {}),
    });
    if (!a.ok) return a.r;
    const jeton = tx(a.j['jeton_devis'], 4000);
    if (!jeton) return err('Devis illisible : rien n’a été réservé.');
    const s = DEVIS_DU_TOUR.get(d.tour) ?? new Set<string>();
    s.add(jeton);
    DEVIS_DU_TOUR.set(d.tour, s);
    const devis = (a.j['devis'] ?? {}) as Obj;
    return {
      status: 'confirmation_requise', source: SOURCE,
      // Le jeton en TÊTE : le rappel des résultats des tours précédents ne garde que le début.
      data: { jeton_devis: jeton, jetons: devis['jetons'], prix_ht_eur: devis['prix_ht_eur'], vues: devis['vues'], ambiance: devis['ambiance'], expire_le: devis['expire_le'], texte: tx(a.j['texte'], 1500), note: tx(a.j['note'], 400) },
      message: 'DEVIS établi, RIEN N’EST RÉSERVÉ. Présente-le (jetons, vues, validité, légende « non contractuel ») et demande l’accord explicite. '
        + 'Ne confirme PAS dans ce message : si le PROCHAIN message de l’utilisateur donne son accord, rappelle cet outil avec operation « confirmer » et ce jeton_devis.',
    };
  }
  if (operation === 'confirmer') {
    const jeton = tx(input['jeton_devis'], 4000);
    if (!jeton) return err('Aucun devis à confirmer : établis d’abord un devis (operation « devis »), présente-le et attends l’accord. Rien n’a été réservé.');
    if (DEVIS_DU_TOUR.get(d.tour)?.has(jeton)) return err('Confirmation refusée : ce devis vient d’être établi dans ce même message. Présente-le et attends l’accord de l’utilisateur. Rien n’a été réservé.');
    if (!accordExplicite(d.texteRecu)) return err('Confirmation refusée : le message de l’utilisateur ne donne pas d’accord explicite sur ce devis. Demande-lui de confirmer (« oui, je commande »). Rien n’a été réservé.');
    const a = await appel(d, { action: 'confirmer', jeton_devis: jeton });
    if (!a.ok) return a.r;
    return { status: 'ok', source: SOURCE, data: { commande_id: a.j['commande_id'], statut: a.j['statut'], jetons_reserves: a.j['jetons_reserves'], solde_restant: a.j['solde_restant'], texte: tx(a.j['texte'], 600), livraison: a.j['livraison'] ?? null }, message: 'Commande enregistrée : restitue le texte tel quel ; propose de suivre la commande plus tard.' };
  }
  if (operation === 'suivre' || operation === 'annuler') {
    const id = tx(input['commande_id'], 64);
    if (!id) return err('Indique la commande (commande_id).');
    if (operation === 'annuler' && !RE_ANNULER.test(sansAccents(d.texteRecu ?? ''))) return err('Annulation refusée : l’utilisateur ne l’a pas demandée dans son message.');
    const a = await appel(d, { action: operation, commande_id: id });
    if (!a.ok) return a.r;
    const reste: Obj = { ...a.j };
    delete reste['ok'];
    return { status: 'ok', source: SOURCE, data: reste, message: 'Restitue l’état ou la livraison tels quels (images légendées « Rendu du projet — non contractuel » ; une image de synthèse n’est pas une photographie).' };
  }
  return err('Opération inconnue (devis, confirmer, suivre ou annuler).');
}
