// supabase/functions/_shared/marche/selectionTypeBloc.ts
// =============================================================================
// MARCHE-UI-1 — `selection_type` (MARCHE-TYPE-1, sortie de get_dvf_comparables) → champ `selectionType` du bloc
// `etude_marche`, et logique d'AFFICHAGE de ce champ (carte du chat, exports PDF / Word). Module PUR (aucun réseau,
// aucune horloge), partagé par copilot-chat (fabrication du bloc) et par le site (affichage).
//   · type comparé : appartements (projet collectif), maisons (projet individuel), les deux séparément (mixte) ;
//   · périmètre RÉELLEMENT utilisé, neuf puis ancien ;
//   · bandeau : phrases d'élargissement de MARCHE-TYPE-1, telles quelles ; substitution de type → « ce n'est pas le
//     type du projet » ;
//   · source « insuffisant » : le mot, SANS AUCUN CHIFFRE — ni effectif ni médiane indicative ne sont portés par le
//     bloc, et les prix de ce segment / type sont retirés de l'affichage (`blocPourAffichage`).
// MARCHE-UI-2 — le prix AFFICHÉ d'un segment est celui que la sélection retient (`prixRetenus`) : périmètre élargi →
//   la médiane du périmètre élargi, marquée « périmètre élargi : … » (indicateur, tableau, synthèse, exports) ; autre
//   type → le libellé dit le type réellement mesuré et « ce n'est pas le type du projet ». Jamais deux versions.
// Sans `selection_type` dans la sortie : aucun champ ajouté, affichage strictement identique à avant.
// =============================================================================
import type {
  BlocEtudeMarche, Chiffre, LigneSelectionMarche, SegmentMarche, SelectionTypeMarche, SourceSelectionMarche, TypeBienMarche,
} from '../conversation/blocs.ts';

type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj => (v && typeof v === 'object' && !Array.isArray(v) ? v as Obj : {});
const nb = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const tx = (v: unknown, max: number): string | null => {
  const s = typeof v === 'string' ? v.trim() : '';
  return s ? (s.length > max ? `${s.slice(0, max - 1)}…` : s) : null;
};
const TYPES: readonly TypeBienMarche[] = ['Appartement', 'Maison'];
const SOURCES: readonly SourceSelectionMarche[] = ['type_projet', 'type_projet_perimetre_elargi', 'autre_type', 'insuffisant'];
const PROJETS = ['collectif', 'individuel', 'mixte'] as const;
const SEGS: readonly SegmentMarche[] = ['neuf', 'ancien'];

/** Motif posé sur les lignes dont les prix sont retirés de l'affichage (source « insuffisant »). */
export const MOTIF_INSUFFISANT = 'insuffisant';

function ligne(brut: unknown, seg: SegmentMarche, ref: string): LigneSelectionMarche | null {
  const c = obj(brut);
  const typeDemande = TYPES.find((t) => t === c.typeDemande);
  const typeRetenu = TYPES.find((t) => t === c.typeRetenu);
  const source = SOURCES.find((s) => s === c.source);
  if (!typeDemande || !typeRetenu || !source) return null;
  const perimetre = tx(c.perimetre, 200);
  // « insuffisant » : aucun chiffre ne passe dans le bloc (ni effectif, ni médiane indicative, ni phrase chiffrée).
  if (source === 'insuffisant') return { segment: seg, typeDemande, typeRetenu: typeDemande, source, perimetre, transactions: null, mediane: null, elargissement: null };
  const n = nb(c.transactions);
  const med = nb(c.mediane);
  const mediane: Chiffre | null = med !== null && med > 0 ? { valeur: med, unite: 'EUR_M2', source: 'calcule', ref: `${ref}#selection_type.${seg}.mediane` } : null;
  return {
    segment: seg, typeDemande, typeRetenu, source, perimetre,
    transactions: n !== null && n >= 0 ? Math.round(n) : null, mediane,
    elargissement: source === 'type_projet' ? null : tx(c.elargissement, 400),
  };
}

/**
 * `data.selection_type` de la sortie de get_dvf_comparables → champ `selectionType` du bloc. Null si absent ou d'une
 * forme inconnue (rien n'est deviné : le bloc reste celui d'avant). `ref` : référence de la donnée du bloc.
 */
