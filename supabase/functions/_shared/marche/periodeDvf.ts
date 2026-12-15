// supabase/functions/_shared/marche/periodeDvf.ts — MARCHE-PERIODE-1 (14/12/2026)
// =============================================================
// Constat (essai du 14/12, Ascain) : l'étude de marché donnait 128 ventes et une médiane de 4 931 €/m², mais PAS la
// période des ventes : le chat répondait « Période exacte : non fournie dans la sortie tronquée ». La base disait
// pourtant du 15/01/2025 au 26/06/2026. Le libellé « 24 derniers mois » ne suffit pas : la base DVF s'arrête au
// 30/06/2026, les six derniers mois de la fenêtre sont vides.
// Correctif : un champ COURT `periode_couverte`, placé EN TÊTE du bloc DVF des deux études de marché (et relayé en
// tête du résumé de copilot-chat), pour qu'aucune troncature ne le coupe :
//   · du / au = date de la première et de la dernière vente RETENUES (celles qui portent la médiane) ;
//   · à défaut (aucune vente), la date de fraîcheur de la base (public.dvf_date_max()).
// Interrupteur serveur COPILOT_ETUDE_MARCHE_PERIODE=actif (lu à l'appel) ; éteint : sorties strictement identiques.
// Module PUR, sauf lireDvfDateMax (un appel RPC, jamais bloquant : null en cas d'échec).
// =============================================================

import { valeurInterrupteur } from "../config/interrupteurs.ts";
export const INTERRUPTEUR_PERIODE_DVF = 'COPILOT_ETUDE_MARCHE_PERIODE';

export function periodeDvfActive(lire: (k: string) => string | undefined): boolean {
  return valeurInterrupteur(lire, INTERRUPTEUR_PERIODE_DVF) === 'actif';
}

export interface PeriodeCouverteDvf {
  /** Libellé autonome, prêt à citer (dates au format français). */
  libelle: string;
  du: string | null;
  au: string | null;
  /** Date de la dernière vente présente dans la base DVF (fraîcheur), si connue. */
  base_a_jour_au: string | null;
  source: 'ventes_retenues' | 'base_dvf' | 'indisponible';
}

const ISO = /^\d{4}-\d{2}-\d{2}/;

/** 'AAAA-MM-JJ' depuis une date DVF (texte ISO ou Date), sinon null. */
function jour(v: unknown): string | null {
  const s = typeof v === 'string' ? v : v instanceof Date && !Number.isNaN(v.getTime()) ? v.toISOString() : null;
  return s && ISO.test(s) ? s.slice(0, 10) : null;
}

const fr = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`;

/** Période couverte par les ventes retenues ; à défaut, fraîcheur de la base. Ne lève jamais. */
export function periodeCouverteDvf(
  ventes: ReadonlyArray<{ date_mutation?: unknown } | null | undefined> | null | undefined,
  o: { baseDateMax?: unknown; fenetreLabel?: string | null } = {},
): PeriodeCouverteDvf {
  let du: string | null = null;
  let au: string | null = null;
  for (const v of ventes ?? []) {
    const d = jour(v?.date_mutation);
    if (!d) continue;
    if (du === null || d < du) du = d;
    if (au === null || d > au) au = d;
  }
  const base = jour(o.baseDateMax);
  const precisions = [o.fenetreLabel ? `fenêtre : ${o.fenetreLabel}` : null, base ? `base DVF à jour au ${fr(base)}` : null]
    .filter((x): x is string => !!x).join(' ; ');
  if (du && au) {
    return {
      libelle: `ventes DVF du ${fr(du)} au ${fr(au)}${precisions ? ` (${precisions})` : ''}`,
      du, au, base_a_jour_au: base, source: 'ventes_retenues',
    };
  }
  if (base) {
    return { libelle: `aucune vente retenue ; base DVF à jour au ${fr(base)}`, du: null, au: null, base_a_jour_au: base, source: 'base_dvf' };
  }
  return { libelle: 'période non disponible', du: null, au: null, base_a_jour_au: null, source: 'indisponible' };
}

/** public.dvf_date_max() → 'AAAA-MM-JJ', ou null (RPC absente, en erreur ou illisible). Ne lève jamais. */
export async function lireDvfDateMax(
  // deno-lint-ignore no-explicit-any
  client: { rpc?: (nom: string, params?: any) => PromiseLike<{ data: unknown; error: unknown }> } | null | undefined,
): Promise<string | null> {
  try {
    const r = await client?.rpc?.('dvf_date_max');
    if (!r || r.error) return null;
    return jour(r.data);
  } catch {
    return null;
  }
}
