// supabase/functions/copilot-chat/agent/lecture-reponses.ts
// =============================================================================
// LECTURE-REPONSES-1 (03/12/2026) — réponses aux questions d'un plan LU DANS LE NAVIGATEUR (CALCULS-NAVIGATEUR-1).
//
// Un plan lourd est lu sur l'appareil de l'utilisateur au dépôt de la pièce jointe, SANS réponses ; import-plans-v1 ne
// reprend ce résultat que si les réponses de l'appel sont EXACTEMENT celles de la lecture (contrat, sécurité). Le
// serveur ne peut pas relire dans le navigateur : c'est la carte du plan (site) qui relit avec les réponses, redépose
// `<chemin>.lecture-plan.json`, puis envoie le message avec un bloc ```mimmoza-plan-reponses``` :
//     {"v":1,"chemin":"<uid>/<conversation>/<horodatage>-plan.pdf","reponses":{…},"lecture":"relue"|"echec"|"absente"}
// Ici :
//   · `lireBlocPlanReponses` relit ce bloc dans le message REÇU (jamais un texte du modèle), sans confiance : JSON borné,
//     chemin au motif du bucket, réponses au schéma exact d'analyser_plan (mêmes clés, bornes, énumérations) ;
//   · `entreeAvecReponsesDuBloc` passe ces réponses TELLES QUELLES à analyser_plan (le modèle ne les réécrit pas),
//     seulement pour ce chemin et seulement s'il est dans le dossier de l'utilisateur du JWT ;
//   · `completerSortieLectureReponses` : réponses données, plan lu sur l'appareil (dépôt présent), mais lecture du
//     navigateur NON retenue → la sortie le dit honnêtement, avec ce que l'utilisateur peut faire.
// Interrupteur COPILOT_LECTURE_REPONSES=actif (comparaison stricte), ÉTEINT par défaut : éteint, rien ne change.
// La lecture et sa revalidation restent celles d'import-plans-v1 ; aucun appel d'outil en plus, aucun jeton.
// =============================================================================
import { valeurInterrupteur } from '../../_shared/config/interrupteurs.ts';
import { OUTIL_ANALYSER_PLAN_DEF } from './outil-analyser-plan.ts';
import { validerCheminPieceJointe } from '../../_shared/documents/piecesJointes.ts';
import type { ResultatOutil } from './types.ts';

type Obj = Record<string, unknown>;

export const LANGUE_BLOC_PLAN_REPONSES = 'mimmoza-plan-reponses';
export const SUFFIXE_DEPOT_LECTURE = '.lecture-plan.json';
const MAX_BLOC = 4000;
export type EtatLectureBloc = 'relue' | 'echec' | 'absente';
const ETATS: ReadonlySet<string> = new Set(['relue', 'echec', 'absente']);

/** Interrupteur : COPILOT_LECTURE_REPONSES=actif (comparaison stricte), éteint par défaut. */
export function lectureReponsesActive(lire: (k: string) => string | undefined): boolean {
  return valeurInterrupteur(lire, 'COPILOT_LECTURE_REPONSES') === 'actif';
}

export interface BlocPlanReponses {
  readonly chemin: string;
  readonly reponses: Readonly<Obj>;
  readonly lecture: EtatLectureBloc;
}

const estObj = (v: unknown): v is Obj => !!v && typeof v === 'object' && !Array.isArray(v);
/** Chemin d'une pièce jointe PDF ou DXF (motif du bucket ; le dossier de l'utilisateur est vérifié à l'usage). */
const RE_CHEMIN_PLAN = /^[0-9a-f-]{36}\/(?:brouillon-)?[0-9a-f-]{36}\/[0-9]{8}-[0-9]{6}-[a-z0-9._-]{1,120}\.(?:pdf|dxf)$/;

/** Réponses conformes au schéma d'analyser_plan (copie du paquet du Studio) ; null sinon. */
export function reponsesConformes(v: unknown): Obj | null {
  if (!estObj(v)) return null;
  const schema = (OUTIL_ANALYSER_PLAN_DEF.input_schema as unknown as { properties: { reponses: { properties: Record<string, Obj> } } }).properties.reponses.properties;
  const out: Obj = {};
  for (const [k, x] of Object.entries(v)) {
    const s = Object.prototype.hasOwnProperty.call(schema, k) ? schema[k] : undefined;
    if (!s) return null;
    if (s['type'] === 'number' || s['type'] === 'integer') {
      if (typeof x !== 'number' || !Number.isFinite(x)) return null;
      if (s['type'] === 'integer' && !Number.isInteger(x)) return null;
      if (typeof s['minimum'] === 'number' && x < s['minimum']) return null;
      if (typeof s['maximum'] === 'number' && x > s['maximum']) return null;
    } else if (s['type'] === 'string') {
      if (typeof x !== 'string') return null;
    } else return null;
    if (Array.isArray(s['enum']) && !s['enum'].includes(x)) return null;
    out[k] = x;
  }
  return out;
}

/** Bloc ```mimmoza-plan-reponses``` du message REÇU, validé ; null s'il est absent, double ou invalide. */
export function lireBlocPlanReponses(message: unknown): BlocPlanReponses | null {
  if (typeof message !== 'string' || !message.includes('```' + LANGUE_BLOC_PLAN_REPONSES)) return null;
  const re = new RegExp('```' + LANGUE_BLOC_PLAN_REPONSES + '[ \\t]*\\r?\\n([\\s\\S]*?)\\r?\\n?```', 'g');
  const trouves = [...message.matchAll(re)];
  if (trouves.length !== 1) return null;
  const brut = trouves[0]![1]!;
  if (brut.length > MAX_BLOC) return null;
  let j: unknown;
  try { j = JSON.parse(brut); } catch { return null; }
  if (!estObj(j) || j['v'] !== 1) return null;
  const chemin = j['chemin'];
  if (typeof chemin !== 'string' || chemin.length > 400 || chemin.includes('..') || !RE_CHEMIN_PLAN.test(chemin)) return null;
  const reponses = reponsesConformes(j['reponses']);
  if (!reponses || !Object.keys(reponses).length) return null;
  const lecture = typeof j['lecture'] === 'string' && ETATS.has(j['lecture']) ? j['lecture'] as EtatLectureBloc : 'absente';
  return { chemin, reponses, lecture };
}

