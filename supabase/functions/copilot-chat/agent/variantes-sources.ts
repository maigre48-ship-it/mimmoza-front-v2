// supabase/functions/copilot-chat/agent/variantes-sources.ts
// =============================================================
// FAISA-VARIANTES-1 (10/12/2026) — les trois variantes de `comparer_trois_programmes` ne viennent QUE du calcul.
//
// Constat (FIA-A06 rouge, audit AUDIT-MODULES-1 § 1) : interrupteur éteint, le modèle n'a aucun outil et RÉDIGE les
// programmes (règle 4sexdecies-bis). Interrupteur allumé, l'outil calcule bien, mais il CROIT le modèle sur ses entrées :
// hauteur, emprise, pleine terre, stationnement, mixité, surface du terrain, prix du neuf, foncier, coût de construction
// arrivent dans `input` sans contrôle. Une hauteur « 12 m, art. UC 10, p. 28 » inventée donnait trois programmes faux
// présentés comme calculés.
//
// Ce module (PUR : aucun réseau, aucune base, aucune horloge, aucun modèle) RÉSOUT chaque entrée par sa provenance :
//   1. règles : celles LUES par la synthèse d'urbanisme du tour (`chiffres` de URBA-CHIFFRES-1, ou recalculés par
//      chiffresDepuisSynthese sur ses `regles`), avec article et page ; plafond = enveloppe de la synthèse quand elle a lu
//      l'emprise ET la hauteur (même règle que M03 → M06 : même plafond que le programme M06) ;
//   2. sans synthèse : une règle passée par le modèle n'est retenue que si sa valeur ET son article sont retrouvés dans la
//      sortie d'un outil de LECTURE du tour (get_parcel_plu…) ;
//   3. sinon : une valeur écrite par l'utilisateur dans la conversation est retenue, marquée « déclarée par
//      l’utilisateur, non vérifiée » ;
//   4. sinon : la valeur est ÉCARTÉE (listée avec sa raison) ; une variante sans hauteur ou sans emprise est
//      « non chiffrable » avec la raison lue (jamais de valeur de remplacement).
// Les sorties d'outils qui RECOPIENT les entrées du modèle (calculer_capacite, bilans, cet outil) ne prouvent rien et
// ne sont jamais lues. Le calcul reste celui de variantes-programme.ts (inchangé) ; ce module l'alimente et annote
// chaque variante (hypothèses, règles avec article et page, valeurs déclarées non vérifiées, statut de chiffrage).
// =============================================================
import { valeurInterrupteur } from '../../_shared/config/interrupteurs.ts';
import { chiffresDeDonnees } from '../../_shared/urbanisme/raccordementChiffres.ts';
import { chiffresDepuisSynthese, type ChiffresUrbanisme, type ReferenceHauteur } from '../../_shared/urbanisme/chiffres.ts';
import type { RegleExtraite } from '../../_shared/urbanisme/regles.ts';
import { libelleSeuilSdp, projetDitRehabilitation, rehabilitationNonAppliquee, seuilSdpDe, trancheRehabilitationDe } from './mixite-suite.ts';
import { fr, type MesureHauteur, type RegleHauteur, type RegleMixite, type RegleStationnement } from './capacite.ts';
import {
  calculerTroisProgrammes, PHRASE_CHOIX_SANS_BILAN, SOURCE_VARIANTES_PROGRAMME, SURFACES_TYPOLOGIES, VARIANTES,
  type EntreeTroisProgrammes, type ResultatTroisProgrammes, type Typo, type VarianteCalculee,
} from './variantes-programme.ts';
import type { ResultatOutil } from './types.ts';
import { normaliserTypeProjet, SEUIL_VENTES_TYPE, type TypeLocalDvf, type TypeProjetDvf } from '../../_shared/marche/typeProjetDvf.ts';
// FAISA-VARIANTES-2 : sources conservées pour la conversation (24 h, même parcelle) et valeurs déclarées rattachées à un champ.
import {
  assietteDesTextes, dateSource, parcellesDeLaLigne, trierSourcesConversation, valeursRattachees, type Conservation, type SourceNonReprise, type SourcesConversation, type ValeurRattachee,
} from './variantes-conversation.ts';

/** Champ posé par le SERVEUR dans l'entrée de l'outil (jamais par le modèle : la boucle l'écrase). */
export const CHAMP_SOURCES_TOUR = '_sources_du_tour';
/** Même libellé que MISSION-M06-1 (mission-carte-saisie.ts, MENTION_DECLARE), au singulier. */
export const MENTION_DECLAREE = 'déclarée par l’utilisateur, non vérifiée';
/**
 * Offre des variantes : variable COPILOT_VARIANTES_PROGRAMME_OFFRE. Décision D-A TRANCHÉE par Albé le 11/12/2026
 * (FAISA-VARIANTES-2) : variantes GRATUITES dans le chat — valeur par défaut « chat » (variable absente ou toute autre
 * valeur). « mission » (valeur exacte) reste possible sans code : aperçu des surfaces, bilans dans la mission.
 */
export const INTERRUPTEUR_OFFRE_VARIANTES = 'COPILOT_VARIANTES_PROGRAMME_OFFRE';
export type OffreVariantes = 'chat' | 'mission';
/** Valeur par défaut de COPILOT_VARIANTES_PROGRAMME_OFFRE (décision D-A du 11/12/2026). */
export const OFFRE_VARIANTES_PAR_DEFAUT: OffreVariantes = 'chat';
/** « mission » (valeur exacte) : aperçu des surfaces dans le chat, bilans et recommandation réservés à la mission. Sinon « chat ». */
export function offreVariantes(lire: (k: string) => string | undefined): OffreVariantes {
  return valeurInterrupteur(lire, INTERRUPTEUR_OFFRE_VARIANTES) === 'mission' ? 'mission' : OFFRE_VARIANTES_PAR_DEFAUT;
}

/** Outils de LECTURE dont la sortie peut prouver une valeur. Tout autre outil (calculs qui recopient l'entrée) est ignoré. */
export const OUTILS_DE_LECTURE: ReadonlySet<string> = new Set([
  'synthese_urbanisme', 'get_parcel_plu', 'get_parcel_summary', 'get_parcelle_depuis_adresse',
  'get_etude_marche', 'get_dvf_comparables', 'get_couts_construction',
]);

