// src/lib/studio/chaineRendus/planVisiteTravail.ts
// =============================================================================
// SITE-CHAINE-2 (04/12/2026) — PLAN DE VISITE VALIDÉ JOINT À UNE VISITE 360° CRÉÉE PAR LE SITE (`options.plan_visite`).
//
// Le Studio (branche c2-visite-3, `src/core/visite360/planValideTransport.ts`) garde le plan de visite validé par
// l'utilisateur sous la forme d'un document autonome « mimmozia.plan-visite-valide » v1 ; la machine de rendu
// (`worker/src/planVisiteValide.ts`) le lit dans `options.plan_visite` d'un travail « visite360 » et l'utilise au lieu de
// recalculer ses points (sans lui : calcul inchangé). Ce module est la lecture SANS CONFIANCE de ce document côté site,
// avec les MÊMES règles et les MÊMES textes que le Studio (`lirePlanValide`, `controleVersionPlanValide`, recopiés à la
// lettre ; vérifié par le test 2 de siteChaine2.test.ts), plus la borne de taille de la base (64 Kio, migration
// 20261204120000_c2_options_chaine_rendus.sql).
//
// Aujourd'hui, le site ne REÇOIT ce plan d'aucune façon (le Studio ne l'envoie pas par le pont d'échange) : l'option est
// prête dans `creerTravail(travail, { planVisite })`, aucun appelant ne la remplit (journal SITE-CHAINE-2, § 2).
// Pur : aucun réseau, aucune horloge ; messages en français sans nom d'outil interne.
// =============================================================================
import { versionLue } from './versionRendus.ts';

export const FORMAT_PLAN_VISITE = 'mimmozia.plan-visite-valide' as const;
export const VERSION_PLAN_VISITE = 1 as const;
/** Clé des options du travail « visite360 » (même nom que le Studio : OPTION_PLAN_VISITE). */
export const OPTION_PLAN_VISITE = 'plan_visite' as const;
/** Garde-fou du Studio : un plan de visite d'un logement n'a pas plus de points. */
export const POINTS_MAX_PLAN_VISITE = 60;
/** Taille maximale acceptée par la base (octets du texte jsonb), même borne que la migration C2. */
export const TAILLE_MAX_PLAN_VISITE = 65536;

export interface PointPlanVisite {
  readonly id: string;
  readonly titre: string;
  readonly piece: string;
  readonly fonction: string;
  readonly niveau: number;
  readonly circulation?: true;
  readonly ajoute?: true;
  readonly cap_initial: number;
  readonly position: readonly [number, number];
  readonly solM: number;
}

export interface PlanVisiteValide {
  readonly format: typeof FORMAT_PLAN_VISITE;
  readonly version: typeof VERSION_PLAN_VISITE;
  readonly versionProjet: string | null;
  readonly empreinte: string;
  readonly logement: string | null;
  readonly depart: string | null;
  readonly retires: readonly string[];
  readonly ajouts: readonly string[];
  readonly meubles: 'amenagement' | 'aucun';
  readonly meublesNombre: number;
  readonly repere: 'site-plan';
  readonly points: readonly PointPlanVisite[];
}

const RE_ID = /^[a-z0-9][a-z0-9-]{0,40}$/;
const RE_PIECE = /^[A-Za-z0-9:@._-]{1,120}$/;
const nombre = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const objet = (v: unknown): Record<string, unknown> | null => (typeof v === 'object' && v !== null && !Array.isArray(v) ? (v as Record<string, unknown>) : null);

/**
 * Taille (octets UTF-8) du texte que la base calcule pour une valeur jsonb (`(valeur)::text` : « , » et « : » suivis
 * d'une espace). Sert à refuser AVANT l'envoi ce que la base refuserait. Valeur non représentable → Infinity.
 */
