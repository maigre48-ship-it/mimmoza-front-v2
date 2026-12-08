// supabase/functions/copilot-chat/agent/plan-niveaux.ts
// =============================================================================
// LECTURE-PLANS-11 (08/12/2026) — nombre de niveaux BÂTIMENT PAR BÂTIMENT d'un plan de masse.
// La carte du plan (site) envoie un bloc ```mimmoza-plan-niveaux``` :
//     {"v":1,"chemin":"<uid>/<conversation>/<horodatage>-plan.pdf" (facultatif),"niveaux":{"1":3,"2":2}}
// (clé = numéro du bâtiment = rang de l'emprise, 1 = la plus grande ; valeur = niveaux, RDC compris, 1..30).
//   · `lireBlocPlanNiveaux` le relit dans le message REÇU (jamais un texte du modèle), sans confiance ;
//   · `entreeAvecNiveauxDuBloc` l'ajoute à `reponses.niveauxEmprises` de l'appel analyser_plan (plan de ce chemin, dans
//     le dossier de l'utilisateur du JWT ; sans chemin : l'appel du tour). Hors du schéma vu par le modèle : la
//     définition de l'outil, le registre et les goldens sont inchangés ; import-plans-v1 passe `reponses` au paquet.
// =============================================================================
import { validerCheminPieceJointe } from '../../_shared/documents/piecesJointes.ts';

type Obj = Record<string, unknown>;

export const LANGUE_BLOC_PLAN_NIVEAUX = 'mimmoza-plan-niveaux';
export interface BlocPlanNiveaux { readonly chemin: string | null; readonly niveaux: Readonly<Record<string, number>> }
const estObj = (v: unknown): v is Obj => !!v && typeof v === 'object' && !Array.isArray(v);
const RE_CHEMIN_PLAN = /^[0-9a-f-]{36}\/(?:brouillon-)?[0-9a-f-]{36}\/[0-9]{8}-[0-9]{6}-[a-z0-9._-]{1,120}\.(?:pdf|dxf)$/;

/** Bloc du message REÇU, validé ; null s'il est absent, double ou invalide. */
export function lireBlocPlanNiveaux(message: unknown): BlocPlanNiveaux | null {
  if (typeof message !== 'string' || !message.includes('```' + LANGUE_BLOC_PLAN_NIVEAUX)) return null;
  const trouves = [...message.matchAll(new RegExp('```' + LANGUE_BLOC_PLAN_NIVEAUX + '[ \\t]*\\r?\\n([\\s\\S]*?)\\r?\\n?```', 'g'))];
  if (trouves.length !== 1 || trouves[0]![1]!.length > 2000) return null;
  let j: unknown;
  try { j = JSON.parse(trouves[0]![1]!); } catch { return null; }
  if (!estObj(j) || j['v'] !== 1 || !estObj(j['niveaux'])) return null;
  const c = j['chemin'];
  if (c !== undefined && c !== null && (typeof c !== 'string' || c.includes('..') || !RE_CHEMIN_PLAN.test(c))) return null;
  const niveaux: Record<string, number> = {};
  const e = Object.entries(j['niveaux']);
  if (!e.length || e.length > 24) return null;
  for (const [k, n] of e) {
    if (!/^[1-9][0-9]?$/.test(k) || Number(k) > 24 || typeof n !== 'number' || !Number.isInteger(n) || n < 1 || n > 30) return null;
    niveaux[k] = n;
  }
  return { chemin: typeof c === 'string' ? c : null, niveaux };
}

/** Entrée d'analyser_plan avec `reponses.niveauxEmprises` du bloc ; sinon l'entrée du modèle, inchangée. */
export function entreeAvecNiveauxDuBloc(input: Obj, bloc: BlocPlanNiveaux | null, userId: string): Obj {
  if (!bloc) return input;
  const pj = input['pieces_jointes'];
  if (!Array.isArray(pj)) return input;
  if (bloc.chemin !== null && (!pj.includes(bloc.chemin) || !validerCheminPieceJointe(bloc.chemin, userId).ok)) return input;
  return { ...input, reponses: { ...(estObj(input['reponses']) ? input['reponses'] : {}), niveauxEmprises: { ...bloc.niveaux } } };
}
