// src/spaces/copilot/rendu/export/dossierBanque.ts
// =============================================================================
// DOSSIER-BANQUE-1 — Dossier de financement bancaire (comité de crédit promoteur), assemblé depuis les données DÉJÀ
// produites par Mimmoza pour le projet (donneesProjet.ts). Module PUR : entrée = DonneesProjet, sortie = DocumentExport
// (sections, tableaux, sources, manques) ; les rendus PDF et Word le mettent en page.
// Règles : chaque chiffre porte sa source ; une donnée absente s'écrit « non renseignée », jamais estimée ; les règles
// d'urbanisme sont citées avec article et page et restent « à vérifier par un professionnel » (jamais « conforme ») ;
// les montants du bilan sont ceux du moteur de bilan unique (aucun recalcul : seules des SOMMES de contrôle).
// BANQUE-GARANTIES-1 : annexe C « Garanties » (après A et B) ; ligne d'information « indicatif, hors bilan calculé » en
// section 7 quand un coût de GFA est déclaré ; point de vigilance « prix de revient sous-estimé » quand des postes
// attendus par la banque sont à 0 € (repris des points « poste à 0 € » du plan de financement, sans nouveau calcul).
// =============================================================================
import type { LigneContrainte, StatutContrainte } from '../../../../../supabase/functions/_shared/conversation/blocs.ts';
import { DEFAUTS_PROGRAMME } from '../../../../../supabase/functions/_shared/finance/bilan/programme.ts';
import { documentDepuisBloc, nomRepereEcln, type TypeMarcheRetenu } from './etudeMarcheDocument.ts';
import type { EcartPrixSortie, ReferenceEcln } from '../../../../../supabase/functions/_shared/marche/prixNeuf.ts';
// BANQUE-MARCHE-RACCORD-1 : repère départemental du neuf (SDES, enquête ECLN), lu dans le fichier versionné.
import { referenceEcln } from '../../../../../supabase/functions/_shared/marche/ecln.ts';
import { couvertureDossierBanque } from './couverture.ts';
import { ficheComite, TITRE_FICHE_COMITE } from './ficheComite.ts';
import { datesDeclareesPermisOuFoncier, LIB_SEUIL_MIMMOZA, planFinancement, POSTES_ATTENDUS_PAR_LA_BANQUE, SEUILS_ECART_PRIX_SORTIE, type OptionsFinancement } from './dossierBanqueFinancement.ts';
import {
  etatAttestationGfa, impactIndicatifGfa, justificatifsAJoindre, ligneInformationGfa, manquesAvecPieces, piecesEffectives, sectionGaranties, sectionPiecesDeclarees, sectionPorteur,
  type ImpactGfa,
} from './dossierBanquePieces.ts';
import { aucunePiece } from './piecesDeclarees.ts';
import { sectionTableDesAnnexes } from './piecesJointes.ts';
import type { BilanProjet, DonneesProjet, HypotheseBilan } from './donneesProjet.ts';
import {
  dateFr, estNonRenseigne, eur, grouper, legendeSources, m2, NON_RENSEIGNE, nomFichierSur, nombre, nonRenseignePour, pct, libelleRecours, sansConforme,
  SOURCE_CALCUL_MIMMOZA, sourceLisible, type DocumentExport, type ElementDocument, type SectionDocument,
} from './documentExport.ts';

export const LIB_STATUT_CONTRAINTE: Readonly<Record<StatutContrainte, string>> = {
  lue: 'lue au règlement — à vérifier', a_verifier: 'à vérifier', ambigue: 'ambiguë — à vérifier', non_reglementee: 'non réglementée selon la lecture — à vérifier',
  constate: 'constaté', non_constate: 'non constaté par la source', non_verifie: 'non vérifié',
};
export const LIB_STATUT_GLOBAL = {
  indicatif: 'Indicatif — à vérifier par un professionnel',
  a_verifier_professionnel: 'À vérifier par un professionnel',
  insuffisant: 'Insuffisant — lecture du règlement incomplète, à vérifier par un professionnel',
} as const;
const LIB_SECTION: Readonly<Record<string, string>> = {
  foncier: 'Foncier', travaux: 'Travaux', honoraires: 'Honoraires et études', taxes: 'Taxes', commercial: 'Commercialisation',
  financier: 'Frais financiers', structure: 'Frais de structure',
};
export const LIB_PROVENANCE: Readonly<Record<string, string>> = {
  utilisateur: 'donnée du porteur de projet', outil: 'barème Mimmoza', etude: 'étude Mimmoza', '3d-preparee': 'maquette 3D du projet', defaut: '[H] hypothèse par défaut',
};

/** Pièces attendues par un comité de crédit que Mimmoza ne produit pas encore : toujours listées « non renseignées ». */
export const PIECES_BANCAIRES_NON_PRODUITES: readonly string[] = [
  'Maîtrise foncière (promesse ou compromis de vente, date, conditions suspensives) : non renseignée',
  'Autorisation d’urbanisme (permis de construire : dépôt, obtention, affichage, date indicative de fin des délais de recours et de retrait — attestation de non-recours à joindre) : non renseignée',
  'Taux de pré-commercialisation (réservations signées) : non renseigné',
  'Garantie financière d’achèvement (garant, conditions) : non renseignée',
  'Références et comptes de la société de promotion : non renseignés',
  'Date de démarrage de l’opération (calendrier daté) : non renseignée',
];

/** BANQUE-FICHE-1 : titre du dossier insuffisant (ni bilan complet ni parcelle), en tête du document et sur la couverture. */
export const TITRE_PRE_DOSSIER = 'Pré-dossier de financement';
export const TITRE_DOSSIER = 'Dossier de financement';
/** BANQUE-FICHE-1 : renvoi court en tête de la section 10 (la section reste en place : tests du lot DOSSIER-BANQUE-1). */
export const RENVOI_HYPOTHESES = 'Section de référence, à lire comme une annexe : les hypothèses qui pèsent sur la décision sont reprises dans la fiche de synthèse et en section 11.';

/**
 * BANQUE-FICHE-1 § 3 : une question du moteur (`question_unique`) ou du chat ne figure jamais dans le dossier ; elle
 * devient un CONSTAT « à confirmer avant envoi », placé en section 11 (et repris dans la fiche). Base du prix non
 * précisée : constat dédié (prix et TVA lus dans les hypothèses du bilan). Autre question : constat générique, sans
 * reprendre la question. Bilan partiel : les données manquantes, déjà listées, sont à compléter. Pure.
 */
export function constatDepuisQuestion(b: BilanProjet): string | null {
  if (!b.question) return null;
  if (b.etat !== 'complet') return `Bilan : calcul non abouti, ${b.manques.length ? `donnée(s) à fournir (${b.manques.join(', ')})` : 'donnée à fournir'} — à compléter avant envoi.`;
  if (/\bTTC\b[\s\S]*\bHT\b|\bHT\b[\s\S]*\bTTC\b/.test(b.question)) {
    const hP = hyp(b, 'prixVenteEurM2'), hT = hyp(b, 'tvaVentePct');
    const tva = hT && typeof hT.valeur === 'number' ? `, TVA ${valeurHyp(hT)}` : '';
    return `Prix de vente${hP ? ` (${valeurHyp(hP)})` : ''} : base de prix non précisée — à confirmer avant envoi (le calcul le retient TTC${tva}).`;
  }
  return 'Bilan : une précision demandée par le calcul est restée sans réponse dans la conversation — à confirmer avant envoi.';
}

