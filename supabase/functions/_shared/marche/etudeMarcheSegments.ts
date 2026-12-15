// supabase/functions/_shared/marche/etudeMarcheSegments.ts
// =============================================================================
// MARCHE-ETUDE-NEUF-1 (13/12/2026) — get_etude_marche : prix par SEGMENT, jamais la médiane « tous biens » comme prix de
// sortie d'un programme neuf. Interrupteur COPILOT_ETUDE_MARCHE_SEGMENTS=actif (ÉTEINT par défaut : schéma de l'outil,
// sortie relayée au modèle et carte strictement identiques à avant).
//
// Où se faisait le mélange : market-study-investisseur-v1 (fetchDvfFromSupabase) calcule `prix_m2_median` sur TOUTES
// les lignes de la vue `dvf` de la commune (neuf + ancien, appartements + maisons) ; copilot-chat (summarizeMarketStudy)
// le relayait tel quel dans `marche_dvf` (marqué `segments: 'neuf_et_ancien_melanges'`, mais seul chiffre de prix).
// Interrupteur allumé :
//   · la fonction ajoute `core.dvf.segments_dvf` (segmentsDvf.ts : neuf / ancien × appartements / maisons) ;
//   · ce module remplace `marche_dvf` par les segments (ventes, médiane, quartiles, période, périmètre), un
//     `prix_de_sortie_neuf` (type du projet si connu), la `selection_type` de MARCHE-TYPE-1 (typeProjetDvf.ts, réutilisé)
//     et une consigne : le segment à citer comme prix de sortie ; neuf insuffisant → le dire, proposer
//     get_dvf_comparables sur un périmètre plus large ou une saisie du prix par l'utilisateur, jamais un chiffre de
//     mémoire. La médiane tous biens n'est plus relayée quand les segments existent (ni dans le bloc, ni dans les
//     constats) ; sans segments (fonction pas encore redéployée), elle reste, renommée `prix_m2_median_tous_biens`,
//     sous `tous_biens` « contexte seulement ».
// Module PUR (aucun réseau, aucune horloge). Léger : n'importe que typeProjetDvf.ts (déjà dans copilot-chat).
// NEUF-ECLN-1 (14/12/2026) : si la réponse porte `segments_dvf.neuf_repere_ecln` (sous-interrupteur serveur
// COPILOT_ETUDE_MARCHE_NEUF_ECLN, neufEcln.ts), chaque ligne « insuffisant » du prix de sortie reçoit `repere_ecln`
// (repère DÉPARTEMENTAL, à confirmer localement — jamais un prix de sortie) et une consigne : le citer avec sa nature et
// demander à l'utilisateur de le confirmer en écrivant le prix retenu, ou de saisir le sien. Sans ce champ : identique.
// =============================================================================
import { valeurInterrupteur } from '../config/interrupteurs.ts';
import {
  libelleVentes, normaliserTypeProjet, selectionParTypeProjet, SEUIL_VENTES_TYPE, typeLocalDuProjet,
  type TypeLocalDvf, type TypeProjetDvf,
} from './typeProjetDvf.ts';

export const INTERRUPTEUR_SEGMENTS_ETUDE_MARCHE = 'COPILOT_ETUDE_MARCHE_SEGMENTS';
type Lire = (k: string) => string | undefined;
type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj => (v && typeof v === 'object' && !Array.isArray(v) ? v as Obj : {});
const nb = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const tx = (v: unknown): string | null => (typeof v === 'string' && v.trim() ? v.trim() : null);
const TYPES: readonly TypeLocalDvf[] = ['Appartement', 'Maison'];
const SEGS = ['neuf', 'ancien'] as const;

/** Interrupteur : seule la valeur « actif » allume. */
export function segmentsEtudeMarcheActifs(lire: Lire): boolean {
  return valeurInterrupteur(lire, INTERRUPTEUR_SEGMENTS_ETUDE_MARCHE) === 'actif';
}

export const DESCRIPTION_TYPE_PROJET_ETUDE =
  "Type du PROGRAMME EN COURS (projet, faisabilité, maquette, ou dit dans la conversation) : 'collectif' (immeuble, "
  + "appartements) → prix de sortie = ventes d'appartements NEUFS ; 'individuel' (maisons, lotissement) → maisons NEUVES ; "
  + "'mixte' → les deux, séparés. Remplis-le dès que le programme est connu, sinon omets-le (ne le devine pas).";
export const PHRASE_DESCRIPTION_SEGMENTS =
  ' Les prix DVF sont séparés : neuf (VEFA) / ancien, appartements / maisons. Le prix de sortie d’un programme neuf est '
  + 'marche_dvf.prix_de_sortie_neuf, jamais une médiane tous biens.';

