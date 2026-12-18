// supabase/functions/copilot-chat/agent/mission-coherence-1.ts
// =============================================================================
// LIVRABLES-UX-1 (15/12/2026) — cohérence des livrables de la mission à la carte, constats de promoteur d'Albé sur la
// mission Ascain AI0001 + AI0002 (production, 15/12 17:52). Interrupteur COPILOT_MISSION_COHERENCE_1 (ÉTEINT par défaut ;
// éteint : exécutants, préalables et textes d'avant, à l'octet).
//   · B4 (mixité non chiffrée) : M13 ne compte plus « tout au prix du libre » en bas de liste — c'est dit EN TÊTE
//     (premier avertissement et titre du bilan) ; la règle chiffrée, elle, vient de COPILOT_MIXITE_ENTRE_PAGES ;
//   · B6 (coût des travaux) : M13 prend le BARÈME Mimmoza (get_couts_construction : collectif R+2 ou R+4 selon les niveaux
//     du programme, zone ABC de la commune, indexation BT01) au lieu du défaut 1 850 €/m² du moteur, avec sa source ;
//     barème indisponible, niveaux inconnus ou chiffrage par corps d'état livré : défaut d'avant (dit) ;
//   · B7 (bâti) : M01 ne dit plus seulement « non vérifié » quand la base cadastrale du bâti ignore la parcelle : il renvoie
//     à la BD TOPO lue par l'urbanisme (une seule information : le « Terrain déjà bâti » de M03 / M06) ;
//   · B8 (marge cible) : la provenance de la marge cible (18 % : défaut du moteur, ou valeur saisie) est écrite à côté de
//     la charge foncière admissible.
// =============================================================================

import { valeurInterrupteur } from '../../_shared/config/interrupteurs.ts';
import type { Prealable } from '../../_shared/mission-carte/execution.ts';
import type { AppelerOutil } from './mission-carte-reels.ts';

export const INTERRUPTEUR_COHERENCE_1 = 'COPILOT_MISSION_COHERENCE_1';
const lireEnv = (k: string): string | undefined => (typeof Deno !== 'undefined' ? Deno.env.get(k) : undefined);

export function coherence1Active(lire: (k: string) => string | undefined = lireEnv): boolean {
  return valeurInterrupteur(lire, INTERRUPTEUR_COHERENCE_1) === 'actif';
}

type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj => (v && typeof v === 'object' && !Array.isArray(v) ? v as Obj : {});
const nb = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const pos = (v: unknown): number | null => { const n = nb(v); return n !== null && n > 0 ? n : null; };
const tx = (v: unknown, max = 200): string | null => (typeof v === 'string' && v.trim() ? v.trim().replace(/\s+/g, ' ').slice(0, max) : null);

// ── B6 : coût des travaux au barème ─────────────────────────────────────────────────────────────────────────

/** Clé du préalable de M13 portant le coût au barème. */
export const CLE_COUT_BAREME = 'cout_bareme_m13';
export interface CoutBareme { readonly valeur: number; readonly typologie: string; readonly source: string }

/** Typologie du barème selon les niveaux du programme (R+2 au plus : collectif_r2 ; au-delà : collectif_r4) ; null si inconnus. */
export function typologieBareme(niveaux: number | null): 'collectif_r2' | 'collectif_r4' | null {
  if (niveaux === null || niveaux <= 0) return null;
  return niveaux <= 3 ? 'collectif_r2' : 'collectif_r4';
}

/** Niveaux du programme : M06 (lus, saisis, déclarés, programme), sinon enveloppe de M03 ; null si aucun. */
export function niveauxDuProgramme(livres: ReadonlyMap<string, { readonly donnees?: unknown }>): number | null {
  const m06 = obj(livres.get('M06')?.donnees), m03 = obj(livres.get('M03')?.donnees);
  return pos(m06.niveaux_lus) ?? pos(m06.niveaux_saisis) ?? pos(m06.niveaux_declares) ?? pos(m06.niveaux) ?? pos(m03.niveaux);
}

/**
 * MISSION-ECARTS-1 (point 3) — libellé de la ligne du barème dans la source du coût. Le barème (tableaux inchangés) n'a
 * PAS de ligne « collectif R+1 » : un programme de 1 ou 2 niveaux prend la ligne la plus proche, « collectif jusqu'à
 * R+2 », et la source le dit (constat du 18/12, Ascain : maquette et programme en R+1, bilan « collectif R+2 »).
 * Niveaux inconnus (appel d'avant) ou 3 niveaux et plus : libellé d'avant, identique.
 */
export function libelleLigneBareme(typologie: string, niveaux?: number | null): string {
  return typologie === 'collectif_r2' ? 'collectif R+2' : 'collectif R+4';
}
/** MISSION-ECARTS-1 (point 3) : précision ajoutée en fin de source pour 1 ou 2 niveaux ('' sinon : source d'avant). */
export function precisionLigneBareme(typologie: string, niveaux?: number | null): string {
  if (typologie !== 'collectif_r2' || typeof niveaux !== 'number' || niveaux < 1 || niveaux > 2) return '';
  const gabarit = niveaux === 1 ? 'plain-pied (1 niveau)' : 'R+1 (2 niveaux)';
  return ` — programme ${gabarit} : ligne « collectif jusqu’à R+2 », la plus proche, le barème n’ayant pas de ligne collectif R+1`;
}