export const valeurHyp = (h: { valeur: number | string | null; unite: string }): string => {
  if (h.valeur === null || h.valeur === undefined || h.valeur === '') return NON_RENSEIGNE;
  const v = typeof h.valeur === 'number' ? grouper(h.valeur, Number.isInteger(h.valeur) ? 0 : 2).replace(/(,\d)0$/, '$1') : h.valeur;
  return `${v}${h.unite ? ` ${h.unite}` : ''}`;
};
export const hyp = (b: BilanProjet | null, cle: string): HypotheseBilan | undefined => b?.hypotheses.find((h) => h.cle === cle);
const estDefaut = (h: HypotheseBilan | undefined) => !!h && (h.provenance === 'defaut' || /^\[H\]/.test(h.source));
const provenance = (h: HypotheseBilan) => libProvenance(h.provenance, h.source);
const PLURIEL_TYPE_BIEN = { Appartement: 'appartements', Maison: 'maisons' } as const;
/** BANQUE-COHERENCE-1 : provenance d'une hypothèse d'un bilan PARTIEL, lue dans ses textes (`provenancesTexte`). Pure. */
export const provenanceTexte = (b: BilanProjet | null, libelle: string): string | null => {
  const p = b?.provenancesTexte?.[libelle];
  return p ? libProvenance(p, p === 'defaut' ? '[H]' : '') : null;
};

/**
 * BANQUE-COHERENCE-1 — type de bien du programme du bilan : le bilan programme raisonne en COLLECTIF (hypothèse « Ratio
 * SHAB / SDP (collectif) », moteur unique) → appartements. Sans cette hypothèse : null (type non déduit). Pure.
 */
export function typeProgrammeDuBilan(b: BilanProjet | null): 'Appartement' | 'Maison' | null {
  const h = hyp(b, 'ratioShabSdp');
  if (h && /collectif/i.test(h.libelle)) return 'Appartement';
  return null;
}

/**
 * BANQUE-COHERENCE-1 — libellé du prix d'équilibre des logements libres avec sa base : le moteur l'exprime dans la base du
 * prix de vente (programme.ts : TTC sauf prix donné HT). AVANT : « Prix d’équilibre des logements libres au m² » sans base,
 * à côté d'une ligne « (HT) ». Pure.
 */
export function libellePrixEquilibreLibres(b: BilanProjet): string {
  const h = hyp(b, 'basePrixVente');
  const base = h && (h.valeur === 'HT' || h.valeur === 'TTC') ? h.valeur : 'TTC';
  const hDef = !h || estDefaut(h);
  return `Prix d’équilibre des logements libres au m² SHAB (${base}, base du prix de vente${hDef ? ' [H]' : ''})`;
}
/** Provenance affichée : un défaut issu d'un texte officiel (source sans [H]) n'est pas une hypothèse [H]. */
export const libProvenance = (p: string, source: string): string =>
  p === 'defaut' && !/^\[H\]/.test(source.trim()) ? 'valeur réglementaire retenue par défaut' : LIB_PROVENANCE[p] ?? p;

/**
 * BANQUE-RACCORD-1 (BANQUE-FORME-1 § 1) : une valeur « non renseigné(e)(s) » d'une ligne [libellé, valeur, …] est
 * accordée au premier nom du libellé (lexique fermé de documentExport.ts ; mot inconnu → « non renseignée »). Pure.
 */
export const accorderLigne = (l: readonly string[]): string[] => (estNonRenseigne(l[1]) ? [l[0], nonRenseignePour(l[0]), ...l.slice(2)] : [...l]);

/** Source des montants du bilan (moteur + date du calcul) : gardée dans la phrase « Source de tous les montants ». */
export function sourceBilan(b: BilanProjet): string {
  return `Bilan promoteur — moteur de bilan Mimmoza${b.calculeLe ? `, calcul du ${dateFr(b.calculeLe)}` : ', date du calcul non précisée'}`;
}
const sourceUrba = (d: DonneesProjet) => (d.urbanisme ? `${sansConforme(d.urbanisme.document)} — consulté le ${d.urbanisme.dateConsultation}` : NON_RENSEIGNE);
const refRegle = (r: LigneContrainte) => r.reference ?? 'article et page non précisés';

/** Contrôle des totaux du bilan : Σ postes = coût total ; CA − coût total = résultat (à l'euro). */
export function controleTotaux(b: BilanProjet): { sommePostes: number; ecartCout: number; ecartResultat: number; ok: boolean } {
  const somme = b.postes.reduce((s, p) => s + p.montant_eur, 0);
  const ecartCout = b.coutTotal === null ? 0 : somme - b.coutTotal;
  const ecartResultat = b.caHt === null || b.coutTotal === null || b.resultat === null ? 0 : b.caHt - b.coutTotal - b.resultat;
  return { sommePostes: somme, ecartCout, ecartResultat, ok: Math.abs(ecartCout) <= 1 && Math.abs(ecartResultat) <= 1 };
}

/**
 * D2 (décision d'Albé du 08/12/2026) : point de vigilance si l'écart du prix de sortie retenu dépasse le seuil de
 * vigilance Mimmoza (+15 % au neuf du type du projet ; +30 % à l'ancien quand le neuf n'est pas disponible). Base du prix
 * non précisée : l'écart calculé tel quel est jugé et dit « base non précisée ». null = aucun point. Pure.
 */
export function alerteEcartPrixSortie(ec: EcartPrixSortie | null | undefined, ecln?: ReferenceEcln | null, typeMarche?: TypeMarcheRetenu | null): string | null {
  if (!ec || ec.statut !== 'calcule' || ec.ecartPct === null || !ec.referenceUtilisee) return null;
  // Le repère départemental ECLN compte comme « neuf » (referenceUtilisee) : seuil +15 % (décision d'Albé).
  const neuf = ec.referenceUtilisee === 'neuf';
  const seuil = neuf ? SEUILS_ECART_PRIX_SORTIE.neufMaxPct : SEUILS_ECART_PRIX_SORTIE.ancienMaxPct;
  if (ec.ecartPct <= seuil) return null;
  // BANQUE-MARCHE-RACCORD-1 : libellé selon l'origine de la référence (neuf DVF et ancien : inchangés).
  const nomRef = ec.origineReference === 'ecln_departemental' ? `à la ${nomRepereEcln(ecln)}`
    : typeMarche?.substitution && typeMarche.retenu && typeMarche.programme
      // BANQUE-COHERENCE-1 : substitution de type dite (jamais silencieuse).
      ? `à la médiane ${neuf ? 'du neuf (VEFA)' : 'de l’ancien'} des ${PLURIEL_TYPE_BIEN[typeMarche.retenu]}, faute de ventes d’${PLURIEL_TYPE_BIEN[typeMarche.programme]}${neuf ? '' : ' (neuf non disponible)'}`
      : `à la médiane ${neuf ? 'du neuf (VEFA) du type du projet' : 'de l’ancien (neuf non disponible)'}`;
  return `Marché : prix de sortie retenu au bilan supérieur de ${grouper(ec.ecartPct, 1)} % ${nomRef}, au-delà du ${LIB_SEUIL_MIMMOZA} de +${seuil} %${neuf ? '' : ' applicable à l’ancien'}${ec.baseRetenue === null ? ` (${DECISION_CONSTAT_BASE_PRIX ? CONSTAT_BASE_PRIX_VIGILANCE : 'base du prix retenu non précisée : TTC ou HT ? comparé tel quel'})` : ''} — prix de sortie à justifier.`;
}

/**
 * BANQUE-DECISIONS-1 (À VALIDER PAR ALBÉ) — la question du chat « TTC ou HT ? » devient un CONSTAT dans les sections du
 * dossier, comme dans la fiche (sansQuestionOuverte) : aucun « ? » adressé au lecteur de la banque. Section 11 (et
 * fiche, qui reprend le même texte) : base du prix non précisée, écart comparé tel quel. Section 5 : même constat, avec
 * l'action « à confirmer avant envoi » (le point « Prix de vente … à confirmer avant envoi » de la section 11 la porte déjà).
 */
