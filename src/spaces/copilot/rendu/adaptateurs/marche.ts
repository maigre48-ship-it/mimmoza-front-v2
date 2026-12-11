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
// BANQUE-007 : indicateur du neuf (VEFA) du type de référence et écart du prix de sortie au marché (code partagé, pur).
import {
  ecartPrixSortie, indicateurNeufDepuisEtude, referenceAncienDepuisEtude, type BasePrix, type EcartPrixSortie, type IndicateurNeuf, type ReferenceAncien,
  type ReferenceEcln,
} from '../../../../../supabase/functions/_shared/marche/prixNeuf.ts';
// BANQUE-MARCHE-RACCORD-1 : repère départemental du neuf (SDES, ECLN) du département de `perimetre.commune.insee` de
// l'étude et de son type de référence ; retenu par `ecartPrixSortie` seulement si le neuf DVF manque.
import { referenceEclnDepuisEtude } from '../../../../../supabase/functions/_shared/marche/ecln.ts';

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

/** BANQUE-007 : prix de sortie retenu au bilan (€/m²) et sa base ; base null = « base non précisée ». */
export interface PrixSortieMarche { readonly valeurEurM2: number | null; readonly base: BasePrix | null; readonly tauxTvaPct?: number | null }
export interface ConfrontationMarche { readonly neuf: IndicateurNeuf; readonly ancien: ReferenceAncien; readonly ecln: ReferenceEcln; readonly ecart: EcartPrixSortie | null }

/**
 * BANQUE-007 — confrontation au marché depuis la sortie `get_dvf_comparables` enrichie (champ `data.etude`) : indicateur
 * du neuf (VEFA, type de référence, règle de suffisance) et, si un prix de sortie est transmis, écart en %. Null sans
 * étude (ancienne forme de sortie : ni neuf ni type de référence). Pure.
 */
export function confrontationMarcheDepuisDvf(appel: AppelOutil, prixSortie: PrixSortieMarche | null = null): ConfrontationMarche | null {
  if (appel.name !== 'get_dvf_comparables' || appel.status === 'running') return null;
  const out = appel.output;
  if (!estObj(out) || out.status !== 'ok' || !estObj(out.data) || !estObj(out.data.etude)) return null;
  const neuf = indicateurNeufDepuisEtude(out.data.etude);
  const ancien = referenceAncienDepuisEtude(out.data.etude);
  const ecln = referenceEclnDepuisEtude(out.data.etude);
  const ecart = prixSortie ? ecartPrixSortie(prixSortie.valeurEurM2, prixSortie.base, { neuf, ancien, ecln }, { tauxTvaPct: prixSortie.tauxTvaPct ?? null }) : null;
  return { neuf, ancien, ecln, ecart };
}

/** Bornes du contrat UI-2 (`validerBloc`) pour les listes de textes du bloc. */
const MAX_LIGNES = 20, MAX_TEXTE = 400;
/** Ajoute des textes (en tête si `enTete` : l'écart du prix de sortie ne doit pas tomber au-delà de la 20e ligne). */
const ajouterTextes = (l: readonly string[] | undefined, ajouts: readonly string[], enTete = false): string[] => {
  const neufs = ajouts.filter((x) => !(l ?? []).includes(x)).map((x) => (x.length > MAX_TEXTE ? `${x.slice(0, MAX_TEXTE - 1)}…` : x));
  return (enTete ? [...neufs, ...(l ?? [])] : [...(l ?? []), ...neufs]).slice(0, MAX_LIGNES);
};

/**
 * `get_dvf_comparables` → étude de marché, ou null si rien d'exploitable.
 * BANQUE-007 : `o.prixSortie` (facultatif) ajoute l'écart du prix de sortie au marché aux avertissements ; le neuf du
 * type de référence absent alors qu'un autre type en a est dit dans les données manquantes.
 */
export function etudeMarcheDepuisDvf(appel: AppelOutil, zone?: string, o: { readonly prixSortie?: PrixSortieMarche | null } = {}): BlocEtudeMarche | null {
  if (appel.name !== 'get_dvf_comparables' || appel.status === 'running') return null;
  const out = appel.output;
  if (!estObj(out) || out.status !== 'ok' || !estObj(out.data)) return null;
  const d = out.data;
  const nomSource = txt(out.source, 80) ?? 'DVF';
  if (estObj(d.etude)) {
    const enrichi = blocDepuisEtude(d.etude, { ref: `${nomSource}:${appel.id}`, zone: zone ?? null });
    if (enrichi) {
      const c = confrontationMarcheDepuisDvf(appel, o.prixSortie ?? null)!;
      const neufAutreType = c.neuf.statut === 'absent' && !!c.neuf.autreType;
      const manques = neufAutreType ? ajouterTextes(enrichi.manques, [c.neuf.texte]) : null;
      const avertissements = c.ecart ? ajouterTextes(enrichi.avertissements, [c.ecart.texte], true) : null;
      return { ...enrichi, ...(manques ? { manques } : {}), ...(avertissements ? { avertissements } : {}) };
    }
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