/**
 * Définition de get_etude_marche : interrupteur éteint → LA MÊME définition (même référence) ; allumé → copie avec le
 * paramètre facultatif `typeProjet` et une phrase de description. Pure.
 */
export function outilEtudeMarcheAvecSegments<T extends { description: string; input_schema: { properties?: Obj } }>(def: T, lire: Lire): T {
  if (!segmentsEtudeMarcheActifs(lire)) return def;
  return {
    ...def,
    description: def.description + PHRASE_DESCRIPTION_SEGMENTS,
    input_schema: {
      ...def.input_schema,
      properties: {
        ...(def.input_schema.properties ?? {}),
        typeProjet: { type: 'string', enum: ['collectif', 'individuel', 'mixte'], description: DESCRIPTION_TYPE_PROJET_ETUDE },
      },
    },
  };
}

/* ───────────── NEUF-ECLN-1 : repère départemental ECLN (constantes partagées avec neufEcln.ts) ───────────── */
export const NATURE_REPERE_ECLN = 'repere_departemental_ecln';
export const LIBELLE_REPERE_ECLN = 'repère départemental (ECLN) — à confirmer localement';
export const USAGE_REPERE_ECLN =
  'Repère départemental (SDES, enquête ECLN : prix moyen des logements neufs réservés au trimestre) affiché faute de ventes '
  + 'VEFA DVF suffisantes dans la commune. Ce n’est ni un prix DVF de la commune ni un prix de sortie validé : à confirmer localement.';
export const CONSIGNE_REPERE_ECLN =
  'REPÈRE ECLN : quand une ligne « insuffisant » de prix_de_sortie_neuf porte repere_ecln, cite repere_ecln.a_citer avec sa nature '
  + '(« repère départemental (ECLN) — à confirmer localement » : moyenne du département, logements neufs réservés, trimestre, '
  + 'réservations, SDES). Ne le présente JAMAIS comme un prix de sortie, une médiane DVF ou un prix de la commune. Demande à '
  + 'l’utilisateur s’il le retient comme prix de sortie (il écrit alors le prix retenu, ex. « je retiens N €/m² ») ou s’il '
  + 'saisit son propre prix de vente du neuf ; tant qu’il n’a pas répondu, ne l’utilise dans aucun calcul (variantes, bilan). '
  + 'repere_ecln sans valeur (secret statistique, aucune réservation, département absent) : dis-le avec repere_ecln.texte.';
const fmt = (n: number): string => Math.round(n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ' ');

/** Repère ECLN porté par la réponse (neufEcln.ts) → bloc relayé au modèle, ou null. Pure. */
function repereEclnPourChat(r: unknown): Obj | null {
  const x = obj(r);
  if (x.nature !== NATURE_REPERE_ECLN) return null;
  const prix = nb(x.prix_moyen_eur_m2);
  const d = obj(x.departement);
  const dep = tx(d.code) ? `${tx(d.libelle) ?? 'département'} (${tx(d.code)})` : null;
  const res = nb(x.reservations);
  return {
    nature: NATURE_REPERE_ECLN, libelle: LIBELLE_REPERE_ECLN, statut: tx(x.statut),
    prix_moyen_eur_m2: prix, statistique: 'moyenne', base: 'TTC', departement: dep, trimestre: tx(x.trimestre),
    reservations: res, indicatif: x.indicatif === true, source: tx(x.source),
    ...(prix !== null
      ? { a_citer: `${LIBELLE_REPERE_ECLN} : ${fmt(prix)} €/m² TTC hors parking, prix moyen des logements neufs réservés`
          + `${dep ? `, ${dep}` : ''}${tx(x.trimestre) ? `, ECLN ${tx(x.trimestre)}` : ''}${res !== null ? `, ${res} réservation(s)` : ''}`
          + `${x.indicatif === true ? ' (indicatif : moins de 10 réservations)' : ''} — source SDES` }
      : { texte: tx(x.texte) }),
  };
}

function aFaireAvecRepere(t: TypeLocalDvf, typeProjet: TypeProjetDvf | null, repere: Obj): string {
  if (repere.prix_moyen_eur_m2 === null) return `${aFaireSansNeuf(t, typeProjet)} Aucun repère départemental ECLN : dis-le (repere_ecln.texte).`;
  return `Dis-le : pas assez de ventes ${ventesDe(t)} (VEFA) dans DVF pour fixer un prix de sortie. Cite repere_ecln.a_citer `
    + 'comme repère départemental (ECLN) à confirmer localement — jamais comme prix de sortie ni comme prix DVF de la commune — et '
    + 'demande à l’utilisateur s’il le retient (en écrivant le prix retenu) ou s’il saisit son propre prix de vente du neuf. '
    + `Tu peux aussi proposer get_dvf_comparables${typeProjet ? ` (typeProjet='${typeProjet}')` : ''} sur un périmètre plus large. `
    + 'N’avance AUCUN autre chiffre, ni de mémoire, ni depuis l’ancien, ni depuis une médiane tous biens.';
}

