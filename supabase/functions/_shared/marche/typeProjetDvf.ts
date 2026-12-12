// supabase/functions/_shared/marche/typeProjetDvf.ts
// =============================================================================
// MARCHE-TYPE-1 — type de projet → comparables DVF du bon type, et élargissement DIT.
//
// Le chat passe `typeProjet` (programme en cours) à `get_dvf_comparables` : collectif → ventes d'APPARTEMENTS,
// individuel → ventes de MAISONS, mixte → les deux séparément. Ce module (PUR, aucun réseau, aucune horloge) lit l'étude
// compacte relayée au modèle (etudePourChat : parType.{ancien,neuf}.{Appartement,Maison}) et retient, pour le neuf
// puis pour l'ancien, la première source suffisante dans cet ordre :
//   1. le type du projet sur le périmètre retenu ;
//   2. le type du projet sur le périmètre élargi PROPOSÉ par le moteur (elargissementPropose) ;
//   3. l'AUTRE type sur le périmètre retenu (substitution de type, annoncée comme telle) ;
//   sinon : insuffisant — chiffres indicatifs du type du projet s'il y en a, jamais d'estimation.
// Le neuf n'est JAMAIS remplacé par l'ancien (règle MARCHE-1 : aucun prix du neuf déduit de l'ancien).
// Chaque élargissement produit une phrase à répéter telle quelle (« pas assez de ventes d'appartements neufs, j'ai
// élargi à … »).
// Ne dépend PAS du moteur etudeMarche.ts (taille de copilot-chat) : le seuil est recopié et vérifié par un test.
// =============================================================================

export type TypeProjetDvf = 'collectif' | 'individuel' | 'mixte';
export type TypeLocalDvf = 'Appartement' | 'Maison';
type Segment = 'neuf' | 'ancien';
type Obj = Record<string, unknown>;

/** Même valeur que SEUILS.robuste du moteur (etudeMarche.ts) — vérifié par typeProjetDvf.test.ts. */
export const SEUIL_VENTES_TYPE = 10;

const obj = (v: unknown): Obj => (v && typeof v === 'object' && !Array.isArray(v) ? v as Obj : {});
const nb = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const tx = (v: unknown): string | null => (typeof v === 'string' && v.trim() ? v.trim() : null);

const sansAccents = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();

/**
 * Valeur libre (modèle, front) → type de projet, ou null (inconnu : comportement actuel, aucun filtre).
 * Tolère les synonymes courants ; tout le reste est ignoré plutôt que deviné.
 */
export function normaliserTypeProjet(v: unknown): TypeProjetDvf | null {
  const s = typeof v === 'string' ? sansAccents(v).replace(/[\s_-]+/g, ' ') : '';
  if (!s) return null;
  if (/^(mixte|mixed)$/.test(s)) return 'mixte';
  if (/^(collectif|logements? collectifs?|immeuble|immeubles|appartements?|residence|petit collectif|semi collectif|intermediaire|habitat intermediaire)$/.test(s)) return 'collectif';
  if (/^(individuel|individuels|maisons?|maisons? individuelles?|maisons? groupees|lotissement|logements? individuels?)$/.test(s)) return 'individuel';
  return null;
}

/** Type de local DVF correspondant au projet (null pour mixte : les deux, séparément). */
export function typeLocalDuProjet(t: TypeProjetDvf | null): TypeLocalDvf | null {
  return t === 'collectif' ? 'Appartement' : t === 'individuel' ? 'Maison' : null;
}

/** « d’appartements neufs » / « de maisons neuves ». */
const de = (lib: string) => (/^[aeiouyh]/.test(lib) ? `d’${lib}` : `de ${lib}`);

const AUTRE: Readonly<Record<TypeLocalDvf, TypeLocalDvf>> = { Appartement: 'Maison', Maison: 'Appartement' };
/** « appartements neufs », « maisons anciennes »… */
export function libelleVentes(t: TypeLocalDvf, seg: Segment): string {
  if (t === 'Appartement') return seg === 'neuf' ? 'appartements neufs' : 'appartements anciens';
  return seg === 'neuf' ? 'maisons neuves' : 'maisons anciennes';
}

export type SourceRetenue = 'type_projet' | 'type_projet_perimetre_elargi' | 'autre_type' | 'insuffisant';

export interface ChoixSegment {
  readonly segment: Segment;
  readonly typeDemande: TypeLocalDvf;
  readonly typeRetenu: TypeLocalDvf;
  readonly source: SourceRetenue;
  readonly perimetre: string | null;
  readonly transactions: number;
  readonly mediane: number | null;
  readonly fourchette: unknown;
  /** Ventes du type du projet sur le périmètre retenu (avant tout élargissement). */
  readonly ventesTypeProjet: number;
  /** Phrase à répéter telle quelle quand la source n'est pas le type du projet sur le périmètre retenu. */
  readonly elargissement: string | null;
}

export interface SelectionTypeProjet {
  readonly typeProjet: TypeProjetDvf;
  readonly typeDemande: TypeLocalDvf | null;
  readonly statut: 'ok' | 'non_disponible';
  readonly neuf?: ChoixSegment;
  readonly ancien?: ChoixSegment;
  /** Toutes les phrases d'élargissement (neuf puis ancien) : à reprendre dans la réponse. */
  readonly substitutions: readonly string[];
  /** Le type de référence de l'étude (stats / comparables historiques) diffère du type du projet. */
  readonly avertissementReference: string | null;
  readonly message?: string;
  readonly consigne: string;
}

