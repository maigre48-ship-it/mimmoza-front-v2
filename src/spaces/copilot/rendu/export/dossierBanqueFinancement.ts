// src/spaces/copilot/rendu/export/dossierBanqueFinancement.ts
// =============================================================================
// BANQUE-TRESORERIE-1 — Plan de financement, échéancier trimestriel et indicateurs du comité de crédit, pour le dossier
// de financement (dossierBanque.ts). Module PUR (aucun réseau, aucune horloge ; testé par node --test).
//
// La sortie de `calculer_bilan_financier` (mode programme) ne transmet PAS la trésorerie du moteur (mois, besoin
// maximal, crédit maximal, TRI). Elle transmet en revanche les données d'entrée exactes de l'outil (`chiffres_entree`).
// Ce module rejoue donc le MOTEUR UNIQUE partagé (programme.ts → moteur.ts, mêmes fonctions que l'outil) avec ces
// entrées, puis VÉRIFIE que chaque poste arrondi, le CA HT, le coût total et le résultat sont identiques, à l'euro, à la
// sortie de l'outil. Au moindre écart, aucune valeur de trésorerie n'est reprise (« non renseignée »).
// Le code ne calcule ici que des SOMMES (trimestres) et des RATIOS de montants du moteur ; aucun montant n'est estimé.
// Seuils : réglage nommé SEUILS_COMITE (décision d'Albé du 08/12/2026) — « seuil de vigilance Mimmoza », jamais une
// norme bancaire. Un ratio sans seuil décidé est montré sans jugement et ne crée aucun point de vigilance.
// BANQUE-INTEGRATION-1 (fusion avec BANQUE-PIECES-1) : les pièces DÉCLARÉES (piecesDeclarees.ts) entrent ici sans
// jamais être additionnées aux montants calculés ni modifier la trésorerie rejouée : taux de pré-commercialisation
// (réservations déclarées ÷ CA TTC du bilan) dans les indicateurs et la vigilance ; apport déclaré, marqué « déclaré »,
// dans le seul ratio fonds propres / prix de revient quand le bilan n'a aucun apport saisi ; date de démarrage déclarée
// quand aucune date n'est passée explicitement. Une seule constante pour le seuil de pré-commercialisation.
// BANQUE-RACCORD-1 (décision D3 d'Albé du 08/12/2026) : la date de démarrage (déclarée ou passée en paramètre) est la
// date prévue de DÉMARRAGE DES TRAVAUX : le premier mois des travaux du calcul est placé à cette date et les phases
// antérieures (acquisition, permis, délais de recours) sont remontées avec les durées existantes du calcul.
// BANQUE-TABLEUR-1 : trésorerie MENSUELLE pour le classeur Excel (tresorerieMensuelle : mois du moteur rejoué, arrondis à
// l'euro vers les totaux du bilan, décaissements par nature retrouvés et contrôlés) ; appels de fonds VEFA rapprochés de
// l'art. R261-14 du CCH (controleAppelsFondsVefa) : le moteur n'a pas de jalons fondations / hors d'eau → vigilance.
// BANQUE-MOTEUR-FRONT-1 : quand la sortie de l'outil porte la trésorerie du moteur (`data.tresorerie`, BANQUE-MOTEUR-1),
// ses valeurs FONT FOI et le rejeu ne sert plus que de CONTRÔLE (écart de plus d'un euro signalé ; en cas d'écart ou
// de rejeu impossible, aucune valeur rejouée n'est reprise). `affichage.tresorerie_mensuelle` (mois du moteur, natures
// comprises) remplace la reconstruction des décaissements par nature ; `postes_a_chiffrer` et `appels_fonds_vefa`
// remplacent la règle sur les libellés et le texte VEFA générique. Sans ces champs : comportement inchangé.
// =============================================================================
import { entreesDepuisProgramme, arrondirBilan, estIleDeFrance, euro, type EntreesProgramme, type ProvenanceProgramme } from '../../../../../supabase/functions/_shared/finance/bilan/programme.ts';
import { calculerBilanUnique, dateDuMois } from '../../../../../supabase/functions/_shared/finance/bilan/moteur.ts';
import { lireEntreesBanque } from '../../../../../supabase/functions/_shared/finance/bilan/tresorerieProgramme.ts';
import type { HypotheseResolue, MoisTresorerie, ResultatBilanUnique } from '../../../../../supabase/functions/_shared/finance/bilan/types.ts';
import type { AppelsFondsVefaOutil, BilanProjet, PosteAChiffrerOutil, TresorerieOutil } from './donneesProjet.ts';
import { estNonRenseigne, eur, grouper, libelleRecours, NON_RENSEIGNE, nonRenseignePour, pct, sourceLisible, type ElementDocument } from './documentExport.ts';

/** BANQUE-RACCORD-1 (autorisation d'Albé du 08/12, 18 h 20) : « non renseigné » accordé au libellé de la ligne. Pure. */
const accorder = (l: readonly string[]): string[] => (estNonRenseigne(l[1]) ? [l[0], nonRenseignePour(l[0]), ...l.slice(2)] : [...l]);
import { etatCommercialisation, type PiecesDeclarees } from './piecesDeclarees.ts';
import type { LigneAnnexe } from './piecesJointes.ts';

/**
 * SEUILS_COMITE — seuils de vigilance Mimmoza des indicateurs du comité de crédit. Décision d'Albé du 08/12/2026
 * (choix délégué aux recommandations du coordinateur) ; ce ne sont PAS des normes bancaires, le texte du dossier dit
 * « seuil de vigilance Mimmoza ». `null` = aucun seuil décidé : indicateur affiché sans jugement, aucune vigilance.
 *  · margeSurCaHtMinPct 8 : seule source publique trouvée — minimum de 8 % cité dans une offre de GFA (Aprilyos,
 *    16/11/2026) ;
 *  · fondsPropresSurPrixRevientMinPct 10 : bas de la fourchette 10–20 % citée par les courtiers (l'ACPR, analyse et
 *    synthèse n° 138, relève 15,4 % de promoteurs sous 5 %) ;
 *  · preCommercialisationSurCaTtcMinPct 40 : fourchette 35–50 % des courtiers. Le moteur ne modélise pas les préventes :
 *    appliqué au taux calculé sur les réservations DÉCLARÉES (BANQUE-PIECES-1), ou à défaut de bilan complet à la part
 *    du chiffre d'affaires déclarée. SEULE définition de ce seuil (SEUIL_PRECOMMERCIALISATION_PCT en est l'alias,
 *    réexporté par dossierBanquePieces.ts).
 */
export const SEUILS_COMITE: {
  readonly margeSurCaHtMinPct: number | null;
  readonly fondsPropresSurPrixRevientMinPct: number | null;
  readonly preCommercialisationSurCaTtcMinPct: number;
  readonly resultatSurCoutTotalMinPct: number | null;
  readonly besoinMaxSurCoutTotalMaxPct: number | null;
  readonly creditMaxSurCoutTotalMaxPct: number | null;
} = Object.freeze({
  margeSurCaHtMinPct: 8, fondsPropresSurPrixRevientMinPct: 10, preCommercialisationSurCaTtcMinPct: 40,
  resultatSurCoutTotalMinPct: null, besoinMaxSurCoutTotalMaxPct: null, creditMaxSurCoutTotalMaxPct: null,
});
export const LIB_SEUIL_MIMMOZA = 'seuil de vigilance Mimmoza';
/** Alias de SEUILS_COMITE.preCommercialisationSurCaTtcMinPct (BANQUE-INTEGRATION-1 : une seule constante). */
export const SEUIL_PRECOMMERCIALISATION_PCT: number = SEUILS_COMITE.preCommercialisationSurCaTtcMinPct;

/**
 * SEUILS_ECART_PRIX_SORTIE — seuils de vigilance Mimmoza de l'écart entre le prix de sortie retenu au bilan et le marché
 * (décision D2 d'Albé du 08/12/2026) : alerte si le prix retenu dépasse de plus de 15 % la médiane du neuf (VEFA) du type
 * du projet, ou, quand le neuf n'est pas disponible, de plus de 30 % la médiane de l'ancien. Base du prix retenu non
 * précisée : écart calculé tel quel et marqué « base non précisée » (aucune supposition TTC).
 */
export const SEUILS_ECART_PRIX_SORTIE: { readonly neufMaxPct: number; readonly ancienMaxPct: number } = Object.freeze({ neufMaxPct: 15, ancienMaxPct: 30 });

/** Taux de pré-commercialisation calculé par le code : montant réservé déclaré ÷ CA TTC du bilan × 100 (1 décimale). */
export function tauxPrecommercialisation(montantReserveTtc: number | undefined, caTtc: number | null | undefined): number | null {
  if (typeof montantReserveTtc !== 'number' || typeof caTtc !== 'number' || !Number.isFinite(caTtc) || caTtc <= 0) return null;
  return Math.round((montantReserveTtc / caTtc) * 1000) / 10;
}

/**
 * BANQUE-INTEGRATION-3 (raccord BANQUE-LOTS-1 § 6.2) — montant retenu pour LE taux de pré-commercialisation du dossier,
 * seule règle pour la section 7, la fiche comité (qui lit la section 7), la section 11 et le classeur Excel : grille de prix
 * déclarée → montant réservé calculé (lots réservés et actés, `etatCommercialisation`) ; sinon montant global déclaré
 * (repli). Même règle que `montantReserveRetenu` de dossierBanquePieces.ts (annexe A). Pure.
 */
export function montantPrecommercialisationRetenu(pieces: PiecesDeclarees | null | undefined): { readonly montant: number | undefined; readonly origine: 'grille' | 'declare' | null } {
  const montantGrille = pieces?.lots?.length ? etatCommercialisation(pieces.lots).montantReserveTtc : null;
  if (montantGrille !== null) return { montant: montantGrille, origine: 'grille' };
  return typeof pieces?.reservationsMontant === 'number' ? { montant: pieces.reservationsMontant, origine: 'declare' } : { montant: undefined, origine: null };
}

/** Libellé « Calcul » du taux selon l'origine du montant (section 7 et classeur, mêmes mots). */
export const calculPrecommercialisation = (origine: 'grille' | 'declare' | null): string => (origine === 'grille'
  ? 'montant réservé de la grille de prix DÉCLARÉE (lots réservés et actés, annexe A) ÷ CA TTC du bilan'
  : 'montant des réservations DÉCLARÉ (annexe A) ÷ CA TTC du bilan');

/** Postes qu'un banquier attend : signalés « à chiffrer » s'ils sont à 0 € (absents des postes) dans le bilan. */
export const POSTES_ATTENDUS_PAR_LA_BANQUE: readonly { readonly libelle: string; readonly motif: RegExp }[] = [
  { libelle: 'Garantie financière d’achèvement', motif: /^Garantie financi[eè]re d.ach[eè]vement/i },
  { libelle: 'Commission d’engagement', motif: /^Commission d.engagement/i },
  { libelle: 'Frais bancaires', motif: /^Frais bancaires/i },
  { libelle: 'Frais de structure', motif: /^Frais de structure/i },
];

/**
 * Options du dossier de financement — type UNIQUE (BANQUE-INTEGRATION-1), repris par dossierBanque.ts sous le nom
 * OptionsDossierBanque. `dateDemarrage` : date prévue de démarrage des TRAVAUX (D3), explicite (AAAA-MM ou AAAA-MM-JJ) ;
 * absente ou illisible, la date de démarrage DÉCLARÉE dans `pieces` est prise ; aucune des deux : mois relatifs. `pieces` : pièces déclarées par
 * l'utilisateur (« Compléter le dossier banque »).
 */
export interface OptionsFinancement {
  readonly dateDemarrage?: string | null;
  readonly pieces?: PiecesDeclarees | null;
  /** BANQUE-PJ-1 / BANQUE-INTEGRATION-3 : pièces jointes (table des annexes, dernière section) ; absent = dossier inchangé. */
  readonly annexesJointes?: { readonly table: readonly LigneAnnexe[]; readonly nonJointes: readonly string[] } | null;
}

/**
 * Mois de démarrage des TRAVAUX (décision D3) et son origine : paramètre explicite d'abord, sinon date déclarée dans les
 * pièces. Le mois 1 de l'opération s'en déduit en remontant les phases antérieures du calcul (`moisUnOperation`).
 */
export function demarrageEffectif(options: OptionsFinancement): { readonly debut: string | null; readonly origine: 'parametre' | 'declaree' | null } {
  const explicite = moisDemarrage(options.dateDemarrage ?? null);
  const declaree = moisDemarrage(options.pieces?.dateDemarrage ?? null);
  // BANQUE-RACCORD-1 : l'export passe aussi la date DÉCLARÉE en paramètre ; même mois = date déclarée (annexe A).
  if (explicite) return { debut: explicite, origine: explicite === declaree ? 'declaree' : 'parametre' };
  return declaree ? { debut: declaree, origine: 'declaree' } : { debut: null, origine: null };
}
const nombreDeclare = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : null);

const LIB_SECTION: Readonly<Record<string, string>> = {
  foncier: 'Foncier', travaux: 'Travaux', honoraires: 'Honoraires et études', taxes: 'Taxes', commercial: 'Commercialisation',
  financier: 'Frais financiers', structure: 'Frais de structure',
};
const MOIS_FR = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];
const estObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const fini = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
/** Ratio en % à une décimale (demi éloigné de zéro). */
export const ratioPct = (a: number, b: number): number | null => (b > 0 ? Math.sign(a) * Math.round(Math.abs(a) / b * 1000 + 1e-9) / 10 : null);
const pct1 = (v: number | null): string => (v === null ? NON_RENSEIGNE : `${grouper(v, Number.isInteger(v) ? 0 : 1)} %`);

/** « 2027-03 » ou « 2027-03-15 » → « 2027-03 » ; sinon null. */
export function moisDemarrage(v: string | null | undefined): string | null {
  const m = typeof v === 'string' ? /^(\d{4})-(0[1-9]|1[0-2])(?:-\d{2})?$/.exec(v.trim()) : null;
  return m ? `${m[1]}-${m[2]}` : null;
}
/**
 * D3 : mois 1 de l'opération = mois de démarrage des travaux − rang du premier mois de travaux du calcul (les phases
 * antérieures gardent leurs durées). null sans date ou si le calcul ne comporte aucun mois de travaux. Pure.
 */
export function moisUnOperation(demarrageTravaux: string | null, mois: readonly MoisTresorerie[]): string | null {
  const debTrav = mois.findIndex((m) => m.avancementTravauxPct > 0);
  return demarrageTravaux && debTrav >= 0 ? dateDuMois(demarrageTravaux, -debTrav) : null;
}
/** Libellé d'un mois de l'échéancier (t = 0 pour le mois 1). */
export function libelleMois(t: number, debut: string | null): string {
  const d = debut ? dateDuMois(debut, t) : null;
  if (!d) return `mois ${t + 1}`;
  return `${MOIS_FR[Number(d.slice(5, 7)) - 1]} ${d.slice(0, 4)}`;
}

/** Période compacte d'un trimestre : « mois 1 à 3 », « mois 31 » ; datée : « 03/2027 à 05/2027 », « 09/2029 ». */
export function periodeCourte(de: number, a: number, debut: string | null): string {
  const d = (t: number) => { const x = debut ? dateDuMois(debut, t) : null; return x ? `${x.slice(5, 7)}/${x.slice(0, 4)}` : null; };
  const dd = d(de), da = d(a);
  if (dd && da) return de === a ? dd : `${dd} à ${da}`;
  return de === a ? `mois ${de + 1}` : `mois ${de + 1} à ${a + 1}`;
}

