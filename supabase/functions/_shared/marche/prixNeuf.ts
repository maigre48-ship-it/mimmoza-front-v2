// supabase/functions/_shared/marche/prixNeuf.ts
// =============================================================================
// BANQUE-007 (08/12/2026) — INDICATEUR « NEUF (VEFA) » et ÉCART DU PRIX DE SORTIE au marché.
//
// Un banquier confronte d'abord le prix de sortie retenu au bilan au prix du NEUF. Ce module, PUR (aucun réseau, aucune
// horloge, aucune base), lit une étude de marché DVF déjà calculée (etudeMarche.ts) — ou le bloc `etude_marche` qui en
// est tiré — et en sort :
//   · `indicateurNeuf…` : la médiane du neuf (ventes en VEFA de DVF) du TYPE DE RÉFÉRENCE de l'étude, datée, avec le
//     nombre de ventes et la règle de suffisance ; en dessous du minimum : « échantillon insuffisant », AUCUNE valeur ;
//   · `ecartPrixSortie` : l'écart en % entre le prix de sortie retenu et la référence (neuf si disponible, sinon ancien,
//     en le disant), en respectant la base TTC / HT (aucune conversion implicite).
//
// Zéro invention : rien n'est estimé. Le neuf n'est JAMAIS déduit de l'ancien ; un autre type de bien (appartements
// pour un projet de maisons) n'est jamais substitué au type de référence.
//
// Base des prix DVF : la valeur foncière « correspond à tout ce qui est taxable, soit le prix net vendeur et inclut la
// TVA ; ce prix n'inclut ni les frais de notaire ni la vente des biens meubles » (Cerema, documentation DVF+ / DV3F,
// https://doc-datafoncier.cerema.fr/doc/export/14, consultée le 08/12/2026). Les prix DVF au m² sont donc TTC (TVA
// comprise quand la vente y est soumise, ce qui est le cas des VEFA), hors frais d'acquisition.
// =============================================================================
// Pas d'import du moteur (etudeMarche.ts) : ce module peut entrer dans le graphe du chat sans l'alourdir (comme
// blocEtudeMarche.ts). Les deux seuils ci-dessous RECOPIENT ceux du moteur ; un test vérifie qu'ils restent égaux.

/**
 * Nombre minimal de ventes en VEFA pour publier une valeur du neuf. RÉUTILISE le minimum déjà codé pour toute médiane
 * de l'étude de marché (`SEUILS.mediane` = 5, etudeMarche.ts, MARCHE-1) : le moteur ne publie aucune médiane en
 * dessous ; l'indicateur neuf suit la même règle, sans seuil nouveau.
 */
export const MIN_VENTES_NEUF = 5;
/** En dessous de ce nombre de ventes (`SEUILS.robuste` = 10 du moteur), la valeur publiée est dite « indicative ». */
export const VENTES_NEUF_ROBUSTE = 10;

export type TypeBienNeuf = 'Appartement' | 'Maison';
export type BasePrix = 'TTC' | 'HT';
export type StatutNeuf = 'disponible' | 'echantillon_insuffisant' | 'absent' | 'non_lisible';

export const SOURCE_BASE_DVF = 'Cerema, documentation DVF+ (valeur foncière : prix net vendeur, TVA incluse, hors frais de notaire), https://doc-datafoncier.cerema.fr/doc/export/14, consultée le 08/12/2026';

export interface IndicateurNeuf {
  readonly statut: StatutNeuf;
  /** Type de bien mesuré : le type de référence de l'étude (type du projet, sinon le plus vendu dans l'ancien). */
  readonly type: TypeBienNeuf | null;
  /** Médiane du prix au m² du neuf (€/m², TTC) ; null sauf statut « disponible ». */
  readonly valeurEurM2: number | null;
  readonly statistique: 'mediane';
  readonly base: 'TTC';
  /** Ventes en VEFA exploitables du type de référence sur le périmètre lu (élargi le cas échéant). */
  readonly ventes: number;
  readonly minimumVentes: number;
  /** Vrai si la valeur repose sur moins de VENTES_NEUF_ROBUSTE ventes. */
  readonly indicatif: boolean;
  readonly fourchette: { readonly nature: 'q1_q3' | 'min_max'; readonly bas: number; readonly haut: number } | null;
  /** Périmètre de la valeur : celui de l'étude, ou le périmètre ÉLARGI proposé par le moteur (dit dans `elargi`). */
  readonly perimetre: string | null;
  readonly elargi: boolean;
  /** Date de la vente la plus récente des données DVF lues (« données jusqu'au »). */
  readonly donneesJusquau: string | null;
  /** Ventes lues par la surface Carrez du lot (DVF ne déclare pas la surface bâtie d'un logement non achevé). */
  readonly surfaceCarrez: number | null;
  /** Neuf de l'AUTRE type (information seulement, jamais substitué) : ventes et médiane publiée. */
  readonly autreType: { readonly type: TypeBienNeuf; readonly ventes: number; readonly valeurEurM2: number | null } | null;
  readonly source: string;
  readonly texte: string;
}