/** Lecture sans confiance de la sortie de get_couts_construction (`data.stats.cout_m2_sdp_ht`). Pure. */
export function lireCoutBareme(sortie: { status?: string; data?: Obj } | null | undefined, typologie: string, niveaux?: number | null): CoutBareme | null {
  if (!sortie || sortie.status !== 'ok') return null;
  const d = obj(sortie.data);
  if (d.empty === true) return null;
  const st = obj(d.stats), calc = obj(st.calcul);
  const valeur = pos(st.cout_m2_sdp_ht);
  if (valeur === null || valeur < 500 || valeur > 10_000) return null;
  const zone = tx(calc.zone_abc, 4);
  const indexe = nb(calc.coefficient_indexation);
  const source = [
    `barème Mimmoza (get_couts_construction) : ${libelleLigneBareme(typologie, niveaux)}, gamme ${tx(st.gamme, 20) ?? 'standard'}`,
    zone ? `zone ${zone}` : 'zone ABC non appliquée',
    indexe !== null && indexe !== 1 ? `indexé ${tx(calc.indice, 10) ?? 'BT01'}` : null,
    'ordre de grandeur à confirmer par devis',
  ].filter(Boolean).join(', ') + precisionLigneBareme(typologie, niveaux);
  return { valeur: Math.round(valeur * 100) / 100, typologie, source };
}

/**
 * Préalable de M13 complété du coût au BARÈME (appel de get_couts_construction, même outil que le chat). Le préalable
 * d'origine passe d'abord (ses questions restent) ; appel en échec, niveaux inconnus : préalable d'origine tel quel.
 */
export function avecCoutBaremeM13(base: Prealable, appeler: AppelerOutil): Prealable {
  return async (c) => {
    const pre = await base(c);
    const niveaux = niveauxDuProgramme(c.livres as never);
    const typologie = typologieBareme(niveaux);
    if (!typologie) return pre;
    const m01 = obj(c.livres.get('M01')?.donnees);
    const insee = tx(m01.code_insee, 5);
    const sdp = pos(obj(c.livres.get('M06')?.donnees).sdp_m2);
    const sortie = await appeler('get_couts_construction', {
      typologie, gamme: 'standard', ...(insee ? { code_insee: insee } : {}), ...(tx(m01.commune, 80) ? { commune: tx(m01.commune, 80) } : {}), ...(sdp ? { surface_sdp: sdp } : {}),
    }).catch(() => null);
    const cout = lireCoutBareme(sortie as never, typologie, niveaux);
    return cout ? { ...(pre ?? {}), [CLE_COUT_BAREME]: cout } : pre;
  };
}

/** Coût au barème porté par le préalable de M13, ou null. */
export function coutBaremeDuPrealable(p: Readonly<Record<string, unknown>> | undefined): CoutBareme | null {
  const c = obj(p?.[CLE_COUT_BAREME]);
  const v = pos(c.valeur);
  return v !== null && typeof c.source === 'string' && typeof c.typologie === 'string' ? { valeur: v, typologie: c.typologie, source: c.source } : null;
}

// ── B4 : mixité non chiffrée dite en tête ───────────────────────────────────────────────────────────────────

/** Suffixe du titre du bilan quand la mixité sociale est citée sans part chiffrée lue. */
export const SUFFIXE_TITRE_MIXITE = ' — tous les logements au prix du libre (mixité sociale à vérifier)';
/** Premier avertissement du bilan (remplace la phrase rangée en bas de liste). */
export function avertissementMixiteEnTete(texteMixite: string): string {
  return `ATTENTION — mixité sociale ${texteMixite} : ce bilan compte TOUS les logements au prix du libre. Si le règlement impose une part de logements sociaux, le chiffre d’affaires et la marge sont SURESTIMÉS : indiquez la part (ex. « 60 % de LLS ») et le prix payé par le bailleur dans le chat pour recalculer.`;
}

// ── B7 : bâti existant ──────────────────────────────────────────────────────────────────────────────────────

/** Ligne de M01 quand la base cadastrale du bâti ne connaît pas la parcelle (au lieu de « non vérifié »). */
export const LIGNE_BATI_ABSENT_COHERENTE = '- Bâti existant : parcelle absente de la base cadastrale du bâti — les bâtiments sont relevés dans la BD TOPO de l’IGN par le module Urbanisme (voir « Terrain déjà bâti » plus bas, s’il y en a)';

// ── B8 : provenance de la marge cible ───────────────────────────────────────────────────────────────────────

/** Provenance de la marge cible, à côté de la charge foncière admissible. */
export function provenanceMargeCible(pct: number, source: string | null | undefined): string {
  const v = `${String(pct).replace('.', ',')} %`;
  return source === 'saisi'
    ? `Marge cible ${v} du CA HT : valeur donnée pour cette mission.`
    : `Marge cible ${v} du CA HT : valeur par défaut du moteur de bilan Mimmoza [H] (pas celle de la conversation) — donnez la vôtre dans le chat pour recalculer la charge foncière admissible.`;
}