/* ───────────────────────── Rejeu du moteur unique ───────────────────────── */

/**
 * Données d'entrée de l'outil (`chiffres_entree`) → entrées du bilan programme, avec la MÊME lecture que
 * chatBilan.ts calculerBilanProgramme (l. 67-126 à a61e9c5b). L'égalité des montants est ensuite vérifiée.
 * BANQUE-FUSION-5 : les 9 entrées BANQUE-MOTEUR-1 (postes bancaires, frais de structure, appels de fonds VEFA) sont lues
 * par la fonction PARTAGÉE avec l'outil (lireEntreesBanque) : le rejeu reproduit aussi les bilans qui les portent.
 */
export function entreesProgrammeDepuisChiffres(input: Readonly<Record<string, unknown>>): EntreesProgramme | null {
  const num = (k: string, max = 1e12): number | undefined => { const v = input[k]; return fini(v) && v >= 0 && v <= max ? v : undefined; };
  const sdp = num('sdp_m2', 1e7);
  const foncier = num('foncier_eur');
  if (!sdp || sdp <= 0 || foncier === undefined) return null;
  const base = input.base_prix_vente === 'TTC' || input.base_prix_vente === 'HT' ? input.base_prix_vente : undefined;
  const regime = input.regime_acquisition === 'promoteur' || input.regime_acquisition === 'droit_commun' ? input.regime_acquisition : undefined;
  const coutSource = typeof input.cout_travaux_source === 'string' && input.cout_travaux_source.trim() ? input.cout_travaux_source.trim().slice(0, 160) : null;
  const idf = estIleDeFrance(typeof input.commune_insee === 'string' ? input.commune_insee : null);
  const provenances: Partial<Record<string, ProvenanceProgramme>> = coutSource ? { coutTravauxEurM2Sdp: 'outil' } : {};
  // Mode VEFA illisible (ou, BANQUE-GFA-CHAT-1, GFA en % ET en €) : l’outil aurait refusé le calcul → pas de rejeu (jamais une valeur devinée).
  let entreeRefusee = false;
  const { postesBancaires, appelsFondsVefa } = lireEntreesBanque(input, num, () => { entreeRefusee = true; }, () => { entreeRefusee = true; });
  if (entreeRefusee) return null;
  return {
    titre: typeof input.titre === 'string' ? input.titre : 'Bilan promoteur',
    sdpM2: sdp, prixVenteEurM2: num('prix_vente_m2_eur') ?? null, basePrixVente: base, tvaVentePct: num('tva_vente_pct', 20),
    shabM2: num('surface_habitable_m2', 1e7), ratioShabSdp: num('ratio_shab_sdp', 1), nombreLogements: num('nombre_logements', 1e5),
    lls: { partPct: num('part_lls_pct', 100), nombre: num('logements_lls', 1e5), prixEurM2Ht: num('prix_lls_m2_ht_eur'), tvaPct: num('tva_lls_pct', 20) },
    foncierEur: foncier, regimeAcquisition: regime,
    coutTravauxEurM2Sdp: num('cout_travaux_eur_m2_sdp'), travauxEur: num('travaux_eur'),
    taxeAmenagement: { tauxCommunalPct: num('taux_ta_communal_pct', 100), tauxDepartementalPct: num('taux_ta_departemental_pct', 100), ileDeFrance: idf === true },
    taux: { moePct: num('moe_pct', 100), assuranceDoPct: num('assurance_do_pct', 100), aleasPct: num('aleas_pct', 100), commercialisationPctCa: num('commercialisation_pct', 100) },
    fondsPropresEur: num('fonds_propres_eur'), margeCiblePct: num('marge_cible_pct', 99.99),
    provenances, sources: coutSource ? { coutTravauxEurM2Sdp: coutSource } : {},
    ...(postesBancaires ? { postesBancaires } : {}),
    ...(appelsFondsVefa ? { appelsFondsVefa } : {}),
  };
}

export type TresorerieMoteur =
  | { readonly etat: 'ok'; readonly resultat: ResultatBilanUnique; readonly apportSaisi: boolean }
  | { readonly etat: 'indisponible'; readonly motif: string };

/** Rejoue le moteur unique et vérifie l'égalité, à l'euro, avec la sortie de l'outil. Pure. */
export function tresorerieDuBilan(b: BilanProjet): TresorerieMoteur {
  if (b.etat !== 'complet' || b.coutTotal === null || b.caHt === null || b.resultat === null) return { etat: 'indisponible', motif: 'bilan non calculé' };
  const ch = b.chiffresEntree;
  if (!estObj(ch)) return { etat: 'indisponible', motif: 'données d’entrée du bilan non transmises' };
  const p = entreesProgrammeDepuisChiffres(ch);
  if (!p) return { etat: 'indisponible', motif: 'données d’entrée du bilan illisibles' };
  const res = entreesDepuisProgramme(p);
  if (res.manques.length) return { etat: 'indisponible', motif: 'données d’entrée du bilan incomplètes' };
  const r = calculerBilanUnique(res.entrees);
  const a = arrondirBilan(r);
  const memesPostes = !b.postes.length || (a.postes.length === b.postes.length && a.postes.every((x, i) => x.montant_eur === b.postes[i].montant_eur && x.label === b.postes[i].label));
  if (!memesPostes || a.cout_total_eur !== b.coutTotal || a.ca_ht_eur !== b.caHt || a.resultat_eur !== b.resultat) {
    return { etat: 'indisponible', motif: 'le calcul de trésorerie ne reproduit pas exactement le bilan transmis' };
  }
  if (!r.tresorerie.length) return { etat: 'indisponible', motif: 'échéancier mensuel vide' };
  return { etat: 'ok', resultat: r, apportSaisi: fini(p.fondsPropresEur) };
}

/* ───────────────────────── BANQUE-MOTEUR-FRONT-1 : trésorerie transmise par l'outil ───────────────────────── */

/*
 * BANQUE-FUSION-5 : ENTREES_NON_REJOUEES / MOTIF_ENTREES_NON_REJOUEES (BANQUE-MOTEUR-FRONT-1) retirés. Le moteur partagé
 * importé ici est désormais celui de BANQUE-MOTEUR-1 et `entreesProgrammeDepuisChiffres` lit ces 9 entrées avec le code
 * de l'outil (lireEntreesBanque) : le rejeu n'est plus refusé, il CONTRÔLE à l'euro la trésorerie transmise.
 */

/** Indicateurs de trésorerie retenus pour le dossier et le classeur : transmis par l'outil, sinon rejoués. */
export interface IndicateursTresorerie {
  readonly origine: 'outil' | 'rejeu';
  readonly fondsPropres: number;
  readonly besoinMax: number;
  readonly creditMax: number;
  /** À l'euro. */
  readonly tirages: number;
  readonly fraisFinanciers: number | null;
  readonly interets: number;
  readonly triProjet: { readonly valeurPct: number | null; readonly motif: string | null };
  readonly triFondsPropres: { readonly valeurPct: number | null; readonly motif: string | null };
  /** Nombre de mois de trésorerie (moteur : dureeOperationMois + 1). */
  readonly dureeMois: number;
  readonly apportSaisi: boolean;
}
export interface EcartTresorerie { readonly libelle: string; readonly transmis: string; readonly recalcule: string }
export type ControleTresorerieOutil =
  | { readonly etat: 'identique' }
  | { readonly etat: 'ecart'; readonly ecarts: readonly EcartTresorerie[] }
  | { readonly etat: 'non_rejoue'; readonly motif: string };

/** Tolérance du contrôle : un euro (montants) ; 0,01 point (TRI, transmis à 0,01 point). */
export const TOLERANCE_CONTROLE_EUR = 1;

/**
 * Contrôle de la trésorerie TRANSMISE par l'outil (`data.tresorerie`) par le rejeu du moteur : écart de plus d'un euro
 * (montants), de 0,01 point (TRI) ou de durée → `ecart`, avec le détail. Rejeu impossible → `non_rejoue`. Pure.
 */
export function controleTresorerieOutil(o: TresorerieOutil, t: TresorerieMoteur): ControleTresorerieOutil {
  if (t.etat !== 'ok') return { etat: 'non_rejoue', motif: t.motif };
  const r = t.resultat, i = r.indicateurs;
  const posteInt = r.couts.find((l) => l.cle === 'financier.interets');
  const fin = r.couts.filter((l) => l.section === 'financier').reduce((s, l) => s + euro(l.montantHT.valeur), 0);
  const ecarts: EcartTresorerie[] = [];
  const montant = (libelle: string, transmis: number, recalcule: number) => {
    if (Math.abs(transmis - recalcule) > TOLERANCE_CONTROLE_EUR) ecarts.push({ libelle, transmis: eur(transmis), recalcule: eur(recalcule) });
  };
  montant('Besoin maximal de trésorerie', o.besoin_max_tresorerie_eur, euro(i.besoinMaxTresorerie.valeur));
  montant('Crédit d’accompagnement — encours maximal', o.credit_max_encours_eur, euro(i.creditMaxEncours.valeur));
  montant('Fonds propres apportés', o.fonds_propres_apportes_eur, euro(i.fondsPropres.valeur));
  montant('Tirages de crédit cumulés', o.tirages_credit_cumules_eur, euro(r.tresorerie.reduce((s, m) => s + m.tirageCredit, 0)));
  montant('Frais financiers totaux', o.frais_financiers_eur, fin);
  montant('Intérêts sur l’encours', o.interets_eur, posteInt ? euro(posteInt.montantHT.valeur) : euro(i.interets.valeur));
  if (o.duree_operation_mois !== i.dureeOperationMois) ecarts.push({ libelle: 'Durée de l’opération', transmis: `${o.duree_operation_mois + 1} mois`, recalcule: `${r.tresorerie.length} mois` });
  const tri = (libelle: string, transmis: number | null, recalcule: number | null) => {
    const r2 = recalcule === null ? null : Math.round(recalcule * 100) / 100;
    if ((transmis === null) !== (r2 === null) || (transmis !== null && r2 !== null && Math.abs(transmis - r2) > 0.01 + 1e-9)) {
      ecarts.push({ libelle, transmis: transmis === null ? 'non calculé' : `${grouper(transmis, 2)} %`, recalcule: r2 === null ? 'non calculé' : `${grouper(r2, 2)} %` });
    }
  };
  tri('TRI de l’opération', o.tri_operation.valeur_pct, r.tri.projet.valeurPct);
  tri('TRI des fonds propres', o.tri_fonds_propres.valeur_pct, r.tri.fondsPropres.valeurPct);
  return ecarts.length ? { etat: 'ecart', ecarts } : { etat: 'identique' };
}

/** Source de la trésorerie du dossier et du classeur (BANQUE-MOTEUR-FRONT-1). */
export interface SourceTresorerie {
  /** Rejeu du moteur (inchangé). */
  readonly rejeu: TresorerieMoteur;
  /** null : aucune trésorerie transmise par l'outil (comportement d'avant). */
  readonly controle: ControleTresorerieOutil | null;
  readonly indicateurs: IndicateursTresorerie | null;
  /** Mois retenus : transmis (`affichage.tresorerie_mensuelle`), sinon rejoués s'ils sont utilisables ; null sinon. */
  readonly mois: readonly MoisTresorerie[] | null;
  readonly origineMois: 'outil' | 'rejeu' | null;
  /** Calcul rejoué UTILISABLE (hypothèses, durées) : sans trésorerie transmise, rejeu réussi ; avec, rejeu identique. */
  readonly resultat: ResultatBilanUnique | null;
  readonly motif: string | null;
}

const apportSaisiDesChiffres = (ch: Readonly<Record<string, unknown>> | null | undefined): boolean => !!ch && fini(ch.fonds_propres_eur) && ch.fonds_propres_eur >= 0 && ch.fonds_propres_eur <= 1e12;

/**
 * Trésorerie retenue : sans `data.tresorerie`, le rejeu (strictement comme avant) ; avec, les valeurs transmises font
 * foi, le rejeu est un contrôle et ne fournit les mois et les hypothèses que s'il est identique ; les mois transmis
 * (`affichage.tresorerie_mensuelle`) sont pris quand leur nombre correspond à la durée transmise. Pure.
 */
export function sourceTresorerie(b: BilanProjet): SourceTresorerie {
  const t = tresorerieDuBilan(b);
  const o = b.tresorerieOutil;
  if (!o) {
    if (t.etat !== 'ok') return { rejeu: t, controle: null, indicateurs: null, mois: null, origineMois: null, resultat: null, motif: t.motif };
    const r = t.resultat, i = r.indicateurs;
    return {
      rejeu: t, controle: null, mois: r.tresorerie, origineMois: 'rejeu', resultat: r, motif: null,
      indicateurs: {
        origine: 'rejeu', fondsPropres: i.fondsPropres.valeur, besoinMax: i.besoinMaxTresorerie.valeur, creditMax: i.creditMaxEncours.valeur,
        tirages: euro(r.tresorerie.reduce((s, m) => s + m.tirageCredit, 0)), fraisFinanciers: b.totauxSections.financier ?? null, interets: i.interets.valeur,
        triProjet: { valeurPct: r.tri.projet.valeurPct, motif: r.tri.projet.motif ?? null }, triFondsPropres: { valeurPct: r.tri.fondsPropres.valeurPct, motif: r.tri.fondsPropres.motif ?? null },
        dureeMois: r.tresorerie.length, apportSaisi: t.apportSaisi,
      },
    };
  }
  const controle = controleTresorerieOutil(o, t);
  const r = controle.etat === 'identique' && t.etat === 'ok' ? t.resultat : null;
  const mo = b.tresorerieMensuelleOutil?.mois ?? null;
  const moisOutil = mo && mo.length === o.duree_operation_mois + 1 ? mo : null;
  const mois = moisOutil ?? (r ? r.tresorerie : null);
  return {
    rejeu: t, controle, mois, origineMois: moisOutil ? 'outil' : r ? 'rejeu' : null, resultat: r,
    motif: mois ? null : controle.etat === 'ecart'
      ? 'détail mensuel non transmis avec le bilan, et le calcul rejoué pour contrôle s’en écarte'
      : `détail mensuel non transmis avec le bilan (${controle.etat === 'non_rejoue' ? controle.motif : 'non rejoué'})`,
    indicateurs: {
      origine: 'outil', fondsPropres: o.fonds_propres_apportes_eur, besoinMax: o.besoin_max_tresorerie_eur, creditMax: o.credit_max_encours_eur,
      tirages: o.tirages_credit_cumules_eur, fraisFinanciers: o.frais_financiers_eur, interets: o.interets_eur,
      triProjet: { valeurPct: o.tri_operation.valeur_pct, motif: o.tri_operation.motif }, triFondsPropres: { valeurPct: o.tri_fonds_propres.valeur_pct, motif: o.tri_fonds_propres.motif },
      dureeMois: mois ? mois.length : o.duree_operation_mois + 1, apportSaisi: t.etat === 'ok' ? t.apportSaisi : apportSaisiDesChiffres(b.chiffresEntree),
    },
  };
}

/** Texte du point de vigilance « poste à chiffrer » (section 11, fiche, classeur) : même forme que la règle d'avant. */
export function vigilancePosteAChiffrer(p: PosteAChiffrerOutil): string {
  const m = /^(.*?)\s*:\s*0\s*€/.exec(p.motif);
  const precision = m && m[1] && m[1] !== 'non saisi' ? ` (${m[1]})` : '';
  return `Bilan : ${p.libelle} — poste à 0 € dans le bilan${precision} — à chiffrer.`;
}

