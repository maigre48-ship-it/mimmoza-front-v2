// src/spaces/promoteur/bilan-promoteur/basePrixEtude.ts
// =============================================================================
// BILAN-BASCULE-3 (10/12/2026) — base du prix de vente et TVA, ENREGISTRÉES AVEC L'ÉTUDE.
//
// Stockage : les hypothèses de l'étude sont déjà enregistrées dans le navigateur sous
// `mimmoza.bilan.assumptions.<étude>` (userStorage, JSON de l'objet `ass` de la page).
// Les champs ci-dessous voyagent DANS cet objet (aucune nouvelle clé, aucune migration) :
//   · base_prix              'HT' | 'TTC'  — base dans laquelle le prix /m² a été saisi ;
//   · base_prix_a_confirmer  true          — étude ancienne lue HT, en attente du choix d'Albé ;
//   · base_prix_confirmee_le 'AAAA-MM-JJ'  — date du choix (bandeau ou sélecteur) ;
//   · tva_lots               { logements: 20 | 10 | 5.5 } — taux de TVA par lot de recettes.
//
// Règles (modes « parallele » / « unique » seulement ; mode éteint : rien n'est lu ni écrit) :
//   · étude ANCIENNE (hypothèses enregistrées sans `base_prix`) → lue HT, prix JAMAIS converti,
//     bandeau « Prix saisi avant le 10/12/2026 : lu comme HT. Confirmer HT ou TTC » ;
//   · étude sans hypothèses enregistrées (nouvelle) → TTC (décision q. 3 du 09/12, comme le chat) ;
//   · objet sans `base_prix` passé directement aux fonctions → TTC (convention de BILAN-BASCULE-2).
// Fonctions pures : aucun montant inventé, aucun appel réseau.
// =============================================================================
import { DEFAUTS } from '../../../../supabase/functions/_shared/finance/bilan/defauts.ts';

export type BasePrix = 'HT' | 'TTC';

/** Champs ajoutés à l'objet d'hypothèses de l'étude (stockage existant). */
export interface SaisiePrixEtude {
  readonly base_prix?: BasePrix;
  readonly base_prix_a_confirmer?: boolean;
  readonly base_prix_confirmee_le?: string;
  readonly tva_lots?: { readonly logements?: number };
}

/** Lots de recettes de la page « Bilan promoteur ». La page ne sépare pas libre / social : un seul lot. */
export const LOTS_RECETTES_PAGE = [{ cle: 'logements', libelle: 'Logements' }] as const;
export type CleLotRecettes = typeof LOTS_RECETTES_PAGE[number]['cle'];

export interface TauxTvaLot {
  readonly pct: number;
  readonly libelle: string;
  /** Cas d'application, en clair. */
  readonly cas: string;
  /** Article du CGI applicable. */
  readonly article: string;
  /** Où l'article a été vérifié (doctrine administrative publiée). */
  readonly verifie: string;
}

/**
 * Taux proposés, chacun sourcé (vérifiés le 10/12/2026 sur bofip.impots.gouv.fr, doctrine qui cite le CGI).
 * Cas non proposés faute de source vérifiée dans cette mission : PSLA, ventes en bloc de logements sociaux
 * à un organisme HLM (5,5 % / 10 % selon le financement) — la page n'a d'ailleurs pas de lot social.
 */
export const TAUX_TVA_LOTS: readonly TauxTvaLot[] = [
  { pct: 20, libelle: '20 % — taux normal', cas: 'vente de logements neufs, cas général', article: 'CGI, art. 278', verifie: 'BOI-TVA-LIQ-20 : « Il est fixé à 20 % pour la France métropolitaine et la Corse »' },
  { pct: 10, libelle: '10 % — logement intermédiaire', cas: 'livraison à une personne morale de logements intermédiaires loués comme résidence principale, sous plafonds de ressources et de loyers, dans les communes ou ensembles visés (plus de 25 % de logements sociaux)', article: 'CGI, art. 279-0 bis A', verifie: 'BOI-TVA-IMM-30 (version du 08/07/2026), § 10' },
  { pct: 5.5, libelle: '5,5 % — accession sociale ANRU / QPV', cas: "accession sociale à la propriété, résidence principale, sous plafonds de prix et de ressources, logement dans un quartier ANRU / QPV ou à moins de 300 m de sa limite (ensemble immobilier à moins de 500 m)", article: 'CGI, art. 278 sexies, I-7° et III-2°', verifie: 'BOI-TVA-IMM-20-20-20 (en vigueur au 21/10/2026), I, § 1' },
];

/** Taux par défaut d'un lot de logements : taux normal du moteur unique (20 %). */
export const TVA_LOT_DEFAUT_PCT: number = DEFAUTS.tvaRecettePct.valeur;

export const TEXTE_BANDEAU_BASE_PRIX = 'Prix saisi avant le 10/12/2026 : lu comme HT. Confirmer HT ou TTC';

/** Taux admis (liste sourcée ci-dessus), sinon null. */
export function tvaAdmise(v: unknown): number | null {
  return typeof v === 'number' && TAUX_TVA_LOTS.some((t) => t.pct === v) ? v : null;
}

export const tauxTvaLot = (pct: number): TauxTvaLot | null => TAUX_TVA_LOTS.find((t) => t.pct === pct) ?? null;

const lire = (a: object): SaisiePrixEtude => a as SaisiePrixEtude;

/** Base déclarée dans l'objet (null si absente ou illisible). */
export function baseDeclaree(a: object): BasePrix | null {
  const b = lire(a).base_prix;
  return b === 'HT' || b === 'TTC' ? b : null;
}

