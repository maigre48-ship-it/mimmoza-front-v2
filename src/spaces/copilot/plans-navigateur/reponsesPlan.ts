// src/spaces/copilot/plans-navigateur/reponsesPlan.ts
// =============================================================================
// LECTURE-REPONSES-1 — réponse à une question de la carte d'un plan LU SUR CET APPAREIL (CALCULS-NAVIGATEUR-1).
// La lecture faite au dépôt l'a été SANS réponses ; le serveur ne reprend une lecture du navigateur que si elle a été
// faite avec les réponses EXACTES de l'appel. Donc, au clic sur une réponse (interrupteur VITE_MPP_LECTURE_REPONSES) :
//   1. le plan est RELU ici (même Worker, mêmes règles de capacité) avec toutes les réponses données jusque-là ;
//   2. le résultat REMPLACE `<chemin>.lecture-plan.json` (suppression puis dépôt : le stockage n'autorise pas la mise
//      à jour d'un fichier) ;
//   3. le message part avec le bloc ```mimmoza-plan-reponses``` (réponses exactes + état de la relecture).
// Le fichier lu reste dans la page (mémoire de l'onglet, `memoriserPlanDeLOnglet`) : page rechargée ou autre appareil →
// relecture impossible, le bloc le dit (« absente ») et le serveur l'explique à l'utilisateur. Ne lève jamais : au pire,
// le message lisible part comme avant.
// =============================================================================
import { cheminLectureNavigateur, nomDuChemin } from '../../../../supabase/functions/_shared/plansNavigateur/contrat.ts';
import { messageReponsePlan, type QuestionCarte } from '../rendu/cartePlan.ts';
import { blocPlanReponses, type EtatLectureBloc, reponsesPrecedentes, reponseStructuree } from './blocReponsesPlan.ts';
import type { Appareil } from './capaciteAppareil.ts';
import type { IssueLecturePlan, OptionsLecturePlan } from './lecturePlanNavigateur.ts';

type Obj = Record<string, unknown>;

/** Plan lu sur cet appareil, gardé dans la page pour une relecture avec les réponses. */
export interface PlanDeLOnglet {
  readonly fichier: Blob;
  /** Dépôt dans le bucket des pièces jointes (celui de la pièce jointe). */
  deposer(chemin: string, contenu: Blob): Promise<void>;
  /** Réponses de la dernière lecture déposée. */
  reponses: Obj;
}

const MAX_PLANS = 6;
const PLANS = new Map<string, PlanDeLOnglet>();

export function memoriserPlanDeLOnglet(chemin: string, p: { fichier: Blob; deposer(chemin: string, contenu: Blob): Promise<void> }): void {
  PLANS.delete(chemin);
  PLANS.set(chemin, { fichier: p.fichier, deposer: p.deposer, reponses: {} });
  while (PLANS.size > MAX_PLANS) PLANS.delete(PLANS.keys().next().value as string);
}
export const planDeLOnglet = (chemin: string): PlanDeLOnglet | null => PLANS.get(chemin) ?? null;
/** Chemin du plan de la page dont le nom (sans horodatage) est celui de la carte ; le plus récent l'emporte. */
export function cheminDuPlanDeLOnglet(fichier: string): string | null {
  let trouve: string | null = null;
  for (const c of PLANS.keys()) if (nomDuChemin(c) === fichier) trouve = c;
  return trouve;
}
export function oublierPlansDeLOnglet(): void { PLANS.clear(); }

export interface DependancesRelecture {
  lire?(o: OptionsLecturePlan): Promise<IssueLecturePlan>;
  supprimer?(chemin: string): Promise<void>;
  readonly appareil?: Appareil;
}

async function supprimerParDefaut(chemin: string): Promise<void> {
  const [{ supabase }, { BUCKET_PIECES_JOINTES }] = await Promise.all([import('@/lib/supabaseClient'), import('../pieces-jointes/piecesJointesLogique.ts')]);
  await supabase.storage.from(BUCKET_PIECES_JOINTES).remove([chemin]);
}

