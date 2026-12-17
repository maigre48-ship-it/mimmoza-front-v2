// supabase/functions/copilot-chat/agent/mission-suite-1.ts
// =============================================================================
// MISSION-SUITE-1 — deux suites de FIABILITE-M06-M13-1 (D-FIA-5) et de LECTURE-M02-1 (D-M02-3). Module pur.
//
// Lot 1 — M13 sans M06 (interrupteur COPILOT_MISSION_M13_SANS_M06, lu par _shared/mission-carte/sans-amont.ts) :
//   textes du bilan M13 calculé sur le programme souhaité quand M06 n'a pas pu être livré.
// Lot 2 — surfaces lues par M02 → M06 (interrupteur COPILOT_MISSION_M02_VERS_M06, ÉTEINT par défaut ; seule la valeur
//   exacte « actif » allume) : quand M02 a lu le plan déposé, M06 reprend ses valeurs LUES ou MESURÉES (jamais les
//   déduites ni les supposées) comme programme du plan (projeté ou existant, à préciser) et les compare à l'enveloppe
//   constructible du PLU calculée, en le disant. Le programme de M06 (et donc le bilan M13) n'est PAS remplacé.
// =============================================================================

import { valeurInterrupteur, type Lire } from '../../_shared/config/interrupteurs.ts';
import type { Bloc } from '../../_shared/conversation/blocs.ts';
import type { Executeur } from '../../_shared/mission-carte/execution.ts';

type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj => (v && typeof v === 'object' && !Array.isArray(v) ? v as Obj : {});
const nb = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const fr = (v: number) => { const r = Math.round(v * 100) / 100; const [e, d] = String(Math.abs(r)).split('.'); return `${r < 0 ? '-' : ''}${e!.replace(/\B(?=(\d{3})+(?!\d))/g, ' ')}${d ? `,${d}` : ''}`; };
const m2 = (v: number) => `${fr(Math.round(v))} m²`;
const cellule = (s: string) => s.replace(/\|/g, '/').replace(/\n/g, ' ');

// ── Lot 1 : M13 sans M06 ─────────────────────────────────────────────────────

export interface SansM06 { readonly raison: string; readonly logements: number; readonly surface_moyenne_m2: number; readonly surface_moyenne_saisie: boolean; readonly shab_m2: number; readonly sdp_m2: number; readonly ratio_shab_sdp: number }

/** Marque posée par `donneesProgrammeSouhaiteSansM06` dans les données tenant lieu de M06 (null : M06 livré normalement). */
export function sansM06De(donneesM06: unknown): SansM06 | null {
  const s = obj(obj(donneesM06).sans_m06);
  const lg = nb(s.logements), sm = nb(s.surface_moyenne_m2), shab = nb(s.shab_m2), sdp = nb(s.sdp_m2), ratio = nb(s.ratio_shab_sdp);
  if (typeof s.raison !== 'string' || lg === null || sm === null || shab === null || sdp === null || ratio === null) return null;
  return { raison: s.raison, logements: lg, surface_moyenne_m2: sm, surface_moyenne_saisie: s.surface_moyenne_saisie === true, shab_m2: shab, sdp_m2: sdp, ratio_shab_sdp: ratio };
}

const raisonCourte = (r: string, max: number) => (r.length > max ? `${r.slice(0, max - 1)}…` : r);

/** Premier avertissement du bilan (≤ 300 caractères). */
export function avertissementSansM06(s: SansM06): string {
  const debut = `Bilan sur votre programme (${s.logements} logements), non vérifié par la faisabilité (M06 n’a pas pu être livré : `;
  return `${debut}${raisonCourte(s.raison, 298 - debut.length)})`;
}

/** Section « Programme du bilan » (remplace le tableau plafond / retenu, qui n'a pas de plafond ici). */
export function markdownSansM06(s: SansM06, programme: { readonly sdp_m2: number; readonly shab_m2: number; readonly logements: number }): string {
  return [
    '### Programme du bilan : votre programme, non vérifié par la faisabilité',
    `> **Bilan sur votre programme, non vérifié par la faisabilité** (M06 n’a pas pu être livré : ${s.raison}).`,
    '',
    '| | Votre programme — base de ce bilan | Comment |\n|---|---|---|',
    `| Logements | ${programme.logements} | nombre de logements souhaité, saisi par vous au configurateur |`,
    `| Surface habitable vendue (SHAB) | ${m2(programme.shab_m2)} | ${s.logements} × ${fr(s.surface_moyenne_m2)} m² (${s.surface_moyenne_saisie ? 'surface moyenne indiquée par vous' : '[H] surface moyenne par défaut du moteur de bilan'}) |`,
    `| Surface de plancher (SDP) | ${m2(programme.sdp_m2)} | SHAB ÷ ${fr(s.ratio_shab_sdp)} ([H] ratio SHAB / SDP par défaut) |`,
    '\nAucune règle d’urbanisme n’a vérifié que ce programme tient sur le terrain : l’enveloppe constructible n’a pas été calculée. Ce bilan dit seulement ce que VOTRE programme rapporterait s’il était constructible. Faites vérifier la faisabilité (nouvelle mission, ou règles de hauteur et d’emprise données dans le chat) avant tout engagement.\n',
  ].join('\n');
}