const ventesDe = (t: TypeLocalDvf) => { const l = libelleVentes(t, 'neuf'); return /^[aeiouy]/.test(l) ? `d’${l}` : `de ${l}`; };

/** Ce qu'il faut faire quand le prix du neuf manque (insuffisant ou source sans segments). */
function aFaireSansNeuf(t: TypeLocalDvf, typeProjet: TypeProjetDvf | null): string {
  return `Dis-le : pas assez de ventes ${ventesDe(t)} (VEFA) pour fixer un prix de sortie. Propose get_dvf_comparables`
    + `${typeProjet ? ` (typeProjet='${typeProjet}')` : ''} sur un périmètre plus large (rayon_m, horizon_months) ou la saisie du `
    + 'prix de vente du neuf par l’utilisateur. N’avance AUCUN chiffre de mémoire, ni depuis l’ancien, ni depuis une médiane tous biens.';
}

function prixDeSortie(parType: Obj | null, typeProjet: TypeProjetDvf | null, perimetre: string | null, periode: string | null, reperes: Obj | null = null): Obj {
  const demande = typeLocalDuProjet(typeProjet);
  const types = demande ? [demande] : [...TYPES];
  const lignes = types.map((t) => {
    if (!parType) return { type: t, statut: 'non_disponible', a_faire: aFaireSansNeuf(t, typeProjet) };
    const s = obj(obj(parType.neuf)[t]);
    const n = Math.max(0, Math.round(nb(s.transactions) ?? 0));
    const med = nb(s.mediane);
    if (s.statut !== 'ok' || n < SEUIL_VENTES_TYPE || med === null) {
      const repere = reperes ? repereEclnPourChat(reperes[t]) : null;
      if (repere) return { type: t, statut: 'insuffisant', transactions: n, repere_ecln: repere, a_faire: aFaireAvecRepere(t, typeProjet, repere) };
      return { type: t, statut: 'insuffisant', transactions: n, a_faire: aFaireSansNeuf(t, typeProjet) };
    }
    const f = obj(s.fourchette);
    return {
      type: t, statut: 'ok', transactions: n, mediane_eur_m2: med, q1_eur_m2: nb(f.bas), q3_eur_m2: nb(f.haut),
      perimetre, periode, du: tx(s.du), au: tx(s.au),
      a_citer: `médiane des ventes ${ventesDe(t)} (VEFA), DVF${perimetre ? `, ${perimetre}` : ''}${periode ? `, ${periode}` : ''}, ${n} ventes`,
    };
  });
  return {
    type_projet: typeProjet,
    ...(typeProjet ? {} : { note_type: 'Type du programme inconnu : appartements et maisons neufs donnés séparément. Programme collectif → appartements ; individuel → maisons. Ne choisis pas à la place de l’utilisateur.' }),
    lignes,
  };
}

export const CONSIGNE_PRIX_DE_SORTIE =
  'PRIX DE SORTIE d’un programme NEUF : cite UNIQUEMENT marche_dvf.prix_de_sortie_neuf (ventes neuves VEFA du type du '
  + 'projet : appartements pour un collectif, maisons pour un individuel, les deux séparés pour un mixte), avec son nombre '
  + 'de ventes, son périmètre et sa période. Les segments « ancien » situent le marché : jamais un prix de sortie du neuf. '
  + 'Aucune médiane tous biens (neuf et ancien, appartements et maisons mêlés) ne se présente comme prix de sortie. '
  + `Statut « insuffisant » (moins de ${SEUIL_VENTES_TYPE} ventes) ou « non_disponible » : dis-le, sans médiane ni estimation, `
  + 'et suis a_faire (get_dvf_comparables sur un périmètre plus large, ou prix saisi par l’utilisateur) — jamais un chiffre de mémoire. '
  + 'Un prix de selection_type venu de l’autre type n’est pas le prix de sortie du projet.';

/**
 * Données de get_etude_marche (sortie de summarizeMarketStudy) → mêmes données avec `marche_dvf` segmenté. `brut` : la
 * réponse de market-study (lue pour `core.dvf.segments_dvf`). `typeProjetBrut` : valeur libre de l'appel. Pure.
 * Sans `marche_dvf` (pas de DVF) : les données telles quelles.
 */