/**
 * Entrée d'analyser_plan avec les réponses du bloc, TELLES QUELLES, quand l'appel porte sur ce plan et que le plan est
 * dans le dossier de l'utilisateur du JWT. Sinon l'entrée du modèle, inchangée.
 */
export function entreeAvecReponsesDuBloc(input: Obj, bloc: BlocPlanReponses | null, userId: string): Obj {
  if (!bloc) return input;
  const pj = input['pieces_jointes'];
  if (!Array.isArray(pj) || !pj.includes(bloc.chemin)) return input;
  if (!validerCheminPieceJointe(bloc.chemin, userId).ok) return input;
  return { ...input, reponses: { ...bloc.reponses } };
}

/** Le dépôt `<chemin>.lecture-plan.json` existe-t-il (stockage de l'utilisateur, sous sa RLS) ? */
export type DepotExiste = (chemin: string) => Promise<boolean>;

export const CONSEILS_LECTURE_REPONSES: Readonly<Record<'relue' | 'echec' | 'absente' | 'texte', string>> = {
  relue: 'La planche a été relue sur l’appareil de l’utilisateur avec ses réponses, mais ce résultat n’a pas été retenu par le serveur : '
    + 'la lecture se fait donc par le service de calcul de Mimmoza (voir l’état ci-dessus). Il peut aussi joindre de nouveau le plan, puis répondre avec les boutons de sa carte.',
  echec: 'La relecture de la planche sur l’appareil de l’utilisateur avec ses réponses n’a pas abouti (annulée ou impossible) : '
    + 'la lecture se fait donc par le service de calcul de Mimmoza (voir l’état ci-dessus). Il peut réessayer en répondant de nouveau avec les boutons de la carte du plan.',
  absente: 'La planche avait été lue sur l’appareil de l’utilisateur, mais le fichier n’est plus dans sa page (page rechargée, autre onglet ou autre appareil) : '
    + 'elle n’a pas pu être relue avec ses réponses. La lecture se fait donc par le service de calcul de Mimmoza (voir l’état ci-dessus). '
    + 'Pour une lecture sur son appareil, il peut joindre de nouveau le plan, puis répondre avec les boutons de sa carte.',
  texte: 'La planche avait été lue sur l’appareil de l’utilisateur SANS ces réponses ; données par écrit, elles ne permettent pas de la relire sur son appareil. '
    + 'La lecture se fait donc par le service de calcul de Mimmoza (voir l’état ci-dessus). Pour une relecture sur son appareil, il peut répondre avec les boutons '
    + 'de la carte du plan, dans la page où il l’a joint.',
};

/**
 * Réponses données, mais lecture du navigateur NON retenue alors que le plan avait été lu sur l'appareil (dépôt
 * présent, ou bloc reçu) : la sortie le dit (`data.lecture_reponses` + phrase du message) pour que Mimmo l'explique.
 * Ne lève pas ; sans objet, rend la sortie telle quelle.
 */
export async function completerSortieLectureReponses<T extends ResultatOutil>(
  sortie: T, p: { readonly entree: Obj; readonly bloc: BlocPlanReponses | null; readonly depotExiste: DepotExiste },
): Promise<T> {
  const rep = p.entree['reponses'];
  if (!estObj(rep) || !Object.keys(rep).length) return sortie;
  const pj = p.entree['pieces_jointes'];
  if (!Array.isArray(pj) || pj.length !== 1 || typeof pj[0] !== 'string') return sortie;
  const chemin = pj[0];
  const data = estObj(sortie.data) ? sortie.data : null;
  if (data && data['lecture_navigateur'] !== undefined) return sortie;
  const bloc = p.bloc && p.bloc.chemin === chemin ? p.bloc : null;
  let depot = false;
  try { depot = await p.depotExiste(chemin); } catch { depot = false; }
  // Plan jamais lu sur l'appareil (pas de dépôt, ni relecture tentée) : la voie d'avant est la voie normale.
  if (!depot && (!bloc || bloc.lecture === 'absente')) return sortie;
  const cas = bloc ? bloc.lecture : 'texte';
  const conseil = CONSEILS_LECTURE_REPONSES[cas];
  return {
    ...sortie,
    message: `${typeof sortie.message === 'string' ? sortie.message : ''} ${conseil}`.trim(),
    data: { ...(data ?? {}), lecture_reponses: { appliquee_sur_appareil: false, cas, conseil } },
  };
}

/** Port Supabase : présence du dépôt sous la RLS de l'utilisateur (liste du dossier, recherche du nom exact). */
export function depotLectureExisteSupabase(client: { storage: { from(b: string): { list(dossier: string, o: Obj): Promise<{ data: { name: string }[] | null; error: unknown }> } } }, bucket: string): DepotExiste {
  return async (chemin) => {
    const i = chemin.lastIndexOf('/');
    if (i <= 0) return false;
    const nom = `${chemin.slice(i + 1)}${SUFFIXE_DEPOT_LECTURE}`;
    const { data, error } = await client.storage.from(bucket).list(chemin.slice(0, i), { search: nom, limit: 5 });
    if (error || !Array.isArray(data)) return false;
    return data.some((f) => f && f.name === nom);
  };
}
