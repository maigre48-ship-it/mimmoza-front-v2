// src/spaces/copilot/plans-navigateur/blocNiveauxPlan.ts
// =============================================================================
// LECTURE-PLANS-11 — bloc ```mimmoza-plan-niveaux``` : nombre de niveaux d'un PLAN DE MASSE bâtiment par bâtiment
// (module PUR). La carte du plan l'ajoute au message ; le serveur du chat (copilot-chat/agent/plan-niveaux.ts) le relit
// dans le message reçu et le passe à analyser_plan (`reponses.niveauxEmprises`) ; la bulle le masque.
// =============================================================================
import type { MasseCarte } from '../rendu/cartePlan';

export const LANGUE_BLOC_PLAN_NIVEAUX = 'mimmoza-plan-niveaux';

/** « 3 (R+2) » → 3 ; « 12 » → 12 ; hors 1..30 ou illisible → null. */
export function niveauxDuChoix(c: string): number | null {
  const m = /^\s*(\d{1,2})\b/.exec(c);
  const n = m ? Number(m[1]) : NaN;
  return Number.isInteger(n) && n >= 1 && n <= 30 ? n : null;
}

/** « q-niveaux-emprise-3 » → 3 ; sinon null. */
export function emprisesDeQuestion(id: string): number | null {
  const m = /^q-niveaux-emprise-([1-9][0-9]?)$/.exec(id);
  return m && Number(m[1]) <= 24 ? Number(m[1]) : null;
}

/** Réponses déjà données sur la carte (bâtiments aux niveaux répondus). */
export function niveauxConnus(m: MasseCarte): Record<string, number> {
  const out: Record<string, number> = {};
  m.emprises.forEach((e, k) => { if (e.niveauxRepondus != null && Number.isInteger(e.niveauxRepondus) && e.niveauxRepondus >= 1 && e.niveauxRepondus <= 30) out[String(k + 1)] = e.niveauxRepondus; });
  return out;
}

/** Message lisible + bloc (au plus 24 bâtiments). */
export function messageNiveauxPlan(p: { fichier: string; chemin: string | null; niveaux: Readonly<Record<string, number>> }): string {
  const e = Object.entries(p.niveaux).filter(([k, n]) => /^[1-9][0-9]?$/.test(k) && Number(k) <= 24 && Number.isInteger(n) && n >= 1 && n <= 30)
    .sort((a, b) => Number(a[0]) - Number(b[0])).slice(0, 24);
  const lisible = e.map(([k, n]) => `bâtiment ${k} : ${n} niveau${n > 1 ? 'x' : ''}`).join(' ; ');
  const bloc = { v: 1, ...(p.chemin ? { chemin: p.chemin } : {}), niveaux: Object.fromEntries(e) };
  return `Pour le plan « ${p.fichier} » — nombre de niveaux par bâtiment (rez-de-chaussée compris) : ${lisible}. Relis le plan avec ces réponses.\n\n\`\`\`${LANGUE_BLOC_PLAN_NIVEAUX}\n${JSON.stringify(bloc)}\n\`\`\``;
}

/** Bulle de l'utilisateur : le bloc est masqué. */
export function sansBlocPlanNiveaux(texte: string): string {
  if (!texte.includes('```' + LANGUE_BLOC_PLAN_NIVEAUX)) return texte;
  return texte.replace(new RegExp('\\s*```' + LANGUE_BLOC_PLAN_NIVEAUX + '[ \\t]*\\r?\\n[\\s\\S]*?```', 'g'), '').trimEnd();
}