export function tailleTexteJsonb(v: unknown): number {
  const texte = (x: unknown): string => {
    if (x === null || typeof x === 'boolean' || typeof x === 'string') return JSON.stringify(x);
    if (typeof x === 'number') { if (!Number.isFinite(x)) throw new Error('nombre'); return JSON.stringify(x); }
    if (Array.isArray(x)) return `[${x.map(texte).join(', ')}]`;
    const o = objet(x);
    if (!o) throw new Error('valeur');
    return `{${Object.entries(o).filter(([, w]) => w !== undefined).map(([k, w]) => `${JSON.stringify(k)}: ${texte(w)}`).join(', ')}}`;
  };
  try { return new TextEncoder().encode(texte(v)).length; } catch { return Number.POSITIVE_INFINITY; }
}

export type LecturePlanVisite = { readonly ok: true; readonly plan: PlanVisiteValide } | { readonly ok: false; readonly raison: string };

/**
 * Lecture SANS confiance d'un plan de visite validé avant de le joindre à une visite 360° : mêmes règles et mêmes
 * raisons que le Studio (`lirePlanValide`), plus la taille maximale de la base.
 */
export function lirePlanVisitePourTravail(brut: unknown): LecturePlanVisite {
  const o = objet(brut);
  const non = (r: string): LecturePlanVisite => ({ ok: false, raison: `Plan de visite transmis refusé : ${r}.` });
  if (!o) return non('document illisible');
  if (o['format'] !== FORMAT_PLAN_VISITE || o['version'] !== VERSION_PLAN_VISITE) return non(`format « ${String(o['format']).slice(0, 40)} » v${String(o['version']).slice(0, 5)} inconnu`);
  if (o['repere'] !== 'site-plan') return non('repère inconnu');
  const pts = o['points'];
  if (!Array.isArray(pts) || pts.length === 0) return non('aucun point de vue');
  if (pts.length > POINTS_MAX_PLAN_VISITE) return non(`${pts.length} points (au plus ${POINTS_MAX_PLAN_VISITE})`);
  const points: PointPlanVisite[] = [];
  const ids = new Set<string>();
  for (const [i, b] of pts.entries()) {
    const p = objet(b);
    if (!p || typeof p['id'] !== 'string' || !RE_ID.test(p['id'])) return non(`point ${i + 1} : identifiant invalide`);
    const id = p['id'];
    const pos = p['position'];
    if (ids.has(id)) return non(`point ${id} en double`);
    ids.add(id);
    if (typeof p['piece'] !== 'string' || !RE_PIECE.test(p['piece'])) return non(`point ${id} : pièce invalide`);
    if (typeof p['fonction'] !== 'string' || !RE_ID.test(p['fonction'])) return non(`point ${id} : fonction invalide`);
    const niveau = p['niveau'];
    if (typeof niveau !== 'number' || !Number.isInteger(niveau) || niveau < -5 || niveau > 60) return non(`point ${id} : niveau invalide`);
    if (!Array.isArray(pos) || pos.length !== 2 || !nombre(pos[0]) || !nombre(pos[1]) || Math.abs(pos[0]) > 1e5 || Math.abs(pos[1]) > 1e5) return non(`point ${id} : position invalide`);
    const cap = p['cap_initial'], sol = p['solM'];
    if (!nombre(cap) || !nombre(sol)) return non(`point ${id} : cap ou sol invalide`);
    points.push({
      id, titre: typeof p['titre'] === 'string' ? p['titre'].slice(0, 80) : id, piece: p['piece'], fonction: p['fonction'], niveau,
      ...(p['circulation'] === true ? { circulation: true as const } : {}), ...(p['ajoute'] === true ? { ajoute: true as const } : {}),
      cap_initial: cap, position: [pos[0], pos[1]], solM: sol,
    });
  }
  const liste = (k: string): string[] | null => {
    const v = o[k];
    if (v === undefined || v === null) return [];
    return Array.isArray(v) && v.every((x) => typeof x === 'string' && x.length <= 120) ? [...(v as string[])] : null;
  };
  const retires = liste('retires');
  const ajouts = liste('ajouts');
  if (!retires || !ajouts) return non('réglages illisibles');
  const d = o['depart'];
  if (d !== null && d !== undefined && !(typeof d === 'string' && ids.has(d))) return non('départ absent des points');
  const vp = o['versionProjet'];
  if (vp !== null && vp !== undefined && versionLue(typeof vp === 'string' ? vp : null) === null) return non('version du projet illisible');
  const mn = o['meublesNombre'];
  const plan: PlanVisiteValide = {
    format: FORMAT_PLAN_VISITE, version: VERSION_PLAN_VISITE, versionProjet: typeof vp === 'string' ? vp : null,
    empreinte: typeof o['empreinte'] === 'string' ? o['empreinte'].slice(0, 80) : '',
    logement: typeof o['logement'] === 'string' ? o['logement'].slice(0, 120) : null,
    depart: typeof d === 'string' ? d : null, retires, ajouts,
    meubles: o['meubles'] === 'amenagement' ? 'amenagement' : 'aucun',
    meublesNombre: typeof mn === 'number' && Number.isInteger(mn) && mn >= 0 ? mn : 0,
    repere: 'site-plan', points,
  };
  // SITE-CHAINE-2 : borne de la base, sur le document NETTOYÉ (c'est lui qui part, jamais le brut reçu).
  const taille = tailleTexteJsonb(plan);
  if (taille > TAILLE_MAX_PLAN_VISITE) return non(`document trop volumineux (${Math.ceil(taille / 1024)} Kio, au plus ${TAILLE_MAX_PLAN_VISITE / 1024} Kio)`);
  return { ok: true, plan };
}