export const CONSTAT_BASE_PRIX_VIGILANCE = 'base HT ou TTC du prix retenu non précisée, comparé tel quel';
export const CONSTAT_BASE_PRIX_MARCHE = 'base HT ou TTC non précisée — à confirmer avant envoi ; comparé tel quel, sans conversion';
/** Texte de l'écart (moteur partagé avec le chat, où la question reste légitime) → constat pour le dossier. Pure, idempotente. */
/** BANQUE-REPRISE-1 — décision « constat TTC / HT » (À VALIDER PAR ALBÉ) : allumée par son propre commit ; faux = question d'avant. */
export const DECISION_CONSTAT_BASE_PRIX: boolean = true;
export function constatBasePrix(t: string): string {
  if (!DECISION_CONSTAT_BASE_PRIX) return t;
  return t.replace(/\(base non précisée : TTC ou HT \? comparé tel quel, sans conversion\)/g, `(${CONSTAT_BASE_PRIX_MARCHE})`);
}

/**
 * Options facultatives du constructeur — type UNIQUE `{ dateDemarrage?, pieces? }` (BANQUE-INTEGRATION-1, fusion de
 * BANQUE-TRESORERIE-1 et BANQUE-PIECES-1 ; défini dans dossierBanqueFinancement.ts). `dateDemarrage` (AAAA-MM ou
 * AAAA-MM-JJ) date l'échéancier ; absente ou illisible, la date de démarrage DÉCLARÉE dans `pieces` est prise ; aucune
 * des deux : mois relatifs. `pieces` : pièces déclarées dans « Compléter le dossier banque ». Sans options : sortie
 * identique à celle de BANQUE-TRESORERIE-1.
 */
/** BANQUE-REPRISE-1 — décision « repère ECLN par défaut » (À VALIDER PAR ALBÉ) : allumée par son propre commit ; faux = option d'avant (activé seulement sur demande). */
export const DECISION_ECLN_PAR_DEFAUT: boolean = true;

export type OptionsDossierBanque = OptionsFinancement & {
  /**
   * BANQUE-MARCHE-RACCORD-1 : l'écart du prix de sortie peut se référer au repère départemental ECLN (SDES) quand le neuf
   * DVF manque (département lu dans la parcelle du projet). BANQUE-DECISIONS-1 (À VALIDER PAR ALBÉ) : ACTIVÉ PAR DÉFAUT
   * (absent = vrai, décision du 08/12 : ECLN = neuf, seuil +15 %) ; `false` = sortie d'avant (écart à l'ancien).
   */
  readonly repereEcln?: boolean;
};

/** Préfixe du point de vigilance consolidé des postes non chiffrés (repris par la fiche, priorité haute). */
export const PREFIXE_PRIX_REVIENT_SOUS_ESTIME = 'Prix de revient sous-estimé';
/**
 * BANQUE-GARANTIES-1 (bloc C) — point de vigilance consolidé : les postes attendus par la banque (GFA, commission
 * d'engagement, frais bancaires, frais de structure) signalés « poste à 0 € » par le plan de financement (à 0 € ou
 * absents du bilan) sont nommés ensemble avec la conséquence sur le prix de revient. Aucun montant n'est estimé. Avec un
 * coût de GFA déclaré et un impact calculé, la ligne le rappelle (« indicatif, hors bilan calculé »). null : aucun poste. Pure.
 */
export function vigilancePostesNonChiffres(vigilanceFinancement: readonly string[], impact: ImpactGfa | null = null): string | null {
  const postes = vigilanceFinancement.map((v) => /^Bilan : (.+?) — poste à 0 € dans le bilan/.exec(v)?.[1]).filter((x): x is string => !!x);
  if (!postes.length) return null;
  const n = postes.length, s = n > 1 ? 's' : '';
  const liste = postes.map((x) => x.charAt(0).toLowerCase() + x.slice(1)).join(', ');
  const gfa = impact?.etat === 'calcule' && postes.some((x) => POSTES_ATTENDUS_PAR_LA_BANQUE[0].motif.test(x))
    ? ` Coût de garantie financière d’achèvement déclaré par l’utilisateur : ${eur(impact.coutEur)}, marge indicative de ${pct(impact.margeIndicativePct)} du CA HT (indicatif, hors bilan calculé).` : '';
  return `${PREFIXE_PRIX_REVIENT_SOUS_ESTIME} : ${n} poste${s} attendu${s} par la banque non chiffré${s} dans le bilan (${liste}) — poste non chiffré : le prix de revient est sous-estimé et la marge surestimée d’autant.${gfa}`;
}

/**
 * BANQUE-DECISIONS-1 — source dans une CELLULE de tableau (sections 1 et 5) : sans adresse web. Une adresse est un mot
 * insécable : celle du jeu SDES (repère ECLN, activé par défaut) élargissait la colonne Source et écrasait la colonne
 * Indicateur à quelques lettres par ligne. L'adresse reste citée dans la liste des sources de la section 5. Pure.
 */
export const sourceCellule = (brut: string | null | undefined): string => sourceLisible(brut).replace(/\s*—\s*https?:\/\/\S+/g, '');

/** M17-RESERVE-1 — préfixe du point de vigilance « programme non vérifié » (repris EN PREMIER par la fiche du comité). */
export const PREFIXE_PROGRAMME_NON_VERIFIE = 'Programme déclaré par le porteur, non vérifié par une étude de faisabilité';
export const TEXTE_RESERVE_SUITE = 'Aucune règle d’urbanisme n’a vérifié que ce programme tient sur le terrain : le bilan, la trésorerie et les indicateurs de ce dossier reposent sur le programme déclaré. Étude de faisabilité à fournir avant tout engagement.';
/** En-tête / pied de chaque page (≤ 90 caractères, coupé au rendu PDF). */
export const ENTETE_RESERVE = 'Dossier de financement · Programme déclaré, non vérifié par une étude de faisabilité';
/** Point de vigilance (section 11 et fiche du comité). Pure. */
export const vigilanceProgrammeNonVerifie = (raison: string): string =>
  `${PREFIXE_PROGRAMME_NON_VERIFIE} (M06 non livré : ${raison}) — à faire vérifier avant tout engagement.`;

