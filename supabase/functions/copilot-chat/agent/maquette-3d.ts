// supabase/functions/copilot-chat/agent/maquette-3d.ts
// =============================================================================
// FACE-UNIQUE-1 — libellés 3D côté SERVEUR (décision d'Albé du 15/12 : la maquette 3D /maquette-3d/<id> remplace le
// Studio comme espace 3D visible ; le Studio devient le moteur de rendu caché). Côté site c'est fait par
// CONVERGENCE-3D-1 (branche convergence-3d-1, interrupteur CONVERGENCE_3D_SITE_ACTIF, src/lib/maquette3d/convergence.ts).
//
// INTERRUPTEUR : COPILOT_MAQUETTE_3D=actif (ÉTEINT par défaut), DISTINCT de COPILOT_MISSION_FACE_UNIQUE : il doit être
// allumé EN MÊME TEMPS que CONVERGENCE_3D_SITE_ACTIF (le site reroute ses boutons ; le serveur cesse de nommer le Studio).
// Allumer l'un sans l'autre dirait « Ouvrir la maquette 3D » à un site qui affiche encore « Ouvrir la 3D préparée ».
// Éteint : rien de ce module n'est appelé, sorties et descriptions d'avant à l'octet.
//
// CONTRAT avec le site (lu en lecture seule dans la branche convergence-3d-1) :
//   · événement fenêtre  "mimmoza:ouvrir-maquette-3d"  (EVENEMENT_OUVRIR_MAQUETTE_3D), écouté par MimmozIAPage ;
//   · détail             { panneau?: "pro", repondre(message | null), prise? }  (DemandeOuvertureMaquette) ;
//   · le site ouvre la 3D préparée COURANTE de la conversation (preparationCourante → studio_preparations) : aucun
//     identifiant n'est transmis dans l'événement. La carte ci-dessous porte preparation_id / conception_id pour
//     l'affichage et la traçabilité ; le site les relit déjà dans la sortie de studio_preparer_3d (`data.preparation_id`).
//   · libellé du bouton côté site : « Ouvrir la maquette 3D » (PreparationStudioSection, interrupteur allumé).
// Module PUR.
// =============================================================================

import { valeurInterrupteur } from "../../_shared/config/interrupteurs.ts";
export const INTERRUPTEUR_MAQUETTE_3D = 'COPILOT_MAQUETTE_3D';
/** Nom EXACT de l'événement du site (src/lib/maquette3d/convergence.ts, EVENEMENT_OUVRIR_MAQUETTE_3D). */
export const EVENEMENT_OUVRIR_MAQUETTE_3D = 'mimmoza:ouvrir-maquette-3d';
/** Libellé EXACT du bouton du site (PreparationStudioSection.tsx, CONVERGENCE_3D_SITE_ACTIF). */
export const LIBELLE_OUVRIR_MAQUETTE_3D = 'Ouvrir la maquette 3D';

const lireEnv = (k: string): string | undefined => (typeof Deno !== 'undefined' ? Deno.env.get(k) : undefined);

export function maquette3dActive(lire: (k: string) => string | undefined = lireEnv): boolean {
  return valeurInterrupteur(lire, INTERRUPTEUR_MAQUETTE_3D) === 'actif';
}

/** Carte « maquette 3D » rendue dans la sortie d'outil (le site l'ouvre par l'événement, détail { panneau? }). */
export interface CarteMaquette3D {
  readonly type: 'maquette_3d';
  readonly libelle: typeof LIBELLE_OUVRIR_MAQUETTE_3D;
  readonly evenement: typeof EVENEMENT_OUVRIR_MAQUETTE_3D;
  readonly preparation_id?: string;
  readonly conception_id?: string;
  readonly panneau?: 'pro';
}

const RE_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ident = (v: unknown): string | null => (typeof v === 'string' && RE_UUID.test(v) ? v : null);

/** Carte, ou null sans identifiant valable (jamais d'identifiant inventé). */
export function carteMaquette3D(p: { preparation_id?: unknown; conception_id?: unknown; panneau?: 'pro' }): CarteMaquette3D | null {
  const preparation = ident(p.preparation_id), conception = ident(p.conception_id);
  if (!preparation && !conception) return null;
  return {
    type: 'maquette_3d', libelle: LIBELLE_OUVRIR_MAQUETTE_3D, evenement: EVENEMENT_OUVRIR_MAQUETTE_3D,
    ...(preparation ? { preparation_id: preparation } : {}),
    ...(conception ? { conception_id: conception } : {}),
    ...(p.panneau === 'pro' ? { panneau: 'pro' as const } : {}),
  };
}

// ── Phrases remplacées (texte EXACT d'avant → texte maquette) ────────────────

/** studio.ts (studio_preparer_3d, chat) : `data.ouverture`. */
export const OUVERTURE_AVANT = 'Bouton « Ouvrir la 3D préparée » dans le Dossier 3D, à droite du chat (un clic).';
export const OUVERTURE_MAQUETTE = `Bouton « ${LIBELLE_OUVRIR_MAQUETTE_3D} » (un clic) : la maquette 3D du projet s’ouvre (plan, pièces, extérieur ; images et film depuis « Images & film pro »).`;