export interface VerdictPlanVisite {
  readonly bloquant: boolean;
  readonly avertissements: readonly string[];
  readonly message: string | null;
}

/** Règle CHAINE-1 appliquée au plan validé (texte du Studio, `controleVersionPlanValide`). Pur. */
export function controleVersionPlanVisite(plan: Pick<PlanVisiteValide, 'versionProjet'>, versionMaquette: string | null, versionPlans: string | null): VerdictPlanVisite {
  const v = versionLue(plan.versionProjet);
  const m = versionLue(versionMaquette);
  const p = versionLue(versionPlans);
  const refaire = 'refaites le plan de visite sur le projet actuel avant de lancer les panoramas.';
  if (v && m && v !== m) return { bloquant: true, avertissements: [], message: `Le plan de visite validé a été calculé sur la version ${v} du projet, la maquette à rendre est en version ${m} : ${refaire}` };
  if (v && p && v !== p) return { bloquant: true, avertissements: [], message: `Le plan de visite validé a été calculé sur la version ${v} du projet, les plans d’architecte sont en version ${p} : ${refaire}` };
  if (!v) return { bloquant: false, avertissements: ['Plan de visite validé sans version du projet : version non vérifiée.'], message: null };
  if (!m && !p) return { bloquant: false, avertissements: ['Version du plan de visite non vérifiée : ni la maquette ni les plans n’ont de version lisible.'], message: null };
  return { bloquant: false, avertissements: [], message: null };
}

export type IssuePlanVisite =
  | { readonly ok: true; readonly plan: PlanVisiteValide | null; readonly notes: readonly string[] }
  | { readonly ok: false; readonly message: string };

/**
 * Plan de visite à joindre à UN travail. Jamais pour un film ni une image (dit). Illisible ou trop gros : non transmis,
 * dit (la visite calcule alors ses points elle-même, comme avant). Autre version que les plans ou la maquette : refus
 * avant création (la machine de rendu le refuserait avant tout calcul).
 */
export function planVisitePourTravail(e: { readonly type: string; readonly planVisite?: unknown; readonly versionPlans?: string | null; readonly versionMaquette?: string | null }): IssuePlanVisite {
  if (e.planVisite === undefined || e.planVisite === null) return { ok: true, plan: null, notes: [] };
  if (e.type !== 'visite360') return { ok: true, plan: null, notes: ['Plan de visite ignoré : il ne sert qu’à la visite 360°.'] };
  const l = lirePlanVisitePourTravail(e.planVisite);
  if (!l.ok) return { ok: true, plan: null, notes: [`${l.raison} La visite calculera ses points de vue elle-même.`] };
  const v = controleVersionPlanVisite(l.plan, e.versionMaquette ?? null, e.versionPlans ?? null);
  if (v.bloquant) return { ok: false, message: v.message ?? 'Plan de visite d’une autre version du projet.' };
  return { ok: true, plan: l.plan, notes: v.avertissements };
}