// ── Lot 2 : surfaces lues par M02 → M06 ──────────────────────────────────────

export const INTERRUPTEUR_M02_VERS_M06 = 'COPILOT_MISSION_M02_VERS_M06';
export function m02VersM06Actif(lire: Lire): boolean {
  return valeurInterrupteur(lire, INTERRUPTEUR_M02_VERS_M06) === 'actif';
}

/** Natures du lecteur de plans reprises par M06 : lue sur le plan, mesurée sur le dessin. Jamais « déduit » ni « hypothese ». */
const NATURES_REPRISES = new Set(['lu', 'mesure']);
const natureDite = (n: unknown) => (n === 'lu' ? 'lue' : 'mesurée');
interface Q { readonly valeur: number; readonly nature: string }
const reprise = (v: unknown): Q | null => {
  const o = obj(v);
  const x = nb(o.valeur);
  return x !== null && x > 0 && typeof o.nature === 'string' && NATURES_REPRISES.has(o.nature) ? { valeur: x, nature: o.nature } : null;
};
/** Seuil d'écart entre surface écrite et mesurée d'un niveau (= SEUIL_ECART de mission-m02.ts). */
const SEUIL_ECART = 0.1;

export interface NiveauRepris { readonly libelle: string; readonly surface: Q | null; readonly emprise: Q | null; readonly non_repris: string | null }
export interface ComparaisonPlan {
  readonly niveaux: readonly NiveauRepris[];
  readonly surface_m2: number | null;
  readonly complete: boolean;
  readonly emprise: Q | null;
  readonly niveaux_plan: { readonly valeur: number; readonly comment: string } | null;
  readonly logements_lus: number | null;
  readonly enveloppe: { readonly sdp_m2: number | null; readonly shab_m2: number | null; readonly logements: number | null; readonly emprise_max_m2: number | null; readonly niveaux: number | null };
  readonly verdicts: readonly string[];
}