export function selectionTypeDepuisSortie(brut: unknown, ref: string): SelectionTypeMarche | null {
  const s = obj(brut);
  const typeProjet = PROJETS.find((p) => p === s.typeProjet);
  if (!typeProjet) return null;
  const statut = s.statut === 'ok' ? 'ok' : s.statut === 'non_disponible' ? 'non_disponible' : null;
  if (!statut) return null;
  const lignes = SEGS.map((k) => ligne(s[k], k, ref)).filter((l): l is LigneSelectionMarche => l !== null);
  // Phrases des segments « insuffisant » (elles citent un effectif, parfois une médiane indicative) : jamais reprises.
  const tues = new Set(SEGS.filter((k) => obj(s[k]).source === 'insuffisant').map((k) => tx(obj(s[k]).elargissement, 400)).filter((x): x is string => !!x));
  const substitutions = (Array.isArray(s.substitutions) ? s.substitutions : []).map((x) => tx(x, 400))
    .filter((x): x is string => !!x && !tues.has(x)).filter((x, i, l) => l.indexOf(x) === i).slice(0, 6);
  return { typeProjet, statut, ...(lignes.length ? { lignes } : {}), substitutions };
}

/** Ajoute `selectionType` au bloc quand la sortie porte `selection_type` ; sinon rend LE MÊME bloc (même référence). */
export function avecSelectionType<B extends BlocEtudeMarche>(bloc: B, selectionBrute: unknown, ref: string): B {
  const selectionType = selectionTypeDepuisSortie(selectionBrute, ref);
  return selectionType ? { ...bloc, selectionType } : bloc;
}

/* ───────────────────────── Affichage ───────────────────────── */

const PLURIEL = { Appartement: 'appartements', Maison: 'maisons' } as const;
const ventesDe = (t: TypeBienMarche, seg: SegmentMarche): string =>
  (t === 'Appartement' ? (seg === 'neuf' ? 'appartements neufs' : 'appartements anciens') : (seg === 'neuf' ? 'maisons neuves' : 'maisons anciennes'));
const LIB_SEG = { neuf: 'Neuf (VEFA)', ancien: 'Ancien' } as const;
/** Milliers séparés par une espace simple (même écriture que les exports). */
const grouper = (n: number): string => String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');

export interface LigneAffichageSelection {
  readonly segment: SegmentMarche;
  /** « Neuf (VEFA) », « Ancien ». */
  readonly libelle: string;
  /** Texte complet de la ligne (sans le libellé). Source « insuffisant » : aucun chiffre. */
  readonly texte: string;
  readonly insuffisant: boolean;
  readonly horsTypeProjet: boolean;
}
export interface AffichageSelection {
  /** « appartements (projet collectif) »… */
  readonly typeCompare: string;
  readonly lignes: readonly LigneAffichageSelection[];
  /** Bandeau discret : élargissements et substitutions de type, phrases de MARCHE-TYPE-1 telles quelles. */
  readonly bandeau: readonly string[];
  /** Détail par type non disponible sur cette source (repli) : dit, jamais deviné. */
  readonly nonDisponible: boolean;
}

/**
 * Ce que la carte et les exports écrivent du type comparé. Null sans `selectionType` (affichage d'avant). Pure.
 * Les phrases déjà présentes dans les avertissements du bloc ne sont pas répétées dans le bandeau.
 */
export function affichageSelection(bloc: Pick<BlocEtudeMarche, 'selectionType' | 'avertissements' | 'typeReference'>): AffichageSelection | null {
  const s = bloc.selectionType;
  if (!s) return null;
  const typeCompare = s.typeProjet === 'collectif' ? 'appartements (projet collectif)'
    : s.typeProjet === 'individuel' ? 'maisons (projet individuel)' : 'appartements et maisons, séparément (projet mixte)';
  const lignes = (s.lignes ?? []).map((l): LigneAffichageSelection => {
    const insuffisant = l.source === 'insuffisant';
    const horsTypeProjet = l.source === 'autre_type';
    const perim = l.perimetre ? ` — ${l.source === 'type_projet_perimetre_elargi' ? 'périmètre élargi : ' : ''}${l.perimetre}` : '';
    const chiffres = [l.transactions !== null ? `${grouper(l.transactions)} ventes` : null, l.mediane ? `médiane ${grouper(l.mediane.valeur)} €/m²` : null].filter(Boolean).join(', ');
    const texte = insuffisant
      ? `${ventesDe(l.typeDemande, l.segment)} — insuffisant : aucun prix retenu, rien n’est estimé`
      : `${ventesDe(l.typeRetenu, l.segment)}${horsTypeProjet ? ` (à défaut ${/^a/.test(PLURIEL[l.typeDemande]) ? 'd’' : 'de '}${ventesDe(l.typeDemande, l.segment)})` : ''}${perim}${chiffres ? ` (${chiffres})` : ''}${horsTypeProjet ? ' — ce n’est pas le type du projet' : ''}`;
    return { segment: l.segment, libelle: LIB_SEG[l.segment], texte, insuffisant, horsTypeProjet };
  });
  const dejaDit = new Set(bloc.avertissements ?? []);
  const bandeau = s.substitutions.filter((x) => !dejaDit.has(x));
  const demande = s.typeProjet === 'collectif' ? 'Appartement' : s.typeProjet === 'individuel' ? 'Maison' : null;
  if (demande && bloc.typeReference && bloc.typeReference !== demande) {
    bandeau.push(`Les prix principaux de cette étude portent sur les ${PLURIEL[bloc.typeReference]} : ce n’est pas le type du projet (${PLURIEL[demande]}).`);
  }
  return { typeCompare, lignes, bandeau, nonDisponible: s.statut === 'non_disponible' };
}