/** studio.ts (studio_preparer_3d, chat) : phrases du `message` qui renvoyaient au Studio. */
export const REMPLACEMENTS_MESSAGE_PREPARATION: ReadonlyArray<readonly [string, string]> = [
  ['Rien n’a été envoyé au Studio : l’utilisateur ouvre la 3D d’un clic. ',
    `Rien n’a été lancé : l’utilisateur ouvre la maquette 3D d’un clic (« ${LIBELLE_OUVRIR_MAQUETTE_3D} »). `],
  ['Le parcours, le Studio et les images partent de ce dessin. ', 'Le parcours, la maquette 3D et les images partent de ce dessin. '],
  ['le Studio et les images partent déjà du dessin', 'la maquette 3D et les images partent déjà du dessin'],
  ['Les formes à ailes (L, U, cour, redans) partent au Studio aile par aile.', 'Les formes à ailes (L, U, cour, redans) sont calculées aile par aile.'],
];

/** outils.ts (description de studio_preparer_3d exposée au chat). */
export const REMPLACEMENTS_DESCRIPTION_PREPARATION: ReadonlyArray<readonly [string, string]> = [
  ["Prépare la MAQUETTE 3D du Studio à partir d'une FICHE DE CONCEPTION", "Prépare la MAQUETTE 3D du projet à partir d'une FICHE DE CONCEPTION"],
  ['par le moteur du Dossier 3D (aucune IA,', 'par le moteur 3D de Mimmoza (aucune IA,'],
  ['(« Ouvrir la 3D préparée », Dossier 3D)', `(« ${LIBELLE_OUVRIR_MAQUETTE_3D} »)`],
  ["Ne lance AUCUN rendu et n'envoie rien au Studio.", 'Ne lance AUCUN rendu.'],
];

/** capacite.ts (consigne ORCH-3, variantes) : renvoi au bouton du Studio. */
export const REMPLACEMENTS_CONSIGNE_CONSTRUIRE: ReadonlyArray<readonly [string, string]> = [
  ['(la commande attend l’ouverture du Studio : « Ouvrir la 3D préparée »)',
    '(la commande attend le moteur 3D : ne renvoie pas l’utilisateur vers le Studio ; la maquette 3D s’ouvre par « Ouvrir la maquette 3D »)'],
];

/** mission.ts (conception déjà faite) : le bouton du site reste « Ouvrir mon projet en 3D » ; il ouvre la maquette. */
export const REMPLACEMENTS_CONCEPTION_FAITE: ReadonlyArray<readonly [string, string]> = [
  ['Sa carte est affichée avec « Ouvrir mon projet en 3D » : propose à l’utilisateur de l’ouvrir. ',
    'Sa carte est affichée avec « Ouvrir mon projet en 3D » (la maquette 3D du projet s’ouvre) : propose à l’utilisateur de l’ouvrir. '],
];

/** Remplace chaque phrase EXACTE présente (absente : inchangé). Pur. */
export function remplacer(texte: string, remplacements: ReadonlyArray<readonly [string, string]>): string {
  return remplacements.reduce((t, [avant, apres]) => t.split(avant).join(apres), texte);
}

/** Consigne du tour (outils 3D offerts, interrupteur allumé) : la maquette est le seul espace 3D nommé. */
export const CONSIGNE_MAQUETTE_3D =
  `# ESPACE 3D — la MAQUETTE 3D est le seul espace 3D visible : bouton « ${LIBELLE_OUVRIR_MAQUETTE_3D} ». ` +
  'Ne renvoie jamais l’utilisateur vers le Studio, l’Atelier 3D ni l’« Espace 3D » pour VOIR son projet ; images et film partent de la maquette (« Images & film pro »).';

interface ResultatOutilLibre { status: string; message?: string; data?: unknown }

/**
 * Sortie de studio_preparer_3d (CHAT) relibellée : `ouverture`, phrases du message, carte `maquette_3d`. Une sortie
 * d'erreur, d'extension (support de parcelle) ou sans identifiant est rendue telle quelle. Pur.
 */
export function avecMaquette3D<T extends ResultatOutilLibre>(r: T): T {
  if (!r || (r.status !== 'ok' && r.status !== 'partial') || !r.data || typeof r.data !== 'object') return r;
  const d = r.data as Record<string, unknown>;
  if (d.support_extension === true) return r;
  const carte = carteMaquette3D({ preparation_id: d.preparation_id, conception_id: d.conception_id });
  if (!carte) return r;
  return {
    ...r,
    data: { ...d, ...(d.ouverture === OUVERTURE_AVANT ? { ouverture: OUVERTURE_MAQUETTE } : {}), maquette_3d: carte },
    ...(typeof r.message === 'string' ? { message: remplacer(r.message, REMPLACEMENTS_MESSAGE_PREPARATION) } : {}),
  };
}

/** Outils Studio exposés au chat : description de studio_preparer_3d relibellée (interrupteur allumé), sinon même liste. */
export function outilsStudioChatMaquette<T extends { name: string; description: string }>(outils: T[], lire: (k: string) => string | undefined = lireEnv): T[] {
  if (!maquette3dActive(lire)) return outils;
  return outils.map((o) => (o.name === 'studio_preparer_3d' ? { ...o, description: remplacer(o.description, REMPLACEMENTS_DESCRIPTION_PREPARATION) } : o));
}
