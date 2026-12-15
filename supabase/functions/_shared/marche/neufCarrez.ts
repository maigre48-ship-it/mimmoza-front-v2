// supabase/functions/_shared/marche/neufCarrez.ts
// =============================================================================
// NEUF-CARREZ-1 (14/12/2026) — segment NEUF (VEFA) de l'étude de marché lu AUSSI par la surface Carrez des lots.
//
// Constat (MARCHE-MELANGES-5, décision 1) : la vue `dvf` lue par market-study-*-v1 ne donne un prix au m² que si la
// surface bâtie est déclarée (prix_m2 = valeur / surface_reelle_bati) et n'expose PAS les lots Carrez ; or DVF déclare
// souvent les VEFA sans local ni surface bâtie (immeuble non achevé), avec les lots de copropriété et leur surface
// Carrez. Mesure sur les fichiers geo-dvf réels 2024-2025 (rapport NEUF-CARREZ-1) : Bayonne 6 → 108 ventes neuves
// d'appartements, Lyon 3e 39 → 42, Ascain 0 → 0 (ses 2 VEFA n'ont ni surface bâtie ni Carrez).
//
// Interrupteur : COPILOT_ETUDE_MARCHE_NEUF_CARREZ=actif, EN PLUS de COPILOT_ETUDE_MARCHE_SEGMENTS=actif (éteint par
// défaut : segments_dvf strictement identique à avant). Sous-interrupteur parce que ce complément ajoute une lecture
// réseau (fichiers geo-dvf communaux, la même que get_dvf_comparables) à la fonction d'étude de marché.
// Allumé :
//   · lecture : celle de dvf-comparables-v1 (_shared/dvf/lectureCommuneGeoDvf.ts, déplacée telle quelle), commune
//     seulement (pas de repli départemental : on ne lit jamais le département entier), délai total borné ;
//   · règle de vente : celle de get_dvf_comparables (etudeMarche.ts › ventesDepuisLignes) : une vente par
//     id_mutation (lignes répétées fusionnées) ; surface bâtie déclarée, à défaut surface Carrez du lot UNIQUE de la
//     mutation ; plusieurs lots Carrez pour une valeur = vente groupée, écartée ; VEFA sans surface bâtie ni Carrez,
//     écartée ; VEFA lue par la Carrez sans type déclaré = appartement (lot de copropriété), sous 9 m² ou 1 500 €/m²
//     écartée. Aucune surface inventée ;
//   · le segment neuf ENTIER (appartements et maisons) vient alors de cette source, sur la même période (même date
//     de début que la vue) : jamais vue + geo-dvf additionnées (pas d'identifiant commun : une vente serait comptée
//     deux fois). L'ancien reste celui de la vue `dvf`. `neuf_source` dit combien de ventes viennent de chaque
//     base (surface bâtie / surface Carrez des lots) et `limites` le répète en clair ;
//   · lecture impossible (réseau, délai, millésime en échec, aucun millésime, périmètre départemental, période
//     élargie à tout l'historique) : segment neuf de la vue INCHANGÉ, `neuf_source.statut = 'non_applique'` + motif.
// Le Bilan (prixNeufEtude.ts) et le chat (etudeMarcheSegments.ts) lisent `parType.neuf` : rien d'autre à changer.
// =============================================================================
import { valeurInterrupteur } from '../config/interrupteurs.ts';
import { ventesDepuisLignes, type LigneDvf } from './etudeMarche.ts';
import { LIMITE_VEFA_SANS_SURFACE, stat, type SegmentsDvf, type StatSegmentDvf, type TypeLogementDvf } from './segmentsDvf.ts';
import { lireLignesGeoDvfCommune, type LectureCommuneGeoDvf } from '../dvf/lectureCommuneGeoDvf.ts';
import { INTERRUPTEUR_SEGMENTS_ETUDE_MARCHE } from './etudeMarcheSegments.ts';

export const INTERRUPTEUR_NEUF_CARREZ = 'COPILOT_ETUDE_MARCHE_NEUF_CARREZ';
export const VERSION_NEUF_CARREZ = 'neuf-carrez-1';
/** Délai total de la lecture geo-dvf (au-delà : segment neuf de la vue, dit). */
export const DELAI_NEUF_CARREZ_MS = 20000;
const TYPES: readonly TypeLogementDvf[] = ['Appartement', 'Maison'];

type Lire = (k: string) => string | undefined;
/** Allumé seulement si les DEUX interrupteurs valent « actif ». */
export function neufCarrezActif(lire: Lire): boolean {
  return valeurInterrupteur(lire, INTERRUPTEUR_SEGMENTS_ETUDE_MARCHE) === 'actif' && valeurInterrupteur(lire, INTERRUPTEUR_NEUF_CARREZ) === 'actif';
}