/** Lignes de texte du type comparé pour les exports (PDF, Word). Vide sans `selectionType`. Pure. */
export function lignesSelectionDocument(bloc: Pick<BlocEtudeMarche, 'selectionType' | 'avertissements' | 'typeReference'>): string[] {
  const a = affichageSelection(bloc);
  if (!a) return [];
  return [
    `Type comparé : ${a.typeCompare}${a.nonDisponible ? ' — détail par type (neuf / ancien, élargissement) non disponible sur cette source' : ''}`,
    ...a.lignes.map((l) => `${l.libelle} : ${l.texte}`),
  ];
}

/**
 * Bloc tel qu'il doit être AFFICHÉ : pour chaque segment « insuffisant », les prix du type du projet sont retirés
 * (médiane, moyenne, fourchette de la ligne ; et, pour l'ancien du type de référence, le prix principal, sa fourchette,
 * son évolution, sa série et la synthèse rédigée qui les cite). Les effectifs des tableaux restent. Sans
 * `selectionType`, ou sans segment insuffisant : LE MÊME bloc (même référence). Pure.
 */
export function blocPourAffichage<B extends BlocEtudeMarche>(bloc: B): B {
  const insuffisants = (bloc.selectionType?.lignes ?? []).filter((l) => l.source === 'insuffisant');
  if (!insuffisants.length) return bloc;
  const touche = (seg: SegmentMarche, t: TypeBienMarche | undefined) => !!t && insuffisants.some((l) => l.segment === seg && l.typeDemande === t);
  const segments = bloc.segments?.map((s) => (touche(s.segment, s.typeBien) ? { ...s, mediane: null, moyenne: null, fourchette: null, motif: MOTIF_INSUFFISANT } : s));
  const principal = touche('ancien', bloc.typeReference);
  const copie = { ...bloc, ...(segments ? { segments } : {}) } as unknown as Record<string, unknown>;
  if (principal) {
    copie.prixM2 = null;
    for (const k of ['synthese', 'fourchette', 'evolution', 'serie']) delete copie[k];
  }
  return copie as unknown as B;
}

/* ───────────────────────── MARCHE-UI-2 : prix retenus ───────────────────────── */

/** Prix retenu par la sélection quand il ne vient PAS du type du projet sur le périmètre de l'étude. */
export interface PrixRetenu {
  readonly segment: SegmentMarche;
  readonly nature: 'perimetre_elargi' | 'autre_type';
  readonly typeDemande: TypeBienMarche;
  /** Type réellement mesuré. */
  readonly typeRetenu: TypeBienMarche;
  readonly perimetre: string | null;
  readonly transactions: number | null;
  readonly mediane: Chiffre | null;
  /** « périmètre élargi : 1 km, 24 mois » ou « ce n’est pas le type du projet ». */
  readonly mention: string;
  /** Suite du libellé d'un indicateur : « , appartements — périmètre élargi : 1 km, 24 mois (13 ventes) ». */
  readonly suffixe: string;
}
export interface PrixRetenus {
  readonly neuf: PrixRetenu | null;
  readonly ancien: PrixRetenu | null;
  /** Phrases ajoutées APRÈS la synthèse du moteur (qui parle du périmètre de l'étude et du type du projet). */
  readonly complements: readonly string[];
  /** Phrase placée en tête des données manquantes quand un périmètre élargi est retenu ; sinon null. */
  readonly noteManques: string | null;
}

/**
 * Prix que la carte et les exports doivent afficher pour le neuf et pour l'ancien quand la sélection retient un
 * périmètre élargi ou l'autre type. Null sans `selectionType` (affichage d'avant) et quand aucun segment n'est dans
 * ce cas. Pure. Les phrases d'élargissement de MARCHE-TYPE-1 ne sont ni reprises ni reformulées ici.
 */