export function dossierBanqueDepuisProjet(d: DonneesProjet, editeLe: string, options: OptionsDossierBanque = {}): DocumentExport {
  // M17-RESERVE-1 : null sans programme non vérifié → aucune des lignes ci-dessous n'est ajoutée (dossier d'avant).
  const pnv = d.programmeNonVerifie ?? null;
  const sections: SectionDocument[] = [];
  const manques: string[] = [];
  const vigilance: string[] = [];
  const b = d.bilan;
  const complet = b?.etat === 'complet' ? b : null;
  // MISSION-CARTE-3 : à défaut de bilan programme, le programme théorique d'une mission (M06).
  const prog = b?.programme ?? d.programme ?? null;
  // BANQUE-MARCHE-NEUF-1 § 5 : prix de sortie retenu et sa base ; base par défaut [H] = base non précisée (décision D2 :
  // aucune supposition TTC). Base HT : le taux de TVA du bilan est transmis EXPLICITEMENT (conversion écrite dans le texte).
  const hPrixM = hyp(b, 'prixVenteEurM2'), hBaseM = hyp(b, 'basePrixVente'), hTvaM = hyp(b, 'tvaVentePct');
  const baseM = hBaseM && !estDefaut(hBaseM) && (hBaseM.valeur === 'TTC' || hBaseM.valeur === 'HT') ? hBaseM.valeur : null;
  // BANQUE-MARCHE-RACCORD-1 : le bloc `etude_marche` ne porte pas le code INSEE ; il est lu dans la PARCELLE du projet
  // (`parcelle.insee`, sortie de synthese_urbanisme ou de la mission), sinon dans les 5 premiers caractères de l'IDU
  // cadastral (code département + code commune). Aucun code : pas de repère ECLN (sortie identique à avant).
  const codeCommune = d.parcelle?.insee ?? (d.parcelle?.idu && /^(\d{5}|2[AB]\d{3})/i.test(d.parcelle.idu) ? d.parcelle.idu.slice(0, 5) : null);
  // BANQUE-COHERENCE-1 : type de bien du PROGRAMME (collectif → appartements) ; le marché et le repère ECLN sont lus pour
  // ce type quand il est publié, sinon la substitution est dite (documentDepuisBloc). AVANT : type majoritaire des ventes.
  // BANQUE-DECISIONS-1 (À VALIDER PAR ALBÉ) : repère ECLN ACTIVÉ PAR DÉFAUT (absent = vrai ; `false` = sortie d'avant).
  const typeProg = typeProgrammeDuBilan(b);
  // BANQUE-REPRISE-1 : l'option explicite l'emporte ; absente → décision (DECISION_ECLN_PAR_DEFAUT, faux = sortie d'avant).
  const eclnActif = options.repereEcln ?? DECISION_ECLN_PAR_DEFAUT;
  const typeEcln = typeProg ?? d.marche?.typeReference ?? null;
  const eclnM = eclnActif && d.marche && codeCommune && typeEcln ? referenceEcln(codeCommune, typeEcln) : null;
  const marche = d.marche ? documentDepuisBloc(d.marche, editeLe, {
    ...(eclnM ? { ecln: eclnM } : {}),
    ...(typeProg ? { typeProgramme: typeProg } : {}),
    prixSortie: hPrixM && typeof hPrixM.valeur === 'number'
      ? { valeurEurM2: hPrixM.valeur, base: baseM, tauxTvaPct: baseM === 'HT' && hTvaM && typeof hTvaM.valeur === 'number' ? hTvaM.valeur : null }
      : null,
  }) : null;
  const titreProjet = d.titre ?? (d.parcelle?.commune ? `Opération à ${d.parcelle.commune}` : 'Opération immobilière');
  // BANQUE-FORME-1 § 4 : source courte « calcul Mimmoza » dans les colonnes Source ; la date du calcul est dans la légende
  // et dans la phrase « Source de tous les montants » (sourceBilan).
  const srcB = b ? SOURCE_CALCUL_MIMMOZA : NON_RENSEIGNE;
  const srcBDate = b ? sourceBilan(b) : NON_RENSEIGNE;
  // BANQUE-TRESORERIE-1 : plan de financement, indicateurs du comité et échéancier (dossierBanqueFinancement.ts).
  const fin = planFinancement(b, srcB, options);

  // ── 1. Synthèse de l'opération (chiffres clés, chacun avec sa source) ──
  const cles: string[][] = [];
  // BANQUE-FORME-1 § 1 : valeur absente accordée au libellé ; source « — » pour toute forme de « non renseigné ».
  const cle = (libelle: string, valeur: string, source: string) => {
    const v = estNonRenseigne(valeur) ? nonRenseignePour(libelle) : valeur;
    cles.push([libelle, v, estNonRenseigne(v) ? '—' : source]);
  };
  const srcCadastre = d.parcelle ? `Cadastre, via la synthèse d’urbanisme${d.urbanisme ? ` du ${d.urbanisme.dateConsultation}` : ''}` : NON_RENSEIGNE;
  cle('Commune', d.parcelle?.commune ?? NON_RENSEIGNE, srcCadastre);
  cle('Parcelle (référence cadastrale)', d.parcelle?.idu ?? NON_RENSEIGNE, srcCadastre);
  cle('Surface du terrain', m2(d.parcelle?.surfaceM2), srcCadastre);
  cle('Zone du document d’urbanisme', d.urbanisme?.zone ?? NON_RENSEIGNE, sourceUrba(d));
  const hSdp = hyp(b, 'sdpM2');
  // BANQUE-COHERENCE-1 : pré-dossier (bilan partiel, sans détail des hypothèses) → provenance lue dans les textes du bilan.
  const srcSdp = hSdp ? provenance(hSdp) : provenanceTexte(b, 'Surface de plancher (SDP)') ?? srcB;
  cle('Surface de plancher (SDP)', m2(prog?.sdp_m2), srcSdp);
  const hRatio = hyp(b, 'ratioShabSdp'), hShab = hyp(b, 'shabM2');
  const ratioTexte = prog ? grouper(prog.ratio_shab_sdp, 2).replace(/(,\d)0$/, '$1') : '';
  // Ratio par défaut du moteur : dit par l'hypothèse ; bilan partiel (sans détail des hypothèses) : ratio égal au défaut.
  const ratioDefaut = estDefaut(hRatio) || (!!b && !b.hypotheses.length && prog?.ratio_shab_sdp === DEFAUTS_PROGRAMME.ratioShabSdp.valeur);
  const srcShab = hShab ? provenance(hShab)
    : prog ? `SDP × ${ratioTexte}${ratioDefaut ? ' [H]' : ''} — ${srcB}` : srcB;
  cle('Surface habitable vendable (SHAB)', m2(prog?.shab_m2, 1), srcShab);
  const hNb = hyp(b, 'nombreLogements');
  cle('Nombre de logements', prog ? `${prog.logements}${hNb ? '' : ' (estimation)'}` : NON_RENSEIGNE,
    hNb ? provenance(hNb) : prog ? `[H] SHAB ÷ ${grouper(prog.surface_moyenne_logement_m2)} m² par logement — ${srcB}` : srcB);
  cle('Chiffre d’affaires TTC', eur(complet?.caTtc), srcB);
  cle('Chiffre d’affaires HT', eur(complet?.caHt), srcB);
  cle('Coût total HT (prix de revient)', eur(complet?.coutTotal), srcB);
  cle('Résultat avant impôt', eur(complet?.resultat), srcB);
  cle('Marge sur chiffre d’affaires HT', pct(complet?.margePct), srcB);
  const ind = (re: RegExp) => marche?.indicateurs.find((i) => re.test(i.libelle));
  const anc = ind(/^Prix (médian|moyen) au m² — ancien/), neuf = ind(/^Prix médian au m² — neuf/);
  // BANQUE-COHERENCE-1 : prix de l'ancien d'un autre type que le programme → dit à côté de la valeur.
  const subM = marche?.confrontation.typeMarche?.substitution ? marche.confrontation.typeMarche : null;
  const precisionType = subM && subM.retenu && subM.programme ? ` (${PLURIEL_TYPE_BIEN[subM.retenu]}, faute de ventes d’${PLURIEL_TYPE_BIEN[subM.programme]})` : '';
  cle('Prix de marché — ancien', anc ? `${anc.valeur}${precisionType}` : NON_RENSEIGNE, anc ? sourceLisible(anc.source) : '—');
  cle('Prix de marché — neuf (VEFA)', neuf?.valeur ?? NON_RENSEIGNE, neuf ? sourceLisible(neuf.source) : '—');
  // BANQUE-MARCHE-NEUF-1 § 5 + D2 : écart du prix de sortie retenu au neuf du type du projet (sinon à l'ancien, dit).
  const ecartM = ind(/^Écart du prix de sortie retenu au marché$/);
  cle('Écart prix de sortie / marché', ecartM?.valeur ?? NON_RENSEIGNE, ecartM ? sourceCellule(ecartM.source) : '—');
  const enTete: ElementDocument[] = [{ type: 'tableau', tete: ['Indicateur', 'Valeur', 'Source'], lignes: cles }];
  // BANQUE-FICHE-1 § 3 : plus de « Point à confirmer : … ? » en synthèse ; la question devient un constat (section 11).
  const constat = b ? constatDepuisQuestion(b) : null;
  sections.push({ titre: '1. Synthèse de l’opération', elements: enTete });

  // ── 2. Présentation de l'opération et de la parcelle ──
  const pres: ElementDocument[] = [];
  if (d.parcelle || d.urbanisme) {
    pres.push({ type: 'tableau', tete: ['Élément', 'Valeur', 'Source'], lignes: ([
      ['Référence cadastrale', d.parcelle?.idu ?? NON_RENSEIGNE, srcCadastre],
      ['Commune (code INSEE)', d.parcelle?.commune ? `${d.parcelle.commune}${d.parcelle.insee ? ` (${d.parcelle.insee})` : ''}` : NON_RENSEIGNE, srcCadastre],
      ['Surface cadastrale', m2(d.parcelle?.surfaceM2), srcCadastre],
      ['Document d’urbanisme', d.urbanisme ? sansConforme(d.urbanisme.document) : NON_RENSEIGNE, d.urbanisme ? `Géoportail de l’urbanisme — consulté le ${d.urbanisme.dateConsultation}` : '—'],
      ['Zone', d.urbanisme?.zone ?? NON_RENSEIGNE, sourceUrba(d)],
    ] as string[][]).map(accorderLigne) });
  } else {
    pres.push({ type: 'paragraphe', texte: 'Parcelle : non renseignée (aucune synthèse d’urbanisme dans le projet).' });
    manques.push('Parcelle et document d’urbanisme : non renseignés (lancer la synthèse d’urbanisme de la parcelle)');
  }
  pres.push({ type: 'paragraphe', texte: prog
    ? `Programme étudié : ${prog.logements} logement(s)${hNb ? '' : ' (estimation)'}${prog.logements_lls ? `, dont ${prog.logements_lls} logement(s) social(aux)` : ''}, pour ${m2(prog.sdp_m2)} de surface de plancher et ${m2(prog.shab_m2, 1)} habitables (détail en section 6).`
    : 'Programme : non renseigné.' });
  if (d.parcelle && d.parcelle.surfaceM2 === null) manques.push('Surface du terrain : non renseignée');
  sections.push({ titre: '2. Présentation de l’opération et de la parcelle', elements: pres });

  // ── 3. Urbanisme ──
  const urba: ElementDocument[] = [];
  if (d.urbanisme) {
    const u = d.urbanisme;
    urba.push({ type: 'encadre', ton: 'alerte', lignes: [`Statut : ${LIB_STATUT_GLOBAL[u.statutGlobal]}.`, sansConforme(u.messageStatut),
      'Synthèse établie à partir des documents publics : elle ne vaut ni certificat d’urbanisme ni autorisation, et chaque règle est à vérifier par un professionnel.'] });
    if (u.regles.length) urba.push({ type: 'tableau', titre: 'Règles lues', tete: ['Règle', 'Valeur lue', 'Article et page', 'Statut', 'Source'],
      lignes: u.regles.map((r) => [r.libelle, sansConforme(r.valeur), refRegle(r), LIB_STATUT_CONTRAINTE[r.statut], sourceLisible(r.source)]) });
    else urba.push({ type: 'paragraphe', texte: 'Règles du règlement : non renseignées (aucune règle lue).' });
    if (u.enveloppe) {
      const e = u.enveloppe;
      urba.push({ type: 'tableau', titre: 'Enveloppe constructible théorique (indicative)', tete: ['Élément', 'Valeur', 'Source'], lignes: ([
        ['Emprise maximale', m2(e.empriseMax?.valeur ?? null, 1), 'calcul Mimmoza depuis les règles lues — à vérifier'],
        ['Hauteur maximale', e.hauteurMaxM !== null ? `${grouper(e.hauteurMaxM, 1).replace(/,0$/, '')} m` : NON_RENSEIGNE, 'règlement lu — à vérifier'],
        ['Niveaux', nombre(e.niveaux), 'calcul Mimmoza — à vérifier'],
        ['Surface de plancher brute théorique', m2(e.surfacePlancherBrute?.valeur ?? null, 1), 'emprise plafond × niveaux — à vérifier'],
      ] as string[][]).map(accorderLigne) });
      if (e.limitantes.length) urba.push({ type: 'puces', items: e.limitantes.map(sansConforme), discret: true });
    }
    if (u.nonResolues.length) {
      urba.push({ type: 'paragraphe', texte: `Points non résolus (${u.nonResolues.length}) :`, ton: 'fort' }, { type: 'puces', items: u.nonResolues.map(sansConforme) });
      vigilance.push(`Urbanisme : ${u.nonResolues.length} point(s) non résolu(s) par la lecture automatique (section 3).`);
    }
    const aVerifier = u.regles.filter((r) => r.statut !== 'lue').length;
    if (aVerifier) vigilance.push(`Urbanisme : ${aVerifier} règle(s) à vérifier ou ambiguë(s) sur ${u.regles.length} lue(s).`);
    vigilance.push(`Urbanisme : statut « ${LIB_STATUT_GLOBAL[u.statutGlobal]} » — aucune conclusion de constructibilité sans avis d’un professionnel.`);
    if (d.urbanismeSources.length) urba.push({ type: 'puces', discret: true, items: d.urbanismeSources.map((s) => `${sourceLisible(s.nom)}${s.date ? ` — ${dateFr(s.date)}` : ''}`) });
  } else {
    urba.push({ type: 'paragraphe', texte: 'Synthèse d’urbanisme : non renseignée.' });
    manques.push('Synthèse d’urbanisme (règles citées avec article et page) : non renseignée');
  }
  sections.push({ titre: '3. Synthèse d’urbanisme', elements: urba });

  // ── 4. Risques ──
  const risques: ElementDocument[] = [];
  if (d.urbanisme && d.urbanisme.risques.length) {
    risques.push({ type: 'tableau', tete: ['Risque ou servitude', 'Constat', 'Statut', 'Source', 'Date'],
      lignes: d.urbanisme.risques.map((r) => [r.libelle, sansConforme(r.valeur), LIB_STATUT_CONTRAINTE[r.statut], sourceLisible(r.source), r.date ?? 'date non précisée']) });
    for (const r of d.urbanisme.risques.filter((x) => x.statut === 'constate')) vigilance.push(`Risque constaté : ${r.libelle} — ${sansConforme(r.valeur)}`);
    const nv = d.urbanisme.risques.filter((x) => x.statut === 'non_verifie');
    if (nv.length) manques.push(`Risques non vérifiés (source indisponible) : ${nv.map((x) => x.libelle).join(', ')}`);
    risques.push({ type: 'paragraphe', ton: 'discret', texte: 'Un état des risques (ERP) daté devra être annexé aux actes de vente.' });
  } else {
    risques.push({ type: 'paragraphe', texte: 'Risques naturels et technologiques : non renseignés.' });
    manques.push('Risques (Géorisques, servitudes) : non renseignés');
  }
  sections.push({ titre: '4. Risques', elements: risques });

  // ── 5. Marché ──
  const mar: ElementDocument[] = [];
  if (marche && d.marche) {
    mar.push({ type: 'paragraphe', texte: `${marche.titre}${marche.perimetre ? ` — périmètre : ${marche.perimetre}` : ''}. ${marche.confiance}.` });
    if (marche.synthese) mar.push({ type: 'paragraphe', texte: marche.synthese });
    mar.push({ type: 'tableau', titre: 'Indicateurs de prix', tete: ['Indicateur', 'Valeur', 'Source et date'], lignes: marche.indicateurs.map((i) => [i.libelle, i.valeur, sourceCellule(i.source)]) });
    if (marche.segments.lignes.length) mar.push({ type: 'tableau', titre: 'Neuf et ancien', tete: marche.segments.tete, lignes: marche.segments.lignes });
    const hPrix = hyp(b, 'prixVenteEurM2'), hBase = hyp(b, 'basePrixVente');
    if (hPrix) mar.push({ type: 'paragraphe', texte: `Prix de vente retenu au bilan : ${valeurHyp(hPrix)}${hBase ? ` (${hBase.valeur}${estDefaut(hBase) ? ' [H], base à confirmer' : ''})` : ''} — ${provenance(hPrix)}.` });
    // BANQUE-MARCHE-NEUF-1 § 5 + D2 : écart au neuf du type du projet (sinon à l'ancien, dit) et seuils de vigilance Mimmoza.
    const ec = marche.confrontation.ecart;
    const alerteEcart = alerteEcartPrixSortie(ec, marche.confrontation.ecln, marche.confrontation.typeMarche);
    if (ec) mar.push({ type: 'encadre', ton: ec.statut === 'calcule' && ec.referenceUtilisee === 'neuf' && !alerteEcart ? 'info' : 'alerte', lignes: [constatBasePrix(ec.texte), ...(alerteEcart ? [alerteEcart] : [])] });
    if (alerteEcart) vigilance.push(alerteEcart);
    if (marche.avertissements.length) mar.push({ type: 'encadre', ton: 'alerte', lignes: marche.avertissements.map(constatBasePrix) });
    if (d.marche.confiance === 'faible') vigilance.push('Marché : échantillon de ventes limité (confiance faible) — prix de sortie à étayer.');
    if (!neuf || /absent|non publié/.test(neuf.valeur)) vigilance.push('Marché : prix du neuf (VEFA) non disponible dans les données — le prix de sortie n’est pas confronté à des ventes neuves.');
    for (const m of marche.manques) manques.push(`Marché : ${m}`);
    // Sources sans référence technique interne (nom, licence, millésimes, date des données).
    mar.push({ type: 'puces', discret: true, items: [...d.marche.sources.map((x) => [sourceLisible(x.nom), x.licence ? `licence ${x.licence}` : null,
      x.millesimes?.length ? `millésimes ${x.millesimes.join(', ')}` : null, x.date ? `données jusqu’au ${dateFr(x.date)}` : 'date non précisée'].filter(Boolean).join(' — ')),
      // BANQUE-MARCHE-RACCORD-1 : source du repère départemental, seulement s'il sert de référence à l'écart.
      ...(ec?.origineReference === 'ecln_departemental' && marche.confrontation.ecln ? [sourceLisible(marche.confrontation.ecln.source)] : [])] });
  } else {
    mar.push({ type: 'paragraphe', texte: 'Étude de marché : non renseignée.' });
    manques.push('Étude de marché (prix DVF du neuf et de l’ancien, sources datées) : non renseignée');
  }
  sections.push({ titre: '5. Étude de marché', elements: mar });

  // ── 6. Programme ──
  const pg: ElementDocument[] = [];
  // M17-RESERVE-1 : programme déclaré par le porteur, non vérifié (absent : section d'avant).
  if (pnv) pg.push({ type: 'encadre', ton: 'alerte', lignes: [`${pnv.reserve}.`, TEXTE_RESERVE_SUITE] });
  if (prog) {
    pg.push({ type: 'tableau', tete: ['Élément', 'Valeur', 'Source'], lignes: [
      ['Surface de plancher (SDP)', m2(prog.sdp_m2), srcSdp],
      ['Ratio SHAB / SDP', ratioTexte, hShab ? 'SHAB donnée ÷ SDP' : hRatio ? sourceLisible(hRatio.source) : ratioDefaut ? `[H] ratio par défaut du bilan — ${srcB}` : srcB],
      ['Surface habitable vendable (SHAB)', m2(prog.shab_m2, 1), srcShab],
      ['Nombre de logements', `${prog.logements}`, hNb ? provenance(hNb) : `[H] estimation : SHAB ÷ ${grouper(prog.surface_moyenne_logement_m2)} m² par logement`],
      ['Surface moyenne par logement', m2(prog.surface_moyenne_logement_m2, 1), hNb ? 'SHAB ÷ nombre de logements' : '[H] hypothèse par défaut'],
      ['Logements libres', `${prog.logements_libres} (${m2(prog.shab_libre_m2, 1)})`, srcB],
      ['Logements sociaux', `${prog.logements_lls}${prog.logements_lls ? ` (${m2(prog.shab_lls_m2, 1)})` : ''}`, prog.logements_lls ? srcB : 'aucun logement social déclaré'],
    ] });
    pg.push({ type: 'paragraphe', ton: 'discret', texte: 'Typologies (T1 à T5) : non renseignées à ce stade.' });
    manques.push('Typologies du programme (répartition T1 à T5) : non renseignées');
    if (!hNb) vigilance.push(`Programme : nombre de logements estimé (${prog.logements}) [H], à remplacer par le plan de masse.`);
  } else {
    pg.push({ type: 'paragraphe', texte: 'Programme (SDP, SHAB, logements) : non renseigné.' });
    manques.push('Programme (SDP, SHAB, nombre de logements) : non renseigné');
  }
  sections.push({ titre: '6. Programme', elements: pg });

  // ── 7. Bilan promoteur ──
  const bil: ElementDocument[] = [];
  if (complet) {
    const c = controleTotaux(complet);
    if (complet.recettes.length) bil.push({ type: 'tableau', titre: 'Recettes', tete: ['Lot', 'TVA', 'Montant HT', 'Montant TTC', 'Calcul'],
      lignes: [...complet.recettes.map((r) => [r.libelle, r.tva_pct === null ? '—' : pct(r.tva_pct), eur(r.montant_ht_eur), r.montant_ttc_eur === null ? '—' : eur(r.montant_ttc_eur), r.formule]),
        ['Chiffre d’affaires', '', eur(complet.caHt), eur(complet.caTtc), 'somme des lots']], derniereLigneTotal: true });
    bil.push({ type: 'tableau', titre: 'Coûts de l’opération (HT)', tete: ['Poste', 'Montant HT', 'Calcul'],
      lignes: [...complet.postes.map((p) => [p.label, eur(p.montant_eur), sourceLisible(p.formule)]), ['Coût total', eur(complet.coutTotal), 'somme des postes']], derniereLigneTotal: true });
    const secs = Object.entries(complet.totauxSections);
    if (secs.length) bil.push({ type: 'tableau', titre: 'Coûts par nature', tete: ['Nature', 'Montant HT', 'Part du coût total'],
      lignes: secs.map(([k, v]) => [LIB_SECTION[k] ?? k, eur(v), complet.coutTotal ? pct(Math.round(v / complet.coutTotal * 1000) / 10) : '—']) });
    const res: string[][] = [
      ['Chiffre d’affaires HT', eur(complet.caHt)], ['TVA collectée', eur(complet.tvaCollectee)], ['Chiffre d’affaires TTC', eur(complet.caTtc)],
      ['Coût total HT', eur(complet.coutTotal)], ['Résultat avant impôt (CA HT − coût total)', eur(complet.resultat)], ['Marge sur CA HT', pct(complet.margePct)],
      ['Chiffre d’affaires HT à l’équilibre', eur(complet.seuilCaHt)], ['Prix d’équilibre au m² SHAB (HT)', complet.prixEquilibreM2Ht === null ? NON_RENSEIGNE : `${grouper(complet.prixEquilibreM2Ht)} €/m²`],
      // BANQUE-COHERENCE-1 : base dite (moteur : prix d'équilibre des libres dans la base du prix de vente, TTC par défaut).
      ...(complet.prixEquilibreLibreM2 !== null ? [[libellePrixEquilibreLibres(complet), `${grouper(complet.prixEquilibreLibreM2)} €/m²`]] : []),
      ['Fonds propres', eur(complet.fondsPropres)],
      ...(complet.margeCiblePct !== null ? [['Marge cible', pct(complet.margeCiblePct)]] : []),
    ];
    bil.push({ type: 'tableau', titre: 'Résultat', tete: ['Indicateur', 'Valeur'], lignes: res.map(accorderLigne) });
    bil.push({ type: 'paragraphe', ton: 'discret', texte: `Source de tous les montants : ${srcBDate}. Chaque poste est arrondi une seule fois à l’euro ; contrôle : somme des postes ${eur(c.sommePostes)}, coût total ${eur(complet.coutTotal)} ; CA HT − coût total = ${eur((complet.caHt ?? 0) - (complet.coutTotal ?? 0))}.` });
    if (!c.ok) vigilance.push(`Bilan : écart de contrôle (somme des postes − coût total = ${eur(c.ecartCout)} ; CA − coût − résultat = ${eur(c.ecartResultat)}) — à faire vérifier.`);
    if (complet.reserves.length) bil.push({ type: 'paragraphe', texte: 'Réserves du calcul :', ton: 'fort' }, { type: 'puces', items: complet.reserves.map(sourceLisible), discret: true });
    if ((complet.resultat ?? 0) <= 0) vigilance.push(`Bilan : résultat prévisionnel ${complet.resultat === 0 ? 'nul' : 'négatif'} (${eur(complet.resultat)}).`);
    if (complet.margeCiblePct !== null && complet.margePct !== null && complet.margePct < complet.margeCiblePct) vigilance.push(`Bilan : marge de ${pct(complet.margePct)} du CA HT, inférieure à la marge cible de ${pct(complet.margeCiblePct)}.`);
    if (complet.fondsPropres === null) manques.push('Fonds propres apportés : non renseignés (l’encours est porté par le crédit dans le calcul)');
  } else if (b && b.etat === 'partiel') {
    bil.push({ type: 'encadre', ton: 'alerte', lignes: ['Bilan non calculé : données manquantes. Aucun montant n’est avancé.', ...b.manques.map((m) => `Manque : ${m}`), ...(b.question ? ['Données à compléter avant envoi du dossier (section 11).'] : [])] });
    for (const m of b.manques) manques.push(`Bilan : ${m} — non renseigné`);
  } else if (d.syntheseFinanciere) {
    const s = d.syntheseFinanciere;
    // BANQUE-RACCORD-1 : « Bilan Mimmoza (moteur de bilan) » → « calcul Mimmoza » (BANQUE-FORME-1 § 4), date gardée.
    const src = `${s.reference.moteur === 'bilan-enregistre' ? 'Bilan Mimmoza (bilan enregistré)' : SOURCE_CALCUL_MIMMOZA}${s.reference.calculeLe ? `, ${dateFr(s.reference.calculeLe)}` : ''}`;
    bil.push({ type: 'tableau', titre: `Synthèse (${s.base})`, tete: ['Indicateur', 'Valeur', 'Source'], lignes: [
      ['Chiffre d’affaires', eur(s.ca.valeur), src], ['Prix de revient', eur(s.prixRevient.valeur), src], ['Marge', eur(s.marge.valeur), src], ['Taux de marge', pct(s.tauxMarge.valeur), src],
      ...s.repartitionCouts.map((p) => [p.libelle, eur(p.montant.valeur), src]),
    ] });
    bil.push({ type: 'paragraphe', ton: 'discret', texte: 'Détail des postes, hypothèses et sensibilités : non renseignés (synthèse seule). Relancer le bilan détaillé pour les obtenir.' });
    manques.push('Détail du bilan promoteur (postes, hypothèses, sensibilités) : non renseigné');
    if (s.avertissements?.length) bil.push({ type: 'puces', items: s.avertissements.map(sourceLisible), discret: true });
  } else {
    bil.push({ type: 'paragraphe', texte: 'Bilan promoteur : non renseigné.' });
    manques.push('Bilan promoteur (CA, coûts, marge) : non renseigné');
  }
  bil.push(...fin.elementsBilan);
  // BANQUE-GARANTIES-1 (bloc C) : coût de GFA DÉCLARÉ → ligne d'information séparée, « indicatif, hors bilan calculé » ;
  // aucun montant du bilan n'est modifié (impact non calculé si le bilan porte déjà un poste de GFA chiffré).
  const posteGfa = complet?.postes.find((x) => POSTES_ATTENDUS_PAR_LA_BANQUE[0].motif.test(x.label));
  const piecesG = aucunePiece(options.pieces) ? null : options.pieces!;
  const impactGfa = piecesG ? impactIndicatifGfa(piecesG, { caTtc: complet?.caTtc ?? null, caHt: complet?.caHt ?? null, resultat: complet?.resultat ?? null, margePct: complet?.margePct ?? null, posteGfaEur: posteGfa?.montant_eur ?? null }) : null;
  const infoGfa = impactGfa ? ligneInformationGfa(impactGfa) : null;
  if (infoGfa) bil.push({ type: 'encadre', ton: 'info', lignes: [infoGfa] });
  sections.push({ titre: '7. Bilan promoteur et plan de financement', elements: bil });

  // ── 8. Sensibilités ──
  if (complet && complet.scenarios.length) {
    sections.push({ titre: '8. Sensibilités', elements: [
      { type: 'tableau', tete: ['Scénario', 'CA HT', 'Coût total', 'Résultat', 'Marge / CA', 'Écart au scénario de base'],
        lignes: complet.scenarios.map((s) => [s.label, eur(s.recettes_eur), eur(s.cout_total_eur), eur(s.resultat_eur), pct(s.marge_sur_ca_pct), eur(s.ecart_resultat_base_eur)]) },
      { type: 'paragraphe', ton: 'discret', texte: `Chaque scénario est un calcul complet du moteur (coûts proportionnels et intérêts recalculés). Source : ${srcBDate}.` },
    ] });
    const neg = complet.scenarios.filter((s) => s.resultat_eur < 0);
    if (neg.length) {
      const pire = neg.reduce((m, s) => (s.resultat_eur < m.resultat_eur ? s : m));
      vigilance.push(`Sensibilités : ${neg.length} scénario(s) sur ${complet.scenarios.length} donnent un résultat négatif (le plus défavorable : « ${pire.label} », ${eur(pire.resultat_eur)}).`);
    }
  } else {
    sections.push({ titre: '8. Sensibilités', elements: [{ type: 'paragraphe', texte: 'Sensibilités : non renseignées (bilan détaillé non calculé).' }] });
    manques.push('Sensibilités du bilan : non renseignées');
  }

  // ── 9. Planning ──
  const durees = complet ? complet.defautsMoteur.filter((x) => /^Durée/.test(x.libelle)) : [];
  const phase = (l: string) => { const p = l.replace(/^Durée (?:du |de la |des |de l’|de l'|d’|d'|de )/, ''); return p.charAt(0).toUpperCase() + p.slice(1); };
  sections.push({ titre: '9. Planning prévisionnel', elements: fin.elementsPlanning ? [...fin.elementsPlanning] : durees.length
    ? [{ type: 'tableau', tete: ['Phase', 'Durée', 'Source'], lignes: durees.map((x) => [phase(libelleRecours(x.libelle)), valeurHyp(x), sourceLisible(x.source)]) },
      { type: 'paragraphe', ton: 'discret', texte: 'Durées par défaut du calcul de trésorerie [H] ; calendrier daté (acte, dépôt du permis, ouverture de chantier, livraison) : non renseigné.' }]
    : [{ type: 'paragraphe', texte: 'Planning : non renseigné.' }] });
  // BANQUE-INTEGRATION-1 : dates du foncier ou du permis déclarées → ligne remplacée par celle du plan de financement.
  if (durees.length) { if (!(fin.elementsPlanning && datesDeclareesPermisOuFoncier(options.pieces))) vigilance.push('Planning : durées par défaut [H], aucune date d’acte ni de permis fournie.'); }
  else manques.push('Planning de l’opération : non renseigné');

  // ── 10. Hypothèses ──
  const hyps: string[][] = [];
  if (complet) {
    for (const h of complet.hypotheses) hyps.push([libelleRecours(h.libelle), valeurHyp(h), libProvenance(h.provenance, h.source), sourceLisible(h.source)]);
    for (const x of complet.defautsMoteur) hyps.push([libelleRecours(x.libelle), valeurHyp(x), libProvenance('defaut', x.source), sourceLisible(x.source)]);
  }
  const nbH = hyps.filter((l) => l[2].startsWith('[H]') || l[3].startsWith('[H]')).length;
  sections.push({ titre: '10. Hypothèses et provenance des données', elements: hyps.length
    ? [{ type: 'paragraphe', ton: 'discret', texte: RENVOI_HYPOTHESES },
      { type: 'paragraphe', texte: `[H] = hypothèse par défaut ou non officielle, à remplacer par une donnée de l’opération. ${nbH} hypothèse(s) [H] sur ${hyps.length}.` },
      { type: 'tableau', tete: ['Hypothèse', 'Valeur', 'Provenance', 'Source'], lignes: hyps }]
    : [{ type: 'paragraphe', texte: 'Hypothèses du bilan : non renseignées.' }] });
  if (nbH) vigilance.push(`Hypothèses : ${nbH} valeur(s) par défaut [H] dans le bilan (section 10), à remplacer par les données de l’opération.`);

  vigilance.push(...fin.vigilance);
  const postesNonChiffres = vigilancePostesNonChiffres(fin.vigilance, impactGfa);
  if (postesNonChiffres) vigilance.push(postesNonChiffres);
  if (constat) vigilance.unshift(constat);
  // M17-RESERVE-1 : la réserve passe EN PREMIER (section 11 et fiche du comité, priorité la plus haute).
  if (pnv) vigilance.unshift(vigilanceProgrammeNonVerifie(pnv.raison));

  // ── 11. Points de vigilance ──
  sections.push({ titre: '11. Points de vigilance', elements: vigilance.length
    ? [{ type: 'puces', items: vigilance.map(sansConforme) }]
    : [{ type: 'paragraphe', texte: 'Aucun point relevé automatiquement ; l’analyse du comité reste nécessaire.' }] });

  // ── 12. Données manquantes ──
  // BANQUE-PIECES-1 : sans pièce déclarée, exactement comme avant ; sinon seul ce qui manque encore, puis les justificatifs.
  const pieces = piecesEffectives(options.pieces, options.dateDemarrage);
  const sansPieces = aucunePiece(pieces);
  // BANQUE-INTEGRATION-1 : avec pièces, les manques du financement (dossierBanqueFinancement.ts) entrent en section 12,
  // sauf « apport et plafond du crédit », déjà couvert par les pièces apport / crédit (déclarées ou listées manquantes).
  // Sans pièce : section 12 identique à BANQUE-TRESORERIE-1 seule.
  const manquesFinancement = fin.manques.filter((m) => !/^Apport en fonds propres et plafond du crédit/.test(m) && !manques.includes(m));
  const tousManques = sansPieces ? [...manques, ...PIECES_BANCAIRES_NON_PRODUITES] : manquesAvecPieces([...manques, ...manquesFinancement], PIECES_BANCAIRES_NON_PRODUITES, pieces);
  const justificatifs = sansPieces ? [] : justificatifsAJoindre(pieces);
  // BANQUE-INTEGRATION-3 (raccord BANQUE-LOTS-1 § 6.1) : SHAB du bilan transmise pour comparer la grille de prix au bilan.
  // BANQUE-GARANTIES-1 : annexe C « Garanties » ; pièces jointes (table des annexes) transmises aux annexes B et C.
  const jointes = options.annexesJointes?.table ?? null;
  const annexes = sansPieces ? [] : [sectionPiecesDeclarees(pieces, { caTtc: complet?.caTtc ?? null, shabM2: complet?.programme?.shab_m2 ?? null, apportDeclareUtilise: fin.apportDeclareUtilise, chiffresEntreeBilan: complet?.chiffresEntree ?? null }),
    sectionPorteur(pieces, { piecesJointes: jointes }),
    sectionGaranties(pieces, { caTtc: complet?.caTtc ?? null, caHt: complet?.caHt ?? null, resultat: complet?.resultat ?? null, margePct: complet?.margePct ?? null, posteGfaEur: posteGfa?.montant_eur ?? null, piecesJointes: jointes })]
    .filter((x): x is SectionDocument => !!x);
  const avecAnnexeC = annexes.some((x) => x.titre.startsWith('Annexe C'));
  const renvoiAnnexes = avecAnnexeC ? 'annexes A à C' : 'annexes A et B';
  sections.push({ titre: '12. Données manquantes', elements: [{ type: 'puces', items: tousManques },
    ...(justificatifs.length ? [{ type: 'paragraphe', ton: 'fort', texte: `Justificatifs à joindre pour les pièces déclarées par l’utilisateur (${renvoiAnnexes}) :` } as const, { type: 'puces', items: justificatifs } as const] : [])] });
  sections.push(...annexes);
  // BANQUE-INTEGRATION-3 (raccord BANQUE-PJ-1 § 6.2) : table des annexes (pièces jointes), en dernier, aussi dans le PDF
  // simple et le Word ; absente sans l'option (sortie inchangée).
  if (options.annexesJointes) sections.push(sectionTableDesAnnexes(options.annexesJointes.table, options.annexesJointes.nonJointes));

  // ── BANQUE-FICHE-1 : fiche de synthèse (non numérotée, page à part), pré-dossier, sommaire ──
  const preDossier = !complet && !d.parcelle;
  const tabInd = fin.elementsBilan.find((e) => e.type === 'tableau' && e.titre === 'Indicateurs du comité de crédit');
  const fiche = ficheComite({
    titreProjet, editeLe, preDossier, synthese: cles,
    indicateurs: tabInd && tabInd.type === 'tableau' ? tabInd.lignes : null,
    ecart: marche?.confrontation.ecart ?? null, alerteEcart: alerteEcartPrixSortie(marche?.confrontation.ecart, marche?.confrontation.ecln, marche?.confrontation.typeMarche),
    typeMarche: marche?.confrontation.typeMarche ?? null,
    ...(marche?.confrontation.ecln ? { ecln: marche.confrontation.ecln } : {}),
    prixRetenu: hPrixM ? `${valeurHyp(hPrixM)}${baseM ? ` ${baseM}` : ' (base non précisée)'}` : null,
    pieces, vigilance, dateCalcul: b?.calculeLe ? dateFr(b.calculeLe) : null, annexes: !sansPieces,
    // BANQUE-GARANTIES-1 : renvoi aux annexes, état de l'attestation de GFA et impact indicatif (lignes porteur et GFA).
    ...(avecAnnexeC ? { renvoiAnnexes } : {}),
    garanties: { attestationGfaJointe: etatAttestationGfa(pieces, jointes).jointe, impactGfa },
    creditMaxCalcule: fin.creditMaxCalcule ?? null, // BANQUE-DECISIONS-1 : rapprochement crédit sollicité / encours maximal calculé
  });
  const titreDoc = preDossier ? TITRE_PRE_DOSSIER : TITRE_DOSSIER;
  const couverture = couvertureDossierBanque(d, editeLe);

  const bandeau = [
    ...(pnv ? [`RÉSERVE — ${pnv.reserve}. ${TEXTE_RESERVE_SUITE}`] : []),
    `Statut du dossier : ${complet ? 'bilan calculé' : b ? 'bilan à compléter' : 'bilan non renseigné'} · urbanisme ${d.urbanisme ? LIB_STATUT_GLOBAL[d.urbanisme.statutGlobal].toLowerCase() : 'non renseigné'} · marché ${d.marche ? 'renseigné' : 'non renseigné'}.`,
    'Document de travail établi à partir des données produites par Mimmoza : chaque chiffre porte sa source ; une donnée absente est indiquée « non renseignée ».',
  ];
  return {
    sujet: 'Dossier de financement',
    titre: `${titreDoc} — ${titreProjet}`,
    sousTitre: `Opération de promotion immobilière · Édition du ${dateFr(editeLe)} · Document destiné au comité de crédit`,
    bandeau, sections, manques: tousManques,
    // BANQUE-FORME-1 § 4 : légende « Lecture du document » en tête ([H], « calcul Mimmoza » et date du calcul).
    legende: legendeSources({ dateCalcul: b?.calculeLe ? dateFr(b.calculeLe) : null, hypotheses: true }),
    mention: 'Document établi automatiquement par Mimmoza à partir de données publiques et des hypothèses du porteur de projet. Il ne constitue ni une expertise, ni une estimation de valeur, ni un certificat d’urbanisme ; les règles d’urbanisme et les risques sont à vérifier par un professionnel. Les hypothèses marquées [H] sont des valeurs par défaut à remplacer par celles de l’opération.',
    nomFichier: `dossier-financement-${nomFichierSur(titreProjet)}-${editeLe.slice(0, 10)}`,
    couverture: preDossier ? { ...couverture, titre: TITRE_PRE_DOSSIER } : couverture,
    fiche,
    sommaire: [TITRE_FICHE_COMITE, ...sections.map((x) => x.titre)],
    // BANQUE-REPRISE-1 : typographie et pagination BANQUE-RECETTE-1 réservées au dossier banque.
    typographieRecette: true,
    // M17-RESERVE-1 : réserve en tête et en pied de CHAQUE page (PDF et Word) ; absente : rendu d'avant.
    ...(pnv ? { entetePied: ENTETE_RESERVE } : {}),
  };
}