export interface BasesNeuf { readonly surface_bati: number; readonly carrez: number }
export type StatNeufCarrez = StatSegmentDvf & { readonly bases: BasesNeuf };

export interface NeufGeoDvf {
  readonly parType: Readonly<Record<TypeLogementDvf, StatNeufCarrez>>;
  readonly ventes: BasesNeuf & { readonly total: number };
  /** VEFA de la période écartées (une par mutation). */
  readonly exclusions: { readonly vente_groupee: number; readonly sans_surface: number; readonly hors_bornes: number };
  /** VEFA lues par la Carrez sans type déclaré (réputées appartements). */
  readonly typeNonDeclare: number;
}

/**
 * Lignes geo-dvf (une commune) → segment neuf par type, ventes datées à partir de `du` (inclus). Pure.
 * Règle de vente : celle de get_dvf_comparables (ventesDepuisLignes), sans filtre d'aberrants (comme segmentsDvf.ts).
 */
export function segmentNeufGeoDvf(lignes: readonly LigneDvf[], o: { du: string }): NeufGeoDvf {
  const lu = ventesDepuisLignes(lignes);
  const dansPeriode = (d: string | null) => !!d && d >= o.du;
  const neuf = lu.ventes.filter((v) => v.segment === 'neuf' && dansPeriode(v.date));
  const parType = Object.fromEntries(TYPES.map((t) => {
    const v = neuf.filter((x) => x.type === t);
    const carrez = v.filter((x) => x.sourceSurface === 'carrez').length;
    return [t, { ...stat(v.map((x) => x.prixM2), v.map((x) => x.date)), bases: { surface_bati: v.length - carrez, carrez } }];
  })) as unknown as NeufGeoDvf['parType'];
  const ec = lu.ecartees.filter((e) => e.segment === 'neuf' && dansPeriode(e.date));
  const carrez = neuf.filter((x) => x.sourceSurface === 'carrez').length;
  return {
    parType,
    ventes: { total: neuf.length, surface_bati: neuf.length - carrez, carrez },
    exclusions: {
      vente_groupee: ec.filter((e) => e.motif === 'vente_groupee').length,
      sans_surface: ec.filter((e) => e.motif === 'sans_surface_ou_prix').length,
      hors_bornes: ec.filter((e) => e.motif === 'hors_bornes').length,
    },
    typeNonDeclare: neuf.filter((x) => !x.typeDeclare).length,
  };
}

const pl = (n: number, s: string, p: string) => `${n} ${n > 1 ? p : s}`;

/** Phrase de `limites` quand le complément est appliqué (remplace LIMITE_VEFA_SANS_SURFACE, devenue fausse). */
export function limiteNeufCarrez(n: NeufGeoDvf, commune: string): string {
  const ex = n.exclusions;
  const ecartees = [
    ex.sans_surface ? pl(ex.sans_surface, 'VEFA sans surface bâtie ni Carrez déclarée', 'VEFA sans surface bâtie ni Carrez déclarées') : '',
    ex.vente_groupee ? pl(ex.vente_groupee, 'VEFA groupée (plusieurs lots pour une valeur)', 'VEFA groupées (plusieurs lots pour une valeur)') : '',
    ex.hors_bornes ? pl(ex.hors_bornes, 'VEFA hors bornes', 'VEFA hors bornes') : '',
  ].filter(Boolean);
  return `Neuf (VEFA) lu dans les DVF géolocalisées de la commune ${commune} (même lecture et même règle que get_dvf_comparables) : `
    + `${pl(n.ventes.total, 'vente', 'ventes')}, dont ${n.ventes.surface_bati} par la surface bâtie et ${n.ventes.carrez} par la surface Carrez des lots `
    + '(VEFA déclarée sans surface bâtie : surface Carrez du lot unique de la mutation'
    + `${n.typeNonDeclare ? `, type non déclaré réputé appartement pour ${pl(n.typeNonDeclare, 'vente', 'ventes')}` : ''}).`
    + `${ecartees.length ? ` Écartées : ${ecartees.join(', ')}.` : ''} L’ancien reste lu dans la vue DVF (surface bâtie).`;
}

export interface NeufSource {
  readonly version: typeof VERSION_NEUF_CARREZ;
  readonly statut: 'applique' | 'non_applique';
  readonly motif?: string;
  readonly source?: string;
  readonly commune?: string;
  readonly millesimes?: readonly number[];
  readonly periode_du?: string;
  readonly ventes?: NeufGeoDvf['ventes'];
  readonly parType?: Readonly<Record<TypeLogementDvf, BasesNeuf>>;
  readonly exclusions?: NeufGeoDvf['exclusions'];
}
export type SegmentsDvfAvecNeuf = SegmentsDvf & { readonly neuf_source: NeufSource };