export function etudeMarcheSegmentee<T extends Obj | undefined>(data: T, brut: unknown, typeProjetBrut: unknown): T {
  if (!data || typeof data !== 'object') return data;
  const d = data as Obj;
  const avant = obj(d.marche_dvf);
  if (!d.marche_dvf) return data;
  const typeProjet = normaliserTypeProjet(typeProjetBrut);
  const seg = obj(obj(obj(obj(brut).core).dvf).segments_dvf);
  const parTypeBrut = seg.version === 'segments-dvf-1' ? obj(seg.parType) : null;
  const perimetre = tx(avant.perimetre_label) ?? tx(obj(seg.perimetre).libelle);
  const periode = tx(obj(seg.periode).libelle);
  // NEUF-ECLN-1 : présent seulement si la fonction d'étude l'a ajouté (sous-interrupteur serveur allumé).
  const reperesEcln = parTypeBrut && obj(seg.neuf_repere_ecln).nature === NATURE_REPERE_ECLN ? obj(obj(seg.neuf_repere_ecln).parType) : null;
  const lireSeg = (s: unknown) => {
    const x = obj(s), f = obj(x.fourchette);
    const ok = x.statut === 'ok';
    return {
      statut: ok ? 'ok' : 'insuffisant', transactions: Math.max(0, Math.round(nb(x.transactions) ?? 0)),
      mediane_eur_m2: ok ? nb(x.mediane) : null, q1_eur_m2: ok ? nb(f.bas) : null, q3_eur_m2: ok ? nb(f.haut) : null,
      du: tx(x.du), au: tx(x.au),
    };
  };
  const parSegment = parTypeBrut
    ? Object.fromEntries(SEGS.map((k) => [k, Object.fromEntries(TYPES.map((t) => [t, lireSeg(obj(parTypeBrut[k])[t])]))]))
    : null;
  // Forme de l'étude compacte attendue par selectionParTypeProjet (MARCHE-TYPE-1) : réutilisée, pas recopiée.
  const etudeCompacte = parTypeBrut ? { perimetre: { libelle: perimetre }, parType: parTypeBrut } : null;
  const selection_type = typeProjet ? selectionParTypeProjet(etudeCompacte, typeProjet) : null;
  const tousBiens: Obj = {
    nb_transactions: avant.nb_transactions ?? null, segments: 'neuf_et_ancien_melanges',
    usage: 'Contexte seulement (volume du marché communal) : neuf et ancien, appartements et maisons MÊLÉS — jamais un prix de sortie.',
    ...(parSegment ? {} : {
      prix_m2_median_tous_biens: avant.prix_m2_median ?? null,
      evolution_prix_pct_tous_biens: avant.evolution_prix_pct ?? null,
    }),
  };
  const prix_de_sortie_neuf = prixDeSortie(parTypeBrut, typeProjet, perimetre, periode, reperesEcln);
  const avecRepere = Array.isArray(prix_de_sortie_neuf.lignes) && (prix_de_sortie_neuf.lignes as Obj[]).some((l) => l.repere_ecln);
  const marche_dvf: Obj = {
    segments: parSegment ? 'separes' : 'non_disponible',
    perimetre: avant.perimetre ?? null, perimetre_label: avant.perimetre_label ?? null,
    nb_transactions_plafonne: avant.nb_transactions_plafonne ?? false,
    periode: parSegment ? { libelle: periode, du: tx(obj(seg.periode).du), au: tx(obj(seg.periode).au) } : null,
    seuil_ventes: SEUIL_VENTES_TYPE,
    par_segment: parSegment,
    ...(parSegment ? {} : { note_segments: 'La source n’a pas renvoyé le détail neuf / ancien par type (fonction d’étude de marché non redéployée) : aucun prix par segment. Dis-le.' }),
    prix_de_sortie_neuf,
    ...(selection_type ? { selection_type } : {}),
    tous_biens: tousBiens,
    ...(parSegment ? { exclusions: seg.exclusions ?? null, limites: Array.isArray(seg.limites) ? seg.limites : [] } : {}),
    avertissement_perimetre:
      'Ce bloc DVF est filtré sur le PÉRIMÈTRE indiqué (commune, ou département en repli) — PAS sur meta.radius_km. '
      + 'Si perimetre = \'departement\', dis qu’aucune médiane communale n’était calculable. '
      + 'Si nb_transactions_plafonne est vrai, écris « au moins N », jamais « N ».',
    consigne_prix_de_sortie: CONSIGNE_PRIX_DE_SORTIE,
    ...(avecRepere ? { consigne_repere_ecln: CONSIGNE_REPERE_ECLN } : {}),
  };
  const constats = Array.isArray(d.constats) ? (d.constats as unknown[]).filter((c) => obj(c).categorie !== 'dvf') : d.constats;
  return { ...d, marche_dvf, ...(Array.isArray(d.constats) ? { constats } : {}) } as unknown as T;
}