const CONSIGNE =
  'Programme du projet : donne d’abord les prix du type du projet (selection_type.neuf puis selection_type.ancien), '
  + 'neuf et ancien séparés. Si selection_type.substitutions n’est pas vide, répète CHAQUE phrase telle quelle dans ta réponse '
  + '(ex. « pas assez de ventes d’appartements neufs, j’ai élargi à … ») : un prix venu d’un périmètre élargi ou de l’autre type '
  + 'se cite comme tel, jamais comme le prix du type du projet sur le périmètre demandé. Source « insuffisant » : dis-le et '
  + 'n’estime rien ; le neuf ne se déduit jamais de l’ancien.';

function choisir(etude: Obj, seg: Segment, t: TypeLocalDvf): ChoixSegment {
  const perimRetenu = tx(obj(etude.perimetre).libelle);
  const parSeg = obj(obj(etude.parType)[seg]);
  const s = obj(parSeg[t]);
  const n = Math.max(0, Math.round(nb(s.transactions) ?? 0));
  const base = { segment: seg, typeDemande: t, ventesTypeProjet: n };
  const lib = libelleVentes(t, seg);
  const surPerim = perimRetenu ? ` sur ${perimRetenu}` : '';
  if (n >= SEUIL_VENTES_TYPE) {
    return { ...base, typeRetenu: t, source: 'type_projet', perimetre: perimRetenu, transactions: n, mediane: nb(s.mediane), fourchette: s.fourchette ?? null, elargissement: null };
  }
  const el = obj(s.elargissementPropose);
  const ne = Math.max(0, Math.round(nb(el.transactions) ?? 0));
  if (ne >= SEUIL_VENTES_TYPE && tx(el.perimetre)) {
    return {
      ...base, typeRetenu: t, source: 'type_projet_perimetre_elargi', perimetre: tx(el.perimetre), transactions: ne, mediane: nb(el.mediane), fourchette: el.fourchette ?? null,
      elargissement: `Pas assez de ventes ${de(lib)}${surPerim} (${n}, moins de ${SEUIL_VENTES_TYPE}) : j’ai élargi à ${tx(el.perimetre)} (${ne} ventes ${de(lib)}).`,
    };
  }
  const autre = AUTRE[t];
  const so = obj(parSeg[autre]);
  const no = Math.max(0, Math.round(nb(so.transactions) ?? 0));
  if (no >= SEUIL_VENTES_TYPE) {
    return {
      ...base, typeRetenu: autre, source: 'autre_type', perimetre: perimRetenu, transactions: no, mediane: nb(so.mediane), fourchette: so.fourchette ?? null,
      elargissement: `Pas assez de ventes ${de(lib)}${surPerim} (${n}, moins de ${SEUIL_VENTES_TYPE}, même sur un périmètre élargi) : j’ai élargi aux ${libelleVentes(autre, seg)} (${no} ventes). Ce n’est pas le type du projet : prix à citer comme tel.`,
    };
  }
  const med = nb(s.mediane);
  return {
    ...base, typeRetenu: t, source: 'insuffisant', perimetre: perimRetenu, transactions: n, mediane: med, fourchette: s.fourchette ?? null,
    elargissement: `Pas assez de ventes ${de(lib)}${surPerim} (${n}, moins de ${SEUIL_VENTES_TYPE}) et aucun élargissement (périmètre plus large ou ${libelleVentes(autre, seg)}) n’atteint ${SEUIL_VENTES_TYPE} ventes : `
      + (med !== null ? 'médiane indicative seulement' : seg === 'neuf' ? 'aucun prix du neuf publié, et je ne l’estime pas depuis l’ancien' : 'aucune médiane publiée')
      + '.',
  };
}

/**
 * Sélection par type de projet, depuis l'étude COMPACTE (sortie d'etudePourChat). Pure.
 * `etude` absente ou d'une forme inconnue → statut « non_disponible » (dit, jamais deviné).
 */
export function selectionParTypeProjet(etude: unknown, typeProjet: TypeProjetDvf): SelectionTypeProjet {
  const e = obj(etude);
  const typeDemande = typeLocalDuProjet(typeProjet);
  if (!e.parType || typeof e.parType !== 'object') {
    return {
      typeProjet, typeDemande, statut: 'non_disponible', substitutions: [], avertissementReference: null,
      message: 'La source DVF n’a pas renvoyé le détail par type : les chiffres ne sont PAS filtrés par type de projet. Dis-le.',
      consigne: CONSIGNE,
    };
  }
  if (typeDemande === null) {
    return {
      typeProjet, typeDemande, statut: 'ok', substitutions: [], avertissementReference: null,
      message: 'Programme mixte : donne appartements et maisons SÉPARÉMENT (parType), jamais une médiane tous types.',
      consigne: CONSIGNE,
    };
  }
  const neuf = choisir(e, 'neuf', typeDemande);
  const ancien = choisir(e, 'ancien', typeDemande);
  const refType = tx(obj(e.reference).type);
  const avertissementReference = refType && refType !== typeDemande
    ? `Les chiffres « stats » et la liste « comparables » de ce résultat portent sur les ${refType === 'Maison' ? 'maisons' : 'appartements'}, pas sur le type du projet : prends selection_type.`
    : null;
  return {
    typeProjet, typeDemande, statut: 'ok', neuf, ancien,
    // Élargissement de périmètre déjà FAIT par le moteur (rayon → période → commune), puis ceux du type du projet.
    substitutions: [
      ...(Array.isArray(obj(e.perimetre).elargissements) ? (obj(e.perimetre).elargissements as unknown[]).map(tx).filter((x): x is string => !!x) : []),
      neuf.elargissement, ancien.elargissement,
    ].filter((x): x is string => !!x),
    avertissementReference, consigne: CONSIGNE,
  };
}