/** Relit le plan de la page avec ces réponses et remplace le résultat déposé. Ne lève pas. */
export async function relirePlanAvecReponses(
  chemin: string, reponses: Obj, o: { signal?: AbortSignal; surEtape?(texte: string): void } & DependancesRelecture = {},
): Promise<EtatLectureBloc> {
  const plan = planDeLOnglet(chemin);
  if (!plan) return 'absente';
  const nom = nomDuChemin(chemin) || 'plan';
  try {
    o.surEtape?.(`Relecture du plan « ${nom} » sur cet appareil avec votre réponse…`);
    const octets = new Uint8Array(await plan.fichier.arrayBuffer());
    const lire = o.lire ?? (await import('./lecturePlanNavigateur.ts')).lirePlanDansLeNavigateur;
    const issue = await lire({
      chemin, octets, reponses, ...(o.appareil ? { appareil: o.appareil } : {}), ...(o.signal ? { signal: o.signal } : {}),
      surProgression: (part, texte) => o.surEtape?.(`Plan « ${nom} » : ${texte.includes('%') ? texte : `${texte} (${Math.round(part * 100)} %)`}`),
    });
    if (!issue.ok) return 'echec';
    const cible = cheminLectureNavigateur(chemin);
    o.surEtape?.(`Envoi du plan relu « ${nom} »…`);
    // Le stockage refuse de remplacer un fichier : l'ancien résultat (sans ces réponses) est d'abord retiré.
    await (o.supprimer ?? supprimerParDefaut)(cible).catch(() => undefined);
    await plan.deposer(cible, new Blob([JSON.stringify(issue.lecture)], { type: 'application/json' }));
    plan.reponses = { ...reponses };
    return 'relue';
  } catch {
    return 'echec';
  }
}

export interface EntreeReponse {
  readonly question: Pick<QuestionCarte, 'id' | 'question' | 'proposition'> & Partial<QuestionCarte>;
  readonly choix: string;
  /** Nom du fichier affiché par la carte. */
  readonly fichier: string;
  /** Pièce jointe de la carte, connue par l'appel de l'analyse (chemin et réponses de cet appel). */
  readonly source?: { readonly chemin?: string; readonly entree?: { readonly reponses?: Readonly<Obj> } } | null;
  readonly signal?: AbortSignal;
  surEtape?(texte: string): void;
}

/**
 * Message de la réponse : phrase lisible (comme avant) + bloc des réponses exactes quand le choix est une valeur sûre
 * et le plan connu ; relecture sur cet appareil quand le fichier est encore dans la page. Ne lève jamais.
 */
export async function messageReponseAvecLecture(e: EntreeReponse, d: DependancesRelecture = {}): Promise<string> {
  const texte = messageReponsePlan(e.question as QuestionCarte, e.choix, e.fichier);
  try {
    const r = reponseStructuree(e.question, e.choix);
    if (!r) return texte;
    const depuisSource = e.source?.chemin && /\.(pdf|dxf)$/i.test(e.source.chemin) && nomDuChemin(e.source.chemin) === e.fichier ? e.source.chemin : null;
    const chemin = cheminDuPlanDeLOnglet(e.fichier) ?? depuisSource;
    if (!chemin) return texte;
    const plan = planDeLOnglet(chemin);
    const avant = plan && Object.keys(plan.reponses).length ? plan.reponses : reponsesPrecedentes(e.source?.entree?.reponses);
    const reponses = { ...avant, [r.cle]: r.valeur };
    const lecture = plan ? await relirePlanAvecReponses(chemin, reponses, { ...d, ...(e.signal ? { signal: e.signal } : {}), ...(e.surEtape ? { surEtape: e.surEtape } : {}) }) : 'absente';
    // Réponses DONNÉES (même si la relecture a échoué) : la suivante les reprend toutes, comme le serveur.
    if (plan) plan.reponses = { ...reponses };
    return `${texte}\n\n${blocPlanReponses({ chemin, reponses, lecture })}`;
  } catch {
    return texte;
  }
}