export function prixRetenus(bloc: Pick<BlocEtudeMarche, 'selectionType' | 'perimetre'>): PrixRetenus | null {
  const lignes = bloc.selectionType?.lignes ?? [];
  const un = (seg: SegmentMarche): PrixRetenu | null => {
    const l = lignes.find((x) => x.segment === seg);
    if (!l || (l.source !== 'type_projet_perimetre_elargi' && l.source !== 'autre_type')) return null;
    const nature = l.source === 'autre_type' ? 'autre_type' : 'perimetre_elargi';
    const mention = nature === 'autre_type' ? 'ce n’est pas le type du projet' : `périmètre élargi${l.perimetre ? ` : ${l.perimetre}` : ''}`;
    const ventes = l.transactions !== null ? ` (${grouper(l.transactions)} ventes)` : '';
    const suffixe = `, ${nature === 'autre_type' ? ventesDe(l.typeRetenu, seg) : PLURIEL[l.typeRetenu]} — ${mention}${ventes}`;
    return { segment: seg, nature, typeDemande: l.typeDemande, typeRetenu: l.typeRetenu, perimetre: l.perimetre, transactions: l.transactions, mediane: l.mediane, mention, suffixe };
  };
  const neuf = un('neuf'), ancien = un('ancien');
  if (!neuf && !ancien) return null;
  const nomSeg = (seg: SegmentMarche) => (seg === 'neuf' ? 'le neuf (VEFA)' : 'l’ancien');
  const sur = (r: PrixRetenu) => (r.transactions !== null ? ` sur ${grouper(r.transactions)} ventes` : '');
  const complements = [neuf, ancien].flatMap((r) => {
    if (!r || !r.mediane) return [];
    const med = `médiane ${grouper(r.mediane.valeur)} €/m²${sur(r)}`;
    return [r.nature === 'perimetre_elargi'
      ? `Prix retenu pour ${nomSeg(r.segment)}, ${PLURIEL[r.typeRetenu]} : ${med} — ${r.mention}${bloc.perimetre ? ` (les chiffres qui précèdent portent sur ${bloc.perimetre})` : ''}.`
      : `Les chiffres qui précèdent portent sur le type du projet (${PLURIEL[r.typeDemande]}) ; pour ${nomSeg(r.segment)}, à défaut ${/^a/.test(PLURIEL[r.typeDemande]) ? 'd’' : 'de '}${ventesDe(r.typeDemande, r.segment)} : ${ventesDe(r.typeRetenu, r.segment)}, ${med} — ${r.mention}.`];
  });
  const elargis = [neuf, ancien].filter((r): r is PrixRetenu => !!r && r.nature === 'perimetre_elargi');
  const noteManques = elargis.length
    ? `Ces manques portent sur le périmètre de l’étude${bloc.perimetre ? ` (${bloc.perimetre})` : ''}. ${elargis.map((r) => `Pour ${nomSeg(r.segment)}, le prix retenu vient d’un périmètre élargi${r.perimetre ? ` (${r.perimetre})` : ''}.`).join(' ')}`
    : null;
  return { neuf, ancien, complements, noteManques };
}

/**
 * Type du projet dont le neuf est « insuffisant » (aucun prix retenu), ou null. Sert à ne jamais afficher, sous
 * l'indicateur du neuf, la médiane « tous types » (donc d'un autre type) quand le type du projet n'a aucune ligne. Pure.
 */
export function typeNeufInsuffisant(bloc: Pick<BlocEtudeMarche, 'selectionType'>): TypeBienMarche | null {
  const l = (bloc.selectionType?.lignes ?? []).find((x) => x.segment === 'neuf');
  return l && l.source === 'insuffisant' ? l.typeDemande : null;
}

/** Synthèse à afficher : celle du moteur, suivie des prix retenus hors périmètre de l'étude / hors type. Pure. */
export function syntheseAffichee(bloc: Pick<BlocEtudeMarche, 'synthese'>, retenus: PrixRetenus | null): string | undefined {
  if (!retenus || !retenus.complements.length) return bloc.synthese;
  return [bloc.synthese, ...retenus.complements].filter((x): x is string => !!x).join(' ');
}

type LigneSeg = { readonly segment: SegmentMarche; readonly typeBien?: TypeBienMarche };
/**
 * Tableau « Neuf et ancien » : prix du périmètre élargi à écrire sur une ligne À LA SUITE de `s` (la ligne du type
 * retenu ; à défaut de ventes de ce type sur le périmètre de l'étude, la ligne « tous types » du segment). Pure.
 */
export function ligneElargieApres(retenus: PrixRetenus | null, s: LigneSeg, segs: readonly LigneSeg[]): PrixRetenu | null {
  const r = retenus ? retenus[s.segment] : null;
  if (!r || r.nature !== 'perimetre_elargi') return null;
  if (s.typeBien) return s.typeBien === r.typeRetenu ? r : null;
  return segs.some((x) => x.segment === s.segment && x.typeBien === r.typeRetenu) ? null : r;
}
/** Tableau « Neuf et ancien » : la ligne `s` est celle de l'autre type, retenu à défaut du type du projet. Pure. */
export function ligneHorsTypeProjet(retenus: PrixRetenus | null, s: LigneSeg): boolean {
  const r = retenus ? retenus[s.segment] : null;
  return !!r && r.nature === 'autre_type' && s.typeBien === r.typeRetenu;
}