const LIB_JALON_VEFA: Readonly<Record<string, string>> = { fondations: 'l’achèvement des fondations', hors_eau: 'la mise hors d’eau', achevement: 'l’achèvement de l’immeuble' };

/**
 * Point de vigilance VEFA tiré du CONTRÔLE du moteur (`data.appels_fonds_vefa`, BANQUE-MOTEUR-1) : plafonds respectés,
 * dépassés ou non vérifiables, mode « jalons » indisponible. Même texte pour la section 11, la fiche et le classeur. Pure.
 */
export function vigilanceVefaOutil(a: AppelsFondsVefaOutil): string {
  const lib = (c: AppelsFondsVefaOutil['controles'][number]) => `${pct(c.plafond_pct)} à ${LIB_JALON_VEFA[c.jalon] ?? c.jalon}`;
  const j = a.jalons_pct_duree_travaux;
  const mode = a.mode === 'jalons' && j
    ? `appels de fonds par jalons : achèvement des fondations à ${pct(j.fondations)} et mise hors d’eau à ${pct(j.hors_eau)} de la durée des travaux (${j.provenance === 'utilisateur' ? 'planning donné par l’utilisateur' : 'réglage Mimmoza'})`
    : 'appels de fonds au prorata de l’avancement des travaux, sans jalons';
  // Le motif du moteur nomme des réglages internes : il est rendu en mots du dossier (jamais recopié).
  const indispo = a.jalons_indisponibles
    ? ` ; mode par jalons demandé mais non disponible (${/incoh/i.test(a.jalons_indisponibles) ? 'avancements du chantier donnés incohérents' : 'avancements du chantier à l’achèvement des fondations et à la mise hors d’eau non fournis'})`
    : '';
  const avant = a.part_avant_fondations_max_pct !== null && a.part_avant_fondations_max_pct > 0
    ? ` ; ${pct1(a.part_avant_fondations_max_pct)} du prix appelés avant l’achèvement des fondations` : '';
  const depasses = a.controles.filter((c) => c.tenu === false);
  if (depasses.length) {
    return `Appels de fonds VEFA (${REFERENCE_R261_14}) : le calcul dépasse ${depasses.map((c) => `le plafond de ${lib(c)} (jusqu’à ${c.part_max_pct === null ? NON_RENSEIGNE : pct1(c.part_max_pct)} du prix des lots vendus encaissés)`).join(' et ')} — ${mode}${indispo} — à vérifier.`;
  }
  const tenus = a.controles.filter((c) => c.tenu === true), nonVerif = a.controles.filter((c) => c.tenu === null);
  const pl = (n: number) => (n > 1 ? 's' : '');
  const constats = [
    tenus.length ? `plafond${pl(tenus.length)} de ${tenus.map(lib).join(', ')} respecté${pl(tenus.length)} par les encaissements calculés` : '',
    nonVerif.length ? `plafond${pl(nonVerif.length)} de ${nonVerif.map(lib).join(' et ')} non vérifiable${pl(nonVerif.length)} (jalons du chantier non fixés)` : '',
  ].filter(Boolean).join(' ; ');
  const fin = a.plafonds_tenus === true && !a.jalons_indisponibles ? 'jalons à rapprocher du planning du chantier' : 'à vérifier';
  return `Appels de fonds VEFA (${REFERENCE_R261_14}) : ${constats || 'aucun contrôle transmis'} — ${mode}${indispo}${avant} — ${fin}.`;
}

/* ───────────────────────── Échéancier trimestriel ───────────────────────── */

/**
 * Arrondit des montants à l'euro de sorte que leur somme soit EXACTEMENT `cible` (plus forts restes), si l'écart dû aux
 * arrondis ne dépasse pas un euro par ligne ; sinon arrondi simple (l'écart est alors signalé). Pure.
 */
export function arrondirVersCible(valeurs: readonly number[], cible: number): { readonly montants: number[]; readonly ajuste: boolean } {
  const base = valeurs.map((v) => euro(v));
  let ecart = cible - base.reduce((s, v) => s + v, 0);
  if (ecart === 0) return { montants: base, ajuste: true };
  if (Math.abs(ecart) > valeurs.length) return { montants: base, ajuste: false };
  const ordre = valeurs.map((v, i) => ({ i, reste: v - base[i] })).sort((x, y) => (ecart > 0 ? y.reste - x.reste : x.reste - y.reste));
  const out = [...base];
  for (let k = 0; ecart !== 0 && k < ordre.length; k++) { const pas = ecart > 0 ? 1 : -1; out[ordre[k].i] += pas; ecart -= pas; }
  return { montants: out, ajuste: ecart === 0 };
}

export interface TrimestreEcheancier {
  readonly libelle: string;
  readonly moisDebut: number;
  readonly moisFin: number;
  readonly encaissements: number;
  readonly decaissements: number;
  readonly fraisFinanciers: number;
  readonly apports: number;
  readonly tirages: number;
  readonly remboursements: number;
  readonly encoursFin: number;
}
export interface Echeancier {
  readonly trimestres: readonly TrimestreEcheancier[];
  readonly totaux: { readonly encaissements: number; readonly decaissements: number; readonly fraisFinanciers: number; readonly apports: number; readonly tirages: number; readonly remboursements: number };
  /** Cibles du moteur (euros) et contrôle : Σ trimestres = cible. */
  readonly controle: { readonly ok: boolean; readonly detail: readonly { readonly libelle: string; readonly somme: number; readonly cible: number }[] };
}

/**
 * Agrège les mois du moteur par trimestre (mois 1-3, 4-6…). Cibles : encaissements = CA HT ; décaissements = coût total
 * − frais financiers ; frais financiers = total de la section financière (sortie de l'outil) ; apports et tirages =
 * sommes des mois du moteur arrondies. Pure.
 */
export function echeancierTrimestriel(mois: readonly MoisTresorerie[], b: BilanProjet, debut: string | null): Echeancier {
  const groupes: MoisTresorerie[][] = [];
  for (const m of mois) (groupes[Math.floor(m.mois / 3)] ??= []).push(m);
  const g = groupes.filter((x) => x && x.length);
  const somme = (k: keyof MoisTresorerie) => g.map((x) => x.reduce((s, m) => s + (m[k] as number), 0));
  const tout = (k: keyof MoisTresorerie) => mois.reduce((s, m) => s + (m[k] as number), 0);
  const fin = b.totauxSections.financier ?? 0;
  const cibles = {
    encaissements: b.caHt ?? euro(tout('encaissements')),
    decaissements: (b.coutTotal ?? 0) - fin,
    fraisFinanciers: fin,
    apports: euro(tout('apportFondsPropres')),
    tirages: euro(tout('tirageCredit')),
    remboursements: euro(tout('remboursementCredit')),
  };
  const col = {
    encaissements: arrondirVersCible(somme('encaissements'), cibles.encaissements),
    decaissements: arrondirVersCible(somme('decaissementsOperation'), cibles.decaissements),
    fraisFinanciers: arrondirVersCible(somme('fraisFinanciers'), cibles.fraisFinanciers),
    apports: arrondirVersCible(somme('apportFondsPropres'), cibles.apports),
    tirages: arrondirVersCible(somme('tirageCredit'), cibles.tirages),
    remboursements: arrondirVersCible(somme('remboursementCredit'), cibles.remboursements),
  };
  const trimestres = g.map((x, i): TrimestreEcheancier => {
    const de = x[0].mois, a = x[x.length - 1].mois;
    return {
      libelle: `T${i + 1} (${periodeCourte(de, a, debut)})`, moisDebut: de + 1, moisFin: a + 1,
      encaissements: col.encaissements.montants[i], decaissements: col.decaissements.montants[i], fraisFinanciers: col.fraisFinanciers.montants[i],
      apports: col.apports.montants[i], tirages: col.tirages.montants[i], remboursements: col.remboursements.montants[i], encoursFin: euro(x[x.length - 1].encoursCredit),
    };
  });
  const tot = (k: keyof typeof col) => col[k].montants.reduce((s, v) => s + v, 0);
  const totaux = { encaissements: tot('encaissements'), decaissements: tot('decaissements'), fraisFinanciers: tot('fraisFinanciers'), apports: tot('apports'), tirages: tot('tirages'), remboursements: tot('remboursements') };
  const detail = [
    { libelle: 'Encaissements = chiffre d’affaires HT du bilan', somme: totaux.encaissements, cible: cibles.encaissements },
    { libelle: 'Décaissements = coût total − frais financiers', somme: totaux.decaissements, cible: cibles.decaissements },
    { libelle: 'Frais financiers = total des frais financiers du bilan', somme: totaux.fraisFinanciers, cible: cibles.fraisFinanciers },
    { libelle: 'Tirages de crédit = remboursements', somme: totaux.tirages, cible: totaux.remboursements },
  ];
  const ok = Object.values(col).every((c) => c.ajuste) && detail.every((x) => x.somme === x.cible);
  return { trimestres, totaux, controle: { ok, detail } };
}

/* ───────────────────────── Phases ───────────────────────── */

export interface PhasePlanning { readonly phase: string; readonly duree: string; readonly periode: string; readonly source: string }

const hypMoteur = (r: ResultatBilanUnique, cle: string): HypotheseResolue | undefined => r.hypotheses.find((h) => h.cle === cle);
const sourceHyp = (h: HypotheseResolue | undefined): string => (!h ? 'source non précisée' : h.source === 'defaut' ? sourceLisible(`[H] défaut du moteur (${h.origine})`) : h.source === 'saisi' ? 'donnée du porteur de projet' : 'calcul du moteur');

/** Phases lues dans le calcul du moteur (durées = hypothèses du moteur ; mois = séries d'avancement et de ventes). Pure. */
export function phasesDuMoteur(r: ResultatBilanUnique, debut: string | null): PhasePlanning[] {
  const mois = r.tresorerie;
  const per = (de: number, a: number) => (de === a ? libelleMois(de, debut) : `${libelleMois(de, debut)} à ${libelleMois(a, debut)}`);
  const duree = (h: HypotheseResolue | undefined) => (h && fini(h.valeur) ? `${grouper(h.valeur)} mois` : NON_RENSEIGNE);
  const hAcq = hypMoteur(r, 'dureeAcquisitionMois'), hPc = hypMoteur(r, 'dureePermisMois'), hPurge = hypMoteur(r, 'dureePurgeMois');
  const hTrav = hypMoteur(r, 'dureeTravauxMois'), hCom = hypMoteur(r, 'dureeCommercialisationMois');
  const debTrav = mois.findIndex((m) => m.avancementTravauxPct > 0);
  const finTrav = mois.findIndex((m) => m.avancementTravauxPct >= 100);
  const debCom = mois.findIndex((m) => m.ventesCumuleesPct > 0);
  const finCom = mois.findIndex((m) => m.ventesCumuleesPct >= 100);
  const phases: PhasePlanning[] = [];
  const src = 'calcul de trésorerie Mimmoza'; // BANQUE-RACCORD-1 : sans « moteur de bilan »
  // Acquisition, permis et délais de recours (clé moteur dureePurgeMois ; libellé affiché : BANQUE-DECISIONS-1) : enchaînées du mois 1 jusqu'à l'ouverture du chantier, seulement si les durées du
  // moteur aboutissent bien au mois de démarrage des travaux de l'échéancier (sinon non détaillées).
  const a = hAcq && fini(hAcq.valeur) ? hAcq.valeur : null, pc = hPc && fini(hPc.valeur) ? hPc.valeur : null, pu = hPurge && fini(hPurge.valeur) ? hPurge.valeur : null;
  if (a !== null && pc !== null && pu !== null && Number.isInteger(a) && Number.isInteger(pc) && Number.isInteger(pu) && debTrav === a + pc + pu) {
    if (a > 0) phases.push({ phase: 'Acquisition (maîtrise foncière)', duree: duree(hAcq), periode: per(0, a - 1), source: sourceHyp(hAcq) });
    if (pc > 0) phases.push({ phase: 'Permis de construire (instruction)', duree: duree(hPc), periode: per(a, a + pc - 1), source: sourceHyp(hPc) });
    if (pu > 0) phases.push({ phase: libelleRecours('Purge des recours'), duree: duree(hPurge), periode: per(a + pc, a + pc + pu - 1), source: sourceHyp(hPurge) });
  } else {
    for (const [lib, h] of [['Acquisition (maîtrise foncière)', hAcq], ['Permis de construire (instruction)', hPc], [libelleRecours('Purge des recours'), hPurge]] as const) {
      phases.push({ phase: lib, duree: duree(h), periode: NON_RENSEIGNE, source: sourceHyp(h) });
    }
  }
  if (debTrav >= 0) phases.push({ phase: 'Acte d’acquisition et ouverture du chantier', duree: '—', periode: libelleMois(debTrav, debut), source: src });
  phases.push({ phase: 'Travaux', duree: duree(hTrav), periode: debTrav >= 0 && finTrav >= debTrav ? per(debTrav, finTrav) : NON_RENSEIGNE, source: sourceHyp(hTrav) });
  if (finTrav >= 0 && finTrav + 1 < mois.length) phases.push({ phase: 'Livraison (solde des appels de fonds)', duree: '—', periode: libelleMois(finTrav + 1, debut), source: src });
  phases.push({ phase: 'Commercialisation (rythme de vente)', duree: duree(hCom), periode: debCom >= 0 && finCom >= debCom ? per(debCom, finCom) : NON_RENSEIGNE, source: sourceHyp(hCom) });
  phases.push({ phase: 'Fin de l’opération (remboursement du crédit, restitution des fonds propres)', duree: `${mois.length} mois au total`, periode: libelleMois(mois.length - 1, debut), source: src });
  return phases;
}

/* ───────────────────────── BANQUE-COHERENCE-1 : calendrier et dates déclarées ───────────────────────── */

