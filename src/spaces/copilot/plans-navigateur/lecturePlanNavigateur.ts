// src/spaces/copilot/plans-navigateur/lecturePlanNavigateur.ts
// =============================================================================
// CALCULS-NAVIGATEUR-1 — PILOTE de la lecture d'un plan dans le navigateur (fil principal) : crée le Web Worker, relaie
// la progression, ANNULE sur demande (AbortSignal → terminate), borne la durée, traduit chaque issue en français.
// Ne lève jamais : l'appelant reçoit une issue ; en cas d'échec, la voie habituelle (serveur / service moteur) reste.
// =============================================================================
import type { LectureNavigateur } from '../../../../supabase/functions/_shared/plansNavigateur/contrat.ts';
import { lireAppareil, type Appareil, type Voie } from './capaciteAppareil.ts';
import { lireMessageDuLecteurPlan, type MessageVersLecteurPlan, type Progression } from './lecturePlanCoeur.ts';

type Obj = Record<string, unknown>;

/** Le strict nécessaire d'un Worker (injectable pour les tests). */
export interface WorkerLecture {
  onmessage: ((e: { data: unknown }) => void) | null;
  onerror: ((e: { message?: string; preventDefault?: () => void }) => void) | null;
  postMessage(m: unknown, transfert?: Transferable[]): void;
  terminate(): void;
}

export interface OptionsLecturePlan {
  readonly chemin: string;
  readonly octets: Uint8Array;
  readonly reponses?: Obj;
  readonly signal?: AbortSignal;
  /** Progression (part 0..1 et texte), la part de la reconnaissance étant estimée par le temps. */
  surProgression?(part: number, texte: string): void;
  readonly appareil?: Appareil;
  /** Durée maximale (ms) avant abandon (défaut 6 min). */
  readonly delaiMaxMs?: number;
  /** Estimation (s) donnée par `choisirVoie`, pour la progression de la reconnaissance. */
  readonly estimationS?: number;
  creerWorker?(): WorkerLecture;
  maintenant?(): number;
}

export type IssueLecturePlan =
  | { readonly ok: true; readonly lecture: LectureNavigateur; readonly essaiMs: number }
  | { readonly ok: false; readonly motif: 'annule' | 'autre-voie' | 'delai' | 'echec' | 'indisponible'; readonly message: string; readonly voie?: Voie };

export const DELAI_MAX_LECTURE_MS = 6 * 60 * 1000;

function workerParDefaut(): WorkerLecture {
  return new Worker(new URL('./lecturePlan.worker.ts', import.meta.url), { type: 'module' }) as unknown as WorkerLecture;
}

/** Lit un plan dans un Web Worker. */
export function lirePlanDansLeNavigateur(o: OptionsLecturePlan): Promise<IssueLecturePlan> {
  const ms = o.maintenant ?? (() => Date.now());
  return new Promise((resoudre) => {
    if (o.signal?.aborted) { resoudre({ ok: false, motif: 'annule', message: 'Lecture sur cet appareil annulée.' }); return; }
    let w: WorkerLecture;
    try { w = (o.creerWorker ?? workerParDefaut)(); } catch {
      resoudre({ ok: false, motif: 'indisponible', message: 'Ce navigateur ne permet pas de lire le plan en arrière-plan.' }); return;
    }
    const t0 = ms();
    let fini = false;
    let derniere: Progression | null = null;
    const finir = (r: IssueLecturePlan) => {
      if (fini) return; fini = true;
      o.signal?.removeEventListener('abort', surAbandon);
      clearTimeout(minuteur); clearInterval(battement);
      try { w.terminate(); } catch { /* déjà terminé */ }
      resoudre(r);
    };
    const surAbandon = () => finir({ ok: false, motif: 'annule', message: 'Lecture sur cet appareil annulée.' });
    o.signal?.addEventListener('abort', surAbandon);
    const minuteur = setTimeout(() => finir({ ok: false, motif: 'delai', message: 'Lecture sur cet appareil trop longue : arrêtée.' }), o.delaiMaxMs ?? DELAI_MAX_LECTURE_MS);
    // Reconnaissance sans point d'accroche : part estimée par le temps (jamais au-delà de 95 %).
    const estimeMs = Math.max(5_000, (o.estimationS ?? 30) * 1000);
    const battement = setInterval(() => {
      if (!derniere || derniere.etape === 'fin') return;
      const ecoule = ms() - t0;
      const part = Math.max(derniere.part, Math.min(0.95, ecoule / estimeMs));
      const texte = derniere.etape === 'dessin' && derniere.part >= 0.55 ? 'Reconnaissance des murs, pièces et ouvertures' : derniere.texte;
      o.surProgression?.(part, `${texte} — ${Math.round(part * 100)} % (estimé), ${Math.round(ecoule / 1000)} s`);
    }, 1000);
    w.onerror = (e) => { e.preventDefault?.(); finir({ ok: false, motif: 'echec', message: 'La lecture sur cet appareil a échoué.' }); };
    w.onmessage = (e) => {
      const m = lireMessageDuLecteurPlan(e.data);
      if (!m) return;
      if (m.type === 'progression') { derniere = m.progression; o.surProgression?.(m.progression.part, m.progression.texte); }
      else if (m.type === 'ok') finir({ ok: true, lecture: m.lecture, essaiMs: m.essaiMs });
      else if (m.type === 'autre-voie') finir({ ok: false, motif: 'autre-voie', message: m.voie.raison, voie: m.voie });
      else finir({ ok: false, motif: 'echec', message: `La lecture sur cet appareil a échoué (${m.message}).` });
    };
    // Copie transférée : les octets de l'appelant restent intacts.
    const copie = o.octets.slice();
    const msg: MessageVersLecteurPlan = { type: 'lire', chemin: o.chemin, octets: copie, ...(o.reponses ? { reponses: o.reponses } : {}), appareil: o.appareil ?? lireAppareil() };
    try { w.postMessage(msg, [copie.buffer]); } catch { finir({ ok: false, motif: 'indisponible', message: 'Le plan n’a pas pu être confié au calcul en arrière-plan.' }); }
  });
}