/** Base du prix de l'étude : celle enregistrée, sinon TTC (convention BILAN-BASCULE-2). */
export const basePrixEtude = (a: object): BasePrix => baseDeclaree(a) ?? 'TTC';

/** Taux de TVA déclaré pour un lot (null si absent ou non admis). */
export function tvaDeclaree(a: object, lot: CleLotRecettes = 'logements'): number | null {
  return tvaAdmise(lire(a).tva_lots?.[lot]);
}

/** Taux de TVA retenu pour un lot : celui enregistré, sinon 20 %. */
export const tvaLotEtude = (a: object, lot: CleLotRecettes = 'logements'): number => tvaDeclaree(a, lot) ?? TVA_LOT_DEFAUT_PCT;

/** true quand le bandeau « Confirmer HT ou TTC » doit s'afficher. */
export const baseAConfirmer = (a: object): boolean => lire(a).base_prix_a_confirmer === true;

/** Clés de la saisie du prix retirées de `merged` avant d'être reposées depuis l'objet relu. */
const CLES_SAISIE_PRIX = ['base_prix', 'base_prix_a_confirmer', 'base_prix_confirmee_le', 'tva_lots'] as const;

/**
 * Hydratation (modes « parallele » / « unique ») : `merged` = hypothèses de la page après fusion avec les défauts,
 * `saved` = l'objet relu du stockage (null si l'étude n'avait rien d'enregistré).
 */
export function hydraterSaisiePrix<A extends object>(merged: A, saved: object | null): A & SaisiePrixEtude {
  // Copie puis retrait des 4 clés de la saisie du prix (BILAN-BASE-2 : remplace une déstructuration à variables inutilisées).
  const sortie: Record<string, unknown> = { ...(merged as Record<string, unknown>) };
  for (const cle of CLES_SAISIE_PRIX) delete sortie[cle];
  const s = saved ? lire(saved) : null;
  const base = s ? baseDeclaree(s) : null;
  if (!s) sortie.base_prix = 'TTC';
  else if (base === null) { sortie.base_prix = 'HT'; sortie.base_prix_a_confirmer = true; }
  else {
    sortie.base_prix = base;
    if (s.base_prix_a_confirmer === true) sortie.base_prix_a_confirmer = true;
    if (typeof s.base_prix_confirmee_le === 'string') sortie.base_prix_confirmee_le = s.base_prix_confirmee_le;
  }
  const tva = s ? tvaDeclaree(s) : null;
  if (tva !== null) sortie.tva_lots = { logements: tva };
  return sortie as A & SaisiePrixEtude;
}

/** Choix d'Albé (bandeau ou sélecteur) : la base est enregistrée ; le prix saisi n'est PAS converti. */
export function confirmerBasePrix<A extends object>(a: A, base: BasePrix, le: string = new Date().toISOString().slice(0, 10)): A & SaisiePrixEtude {
  return { ...a, base_prix: base, base_prix_a_confirmer: false, base_prix_confirmee_le: le };
}

/** Choix du taux d'un lot ; un taux non admis est refusé (objet rendu tel quel). */
export function choisirTvaLot<A extends object>(a: A, pct: number, lot: CleLotRecettes = 'logements'): A & SaisiePrixEtude {
  if (tvaAdmise(pct) === null) return a as A & SaisiePrixEtude;
  return { ...a, tva_lots: { ...(lire(a).tva_lots ?? {}), [lot]: pct } };
}

const nb0 = (v: number) => Math.round(v).toLocaleString('fr-FR');
const pctTxt = (v: number) => `${v.toLocaleString('fr-FR')} %`;

/** Indication sous le champ quand la base est HT : « lu HT ; soit 5 940 €/m² TTC (TVA 20 %) ». */
export function indicationPrixTtcDepuisHt(prixHt: number, tvaPct: number): string {
  return `lu HT ; soit ${nb0(prixHt * (1 + tvaPct / 100))} €/m² TTC (TVA ${pctTxt(tvaPct)})`;
}

/** Ligne « CA logements » (modes « parallele » / « unique ») selon la base et le taux de l'étude. */
export function indicationCaLogementsEtude(surfaceTexte: string, a: object & { salePriceEurM2Hab: number }): string {
  const tva = tvaLotEtude(a);
  const prix = a.salePriceEurM2Hab;
  if (basePrixEtude(a) === 'HT') {
    return `${surfaceTexte} × ${nb0(prix)} €/m² HT (base HT${baseAConfirmer(a) ? ' à confirmer' : ''} ; TVA ${pctTxt(tva)} pour le CA TTC)`;
  }
  return `${surfaceTexte} × ${nb0(prix / (1 + tva / 100))} €/m² HT (${nb0(prix)} €/m² TTC saisis, TVA ${pctTxt(tva)})`;
}

/** Texte de l'encadré d'écart (mode « parallele ») : base de prix et taux retenus par le moteur unique. */
export function texteBaseEtTaux(u: { readonly prixVenteBase: BasePrix; readonly tvaVentePct: number | null }, aConfirmer = false): string {
  const tva = u.tvaVentePct ?? TVA_LOT_DEFAUT_PCT;
  const t = tauxTvaLot(tva);
  const ref = t ? ` (${t.article})` : '';
  const tvaTxt = u.tvaVentePct === null ? `TVA ${pctTxt(tva)} [H] défaut du moteur` : `TVA logements ${pctTxt(tva)}${ref}`;
  const base = u.prixVenteBase === 'TTC'
    ? `Prix de vente lu TTC, HT = TTC ÷ (1 + ${pctTxt(tva)})`
    : `Prix de vente lu HT${aConfirmer ? ' (étude ancienne, base à confirmer)' : ''} ; la TVA ne sert qu'au CA TTC`;
  return `${base} · ${tvaTxt}`;
}