/** « 2026-10-15 » ou « 2026-10 » → rang absolu du mois (année × 12 + mois − 1) ; null sinon. Pure. */
export function rangMois(v: string | null | undefined): number | null {
  const m = typeof v === 'string' ? /^(\d{4})-(0[1-9]|1[0-2])/.exec(v.trim()) : null;
  return m ? Number(m[1]) * 12 + Number(m[2]) - 1 : null;
}
const moisDuRang = (r: number): string => `${Math.floor(r / 12)}-${String((r % 12) + 1).padStart(2, '0')}`;
const dateCourte = (iso: string): string => (/^\d{4}-\d{2}-\d{2}/.test(iso) ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}` : `${iso.slice(5, 7)}/${iso.slice(0, 4)}`);

/** Une date déclarée (annexe A) rapprochée de la phase correspondante du calendrier du calcul. */
export interface RapprochementDate {
  readonly libelle: string;
  /** Date déclarée (AAAA-MM-JJ). */
  readonly date: string;
  readonly phase: string;
  /** Période de la phase dans le calendrier affiché (mois réels, ou relatifs si le calendrier n'est pas placé). */
  readonly periodeCalcul: string;
  /** true : la date tombe dans la phase ; false : contradiction ; null : calendrier non placé (mois relatifs). */
  readonly coherente: boolean | null;
  readonly lecture: string;
}

/**
 * Calendrier retenu pour la section 9 et le classeur (une seule règle, BANQUE-COHERENCE-1) :
 *  · `debutOp` : mois 1 de l'opération (AAAA-MM) ou null (mois relatifs) ;
 *  · `origine` : date de démarrage des travaux déclarée / fournie (D3, inchangé), ou `dates_declarees` quand, SANS date de
 *    démarrage, les dates déclarées du foncier et du permis placent à elles seules le calendrier (affichage : mêmes durées,
 *    mois translatés, aucun montant recalculé) ;
 *  · `rapprochement` : chaque date déclarée du foncier et du permis face à la phase du calcul ;
 *  · `conclusion` : `coherent` (toutes les dates tombent dans leur phase), `decalage_affiche` (calendrier placé par les
 *    dates déclarées), `decalage_deplacerait_demarrage` (un décalage de `decalageMois` concilierait les dates du foncier et
 *    du permis mais déplacerait le démarrage des travaux déclaré), `recalcul_necessaire` (aucun décalage ne concilie les
 *    dates : ce sont les DURÉES du calcul qui diffèrent de l'enchaînement déclaré), `non_verifiable` (durées du calcul non
 *    connues), null (aucune date déclarée du foncier ni du permis).
 */
export interface CalendrierOperation {
  readonly debutOp: string | null;
  readonly origine: 'parametre' | 'declaree' | 'dates_declarees' | null;
  /** Date de démarrage des travaux passée ou déclarée (AAAA-MM), telle que lue. */
  readonly demarrage: string | null;
  readonly rapprochement: readonly RapprochementDate[];
  readonly conclusion: 'coherent' | 'decalage_affiche' | 'decalage_deplacerait_demarrage' | 'recalcul_necessaire' | 'non_verifiable' | null;
  /** Décalage (mois, signé) qui concilierait les dates du foncier et du permis (decalage_deplacerait_demarrage). */
  readonly decalageMois: number | null;
}

/**
 * Rapproche les dates DÉCLARÉES du foncier et du permis (annexe A) des phases du calcul (durées du moteur, inchangées)
 * et retient le calendrier affiché. Règles (au mois près) : la signature de la promesse ou du compromis tombe au plus tard
 * dans la phase d'acquisition ; le dépôt et l'obtention du permis dans la phase d'instruction ; l'affichage du permis entre
 * le début de l'instruction et le premier mois des délais de recours ; l'acte (premier mois des travaux du calcul) au plus
 * tard à la date limite de réalisation. Aucune date n'est inventée ; aucun montant n'est recalculé. Pure.
 */
export function calendrierOperation(options: OptionsFinancement, mois: readonly MoisTresorerie[], r: ResultatBilanUnique | null): CalendrierOperation {
  const { debut, origine } = demarrageEffectif(options);
  const debutParDemarrage = moisUnOperation(debut, mois);
  const p = options.pieces ?? null;
  const base = { demarrage: debut, decalageMois: null };
  const sansRapprochement = (conclusion: CalendrierOperation['conclusion']): CalendrierOperation => ({ ...base, debutOp: debutParDemarrage, origine: debutParDemarrage ? origine : null, rapprochement: [], conclusion });
  if (!p || !datesDeclareesPermisOuFoncier(p)) return sansRapprochement(null);
  const debTrav = mois.findIndex((m) => m.avancementTravauxPct > 0);
  const h = (cle: string) => { const x = r ? hypMoteur(r, cle) : undefined; return x && fini(x.valeur) && Number.isInteger(x.valeur) && x.valeur >= 0 ? x.valeur : null; };
  const a = h('dureeAcquisitionMois'), pc = h('dureePermisMois'), pu = h('dureePurgeMois');
  if (a === null || pc === null || pu === null || pc <= 0 || debTrav < 0 || debTrav !== a + pc + pu) return sansRapprochement('non_verifiable');

  // Contraintes sur M1 (rang absolu du mois 1) : intervalle [bas, haut] ; ±Infinity = sans borne.
  interface Contrainte { libelle: string; date: string; phase: string; de: number; a: number; bas: number; haut: number; motif: (m1: number) => string }
  const cs: Contrainte[] = [];
  const nomActe = 'Acte d’acquisition et ouverture du chantier';
  const rS = rangMois(p.foncierDateSignature);
  if (rS !== null && p.foncierNature !== 'acte_authentique') {
    cs.push({ libelle: 'Signature de la promesse ou du compromis', date: p.foncierDateSignature!, phase: 'Acquisition (maîtrise foncière)', de: 0, a: Math.max(0, a - 1), bas: rS - Math.max(0, a - 1), haut: Infinity,
      motif: () => 'signée après la phase d’acquisition du calcul' });
  }
  const rD = rangMois(p.permisDateDepot), rO = rangMois(p.permisDateObtention), rA = rangMois(p.permisDateAffichage), rL = rangMois(p.foncierDateLimite);
  const fenetre = (rang: number) => ({ bas: rang - (a + pc - 1), haut: rang - a });
  const avantApres = (rang: number, de: number) => (m1: number) => (rang < m1 + de ? 'antérieure à la phase du calcul' : 'postérieure à la phase du calcul');
  if (rD !== null) cs.push({ libelle: 'Dépôt du permis de construire', date: p.permisDateDepot!, phase: 'Permis de construire (instruction)', de: a, a: a + pc - 1, ...fenetre(rD), motif: avantApres(rD, a) });
  if (rO !== null) cs.push({ libelle: 'Obtention du permis de construire', date: p.permisDateObtention!, phase: 'Permis de construire (instruction)', de: a, a: a + pc - 1, ...fenetre(rO), motif: avantApres(rO, a) });
  if (rA !== null) cs.push({ libelle: 'Affichage du permis', date: p.permisDateAffichage!, phase: 'Instruction du permis, puis premier mois des délais de recours', de: a, a: a + pc, bas: rA - (a + pc), haut: rA - a, motif: avantApres(rA, a) });
  if (rL !== null && p.foncierNature !== 'acte_authentique') {
    cs.push({ libelle: 'Date limite de réalisation (promesse ou compromis)', date: p.foncierDateLimite!, phase: nomActe, de: debTrav, a: debTrav, bas: -Infinity, haut: rL - debTrav,
      motif: () => 'l’acte du calcul tombe après cette date' });
  }
  if (!cs.length) return sansRapprochement(null);
  const inter = cs.reduce((x, c) => ({ bas: Math.max(x.bas, c.bas), haut: Math.min(x.haut, c.haut) }), { bas: -Infinity, haut: Infinity });
  const conciliable = inter.bas <= inter.haut;
  const m1Demarrage = debutParDemarrage ? rangMois(debutParDemarrage) : null;
  let m1: number | null = m1Demarrage;
  let origineRetenue: CalendrierOperation['origine'] = m1 !== null ? origine : null;
  let conclusion: CalendrierOperation['conclusion'];
  let decalageMois: number | null = null;
  const dans = (v: number, c: { bas: number; haut: number }) => v >= c.bas && v <= c.haut;
  if (m1 !== null) {
    if (cs.every((c) => dans(m1!, c))) conclusion = 'coherent';
    else if (conciliable) {
      conclusion = 'decalage_deplacerait_demarrage';
      decalageMois = m1 < inter.bas ? inter.bas - m1 : inter.haut - m1;
    } else conclusion = 'recalcul_necessaire';
  } else if (conciliable) {
    // Sans date de démarrage : le calendrier est placé par les dates déclarées (affichage seul). Mois 1 retenu, dans l'ordre :
    // dépôt du permis = premier mois de l'instruction ; obtention = dernier mois de l'instruction ; borne basse ; borne haute.
    const candidats = [rD !== null ? rD - a : null, rO !== null ? rO - (a + pc - 1) : null, Number.isFinite(inter.bas) ? inter.bas : null, Number.isFinite(inter.haut) ? inter.haut : null];
    m1 = candidats.find((x): x is number => x !== null && dans(x, inter)) ?? null;
    conclusion = m1 !== null ? 'decalage_affiche' : 'non_verifiable';
    if (m1 !== null) origineRetenue = 'dates_declarees';
  } else conclusion = 'recalcul_necessaire';
  const debutOp = m1 !== null ? moisDuRang(m1) : null;
  const per = (de: number, a2: number) => (de === a2 ? libelleMois(de, debutOp) : `${libelleMois(de, debutOp)} à ${libelleMois(a2, debutOp)}`);
  const rapprochement = cs.map((c): RapprochementDate => {
    const ok = m1 === null ? null : dans(m1, c);
    return { libelle: c.libelle, date: c.date, phase: c.phase, periodeCalcul: per(c.de, c.a), coherente: ok,
      lecture: ok === null ? 'calendrier non placé (mois relatifs)' : ok ? 'cohérente avec le calendrier du calcul' : `en contradiction : ${c.motif(m1!)}` };
  });
  return { debutOp, origine: origineRetenue, demarrage: debut, rapprochement, conclusion, decalageMois };
}

const PHASE_COURTE: Readonly<Record<string, string>> = {
  'Acquisition (maîtrise foncière)': 'phase d’acquisition', 'Permis de construire (instruction)': 'instruction du permis',
  'Instruction du permis, puis premier mois des délais de recours': 'instruction du permis et premier mois des délais de recours',
  'Acte d’acquisition et ouverture du chantier': 'acte d’acquisition',
};
/** Texte du constat de rapprochement (section 9 et vigilance), sans « purge » ni conclusion juridique. Pure. */
export function constatCalendrier(c: CalendrierOperation): string | null {
  const contradictions = c.rapprochement.filter((x) => x.coherente === false);
  const liste = contradictions.map((x) => `${x.libelle.charAt(0).toLowerCase()}${x.libelle.slice(1)} le ${dateCourte(x.date)} (${PHASE_COURTE[x.phase] ?? x.phase} du calcul : ${x.periodeCalcul})`).join(' ; ');
  const mois = (n: number) => `${Math.abs(n)} mois`;
  switch (c.conclusion) {
    case 'coherent': return 'les dates déclarées du foncier et du permis (annexe A) tombent dans les phases correspondantes du calcul';
    case 'decalage_affiche': return `calendrier placé à partir des dates déclarées du foncier et du permis (annexe A), la date prévue de démarrage des travaux n’étant pas déclarée : affichage seulement (mêmes durées du calcul, mois translatés, aucun montant recalculé), mois 1 = ${libelleMois(0, c.debutOp)}`;
    case 'decalage_deplacerait_demarrage': return `dates déclarées en contradiction avec le calendrier du calcul : ${liste}. Un décalage de ${mois(c.decalageMois ?? 0)} ${c.decalageMois !== null && c.decalageMois < 0 ? 'plus tôt' : 'plus tard'} (mêmes durées) concilierait les dates du foncier et du permis, mais déplacerait le démarrage des travaux déclaré (${c.demarrage ? libelleMois(0, c.demarrage) : NON_RENSEIGNE}) : à trancher avec le porteur de projet`;
    case 'recalcul_necessaire': return `dates déclarées en contradiction avec le calendrier du calcul : ${liste}. Aucun décalage des mois (mêmes durées) ne concilie toutes les dates déclarées : l’enchaînement déclaré diffère des durées du calcul (acquisition, instruction du permis, délais de recours, par défaut [H]) ; un nouveau calcul avec les durées réelles est nécessaire — l’outil de bilan du chat ne reçoit pas aujourd’hui ces durées`;
    case 'non_verifiable': return 'dates déclarées du foncier et du permis (annexe A) non rapprochées : durées des phases du calcul non transmises';
    default: return null;
  }
}

/* ───────────────────────── BANQUE-COHERENCE-1 : rythme de ventes du calcul / pré-commercialisation constatée ───────────────────────── */

/**
 * À VALIDER PAR ALBÉ — écart, en points de chiffre d'affaires, au-delà duquel la part des ventes SUPPOSÉE par le calcul au
 * démarrage des travaux (hypothèse de rythme de ventes) est signalée face aux réservations CONSTATÉES (taux de
 * pré-commercialisation de la grille ou des réservations déclarées). 10 points : proposition de l'agent BANQUE-COHERENCE-1
 * (aucune source publique), « seuil de vigilance Mimmoza ». null = aucun seuil : écart montré sans jugement, aucun point.
 * Les lignes qui portent l'hypothèse disent « réservations constatées » : le dossier n'a qu'UN taux de
 * pré-commercialisation (banqueIntegration3.test.ts).
 */
export const SEUIL_ECART_RYTHME_VENTES_POINTS: number | null = 10;

export interface ComparaisonRythmeVentes {
  /** Ventes cumulées du calcul au premier mois des travaux, en % du chiffre d'affaires (hypothèse). */
  readonly hypothesePct: number | null;
  /** Libellé du premier mois des travaux (« mars 2027 », « mois 13 »). */
  readonly moisTravaux: string | null;
  readonly dureeCommercialisationMois: number | null;
  /** Pré-commercialisation constatée (% du CA TTC) et son origine ; null si non renseignée. */
  readonly constatePct: number | null;
  readonly origineConstate: 'grille' | 'declare' | 'part_declaree' | null;
  /** hypothèse − constaté, en points (1 décimale) ; null si l'un manque. */
  readonly ecartPoints: number | null;
  readonly auDelaDuSeuil: boolean;
}

/** Compare l'hypothèse de rythme de ventes du calcul et la pré-commercialisation constatée. Pure. */
export function comparaisonRythmeVentes(mois: readonly MoisTresorerie[] | null, debutOp: string | null, r: ResultatBilanUnique | null, pieces: PiecesDeclarees | null | undefined, caTtc: number | null): ComparaisonRythmeVentes {
  const debTrav = mois ? mois.findIndex((m) => m.avancementTravauxPct > 0) : -1;
  const hyp = mois && debTrav >= 0 ? Math.round(mois[debTrav].ventesCumuleesPct * 10) / 10 : null;
  const hCom = r ? hypMoteur(r, 'dureeCommercialisationMois') : undefined;
  const preco = montantPrecommercialisationRetenu(pieces);
  const taux = tauxPrecommercialisation(preco.montant, caTtc);
  const part = nombreDeclare(pieces?.reservationsPctCa);
  const constate = taux ?? part;
  const origine = taux !== null ? preco.origine : part !== null ? 'part_declaree' as const : null;
  const ecart = hyp !== null && constate !== null ? Math.round((hyp - constate) * 10) / 10 : null;
  return {
    hypothesePct: hyp, moisTravaux: debTrav >= 0 ? libelleMois(debTrav, debutOp) : null, dureeCommercialisationMois: hCom && fini(hCom.valeur) ? hCom.valeur : null,
    constatePct: constate, origineConstate: origine, ecartPoints: ecart, auDelaDuSeuil: ecart !== null && SEUIL_ECART_RYTHME_VENTES_POINTS !== null && ecart > SEUIL_ECART_RYTHME_VENTES_POINTS,
  };
}

const LIB_ORIGINE_CONSTATE = { grille: 'grille de prix déclarée', declare: 'réservations déclarées', part_declaree: 'part du chiffre d’affaires déclarée' } as const;
/** « 17,2 % du CA TTC (grille de prix déclarée) » ; « non renseignée ». Pure. */
export const libelleConstate = (c: ComparaisonRythmeVentes): string => (c.constatePct === null || !c.origineConstate ? 'non renseignée'
  : `${pct1(c.constatePct)} du CA${c.origineConstate === 'part_declaree' ? '' : ' TTC'} (${LIB_ORIGINE_CONSTATE[c.origineConstate]})`);

/** Colonne « Seuil de lecture » de la ligne de l'hypothèse (section 7 et classeur). Pure. */
export const libSeuilRythmeVentes = (): string => (SEUIL_ECART_RYTHME_VENTES_POINTS === null ? 'seuil non défini — présenté sans jugement'
  : `${LIB_SEUIL_MIMMOZA} : alerte si plus de ${SEUIL_ECART_RYTHME_VENTES_POINTS} points au-dessus des réservations constatées`);
/** Colonne « Lecture » : « écart de 37 points : au-delà du seuil de vigilance » ; sans seuil : « écart de 37 points » ; « — ». Pure. */
export function lectureEcartRythme(c: ComparaisonRythmeVentes): string {
  if (c.ecartPoints === null) return '—';
  const e = `écart de ${grouper(c.ecartPoints, Number.isInteger(c.ecartPoints) ? 0 : 1)} points`;
  return SEUIL_ECART_RYTHME_VENTES_POINTS === null ? e : `${e} : ${c.auDelaDuSeuil ? 'au-delà du seuil de vigilance' : 'en deçà du seuil de vigilance'}`;
}

/** Point de vigilance (section 11, fiche, classeur : même texte) quand l'hypothèse dépasse le constaté de plus du seuil. Pure. */
export function vigilanceRythmeVentes(c: ComparaisonRythmeVentes): string | null {
  if (!c.auDelaDuSeuil || c.hypothesePct === null || c.ecartPoints === null) return null;
  return `Commercialisation : le calcul suppose ${pct1(c.hypothesePct)} du chiffre d’affaires vendu au démarrage des travaux (${c.moisTravaux ?? NON_RENSEIGNE}), hypothèse de rythme de ventes${c.dureeCommercialisationMois !== null ? ` sur ${grouper(c.dureeCommercialisationMois)} mois` : ''} [H], alors que les réservations constatées représentent ${libelleConstate(c)} — écart de ${grouper(c.ecartPoints, Number.isInteger(c.ecartPoints) ? 0 : 1)} points, au-delà du ${LIB_SEUIL_MIMMOZA} de ${SEUIL_ECART_RYTHME_VENTES_POINTS} points : encaissements et besoin de trésorerie du calcul à confirmer par le rythme réel des réservations.`;
}

/** Phrase de lecture (section 7, section 9, classeur) distinguant l'hypothèse du calcul et le constaté. Pure. */
export function lectureRythmeVentes(c: ComparaisonRythmeVentes): string {
  return `Ventes supposées par le calcul au démarrage des travaux (${c.moisTravaux ?? NON_RENSEIGNE}) : ${c.hypothesePct === null ? NON_RENSEIGNE : `${pct1(c.hypothesePct)} du chiffre d’affaires`} — hypothèse de rythme de ventes${c.dureeCommercialisationMois !== null ? ` (${grouper(c.dureeCommercialisationMois)} mois de commercialisation)` : ''}, à ne pas confondre avec les réservations constatées : ${libelleConstate(c)}${c.ecartPoints !== null ? ` ; écart de ${grouper(c.ecartPoints, Number.isInteger(c.ecartPoints) ? 0 : 1)} points` : ''}.`;
}

/* ───────────────────────── Assemblage pour le dossier ───────────────────────── */

export interface PlanFinancementDossier {
  /** Éléments ajoutés à la section 7 (plan de financement, indicateurs du comité). */
  readonly elementsBilan: readonly ElementDocument[];
  /** Éléments de la section 9 (phases, échéancier) ; null = section 9 inchangée (trésorerie non disponible). */
  readonly elementsPlanning: readonly ElementDocument[] | null;
  readonly vigilance: readonly string[];
  /** Données manquantes propres au financement : branchées sur la section 12 quand des pièces sont déclarées (dossierBanque.ts). */
  readonly manques: readonly string[];
  /** Pour les tests et le journal. */
  readonly tresorerie: TresorerieMoteur;
  readonly echeancier: Echeancier | null;
  /** BANQUE-INTEGRATION-1 : l'apport DÉCLARÉ sert au ratio fonds propres / prix de revient (bilan sans apport). */
  readonly apportDeclareUtilise: boolean;
  /** BANQUE-MOTEUR-FRONT-1 : contrôle de la trésorerie transmise (null : rien de transmis) et origine des valeurs. */
  readonly controleTresorerie?: ControleTresorerieOutil | null;
  readonly origineTresorerie?: 'outil' | 'rejeu' | null;
  /** BANQUE-DECISIONS-1 : encours maximal du crédit calculé (section 7), à l'euro ; null = trésorerie non calculée. */
  readonly creditMaxCalcule?: number | null;
  /** BANQUE-COHERENCE-1 : calendrier retenu et rapprochement des dates déclarées ; null sans détail mensuel. */
  readonly calendrier?: CalendrierOperation | null;
  /** BANQUE-COHERENCE-1 : hypothèse de rythme de ventes du calcul face au constaté ; null sans trésorerie. */
  readonly rythmeVentes?: ComparaisonRythmeVentes | null;
}

/**
 * BANQUE-DECISIONS-1 (À VALIDER PAR ALBÉ) — écart, en % de l'encours maximal calculé, au-delà duquel le crédit SOLLICITÉ
 * (déclaré, annexe A) fait l'objet d'un point de vigilance chiffré (section 11, fiche). Seuil de vigilance Mimmoza, pas
 * une exigence de la banque. Proposition : 20 %.
 */
export const SEUIL_ECART_CREDIT_SOLLICITE_PCT = 20;
/** BANQUE-REPRISE-1 — décision « rapprochement crédit sollicité / encours calculé » (À VALIDER PAR ALBÉ) : allumée par son
 *  propre commit ; faux = aucun rapprochement (sortie d'avant : crédit sollicité déclaré seul). */
export const DECISION_RAPPROCHEMENT_CREDIT: boolean = false;

/** Rapprochement du crédit sollicité (déclaré) et de l'encours maximal calculé : constat chiffré, jamais un jugement. */
export interface RapprochementCredit {
  readonly sollicite: number;
  readonly encoursMax: number;
  /** (sollicité − encours maximal) ÷ encours maximal, en %, à une décimale ; null si l'encours maximal calculé est nul. */
  readonly ecartPct: number | null;
  /** Complément affiché à côté du montant déclaré (fiche et section 7). */
  readonly texte: string;
  /** Point de vigilance (section 11) si l'écart dépasse SEUIL_ECART_CREDIT_SOLLICITE_PCT ; sinon null. */
  readonly vigilance: string | null;
}

/**
 * Crédit sollicité DÉCLARÉ face à l'encours maximal du crédit CALCULÉ par la trésorerie (section 7) : aucun nouveau
 * calcul, seulement l'écart entre deux montants existants. null si l'un des deux manque. Pure.
 */
export function rapprochementCredit(sollicite: unknown, encoursMax: number | null | undefined): RapprochementCredit | null {
  if (!DECISION_RAPPROCHEMENT_CREDIT) return null;
  const s = nombreDeclare(sollicite);
  if (s === null || typeof encoursMax !== 'number' || !Number.isFinite(encoursMax) || encoursMax < 0) return null;
  const e = Math.round(encoursMax);
  const texte = `encours maximal calculé : ${eur(e)} (section 7)`;
  if (e === 0) {
    return { sollicite: s, encoursMax: e, ecartPct: null, texte,
      vigilance: s > 0 ? `Financement : crédit sollicité (déclaré, montant en annexe A) alors que le calcul de trésorerie ne tire aucun crédit (encours maximal calculé : 0 €, section 7).` : null };
  }
  const ecartPct = Math.round(((s - e) / e) * 1000) / 10;
  const vigilance = Math.abs(ecartPct) > SEUIL_ECART_CREDIT_SOLLICITE_PCT
    ? `Financement : crédit sollicité (déclaré, montant en annexe A) ${ecartPct > 0 ? 'supérieur' : 'inférieur'} de ${pct1(Math.abs(ecartPct))} à l’encours maximal calculé de ${eur(e)} (section 7) — écart au-delà du ${LIB_SEUIL_MIMMOZA} de ${pct(SEUIL_ECART_CREDIT_SOLLICITE_PCT)}.`
    : null;
  return { sollicite: s, encoursMax: e, ecartPct, texte, vigilance };
}

export const datesDeclareesPermisOuFoncier = (p: PiecesDeclarees | null | undefined): boolean => !!p && !!(p.foncierDateSignature || p.permisDateDepot || p.permisDateObtention || p.permisDateAffichage);

/** Plan de financement, indicateurs et échéancier d'un bilan (complet ou non). Pure. */
export function planFinancement(b: BilanProjet | null, srcBilan: string, options: OptionsFinancement = {}): PlanFinancementDossier {
  const vigilance: string[] = [];
  const manques: string[] = [];
  const { debut, origine: origineDebut } = demarrageEffectif(options);
  const pieces = options.pieces ?? null;
  const S0 = SEUIL_PRECOMMERCIALISATION_PCT;
  const partDeclaree = nombreDeclare(pieces?.reservationsPctCa);
  if (!b || b.etat !== 'complet' || b.coutTotal === null || b.caHt === null || b.resultat === null) {
    // Sans bilan complet, le taux ne peut pas être calculé : la part du CA DÉCLARÉE sert de repli, marquée « déclaré ».
    if (partDeclaree !== null && partDeclaree < S0) vigilance.push(`Pré-commercialisation : part du chiffre d’affaires de ${pct1(partDeclaree)} (déclaré par l’utilisateur, annexe A ; taux non calculable sans bilan complet), en dessous du ${LIB_SEUIL_MIMMOZA} de ${pct(S0)}.`);
    return {
      elementsBilan: [{ type: 'paragraphe', texte: 'Plan de financement (fonds propres, crédit, besoin de trésorerie, TRI) : non renseigné (bilan détaillé non calculé).' }],
      elementsPlanning: null, vigilance, manques: ['Plan de financement et trésorerie : non renseignés (bilan détaillé non calculé)'],
      tresorerie: { etat: 'indisponible', motif: 'bilan non calculé' }, echeancier: null, apportDeclareUtilise: false,
    };
  }
  const src = sourceTresorerie(b);
  const t = src.rejeu;
  // BANQUE-COHERENCE-1 : calendrier retenu (D3, puis rapprochement des dates déclarées) — même règle que le classeur.
  const cal = src.mois ? calendrierOperation(options, src.mois, src.resultat) : null;
  // BANQUE-COHERENCE-1 : hypothèse de rythme de ventes du calcul face à la pré-commercialisation constatée.
  const rythme = src.indicateurs ? comparaisonRythmeVentes(src.mois, cal?.debutOp ?? null, src.resultat, pieces, b.caTtc) : null;
  const srcT = 'calcul de trésorerie mensuel Mimmoza'; // BANQUE-RACCORD-1 : sans « moteur de bilan » (jargon, BANQUE-FORME-1 § 4)
  const el: ElementDocument[] = [];

  // ── Emplois : coût total par nature (sortie de l'outil) ──
  const secs = Object.entries(b.totauxSections);
  el.push({ type: 'tableau', titre: 'Plan de financement — emplois (coût total HT par nature)', tete: ['Emploi', 'Montant HT', 'Source'],
    lignes: [...secs.map(([k, v]) => [LIB_SECTION[k] ?? k, eur(v), srcBilan]), ['Total des emplois (coût total HT)', eur(b.coutTotal), 'somme des natures = coût total du bilan']], derniereLigneTotal: true });

  // ── Ressources, besoin, crédit, TRI (calcul de trésorerie) ──
  const res: string[][] = [];
  let ind: { fp: number | null; besoin: number | null; credit: number | null } = { fp: null, besoin: null, credit: null };
  let rapCredit: RapprochementCredit | null = null;
  // Apport DÉCLARÉ (annexe A) : utilisé seulement si le bilan n'a AUCUN apport (ni saisi, ni appelé par le calcul) ;
  // jamais additionné, jamais réinjecté dans la trésorerie rejouée.
  const apportDeclare = nombreDeclare(pieces?.apportFondsPropres);
  let fpDeclare = false;
  if (src.indicateurs) {
    // BANQUE-MOTEUR-FRONT-1 : `i` = valeurs transmises par l'outil si présentes (rejeu = contrôle), sinon rejouées.
    const r = src.resultat, i = src.indicateurs, mois = src.mois, outil = src.controle;
    const hTaux = r ? hypMoteur(r, 'tauxCreditPct') : undefined;
    const fp = euro(i.fondsPropres), besoin = euro(i.besoinMax), credit = euro(i.creditMax);
    const fpConnu = i.apportSaisi || fp > 0;
    fpDeclare = !fpConnu && apportDeclare !== null;
    ind = { fp: fpConnu ? fp : fpDeclare ? apportDeclare : null, besoin, credit };
    rapCredit = rapprochementCredit(pieces?.creditSollicite, credit);
    if (rapCredit?.vigilance) vigilance.push(rapCredit.vigilance);
    const tirages = i.tirages;
    const hCom = r ? hypMoteur(r, 'dureeCommercialisationMois') : undefined;
    const triTexte = (x: IndicateursTresorerie['triProjet']) => (x.valeurPct === null ? `non calculé${x.motif ? ` (${x.motif})` : ''}` : pct1(Math.round(x.valeurPct * 10) / 10));
    res.push(
      fpDeclare
        ? ['Fonds propres apportés', 'apport déclaré par l’utilisateur (montant en annexe A)', 'déclaré, non repris dans le calcul de trésorerie : le calcul porte tout le besoin par le crédit [H]']
        : ['Fonds propres apportés', fpConnu ? eur(fp) : `${nonRenseignePour('Fonds propres apportés')} (aucun apport saisi)`, fpConnu ? `${i.apportSaisi ? 'apport du porteur de projet' : 'complément de fonds propres appelé par le calcul'} — ${srcT}` : '[H] le calcul porte tout le besoin par le crédit'],
      ['Crédit d’accompagnement — encours maximal', eur(credit), `encours de crédit le plus élevé en fin de mois — ${srcT}`],
      // BANQUE-DECISIONS-1 (À VALIDER PAR ALBÉ) : crédit sollicité DÉCLARÉ rapproché de l'encours maximal calculé.
      // Montant déclaré : en annexe A seulement (règle BANQUE-PIECES-1 : aucun montant déclaré dans les sections 1 à 11).
      ...(rapCredit ? [['Crédit sollicité', 'déclaré par l’utilisateur (montant en annexe A)', `rapproché de l’encours maximal calculé (${eur(rapCredit.encoursMax)})${rapCredit.ecartPct === null ? '' : ` : écart de ${rapCredit.ecartPct > 0 ? '+' : rapCredit.ecartPct < 0 ? '−' : ''}${pct1(Math.abs(rapCredit.ecartPct))}`}`]] : []),
      ['Crédit d’accompagnement — tirages cumulés', eur(tirages), `somme des tirages mensuels — ${srcT}`],
      ['Ventes encaissées (appels de fonds VEFA, HT)', eur(b.caHt), `appels de fonds selon l’avancement des travaux, solde à la livraison — ${srcT}`],
      ['Besoin maximal de trésorerie', eur(besoin), `pic, sur l’ensemble des mois, du besoin cumulé (décaissements, frais financiers et intérêts moins encaissements) — ${srcT}`],
      ['Frais financiers totaux', eur(i.fraisFinanciers), `dont intérêts sur l’encours ${eur(euro(i.interets))} — ${srcBilan}`],
      ['Taux du crédit', hTaux && fini(hTaux.valeur) ? `${grouper(hTaux.valeur, Number.isInteger(hTaux.valeur) ? 0 : 2)} % par an` : NON_RENSEIGNE, sourceHyp(hTaux)],
      ['TRI de l’opération (flux hors financement, annualisé)', triTexte(i.triProjet), `taux annuel qui annule les flux mensuels de l’opération — ${srcT}`],
      ['TRI des fonds propres (annualisé)', triTexte(i.triFondsPropres), `flux des fonds propres (apports, restitution finale) — ${srcT}`],
      ['Durée de l’opération', `${i.dureeMois} mois`, `du premier décaissement au dernier encaissement — ${srcT}`],
      // BANQUE-COHERENCE-1 : AVANT « Ventes réservées au démarrage des travaux » — une HYPOTHÈSE de rythme de ventes du calcul,
      // lue par un banquier comme un taux de réservation contredisant la pré-commercialisation constatée (indicateurs ci-dessous).
      [LIB_VENTES_SUPPOSEES, rythme?.hypothesePct == null ? NON_RENSEIGNE : pct1(rythme.hypothesePct),
        `hypothèse de rythme de ventes du calcul (${hCom && fini(hCom.valeur) ? `${hCom.valeur} mois de commercialisation` : 'durée non précisée'}), non constatée — ${sourceHyp(hCom)} ; réservations constatées : indicateurs du comité ci-dessous`],
      ['Préventes exigées pour la mise en place du crédit', NON_RENSEIGNE, 'non modélisées par le moteur (condition à fixer avec la banque)'],
    );
    el.push({ type: 'tableau', titre: 'Plan de financement — ressources et besoin de trésorerie', tete: ['Élément', 'Valeur', 'Source et calcul'], lignes: res.map(accorder) });
    const lectureT = 'Lecture : les ressources ne s’additionnent pas ; le crédit est tiré mois par mois et remboursé par les encaissements des ventes. Le besoin maximal mesure le pic à financer par les fonds propres et le crédit. Trésorerie calculée hors TVA (TVA et son préfinancement non modélisés), résultat avant impôt sur les sociétés.';
    const controleT = !outil ? '' : outil.etat === 'identique'
      ? 'contrôle : le calcul rejoué avec les données d’entrée du bilan retrouve ces valeurs à un euro près'
      : outil.etat === 'ecart'
        ? 'contrôle : le calcul rejoué avec les données d’entrée du bilan s’en écarte (voir les points de vigilance) ; seules les valeurs transmises sont reprises'
        : `contrôle par recalcul non effectué (${outil.motif})`;
    el.push({ type: 'paragraphe', ton: 'discret', texte: !outil
      ? `Source : ${srcT}, rejoué avec les données d’entrée du bilan ; postes, chiffre d’affaires, coût total et résultat identiques à l’euro au bilan (${srcBilan}). ` + lectureT
      : `Source : ${srcT}, transmis avec le bilan (${srcBilan})${src.origineMois === 'outil' ? ', mois compris' : ''} ; ${controleT}. ` + lectureT });
    if (!i.apportSaisi && !fpDeclare) {
      vigilance.push(`Financement : aucun apport en fonds propres saisi — le calcul porte la totalité du besoin par le crédit (encours maximal ${eur(credit)}) [H].`);
      manques.push('Apport en fonds propres et plafond du crédit d’accompagnement : non renseignés');
    }
    if (i.triProjet.valeurPct !== null && i.triProjet.valeurPct < 0) vigilance.push(`Financement : TRI de l’opération négatif (${pct1(Math.round(i.triProjet.valeurPct * 10) / 10)}).`);
    if (i.triFondsPropres.valeurPct !== null && i.triFondsPropres.valeurPct < 0) vigilance.push(`Financement : TRI des fonds propres négatif (${pct1(Math.round(i.triFondsPropres.valeurPct * 10) / 10)}).`);
    const apportSaisiEur = fini(b.chiffresEntree?.fonds_propres_eur) ? b.chiffresEntree!.fonds_propres_eur as number : 0;
    if (r ? r.avertissements.some((x) => /Complément de fonds propres/.test(x)) : fp > apportSaisiEur + TOLERANCE_CONTROLE_EUR) vigilance.push('Financement : le calcul appelle un complément de fonds propres (apport saisi ou plafond du crédit insuffisant).');
    if (outil?.etat === 'ecart') vigilance.push(`Trésorerie : le calcul rejoué pour contrôle s’écarte de plus d’un euro du calcul transmis avec le bilan (${outil.ecarts.map((e) => `${e.libelle} : ${e.transmis} transmis, ${e.recalcule} recalculé`).join(' ; ')}) — valeurs transmises retenues, détail rejoué non repris — à faire vérifier.`);
    // BANQUE-TABLEUR-1 : appels de fonds VEFA (art. R261-14 du CCH). BANQUE-MOTEUR-FRONT-1 : contrôle du moteur s'il est transmis.
    if (b.appelsFondsVefa) vigilance.push(vigilanceVefaOutil(b.appelsFondsVefa));
    else if (r) {
      const vefa = controleAppelsFondsVefa(r);
      if (!vefa.jalonsModelises && r.recettes.length) vigilance.push(VIGILANCE_VEFA_JALONS);
      if (vefa.plafond95Tenu === false) vigilance.push(`Appels de fonds VEFA : avant la livraison, le calcul encaisse jusqu’à ${pct1(vefa.maxEncaisseAvantLivraisonPct)} du prix des lots vendus, au-delà du plafond de 95 % à l’achèvement (${REFERENCE_R261_14}) — à vérifier.`);
    } else if (b.recettes.length) vigilance.push(VIGILANCE_VEFA_JALONS);
  } else {
    el.push({ type: 'paragraphe', texte: `Ressources, besoin maximal de trésorerie, crédit maximal et TRI : non renseignés (${src.motif}).` });
    manques.push(`Trésorerie de l’opération (besoin maximal, crédit, TRI) : non renseignée (${src.motif})`);
  }

  // ── Indicateurs du comité (seuils : SEUILS_COMITE, décision d'Albé du 08/12/2026) ──
  const S = SEUILS_COMITE;
  const lignesInd: string[][] = [];
  const sansSeuil = 'seuil non défini — présenté sans jugement';
  const libSeuil = (seuil: number | null, sens: 'min' | 'max') => (seuil === null ? sansSeuil : `${LIB_SEUIL_MIMMOZA} : ${sens === 'min' ? 'alerte en dessous de' : 'alerte au-dessus de'} ${pct(seuil)}`);
  const lecture = (v: number | null, seuil: number | null, sens: 'min' | 'max') => (v === null || seuil === null ? '—' : (sens === 'min' ? v >= seuil : v <= seuil) ? 'au-delà du seuil de vigilance' : 'sous le seuil de vigilance');
  const ligneRatio = (lib: string, v: number | null, calc: string, seuil: number | null, sens: 'min' | 'max', complement = '') =>
    lignesInd.push([lib, pct1(v), calc, `${libSeuil(seuil, sens)}${complement}`, lecture(v, seuil, sens)]);
  const marge = b.margePct;
  ligneRatio('Marge / chiffre d’affaires HT', marge, 'résultat ÷ CA HT (bilan)', S.margeSurCaHtMinPct, 'min', b.margeCiblePct !== null ? ` ; marge cible du porteur : ${pct(b.margeCiblePct)}` : '');
  if (marge !== null && S.margeSurCaHtMinPct !== null && marge < S.margeSurCaHtMinPct) vigilance.push(`Indicateurs : marge de ${pct1(marge)} du CA HT, en dessous du ${LIB_SEUIL_MIMMOZA} de ${pct(S.margeSurCaHtMinPct)}.`);
  const rFp = ind.fp === null ? null : ratioPct(ind.fp, b.coutTotal);
  if (fpDeclare) {
    lignesInd.push(['Fonds propres / prix de revient', rFp === null ? NON_RENSEIGNE : `${pct1(rFp)} (déclaré)`, 'apport DÉCLARÉ par l’utilisateur (annexe A) ÷ coût total HT (prix de revient) ; non repris dans le calcul de trésorerie',
      libSeuil(S.fondsPropresSurPrixRevientMinPct, 'min'), lecture(rFp, S.fondsPropresSurPrixRevientMinPct, 'min')]);
  } else ligneRatio('Fonds propres / prix de revient', rFp, 'fonds propres apportés ÷ coût total HT (prix de revient)', S.fondsPropresSurPrixRevientMinPct, 'min');
  if (rFp !== null && S.fondsPropresSurPrixRevientMinPct !== null && rFp < S.fondsPropresSurPrixRevientMinPct) vigilance.push(`Indicateurs : fonds propres de ${pct1(rFp)}${fpDeclare ? ' (apport déclaré)' : ''} du prix de revient, en dessous du ${LIB_SEUIL_MIMMOZA} de ${pct(S.fondsPropresSurPrixRevientMinPct)}.`);
  const rCout = ratioPct(b.resultat, b.coutTotal);
  ligneRatio('Résultat / coût total', rCout, 'résultat ÷ coût total HT', S.resultatSurCoutTotalMinPct, 'min');
  if (rCout !== null && S.resultatSurCoutTotalMinPct !== null && rCout < S.resultatSurCoutTotalMinPct) vigilance.push(`Indicateurs : résultat de ${pct1(rCout)} du coût total, en dessous du ${LIB_SEUIL_MIMMOZA} de ${pct(S.resultatSurCoutTotalMinPct)}.`);
  const rBesoin = ind.besoin === null ? null : ratioPct(ind.besoin, b.coutTotal);
  ligneRatio('Besoin maximal de trésorerie / coût total', rBesoin, 'besoin maximal ÷ coût total HT', S.besoinMaxSurCoutTotalMaxPct, 'max');
  if (rBesoin !== null && S.besoinMaxSurCoutTotalMaxPct !== null && rBesoin > S.besoinMaxSurCoutTotalMaxPct) vigilance.push(`Indicateurs : besoin maximal de trésorerie de ${pct1(rBesoin)} du coût total, au-dessus du ${LIB_SEUIL_MIMMOZA} de ${pct(S.besoinMaxSurCoutTotalMaxPct)}.`);
  const rCredit = ind.credit === null ? null : ratioPct(ind.credit, b.coutTotal);
  ligneRatio('Crédit maximal / coût total', rCredit, 'encours maximal du crédit ÷ coût total HT', S.creditMaxSurCoutTotalMaxPct, 'max');
  if (rCredit !== null && S.creditMaxSurCoutTotalMaxPct !== null && rCredit > S.creditMaxSurCoutTotalMaxPct) vigilance.push(`Indicateurs : crédit maximal de ${pct1(rCredit)} du coût total, au-dessus du ${LIB_SEUIL_MIMMOZA} de ${pct(S.creditMaxSurCoutTotalMaxPct)}.`);
  // Pré-commercialisation : le moteur ne la modélise pas ; taux calculé sur les réservations DÉCLARÉES (annexe A) ÷ CA TTC
  // du bilan. Le taux calculé fait foi ; la part déclarée ne sert que de repli quand le CA TTC du bilan manque.
  // BANQUE-INTEGRATION-3 : grille de prix déclarée → montant réservé calculé (un seul taux dans tout le dossier).
  const preco = montantPrecommercialisationRetenu(pieces);
  const tauxPreco = tauxPrecommercialisation(preco.montant, b.caTtc);
  if (tauxPreco !== null) {
    ligneRatio(LIB_PRECO_CONSTATEE, tauxPreco, calculPrecommercialisation(preco.origine), S.preCommercialisationSurCaTtcMinPct, 'min');
    if (tauxPreco < S.preCommercialisationSurCaTtcMinPct) vigilance.push(`Indicateurs : pré-commercialisation de ${pct1(tauxPreco)} du CA TTC (${preco.origine === 'grille' ? 'grille de prix déclarée' : 'réservations déclarées'}), en dessous du ${LIB_SEUIL_MIMMOZA} de ${pct(S.preCommercialisationSurCaTtcMinPct)}.`);
    if (partDeclaree !== null && Math.abs(partDeclaree - tauxPreco) > 1) vigilance.push(`Indicateurs : part du chiffre d’affaires déclarée pour la pré-commercialisation (${pct1(partDeclaree)}) différente de plus d’un point du taux calculé sur le bilan (${pct1(tauxPreco)}) — le taux calculé fait foi.`);
  } else if (partDeclaree !== null) {
    lignesInd.push(['Pré-commercialisation / CA TTC', `${pct1(partDeclaree)} (déclaré)`, 'part du chiffre d’affaires DÉCLARÉE par l’utilisateur (annexe A) ; taux non calculable (montant des réservations ou CA TTC du bilan non renseigné)',
      libSeuil(S.preCommercialisationSurCaTtcMinPct, 'min'), lecture(partDeclaree, S.preCommercialisationSurCaTtcMinPct, 'min')]);
    if (partDeclaree < S.preCommercialisationSurCaTtcMinPct) vigilance.push(`Indicateurs : pré-commercialisation de ${pct1(partDeclaree)} du CA (déclaré par l’utilisateur ; taux non calculable), en dessous du ${LIB_SEUIL_MIMMOZA} de ${pct(S.preCommercialisationSurCaTtcMinPct)}.`);
  } else {
    lignesInd.push(['Pré-commercialisation / CA TTC', NON_RENSEIGNE, 'non modélisée par le moteur ; taux déclaré non renseigné', libSeuil(S.preCommercialisationSurCaTtcMinPct, 'min'), '—']);
  }
  // BANQUE-COHERENCE-1 : l'hypothèse de rythme de ventes du calcul, à côté du constaté, avec son propre seuil (en points).
  if (rythme && rythme.hypothesePct !== null) {
    lignesInd.push([LIB_VENTES_SUPPOSEES, pct1(rythme.hypothesePct), `ventes cumulées du calcul au premier mois des travaux (${rythme.moisTravaux ?? NON_RENSEIGNE}) ; hypothèse, non constatée`,
      libSeuilRythmeVentes(), lectureEcartRythme(rythme)]);
    const vr = vigilanceRythmeVentes(rythme);
    if (vr) vigilance.push(vr);
  }
  el.push({ type: 'tableau', titre: 'Indicateurs du comité de crédit', tete: ['Indicateur', 'Valeur', 'Calcul', 'Seuil de lecture', 'Lecture'], lignes: lignesInd.map(accorder) });
  el.push({ type: 'paragraphe', ton: 'discret', texte: `Ratios calculés à une décimale à partir des montants du bilan et du calcul de trésorerie ; source : ${srcBilan}. Les seuils indiqués sont des seuils de vigilance Mimmoza, pas des exigences de la banque : chaque établissement fixe les siennes.` });

  // ── Postes attendus par un banquier, à 0 € dans le bilan (aucune valeur donnée) ──
  // BANQUE-MOTEUR-FRONT-1 : `postes_a_chiffrer` du moteur s'il est transmis (une saisie explicite à 0 n'y figure pas).
  if (b.postesAChiffrer) {
    for (const p of b.postesAChiffrer) vigilance.push(vigilancePosteAChiffrer(p));
  } else if (b.postes.length) {
    for (const p of POSTES_ATTENDUS_PAR_LA_BANQUE) {
      if (!b.postes.some((x) => p.motif.test(x.label) && x.montant_eur !== 0)) vigilance.push(`Bilan : ${p.libelle} — poste à 0 € dans le bilan — à chiffrer.`);
    }
  }

  // ── Section 9 : phases et échéancier trimestriel ──
  let planning: ElementDocument[] | null = null;
  let ech: Echeancier | null = null;
  if (src.mois) {
    // BANQUE-MOTEUR-FRONT-1 : mois transmis par l'outil, sinon rejoués (sans trésorerie transmise, ou rejeu identique).
    const mois = src.mois;
    // Sans calcul rejoué utilisable, les durées des phases antérieures aux travaux ne sont pas connues : « non renseignées ».
    const r = src.resultat ?? ({ hypotheses: [], tresorerie: mois } as unknown as ResultatBilanUnique);
    // D3 : `debut` = mois de démarrage des TRAVAUX ; le mois 1 de l'opération est remonté des durées du calcul.
    const debTrav = mois.findIndex((m) => m.avancementTravauxPct > 0);
    // BANQUE-COHERENCE-1 : calendrier retenu (date de démarrage des travaux, sinon dates déclarées du foncier et du permis).
    const c9 = cal ?? calendrierOperation(options, mois, src.resultat);
    const debutOp = c9.debutOp;
    const phases = phasesDuMoteur(r, debutOp);
    ech = echeancierTrimestriel(mois, b, debutOp);
    const remontee = debutOp
      ? `premier mois des travaux = ${libelleMois(debTrav, debutOp)} ; les phases antérieures du calcul (acquisition, permis, délais de recours) sont remontées avec leurs durées (mois 1 = ${libelleMois(0, debutOp)}, premier mois de l’opération)`
      : '';
    const constat = constatCalendrier(c9);
    planning = [
      { type: 'paragraphe', texte: debutOp && c9.origine === 'dates_declarees'
        ? `Dates placées à partir des dates déclarées du foncier et du permis (annexe A) : ${constat}. Premier mois des travaux = ${libelleMois(debTrav, debutOp)} ; date prévue de démarrage des travaux : non déclarée. Durées du calcul de trésorerie [H].`
        : debutOp && origineDebut === 'declaree'
        ? `Dates calculées à partir de la date prévue de démarrage des travaux déclarée par l’utilisateur (annexe A) : ${remontee}. Durées du calcul de trésorerie [H] ; ${datesDeclareesPermisOuFoncier(pieces) ? (c9.rapprochement.length ? 'rapprochement avec les dates déclarées du foncier et du permis ci-dessous' : 'les dates déclarées du foncier et du permis figurent en annexe A et ne sont pas reprises dans ce calendrier') : 'dates d’acte et de dépôt du permis réelles : non renseignées'}.`
        : debutOp
        ? `Dates calculées à partir de la date prévue de démarrage des travaux fournie : ${remontee}. Durées du calcul de trésorerie ; dates d’acte et de dépôt du permis réelles : non renseignées.`
        : debut
        ? `Calendrier exprimé en mois relatifs (mois 1 = premier mois de l’opération) : la date prévue de démarrage des travaux (${libelleMois(0, debut)}) n’a pas pu être placée, le calcul ne comportant aucun mois de travaux. Durées du calcul de trésorerie ; dates d’acte, de dépôt du permis et d’ouverture de chantier : non renseignées.`
        : 'Calendrier exprimé en mois relatifs (mois 1 = premier mois de l’opération) : date de démarrage non renseignée (date prévue de démarrage des travaux). Durées du calcul de trésorerie ; dates d’acte, de dépôt du permis et d’ouverture de chantier : non renseignées.' },
      { type: 'tableau', titre: 'Phases de l’opération', tete: ['Phase', 'Durée', 'Période', 'Source'], lignes: phases.map((p) => [p.phase, p.duree, p.periode, p.source]) },
      // BANQUE-COHERENCE-1 : dates déclarées (annexe A) face aux phases du calcul, et conclusion explicite.
      ...(c9.rapprochement.length ? [
        { type: 'tableau' as const, titre: 'Rapprochement avec les dates déclarées (annexe A)', tete: ['Date déclarée', 'Date', 'Phase du calcul', 'Période du calcul', 'Lecture'],
          lignes: c9.rapprochement.map((x) => [x.libelle, dateCourte(x.date), x.phase, x.periodeCalcul, x.lecture]) },
        ...(constat && c9.origine !== 'dates_declarees' ? [{ type: 'paragraphe' as const, ton: (c9.conclusion === 'coherent' ? 'discret' : 'fort') as 'discret' | 'fort', texte: `Rapprochement : ${constat}.` }] : []),
      ] : []),
      ...(rythme && rythme.hypothesePct !== null ? [{ type: 'paragraphe' as const, ton: 'discret' as const, texte: `Commercialisation (rythme de vente) : ${lectureRythmeVentes(rythme)}` }] : []),
      { type: 'tableau', titre: 'Échéancier de trésorerie par trimestre (HT)', tete: ['Trimestre', 'Encaissements', 'Décaissements', 'Frais financiers', 'Apports fonds propres', 'Tirages crédit', 'Remboursements crédit', 'Encours fin'],
        lignes: [...ech.trimestres.map((q) => [q.libelle, eur(q.encaissements), eur(q.decaissements), eur(q.fraisFinanciers), eur(q.apports), eur(q.tirages), eur(q.remboursements), eur(q.encoursFin)]),
          ['Total', eur(ech.totaux.encaissements), eur(ech.totaux.decaissements), eur(ech.totaux.fraisFinanciers), eur(ech.totaux.apports), eur(ech.totaux.tirages), eur(ech.totaux.remboursements), '—']], derniereLigneTotal: true },
      { type: 'paragraphe', ton: 'discret', texte: `Trimestres agrégés à partir des mois du ${srcT}. Sommes de contrôle : ${ech.controle.detail.map((x) => `${x.libelle} (${eur(x.somme)} pour ${eur(x.cible)})`).join(' ; ')}. Chaque trimestre est arrondi à l’euro, les arrondis étant répartis pour que les totaux égalent ceux du bilan.` },
    ];
    if (datesDeclareesPermisOuFoncier(pieces)) vigilance.push(vigilanceCalendrier(c9));
    if (!ech.controle.ok) vigilance.push('Échéancier : les sommes de contrôle des trimestres ne retrouvent pas exactement les totaux du bilan — à faire vérifier.');
  }
  return { elementsBilan: el, elementsPlanning: planning, vigilance, manques, tresorerie: t, echeancier: ech, apportDeclareUtilise: fpDeclare, controleTresorerie: src.controle, origineTresorerie: src.indicateurs?.origine ?? null, creditMaxCalcule: ind.credit, calendrier: cal, rythmeVentes: rythme };
}

/**
 * BANQUE-COHERENCE-1 — hypothèses du calcul (moteur) qui REPRENNENT une hypothèse du bilan programme : la couche programme
 * les transmet au moteur comme « saisies », leur vraie provenance est celle du bilan (même donnée, même source partout).
 */
export const HYPOTHESE_BILAN_DU_MOTEUR: Readonly<Record<string, string>> = Object.freeze({
  fraisAcquisitionPct: 'fraisNotairePct', coutTravauxEurM2Sdp: 'coutTravauxEurM2Sdp', droitsPct: 'regimeAcquisition',
});

/** Hypothèse du bilan reprise par une hypothèse du calcul (HYPOTHESE_BILAN_DU_MOTEUR) ; undefined sinon. Pure. */
export function hypotheseBilanDuMoteur(h: Pick<HypotheseResolue, 'cle'>, b: BilanProjet | null | undefined): BilanProjet['hypotheses'][number] | undefined {
  const cleBilan = HYPOTHESE_BILAN_DU_MOTEUR[h.cle];
  return cleBilan ? b?.hypotheses.find((x) => x.cle === cleBilan) : undefined;
}

/** BANQUE-COHERENCE-1 : libellés distincts du constaté et de l'hypothèse (section 7, fiche, classeur). */
export const LIB_PRECO_CONSTATEE = 'Pré-commercialisation / CA TTC';
export const LIB_VENTES_SUPPOSEES = 'Ventes supposées au démarrage des travaux (hypothèse de rythme du calcul)';

/**
 * Point de vigilance « Planning » (section 11, fiche, classeur). AVANT (BANQUE-RACCORD-1) : « … elles ne reprennent pas les
 * dates déclarées du foncier et du permis (annexe A) — calendrier à rapprocher. » ; BANQUE-COHERENCE-1 : le rapprochement
 * est fait (section 9) et son résultat est dit, dates à l'appui. Pure.
 */
export function vigilanceCalendrier(c: CalendrierOperation): string {
  const tete = c.origine === 'declaree' || c.origine === 'parametre'
    ? 'Planning : les phases du calcul antérieures aux travaux (acquisition, permis, délais de recours) sont remontées depuis la date prévue de démarrage des travaux avec les durées par défaut [H]'
    : c.origine === 'dates_declarees'
      ? 'Planning : date prévue de démarrage des travaux non déclarée ; les phases du calcul (durées par défaut [H]) sont placées sur les dates déclarées du foncier et du permis (affichage, montants inchangés)'
      : 'Planning : les phases du calcul (acquisition, permis, délais de recours) partent du mois 1 avec les durées par défaut [H]';
  switch (c.conclusion) {
    case 'coherent': return `${tete} ; les dates déclarées du foncier et du permis (annexe A) tombent dans les phases correspondantes (section 9).`;
    case 'decalage_affiche': return `${tete} — à confirmer par une date prévue de démarrage des travaux.`;
    case 'decalage_deplacerait_demarrage':
    case 'recalcul_necessaire': return `${tete} ; ${constatCalendrier(c)} (section 9).`;
    default: return `${tete} ; elles ne reprennent pas les dates déclarées du foncier et du permis (annexe A) — calendrier à rapprocher.`;
  }
}

/* ───────────────────────── BANQUE-TABLEUR-1 : appels de fonds VEFA ───────────────────────── */

/**
 * Article R261-14 du code de la construction et de l'habitation (vente en l'état futur d'achèvement, secteur protégé) :
 * « les paiements ou dépôts ne peuvent excéder au total : 35 % du prix à l'achèvement des fondations ; 70 % à la mise
 * hors d'eau ; 95 % à l'achèvement de l'immeuble. Le solde est payable lors de la mise du local à la disposition de
 * l'acquéreur » (texte cité par la réponse ministérielle publiée au JO du 9 mars 2021, question écrite n° 24934, XVe
 * législature ; Légifrance non joignable depuis l'environnement de développement le 08/12/2026).
 */
export const PLAFONDS_VEFA_R261_14: readonly { readonly jalon: string; readonly cumulMaxPct: number }[] = Object.freeze([
  { jalon: 'achèvement des fondations', cumulMaxPct: 35 },
  { jalon: 'mise hors d’eau', cumulMaxPct: 70 },
  { jalon: 'achèvement de l’immeuble', cumulMaxPct: 95 },
]);
export const REFERENCE_R261_14 = 'art. R261-14 du code de la construction et de l’habitation';
export const VIGILANCE_VEFA_JALONS = `Appels de fonds VEFA : échéancier des appels de fonds VEFA non modélisé par jalons — à vérifier. Le calcul appelle le prix des lots vendus au prorata de l’avancement des travaux, plafonné avant la livraison ; les plafonds de 35 % à l’achèvement des fondations et de 70 % à la mise hors d’eau (${REFERENCE_R261_14}) ne sont pas rapprochés des jalons du chantier.`;

export interface ControleAppelsFondsVefa {
  /** Vrai seulement si le calcul porte des jalons de chantier (fondations, hors d'eau) : jamais le cas aujourd'hui. */
  readonly jalonsModelises: boolean;
  /** Plafond des appels avant livraison retenu par le calcul (hypothèse du moteur), en % du prix ; null si absent. */
  readonly plafondAvantLivraisonPct: number | null;
  /** Part du prix des lots vendus encaissée, au plus haut avant la livraison (calculée sur les mois du moteur), en %. */
  readonly maxEncaisseAvantLivraisonPct: number | null;
  /** Le plafond légal de 95 % avant l'achèvement est-il tenu par le calcul (vérifié mois par mois) ? */
  readonly plafond95Tenu: boolean | null;
  /** Avancement des travaux (en % de la durée) auquel le calcul a appelé 35 % puis 70 % du prix ; null si jamais. */
  readonly avancementA35Pct: number | null;
  readonly avancementA70Pct: number | null;
  readonly detail: string;
}

/**
 * Rapproche les encaissements mensuels du moteur des plafonds de l'art. R261-14. Le moteur ne connaît que l'avancement
 * des travaux (en temps) et un plafond avant livraison ; il n'a pas de jalons « fondations » ni « hors d'eau ». Seul le
 * plafond de 95 % avant l'achèvement est donc vérifiable par le code. Pure.
 */
export function controleAppelsFondsVefa(r: ResultatBilanUnique): ControleAppelsFondsVefa {
  const mois = r.tresorerie;
  const ca = r.indicateurs.caHT.valeur;
  const h = hypMoteur(r, 'plafondAvantLivraisonPct');
  const plafond = h && fini(h.valeur) ? h.valeur : null;
  const finTrav = mois.findIndex((m) => m.avancementTravauxPct >= 100);
  const livraison = finTrav >= 0 ? finTrav + 1 : -1;
  let cumul = 0, max: number | null = null, a35: number | null = null, a70: number | null = null;
  for (let t = 0; t < mois.length && (livraison < 0 || t < livraison); t++) {
    cumul += mois[t].encaissements;
    const vendu = ca * mois[t].ventesCumuleesPct / 100;
    if (vendu <= 0) continue;
    const part = (cumul / vendu) * 100;
    max = max === null ? part : Math.max(max, part);
    if (a35 === null && part >= 35 - 0.05) a35 = mois[t].avancementTravauxPct;
    if (a70 === null && part >= 70 - 0.05) a70 = mois[t].avancementTravauxPct;
  }
  const maxArr = max === null ? null : Math.round(max * 10) / 10;
  const tenu = max === null ? null : max <= 95 + 0.05;
  const detail = livraison < 0
    ? 'aucun mois de livraison dans le calcul : appels de fonds non rapprochés'
    : `avant la livraison, le calcul encaisse au plus ${maxArr === null ? NON_RENSEIGNE : pct1(maxArr)} du prix des lots vendus (plafond du calcul : ${plafond === null ? NON_RENSEIGNE : pct(plafond)}) ; `
      + `35 % du prix appelés à ${a35 === null ? '—' : pct1(Math.round(a35 * 10) / 10)} d’avancement des travaux, 70 % à ${a70 === null ? '—' : pct1(Math.round(a70 * 10) / 10)} (avancement en temps, sans jalon fondations ni hors d’eau)`;
  return { jalonsModelises: false, plafondAvantLivraisonPct: plafond, maxEncaisseAvantLivraisonPct: maxArr, plafond95Tenu: tenu, avancementA35Pct: a35, avancementA70Pct: a70, detail };
}

/* ───────────────────────── BANQUE-TABLEUR-1 : trésorerie mensuelle ───────────────────────── */

export const NATURES_DECAISSEMENT: readonly { readonly cle: string; readonly libelle: string }[] = [
  { cle: 'foncier', libelle: 'Foncier' }, { cle: 'travaux', libelle: 'Travaux' }, { cle: 'honoraires', libelle: 'Honoraires et études' },
  { cle: 'taxes', libelle: 'Taxes' }, { cle: 'commercial', libelle: 'Commercialisation' }, { cle: 'structure', libelle: 'Frais de structure' },
];

/**
 * Décaissements mensuels PAR NATURE. Le moteur ne transmet que le total mensuel ; la répartition est retrouvée avec les
 * règles de placement du moteur (moteur.ts, « Échéancier mensuel ») et les séries qu'il transmet (avancement, ventes),
 * puis CONTRÔLÉE : pour chaque mois, la somme des natures doit égaler le total du moteur à 5 centimes près. Au moindre
 * écart : null (le tableur ne montre alors que le total). Pure.
 */
export function decaissementsParNature(r: ResultatBilanUnique): { readonly natures: readonly { readonly cle: string; readonly mensuel: readonly number[] }[] } | { readonly motif: string } {
  const mois = r.tresorerie, T = mois.length, N = T - 1;
  const debTrav = mois.findIndex((m) => m.avancementTravauxPct > 0);
  const finTrav = mois.findIndex((m) => m.avancementTravauxPct >= 100);
  if (debTrav < 0 || finTrav < debTrav) return { motif: 'aucune période de travaux dans le calcul' };
  const livraison = finTrav + 1, dTrav = livraison - debTrav;
  const lin = (t: number) => Math.min(1, Math.max(0, (t - debTrav + 1) / dTrav));
  const courbes = [lin, (t: number) => { const x = lin(t); return x * x * (3 - 2 * x); }];
  const av = courbes.find((f) => mois.every((m, t) => Math.abs(100 * f(t) - m.avancementTravauxPct) <= 0.006));
  if (!av) return { motif: 'courbe d’avancement des travaux non retrouvée' };
  const hv = (cle: string) => { const h = hypMoteur(r, cle); return h && fini(h.valeur) ? h.valeur : null; };
  const dAcq = hv('dureeAcquisitionMois'), dPc = hv('dureePermisMois'), dPu = hv('dureePurgeMois'), dCom = hv('dureeCommercialisationMois');
  if (dAcq === null || dPc === null || dPu === null || dCom === null || dCom <= 0) return { motif: 'durées du calcul non transmises' };
  const moisActe = Math.round(dAcq + dPc + dPu);
  const moisCom = mois.findIndex((m) => m.ventesCumuleesPct > 0);
  if (moisCom < 0) return { motif: 'aucune vente dans le calcul' };
  const vendu = (t: number) => (t < 0 ? 0 : Math.min(1, Math.max(0, (t - moisCom + 1) / dCom)));
  if (!mois.every((m, t) => Math.abs(100 * vendu(t) - m.ventesCumuleesPct) <= 0.006)) return { motif: 'rythme de vente non retrouvé (plusieurs rythmes)' };
  const ponctuel = (x: number) => (t: number) => (t === Math.min(N, x) ? 1 : 0);
  const lineaire = (de: number, a: number) => (t: number) => (t >= de && t <= a ? 1 : 0);
  const selonTravaux = (t: number) => av(t) - (t > 0 ? av(t - 1) : 0);
  const parNature: Record<string, number[]> = Object.fromEntries(NATURES_DECAISSEMENT.map((n) => [n.cle, new Array<number>(T).fill(0)]));
  const placer = (nature: string, v: number, rep: (t: number) => number) => {
    if (v === 0) return;
    const a = parNature[nature];
    const w = Array.from({ length: T }, (_, t) => rep(t));
    const s = w.reduce((x, y) => x + y, 0);
    if (s <= 0) { a[Math.min(N, moisActe)] += v; return; }
    for (let t = 0; t < T; t++) a[t] += v * w[t] / s;
  };
  for (const l of r.couts) {
    const v = l.montantHT.valeur;
    if (l.section === 'financier' || !parNature[l.section]) continue;
    if (l.cle === 'commercial.pct') placer('commercial', v, (t) => vendu(t) - vendu(t - 1));
    else if (l.cle === 'honoraires.geometre' || l.cle === 'honoraires.etudeSol' || l.cle === 'honoraires.divers') placer(l.section, v, ponctuel(0));
    else if (l.section === 'foncier' || l.section === 'taxes') placer(l.section, v, ponctuel(moisActe));
    else if (l.cle === 'honoraires.do') placer(l.section, v, ponctuel(debTrav));
    else if (l.section === 'travaux' || l.cle === 'honoraires.spsCtOpc') placer(l.section, v, selonTravaux);
    else if (l.cle === 'honoraires.moe' || l.cle === 'honoraires.bet' || l.section === 'structure') placer(l.section, v, lineaire(0, livraison - 1));
    else if (l.section === 'commercial') placer(l.section, v, ponctuel(moisCom));
    else return { motif: `poste « ${l.libelle} » sans règle de placement connue` };
  }
  for (let t = 0; t < T; t++) {
    const s = NATURES_DECAISSEMENT.reduce((x, n) => x + parNature[n.cle][t], 0);
    if (Math.abs(s - mois[t].decaissementsOperation) > 0.05) return { motif: `répartition par nature non retrouvée au mois ${t + 1}` };
  }
  return { natures: NATURES_DECAISSEMENT.map((n) => ({ cle: n.cle, mensuel: parNature[n.cle] })) };
}

export interface MoisTableur {
  /** Rang du mois (1 = premier mois de l'opération). */
  readonly rang: number;
  /** Mois réel « AAAA-MM » si la date de démarrage des travaux est connue ; sinon null (mois relatifs). */
  readonly date: string | null;
  readonly libelle: string;
  readonly encaissements: number;
  /** Décaissements par nature (ordre de `natures`), vide si la répartition n'a pas été retrouvée. */
  readonly natures: readonly number[];
  readonly decaissements: number;
  readonly fraisHorsInterets: number;
  readonly interets: number;
  readonly apports: number;
  readonly tirages: number;
  readonly remboursements: number;
  readonly distributions: number;
  readonly encoursFin: number;
  readonly tresorerieFin: number;
  readonly avancementTravauxPct: number;
  readonly ventesCumuleesPct: number;
}
export type CleTotalMensuel = 'encaissements' | 'decaissements' | 'fraisHorsInterets' | 'interets' | 'apports' | 'tirages' | 'remboursements' | 'distributions';

export type TresorerieMensuelleTableur =
  | {
    readonly etat: 'ok';
    readonly mois: readonly MoisTableur[];
    /** Natures retenues (colonnes) avec leur total = total de la nature au bilan ; null : total seul (voir motif). */
    readonly natures: readonly { readonly cle: string; readonly libelle: string; readonly total: number }[] | null;
    readonly motifSansNatures: string | null;
    /** Totaux du moteur (cibles) : la somme des mois les égale à l'euro (contrôle). */
    readonly cibles: Readonly<Record<CleTotalMensuel, number>>;
    readonly controle: { readonly ok: boolean; readonly detail: readonly { readonly libelle: string; readonly somme: number; readonly cible: number }[] };
    /** Mois 1 de l'opération (« AAAA-MM ») ou null ; origine de la date de démarrage des travaux. */
    readonly debutOperation: string | null;
    readonly demarrageTravaux: string | null;
    readonly origineDate: 'parametre' | 'declaree' | 'dates_declarees' | null;
    /** Calcul rejoué utilisable (null : trésorerie transmise par l'outil sans rejeu identique). */
    readonly resultat: ResultatBilanUnique | null;
    readonly apportSaisi: boolean;
    /** Rapprochement R261-14 du front (calcul rejoué) ; null sans calcul rejoué utilisable. */
    readonly vefa: ControleAppelsFondsVefa | null;
    /** BANQUE-MOTEUR-FRONT-1 : indicateurs retenus, contrôle du moteur sur la VEFA, origine des natures, contrôle du rejeu. */
    readonly indicateurs: IndicateursTresorerie;
    readonly vefaOutil: AppelsFondsVefaOutil | null;
    readonly origineNatures: 'outil' | 'reconstruction' | null;
    readonly controleOutil: ControleTresorerieOutil | null;
  }
  /** `indicateurs` : présent seulement quand l'outil a transmis sa trésorerie sans le détail mensuel utilisable. */
  | { readonly etat: 'indisponible'; readonly motif: string; readonly indicateurs?: IndicateursTresorerie };

/**
 * Trésorerie MENSUELLE pour le tableur (BANQUE-TABLEUR-1) : mois du moteur rejoué (tresorerieDuBilan, contrôle à
 * l'euro), arrondis à l'euro de sorte que chaque colonne de flux totalise EXACTEMENT le total du bilan (encaissements =
 * CA HT ; natures = totaux par nature ; frais financiers = total de la section financière). Aucune valeur estimée. Pure.
 */
export function tresorerieMensuelle(b: BilanProjet | null, options: OptionsFinancement = {}): TresorerieMensuelleTableur {
  if (!b || b.etat !== 'complet' || b.coutTotal === null || b.caHt === null || b.resultat === null) return { etat: 'indisponible', motif: 'bilan non calculé' };
  const src = sourceTresorerie(b);
  if (!src.indicateurs || !src.mois) {
    // Sans trésorerie transmise : même retour qu'avant (le rejeu indisponible lui-même).
    if (!src.controle) return src.rejeu.etat === 'indisponible' ? src.rejeu : { etat: 'indisponible', motif: src.motif ?? 'trésorerie indisponible' };
    return { etat: 'indisponible', motif: src.motif ?? 'trésorerie indisponible', ...(src.indicateurs ? { indicateurs: src.indicateurs } : {}) };
  }
  const r = src.resultat, m = src.mois;
  // BANQUE-COHERENCE-1 : même calendrier que la section 9 (translation éventuelle des mois : aucun montant ne change).
  const cal = calendrierOperation(options, m, r);
  const debut = cal.demarrage, origine = cal.origine;
  const debutOp = cal.debutOp;
  const col = (f: (x: MoisTresorerie) => number) => m.map(f);
  const fin = b.totauxSections.financier ?? 0;
  const posteInterets = b.postes.find((p) => /^Int[ée]r[êe]ts sur l.encours/i.test(p.label));
  const interetsCible = posteInterets ? posteInterets.montant_eur : euro(m.reduce((s, x) => s + x.interets, 0));
  const cibles: Record<CleTotalMensuel, number> = {
    encaissements: b.caHt, decaissements: b.coutTotal - fin, fraisHorsInterets: fin - interetsCible, interets: interetsCible,
    apports: euro(m.reduce((s, x) => s + x.apportFondsPropres, 0)), tirages: euro(m.reduce((s, x) => s + x.tirageCredit, 0)),
    remboursements: euro(m.reduce((s, x) => s + x.remboursementCredit, 0)), distributions: euro(m.reduce((s, x) => s + x.distributionFondsPropres, 0)),
  };
  const arr = {
    encaissements: arrondirVersCible(col((x) => x.encaissements), cibles.encaissements),
    fraisHorsInterets: arrondirVersCible(col((x) => x.fraisFinanciers - x.interets), cibles.fraisHorsInterets),
    interets: arrondirVersCible(col((x) => x.interets), cibles.interets),
    apports: arrondirVersCible(col((x) => x.apportFondsPropres), cibles.apports),
    tirages: arrondirVersCible(col((x) => x.tirageCredit), cibles.tirages),
    remboursements: arrondirVersCible(col((x) => x.remboursementCredit), cibles.remboursements),
    distributions: arrondirVersCible(col((x) => x.distributionFondsPropres), cibles.distributions),
  };
  // Natures : chaque colonne arrondie vers le total de la nature au bilan ; le total des décaissements du mois est leur somme.
  // BANQUE-MOTEUR-FRONT-1 : natures transmises par l'outil (séries réelles du moteur) ; sinon reconstruction (calcul rejoué).
  const mo = src.origineMois === 'outil' ? b.tresorerieMensuelleOutil?.mois ?? null : null;
  const dn: ReturnType<typeof decaissementsParNature> = mo
    ? (mo.every((x) => x.decaissementsParNature)
      ? { natures: NATURES_DECAISSEMENT.map((n) => ({ cle: n.cle, mensuel: mo.map((x) => x.decaissementsParNature![n.cle as keyof NonNullable<typeof x.decaissementsParNature>]) })) }
      : { motif: 'décaissements par nature non transmis avec le bilan' })
    : r ? decaissementsParNature(r) : { motif: 'répartition par nature non transmise' };
  const origineNatures: 'outil' | 'reconstruction' | null = mo ? 'outil' : r ? 'reconstruction' : null;
  let natures: { cle: string; libelle: string; total: number }[] | null = null;
  let parNature: number[][] = [];
  let motifSansNatures: string | null = null;
  if ('natures' in dn) {
    const retenues = NATURES_DECAISSEMENT.filter((n) => (b.totauxSections[n.cle] ?? 0) !== 0 || dn.natures.find((x) => x.cle === n.cle)!.mensuel.some((v) => Math.abs(v) > 0.005));
    const ronds = retenues.map((n) => arrondirVersCible(dn.natures.find((x) => x.cle === n.cle)!.mensuel, b.totauxSections[n.cle] ?? 0));
    if (ronds.every((x) => x.ajuste)) {
      natures = retenues.map((n) => ({ cle: n.cle, libelle: n.libelle, total: b.totauxSections[n.cle] ?? 0 }));
      parNature = ronds.map((x) => x.montants);
    } else motifSansNatures = 'totaux par nature non retrouvés à l’euro';
  } else motifSansNatures = dn.motif;
  const decTotal = natures ? m.map((_, i) => parNature.reduce((s, c) => s + c[i], 0)) : arrondirVersCible(col((x) => x.decaissementsOperation), cibles.decaissements).montants;
  const mois: MoisTableur[] = m.map((x, i) => ({
    rang: i + 1, date: debutOp ? dateDuMois(debutOp, i) : null, libelle: libelleMois(i, debutOp),
    encaissements: arr.encaissements.montants[i], natures: natures ? parNature.map((c) => c[i]) : [], decaissements: decTotal[i],
    fraisHorsInterets: arr.fraisHorsInterets.montants[i], interets: arr.interets.montants[i], apports: arr.apports.montants[i],
    tirages: arr.tirages.montants[i], remboursements: arr.remboursements.montants[i], distributions: arr.distributions.montants[i],
    encoursFin: euro(x.encoursCredit), tresorerieFin: euro(x.tresorerieFinDeMois), avancementTravauxPct: x.avancementTravauxPct, ventesCumuleesPct: x.ventesCumuleesPct,
  }));
  const somme = (k: CleTotalMensuel) => mois.reduce((s, x) => s + x[k], 0);
  const LIB: Record<CleTotalMensuel, string> = {
    encaissements: 'Encaissements = chiffre d’affaires HT du bilan', decaissements: 'Décaissements = coût total − frais financiers',
    fraisHorsInterets: 'Frais financiers hors intérêts = frais financiers du bilan − intérêts', interets: 'Intérêts = intérêts sur l’encours du bilan',
    apports: 'Apports de fonds propres = somme des mois du calcul', tirages: 'Tirages de crédit = somme des mois du calcul',
    remboursements: 'Remboursements de crédit = somme des mois du calcul', distributions: 'Restitution des fonds propres = somme des mois du calcul',
  };
  const detail = (Object.keys(LIB) as CleTotalMensuel[]).map((k) => ({ libelle: LIB[k], somme: somme(k), cible: cibles[k] }));
  const ok = Object.values(arr).every((x) => x.ajuste) && detail.every((x) => x.somme === x.cible) && somme('tirages') === somme('remboursements');
  return {
    etat: 'ok', mois, natures, motifSansNatures, cibles, controle: { ok, detail }, debutOperation: debutOp, demarrageTravaux: debut, origineDate: debutOp ? origine : null,
    resultat: r, apportSaisi: src.indicateurs.apportSaisi, vefa: r ? controleAppelsFondsVefa(r) : null,
    indicateurs: src.indicateurs, vefaOutil: b.appelsFondsVefa ?? null, origineNatures: natures ? origineNatures : null, controleOutil: src.controle,
  };
}