const SOURCE_GEO = 'DVF géolocalisées (DGFiP, mise en forme Etalab — geo-dvf), fichiers communaux, Licence Ouverte 2.0';

/** Segments de la vue + complément neuf lu (ou motif de non-application). Pure. */
export function completerSegmentsNeuf(
  segments: SegmentsDvf,
  r: { neuf: NeufGeoDvf; commune: string; millesimes: readonly number[]; du: string } | { motif: string },
): SegmentsDvfAvecNeuf {
  if ('motif' in r) {
    return {
      ...segments,
      limites: [...segments.limites, `Complément du neuf par la surface Carrez des lots non appliqué : ${r.motif}. Le neuf reste celui de la vue DVF (surface bâtie seulement).`],
      neuf_source: { version: VERSION_NEUF_CARREZ, statut: 'non_applique', motif: r.motif },
    };
  }
  const n = r.neuf;
  const neuf = Object.fromEntries(TYPES.map((t) => [t, n.parType[t]])) as unknown as Record<TypeLogementDvf, StatSegmentDvf>;
  return {
    ...segments,
    parType: { ...segments.parType, neuf },
    limites: [limiteNeufCarrez(n, r.commune), ...segments.limites.filter((l) => l !== LIMITE_VEFA_SANS_SURFACE)],
    neuf_source: {
      version: VERSION_NEUF_CARREZ, statut: 'applique', source: SOURCE_GEO, commune: r.commune, millesimes: [...r.millesimes].sort(),
      periode_du: r.du, ventes: n.ventes,
      parType: Object.fromEntries(TYPES.map((t) => [t, n.parType[t].bases])) as unknown as Record<TypeLogementDvf, BasesNeuf>,
      exclusions: n.exclusions,
    },
  };
}

const RE_INSEE = /^(\d{2}|2A|2B)\d{3}$/;

/**
 * Point d'entrée des fonctions d'étude de marché. Interrupteur éteint → `segments` TELS QUELS (même référence).
 * Ne lève jamais. `lireLignes` : injectable (tests) ; défaut = lecture geo-dvf de dvf-comparables-v1.
 */
export async function segmentsAvecNeufCarrez(
  segments: SegmentsDvf | null,
  o: {
    lire: Lire; codeInsee: string | null; perimetreCommune: boolean; du: string | null; moisFenetre: number;
    lireLignes?: (insee: string, moisMin: number) => Promise<LectureCommuneGeoDvf>;
    delaiMs?: number;
  },
): Promise<SegmentsDvf | SegmentsDvfAvecNeuf | null> {
  if (!segments || !neufCarrezActif(o.lire)) return segments;
  const non = (motif: string) => completerSegmentsNeuf(segments, { motif });
  if (!o.perimetreCommune) return non('périmètre départemental (la lecture par la surface Carrez se fait commune par commune)');
  if (!o.du) return non('période élargie à tout l’historique (lecture limitée à la fenêtre de l’étude)');
  const insee = (o.codeInsee ?? '').trim().toUpperCase();
  if (!RE_INSEE.test(insee)) return non('code commune INSEE absent ou invalide');
  const lire = o.lireLignes ?? ((c: string, m: number) => lireLignesGeoDvfCommune(c, m));
  let minuterie: ReturnType<typeof setTimeout> | undefined;
  try {
    const delai = new Promise<never>((_, rej) => { minuterie = setTimeout(() => rej(new Error('délai dépassé')), o.delaiMs ?? DELAI_NEUF_CARREZ_MS); });
    const lu = await Promise.race([lire(insee, o.moisFenetre), delai]);
    if (lu.anneesEchouees.length) return non(`fichiers geo-dvf en échec (${lu.anneesEchouees.join(', ')})`);
    if (!lu.anneesLues.length) return non(`aucun fichier geo-dvf pour la commune ${insee}`);
    const anneeDu = Number(o.du.slice(0, 4));
    if (!lu.anneesLues.some((a) => a >= anneeDu)) return non(`aucun millésime geo-dvf lu sur la période (depuis ${o.du})`);
    return completerSegmentsNeuf(segments, { neuf: segmentNeufGeoDvf(lu.rows, { du: o.du }), commune: insee, millesimes: lu.anneesLues, du: o.du });
  } catch (e) {
    return non(`lecture geo-dvf impossible (${e instanceof Error ? e.message : String(e)})`);
  } finally {
    if (minuterie !== undefined) clearTimeout(minuterie);
  }
}