/** Comparaison du plan lu par M02 à l'enveloppe de M06 / M03. null : aucune lecture de plan. Pure. */
export function comparerPlanEnveloppe(planLu: unknown, donneesM06: unknown, donneesM03: unknown): ComparaisonPlan | null {
  const p = obj(planLu);
  if (!Array.isArray(p.niveaux)) return null;
  const g = obj(donneesM06), u = obj(donneesM03), pl = obj(obj(g.programme_variante).plafond);
  const enveloppe = {
    sdp_m2: nb(pl.sdp_m2) ?? nb(g.sdp_m2), shab_m2: nb(pl.shab_m2) ?? nb(g.shab_m2), logements: nb(pl.logements) ?? nb(g.logements),
    emprise_max_m2: nb(u.emprise_max_m2), niveaux: nb(g.niveaux_lus) ?? nb(g.niveaux_declares) ?? nb(g.niveaux_saisis) ?? nb(u.niveaux),
  };
  const niveaux: NiveauRepris[] = (p.niveaux as unknown[]).slice(0, 30).map((n0, i) => {
    const n = obj(n0);
    const libelle = typeof n.libelle === 'string' && n.libelle.trim() ? n.libelle.trim().slice(0, 80) : `Niveau ${i + 1}`;
    const ecrite = reprise(n.surface_ecrite), mesuree = reprise(n.surface_mesuree), emp = reprise(n.emprise);
    const candidate = ecrite ?? mesuree;
    // Écart entre surface écrite et mesurée (quelle que soit la nature de l'autre valeur), ou surface des pièces plus grande
    // que l'emprise du niveau : lecture contradictoire → niveau NON repris (à vérifier), la valeur est seulement citée.
    const autre = ecrite ? nb(obj(n.surface_mesuree).valeur) : nb(obj(n.surface_ecrite).valeur);
    const ecart = candidate && autre !== null && autre > 0 && Math.abs(candidate.valeur - autre) / Math.max(candidate.valeur, autre) > SEUIL_ECART
      ? `${m2(candidate.valeur)} (${natureDite(candidate.nature)}) non repris : écart de plus de 10 % avec l’autre surface du niveau (${m2(autre)}) — à vérifier` : null;
    const incoherent = !ecart && candidate && emp && candidate.valeur > emp.valeur * (1 + SEUIL_ECART)
      ? `${m2(candidate.valeur)} (${natureDite(candidate.nature)}) non repris : plus que l’emprise du niveau (${m2(emp.valeur)}) — à vérifier` : null;
    const surface = ecart || incoherent ? null : candidate;
    const natures = [obj(n.surface_ecrite).nature, obj(n.surface_mesuree).nature].filter((x): x is string => typeof x === 'string');
    const non_repris = ecart ?? incoherent ?? (surface ? null : natures.length ? `surface ${natures.map((x) => (x === 'deduit' ? 'déduite' : x === 'hypothese' ? 'supposée' : 'de nature inconnue')).join(' / ')} : non reprise` : 'aucune surface lue');
    return { libelle, surface, emprise: emp, non_repris };
  });
  const repris = niveaux.filter((n) => n.surface);
  const surface_m2 = repris.length ? Math.round(repris.reduce((t, n) => t + n.surface!.valeur, 0) * 100) / 100 : null;
  const complete = repris.length === niveaux.length && niveaux.length > 0;
  const emprises = niveaux.map((n) => n.emprise).filter((x): x is Q => !!x);
  const emprise = emprises.length ? emprises.reduce((a, b) => (b.valeur > a.valeur ? b : a)) : null;
  const nq = reprise(p.nombre_niveaux);
  const niveaux_plan = nq ? { valeur: nq.valeur, comment: `${natureDite(nq.nature)} sur le plan` } : niveaux.length ? { valeur: niveaux.length, comment: 'niveaux dessinés lus sur le plan' } : null;
  const lg = nb(obj(p.logements).nombre_lu);
  const logements_lus = lg !== null && lg > 0 ? lg : null;
  const verdicts: string[] = [];
  if (surface_m2 !== null && enveloppe.shab_m2 !== null) {
    const d = surface_m2 - enveloppe.shab_m2;
    verdicts.push(!complete
      ? (d > 0 ? `Surface des pièces du plan : AU MOINS ${m2(surface_m2)} (niveaux repris seulement), déjà plus que la surface habitable de l’enveloppe (${m2(enveloppe.shab_m2)}) : le plan dépasse l’enveloppe calculée.`
        : `Surface des pièces du plan : au moins ${m2(surface_m2)} (niveaux repris seulement) pour ${m2(enveloppe.shab_m2)} de surface habitable dans l’enveloppe : comparaison incomplète, rien n’est conclu.`)
      : d > 0.5 ? `Surface des pièces du plan : ${m2(surface_m2)}, soit ${m2(d)} de PLUS que la surface habitable de l’enveloppe calculée (${m2(enveloppe.shab_m2)}) : le plan dépasse l’enveloppe.`
      : `Surface des pièces du plan : ${m2(surface_m2)}, dans la surface habitable de l’enveloppe calculée (${m2(enveloppe.shab_m2)}).`);
  }
  if (emprise && enveloppe.emprise_max_m2 !== null) {
    verdicts.push(emprise.valeur > enveloppe.emprise_max_m2 + 0.5
      ? `Emprise du plan : ${m2(emprise.valeur)} (${natureDite(emprise.nature)}), plus que l’emprise au sol maximale de la synthèse (${m2(enveloppe.emprise_max_m2)}).`
      : `Emprise du plan : ${m2(emprise.valeur)} (${natureDite(emprise.nature)}), dans l’emprise au sol maximale de la synthèse (${m2(enveloppe.emprise_max_m2)}).`);
  }
  if (niveaux_plan && enveloppe.niveaux !== null) {
    verdicts.push(niveaux_plan.valeur > enveloppe.niveaux
      ? `Niveaux du plan : ${niveaux_plan.valeur} (${niveaux_plan.comment}), plus que les ${enveloppe.niveaux} niveau(x) de l’enveloppe.`
      : `Niveaux du plan : ${niveaux_plan.valeur} (${niveaux_plan.comment}), dans les ${enveloppe.niveaux} niveau(x) de l’enveloppe.`);
  }
  if (logements_lus !== null && enveloppe.logements !== null) {
    verdicts.push(logements_lus > enveloppe.logements
      ? `Logements lus sur le plan : ${logements_lus}, plus que les ${enveloppe.logements} de l’enveloppe calculée.`
      : `Logements lus sur le plan : ${logements_lus} (l’enveloppe calculée en permet ${enveloppe.logements}).`);
  }
  return { niveaux, surface_m2, complete, emprise, niveaux_plan, logements_lus, enveloppe, verdicts };
}