export interface ReferenceAncien {
  readonly type: TypeBienNeuf | null;
  readonly valeurEurM2: number | null;
  readonly ventes: number;
  readonly perimetre: string | null;
  readonly donneesJusquau: string | null;
}

type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj => (v && typeof v === 'object' && !Array.isArray(v) ? v as Obj : {});
const nb = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const tx = (v: unknown, max = 300): string | null => (typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : null);
const dateIso = (v: unknown): string | null => { const t = tx(v, 40); return t && /^\d{4}-\d{2}-\d{2}/.test(t) ? t.slice(0, 10) : null; };
const typeBien = (v: unknown): TypeBienNeuf | null => (v === 'Appartement' || v === 'Maison' ? v : null);
const PLURIEL: Readonly<Record<TypeBienNeuf, string>> = { Appartement: 'appartements', Maison: 'maisons' };
const AUTRE: Readonly<Record<TypeBienNeuf, TypeBienNeuf>> = { Appartement: 'Maison', Maison: 'Appartement' };
/** Milliers séparés par une espace simple (lisible dans un PDF à police standard). */
const grouper = (n: number): string => { const s = Math.round(Math.abs(n)).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ' '); return (n < 0 ? '-' : '') + s; };
const eurM2 = (n: number) => `${grouper(n)} €/m²`;
const dateFr = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`;
const pctFr = (n: number) => `${n > 0 ? '+' : ''}${String(n).replace('.', ',')} %`;
const fourchetteDe = (v: unknown): IndicateurNeuf['fourchette'] => {
  const f = obj(v), bas = nb(f.bas), haut = nb(f.haut);
  return (f.nature === 'q1_q3' || f.nature === 'min_max') && bas !== null && haut !== null && bas <= haut ? { nature: f.nature, bas, haut } : null;
};

interface Mesure { readonly ventes: number; readonly mediane: number | null; readonly fourchette: IndicateurNeuf['fourchette']; readonly surfaceCarrez: number | null }

/** Règle de suffisance et texte, communes aux deux lectures (étude, bloc). Pure. */
function qualifier(type: TypeBienNeuf | null, m: Mesure, perimetre: string | null, elargi: boolean, donneesJusquau: string | null, autre: IndicateurNeuf['autreType']): IndicateurNeuf {
  const base = { type, statistique: 'mediane' as const, base: 'TTC' as const, minimumVentes: MIN_VENTES_NEUF, perimetre, elargi, donneesJusquau, surfaceCarrez: m.surfaceCarrez, autreType: autre, source: 'DVF (DGFiP), ventes en l’état futur d’achèvement' };
  const lib = type ? `Neuf (VEFA), ${PLURIEL[type]}` : 'Neuf (VEFA)';
  const date = donneesJusquau ? `données DVF jusqu’au ${dateFr(donneesJusquau)}` : 'date des données non précisée';
  const ou = `${perimetre ? ` sur ${perimetre}` : ''}${elargi ? ' (périmètre élargi)' : ''}`;
  const autreTexte = autre && autre.ventes > 0
    ? ` Pour information, neuf des ${PLURIEL[autre.type]} : ${autre.ventes} vente(s)${autre.valeurEurM2 !== null ? `, médiane ${eurM2(autre.valeurEurM2)}` : ''} — autre type de bien, non retenu comme référence.`
    : '';
  if (!type) {
    return { ...base, statut: 'non_lisible', valeurEurM2: null, ventes: 0, indicatif: false, fourchette: null, texte: 'Neuf (VEFA) : étude de marché illisible (type de référence absent) — non disponible.' };
  }
  if (m.ventes <= 0) {
    return { ...base, statut: 'absent', valeurEurM2: null, ventes: 0, indicatif: false, fourchette: null,
      texte: `${lib} : aucune vente en VEFA exploitable dans DVF${ou} (${date}) — non disponible, non estimé.${autreTexte}` };
  }
  if (m.ventes < MIN_VENTES_NEUF || m.mediane === null) {
    return { ...base, statut: 'echantillon_insuffisant', valeurEurM2: null, ventes: m.ventes, indicatif: false, fourchette: null,
      texte: `${lib} : échantillon insuffisant — ${m.ventes} vente(s) en VEFA${ou}, minimum ${MIN_VENTES_NEUF} : aucune valeur publiée (${date}).${autreTexte}` };
  }
  const indicatif = m.ventes < VENTES_NEUF_ROBUSTE;
  const carrez = m.surfaceCarrez ? `, dont ${m.surfaceCarrez} lue(s) par la surface Carrez du lot` : '';
  return { ...base, statut: 'disponible', valeurEurM2: Math.round(m.mediane), ventes: m.ventes, indicatif, fourchette: m.fourchette,
    texte: `${lib} : médiane ${eurM2(m.mediane)} TTC sur ${m.ventes} ventes${carrez}${ou}${indicatif ? ` (indicatif : moins de ${VENTES_NEUF_ROBUSTE} ventes)` : ''} — ${date}.${autreTexte}` };
}

/**
 * Indicateur neuf depuis une ÉTUDE (sortie complète de `etudeDepuisVentes`, ou version compacte `etudePourChat`). Pure.
 * Si le périmètre retenu compte moins de MIN_VENTES_NEUF ventes neuves du type de référence et que le moteur a PROPOSÉ
 * un périmètre élargi qui en publie la médiane, la valeur élargie est retenue et déclarée comme telle.
 */
export function indicateurNeufDepuisEtude(brut: unknown): IndicateurNeuf {
  const e = obj(brut);
  const type = typeBien(obj(e.reference).type);
  const perim = obj(e.perimetre);
  const jusquau = dateIso(obj(Array.isArray(e.sources) ? e.sources[0] : null).donneesJusquau) ?? dateIso(perim.jusquau);
  const neufs = obj(obj(e.parType).neuf);
  const lire = (s: Obj): Mesure => ({ ventes: Math.max(0, Math.round(nb(s.transactions) ?? 0)), mediane: nb(s.mediane), fourchette: fourchetteDe(s.fourchette), surfaceCarrez: nb(s.surfaceCarrez) });
  const autreDe = (t: TypeBienNeuf | null): IndicateurNeuf['autreType'] => {
    if (!t) return null;
    const s = obj(neufs[AUTRE[t]]), v = Math.max(0, Math.round(nb(s.transactions) ?? 0));
    return v > 0 ? { type: AUTRE[t], ventes: v, valeurEurM2: v >= MIN_VENTES_NEUF ? nb(s.mediane) : null } : null;
  };
  if (!type) return qualifier(null, { ventes: 0, mediane: null, fourchette: null, surfaceCarrez: null }, null, false, jusquau, null);
  const s = obj(neufs[type]);
  const m = lire(s);
  const perimetre = tx(perim.libelle, 200);
  if (m.ventes < MIN_VENTES_NEUF) {
    // Étude complète : `elargi` { perimetre, stats } ; étude compacte : `elargissementPropose` { perimetre, transactions, mediane }.
    const el = obj(s.elargi), es = obj(el.stats), ep = obj(s.elargissementPropose);
    const cand = Object.keys(el).length ? { perimetre: tx(el.perimetre, 200), stats: es } : Object.keys(ep).length ? { perimetre: tx(ep.perimetre, 200), stats: ep } : null;
    if (cand && nb(cand.stats.mediane) !== null && (nb(cand.stats.transactions) ?? 0) >= MIN_VENTES_NEUF) {
      return qualifier(type, { ...lire(cand.stats), surfaceCarrez: null }, cand.perimetre, true, jusquau, autreDe(type));
    }
  }
  return qualifier(type, m, perimetre, false, jusquau, autreDe(type));
}

/**
 * Indicateur neuf depuis un BLOC `etude_marche` (contrat UI-2) : ligne `segments` du neuf DU TYPE DE RÉFÉRENCE. Le bloc
 * ne porte pas le détail d'un élargissement proposé (il est dans ses avertissements) : seul le périmètre retenu est lu.
 * Pure.
 */
export function indicateurNeufDepuisBloc(brut: unknown): IndicateurNeuf {
  const b = obj(brut);
  const type = typeBien(b.typeReference);
  const segs = (Array.isArray(b.segments) ? b.segments : []).map(obj);
  const jusquau = dateIso(obj(Array.isArray(b.sources) ? b.sources[0] : null).date);
  const ligne = (t: TypeBienNeuf) => segs.find((s) => s.segment === 'neuf' && s.typeBien === t) ?? null;
  const lire = (s: Obj | null): Mesure => {
    if (!s) return { ventes: 0, mediane: null, fourchette: null, surfaceCarrez: null };
    const f = obj(s.fourchette);
    const four = (f.nature === 'q1_q3' || f.nature === 'min_max') ? fourchetteDe({ nature: f.nature, bas: nb(obj(f.bas).valeur), haut: nb(obj(f.haut).valeur) }) : null;
    return { ventes: Math.max(0, Math.round(nb(s.transactions) ?? 0)), mediane: nb(obj(s.mediane).valeur), fourchette: four, surfaceCarrez: null };
  };
  if (!type) return qualifier(null, lire(null), null, false, jusquau, null);
  const autre = lire(ligne(AUTRE[type]));
  const autreType = autre.ventes > 0 ? { type: AUTRE[type], ventes: autre.ventes, valeurEurM2: autre.ventes >= MIN_VENTES_NEUF ? autre.mediane : null } : null;
  return qualifier(type, lire(ligne(type)), tx(b.perimetre, 200), false, jusquau, autreType);
}

/** Référence de l'ancien (type de référence) depuis une étude complète ou compacte. Pure. */
export function referenceAncienDepuisEtude(brut: unknown): ReferenceAncien {
  const e = obj(brut);
  const type = typeBien(obj(e.reference).type);
  const s = type ? obj(obj(obj(e.parType).ancien)[type]) : {};
  const ventes = Math.max(0, Math.round(nb(s.transactions) ?? 0));
  return {
    type, ventes, valeurEurM2: ventes >= MIN_VENTES_NEUF ? nb(s.mediane) : null, perimetre: tx(obj(e.perimetre).libelle, 200),
    donneesJusquau: dateIso(obj(Array.isArray(e.sources) ? e.sources[0] : null).donneesJusquau) ?? dateIso(obj(e.perimetre).jusquau),
  };
}

/** Référence de l'ancien depuis un bloc `etude_marche` (prix principal = médiane de l'ancien du type de référence). Pure. */
export function referenceAncienDepuisBloc(brut: unknown): ReferenceAncien {
  const b = obj(brut);
  const type = typeBien(b.typeReference);
  const segs = (Array.isArray(b.segments) ? b.segments : []).map(obj);
  const ligne = segs.find((s) => s.segment === 'ancien' && (type ? s.typeBien === type : !s.typeBien));
  const prix = obj(b.prixM2);
  const valeur = prix.statistique === 'median' ? nb(obj(prix.chiffre).valeur) : null;
  return {
    type, valeurEurM2: valeur, ventes: Math.max(0, Math.round(nb(ligne?.transactions) ?? 0)), perimetre: tx(b.perimetre, 200),
    donneesJusquau: dateIso(obj(prix.chiffre).date) ?? dateIso(obj(Array.isArray(b.sources) ? b.sources[0] : null).date),
  };
}

/* ───────────────────────── Écart du prix de sortie ───────────────────────── */

export type StatutEcart = 'calcule' | 'bases_differentes' | 'sans_reference' | 'prix_absent';

export interface EcartPrixSortie {
  readonly statut: StatutEcart;
  /** (prix retenu − référence) / référence × 100, une décimale ; null si non calculé. */
  readonly ecartPct: number | null;
  readonly sens: 'au_dessus' | 'en_dessous' | 'egal' | null;
  /** Référence utilisée : le neuf s'il est disponible, sinon l'ancien (dit dans `texte`). */
  readonly referenceUtilisee: 'neuf' | 'ancien' | null;
  readonly valeurReferenceEurM2: number | null;
  readonly prixRetenuEurM2: number | null;
  /** Base du prix retenu telle que fournie ; null = « base non précisée ». */
  readonly baseRetenue: BasePrix | null;
  /** Base des prix DVF : TTC (valeur foncière TVA incluse, hors frais de notaire). */
  readonly baseReference: 'TTC';
  /** Conversion HT → TTC faite À LA DEMANDE (taux transmis explicitement), jamais implicite. */
  readonly conversion: { readonly tauxTvaPct: number; readonly prixRetenuTtcEurM2: number } | null;
  readonly donneesJusquau: string | null;
  readonly texte: string;
  /** Limites de la comparaison (surfaces, échantillon), à reproduire avec l'écart. */
  readonly limites: readonly string[];
}

export interface ReferencesMarche {
  readonly neuf?: IndicateurNeuf | null;
  readonly ancien?: ReferenceAncien | null;
}

const lireBase = (v: unknown): BasePrix | null => {
  const t = typeof v === 'string' ? v.trim().toUpperCase() : '';
  return t === 'TTC' ? 'TTC' : t === 'HT' ? 'HT' : null;
};

/**
 * Écart en % entre le prix de sortie retenu au bilan (€/m²) et la référence de marché. Pure.
 *   · référence : le neuf (VEFA) s'il est « disponible », sinon la médiane de l'ancien (dit dans le texte) ; aucune →
 *     « sans_reference » ;
 *   · base : les prix DVF sont TTC. Prix retenu TTC → comparé tel quel. Prix retenu HT → NON comparé (« bases_differentes »),
 *     sauf si `options.tauxTvaPct` est transmis : la conversion est alors faite et écrite. Base inconnue → l'écart est
 *     calculé tel quel et marqué « base non précisée » (aucune conversion implicite).
 */
export function ecartPrixSortie(prixRetenu: number | null | undefined, base: BasePrix | string | null | undefined, reference: ReferencesMarche, options: { readonly tauxTvaPct?: number | null } = {}): EcartPrixSortie {
  const baseRetenue = lireBase(base);
  const neuf = reference.neuf ?? null, ancien = reference.ancien ?? null;
  const prix = typeof prixRetenu === 'number' && Number.isFinite(prixRetenu) && prixRetenu > 0 ? prixRetenu : null;
  const neufOk = neuf && neuf.statut === 'disponible' && neuf.valeurEurM2 !== null && neuf.valeurEurM2 > 0;
  const ancienOk = ancien && ancien.valeurEurM2 !== null && ancien.valeurEurM2 > 0;
  const ref: { k: 'neuf' | 'ancien'; v: number; date: string | null; ventes: number; type: TypeBienNeuf | null; perimetre: string | null; indicatif: boolean } | null = neufOk
    ? { k: 'neuf', v: neuf!.valeurEurM2!, date: neuf!.donneesJusquau, ventes: neuf!.ventes, type: neuf!.type, perimetre: neuf!.perimetre, indicatif: neuf!.indicatif }
    : ancienOk ? { k: 'ancien', v: ancien!.valeurEurM2!, date: ancien!.donneesJusquau, ventes: ancien!.ventes, type: ancien!.type, perimetre: ancien!.perimetre, indicatif: ancien!.ventes < VENTES_NEUF_ROBUSTE } : null;
  const vide = { ecartPct: null, sens: null, prixRetenuEurM2: prix, baseRetenue, baseReference: 'TTC' as const, conversion: null };
  const limites: string[] = [
    'Surfaces non homogènes : DVF divise la valeur foncière par la surface bâtie déclarée ou, pour une VEFA, par la surface Carrez du lot ; le bilan raisonne en surface habitable (SHAB).',
    'Prix DVF hors frais de notaire et hors biens meubles ; un parking vendu avec le logement est compris dans la valeur foncière.',
  ];
  if (prix === null) {
    return { ...vide, statut: 'prix_absent', referenceUtilisee: ref?.k ?? null, valeurReferenceEurM2: ref?.v ?? null, donneesJusquau: ref?.date ?? null, limites,
      texte: 'Écart prix de sortie / marché : prix de sortie retenu au bilan non renseigné — écart non calculé.' };
  }
  if (!ref) {
    const pourquoi = neuf ? neuf.texte : 'Neuf (VEFA) : non disponible.';
    return { ...vide, statut: 'sans_reference', referenceUtilisee: null, valeurReferenceEurM2: null, donneesJusquau: null, limites,
      texte: `Écart prix de sortie / marché : aucune référence publiée (ni neuf, ni médiane de l’ancien) — écart non calculé. ${pourquoi}` };
  }
  const nomRef = ref.k === 'neuf'
    ? `médiane du neuf (VEFA)${ref.type ? `, ${PLURIEL[ref.type]}` : ''}, ${eurM2(ref.v)} TTC sur ${ref.ventes} ventes`
    : `médiane de l’ancien${ref.type ? `, ${PLURIEL[ref.type]}` : ''}, ${eurM2(ref.v)} sur ${ref.ventes} ventes`;
  const dateTxt = ref.date ? `données DVF jusqu’au ${dateFr(ref.date)}` : 'date des données non précisée';
  const motifAncien = ref.k === 'ancien'
    ? ` Référence de l’ANCIEN : neuf (VEFA) ${!neuf ? 'non disponible' : neuf.statut === 'echantillon_insuffisant' ? `en échantillon insuffisant (${neuf.ventes} vente(s), minimum ${MIN_VENTES_NEUF})` : 'absent des données'} ; cet écart ne remplace pas une comparaison au neuf.`
    : '';
  if (ref.k === 'ancien') limites.push('Comparaison à l’ancien : le neuf n’est pas disponible ; elle ne vaut pas confrontation au marché du neuf.');
  if (ref.indicatif) limites.push(`Référence indicative : moins de ${VENTES_NEUF_ROBUSTE} ventes.`);
  let prixCompare = prix;
  let conversion: EcartPrixSortie['conversion'] = null;
  if (baseRetenue === 'HT') {
    const taux = options.tauxTvaPct;
    if (typeof taux !== 'number' || !Number.isFinite(taux) || taux < 0 || taux > 100) {
      return { ...vide, statut: 'bases_differentes', referenceUtilisee: ref.k, valeurReferenceEurM2: ref.v, donneesJusquau: ref.date, limites,
        texte: `Écart prix de sortie / marché : prix retenu ${eurM2(prix)} HT, référence ${nomRef} (${dateTxt}) exprimée TTC — bases différentes, écart non calculé sans taux de TVA transmis (aucune conversion implicite).${motifAncien}` };
    }
    prixCompare = Math.round(prix * (1 + taux / 100));
    conversion = { tauxTvaPct: taux, prixRetenuTtcEurM2: prixCompare };
  }
  const ecart = Math.round(((prixCompare - ref.v) / ref.v) * 1000) / 10;
  const sens = ecart > 0 ? 'au_dessus' as const : ecart < 0 ? 'en_dessous' as const : 'egal' as const;
  const libPrix = baseRetenue === 'TTC' ? `${eurM2(prix)} TTC`
    : conversion ? `${eurM2(prix)} HT, soit ${eurM2(conversion.prixRetenuTtcEurM2)} TTC au taux de TVA transmis de ${String(conversion.tauxTvaPct).replace('.', ',')} %`
      : `${eurM2(prix)} (base non précisée : TTC ou HT ? comparé tel quel, sans conversion)`;
  const sensTxt = sens === 'au_dessus' ? 'au-dessus' : sens === 'en_dessous' ? 'en dessous' : 'au niveau';
  return {
    statut: 'calcule', ecartPct: ecart, sens, referenceUtilisee: ref.k, valeurReferenceEurM2: ref.v, prixRetenuEurM2: prix, baseRetenue, baseReference: 'TTC', conversion, donneesJusquau: ref.date, limites,
    texte: `Écart prix de sortie / marché : prix retenu ${libPrix}, ${pctFr(ecart)} ${sens === 'egal' ? '' : `(${sensTxt}) `}par rapport à la ${nomRef}${ref.perimetre ? ` (${ref.perimetre})` : ''}, ${dateTxt}.${motifAncien}`.replace(/\s+\./g, '.'),
  };
}
