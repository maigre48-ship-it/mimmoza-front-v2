// supabase/functions/_shared/marche/segmentsDvf.ts
// =============================================================================
// MARCHE-ETUDE-NEUF-1 (13/12/2026) — segments DVF de l'étude de marché (market-study-investisseur-v1).
//
// AVANT : la fonction calculait UNE médiane communale sur toutes les lignes de la vue `dvf` (neuf et ancien,
// appartements et maisons mêlés) ; à Ascain, 4 931 €/m² sur 128 ventes a servi de prix de sortie à un programme
// collectif neuf. Ce module PUR (aucun réseau, aucune horloge) sépare les lignes déjà lues en quatre segments :
// neuf (VEFA) / ancien × appartements / maisons, avec nombre de ventes, médiane, quartiles et période de chacun.
//   · sous SEUIL_VENTES_TYPE (10, le même que get_dvf_comparables) : statut « insuffisant », AUCUNE médiane ni
//     quartile publiés (pas de médiane indicative présentable comme un prix) ;
//   · la vue `dvf` (fichier DGFiP brut) n'a pas d'identifiant de mutation : une mutation est approchée par
//     (nature, date, valeur foncière, commune). Lignes identiques → doublons fusionnés ; plusieurs logements
//     distincts pour une même valeur → vente groupée, écartée (prix non ventilable). Approximation DITE ;
//   · la vue ne donne un prix au m² que si la surface bâtie est déclarée : les VEFA sans surface (fréquentes avant
//     achèvement) n'arrivent pas ici. Le neuf est donc sous-compté : DIT dans `limites` ; get_dvf_comparables les lit
//     par la surface Carrez.
// Ne dépend PAS du moteur etudeMarche.ts (taille des fonctions) : natures et seuil recopiés, vérifiés par un test.
// =============================================================================
import { DVF_PRIX_M2_MAX, DVF_PRIX_M2_MIN, quantileTrie } from '../dvf/stats.ts';
import { SEUIL_VENTES_TYPE } from './typeProjetDvf.ts';

export const VERSION_SEGMENTS_DVF = 'segments-dvf-1';
/** Mêmes libellés que NATURE_ANCIEN / NATURE_VEFA du moteur (etudeMarche.ts) — vérifié par segmentsDvf.test.ts. */
export const NATURE_ANCIEN_DVF = 'Vente';
export const NATURE_VEFA_DVF = "Vente en l'état futur d'achèvement";

export type SegmentDvf = 'neuf' | 'ancien';
export type TypeLogementDvf = 'Appartement' | 'Maison';
const SEGMENTS: readonly SegmentDvf[] = ['neuf', 'ancien'];
const TYPES: readonly TypeLogementDvf[] = ['Appartement', 'Maison'];

export interface StatSegmentDvf {
  readonly transactions: number;
  readonly statut: 'ok' | 'insuffisant';
  /** Null sous le seuil : jamais de médiane indicative. */
  readonly mediane: number | null;
  readonly fourchette: { readonly nature: 'q1_q3'; readonly bas: number; readonly haut: number } | null;
  /** Dates de la vente la plus ancienne / la plus récente du segment (null sans vente). */
  readonly du: string | null;
  readonly au: string | null;
}

export interface SegmentsDvf {
  readonly version: typeof VERSION_SEGMENTS_DVF;
  readonly seuil: number;
  readonly perimetre: { readonly libelle: string | null };
  readonly periode: { readonly libelle: string | null; readonly du: string | null; readonly au: string | null };
  /** Même forme que l'étude compacte de get_dvf_comparables (parType.{neuf,ancien}.{Appartement,Maison}). */
  readonly parType: Readonly<Record<SegmentDvf, Readonly<Record<TypeLogementDvf, StatSegmentDvf>>>>;
  readonly exclusions: {
    readonly nature_non_retenue: number; readonly hors_type: number; readonly vente_groupee: number;
    readonly doublons_lignes: number; readonly sans_prix: number;
    /** Lignes (distinctes) des ventes groupées écartées. */
    readonly lignes_ventes_groupees: number;
  };
  readonly limites: readonly string[];
}

type Ligne = Readonly<Record<string, unknown>>;
const texte = (v: unknown): string => (typeof v === 'string' ? v.trim() : v == null ? '' : String(v).trim());
const nombre = (v: unknown): number | null => {
  const n = typeof v === 'number' ? v : typeof v === 'string' && v.trim() ? Number(v.replace(',', '.')) : NaN;
  return Number.isFinite(n) ? n : null;
};
const jour = (v: unknown): string | null => { const t = texte(v); return /^\d{4}-\d{2}-\d{2}/.test(t) ? t.slice(0, 10) : null; };

export const LIMITE_VEFA_SANS_SURFACE =
  'Les ventes en VEFA déclarées sans surface bâtie (fréquentes avant achèvement) n’ont pas de prix au m² dans cette source : '
  + 'le neuf peut y être sous-compté. get_dvf_comparables les lit par la surface Carrez.';