/** Bloc ajouté à M06 (pur). */
export function markdownComparaisonPlan(c: ComparaisonPlan): string {
  const e = c.enveloppe;
  const val = (q: Q | null) => (q ? `${m2(q.valeur)} (${natureDite(q.nature)})` : '—');
  return [
    '### Plan déposé (lu par M02) comparé à l’enveloppe constructible',
    'Le plan que vous avez déposé est repris comme **programme du plan — projeté ou existant, à préciser** (un plan déposé est souvent le projet du promoteur ; dites-le dans le chat s’il s’agit de l’existant). Seules les valeurs **lues** ou **mesurées** sur le plan sont reprises ; les valeurs déduites ou supposées ne le sont jamais.',
    '\n| Niveau du plan | Surface des pièces reprise | Emprise reprise | Remarque |\n|---|---|---|---|',
    ...c.niveaux.map((n) => `| ${cellule(n.libelle)} | ${val(n.surface)} | ${val(n.emprise)} | ${cellule(n.non_repris ?? '')} |`),
    '\n| | Plan déposé | Enveloppe constructible calculée |\n|---|---|---|',
    `| Surface des pièces / surface habitable | ${c.surface_m2 !== null ? `${c.complete ? '' : 'au moins '}${m2(c.surface_m2)}` : 'non lue'} | ${e.shab_m2 !== null ? `${m2(e.shab_m2)} de SHAB` : 'non calculée'} |`,
    `| Surface de plancher | non lue (un plan donne des surfaces de pièces, pas la SDP) | ${e.sdp_m2 !== null ? m2(e.sdp_m2) : 'non calculée'} |`,
    `| Emprise au sol | ${val(c.emprise)} | ${e.emprise_max_m2 !== null ? `${m2(e.emprise_max_m2)} au plus (synthèse d’urbanisme)` : 'non lue'} |`,
    `| Niveaux | ${c.niveaux_plan ? `${c.niveaux_plan.valeur} (${c.niveaux_plan.comment})` : 'non lus'} | ${e.niveaux !== null ? e.niveaux : 'non lus'} |`,
    `| Logements | ${c.logements_lus !== null ? `${c.logements_lus} (étiquettes lues)` : 'non lus sur le plan'} | ${e.logements !== null ? e.logements : 'non calculés'} |`,
    c.verdicts.length ? `\n${c.verdicts.map((v) => `- ${v}`).join('\n')}` : '\nAucune valeur lue ou mesurée sur le plan n’est comparable à l’enveloppe : rien n’est conclu.',
    '\nComparaison indicative : elle ne vaut ni métré ni instruction du permis, et ne dit jamais qu’un projet est « conforme ». Le programme de M06 ci-dessus (et le bilan qui en dépend) n’est pas remplacé par le plan.',
  ].join('\n').slice(0, 9000);
}

/** M06 enveloppé : M02 livré avec une lecture → bloc et données de comparaison ajoutés ; sinon résultat d'avant (même objet). */
export function avecPlanLuM06(ex: Executeur): Executeur {
  return async (c) => {
    const res = await ex(c);
    const cmp = comparerPlanEnveloppe(obj(c.livres.get('M02')?.donnees).plan_lu, res.donnees, c.livres.get('M03')?.donnees);
    if (!cmp) return res;
    const resume = cmp.verdicts[0] ?? 'Plan déposé : aucune valeur lue ou mesurée comparable à l’enveloppe.';
    return {
      ...res,
      blocs: [...res.blocs, { type: 'texte', markdown: markdownComparaisonPlan(cmp), resume: resume.slice(0, 280) } as Bloc],
      donnees: {
        ...(res.donnees ?? {}),
        plan_depose_compare: {
          statut: 'projete_ou_existant_a_preciser', surface_pieces_m2: cmp.surface_m2, complete: cmp.complete,
          emprise_m2: cmp.emprise?.valeur ?? null, niveaux: cmp.niveaux_plan?.valeur ?? null, logements_lus: cmp.logements_lus, verdicts: cmp.verdicts,
        },
      },
    };
  };
}