/** `date` et `parcelle` : seulement pour une sortie d'un tour PRÉCÉDENT reprise (FAISA-VARIANTES-2, interrupteur allumé). */
export interface SortieDuTour { readonly name: string; readonly output: unknown; readonly date?: string; readonly parcelle?: string | null }
export interface SourcesDuTour {
  readonly sorties: readonly SortieDuTour[]; readonly textes_utilisateur: readonly string[]; readonly offre?: OffreVariantes;
  /** ESSAIS-REELS-1 : interrupteurs lus par le SERVEUR (jamais par le modèle) ; absents = éteints, comportement d'avant. */
  readonly essais_reels?: OptionsEssaisReels;
  /**
   * MIXITE-LLS-1 (interrupteur COPILOT_URBA_MIXITE, lu par le SERVEUR) : la mixité sociale LUE par la synthèse d'urbanisme
   * (`mixite`) s'applique aux variantes ; le prix payé par le bailleur écrit par l'utilisateur (€/m² SHAB ou €/logement)
   * est repris. Absent : comportement d'avant.
   */
  readonly mixite_lls?: boolean;
  /**
   * CONSTATS-MEP27-1 (posé par le SERVEUR, seulement avec COPILOT_VARIANTES_PRIX_NEUF_STRICT) : noms des outils de lecture
   * présents dans le rappel « DONNÉES DÉJÀ OBTENUES DANS CETTE CONVERSATION ». Absent : comportement d'avant.
   */
  readonly lectures_rappel?: readonly string[];
  /**
   * FAISA-VARIANTES-3 (interrupteur COPILOT_FAISA_VARIANTES_2, lu par le SERVEUR) : sources des tours précédents
   * reprises (24 h, même parcelle), programme M06 repris, et valeur déclarée RATTACHÉE à un champ. Absent : comportement d'avant.
   */
  readonly faisa_variantes_2?: boolean;
  /**
   * CHAT-FAISA-2 (interrupteur COPILOT_CHAT_FAISA_2, posé par le SERVEUR ; absent : comportement d'avant) : assiette de la
   * conversation (surface = somme des contenances lues de ses parcelles ; sources de ses parcelles reprises) et mixité LUE
   * d'une synthèse de la même zone préférée à une synthèse plus récente qui ne la chiffre pas.
   */
  readonly chat_faisa_2?: boolean;
  /** FAISA-VARIANTES-2 : sorties des tours précédents relues en base par le serveur (seulement interrupteur allumé). */
  readonly conversation?: SourcesConversation;
  /**
   * MENAGE-2 (interrupteur COPILOT_STATIONNEMENT_LLS, posé par le SERVEUR ; absent : comportement d'avant) : les compléments
   * LUS de la règle de stationnement (`complements_stationnement` de la synthèse : logements sociaux, visiteurs et leur
   * seuil, une place pour N m² de SDP) s'appliquent aux variantes ; une valeur du modèle différente est écartée.
   */
  readonly stationnement_lls?: boolean;
}
/** FAISA-VARIANTES-3 : interrupteur serveur de l'apport de FAISA-VARIANTES-2 (valeur exacte « actif » ; éteint par défaut). */
export const INTERRUPTEUR_FAISA_VARIANTES_2 = 'COPILOT_FAISA_VARIANTES_2';
export const faisaVariantes2Actif = (lire: (k: string) => string | undefined): boolean => valeurInterrupteur(lire, INTERRUPTEUR_FAISA_VARIANTES_2) === 'actif';
/** CONSTATS-MEP27-1 — outils de lecture cités dans le bloc de rappel des données déjà obtenues (lignes « ### nom … »). Pure. */
export function lecturesDuRappel(rappel: string | undefined | null): string[] {
  const noms = [...(rappel ?? '').matchAll(/^### (\S+)/gm)].map((m) => m[1]).filter((n) => OUTILS_DE_LECTURE.has(n));
  return [...new Set(noms)];
}
/** Outils dont la réponse est une lecture du marché (étude de marché, ventes DVF). */
const OUTILS_MARCHE: ReadonlySet<string> = new Set(['get_etude_marche', 'get_dvf_comparables']);
export const INTERRUPTEUR_MIXITE_LLS = 'COPILOT_URBA_MIXITE';
export const mixiteLlsActif = (lire: (k: string) => string | undefined): boolean => valeurInterrupteur(lire, INTERRUPTEUR_MIXITE_LLS) === 'actif';

/**
 * MIXITE-LLS-1 — prix HT payé par le bailleur social, ÉCRIT par l'utilisateur (« le bailleur paie 2 100 € HT/m² »,
 * « prix bailleur 150 000 € par logement »). Phrase qui parle du bailleur ou des logements sociaux ; un prix TTC n'est pas
 * repris (la question demande un prix HT). Le DERNIER prix écrit l'emporte. Jamais estimé. Pure.
 */
export function prixBailleurDesTextes(textes: readonly string[]): { valeur: number; unite: 'm2' | 'logement'; extrait: string } | null {
  let trouve: { valeur: number; unite: 'm2' | 'logement'; extrait: string } | null = null;
  const re = /(\d{1,3}(?:[ \u00a0\u202f\u2009.]\d{3})+|\d+)(?:,(\d{1,2}))?\s*(k\s?€|€|euros?)\s*(HT|TTC)?\s*(?:hors\s+taxes?\s*)?(?:\/|par|le|du|au)\s*(m²|m2|m[eè]tre\s+carr[ée]|logement)/gi;
  for (const t of textes) {
    for (const phrase of t.slice(0, 20_000).split(/(?<=[.!?;\n])\s+/)) {
      if (!/bailleur|sociaux|social|\bLLS\b|\bPLAI\b|\bPLUS\b|\bPLS\b|\bBRS\b/i.test(phrase)) continue;
      for (const m of phrase.matchAll(re)) {
        if ((m[4] ?? '').toUpperCase() === 'TTC' || /\bTTC\b/i.test(phrase.slice(m.index ?? 0, (m.index ?? 0) + m[0].length + 6))) continue;
        let v = Number(`${m[1].replace(/[ \u00a0\u202f\u2009.]/g, '')}${m[2] ? `.${m[2]}` : ''}`);
        if (/^k/i.test(m[3])) v *= 1_000;
        const unite = /logement/i.test(m[5]) ? 'logement' as const : 'm2' as const;
        if (!(v > 0) || (unite === 'm2' && (v < 300 || v > 20_000)) || (unite === 'logement' && (v < 10_000 || v > 2_000_000))) continue;
        trouve = { valeur: v, unite, extrait: phrase.replace(/\s+/g, ' ').trim().slice(0, 160) };
      }
    }
  }
  return trouve;
}

/* ───────────────────────── ESSAIS-REELS-1 (13/12/2026) ─────────────────────────
 * Premiers essais réels en production (Ascain AP0350) : (1) sans variante recommandée, aucune variante ne pouvait être
 * retenue (la question de l'outil demandait le prix du terrain, et la variante retenue n'est lue qu'après « Validez-vous
 * la variante … ») ; (3) la médiane DVF communale « tous biens » (neuf et ancien, maisons et appartements mêlés) de
 * get_etude_marche était acceptée comme prix de vente du NEUF (le nombre figurait dans une sortie d'outil de lecture) ;
 * (4) une part de logements sociaux écartée par le code était ensuite dite « confirmée » par le modèle.
 * Trois interrupteurs, ÉTEINTS par défaut (éteints : sortie identique à l'octet). */
export const INTERRUPTEUR_CHOIX_SANS_BILAN = 'COPILOT_VARIANTES_CHOIX_SANS_BILAN';
export const INTERRUPTEUR_PRIX_NEUF_STRICT = 'COPILOT_VARIANTES_PRIX_NEUF_STRICT';
export const INTERRUPTEUR_MIXITE_ECARTEE_DITE = 'COPILOT_VARIANTES_MIXITE_ECARTEE_DITE';
export interface OptionsEssaisReels { readonly choix_sans_bilan?: boolean; readonly prix_neuf_strict?: boolean; readonly mixite_dite?: boolean }
/** Options lues dans l'environnement (valeur exacte « actif »). Pure si `lire` l'est. */
export function optionsEssaisReels(lire: (k: string) => string | undefined): OptionsEssaisReels {
  return {
    choix_sans_bilan: valeurInterrupteur(lire, INTERRUPTEUR_CHOIX_SANS_BILAN) === 'actif',
    prix_neuf_strict: valeurInterrupteur(lire, INTERRUPTEUR_PRIX_NEUF_STRICT) === 'actif',
    mixite_dite: valeurInterrupteur(lire, INTERRUPTEUR_MIXITE_ECARTEE_DITE) === 'actif',
  };
}
/** Début de la raison d'un prix écarté parce qu'il n'est pas un prix de ventes NEUVES d'appartements. */
export const RAISON_PRIX_HORS_NEUF = 'retrouvé seulement hors des ventes NEUVES d’appartements';
/** CONSTATS-MEP27-1 : début commun des raisons « hors neuf » (appartements, maisons, ou les deux selon le type du programme). */
export const PREFIXE_PRIX_HORS_NEUF = 'retrouvé seulement hors des ventes NEUVES';
/** CONSTATS-MEP27-1 : prix de ventes neuves d'un AUTRE type que celui du programme (appartements pour des maisons…). */
export const RAISON_PRIX_AUTRE_TYPE = 'retrouvé seulement dans les ventes NEUVES d’un autre type que celui du programme';
/** Ventes neuves acceptées selon le type du programme (inconnu : appartements, règle d'ESSAIS-REELS-1 inchangée). */
export const ventesNeuvesDuProgramme = (t: TypeProjetDvf | null): string =>
  t === 'individuel' ? 'maisons neuves' : t === 'mixte' ? 'appartements neufs et maisons neuves (dits séparément)' : 'appartements neufs';
const libelleSegmentNeuf = (t: TypeLocalDvf | null): string => (t === 'Maison' ? 'maisons neuves' : t === 'Appartement' ? 'appartements neufs' : 'type non précisé');

export type OrigineValeur = 'lue_reglement' | 'lue_outil' | 'declaree_utilisateur';
export const LIBELLE_ORIGINE: Readonly<Record<OrigineValeur, string>> = {
  lue_reglement: 'lue au règlement par la synthèse d’urbanisme',
  lue_outil: 'retrouvée dans la sortie d’un outil de lecture du tour',
  declaree_utilisateur: MENTION_DECLAREE,
};
export interface ValeurTracee { champ: string; libelle: string; valeur: string; origine: OrigineValeur; reference: string; regle: boolean }
export interface ValeurEcartee { champ: string; libelle: string; valeur_proposee: string; raison: string }
export interface RegleNonChiffree { champ: string; raison: string; reference: string | null }

export interface Resolution {
  /** MIXITE-LLS-1 : état de la règle de mixité de la synthèse (interrupteur allumé et synthèse avec `mixite`). */
  mixite_reglement?: { statut: string; appliquee: boolean; texte: string; reference: string | null };
  /** CONSTATS-MEP27-1 (prix du neuf strict) : type du programme lu, seulement s'il est individuel ou mixte. */
  prix_neuf_type?: { type_programme: TypeProjetDvf; segment: TypeLocalDvf | null };
  entree: EntreeTroisProgrammes | null;
  erreur: string | null;
  synthese_lue: boolean;
  valeurs: ValeurTracee[];
  ecartees: ValeurEcartee[];
  non_chiffrees: RegleNonChiffree[];
  /** FAISA-VARIANTES-2 : présent seulement si le serveur a fourni les sources de la conversation. */
  sources_conversation?: {
    parcelle_courante: string | null;
    reprises: { outil: string; date: string; parcelle: string | null }[];
    non_reprises: SourceNonReprise[];
    programme_m06: Conservation['programme_m06'];
    question_en_attente: Conservation['question_en_attente'];
  };
}

/* ───────────────────────── Lecture sans confiance ───────────────────────── */

type Json = Record<string, unknown>;
const obj = (v: unknown): Json => (v && typeof v === 'object' && !Array.isArray(v) ? v as Json : {});
const fini = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const nb = (v: unknown): number | null => {
  if (fini(v)) return v;
  if (typeof v === 'string' && v.trim() !== '') { const n = Number(v.replace(/[\s  ]/g, '').replace(',', '.')); return Number.isFinite(n) ? n : null; }
  return null;
};
const txt = (v: unknown, max = 200): string | null => (typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : null);
const pageTxt = (p: unknown): string | null => (nb(p) !== null ? `p. ${nb(p)}` : txt(p, 20) ? `p. ${txt(p, 20)!.replace(/^p\.?\s*/i, '')}` : null);
const reference = (article: unknown, page: unknown): string => [txt(article, 80), pageTxt(page)].filter(Boolean).join(', ') || 'référence non repérée';

/**
 * Nombres écrits dans un texte : « 1 487 », « 5 500 € », « 7,5 m », « 500 k€ », « 1,2 M€ ». Les groupes de milliers
 * donnent le nombre entier ET ses morceaux (« 3 120 » → 3120, 3, 120) pour ne rien manquer. Pure.
 */
export function nombresDuTexte(t: string): number[] {
  const out: number[] = [];
  const re = /(\d{1,3}(?:[    ]\d{3})+|\d+)(?:[.,](\d+))?(?:\s*(k\s?€|k\s?euros?|m\s?€|millions?))?/gi;
  for (const m of t.slice(0, 400_000).matchAll(re)) {
    const entier = m[1].replace(/[    ]/g, '');
    let v = Number(`${entier}${m[2] ? `.${m[2]}` : ''}`);
    const suf = (m[3] ?? '').toLowerCase();
    if (suf.startsWith('k')) v *= 1_000; else if (suf.startsWith('m')) v *= 1_000_000;
    if (Number.isFinite(v)) out.push(v);
    if (/[    ]/.test(m[1])) for (const p of m[1].split(/[    ]/)) out.push(Number(p));
  }
  return out;
}

/** Nombres et textes d'une sortie d'outil (profondeur et volume bornés). Pure. */
function parcourir(v: unknown, f: (cle: string, x: unknown) => void, cle = '', prof = 0, compte = { n: 0 }): void {
  if (prof > 14 || compte.n > 60_000) return;
  compte.n++;
  if (Array.isArray(v)) { for (const x of v) parcourir(x, f, cle, prof + 1, compte); return; }
  if (v && typeof v === 'object') { for (const [k, x] of Object.entries(v as Json)) parcourir(x, f, k, prof + 1, compte); return; }
  f(cle, v);
}
function nombresDeSortie(output: unknown): number[] {
  const out: number[] = [];
  parcourir(output, (_k, x) => { if (fini(x)) out.push(x); else if (typeof x === 'string') out.push(...nombresDuTexte(x)); });
  return out;
}
function textesDeSortie(output: unknown): string[] {
  const morceaux: string[] = [];
  parcourir(output, (_k, x) => { if (typeof x === 'string' && /\d/.test(x)) morceaux.push(x.slice(0, 400_000)); });
  return morceaux;
}
/**
 * ESSAIS-REELS-1 (prix du neuf strict) : la valeur figure-t-elle dans la sortie comme prix de ventes NEUVES
 * d'appartements, sur un échantillon suffisant ? Chemin de clés contenant « neuf » ou « vefa » ; refus si le chemin passe
 * par l'ancien, les maisons ou un bloc « tous biens », si un objet englobant déclare des segments mêlés
 * (« neuf_et_ancien_melanges » de get_etude_marche), une source « insuffisant » ou « autre_type » (MARCHE-TYPE-1), ou
 * moins de SEUIL_VENTES_TYPE ventes. NEUF-ECLN-1 : refus aussi sous un repère départemental ECLN
 * (`nature: 'repere_departemental_ecln'`) — un repère à confirmer n'est jamais un prix de sortie lu ; il n'est retenu que
 * si l'utilisateur ÉCRIT le prix qu'il retient (valeur déclarée). Pure.
 */
export function prixNeufDansSortie(output: unknown, v: number, typeProgramme: TypeProjetDvf | null = typeProgrammeDansSortie(output)): boolean {
  return lirePrixNeuf(output, v, typeProgramme).segment !== undefined;
}

/**
 * CONSTATS-MEP27-1 — type du PROGRAMME porté par une sortie de lecture (`prix_de_sortie_neuf.type_projet` de
 * get_etude_marche segmenté, `selection_type.typeProjet` de get_dvf_comparables) ; null si aucun. Pure.
 */
export function typeProgrammeDansSortie(output: unknown): TypeProjetDvf | null {
  let t: TypeProjetDvf | null = null; let compte = 0;
  const marche = (x: unknown, prof: number): void => {
    if (t || prof > 10 || ++compte > 20_000) return;
    if (Array.isArray(x)) { for (const y of x) marche(y, prof + 1); return; }
    if (!x || typeof x !== 'object') return;
    const o = x as Json;
    t = normaliserTypeProjet(o.type_projet) ?? normaliserTypeProjet(o.typeProjet);
    for (const y of Object.values(o)) marche(y, prof + 1);
  };
  marche(output, 0);
  return t;
}

/**
 * Prix du neuf dans une sortie, selon le TYPE DU PROGRAMME (CONSTATS-MEP27-1) : collectif ou type inconnu → appartements
 * neufs (ou valeur neuve sans type, règle d'ESSAIS-REELS-1) ; individuel → maisons neuves ; mixte → l'un ou l'autre, le
 * segment retenu étant dit. `segment` : défini si accepté (null = valeur neuve sans type) ; `autre_type` : segment neuf
 * d'un autre type où la valeur a été retrouvée (refusé). Pure.
 */
export function lirePrixNeuf(output: unknown, v: number, typeProgramme: TypeProjetDvf | null): { segment?: TypeLocalDvf | null; autre_type?: TypeLocalDvf | null } {
  let accepte: TypeLocalDvf | null | undefined; let autre: TypeLocalDvf | null | undefined; let compte = 0;
  const admis = (seg: TypeLocalDvf | null): boolean => typeProgramme === 'individuel' ? seg === 'Maison'
    : typeProgramme === 'mixte' ? seg !== null : seg !== 'Maison';
  const typeDe = (o: Json): TypeLocalDvf | null => {
    for (const k of ['typeRetenu', 'type']) if (o[k] === 'Appartement' || o[k] === 'Maison') return o[k] as TypeLocalDvf;
    return null;
  };
  const marche = (x: unknown, chemin: string[], refus: boolean, seg: TypeLocalDvf | null, prof: number): void => {
    if (accepte !== undefined || prof > 14 || ++compte > 60_000) return;
    if (Array.isArray(x)) { for (const y of x) marche(y, chemin, refus, seg, prof + 1); return; }
    if (x && typeof x === 'object') {
      const o = x as Json;
      const tr = nb(o.transactions ?? o.nb_transactions);
      const r = refus || o.segments === 'neuf_et_ancien_melanges' || o.source === 'insuffisant' || o.source === 'autre_type' || (tr !== null && tr < SEUIL_VENTES_TYPE) || o.nature === 'repere_departemental_ecln';
      const s2 = typeDe(o) ?? seg;
      for (const [k, y] of Object.entries(o)) marche(y, [...chemin, k.toLowerCase()], r, s2, prof + 1);
      return;
    }
    if (refus) return;
    const n = fini(x) ? [x] : typeof x === 'string' ? nombresDuTexte(x) : [];
    if (!n.some((y) => memeValeur(y, v))) return;
    const c = chemin.join('.');
    if (!/neuf|vefa/.test(c) || /ancien|tous|melang|global/.test(c)) return;
    const segment = /maison/.test(c) ? 'Maison' as const : /appartement/.test(c) ? 'Appartement' as const : seg;
    if (admis(segment)) accepte = segment; else if (autre === undefined) autre = segment;
  };
  marche(output, [], false, null, 0);
  return accepte !== undefined ? { segment: accepte } : autre !== undefined ? { autre_type: autre } : {};
}

/** Égalité tolérante (arrondi d'affichage : 0,1 % de la valeur, au moins 0,005). */
export const memeValeur = (a: number, b: number): boolean => Math.abs(a - b) <= Math.max(0.005, Math.abs(b) * 0.001);
const dansListe = (v: number, l: readonly number[]) => l.some((x) => memeValeur(x, v));
const normArticle = (a: string) => a.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/^art(icle|\.)?\s*/, '').replace(/[\s.\-–]+/g, ' ').trim();

/** Genre d'une valeur déclarée : le nombre n'est retenu que s'il est écrit AVEC son unité (« 9 m », « 40 % », « R+2 »). */
export type GenreValeur = 'm' | 'm2' | 'niveaux' | 'pct' | 'eur' | 'places' | 'logements';
const NB = String.raw`(\d{1,3}(?:[ \u00a0\u202f\u2009]\d{3})+|\d+)(?:[.,](\d+))?`;
const MOTIFS_GENRE: Readonly<Record<GenreValeur, RegExp>> = {
  m: new RegExp(`${NB}\\s*(?:m(?![²2a-zà-ü])|m[eè]tres?(?!\\s*carr))`, 'gi'),
  m2: new RegExp(`${NB}\\s*(?:m²|m2\\b|m[eè]tres?\\s*carr)`, 'gi'),
  niveaux: new RegExp(`${NB}\\s*niveaux?`, 'gi'),
  pct: new RegExp(`${NB}\\s*(?:%|pour\\s?cent)`, 'gi'),
  eur: new RegExp(`${NB}\\s*(k\\s?€|k\\s?euros?|m\\s?€|millions?|€|euros?)`, 'gi'),
  places: new RegExp(`${NB}\\s*places?`, 'gi'),
  logements: new RegExp(`${NB}\\s*logements?`, 'gi'),
};
/** Nombres écrits avec l'unité du genre (R+n compte n + 1 niveaux). Pure. */
export function nombresDeclares(textes: readonly string[], genre: GenreValeur): number[] {
  const out: number[] = [];
  for (const t of textes) {
    for (const m of t.slice(0, 50_000).matchAll(MOTIFS_GENRE[genre])) {
      let v = Number(`${m[1].replace(/[ \u00a0\u202f\u2009]/g, '')}${m[2] ? `.${m[2]}` : ''}`);
      const suf = (m[3] ?? '').toLowerCase();
      if (genre === 'eur') { if (suf.startsWith('k')) v *= 1_000; else if (suf.startsWith('m')) v *= 1_000_000; }
      if (Number.isFinite(v)) out.push(v);
    }
    if (genre === 'niveaux') for (const m of t.matchAll(/\bR\s*\+\s*(\d{1,2})\b/gi)) out.push(Number(m[1]) + 1);
  }
  return out;
}
const GENRES: Readonly<Record<string, GenreValeur>> = {
  surface_terrain_m2: 'm2', hauteur_max_m: 'm', niveaux_max: 'niveaux', emprise_sol_max_pct: 'pct', pleine_terre_min_pct: 'pct',
  stationnement: 'places', 'stationnement.places_par_logement_social': 'places', 'stationnement.visiteurs_une_place_pour_n_logements': 'logements',
  mixite_sociale: 'pct', 'mixite_sociale.a_partir_de_logements': 'logements', prix_vente_neuf_eur_m2: 'eur', foncier_eur: 'eur',
  cout_travaux_eur_m2_sdp: 'eur', prix_lls_eur_m2_ht: 'eur', marge_cible_pct: 'pct', prix_lls_eur_logement_ht: 'eur',
};

/* ───────────────────────── Résolution des entrées ───────────────────────── */

const LIBELLES: Readonly<Record<string, string>> = {
  surface_terrain_m2: 'Surface du terrain', hauteur_max_m: 'Hauteur maximale', niveaux_max: 'Nombre de niveaux maximal',
  emprise_sol_max_pct: 'Emprise au sol maximale', pleine_terre_min_pct: 'Pleine terre minimale', stationnement: 'Stationnement (places par logement)',
  'stationnement.places_par_logement_social': 'Stationnement des logements sociaux', 'stationnement.visiteurs_une_place_pour_n_logements': 'Stationnement visiteurs',
  mixite_sociale: 'Mixité sociale (part de logements sociaux)', 'mixite_sociale.a_partir_de_logements': 'Seuil de la mixité sociale',
  enveloppe_sdp_brute_m2: 'Enveloppe constructible (surface de plancher brute)', prix_vente_neuf_eur_m2: 'Prix de vente du neuf',
  foncier_eur: 'Prix du terrain', cout_travaux_eur_m2_sdp: 'Coût de construction', prix_lls_eur_m2_ht: 'Prix de vente au bailleur social', marge_cible_pct: 'Marge cible',
  prix_lls_eur_logement_ht: 'Prix de vente au bailleur social (par logement)',
};
const UNITES: Readonly<Record<string, string>> = {
  surface_terrain_m2: 'm²', hauteur_max_m: 'm', niveaux_max: 'niveau(x)', emprise_sol_max_pct: '%', pleine_terre_min_pct: '%', stationnement: 'place(s) par logement',
  'stationnement.places_par_logement_social': 'place(s) par logement social', 'stationnement.visiteurs_une_place_pour_n_logements': 'logements par place visiteur',
  mixite_sociale: '%', 'mixite_sociale.a_partir_de_logements': 'logements', enveloppe_sdp_brute_m2: 'm²', prix_vente_neuf_eur_m2: '€/m²', foncier_eur: '€',
  cout_travaux_eur_m2_sdp: '€/m² SDP', prix_lls_eur_m2_ht: '€ HT/m²', marge_cible_pct: '% du CA', prix_lls_eur_logement_ht: '€ HT par logement',
};
const ecrire = (champ: string, v: number) => `${fr(v, v % 1 ? 2 : 0)} ${UNITES[champ] ?? ''}`.trim();

/** Mesure de hauteur lue → convention de calculer_capacite (« égout ou acrotère » : égout, la plus prudente). */
export function mesureDe(r: ReferenceHauteur): MesureHauteur {
  return r === 'egout' || r === 'egout_ou_acrotere' ? 'egout' : r === 'acrotere' ? 'acrotere' : r === 'faitage' ? 'faitage' : r === 'absolue' ? 'totale' : 'non_precisee';
}

/** Dernière synthèse d'urbanisme « ok » du tour, ou null. */
export function syntheseDuTour(s: SourcesDuTour): Json | null {
  return derniereSynthese(s.sorties)?.data ?? null;
}
/** Dernière synthèse « ok » d'une liste de sorties (celles du tour passent APRÈS celles des tours précédents). */
function derniereSynthese(sorties: readonly SortieDuTour[]): { data: Json; sortie: SortieDuTour } | null {
  for (let i = sorties.length - 1; i >= 0; i--) {
    const x = sorties[i];
    if (x.name !== 'synthese_urbanisme') continue;
    const o = obj(x.output);
    if (o.status === 'ok' && Array.isArray(obj(o.data).regles)) return { data: obj(o.data), sortie: x };
  }
  return null;
}
/** Mention d'une sortie reprise d'un tour précédent (vide pour une sortie du tour : libellés de FAISA-VARIANTES-1 inchangés). */
const mentionTour = (x: SortieDuTour | undefined): string => (x?.date ? ` du ${dateSource(x.date)} (tour précédent${x.parcelle ? `, parcelle ${x.parcelle}` : ''})` : '');
/** Explication du refus d'une valeur écrite sans champ (FAISA-VARIANTES-2, point 3). */
export const EXPLICATION_SANS_CHAMP = 'valeur écrite par l’utilisateur, mais rattachée à aucun champ explicite : elle n’est pas devinée. ' +
  'Écrivez-la avec le nom du champ (par exemple « emprise au sol 40 % », « hauteur 9 m », « prix de vente 5 500 €/m² », « terrain à 400 000 € ») ' +
  'ou répondez à la question de la mission (M06)';
/** Valeurs chiffrées de la synthèse : `chiffres` si présent (interrupteur COPILOT_URBA_CHIFFRES), sinon recalculés sur ses règles. */
export function chiffresDeLaSynthese(d: Json): ChiffresUrbanisme {
  return chiffresDeDonnees(d.chiffres) ?? chiffresDepuisSynthese({
    regles: d.regles as RegleExtraite[], non_resolues: Array.isArray(d.non_resolues) ? d.non_resolues as never : [],
    lecture_reglement: Object.keys(obj(d.lecture_reglement)).length ? { statut: String(obj(d.lecture_reglement).statut ?? ''), message: txt(obj(d.lecture_reglement).message, 300) } : null,
    regime: txt(d.regime, 40),
  });
}

type ChampRegle = 'hauteur_max_m' | 'niveaux_max' | 'emprise_sol_max_pct' | 'pleine_terre_min_pct';
type ChampChiffres = 'hauteur_max_m' | 'niveaux_max' | 'emprise_max_pct' | 'pleine_terre_pct';
type Montant = 'prix_vente_neuf_eur_m2' | 'foncier_eur' | 'cout_travaux_eur_m2_sdp' | 'prix_lls_eur_m2_ht';

/** Zone d'une synthèse (« UC »), ou null. */
const zoneDe = (d: Json): string | null => txt(obj(d.zone).code, 20) ?? txt(d.zone, 20);
/** Une mixité est LUE (statut « extraite », part chiffrée). */
const mixiteChiffree = (d: Json): boolean => { const m = obj(d.mixite); return m.cle === 'mixite_sociale' && m.statut === 'extraite' && (nb(m.part_pct) ?? 0) > 0; };
/**
 * CHAT-FAISA-2 — synthèse dont la mixité s'applique : `d` si elle la chiffre ; sinon la DERNIÈRE synthèse « ok » de la MÊME
 * zone qui la chiffre (règle LUE à un tour précédent, reprise) ; sinon `d`. Pure.
 */
export function syntheseMixiteLue(sorties: readonly SortieDuTour[], d: Json): Json {
  if (mixiteChiffree(d) || !zoneDe(d)) return d;
  for (let i = sorties.length - 1; i >= 0; i--) {
    const x = sorties[i];
    if (x.name !== 'synthese_urbanisme' || obj(x.output).status !== 'ok') continue;
    const c = obj(obj(x.output).data);
    if (c !== d && zoneDe(c) === zoneDe(d) && mixiteChiffree(c)) return c;
  }
  return d;
}
/**
 * CHAT-FAISA-2 — surface d'une assiette : somme des contenances LUES de chacune de ses parcelles (sortie d'outil portant
 * une seule parcelle), ou null si une parcelle n'a pas de contenance lue (jamais devinée). Pure.
 */
export function surfaceAssiette(assiette: readonly string[], lectures: readonly SortieDuTour[]): { surface: number; source: string } | null {
  const par = new Map<string, number>();
  for (const x of lectures) {
    const p = x.parcelle ? x.parcelle.split('+') : parcellesDeLaLigne(x.name, null, x.output);
    if (p.length !== 1) continue;
    const ref = p[0].slice(-6);
    if (!assiette.includes(ref) || par.has(ref)) continue;
    const d = obj(obj(x.output).data);
    let v: number | null = nb(obj(d.parcelle).surface_m2) ?? nb(obj(d.parcelle).contenance_m2) ?? nb(d.contenance_m2) ?? nb(d.surface_m2);
    if (v === null) parcourir(x.output, (k, y) => { if (v === null && /surface|contenance/i.test(k) && !/plancher|habitable|shab|sdp|emprise|bati|libre/i.test(k) && fini(y) && y > 0) v = y; });
    if (v !== null && v > 0) par.set(ref, v);
  }
  if (!assiette.every((r) => par.has(r))) return null;
  const total = assiette.reduce((t, r) => t + par.get(r)!, 0);
  return { surface: total, source: `assiette de la conversation : ${assiette.map((r) => `${r} ${fr(par.get(r)!)} m²`).join(' + ')} (contenances lues)` };
}

/**
 * Résout chaque entrée de l'outil par sa provenance (voir l'en-tête). `input` = ce que le modèle a passé ; `s` = sorties
 * des outils de lecture du tour et messages de l'utilisateur, fournis par le serveur. Pure et déterministe.
 */
export function resoudreEntrees(input: Record<string, unknown>, s: SourcesDuTour): Resolution {
  // FAISA-VARIANTES-2 (point 1) : sorties des tours précédents (moins de 24 h, même parcelle) AVANT celles du tour.
  // FAISA-VARIANTES-3 : tout l'apport de FAISA-VARIANTES-2 derrière COPILOT_FAISA_VARIANTES_2 (éteint : comportement d'avant à l'octet).
  const f2 = s.faisa_variantes_2 === true;
  // CHAT-FAISA-2 : assiette désignée dans la conversation (null : comportement d'avant).
  const assiette = s.chat_faisa_2 === true ? assietteDesTextes(s.textes_utilisateur) : null;
  const conv = f2 && s.conversation ? (assiette ? trierSourcesConversation(s.conversation, s.sorties, s.textes_utilisateur, { assiette })
    : trierSourcesConversation(s.conversation, s.sorties, s.textes_utilisateur)) : null;
  const sorties: readonly SortieDuTour[] = conv ? [...conv.retenues, ...s.sorties] : s.sorties;
  const lectures = sorties.filter((x) => OUTILS_DE_LECTURE.has(x.name) && obj(x.output).status !== 'error');
  const parSortie = lectures.map((x) => ({ name: x.name + mentionTour(x), nombres: nombresDeSortie(x.output), textes: null as string[] | null, output: x.output }));
  const textesDe = (i: number) => (parSortie[i].textes ??= textesDeSortie(parSortie[i].output).map(normArticle));
  const declares = new Map<GenreValeur, number[]>();
  const nombresUtilisateur = (g: GenreValeur) => declares.get(g) ?? (declares.set(g, nombresDeclares(s.textes_utilisateur, g)), declares.get(g)!);
  const valeurs: ValeurTracee[] = [], ecartees: ValeurEcartee[] = [], nonChiffrees: RegleNonChiffree[] = [];
  const tracer = (champ: string, v: number, origine: OrigineValeur, ref: string, regle: boolean) =>
    valeurs.push({ champ, libelle: LIBELLES[champ] ?? champ, valeur: ecrire(champ, v), origine, reference: ref, regle });
  // FAISA-VARIANTES-2 (point 3) : une valeur « déclarée » doit être RATTACHÉE à son champ (question structurée de la
  // mission, ou libellé écrit au contact de la valeur) ; écrite avec son unité mais sans champ, elle est refusée, expliquée.
  const rattachees: ValeurRattachee[] = f2 ? valeursRattachees(s.textes_utilisateur, conv?.question_en_attente ?? null) : [];
  const rattachee = (v: number, champ: string): ValeurRattachee | undefined => rattachees.find((r) => r.champ === champ && memeValeur(r.valeur, v));
  const ecarter = (champ: string, v: unknown, raison: string) => {
    const o = obj(v);
    const n = nb(o.valeur ?? o.part_lls_pct ?? o.places_par_logement ?? v);
    const sansChamp = f2 && n !== null && !rattachee(n, champ) && dansListe(n, nombresUtilisateur(GENRES[champ] ?? 'pct'));
    ecartees.push({ champ, libelle: LIBELLES[champ] ?? champ, valeur_proposee: n !== null ? ecrire(champ, n) : JSON.stringify(v ?? null).slice(0, 80), raison: sansChamp ? `${raison} — ${EXPLICATION_SANS_CHAMP}` : raison });
  };
  // Éteint : règle d'avant (valeur écrite quelque part dans les messages de l'utilisateur, avec son unité).
  const declaree = (v: number, champ: string) => (f2 ? rattachee(v, champ) !== undefined : dansListe(v, nombresUtilisateur(GENRES[champ] ?? 'pct')));
  /**
   * Nom de l'outil de lecture dont la sortie contient la valeur ; pour une règle (article donné), la valeur doit être
   * écrite dans le MÊME texte que l'article, dans les 600 caractères qui suivent sa mention (« Article UC 9 … 40 % »).
   */
  const trouvee = (v: number, article: string | null): string | null => {
    for (let i = 0; i < parSortie.length; i++) {
      if (!dansListe(v, parSortie[i].nombres)) continue;
      if (article === null) return parSortie[i].name;
      const a = normArticle(article);
      if (a.length < 2) continue;
      const re = new RegExp(`(^|[^a-z0-9])${a.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![a-z0-9])`, 'g');
      for (const t of textesDe(i)) {
        for (const m of t.matchAll(re)) if (dansListe(v, nombresDuTexte(t.slice((m.index ?? 0) + m[0].length, (m.index ?? 0) + m[0].length + 600)))) return parSortie[i].name;
      }
    }
    return null;
  };
  const declarer = (champ: string, v: number, regle: boolean) => tracer(champ, v, 'declaree_utilisateur', f2 ? `message de l’utilisateur — ${rattachee(v, champ)?.par ?? 'champ non rattaché'}` : 'message de l’utilisateur', regle);

  const syn = derniereSynthese(sorties);
  const d = syn?.data ?? null;
  const mentionSyn = mentionTour(syn?.sortie);
  const ch = d ? chiffresDeLaSynthese(d) : null;
  const parcelle = obj(d?.parcelle), env = obj(d?.enveloppe);

  // ── Surface du terrain : contenance lue (ou somme de contenances lues), sinon celle de la synthèse, sinon déclarée ──
  let surface: number | null = null; let sourceSurface: string | null = null;
  const m06 = conv?.programme_m06 ?? null;
  const sModele = nb(input.surface_terrain_m2);
  const surfacesLues: number[] = [];
  for (const x of lectures) parcourir(x.output, (k, v) => { if (/surface|contenance/i.test(k) && !/plancher|habitable|shab|sdp|emprise|bati/i.test(k) && fini(v) && v > 0 && !surfacesLues.includes(v)) surfacesLues.push(v); });
  const sommeDe = (v: number): boolean => {
    const l = surfacesLues.slice(0, 12);
    for (let m = 1; m < 1 << l.length; m++) {
      let bits = 0, t = 0;
      l.forEach((x, i) => { if (m & (1 << i)) { bits++; t += x; } });
      if (bits >= 2 && bits <= 4 && memeValeur(t, v)) return true;
    }
    return false;
  };
  // CHAT-FAISA-2 : assiette de la conversation dont TOUTES les parcelles ont une contenance lue → leur somme.
  const sAssiette = assiette ? surfaceAssiette(assiette, lectures) : null;
  if (sAssiette) {
    surface = sAssiette.surface; sourceSurface = sAssiette.source;
    tracer('surface_terrain_m2', surface, 'lue_outil', sourceSurface, false);
    if (sModele !== null && !memeValeur(surface, sModele)) ecarter('surface_terrain_m2', sModele, `différente de la surface de l’assiette (${sAssiette.source})`);
  } else if (sModele !== null && sModele > 0 && (dansListe(sModele, surfacesLues) || sommeDe(sModele))) {
    surface = sModele; sourceSurface = dansListe(sModele, surfacesLues) ? 'contenance lue par un outil du tour' : 'somme des contenances lues par les outils du tour';
    tracer('surface_terrain_m2', sModele, 'lue_outil', sourceSurface, false);
  } else if (nb(parcelle.surface_m2) !== null || nb(env.surface_terrain_m2) !== null) {
    surface = nb(parcelle.surface_m2) ?? nb(env.surface_terrain_m2)!;
    sourceSurface = `contenance cadastrale (synthèse d’urbanisme${txt(parcelle.idu, 20) ? `, ${txt(parcelle.idu, 20)}` : ''})${mentionSyn}`;
    tracer('surface_terrain_m2', surface, 'lue_outil', sourceSurface, false);
    if (sModele !== null && !memeValeur(surface, sModele)) ecarter('surface_terrain_m2', sModele, 'ni lue par un outil du tour ni somme de contenances lues : contenance de la synthèse retenue');
  } else if (sModele !== null && sModele > 0 && declaree(sModele, 'surface_terrain_m2')) {
    surface = sModele; sourceSurface = `surface ${MENTION_DECLAREE}`; declarer('surface_terrain_m2', sModele, false);
  } else if (m06 && m06.surface_terrain_m2 !== null && (sModele === null || memeValeur(sModele, m06.surface_terrain_m2))) {
    // FAISA-VARIANTES-2 : contenance lue par M01 dans la mission dont le programme M06 est repris (même parcelle, moins de 24 h).
    surface = m06.surface_terrain_m2; sourceSurface = `contenance cadastrale lue par la mission (M01, programme M06 du ${dateSource(m06.date)}, parcelle ${m06.parcelle})`;
    tracer('surface_terrain_m2', surface, 'lue_outil', sourceSurface, false);
  } else if (sModele !== null) ecarter('surface_terrain_m2', sModele, 'non lue par un outil du tour ni écrite par l’utilisateur');

  // ── Règles chiffrées (hauteur, niveaux, emprise, pleine terre) ──
  const regle = (champ: ChampRegle, champCh: ChampChiffres): RegleHauteur | null => {
    const m = obj(input[champ]); const vm = nb(m.valeur);
    if (ch) {
      const c = ch[champCh];
      if (c && fini(c.valeur)) {
        const ref = reference(c.source.article, c.source.page);
        tracer(champ, c.valeur, 'lue_reglement', `${ref}${c.source.document ? ` — ${c.source.document}` : ''}${mentionSyn ? ` — synthèse d’urbanisme${mentionSyn}` : ''}`, true);
        if (vm !== null && !memeValeur(vm, c.valeur)) ecarter(champ, m, `différente de la valeur lue au règlement (${ecrire(champ, c.valeur)}, ${ref}) : valeur lue retenue`);
        const base: RegleHauteur = { valeur: c.valeur, article: c.source.article, page: c.source.page };
        return champ === 'hauteur_max_m' ? { ...base, mesure: mesureDe((c as unknown as { reference: ReferenceHauteur }).reference) } : base;
      }
      const nc = ch.non_chiffres.find((x) => x.champ === champCh);
      if (nc && champ !== 'niveaux_max') nonChiffrees.push({ champ, raison: nc.raison, reference: nc.article || nc.page !== null ? reference(nc.article, nc.page) : null });
      if (vm !== null && vm > 0 && declaree(vm, champ)) { declarer(champ, vm, true); return { valeur: vm, article: null, page: null, ...(champ === 'hauteur_max_m' && typeof m.mesure === 'string' ? { mesure: m.mesure as MesureHauteur } : {}) }; }
      if (vm !== null) ecarter(champ, m, `non lue par la synthèse d’urbanisme${nc ? ` (${nc.raison})` : ''} et non écrite par l’utilisateur`);
      return null;
    }
    if (vm === null || vm <= 0) return null;
    const art = txt(m.article, 80);
    const outil = art ? trouvee(vm, art) : null;
    const mesure = champ === 'hauteur_max_m' && typeof m.mesure === 'string' ? { mesure: m.mesure as MesureHauteur } : {};
    if (outil) {
      tracer(champ, vm, 'lue_outil', `${reference(m.article, m.page)} (référence transmise par l’assistant ; valeur et article retrouvés dans la sortie de ${outil})`, true);
      return { valeur: vm, article: art, page: (m.page as string | number | null) ?? null, ...mesure };
    }
    if (declaree(vm, champ)) { declarer(champ, vm, true); return { valeur: vm, article: null, page: null, ...mesure }; }
    ecarter(champ, m, 'aucune synthèse d’urbanisme au tour ; valeur et article non retrouvés dans une sortie d’outil de lecture, ni écrits par l’utilisateur');
    return null;
  };
  const hauteur = regle('hauteur_max_m', 'hauteur_max_m');
  const niveaux = regle('niveaux_max', 'niveaux_max');
  const emprise = regle('emprise_sol_max_pct', 'emprise_max_pct');
  const pleine = regle('pleine_terre_min_pct', 'pleine_terre_pct');

  /** Valeur secondaire d'une règle retenue : retrouvée avec l'article de la règle, ou déclarée, sinon écartée. */
  const secondaire = (champ: string, v: unknown, article: string | null): number | null => {
    const n = nb(v); if (n === null) return null;
    const outil = article ? trouvee(n, article) : null;
    if (outil) { tracer(champ, n, 'lue_outil', `${article} (valeur retrouvée dans la sortie de ${outil})`, true); return n; }
    if (declaree(n, champ)) { declarer(champ, n, true); return n; }
    ecarter(champ, v, 'non retrouvée avec l’article de la règle dans une sortie d’outil de lecture, ni écrite par l’utilisateur'); return null;
  };

  // ── Stationnement : règle lue par la synthèse, sinon même contrôle que les autres règles ──
  let stationnement: RegleStationnement | null = null;
  const stM = obj(input.stationnement);
  const rSt = d ? (d.regles as unknown[]).map(obj).find((r) => r.cle === 'stationnement_par_logement' && r.statut === 'extraite' && fini(r.valeur)) : undefined;
  if (rSt) {
    const c = obj(rSt.citation); const ref = reference(c.article, c.page); const v = rSt.valeur as number;
    tracer('stationnement', v, 'lue_reglement', `${ref}${txt(c.document, 160) ? ` — ${txt(c.document, 160)}` : ''}${mentionSyn ? ` — synthèse d’urbanisme${mentionSyn}` : ''}`, true);
    if (nb(stM.places_par_logement) !== null && !memeValeur(nb(stM.places_par_logement)!, v)) ecarter('stationnement', stM, `différente de la valeur lue au règlement (${ref}) : valeur lue retenue`);
    stationnement = { places_par_logement: v, article: txt(c.article, 80), page: nb(c.page) ?? txt(c.page, 20) };
  } else if (nb(stM.places_par_logement) !== null) {
    const v = nb(stM.places_par_logement)!; const art = txt(stM.article, 80);
    const outil = art ? trouvee(v, art) : null;
    if (outil) { tracer('stationnement', v, 'lue_outil', `${reference(stM.article, stM.page)} (référence transmise par l’assistant ; retrouvée dans la sortie de ${outil})`, true); stationnement = { places_par_logement: v, article: art, page: (stM.page as string | number | null) ?? null }; }
    else if (declaree(v, 'stationnement')) { declarer('stationnement', v, true); stationnement = { places_par_logement: v, article: null, page: null }; }
    else ecarter('stationnement', stM, 'règle de stationnement non lue (ni synthèse, ni sortie d’outil de lecture avec son article, ni message de l’utilisateur)');
  }
  // MENAGE-2 (interrupteur COPILOT_STATIONNEMENT_LLS ; éteint : cSt null, rien ne change) : compléments LUS de la règle
  // (Ascain UC 12 : logement social 1 place, visiteurs 1 pour 3 logements au-delà de 3, une place pour 60 m² de SDP).
  // Une valeur lue prime sur celle du modèle (écartée si différente) ; non lue : contrôle d'avant sur la valeur du modèle.
  const cSt = s.stationnement_lls === true && rSt && stationnement ? obj(rSt.complements_stationnement) : null;
  const socLu = cSt ? nb(cSt.places_par_logement_social) : null;
  const visLu = cSt ? nb(cSt.visiteurs_une_place_pour_n_logements) : null;
  if (stationnement) {
    const art = stationnement.article ?? null;
    const ref = reference(stationnement.article, stationnement.page);
    const lu = (champ: string, v: number, modele: unknown): number => {
      tracer(champ, v, 'lue_reglement', `${ref} — complément de la règle de stationnement lu par la synthèse d’urbanisme${mentionSyn}`, true);
      if (nb(modele) !== null && !memeValeur(nb(modele)!, v)) ecarter(champ, modele, `différente de la valeur lue au règlement (${ref}) : valeur lue retenue`);
      return v;
    };
    const soc = socLu !== null ? lu('stationnement.places_par_logement_social', socLu, stM.places_par_logement_social)
      : stM.places_par_logement_social !== undefined && stM.places_par_logement_social !== null ? secondaire('stationnement.places_par_logement_social', stM.places_par_logement_social, art) : null;
    const vis = visLu !== null ? lu('stationnement.visiteurs_une_place_pour_n_logements', visLu, stM.visiteurs_une_place_pour_n_logements)
      : stM.visiteurs_une_place_pour_n_logements !== undefined && stM.visiteurs_une_place_pour_n_logements !== null ? secondaire('stationnement.visiteurs_une_place_pour_n_logements', stM.visiteurs_une_place_pour_n_logements, art) : null;
    const seuilVis = cSt && visLu !== null ? nb(cSt.visiteurs_au_dela_de_logements) : null;
    const m2Place = cSt ? nb(cSt.une_place_pour_m2_sdp) : null;
    stationnement = { ...stationnement, ...(soc !== null ? { places_par_logement_social: soc } : {}), ...(vis !== null ? { visiteurs_une_place_pour_n_logements: vis } : {}),
      ...(seuilVis !== null ? { visiteurs_au_dela_de_logements: seuilVis } : {}), ...(m2Place !== null && m2Place > 0 ? { une_place_pour_m2_sdp: m2Place } : {}) };
  }

  // ── Mixité sociale : absente de la synthèse → sortie d'outil de lecture (avec son article) ou déclaration ──
  let mixite: RegleMixite | null = null;
  const mx = obj(input.mixite_sociale); const part = nb(mx.part_lls_pct);
  // MIXITE-LLS-1 (interrupteur) : la règle LUE par la synthèse prime ; « à vérifier », « ambiguë » ou « non trouvée » : seule
  // une part ÉCRITE par l'utilisateur s'applique (déclarée, non vérifiée) — jamais celle du modèle, jamais « confirmée ».
  // CHAT-FAISA-2 : synthèse plus récente qui ne CHIFFRE pas la mixité → règle LUE d'une synthèse de la même zone retenue.
  const dMx = s.chat_faisa_2 === true && d ? syntheseMixiteLue(sorties, d) : d;
  const mxSyn = s.mixite_lls === true && dMx ? obj(dMx.mixite) : null;
  let mixiteReglement: Resolution['mixite_reglement'];
  if (mxSyn && mxSyn.cle === 'mixite_sociale') {
    const c = obj(mxSyn.citation); const ref = Object.keys(c).length ? reference(c.article, c.page) : null;
    const pLue = nb(mxSyn.part_pct); const seuil = obj(mxSyn.seuil);
    const statutLu = txt(mxSyn.statut, 20) ?? 'non_trouvee';
    // MIXITE-SUITE-1 : seuil en m² de SDP comparé à la SDP de chaque variante ; cas de la réhabilitation lu, appliqué
    // seulement si l'utilisateur dit que son projet est une réhabilitation (sinon signalé).
    const sSdp = seuilSdpDe(mxSyn.seuil);
    const rehabLue = trancheRehabilitationDe(mxSyn);
    const rehabSignal = rehabLue ? ` ; ${rehabilitationNonAppliquee(rehabLue)}` : '';
    if (rehabLue && projetDitRehabilitation(s.textes_utilisateur)) {
      tracer('mixite_sociale.rehabilitation', rehabLue.logements_sociaux, 'lue_reglement', `${rehabLue.reference} (« ${rehabLue.texte} ») — projet dit « réhabilitation » par l’utilisateur`, true);
      mixite = { part_lls_pct: 0, article: txt(c.article, 80), page: nb(c.page) ?? txt(c.page, 20), arrondi_regle: null, tranche_rehabilitation: rehabLue };
      if (part !== null && part > 0) ecarter('mixite_sociale', mx, `projet dit « réhabilitation » : le cas de la réhabilitation lu au règlement (${rehabLue.reference}) remplace la part générale`);
      mixiteReglement = { statut: 'extraite', appliquee: true, reference: rehabLue.reference,
        texte: `Mixité sociale — cas de la réhabilitation LU au règlement (${rehabLue.reference}) : « ${rehabLue.texte} », appliqué parce que vous dites que le projet est une réhabilitation${pLue !== null ? ` (la part générale de ${fr(pLue, 1)} % ne s’applique pas à une réhabilitation)` : ''}${rehabLue.par_tranche_logements && rehabLue.par_tranche_sdp_m2 ? ' ; [H] le plus exigeant des deux (« ou ») retenu' : ''} ; logements sociaux comptés au prix payé par le bailleur, jamais au prix du libre.` };
    } else if (statutLu === 'extraite' && pLue !== null && pLue > 0 && (seuil.unite !== 'm2_sdp' || (s.mixite_lls === true && sSdp))) {
      tracer('mixite_sociale', pLue, 'lue_reglement', `${ref ?? 'référence non repérée'}${txt(c.document, 160) ? ` — ${txt(c.document, 160)}` : ''}`, true);
      const aPartir = nb(seuil.a_partir_de_logements);
      if (aPartir !== null) tracer('mixite_sociale.a_partir_de_logements', aPartir, 'lue_reglement', `${ref ?? ''} (« ${txt(seuil.texte, 60) ?? ''} »)`.trim(), true);
      if (sSdp) tracer('mixite_sociale.a_partir_de_sdp_m2', sSdp.valeur_m2, 'lue_reglement', `${ref ?? ''} (« ${sSdp.texte ?? ''} »)`.trim(), true);
      const arr = mxSyn.arrondi === 'superieur' || mxSyn.arrondi === 'inferieur' || mxSyn.arrondi === 'plus_proche' ? mxSyn.arrondi : null;
      mixite = { part_lls_pct: pLue, a_partir_de_logements: aPartir, article: txt(c.article, 80), page: nb(c.page) ?? txt(c.page, 20), arrondi_regle: arr, ...(sSdp ? { a_partir_de_sdp: sSdp } : {}) };
      if (part !== null && !memeValeur(part, pLue)) ecarter('mixite_sociale', mx, `différente de la part lue au règlement (${ecrire('mixite_sociale', pLue)}, ${ref}) : part lue retenue`);
      mixiteReglement = { statut: 'extraite', appliquee: true, reference: ref,
        texte: `Mixité sociale LUE au règlement (${ref}) : ${fr(pLue, 1)} %${mxSyn.assiette === 'surface_plancher' ? ' de la surface de plancher ([H] appliquée au nombre de logements : même surface moyenne par logement)' : mxSyn.assiette === 'logements' ? ' des logements' : ''}${aPartir !== null ? `, dès ${fr(aPartir)} logements` : sSdp ? `, ${libelleSeuilSdp(sSdp)} (seuil comparé à la SDP de chaque variante)` : ', sans seuil lu'} ; logements sociaux comptés au prix payé par le bailleur, jamais au prix du libre${s.mixite_lls === true ? rehabSignal : ''}.` };
    } else {
      const raison = statutLu === 'non_trouvee' ? 'aucune règle de mixité sociale trouvée dans les pages lues (ce n’est pas une absence de règle)'
        : seuil.unite === 'm2_sdp' ? `seuil exprimé en m² de surface de plancher (« ${txt(seuil.texte, 60) ?? ''} ») : non comparé automatiquement aux variantes`
          : `règle ${statutLu === 'ambigue' ? 'ambiguë' : 'à vérifier'}${txt(mxSyn.raison, 200) ? ` (${txt(mxSyn.raison, 200)})` : ''}`;
      if (part !== null && part > 0 && declaree(part, 'mixite_sociale')) { declarer('mixite_sociale', part, true); mixite = { part_lls_pct: part, article: null, page: null }; }
      else if (part !== null && part > 0) ecarter('mixite_sociale', mx, `synthèse d’urbanisme : ${raison} ; part non écrite par l’utilisateur — non appliquée, jamais « confirmée »`);
      if (mixite && mx.a_partir_de_logements !== undefined && mx.a_partir_de_logements !== null) {
        const sl = nb(mx.a_partir_de_logements);
        if (sl !== null && declaree(sl, 'mixite_sociale.a_partir_de_logements')) { declarer('mixite_sociale.a_partir_de_logements', sl, true); mixite = { ...mixite, a_partir_de_logements: sl }; }
      }
      mixiteReglement = { statut: statutLu, appliquee: !!mixite, reference: ref,
        texte: `Mixité sociale : ${raison}${ref ? ` (${ref})` : ''} — ${mixite ? `part ${MENTION_DECLAREE} appliquée` : 'aucune part appliquée'} ; jamais « confirmée » : à vérifier au règlement et au document graphique${rehabSignal}.` };
    }
  } else if (part !== null && part > 0) {
    const art = txt(mx.article, 80); const outil = art ? trouvee(part, art) : null;
    if (outil) { tracer('mixite_sociale', part, 'lue_outil', `${reference(mx.article, mx.page)} (référence transmise par l’assistant ; retrouvée dans la sortie de ${outil})`, true); mixite = { part_lls_pct: part, article: art, page: (mx.page as string | number | null) ?? null }; }
    else if (declaree(part, 'mixite_sociale')) { declarer('mixite_sociale', part, true); mixite = { part_lls_pct: part, article: null, page: null }; }
    else ecarter('mixite_sociale', mx, 'part de logements sociaux non retrouvée avec son article dans une sortie d’outil de lecture, ni écrite par l’utilisateur');
    if (mixite && mx.a_partir_de_logements !== undefined && mx.a_partir_de_logements !== null) {
      const seuil = secondaire('mixite_sociale.a_partir_de_logements', mx.a_partir_de_logements, mixite.article ?? null);
      if (seuil !== null) mixite = { ...mixite, a_partir_de_logements: seuil };
    }
  }

  // ── Enveloppe (reculs appliqués) : celle de la synthèse, aux conditions de M03 → M06 (emprise ET hauteur lues) ──
  let enveloppe: EntreeTroisProgrammes['enveloppe_sdp_brute_m2'] = null;
  const sdpEnv = (env.statut === 'calculee' || env.statut === 'partielle') && nb(env.emprise_max_m2) !== null && nb(env.hauteur_max_m) !== null ? nb(env.surface_plancher_brute_m2) : null;
  if (sdpEnv !== null && sdpEnv > 0 && surface !== null && nb(env.surface_terrain_m2) !== null && memeValeur(nb(env.surface_terrain_m2)!, surface)) {
    const src = `enveloppe de la synthèse d’urbanisme${mentionSyn} (${txt(env.statut, 20)}, reculs appliqués ; même plafond que le programme M06)`;
    enveloppe = { valeur: sdpEnv, source: src }; tracer('enveloppe_sdp_brute_m2', sdpEnv, 'lue_outil', src, true);
  } else if (m06 && hauteur && emprise && surface !== null && (m06.surface_terrain_m2 === null || memeValeur(m06.surface_terrain_m2, surface))) {
    // FAISA-VARIANTES-2 : sans enveloppe de synthèse, le programme M06 repris (même parcelle, moins de 24 h) PLAFONNE la
    // capacité (il ne l'augmente jamais : le moteur retient le plus petit des deux, hauteur et emprise étant résolues).
    const src = `plafond du programme M06 (mission du ${dateSource(m06.date)}, parcelle ${m06.parcelle})`;
    enveloppe = { valeur: m06.sdp_m2, source: src }; tracer('enveloppe_sdp_brute_m2', m06.sdp_m2, 'lue_outil', src, true);
  }
  if (input.enveloppe_sdp_brute_m2 !== undefined && input.enveloppe_sdp_brute_m2 !== null && !(enveloppe && memeValeur(nb(obj(input.enveloppe_sdp_brute_m2).valeur) ?? -1, enveloppe.valeur))) {
    ecarter('enveloppe_sdp_brute_m2', input.enveloppe_sdp_brute_m2, enveloppe ? 'différente de l’enveloppe de la synthèse : enveloppe de la synthèse retenue' : 'aucune enveloppe calculée par une synthèse d’urbanisme du tour pour cette surface');
  }

  // ── Prix, foncier, coûts : sortie d'outil de lecture (marché, coûts), sinon déclaration de l'utilisateur ──
  const montant = (champ: Montant): { valeur: number; source: string; base?: 'TTC' | 'HT' | null } | null => {
    const m = obj(input[champ]); const v = nb(m.valeur ?? input[champ]);
    if (v === null || v <= 0) return null;
    const base = m.base === 'HT' || m.base === 'TTC' ? { base: m.base as 'HT' | 'TTC' } : {};
    const strict = champ === 'prix_vente_neuf_eur_m2' && s.essais_reels?.prix_neuf_strict === true;
    const brut = trouvee(v, null);
    // CONSTATS-MEP27-1 : le segment accepté suit le type du programme (lu dans la sortie, sinon dans une autre lecture du tour).
    const typeTour = strict ? (lectures.map((x) => typeProgrammeDansSortie(x.output)).find((t) => t !== null) ?? null) : null;
    const lus = strict ? lectures.map((x) => ({ name: x.name, type: typeProgrammeDansSortie(x.output) ?? typeTour, r: lirePrixNeuf(x.output, v, typeProgrammeDansSortie(x.output) ?? typeTour) })) : [];
    const retenu = lus.find((x) => x.r.segment !== undefined);
    const outil = strict ? (retenu?.name ?? null) : brut;
    if (strict && !outil && brut && !declaree(v, champ)) {
      const autre = lus.find((x) => x.r.autre_type !== undefined);
      if (autre && autre.type) {
        ecarter(champ, m, `${RAISON_PRIX_AUTRE_TYPE} : valeur retrouvée dans la sortie de ${autre.name} comme prix des ${libelleSegmentNeuf(autre.r.autre_type ?? null)}, alors que le programme est ${autre.type} (prix accepté : ${ventesNeuvesDuProgramme(autre.type)}) — ce n’est pas le prix de vente du neuf de ce programme (prix du neuf : insuffisant)`);
        if (autre.type !== 'collectif') prixNeufType = { type_programme: autre.type, segment: null };
        return null;
      }
      if (typeTour === 'individuel' || typeTour === 'mixte') {
        ecarter(champ, m, `${PREFIXE_PRIX_HORS_NEUF} de ${ventesNeuvesDuProgramme(typeTour)} (programme ${typeTour}) : valeur retrouvée dans la sortie de ${brut}, mais comme médiane tous biens (neuf et ancien, maisons et appartements mêlés), prix de l’ancien ou sur moins de ${SEUIL_VENTES_TYPE} ventes — ce n’est pas un prix de vente du neuf (prix du neuf : insuffisant)`);
        prixNeufType = { type_programme: typeTour, segment: null };
        return null;
      }
      ecarter(champ, m, `${RAISON_PRIX_HORS_NEUF} : valeur retrouvée dans la sortie de ${brut}, mais comme médiane tous biens (neuf et ancien, maisons et appartements mêlés), prix de l’ancien ou des maisons, ou sur moins de ${SEUIL_VENTES_TYPE} ventes — ce n’est pas un prix de vente du neuf (prix du neuf : insuffisant)`);
      return null;
    }
    if (strict && retenu && (retenu.type === 'individuel' || retenu.type === 'mixte')) {
      prixNeufType = { type_programme: retenu.type, segment: retenu.r.segment ?? null };
      tracer(champ, v, 'lue_outil', `sortie de ${outil} — prix des ${libelleSegmentNeuf(retenu.r.segment ?? null)} (programme ${retenu.type}${retenu.type === 'mixte' ? ' : appartements et maisons neufs dits séparément' : ''})${txt(m.source, 80) && txt(m.source, 80) !== outil ? ` (source indiquée par l’assistant : ${txt(m.source, 80)})` : ''}`, false);
      return { valeur: v, source: `${outil} (valeur retrouvée dans sa sortie, ${libelleSegmentNeuf(retenu.r.segment ?? null)})`, ...base };
    }
    if (outil) { tracer(champ, v, 'lue_outil', `sortie de ${outil}${txt(m.source, 80) && txt(m.source, 80) !== outil ? ` (source indiquée par l’assistant : ${txt(m.source, 80)})` : ''}`, false); return { valeur: v, source: `${outil} (valeur retrouvée dans sa sortie)`, ...base }; }
    if (declaree(v, champ)) { declarer(champ, v, false); return { valeur: v, source: MENTION_DECLAREE, ...base }; }
    ecarter(champ, m, `non retrouvé dans la sortie d’un outil de lecture du tour (${[...new Set(lectures.map((x) => x.name))].join(', ') || 'aucun'}) ni écrit par l’utilisateur`);
    return null;
  };
  let prixNeufType: Resolution['prix_neuf_type'];
  const prix = montant('prix_vente_neuf_eur_m2');
  const foncier = montant('foncier_eur');
  const cout = montant('cout_travaux_eur_m2_sdp');
  let prixLls = montant('prix_lls_eur_m2_ht');
  // MIXITE-LLS-1 : prix payé par le bailleur DÉJÀ écrit par l'utilisateur (€/m² SHAB ou €/logement), jamais estimé.
  let prixLlsLogement: EntreeTroisProgrammes['prix_lls_eur_logement_ht'] = null;
  if (s.mixite_lls === true && !prixLls) {
    const pb = prixBailleurDesTextes(s.textes_utilisateur);
    if (pb && pb.unite === 'm2') { prixLls = { valeur: pb.valeur, source: MENTION_DECLAREE, base: 'HT' }; declarer('prix_lls_eur_m2_ht', pb.valeur, false); }
    else if (pb) { prixLlsLogement = { valeur: pb.valeur, source: MENTION_DECLAREE }; declarer('prix_lls_eur_logement_ht', pb.valeur, false); }
  }
  const margeM = nb(input.marge_cible_pct);
  let marge: number | null = null;
  if (margeM !== null) {
    if (declaree(margeM, 'marge_cible_pct')) { marge = margeM; declarer('marge_cible_pct', margeM, false); }
    else ecarter('marge_cible_pct', margeM, 'non écrite par l’utilisateur : marge cible par défaut du moteur de bilan');
  }

  const sourcesConv = conv ? { sources_conversation: {
    parcelle_courante: conv.parcelle_courante,
    reprises: conv.retenues.map((x) => ({ outil: x.name, date: x.date, parcelle: x.parcelle })),
    non_reprises: conv.non_reprises, programme_m06: conv.programme_m06, question_en_attente: conv.question_en_attente,
  } } : {};
  if (surface === null) {
    return { entree: null, erreur: 'Surface du terrain non lue : appelle d’abord get_parcel_summary ou synthese_urbanisme sur la parcelle ; ne l’estime pas.', synthese_lue: !!d, valeurs, ecartees, non_chiffrees: nonChiffrees, ...sourcesConv };
  }
  const entree: EntreeTroisProgrammes = {
    surface_terrain_m2: surface, source_surface: sourceSurface,
    hauteur_max_m: hauteur, niveaux_max: niveaux, emprise_sol_max_pct: emprise, pleine_terre_min_pct: pleine,
    stationnement, mixite_sociale: mixite, enveloppe_sdp_brute_m2: enveloppe,
    prix_vente_neuf_eur_m2: prix, foncier_eur: foncier, cout_travaux_eur_m2_sdp: cout, prix_lls_eur_m2_ht: prixLls,
    ...(prixLlsLogement ? { prix_lls_eur_logement_ht: prixLlsLogement } : {}),
    commune_insee: txt(parcelle.code_insee, 10) ?? txt(input.commune_insee, 10), marge_cible_pct: marge,
  };
  return { entree, erreur: null, synthese_lue: !!d, valeurs, ecartees, non_chiffrees: nonChiffrees, ...(mixiteReglement ? { mixite_reglement: mixiteReglement } : {}), ...(prixNeufType ? { prix_neuf_type: prixNeufType } : {}), ...sourcesConv };
}

/* ───────────────────────── Variantes annotées ───────────────────────── */

export type StatutChiffrage = 'chiffree' | 'surfaces_seules' | 'non_chiffrable';
export interface VarianteSourcee extends VarianteCalculee {
  statut_chiffrage: StatutChiffrage;
  motif_non_chiffrable: string | null;
  hypotheses_variante: string[];
  regles_variante: { regle: string; valeur: string; reference: string; origine: string }[];
  valeurs_declarees_non_verifiees: string[];
}
export interface ResultatSource extends Omit<ResultatTroisProgrammes, 'variantes'> {
  variantes: VarianteSourcee[];
  provenance: { valeurs: ValeurTracee[]; ecartees: ValeurEcartee[]; regles_non_chiffrees: RegleNonChiffree[]; synthese_lue: boolean; sources_conversation?: Resolution['sources_conversation'] };
  provenance_markdown: string;
  offre: OffreVariantes;
}

const pct = (x: number) => `${Math.round(x * 100)} %`;
const LIGNES_BILAN = /^\| (CA HT|Coût total HT|Résultat|Marge \/ CA HT|TRI du projet|Charge foncière admissible)/;
const MENTION_DECLAREES = 'déclarées par l’utilisateur, non vérifiées';

/** FAISA-VARIANTES-2 : sources des tours précédents reprises ou non (avec leur date et leur raison). Vide sans sources de conversation. */
function markdownSourcesConversation(res: Resolution): string[] {
  const c = res.sources_conversation;
  if (!c || (!c.reprises.length && !c.non_reprises.length && !c.programme_m06)) return [];
  return [
    '', `**Sources des tours précédents (moins de 24 h, même parcelle${c.parcelle_courante ? ` : ${c.parcelle_courante}` : ''})**`,
    ...c.reprises.map((x) => `- ${x.outil} du ${dateSource(x.date)} : reprise`),
    ...(c.programme_m06 ? [`- programme M06 du ${dateSource(c.programme_m06.date)} (parcelle ${c.programme_m06.parcelle}) : repris`] : []),
    ...c.non_reprises.map((x) => `- ${x.outil} du ${dateSource(x.date)} : non reprise — ${x.raison}`),
  ];
}

/** Calcul des trois variantes à partir des seules valeurs résolues ; annotation de chaque variante. Pure. */
export function calculerVariantesSourcees(input: Record<string, unknown>, s: SourcesDuTour, offre: OffreVariantes = 'chat'): { erreur: string; resolution: Resolution } | ResultatSource {
  const res = resoudreEntrees(input, s);
  if (!res.entree) {
    // FAISA-VARIANTES-2 : le refus dit aussi pourquoi les données des tours précédents n'ont pas été reprises (périmées, autre parcelle).
    const nr = res.sources_conversation?.non_reprises ?? [];
    const motifs = [...new Set(nr.map((x) => x.raison))];
    return { erreur: `${res.erreur ?? 'entrées non résolues'}${motifs.length ? ` Données des tours précédents non reprises : ${motifs.join(' ; ')}.` : ''}`, resolution: res };
  }
  const r = calculerTroisProgrammes(res.entree);
  const reglesTracees = res.valeurs.filter((v) => v.regle);
  const declarees = res.valeurs.filter((v) => v.origine === 'declaree_utilisateur').map((v) => `${v.libelle} : ${v.valeur} (${MENTION_DECLAREE})`);
  // Raison de « non chiffrable » : règles bloquantes (hauteur, emprise) groupées par raison lue, puis valeurs écartées.
  const parRaison = new Map<string, string[]>();
  for (const n of res.non_chiffrees.filter((x) => x.champ === 'hauteur_max_m' || x.champ === 'emprise_sol_max_pct')) {
    const k = `${n.raison}${n.reference ? ` (${n.reference})` : ''}`;
    parRaison.set(k, [...(parRaison.get(k) ?? []), (LIBELLES[n.champ] ?? n.champ).toLowerCase()]);
  }
  const raisonsBloquantes = [...parRaison].map(([raison, champs]) => `${champs.join(' et ')} non chiffrée${champs.length > 1 ? 's' : ''} : ${raison}`);
  const ecartRegles = res.ecartees.filter((e) => ['hauteur_max_m', 'niveaux_max', 'emprise_sol_max_pct'].includes(e.champ));
  const ecarteesRegles = ecartRegles.length ? [`valeurs proposées par l’assistant écartées faute de lecture (${ecartRegles.map((e) => `${e.libelle.toLowerCase()} ${e.valeur_proposee}`).join(', ')})`] : [];

  const variantes: VarianteSourcee[] = r.variantes.map((v) => {
    const def = VARIANTES.find((x) => x.code === v.code)!;
    const mix = (Object.keys(def.mix) as Typo[]).map((k) => `${k} ${pct(def.mix[k]!)} (${SURFACES_TYPOLOGIES[k]} m²)`).join(', ');
    const statut: StatutChiffrage = !v.disponible ? 'non_chiffrable' : v.bilan && v.bilan.statut === 'ok' && v.bilan.resultat_eur !== null ? 'chiffree' : 'surfaces_seules';
    const raisons = [...raisonsBloquantes, ...ecarteesRegles];
    const motif = statut === 'non_chiffrable'
      ? `non chiffrable — ${raisons.length ? raisons.join(' ; ') : (v.motif_indisponible ?? 'règle manquante').replace(/^non disponible\s*:\s*/, '')}. Aucune valeur de remplacement n’est supposée.`
      : null;
    return {
      ...v,
      statut_chiffrage: statut, motif_non_chiffrable: motif,
      hypotheses_variante: [
        `[H] ${pct(def.utilisation)} du plafond de surface de plancher (convention de l’outil : A 60 %, B 80 %, C 100 %).`,
        `[H] Répartition du nombre de logements : ${mix}.`,
        ...r.hypotheses,
      ],
      regles_variante: reglesTracees.map((x) => ({ regle: x.libelle, valeur: x.valeur, reference: x.reference, origine: LIBELLE_ORIGINE[x.origine] })),
      valeurs_declarees_non_verifiees: declarees,
    };
  });

  // Tableau du code + lignes de provenance (statut, hypothèses propres, règles avec article et page, valeurs déclarées).
  let tableau = r.tableau_markdown;
  const cellule = (t: string) => t.replace(/\|/g, '/').replace(/\n/g, ' ');
  if (offre === 'mission') {
    // Aperçu : ni ligne de bilan, ni risque chiffré en euros (ils relèvent du bilan de la mission).
    for (const v of variantes) { v.risques = v.risques.filter((x) => !/€/.test(x)); v.risques_majeurs = v.risques_majeurs.filter((x) => !/€/.test(x)); }
    tableau = tableau.split('\n').filter((l) => !LIGNES_BILAN.test(l))
      .map((l) => (l.startsWith('| Risques |') ? `| Risques | ${variantes.map((v) => cellule(!v.disponible ? 'non disponible' : [...v.risques_majeurs.map((x) => `⚠ ${x}`), ...v.risques].join(' ') || 'aucun relevé par le code (risques financiers : dans la mission)')).join(' | ')} |` : l))
      .join('\n');
  }
  const regTxt = reglesTracees.map((x) => `${x.libelle.replace(/ \(.*\)$/, '')} ${x.valeur} (${x.origine === 'declaree_utilisateur' ? MENTION_DECLAREE : x.reference.split(' — ')[0]})`).join(' ; ') || 'aucune règle lue';
  const chiffrage = (v: VarianteSourcee) => v.statut_chiffrage === 'chiffree' ? 'chiffrée par le code'
    : v.statut_chiffrage === 'surfaces_seules' ? `surfaces chiffrées ; bilan non calculé${offre === 'mission' ? ' dans le chat (mission)' : ''}` : v.motif_non_chiffrable!;
  tableau += '\n' + [
    `| Chiffrage | ${variantes.map((v) => cellule(chiffrage(v))).join(' | ')} |`,
    `| Hypothèses propres | ${variantes.map((v) => cellule(v.hypotheses_variante.slice(0, 2).join(' ').replace(/\[H\] /g, ''))).join(' | ')} |`,
    `| Règles appliquées (article, page) | ${variantes.map(() => cellule(regTxt)).join(' | ')} |`,
    `| Valeurs ${MENTION_DECLAREES} | ${variantes.map(() => cellule(declarees.join(' ; ') || 'aucune')).join(' | ')} |`,
  ].join('\n');

  const provenance_markdown = [
    '**Provenance des valeurs (contrôle du code)**',
    ...res.valeurs.map((v) => `- ${v.libelle} : ${v.valeur} — ${LIBELLE_ORIGINE[v.origine]} (${v.reference})`),
    ...(res.non_chiffrees.length ? ['', '**Règles non chiffrées (raison lue)**', ...res.non_chiffrees.map((n) => `- ${LIBELLES[n.champ] ?? n.champ} : ${n.raison}${n.reference ? ` (${n.reference})` : ''}`)] : []),
    ...(res.ecartees.length ? ['', '**Valeurs proposées par l’assistant et écartées par le code**', ...res.ecartees.map((e) => `- ${e.libelle} ${e.valeur_proposee} : ${e.raison}`)] : []),
    ...markdownSourcesConversation(res),
  ].join('\n');

  let recommandation = r.recommandation;
  let question = r.question_validation;
  const a_citer = { ...r.a_citer };
  for (const v of variantes) a_citer[`${v.code}.chiffrage`] = chiffrage(v);
  // ── ESSAIS-REELS-1 (interrupteurs posés par le serveur ; éteints : rien ne change) ──
  const er = s.essais_reels ?? {};
  let contraintes = r.contraintes_non_verifiees;
  const prixHorsNeuf = res.ecartees.some((e) => e.champ === 'prix_vente_neuf_eur_m2' && (e.raison.startsWith(PREFIXE_PRIX_HORS_NEUF) || e.raison.startsWith(RAISON_PRIX_AUTRE_TYPE)));
  // CONSTATS-MEP27-1 : programme individuel ou mixte lu (sinon : appartements neufs, textes d'ESSAIS-REELS-1 inchangés).
  const typeNeuf = er.prix_neuf_strict === true ? res.prix_neuf_type?.type_programme ?? null : null;
  if (er.prix_neuf_strict === true && prixHorsNeuf && !r.recommandation.variante) {
    question = typeNeuf
      ? `Les ventes de ${ventesNeuvesDuProgramme(typeNeuf)} lues ne suffisent pas pour fixer un prix de sortie de ce programme ${typeNeuf} (ni la médiane communale tous biens, ni le prix ${typeNeuf === 'individuel' ? 'des appartements neufs' : 'de l’ancien'} n’en sont un) : à quel prix de vente au m² (TTC) partez-vous pour ${typeNeuf === 'individuel' ? 'ces maisons neuves' : 'ces logements neufs, appartements et maisons dits séparément'} (programmes neufs comparables, grille du commercialisateur), ou souhaitez-vous que je lise les ventes de ${ventesNeuvesDuProgramme(typeNeuf)} du secteur ?`
      : 'Les ventes d’appartements NEUFS lues ne suffisent pas pour fixer un prix de sortie (la médiane communale tous biens n’en est pas un) : à quel prix de vente au m² (TTC) partez-vous pour ces logements neufs (programmes neufs comparables, grille du commercialisateur), ou souhaitez-vous que je lise les ventes d’appartements neufs du secteur ?';
    contraintes = [...contraintes, typeNeuf
      ? `Prix de vente du neuf : insuffisant — la valeur proposée n’est pas un prix de ventes de ${ventesNeuvesDuProgramme(typeNeuf)} (programme ${typeNeuf} ; médiane tous biens, ancien${typeNeuf === 'individuel' ? ' ou appartements' : ''}) ; aucun chiffre d’affaires n’est calculé sur elle.`
      : 'Prix de vente du neuf : insuffisant — la valeur proposée n’est pas un prix de ventes neuves d’appartements (médiane tous biens, ancien ou maisons) ; aucun chiffre d’affaires n’est calculé sur elle.'];
  }
  if (typeNeuf === 'mixte' && res.prix_neuf_type?.segment) {
    const seg = res.prix_neuf_type.segment === 'Maison' ? ['maisons neuves', 'appartements neufs'] : ['appartements neufs', 'maisons neuves'];
    contraintes = [...contraintes, `Programme mixte : le prix de vente retenu est celui des ${seg[0]} ; celui des ${seg[1]} se dit SÉPARÉMENT (jamais une médiane mêlée). Les variantes appliquent ce seul prix à tous leurs logements : à corriger si les ${seg[1]} se vendent à un autre prix.`];
  }
  // CONSTATS-MEP27-1 (même interrupteur) : l'étude de marché (ou les ventes DVF) a déjà répondu dans ce tour ou figure dans
  // le rappel des données déjà obtenues, et aucun prix du neuf n'en sort : ne plus proposer de la (re)lire ; proposer la
  // saisie du prix par l'utilisateur ou une recherche sur un périmètre plus large.
  if (er.prix_neuf_strict === true && !res.entree!.prix_vente_neuf_eur_m2 && !r.recommandation.variante) {
    const lus = new Set([...s.sorties.filter((x) => OUTILS_MARCHE.has(x.name) && obj(x.output).status !== 'error').map((x) => x.name), ...(s.lectures_rappel ?? []).filter((n) => OUTILS_MARCHE.has(n))]);
    // Seule la proposition de la question de base (variantes-programme.ts) est remplacée ; celle de la question du mode
    // strict (« … que je lise les ventes d’appartements neufs du secteur ? ») est figée par mep-27-interactions (test 1).
    const offre = /, ou souhaitez-vous que je lise l’étude de marché du secteur \?$/;
    if (lus.size && offre.test(question)) {
      const ventes = ventesNeuvesDuProgramme(typeNeuf);
      const deja = lus.has('get_etude_marche') ? 'l’étude de marché du secteur, déjà lue, n’en donne pas' : 'les ventes DVF du secteur, déjà lues, n’en donnent pas';
      question = question.replace(offre, ` (${deja} d’utilisable), ou souhaitez-vous que je cherche les ventes ${/^[aeiouy]/.test(ventes) ? 'd’' : 'de '}${ventes} sur un périmètre plus large (rayon ou période plus longs) ?`);
    }
  }
  const mx = res.ecartees.find((e) => e.champ === 'mixite_sociale');
  if (er.mixite_dite === true && mx) {
    contraintes = [...contraintes, `Mixité sociale : la part proposée (${mx.valeur_proposee}) n’a été ni lue au règlement par un outil du tour ni écrite par l’utilisateur — elle n’est PAS appliquée aux variantes ni au bilan et ne se présente jamais comme « confirmée ». Pour l’appliquer : que l’utilisateur écrive la part, le seuil et l’article du règlement (« article …, N % de logements sociaux dès M logements ») et le prix HT au m² payé par le bailleur ; sans ce prix, le bilan donne le prix d’équilibre des logements sociaux.`];
  }
  // ── MIXITE-LLS-1 (interrupteur ; éteint : `mixite_reglement` absent, rien ne change) ──
  if (s.mixite_lls === true && res.mixite_reglement) {
    contraintes = [...contraintes, res.mixite_reglement.texte];
    const sansPrix = variantes.filter((v) => v.disponible && (v.surfaces?.logements_sociaux ?? 0) > 0 && !res.entree!.prix_lls_eur_m2_ht && !res.entree!.prix_lls_eur_logement_ht);
    if (sansPrix.length && res.entree!.prix_vente_neuf_eur_m2) {
      const eq = sansPrix.filter((v) => v.bilan?.prix_lls_equilibre_m2_ht_eur !== null && v.bilan?.prix_lls_equilibre_m2_ht_eur !== undefined)
        .map((v) => `${v.code} ${fr(v.bilan!.prix_lls_equilibre_m2_ht_eur!)} € HT/m² SHAB`);
      question = `${sansPrix.map((v) => `${v.code} : ${v.surfaces!.logements_sociaux} logement(s) social(aux) sur ${v.surfaces!.logements}`).join(' ; ')} (${res.mixite_reglement.appliquee && res.mixite_reglement.statut === 'extraite' ? `mixité lue au règlement, ${res.mixite_reglement.reference ?? 'référence non repérée'}` : `part ${MENTION_DECLAREE}`}). ` +
        'Quel prix de vente HT le bailleur social vous paiera-t-il pour ces logements — en € HT par m² habitable (SHAB) ou en € HT par logement ? Sans ce prix, aucun bilan n’est calculé (les logements sociaux ne sont jamais comptés au prix du libre)' +
        (eq.length ? ` ; prix d’équilibre calculé par le moteur (résultat nul) : ${eq.join(', ')}.` : '.');
      contraintes = [...contraintes, 'Prix de vente au bailleur social : non fourni — bilans des variantes avec logements sociaux non calculés ; aucun prix bailleur n’est supposé.'];
    }
  }
  const disponibles = variantes.filter((v) => v.disponible && v.programme_studio).map((v) => v.code);
  if (er.choix_sans_bilan === true && offre !== 'mission' && !r.recommandation.variante && disponibles.length) {
    const liste = disponibles.length === 1 ? disponibles[0] : `${disponibles.slice(0, -1).join(', ')} ou ${disponibles[disponibles.length - 1]}`;
    question = `${question.replace(/\s+$/, '')} ${PHRASE_CHOIX_SANS_BILAN} (${liste}) : dites par exemple « je retiens la ${disponibles[Math.min(1, disponibles.length - 1)]} » ; son bilan sera complété quand la donnée manquante sera fournie.`;
  }
  if (offre === 'mission') {
    for (const v of variantes) v.bilan = null;
    for (const k of Object.keys(a_citer)) if (/\.(resultat|marge_sur_ca|charge_fonciere_admissible)$/.test(k)) delete a_citer[k];
    recommandation = { variante: null, niveau: 'aucune', regle: r.recommandation.regle, critere: 'offre « mission »',
      texte: 'Aperçu : les surfaces des trois variantes sont calculées ci-dessus. Les bilans, la comparaison et la recommandation sont produits dans la mission (programme M06 et bilan M13).' };
    question = 'Souhaitez-vous que je prépare la mission qui chiffre et compare ces trois programmes (programme et bilan) ?';
  }
  const { variantes: _v, ...reste } = r;
  return {
    ...reste, variantes, recommandation, question_validation: question, tableau_markdown: tableau, a_citer, contraintes_non_verifiees: contraintes,
    provenance: { valeurs: res.valeurs, ecartees: res.ecartees, regles_non_chiffrees: res.non_chiffrees, synthese_lue: res.synthese_lue, ...(res.sources_conversation ? { sources_conversation: res.sources_conversation } : {}) },
    provenance_markdown, offre,
  };
}

/** Sources du tour posées par le serveur dans l'entrée (lecture sans confiance ; absentes : aucune source). */
export function sourcesDeLEntree(input: Record<string, unknown>): SourcesDuTour {
  const o = obj(input[CHAMP_SOURCES_TOUR]);
  return {
    sorties: Array.isArray(o.sorties) ? (o.sorties as unknown[]).map(obj).filter((x) => typeof x.name === 'string').map((x) => ({ name: x.name as string, output: x.output })) : [],
    textes_utilisateur: Array.isArray(o.textes_utilisateur) ? (o.textes_utilisateur as unknown[]).filter((t): t is string => typeof t === 'string') : [],
    offre: o.offre === 'mission' ? 'mission' : 'chat',
    ...(o.essais_reels && typeof o.essais_reels === 'object' ? { essais_reels: {
      choix_sans_bilan: obj(o.essais_reels).choix_sans_bilan === true, prix_neuf_strict: obj(o.essais_reels).prix_neuf_strict === true, mixite_dite: obj(o.essais_reels).mixite_dite === true,
    } } : {}),
    ...(o.mixite_lls === true ? { mixite_lls: true } : {}),
    ...(Array.isArray(o.lectures_rappel) ? { lectures_rappel: (o.lectures_rappel as unknown[]).filter((n): n is string => typeof n === 'string' && OUTILS_DE_LECTURE.has(n)) } : {}),
    // FAISA-VARIANTES-3 : interrupteur COPILOT_FAISA_VARIANTES_2 posé par le serveur (absent : comportement d'avant).
    ...(o.faisa_variantes_2 === true ? { faisa_variantes_2: true } : {}),
    ...(o.chat_faisa_2 === true ? { chat_faisa_2: true } : {}),
    // MENAGE-2 : interrupteur COPILOT_STATIONNEMENT_LLS posé par le serveur (absent : comportement d'avant).
    ...(o.stationnement_lls === true ? { stationnement_lls: true } : {}),
    ...(o.conversation && typeof obj(o.conversation).maintenant === 'string' && Array.isArray(obj(o.conversation).lignes) ? { conversation: {
      maintenant: obj(o.conversation).maintenant as string,
      lignes: (obj(o.conversation).lignes as unknown[]).map(obj).filter((l) => typeof l.name === 'string' && typeof l.cree_le === 'string')
        .map((l) => ({ name: l.name as string, input: l.input ?? null, output: l.output ?? null, cree_le: l.cree_le as string })),
    } } : {}),
  };
}

/**
 * Exécuteur de `comparer_trois_programmes` (interrupteur allumé) : entrées résolues par provenance, jamais crues.
 * Sources et offre : posées par le serveur dans `input[CHAMP_SOURCES_TOUR]` ; absentes, aucune valeur du modèle n'est
 * retenue — un appel hors du chat ne peut donc pas faire passer une valeur inventée.
 */
export function executerComparerProgrammesSources(input: Record<string, unknown>): ResultatOutil {
  const sources = sourcesDeLEntree(input);
  const { [CHAMP_SOURCES_TOUR]: _s, ...entreeModele } = input;
  const r = calculerVariantesSourcees(entreeModele, sources, sources.offre ?? 'chat');
  if ('erreur' in r) return { status: 'error', source: SOURCE_VARIANTES_PROGRAMME, message: r.erreur };
  return {
    status: 'ok', source: SOURCE_VARIANTES_PROGRAMME,
    data: {
      ...r,
      consigne: 'Présente dans cet ordre : règles utilisées (« regles_citees », avec article et page), plafond, « tableau_markdown » TEL QUEL, ' +
        '« recommandation.texte » TEL QUEL avec sa règle de choix, hypothèses [H], « contraintes_non_verifiees », « provenance_markdown » TEL QUEL, puis « question_validation » (une seule question). ' +
        'Ne refais aucun calcul et n’écris aucun chiffre absent du résultat ; une valeur « non disponible » le reste ; une variante « non chiffrable » se présente avec sa raison, sans chiffre de remplacement ; ' +
        `une valeur « ${MENTION_DECLAREE} » garde cette mention. Les valeurs écartées par le code ne se réutilisent pas. N’écris jamais « conforme ». ` +
        'Les variantes ne sont ni implantées ni dessinées : après validation, propose de préparer la 3D du programme validé (programme_studio).',
    },
  };
}

/** Garde de fin de tour (interrupteur allumé) : programmes demandés, outil non abouti, programmes rédigés → avis (jamais réécrits). */
export const AVIS_PROGRAMMES_REDIGES = '\n\n_[Contrôle Mimmoza : les programmes ci-dessus sont rédigés par l’assistant, ils n’ont pas été calculés par l’outil ' +
  '« trois programmes ». Ne les utilisez pas tels quels : redemandez « propose trois programmes » sur la parcelle.]_';
export function programmesCalculesAuTour(appels: ReadonlyArray<{ name: string; status?: string }>): boolean {
  return appels.some((a) => a.name === 'comparer_trois_programmes' && a.status === 'success');
}