export const LIMITE_MUTATION_APPROCHEE =
  'Cette source n’a pas d’identifiant de mutation : une vente est reconnue par sa nature, sa date, sa valeur foncière et sa '
  + 'commune (doublons fusionnés, ventes groupées écartées).';

/** Statistiques d'un segment (seuil, quartiles, période). NEUF-CARREZ-1 : exportée pour le complément neuf (neufCarrez.ts). */
export function stat(prix: number[], dates: string[]): StatSegmentDvf {
  const n = prix.length;
  const triees = [...prix].sort((a, b) => a - b);
  const ds = [...dates].sort();
  const base = { transactions: n, du: ds[0] ?? null, au: ds[ds.length - 1] ?? null };
  if (n < SEUIL_VENTES_TYPE) return { ...base, statut: 'insuffisant', mediane: null, fourchette: null };
  const r = (x: number | null) => (x === null ? null : Math.round(x));
  const q1 = r(quantileTrie(triees, 0.25)), med = r(quantileTrie(triees, 0.5)), q3 = r(quantileTrie(triees, 0.75));
  return { ...base, statut: 'ok', mediane: med, fourchette: q1 !== null && q3 !== null ? { nature: 'q1_q3', bas: q1, haut: q3 } : null };
}

/**
 * Lignes de la vue `dvf` (colonnes date_mutation, nature_mutation, valeur_fonciere, surface_reelle_bati, type_local,
 * commune, prix_m2) → quatre segments. Null si AUCUNE ligne ne porte `nature_mutation` (colonne non lue : rien n'est
 * deviné). Pure.
 */
export function segmenterVentesDvf(
  lignes: readonly Ligne[],
  o: { perimetreLibelle?: string | null; periodeLibelle?: string | null } = {},
): SegmentsDvf | null {
  if (!lignes.some((l) => texte(l.nature_mutation))) return null;
  const ex = { nature_non_retenue: 0, hors_type: 0, vente_groupee: 0, doublons_lignes: 0, sans_prix: 0, lignes_ventes_groupees: 0 };
  // Regroupement par mutation approchée : nature | date | valeur | commune.
  const groupes = new Map<string, { seg: SegmentDvf; date: string | null; locaux: Map<string, { type: TypeLogementDvf; prix: number }> ; lignes: number }>();
  for (const l of lignes) {
    const nature = texte(l.nature_mutation);
    const seg: SegmentDvf | null = nature === NATURE_ANCIEN_DVF ? 'ancien' : nature === NATURE_VEFA_DVF ? 'neuf' : null;
    if (!seg) { ex.nature_non_retenue++; continue; }
    const type = TYPES.find((t) => t === texte(l.type_local));
    if (!type) { ex.hors_type++; continue; }
    const prix = nombre(l.prix_m2);
    if (prix === null || prix < DVF_PRIX_M2_MIN || prix > DVF_PRIX_M2_MAX) { ex.sans_prix++; continue; }
    const date = jour(l.date_mutation);
    const cle = [nature, date ?? '', texte(l.valeur_fonciere), texte(l.commune)].join('|');
    const g = groupes.get(cle) ?? { seg, date, locaux: new Map(), lignes: 0 };
    g.lignes++;
    g.locaux.set(`${type}|${texte(l.surface_reelle_bati)}`, { type, prix });
    groupes.set(cle, g);
  }
  const acc: Record<SegmentDvf, Record<TypeLogementDvf, { prix: number[]; dates: string[] }>> = {
    neuf: { Appartement: { prix: [], dates: [] }, Maison: { prix: [], dates: [] } },
    ancien: { Appartement: { prix: [], dates: [] }, Maison: { prix: [], dates: [] } },
  };
  let du: string | null = null, au: string | null = null;
  for (const g of groupes.values()) {
    ex.doublons_lignes += g.lignes - g.locaux.size;
    if (g.locaux.size > 1) { ex.vente_groupee++; ex.lignes_ventes_groupees += g.locaux.size; continue; }
    const [local] = [...g.locaux.values()];
    acc[g.seg][local.type].prix.push(local.prix);
    if (g.date) {
      acc[g.seg][local.type].dates.push(g.date);
      if (!du || g.date < du) du = g.date;
      if (!au || g.date > au) au = g.date;
    }
  }
  const parType = Object.fromEntries(SEGMENTS.map((s) => [s, Object.fromEntries(TYPES.map((t) => [t, stat(acc[s][t].prix, acc[s][t].dates)]))])) as SegmentsDvf['parType'];
  return {
    version: VERSION_SEGMENTS_DVF, seuil: SEUIL_VENTES_TYPE,
    perimetre: { libelle: o.perimetreLibelle ?? null },
    periode: { libelle: o.periodeLibelle ?? null, du, au },
    parType, exclusions: ex,
    limites: [LIMITE_VEFA_SANS_SURFACE, LIMITE_MUTATION_APPROCHEE],
  };
}
