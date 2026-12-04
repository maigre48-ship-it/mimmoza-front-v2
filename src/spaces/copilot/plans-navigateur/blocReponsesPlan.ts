// src/spaces/copilot/plans-navigateur/blocReponsesPlan.ts
// =============================================================================
// LECTURE-REPONSES-1 — bloc ```mimmoza-plan-reponses``` (module PUR, sans navigateur ni Supabase).
// Quand l'utilisateur répond à une question de la carte « plan reconnu », le message envoyé au chat porte, en plus de la
// phrase lisible, ce bloc : chemin du plan, réponses EXACTES (forme du schéma de l'analyse de plan) et état de la
// relecture faite sur l'appareil. Le serveur (copilot-chat, agent/lecture-reponses.ts) le relit sans confiance et passe
// les réponses telles quelles à l'analyse : jamais de texte libre interprété. Le bloc est masqué dans la bulle.
// Mêmes bornes que le serveur ; `reponseStructuree` traduit un choix de la carte en réponse, ou null (réponse libre :
// message lisible seul, comme avant).
// =============================================================================
import type { QuestionCarte } from '../rendu/cartePlan.ts';

type Obj = Record<string, unknown>;

export const LANGUE_BLOC_PLAN_REPONSES = 'mimmoza-plan-reponses';
export type EtatLectureBloc = 'relue' | 'echec' | 'absente';

/** Interrupteur du site : VITE_MPP_LECTURE_REPONSES=actif (comparaison stricte), éteint par défaut. */
export function lectureReponsesActiveSite(env?: Readonly<Record<string, unknown>> | null): boolean {
  const e = env !== undefined ? env : (import.meta as unknown as { env?: Readonly<Record<string, unknown>> }).env;
  return e?.['VITE_MPP_LECTURE_REPONSES'] === 'actif';
}

/** Réponse de l'analyse (clé du schéma) déduite d'un choix de la carte ; null si le choix n'est pas une valeur sûre. */
export function reponseStructuree(q: Pick<QuestionCarte, 'id' | 'proposition'>, choix: string): { cle: string; valeur: number | string } | null {
  const c = choix.trim();
  const decimal = (s: string): number | null => { const m = /^(\d+(?:[.,]\d+)?)\s*m$/.exec(s); return m ? Number(m[1]!.replace(',', '.')) : null; };
  if (q.id === 'q-nombre-niveaux') {
    const m = /^(\d{1,2})\s*\(/.exec(c);
    if (m) return { cle: 'nombreNiveaux', valeur: Number(m[1]) };
    if (c === 'Oui' && q.proposition && /^\d{1,2}$/.test(q.proposition)) return { cle: 'nombreNiveaux', valeur: Number(q.proposition) };
    return null;
  }
  if (q.id === 'q-hsp') { const v = decimal(c); return v !== null && v >= 1.8 && v <= 8 ? { cle: 'hauteurSousPlafondM', valeur: v } : null; }
  if (q.id === 'q-dalle') { const v = decimal(c); return v !== null && v >= 0.1 && v <= 0.6 ? { cle: 'epaisseurDalleM', valeur: v } : null; }
  if (q.id === 'q-toit') {
    const t: Readonly<Record<string, string>> = { 'Toit-terrasse': 'terrasse', 'Deux pans': 'deux_pans', 'Quatre pans': 'quatre_pans' };
    return t[c] ? { cle: 'formeToit', valeur: t[c]! } : null;
  }
  if (q.id.startsWith('q-niveau-')) {
    if (/^(rez-de-chauss[ée]e|rdc)$/i.test(c)) return { cle: 'indexNiveauPlan', valeur: 0 };
    if (/^sous-sol$/i.test(c)) return { cle: 'indexNiveauPlan', valeur: -1 };
    const m = /^R\s*\+\s*(\d{1,2})$/i.exec(c);
    if (m && Number(m[1]) <= 30) return { cle: 'indexNiveauPlan', valeur: Number(m[1]) };
    return null;
  }
  return null;
}

/** Réponses déjà données, gardées seulement si elles ont la forme du schéma (clés connues, valeurs simples). */
const CLES = new Set(['hauteurSousPlafondM', 'epaisseurDalleM', 'nombreNiveaux', 'indexNiveauPlan', 'denominateurEchelle', 'formeToit']);
export function reponsesPrecedentes(v: unknown): Obj {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return {};
  const out: Obj = {};
  for (const [k, x] of Object.entries(v as Obj)) if (CLES.has(k) && (typeof x === 'string' || (typeof x === 'number' && Number.isFinite(x)))) out[k] = x;
  return out;
}

/** Bloc du message (JSON sur une ligne). */
export function blocPlanReponses(b: { chemin: string; reponses: Obj; lecture: EtatLectureBloc }): string {
  return '```' + LANGUE_BLOC_PLAN_REPONSES + '\n' + JSON.stringify({ v: 1, chemin: b.chemin, reponses: b.reponses, lecture: b.lecture }) + '\n```';
}

/** Bulle de l'utilisateur : le bloc est masqué (le serveur le relit dans le message reçu). */
export function sansBlocPlanReponses(texte: string): { visible: string; bloc: boolean } {
  if (!texte.includes('```' + LANGUE_BLOC_PLAN_REPONSES)) return { visible: texte, bloc: false };
  const visible = texte.replace(new RegExp('\\s*```' + LANGUE_BLOC_PLAN_REPONSES + '[ \\t]*\\r?\\n[\\s\\S]*?```', 'g'), '').trimEnd();
  return { visible, bloc: visible !== texte };
}
