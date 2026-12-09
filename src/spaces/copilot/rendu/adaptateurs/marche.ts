// src/spaces/copilot/rendu/adaptateurs/marche.ts
// =============================================================================
// UI-2 — Sortie EXISTANTE de l'outil `get_dvf_comparables` → bloc `etude_marche`.
// Deux formes produites par copilot-chat (index.ts) :
//   · fonction dédiée `dvf-comparables-v1` (summarizeDvfDedicated) : data { summary, empty, stats, comparables } ;
//   · repli SmartScore (summarizeDvfFromSmartScore) : data { source, coverage, prix, count_total, comparables }.
// Zéro invention : un indicateur absent reste absent ; aucune transaction → null (la carte d'outil reste affichée).
// Confiance (règle documentée, pas une donnée) : ≥ 30 transactions « élevée », ≥ 10 « moyenne », sinon « faible ».
// =============================================================================
import type { BlocEtudeMarche, Chiffre, Comparable } from '../../../../../supabase/functions/_shared/conversation/blocs.ts';
import type { AppelOutil } from './bilan.ts';
// MARCHE-1 : sortie enrichie (champ `data.etude`, dvf-comparables-v1 ≥ 2.1.0) → bloc complet (neuf / ancien, carte…).
import { blocDepuisEtude } from '../../../../../supabase/functions/_shared/marche/blocEtudeMarche.ts';

const estObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const fini = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const txt = (v: unknown, max = 200): string | null => (typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : null);
const RE_DATE = /^\d{4}-\d{2}-\d{2}/;

export function confianceDepuisVolume(n: number | null): BlocEtudeMarche['confiance'] {
  if (n === null) return 'faible';
  return n >= 30 ? 'elevee' : n >= 10 ? 'moyenne' : 'faible';
}

function comparables(brut: unknown): Comparable[] {
  if (!Array.isArray(brut)) return [];
  return brut.filter(estObj).filter((c) => fini(c.price_m2) && c.price_m2 > 0).slice(0, 50).map((c) => ({
    date: typeof c.date === 'string' && RE_DATE.test(c.date) ? c.date.slice(0, 10) : null,
    prixM2: Math.round(c.price_m2 as number),
    surfaceM2: fini(c.surface_m2) ? c.surface_m2 : null,
    typeLocal: txt(c.type_local, 60),
    distanceM: fini(c.distance_m) ? Math.round(c.distance_m) : null,
    commune: txt(c.commune, 120),
    adresse: txt(c.adresse ?? c.address, 200),
  }));
}

/** `get_dvf_comparables` → étude de marché, ou null si rien d'exploitable. */
export function etudeMarcheDepuisDvf(appel: AppelOutil, zone?: string): BlocEtudeMarche | null {
  if (appel.name !== 'get_dvf_comparables' || appel.status === 'running') return null;
  const out = appel.output;
  if (!estObj(out) || out.status !== 'ok' || !estObj(out.data)) return null;
  const d = out.data;
  const nomSource = txt(out.source, 80) ?? 'DVF';
  if (estObj(d.etude)) {
    const enrichi = blocDepuisEtude(d.etude, { ref: `${nomSource}:${appel.id}`, zone: zone ?? null });
    if (enrichi) return enrichi;
  }
  if (d.empty === true) return null;
  const stats = estObj(d.stats) ? d.stats : estObj(d.prix) ? d.prix : null;
  const cle = estObj(d.stats) ? 'stats' : 'prix';
  const ref = (k: string) => `${nomSource}:${appel.id}#${cle}.${k}`;
  const ch = (v: number, k: string, unite: 'EUR_M2' | 'PCT' = 'EUR_M2'): Chiffre => ({ valeur: Math.round(v * 100) / 100, unite, source: 'calcule', ref: ref(k) });
  const comps = comparables(d.comparables);
  const n = stats && fini(stats.transactions_count) ? Math.round(stats.transactions_count) : fini(d.count_total) ? Math.round(d.count_total) : null;
  let prixM2: BlocEtudeMarche['prixM2'] = null;
  if (stats && fini(stats.price_median_eur_m2) && stats.price_median_eur_m2 > 0) prixM2 = { statistique: 'median', chiffre: ch(stats.price_median_eur_m2, 'price_median_eur_m2') };
  else if (stats && fini(stats.price_mean_eur_m2) && stats.price_mean_eur_m2 > 0) prixM2 = { statistique: 'moyen', chiffre: ch(stats.price_mean_eur_m2, 'price_mean_eur_m2') };
  if (!prixM2 && !comps.length) return null;
  const fourchette = stats && fini(stats.price_q1_eur_m2) && fini(stats.price_q3_eur_m2) && stats.price_q1_eur_m2 <= stats.price_q3_eur_m2
    ? { nature: 'q1_q3' as const, bas: ch(stats.price_q1_eur_m2, 'price_q1_eur_m2'), haut: ch(stats.price_q3_eur_m2, 'price_q3_eur_m2') }
    : null;
  const evolution = stats && fini(stats.evolution_pct) ? { chiffre: ch(stats.evolution_pct, 'evolution_pct', 'PCT'), periode: 'période analysée par la source' } : null;
  const dates = comps.map((c) => c.date).filter((x): x is string => !!x).sort();
  const derniere = dates.length ? dates[dates.length - 1] : null;
  return {
    type: 'etude_marche',
    titre: 'Étude de marché',
    ...(zone ? { zone: zone.slice(0, 120) } : {}),
    ...(txt(d.summary, 1000) ? { synthese: txt(d.summary, 1000)! } : {}),
    prixM2,
    transactions: n,
    ...(fourchette ? { fourchette } : {}),
    ...(evolution ? { evolution } : {}),
    ...(comps.length ? { comparables: comps } : {}),
    sources: [{ nom: `Demandes de valeurs foncières (DVF) — ${nomSource}`, date: derniere, ref: `${nomSource}:${appel.id}` }],
    confiance: confianceDepuisVolume(n ?? (comps.length || null)),
    resume: prixM2
      ? `Prix ${prixM2.statistique === 'median' ? 'médian' : 'moyen'} ${Math.round(prixM2.chiffre.valeur).toLocaleString('fr-FR')} €/m²${n !== null ? ` sur ${n} transactions` : ''} (DVF).`
      : `${comps.length} transactions comparables (DVF).`,
  };
}

/**
 * DVF-ANCRAGE-1 (production du 09/12) : « médiane … sur 311 ventes » en tête, « Transactions analysées 314 » dans le
 * tableau. `bloc.transactions` compte TOUTES les ventes retenues (ancien + neuf, tous types) ; la médiane porte sur
 * l'ancien du type de référence. Libellé EXACT du total, depuis les lignes de l'étude. Sans lignes (ancienne sortie) :
 * libellé d'avant. Pure.
 */
export function libelleVentesRetenues(bloc: Pick<BlocEtudeMarche, 'segments'>): string {
  const segs = bloc.segments ?? [];
  if (!segs.length) return 'Transactions analysées';
  const avec = (k: 'ancien' | 'neuf') => segs.some((s) => s.segment === k && s.transactions > 0);
  const segments = avec('ancien') && avec('neuf') ? 'ancien + neuf (VEFA)' : avec('neuf') ? 'neuf (VEFA)' : 'ancien';
  const types = (['Appartement', 'Maison'] as const).filter((t) => segs.some((s) => s.typeBien === t && s.transactions > 0))
    .map((t) => (t === 'Appartement' ? 'appartements' : 'maisons'));
  return `Ventes retenues — ${segments}${types.length ? `, ${types.join(' et ')}` : ''}`;
}
