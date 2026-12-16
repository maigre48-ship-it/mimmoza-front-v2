// supabase/functions/_shared/finance/bilan/programme.ts
// =============================================================================
// BILAN-2 (02/12/2026) — bilan promoteur « programme » pour le tchat, calculé ENTIÈREMENT par le moteur unique.
//
// Avant : `calculer_bilan_financier` additionnait dix montants déclarés par le modèle (frais « ~8 % », MOE « ~15 % »,
// taxes « estimé »…), sur un CA = SDP × prix pris pour HT. Ici, le modèle ne passe que ce que l'utilisateur a dit
// (SDP, prix, foncier, logements, LLS…) ; le code :
//   · tient le prix de vente pour TTC par défaut (TVA 20 %) et le convertit en HT, ou le prend HT si c'est dit ;
//   · passe de la SDP à la surface habitable vendue (SHAB) par un ratio documenté ;
//   · compte le programme (logements, logements sociaux) sur la SHAB, et sait vendre le LLS en bloc, prix HT plafonné ;
//   · applique le régime d'acquisition du promoteur (engagement de construire : droit fixe) ou le droit commun ;
//   · calcule la taxe d'aménagement et la RAP au barème de l'année ;
//   · arrondit À L'EURO chaque poste, une seule fois : les totaux sont la somme des postes affichés, et la même valeur
//     sert au tableau, aux sensibilités et à `a_citer` ;
//   · rejoue le moteur pour chaque sensibilité : commercialisation (% du CA), MOE, BET, DO, VRD, aléas (% des travaux)
//     et intérêts sont recalculés dans chaque scénario.
// Module PUR (aucun réseau, aucune horloge). Formules et sources : docs/mon-petit-promoteur/BILAN-2-journal.md.
// =============================================================================

import { calculerBilanUnique } from './moteur.ts';
import { DEFAUTS } from './defauts.ts';
import type { Ajustements, EntreesBilan, EntreesFinancement, LotTravaux, RecetteLot, ResultatBilanUnique } from './types.ts';
// FAISA-SUITE-1 (F-6) : le nombre de logements par défaut se calcule à UN seul endroit (même formule, même résultat).
import { logementsParSurfaceMoyenne } from '../../programme/nombreLogements.ts';
import {
  controleAppelsFondsVefa, postesAChiffrer, resoudreJalonsVefa, tresorerieCompacte, tresorerieMensuelle,
  type AppelsFondsVefaSortie, type DemandeAppelsFondsVefa, type JalonsVefaResolus, type PosteAChiffrer, type PostesBancairesSaisis,
  type TresorerieCompacte, type TresorerieMensuelle,
} from './tresorerieProgramme.ts';

/** Hypothèse par défaut du programme : valeur + source (« [H] » quand elle n'est pas une règle officielle). */
interface DefautProgramme { readonly valeur: number | string; readonly unite: string; readonly libelle: string; readonly source: string; readonly h: boolean }

export const DEFAUTS_PROGRAMME = {
  basePrixVente: { valeur: 'TTC', unite: '', libelle: 'Base du prix de vente', h: true, source: 'usage de la promotion : un prix au m² communiqué s’entend TTC (cahier BILAN-2) — à confirmer' },
  tvaVentePct: { valeur: 20, unite: '%', libelle: 'TVA sur les ventes (logements libres)', h: false, source: 'CGI art. 278 (taux normal) ; immeuble neuf taxé sur le prix total (BOI-TVA-IMM-10-20-10, 13/05/2020) — 5,5 % en accession sociale ANRU/QPV ou PSLA : à indiquer' },
  ratioShabSdp: { valeur: 0.85, unite: '×', libelle: 'Ratio SHAB / SDP (collectif)', h: true, source: 'borne basse prudente de la fourchette professionnelle 0,85–0,92 en collectif (cahier BILAN-2, dire d’expert) ; aucune source publique retenue ; même valeur dans le front depuis l’intégration 5 (surfaceCoefficients.ts, décision D1)' },
  surfaceMoyenneLogementM2: { valeur: 62, unite: 'm² SHAB', libelle: 'Surface moyenne d’un logement', h: true, source: 'src/spaces/promoteur/shared/buildingMetrics.ts SURFACE_MOYENNE_LOGEMENT_M2 (arrondi à l’inférieur)' },
  tvaLlsPct: { valeur: 10, unite: '%', libelle: 'TVA de la vente en bloc des logements sociaux', h: true, source: 'CGI art. 278 sexies : 10 % (PLUS, PLS), 5,5 % (PLAI, opérations en QPV/ANRU) — à confirmer avec le bailleur' },
  droitFixeEur: { valeur: 125, unite: '€', libelle: 'Droit fixe (engagement de construire)', h: false, source: 'CGI art. 1594-0 G A et 691 bis ; BOI-ENR-DMTOI-10-40 (01/06/2016) : exonération sous réserve du droit fixe, construction dans les 4 ans' },
  fraisNotairePct: { valeur: 1, unite: '% du prix', libelle: 'Émoluments du notaire, contribution de sécurité immobilière et débours', h: true, source: 'ordre de grandeur (émoluments réglementés dégressifs, CSI 0,10 %) — à remplacer par le décompte du notaire' },
  droitsDroitCommunPct: { valeur: 6.32, unite: '% du prix', libelle: 'Droits de mutation (droit commun)', h: true, source: 'taux global le plus répandu en 2026 (5,00 % départemental voté dans les Pyrénées-Atlantiques au 01/02/2026, DGFiP ; + taxe communale et frais d’assiette) — vérifier le département' },
  valeurTaHorsIdfEurM2: { valeur: 892, unite: '€/m²', libelle: 'Valeur forfaitaire 2026 de la taxe d’aménagement (hors Île-de-France)', h: false, source: 'BOI-IF-TU-10-30-10 (26/08/2026) : 892 € hors Île-de-France, 1 011 € en Île-de-France' },
  valeurTaIdfEurM2: { valeur: 1011, unite: '€/m²', libelle: 'Valeur forfaitaire 2026 de la taxe d’aménagement (Île-de-France)', h: false, source: 'BOI-IF-TU-10-30-10 (26/08/2026)' },
  tauxTaCommunalPct: { valeur: 5, unite: '%', libelle: 'Taux communal de la taxe d’aménagement', h: true, source: 'taux de la commune non lu : plafond du taux ordinaire (1 à 5 %, economie.gouv.fr), hypothèse prudente' },
  tauxTaDepartementalPct: { valeur: 2.5, unite: '%', libelle: 'Taux départemental de la taxe d’aménagement', h: true, source: 'taux du département non lu : plafond légal (2,5 %, economie.gouv.fr), hypothèse prudente' },
  tauxRapPct: { valeur: 0.4, unite: '%', libelle: 'Taux de la redevance d’archéologie préventive', h: false, source: 'ecologie.gouv.fr : 0,40 % de la valeur forfaitaire, même assiette que la taxe d’aménagement' },
  surfaceTaxable: { valeur: 'SDP', unite: '', libelle: 'Surface taxable', h: true, source: 'assimilée à la SDP (la surface taxable compte aussi les surfaces closes et couvertes non comptées en SDP, ex. stationnements couverts)' },
} as const satisfies Record<string, DefautProgramme>;

export type ProvenanceProgramme = 'utilisateur' | 'outil' | 'etude' | '3d-preparee' | 'defaut';

export interface HypotheseProgramme {
  readonly cle: string;
  readonly libelle: string;
  readonly valeur: number | string;
  readonly unite: string;
  readonly provenance: ProvenanceProgramme;
  /** Source de la valeur ; une hypothèse non officielle porte « [H] ». */
  readonly source: string;
}

export interface EntreesProgramme {
  readonly titre?: string;
  readonly sdpM2: number;
  /** Prix des logements LIBRES, au m² de SHAB. */
  readonly prixVenteEurM2?: number | null;
  readonly basePrixVente?: 'TTC' | 'HT';
  readonly tvaVentePct?: number;
  readonly shabM2?: number;
  readonly ratioShabSdp?: number;
  readonly nombreLogements?: number;
  readonly surfaceMoyenneLogementM2?: number;
  /** Logements sociaux vendus en bloc à un bailleur (prix HT plafonné). */
  readonly lls?: { readonly partPct?: number; readonly nombre?: number; readonly prixEurM2Ht?: number; readonly tvaPct?: number };
  readonly foncierEur: number | null;
  readonly regimeAcquisition?: 'promoteur' | 'droit_commun';
  readonly coutTravauxEurM2Sdp?: number;
  readonly travauxEur?: number;
  /** C2-BIM : travaux par corps d'état tirés de la DPGF de la maquette (src/lib/bim/dpgfVersBilan.ts) — prioritaire. */
  readonly travauxParLot?: { readonly lots: readonly LotTravaux[]; readonly source: string };
  /**
   * CHIFFRAGE-2 — poste direct « Stationnements » (forfait € HT, ex. places en sous-sol × coût par place). Absent :
   * entrées du moteur STRICTEMENT identiques à avant (aucune clé ajoutée).
   */
  readonly stationnementsEur?: number;
  readonly taxeAmenagement?: { readonly tauxCommunalPct?: number; readonly tauxDepartementalPct?: number; readonly ileDeFrance?: boolean };
  readonly taux?: { readonly moePct?: number; readonly assuranceDoPct?: number; readonly aleasPct?: number; readonly commercialisationPctCa?: number };
  readonly fondsPropresEur?: number;
  readonly margeCiblePct?: number;
  /**
   * BILAN-DUREES-1 — durées des phases, en mois, SEULEMENT si l'utilisateur les a dites (sinon les défauts du moteur,
   * `defauts.ts`, s'appliquent comme avant). Absent : entrées du moteur STRICTEMENT identiques à avant.
   */
  readonly planning?: {
    readonly dureeAcquisitionMois?: number;
    readonly dureePermisMois?: number;
    readonly dureePurgeMois?: number;
    readonly dureeTravauxMois?: number;
    readonly dureeCommercialisationMois?: number;
  };
  /**
   * BILAN-DUREES-1 — début de la commercialisation : « permis » = à l'obtention du permis (fin de l'acquisition + du
   * permis) ; absent = règle du moteur d'avant (mois 0, dès la promesse).
   */
  readonly debutCommercialisation?: 'permis';
  /** BILAN-DUREES-1 — mois 0 de l'échéancier (AAAA-MM), pour dater le calendrier. Absent : calendrier en mois. */
  readonly debut?: string;
  /** BILAN-DUREES-1 — taux annuel du crédit (%), si l'utilisateur le donne. Absent : défaut du moteur. */
  readonly tauxCreditPct?: number;
  /** Provenance des valeurs fournies (défaut : « utilisateur ») — ex. { coutTravauxEurM2Sdp: 'outil' }. */
  readonly provenances?: Partial<Record<string, ProvenanceProgramme>>;
  /** Libellé de la source d'une valeur venue d'un outil ou d'une étude (ex. « get_couts_construction, barème Mimmoza »). */
  readonly sources?: Partial<Record<string, string>>;
  /** BANQUE-MOTEUR-1 : GFA, commission d'engagement, plafond du crédit, frais bancaires, frais de structure SAISIS.
   *  Absents (défaut) : 0 € comme avant, signalés dans `postes_a_chiffrer`. */
  readonly postesBancaires?: PostesBancairesSaisis;
  /** BANQUE-MOTEUR-1 : appels de fonds VEFA. Absent (défaut) : mode « avancement » plafonné à 95 %, comme avant. */
  readonly appelsFondsVefa?: DemandeAppelsFondsVefa;
}

export interface ProgrammeCalcule {
  readonly sdp_m2: number;
  readonly ratio_shab_sdp: number;
  readonly shab_m2: number;
  readonly logements: number;
  readonly surface_moyenne_logement_m2: number;
  readonly logements_lls: number;
  readonly shab_lls_m2: number;
  readonly logements_libres: number;
  readonly shab_libre_m2: number;
}

const fini = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
/** Arrondi à l'euro, demi-euro éloigné de zéro (même sens que arrondi2 du moteur). */
export const euro = (v: number): number => { const r = Math.sign(v) * Math.round(Math.abs(v) + 1e-9); return r === 0 ? 0 : r; };
/** Pourcentage à une décimale, demi éloigné de zéro. */
export const pct1 = (v: number): number => { const r = Math.sign(v) * Math.round(Math.abs(v) * 10 + 1e-9) / 10; return r === 0 ? 0 : r; };
const arr2 = (v: number): number => Math.sign(v) * Math.round((Math.abs(v) + Number.EPSILON) * 100) / 100;
/** « 1 604 167 € », « -11 683 € » ; « 16,1 % ». */
export const enEuros = (n: number, suffixe = '€'): string => `${n < 0 ? '-' : ''}${String(Math.abs(euro(n))).replace(/\B(?=(\d{3})+(?!\d))/g, ' ')} ${suffixe}`;
export const enPct = (n: number): string => `${String(pct1(n)).replace('.', ',')} %`;
/** 297.5 → « 297,5 » ; 5500 → « 5 500 ». */
const nombreFr = (n: number): string => { const [e, d] = String(n).split('.'); return `${e.replace(/\B(?=(\d{3})+(?!\d))/g, ' ')}${d ? `,${d}` : ''}`; };

/** BILAN-DUREES-1 — libellés des durées de phase (clés de `EntreesPlanning`). */
export const LIBELLES_DUREES = [
  ['dureeAcquisitionMois', 'Durée de la promesse jusqu’au dépôt du permis (acquisition)'],
  ['dureePermisMois', 'Durée d’obtention du permis de construire'],
  ['dureePurgeMois', 'Délai de purge des recours et du retrait'],
  ['dureeTravauxMois', 'Durée des travaux'],
  ['dureeCommercialisationMois', 'Durée de commercialisation'],
] as const;

const DEPARTEMENTS_IDF = new Set(['75', '77', '78', '91', '92', '93', '94', '95']);
/** Île-de-France d'après le code INSEE de la commune (null si illisible). Pure. */
export function estIleDeFrance(insee: string | null | undefined): boolean | null {
  if (typeof insee !== 'string' || !/^[0-9][0-9AB][0-9]{3}$/.test(insee)) return null;
  return DEPARTEMENTS_IDF.has(insee.slice(0, 2));
}

export interface EntreesResolues {
  readonly entrees: EntreesBilan;
  readonly hypotheses: HypotheseProgramme[];
  readonly programme: ProgrammeCalcule;
  readonly avertissements: string[];
  readonly manques: string[];
  /** Base du prix confirmée par l'utilisateur ? (sinon la question TTC/HT est posée). */
  readonly baseConfirmee: boolean;
  /** LLS demandés sans prix : bilan bloqué. */
  readonly llsSansPrix: boolean;
  /** BANQUE-MOTEUR-1 : mode d'appels de fonds VEFA résolu. */
  readonly jalonsVefa: JalonsVefaResolus;
}

/**
 * Traduit un programme (ce que l'utilisateur a dit + défauts documentés) en entrées du moteur unique. Pure.
 * `prixLlsForce` : prix HT/m² des LLS imposé (recherche du prix d'équilibre quand il manque).
 */
export function entreesDepuisProgramme(p: EntreesProgramme, prixLlsForce?: number): EntreesResolues {
  const hyps: HypotheseProgramme[] = [];
  const avertissements: string[] = [];
  const manques: string[] = [];
  const prov = (cle: string): ProvenanceProgramme => p.provenances?.[cle] ?? 'utilisateur';
  const src = (cle: string): string => p.sources?.[cle] ?? (prov(cle) === 'utilisateur' ? 'donnée de l’utilisateur' : prov(cle));
  const fournie = (cle: string, libelle: string, valeur: number | string, unite: string) => hyps.push({ cle, libelle, valeur, unite, provenance: prov(cle), source: src(cle) });
  const defaut = (cle: keyof typeof DEFAUTS_PROGRAMME, valeur?: number | string) => {
    const d: DefautProgramme = DEFAUTS_PROGRAMME[cle];
    hyps.push({ cle, libelle: d.libelle, valeur: valeur ?? d.valeur, unite: d.unite, provenance: 'defaut', source: `${d.h ? '[H] ' : ''}${d.source}` });
    return (valeur ?? d.valeur);
  };

  // ── Programme : SDP → SHAB → logements → LLS ──
  const sdp = p.sdpM2;
  fournie('sdpM2', 'Surface de plancher (SDP)', sdp, 'm²');
  let ratio: number;
  let shab: number;
  if (fini(p.shabM2) && p.shabM2 > 0) {
    shab = p.shabM2; ratio = shab / sdp;
    fournie('shabM2', 'Surface habitable vendue (SHAB)', shab, 'm²');
  } else {
    ratio = fini(p.ratioShabSdp) && p.ratioShabSdp > 0 && p.ratioShabSdp <= 1 ? p.ratioShabSdp : NaN;
    if (Number.isNaN(ratio)) ratio = defaut('ratioShabSdp') as number;
    else fournie('ratioShabSdp', 'Ratio SHAB / SDP', ratio, '×');
    shab = arr2(sdp * ratio);
  }
  if (ratio > 0.95) avertissements.push(`Ratio SHAB/SDP de ${nombreFr(arr2(ratio))} : supérieur à la fourchette du collectif (0,85–0,92) — vérifier que la surface donnée est bien la SHAB`);
  const moyenne = fini(p.surfaceMoyenneLogementM2) && p.surfaceMoyenneLogementM2 > 0 ? p.surfaceMoyenneLogementM2 : null;
  let logements: number;
  let surfaceMoyenne: number;
  if (fini(p.nombreLogements) && p.nombreLogements >= 1) {
    logements = Math.round(p.nombreLogements);
    fournie('nombreLogements', 'Nombre de logements', logements, 'logements');
    surfaceMoyenne = arr2(shab / logements);
    if (surfaceMoyenne < 30 || surfaceMoyenne > 130) {
      avertissements.push(`Programme incohérent : ${logements} logements sur ${nombreFr(shab)} m² de SHAB = ${nombreFr(surfaceMoyenne)} m² par logement en moyenne (hors de 30 à 130 m²) — typologie, nombre de logements ou SDP à vérifier`);
    }
  } else {
    surfaceMoyenne = moyenne ?? (defaut('surfaceMoyenneLogementM2') as number);
    if (moyenne !== null) fournie('surfaceMoyenneLogementM2', 'Surface moyenne d’un logement', moyenne, 'm² SHAB');
    logements = logementsParSurfaceMoyenne(shab, surfaceMoyenne);
  }
  // LLS : nombre donné, ou part × logements arrondie au supérieur (une servitude de mixité est un minimum).
  let nbLls = 0;
  const lls = p.lls ?? {};
  if (fini(lls.nombre) && lls.nombre > 0) { nbLls = Math.min(logements, Math.round(lls.nombre)); fournie('lls.nombre', 'Logements sociaux (LLS)', nbLls, 'logements'); }
  else if (fini(lls.partPct) && lls.partPct > 0) {
    nbLls = Math.min(logements, Math.ceil(logements * lls.partPct / 100 - 1e-9));
    fournie('lls.partPct', 'Part de logements sociaux', lls.partPct, '%');
  }
  const shabLls = logements > 0 ? arr2(shab * nbLls / logements) : 0;
  const shabLibre = arr2(shab - shabLls);
  const programme: ProgrammeCalcule = {
    sdp_m2: sdp, ratio_shab_sdp: arr2(ratio), shab_m2: shab, logements, surface_moyenne_logement_m2: surfaceMoyenne,
    logements_lls: nbLls, shab_lls_m2: shabLls, logements_libres: logements - nbLls, shab_libre_m2: shabLibre,
  };

  // ── Recettes ──
  const recettes: RecetteLot[] = [];
  let baseConfirmee = true;
  if (shabLibre > 0) {
    if (!fini(p.prixVenteEurM2) || p.prixVenteEurM2 <= 0) manques.push('Prix de vente au m² des logements libres');
    else {
      fournie('prixVenteEurM2', 'Prix de vente des logements libres', p.prixVenteEurM2, '€/m² SHAB');
      let base: 'TTC' | 'HT';
      if (p.basePrixVente === 'TTC' || p.basePrixVente === 'HT') { base = p.basePrixVente; fournie('basePrixVente', 'Base du prix de vente', base, ''); }
      else { base = defaut('basePrixVente') as 'TTC'; baseConfirmee = false; }
      const tva = fini(p.tvaVentePct) && p.tvaVentePct >= 0 ? p.tvaVentePct : null;
      const tvaRetenue = tva ?? (defaut('tvaVentePct') as number);
      if (tva !== null) fournie('tvaVentePct', 'TVA sur les ventes (logements libres)', tva, '%');
      recettes.push({ type: 'libre', libelle: 'Logements libres', surfaceM2: shabLibre, prixEurM2: p.prixVenteEurM2, basePrix: base, tvaPct: tvaRetenue, nbLots: logements - nbLls });
    }
  }
  let llsSansPrix = false;
  if (nbLls > 0) {
    const prixLls = fini(prixLlsForce) ? prixLlsForce : fini(lls.prixEurM2Ht) && lls.prixEurM2Ht > 0 ? lls.prixEurM2Ht : null;
    if (prixLls === null) { llsSansPrix = true; manques.push('Prix de vente HT au m² des logements sociaux (vente en bloc au bailleur)'); }
    else {
      if (!fini(prixLlsForce)) fournie('lls.prixEurM2Ht', 'Prix de vente HT des logements sociaux (bloc bailleur)', prixLls, '€/m² SHAB HT');
      const tvaLls = fini(lls.tvaPct) && lls.tvaPct >= 0 ? lls.tvaPct : (defaut('tvaLlsPct') as number);
      if (fini(lls.tvaPct)) fournie('lls.tvaPct', 'TVA de la vente en bloc des logements sociaux', lls.tvaPct, '%');
      recettes.push({ type: 'social', libelle: 'Logements sociaux (vente en bloc)', surfaceM2: shabLls, prixEurM2: prixLls, basePrix: 'HT', tvaPct: tvaLls, nbLots: nbLls, encaissement: 'vefa' });
    }
  }

  // ── Foncier : prix + régime d'acquisition ──
  const foncier = fini(p.foncierEur) && p.foncierEur >= 0 ? p.foncierEur : null;
  if (foncier !== null) fournie('foncierEur', 'Prix d’acquisition du terrain', foncier, '€');
  const regime = p.regimeAcquisition === 'droit_commun' ? 'droit_commun' : 'promoteur';
  if (p.regimeAcquisition) fournie('regimeAcquisition', 'Régime d’acquisition', regime === 'promoteur' ? 'assujetti TVA avec engagement de construire' : 'droit commun', '');
  else hyps.push({ cle: 'regimeAcquisition', libelle: 'Régime d’acquisition', valeur: 'assujetti TVA avec engagement de construire', unite: '', provenance: 'defaut', source: '[H] régime habituel du promoteur (CGI art. 1594-0 G A) — à confirmer ; sinon droit commun' });
  const fraisNotaire = defaut('fraisNotairePct') as number;
  const droitFixe = regime === 'promoteur' ? (defaut('droitFixeEur') as number) : undefined;
  const droits = regime === 'droit_commun' ? (defaut('droitsDroitCommunPct') as number) : 0;

  // ── Travaux ──
  let base: EntreesBilan['construction']['base'];
  const lotsDpgf = (p.travauxParLot?.lots ?? []).filter((l) => fini(l.montantHT) && l.montantHT > 0);
  if (lotsDpgf.length) {
    base = { mode: 'lots', lots: lotsDpgf };
    hyps.push({ cle: 'travauxParLot', libelle: 'Travaux par corps d’état (DPGF)', valeur: euro(lotsDpgf.reduce((s, l) => s + l.montantHT, 0)), unite: '€ HT', provenance: prov('travauxParLot'), source: p.travauxParLot?.source || src('travauxParLot') });
    if ((fini(p.travauxEur) && p.travauxEur > 0) || (fini(p.coutTravauxEurM2Sdp) && p.coutTravauxEurM2Sdp > 0)) avertissements.push('Coût des travaux donné en plus de la DPGF : la DPGF fait foi, l’autre valeur n’est pas comptée');
  } else if (fini(p.travauxEur) && p.travauxEur > 0) { base = { mode: 'montant', montantHT: p.travauxEur, libelle: 'Travaux (montant)' }; fournie('travauxEur', 'Travaux (montant HT)', p.travauxEur, '€ HT'); }
  else if (fini(p.coutTravauxEurM2Sdp) && p.coutTravauxEurM2Sdp > 0) { base = { mode: 'ratio', coutEurM2Sdp: p.coutTravauxEurM2Sdp, coefficientRegional: 1 }; fournie('coutTravauxEurM2Sdp', 'Coût des travaux', p.coutTravauxEurM2Sdp, '€/m² SDP HT'); }
  else {
    base = { mode: 'ratio' };
    hyps.push({ cle: 'coutTravauxEurM2Sdp', libelle: 'Coût des travaux', valeur: 1850, unite: '€/m² SDP HT', provenance: 'defaut', source: '[H] défaut du moteur (promoteur/shared/constructionCostRefs.ts) — demander le coût ou le barème' });
  }
  // CHIFFRAGE-2 : stationnements (forfait) seulement s'ils sont fournis ; absents → aucune hypothèse ni clé ajoutée.
  const stationnements = fini(p.stationnementsEur) && p.stationnementsEur > 0 ? p.stationnementsEur : null;
  if (stationnements !== null) fournie('stationnementsEur', 'Stationnements (forfait)', stationnements, '€ HT');

  // ── Taxe d'aménagement et RAP ──
  const t = p.taxeAmenagement ?? {};
  const idf = t.ileDeFrance === true;
  const valeur = defaut(idf ? 'valeurTaIdfEurM2' : 'valeurTaHorsIdfEurM2') as number;
  const tc = fini(t.tauxCommunalPct) ? t.tauxCommunalPct : (defaut('tauxTaCommunalPct') as number);
  if (fini(t.tauxCommunalPct)) fournie('ta.tauxCommunalPct', 'Taux communal de la taxe d’aménagement', t.tauxCommunalPct, '%');
  const td = fini(t.tauxDepartementalPct) ? t.tauxDepartementalPct : (defaut('tauxTaDepartementalPct') as number);
  if (fini(t.tauxDepartementalPct)) fournie('ta.tauxDepartementalPct', 'Taux départemental de la taxe d’aménagement', t.tauxDepartementalPct, '%');
  const rap = defaut('tauxRapPct') as number;
  defaut('surfaceTaxable');
  // Abattement de 50 % : logements aidés (part LLS de la SDP).
  const sdpLls = shab > 0 ? arr2(sdp * shabLls / shab) : 0;

  // ── Taux proportionnels modifiables (sinon défauts de la page Bilan, documentés par le moteur) ──
  const tx = p.taux ?? {};
  for (const [k, lib] of [['moePct', 'MOE / architecte (% travaux)'], ['assuranceDoPct', 'Assurance dommages-ouvrage (% travaux)'], ['aleasPct', 'Aléas (% travaux)'], ['commercialisationPctCa', 'Commercialisation (% CA HT)']] as const) {
    if (fini(tx[k])) fournie(`taux.${k}`, lib, tx[k]!, '%');
  }
  if (fini(p.fondsPropresEur)) fournie('fondsPropresEur', 'Fonds propres', p.fondsPropresEur, '€');
  if (fini(p.margeCiblePct)) fournie('margeCiblePct', 'Marge cible', p.margeCiblePct, '% CA HT');
  // BILAN-DUREES-1 : durées et taux fournis seulement (aucune clé ajoutée sinon : entrées d'avant à l'identique).
  const planning: Record<string, number> = {};
  for (const [k, lib] of LIBELLES_DUREES) {
    const v = p.planning?.[k];
    if (fini(v) && v >= 0) { planning[k] = v; fournie(`planning.${k}`, lib, v, 'mois'); }
  }
  const planningMoteur: Record<string, number | string> = { ...planning };
  if (p.debutCommercialisation === 'permis') {
    const dAcq = planning.dureeAcquisitionMois ?? DEFAUTS.dureeAcquisitionMois.valeur;
    const dPermis = planning.dureePermisMois ?? DEFAUTS.dureePermisMois.valeur;
    planningMoteur.moisDebutCommercialisation = Math.round(dAcq + dPermis);
  }
  if (typeof p.debut === 'string' && /^\d{4}-(0[1-9]|1[0-2])$/.test(p.debut)) planningMoteur.debut = p.debut;
  const aPlanning = Object.keys(planningMoteur).length > 0;
  const aTaux = fini(p.tauxCreditPct) && p.tauxCreditPct >= 0;
  if (aTaux) fournie('tauxCreditPct', 'Taux annuel du crédit', p.tauxCreditPct!, '%/an');
  // BANQUE-REPRISE-1 : un seul objet `financement` — fonds propres et taux du crédit (main, même ordre des clés),
  // puis les postes bancaires saisis (BANQUE-MOTEUR-1).
  const financement: { -readonly [K in keyof EntreesFinancement]?: EntreesFinancement[K] } = {};
  if (fini(p.fondsPropresEur)) financement.fondsPropresEur = p.fondsPropresEur;
  if (aTaux) financement.tauxCreditPct = p.tauxCreditPct;

  // ── BANQUE-MOTEUR-1 : postes bancaires et de structure saisis (absents : rien n'est ajouté, 0 € comme avant) ──
  const pb = p.postesBancaires ?? {};
  for (const [k, cle, lib, unite] of [
    ['garantiePct', 'garantieFinanciereAchevementPctCaHt', 'Garantie financière d’achèvement', '% CA HT'],
    ['commissionEngagementPct', 'commissionEngagementPct', 'Commission d’engagement', '% du plafond du crédit'],
    ['plafondCreditEur', 'plafondCreditEur', 'Plafond du crédit', '€'],
    ['fraisBancairesEur', 'fraisBancairesEur', 'Frais bancaires', '€'],
    // BANQUE-GFA-CHAT-1 : GFA en montant forfaitaire (exclusive du % ; absente : rien ne change).
    ['garantieEur', 'garantieFinanciereAchevementEur', 'Garantie financière d’achèvement (montant)', '€'],
  ] as const) {
    const v = pb[cle];
    if (fini(v)) { financement[k] = v; fournie(`postesBancaires.${cle}`, lib, v, unite); }
  }
  const structure: { fraisStructureEur?: number; fraisStructurePctCa?: number } = {};
  if (fini(pb.fraisStructureEur)) { structure.fraisStructureEur = pb.fraisStructureEur; fournie('postesBancaires.fraisStructureEur', 'Frais de structure (forfait)', pb.fraisStructureEur, '€'); }
  if (fini(pb.fraisStructurePctCaHt)) { structure.fraisStructurePctCa = pb.fraisStructurePctCaHt; fournie('postesBancaires.fraisStructurePctCaHt', 'Frais de structure', pb.fraisStructurePctCaHt, '% CA HT'); }
  // ── BANQUE-MOTEUR-1 : appels de fonds VEFA (jalons seulement si demandés ET avancements connus) ──
  const jalonsVefa = resoudreJalonsVefa(p.appelsFondsVefa);
  if (jalonsVefa.provenance === 'utilisateur') {
    fournie('appelsFondsVefa.avancementFondationsPct', 'Achèvement des fondations', jalonsVefa.avancementFondationsPct!, '% de la durée des travaux');
    fournie('appelsFondsVefa.avancementHorsEauPct', 'Mise hors d’eau', jalonsVefa.avancementHorsEauPct!, '% de la durée des travaux');
  }

  const entrees: EntreesBilan = {
    titre: p.titre ?? 'Bilan promoteur',
    foncier: { prixEur: foncier, fraisAcquisitionPct: fraisNotaire, droitsPct: droits, ...(droitFixe !== undefined ? { droitFixeEur: droitFixe } : {}) },
    surfaces: { sdpM2: sdp, shabM2: shab },
    construction: { base, ...(fini(tx.aleasPct) ? { aleasPct: tx.aleasPct } : {}), ...(stationnements !== null ? { stationnementsEur: stationnements } : {}) },
    honoraires: { ...(fini(tx.moePct) ? { moePct: tx.moePct } : {}), ...(fini(tx.assuranceDoPct) ? { assuranceDoPct: tx.assuranceDoPct } : {}) },
    commercial: {
      ...(fini(tx.commercialisationPctCa) ? { commercialisationPctCa: tx.commercialisationPctCa } : {}),
      taxeAmenagement: { surfaceTaxableM2: sdp, surfaceAbattueM2: sdpLls, valeurForfaitaireEurM2: valeur, tauxCommunalPct: tc, tauxDepartementalPct: td, tauxRapPct: rap },
      ...structure,
    },
    recettes,
    ...(aPlanning ? { planning: planningMoteur } : {}),
    ...(Object.keys(financement).length ? { financement } : {}),
    ...(fini(p.margeCiblePct) ? { margeCiblePctCa: p.margeCiblePct } : {}),
    ...(jalonsVefa.jalonsMoteur ? { appelsFonds: { mode: 'jalons' as const, jalons: jalonsVefa.jalonsMoteur } } : {}),
  };
  return { entrees, hypotheses: hyps, programme, avertissements, manques, baseConfirmee, llsSansPrix, jalonsVefa };
}

/* ───────────────────────── Bilan arrondi (une seule fois, à l'euro) ───────────────────────── */

export interface PosteArrondi { readonly cle: string; readonly section: string; readonly label: string; readonly montant_eur: number; readonly formule: string }
export interface BilanArrondi {
  readonly postes: PosteArrondi[];
  readonly postes_a_zero: string[];
  readonly recettes: { readonly libelle: string; readonly tva_pct: number | null; readonly montant_ht_eur: number; readonly montant_ttc_eur: number | null; readonly formule: string }[];
  readonly ca_ht_eur: number;
  readonly ca_ttc_eur: number;
  readonly tva_collectee_eur: number;
  readonly cout_total_eur: number;
  readonly resultat_eur: number;
  readonly marge_sur_ca_pct: number;
  readonly totaux_sections_eur: Record<string, number>;
}

/** Arrondit chaque poste du moteur à l'euro ; totaux = somme des postes arrondis ; résultat = CA − coûts. Pure. */
export function arrondirBilan(r: ResultatBilanUnique): BilanArrondi {
  const postes: PosteArrondi[] = [];
  const zero: string[] = [];
  const sections: Record<string, number> = {};
  for (const l of r.couts) {
    const m = euro(l.montantHT.valeur);
    if (m === 0) { zero.push(l.libelle); continue; }
    postes.push({ cle: l.cle, section: l.section, label: l.libelle, montant_eur: m, formule: l.montantHT.formule });
    sections[l.section] = (sections[l.section] ?? 0) + m;
  }
  const recettes = r.recettes.map((x) => ({ libelle: x.libelle, tva_pct: x.tvaPct, montant_ht_eur: euro(x.montantHT.valeur), montant_ttc_eur: x.montantTTC ? euro(x.montantTTC.valeur) : null, formule: x.montantHT.formule }));
  const ca = recettes.reduce((s, x) => s + x.montant_ht_eur, 0);
  const caTtc = recettes.reduce((s, x) => s + (x.montant_ttc_eur ?? x.montant_ht_eur), 0);
  const cout = postes.reduce((s, x) => s + x.montant_eur, 0);
  const resultat = ca - cout;
  return {
    postes, postes_a_zero: zero, recettes, ca_ht_eur: ca, ca_ttc_eur: caTtc, tva_collectee_eur: caTtc - ca, cout_total_eur: cout, resultat_eur: resultat,
    marge_sur_ca_pct: ca > 0 ? pct1(resultat / ca * 100) : 0, totaux_sections_eur: sections,
  };
}

/* ───────────────────────── Bilan programme complet ───────────────────────── */

export interface ScenarioProgramme {
  readonly label: string;
  readonly recettes_eur: number;
  readonly cout_total_eur: number;
  readonly resultat_eur: number;
  readonly marge_sur_ca_pct: number;
  readonly ecart_resultat_base_eur: number;
  readonly travaux_eur: number;
  readonly honoraires_eur: number;
  readonly commercialisation_eur: number;
  readonly financier_eur: number;
  readonly cible_atteinte?: boolean;
}

export interface ResultatProgramme {
  readonly statut: 'ok' | 'incomplet' | 'bloquant';
  readonly manques: string[];
  readonly question_unique: string | null;
  readonly hypotheses: HypotheseProgramme[];
  readonly programme: ProgrammeCalcule;
  readonly avertissements: string[];
  readonly bilan?: BilanArrondi;
  readonly seuil?: { readonly ca_ht_eur: number; readonly prix_equilibre_m2_shab_ht_eur: number; readonly prix_equilibre_libre_m2_ttc_eur: number | null };
  readonly scenarios?: ScenarioProgramme[];
  readonly bloquant_lls?: {
    readonly logements_lls: number; readonly shab_lls_m2: number; readonly sdp_lls_m2: number;
    readonly prix_lls_equilibre_m2_ht_eur: number | null; readonly prix_lls_marge_cible_m2_ht_eur: number | null; readonly marge_cible_pct: number;
    readonly explication: string;
  };
  readonly reserves: string[];
  readonly a_citer: Record<string, string>;
  readonly moteur_statut?: ResultatBilanUnique['statut'];
  /** Défauts documentés du moteur (page Bilan promoteur) appliqués aux postes non fournis, marqués [H]. */
  readonly hypotheses_moteur_par_defaut?: { readonly libelle: string; readonly valeur: number | string | null; readonly unite: string; readonly source: string }[];
  /** BANQUE-MOTEUR-1 : indicateurs de trésorerie du scénario de base (compacts). */
  readonly tresorerie?: TresorerieCompacte;
  /** BANQUE-MOTEUR-1 : détail mensuel (réservé à l'affichage), seulement avec `{ tresorerieMensuelle: true }`. */
  readonly tresorerie_mensuelle?: TresorerieMensuelle;
  /** BANQUE-MOTEUR-1 : GFA, commission d'engagement, frais bancaires, frais de structure à 0 € sans saisie. */
  readonly postes_a_chiffrer?: PosteAChiffrer[];
  /** BANQUE-MOTEUR-1 : mode des appels de fonds VEFA et contrôle des plafonds de l'art. R261-14 du CCH. */
  readonly appels_fonds_vefa?: AppelsFondsVefaSortie;
}

/** BANQUE-MOTEUR-1 : options de sortie (défaut : aucune, sortie sans détail mensuel). */
export interface OptionsBilanProgramme { readonly tresorerieMensuelle?: boolean }

export const LIBELLES_SCENARIOS = ['Base', 'Ventes −5 %', 'Travaux +10 % (honoraires, DO, aléas recalculés)', 'Ventes −5 % et travaux +10 %'] as const;
const AJUSTEMENTS: readonly Ajustements[] = [{}, { prix: 0.95 }, { couts: 1.1 }, { prix: 0.95, couts: 1.1 }];

/** Prix HT/m² des LLS tel que la marge nette (arrondie) atteigne `margePct` du CA, par dichotomie sur le moteur. Pure. */
function prixLlsPourMarge(p: EntreesProgramme, margePct: number): number | null {
  const marge = (prix: number) => {
    const b = arrondirBilan(calculerBilanUnique(entreesDepuisProgramme(p, prix).entrees));
    return b.resultat_eur - b.ca_ht_eur * margePct / 100;
  };
  let lo = 0, hi = 50_000;
  if (marge(hi) < 0) return null;
  if (marge(lo) >= 0) return 0;
  for (let i = 0; i < 60 && hi - lo > 0.005; i++) { const mid = (lo + hi) / 2; if (marge(mid) >= 0) hi = mid; else lo = mid; }
  // Arrondi à l'EURO supérieur : le prix affiché atteint bien la marge visée (même valeur dans data et a_citer).
  return Math.ceil(hi - 1e-9);
}

const RESERVE_STRUCTURE = 'Résultat avant impôt sur les sociétés, frais de structure non comptés.';
const RESERVES_FIXES = [
  'TVA : vente d’un immeuble neuf taxée sur le PRIX TOTAL (BOI-TVA-IMM-10-20-10) ; la TVA sur marge ne vise que les terrains à bâtir et les immeubles de plus de 5 ans. Le prix du terrain est compté sans TVA (vendeur non assujetti) : si le vendeur est assujetti (TVA sur le prix total ou sur la marge), saisir le prix HT ; la TVA éventuellement récupérable et son préfinancement ne sont pas modélisés.',
  RESERVE_STRUCTURE,
  'Sensibilités : le moteur est rejoué pour chaque scénario ; commercialisation (% du CA), MOE, BET, DO, VRD et aléas (% des travaux) et intérêts sont recalculés.',
];

/** Bilan promoteur complet d'un programme, par le moteur unique. Pure. */
export function bilanProgramme(p: EntreesProgramme, options: OptionsBilanProgramme = {}): ResultatProgramme {
  const base = entreesDepuisProgramme(p);
  const reserves = [...base.avertissements];
  const marge = fini(p.margeCiblePct) ? p.margeCiblePct : 18;
  // LLS sans prix : BLOQUANT, avec le calcul exact du prix d'équilibre et du prix à la marge cible.
  if (base.llsSansPrix && base.manques.length === 1) {
    const sdpLls = base.programme.shab_m2 > 0 ? arr2(base.programme.sdp_m2 * base.programme.shab_lls_m2 / base.programme.shab_m2) : 0;
    const eq = prixLlsPourMarge(p, 0);
    const cible = prixLlsPourMarge(p, marge);
    const nb = base.programme.logements_lls;
    const a_citer: Record<string, string> = {
      logements: `${base.programme.logements}`, logements_lls: `${nb}`, shab_lls_m2: `${nombreFr(base.programme.shab_lls_m2)} m²`,
      ...(eq !== null ? { prix_lls_equilibre_m2_ht_eur: enEuros(eq, '€/m² HT') } : {}),
      ...(cible !== null ? { prix_lls_marge_cible_m2_ht_eur: enEuros(cible, '€/m² HT') } : {}),
    };
    return {
      statut: 'bloquant', manques: base.manques, hypotheses: base.hypotheses, programme: base.programme, avertissements: base.avertissements,
      question_unique: `Quel prix HT au m² le bailleur social paiera-t-il pour les ${nb} logements sociaux (${nombreFr(base.programme.shab_lls_m2)} m² SHAB) ?`,
      bloquant_lls: {
        logements_lls: nb, shab_lls_m2: base.programme.shab_lls_m2, sdp_lls_m2: sdpLls, prix_lls_equilibre_m2_ht_eur: eq, prix_lls_marge_cible_m2_ht_eur: cible, marge_cible_pct: marge,
        explication: `Sans prix de vente des logements sociaux, le bilan n’est pas calculable. Calcul exact du moteur : prix HT au m² SHAB des LLS pour un résultat nul${eq !== null ? ` = ${enEuros(eq, '€/m²')}` : ' : introuvable (déficit même à 50 000 €/m²)'} ; pour ${nombreFr(marge)} % de marge sur CA${cible !== null ? ` = ${enEuros(cible, '€/m²')}` : ' : introuvable'}. À comparer au prix plafond du bailleur.`,
      },
      reserves: [...reserves, ...RESERVES_FIXES], a_citer,
    };
  }
  if (base.manques.length) {
    return {
      statut: 'incomplet', manques: base.manques, hypotheses: base.hypotheses, programme: base.programme, avertissements: base.avertissements,
      question_unique: base.manques[0].startsWith('Prix de vente au m²') ? 'À quel prix de vente au m² (TTC) partez-vous pour les logements libres ?' : `Pouvez-vous préciser : ${base.manques[0].toLowerCase()} ?`,
      reserves: [...reserves, ...RESERVES_FIXES], a_citer: {},
    };
  }
  // BANQUE-MOTEUR-1 : le détail par nature (option du moteur) ne change aucun montant ; demandé pour la base seulement.
  const resultats = AJUSTEMENTS.map((aj, i) => calculerBilanUnique(base.entrees, aj, i === 0 && options.tresorerieMensuelle ? { detailDecaissements: true } : {}));
  const r0 = resultats[0];
  const b0 = arrondirBilan(r0);
  const sec = (b: BilanArrondi, s: string) => b.totaux_sections_eur[s] ?? 0;
  const parCle = (b: BilanArrondi, prefixes: string[]) => b.postes.filter((x) => prefixes.some((pre) => x.cle.startsWith(pre))).reduce((s, x) => s + x.montant_eur, 0);
  const scenarios: ScenarioProgramme[] = resultats.map((r, i) => {
    const b = i === 0 ? b0 : arrondirBilan(r);
    return {
      label: LIBELLES_SCENARIOS[i], recettes_eur: b.ca_ht_eur, cout_total_eur: b.cout_total_eur, resultat_eur: b.resultat_eur, marge_sur_ca_pct: b.marge_sur_ca_pct,
      ecart_resultat_base_eur: b.resultat_eur - b0.resultat_eur,
      travaux_eur: sec(b, 'travaux'), honoraires_eur: sec(b, 'honoraires'), commercialisation_eur: parCle(b, ['commercial.pct']), financier_eur: sec(b, 'financier'),
      ...(fini(p.margeCiblePct) ? { cible_atteinte: b.marge_sur_ca_pct >= p.margeCiblePct } : {}),
    };
  });
  // Seuil (moteur : coûts fixes / (1 − part proportionnelle au CA), à frais financiers constants).
  const seuilCa = euro(r0.indicateurs.seuilRentabiliteCA.valeur);
  const prog = base.programme;
  const caLls = b0.recettes.filter((x) => x.libelle.startsWith('Logements sociaux')).reduce((s, x) => s + x.montant_ht_eur, 0);
  const lot = base.entrees.recettes.find((x) => x.type === 'libre');
  const tvaLibre = lot?.tvaPct ?? 20;
  const prixEqLibreTtc = prog.shab_libre_m2 > 0 && lot ? euro((seuilCa - caLls) / prog.shab_libre_m2 * (lot.basePrix === 'HT' ? 1 : 1 + tvaLibre / 100)) : null;
  const seuil = { ca_ht_eur: seuilCa, prix_equilibre_m2_shab_ht_eur: prog.shab_m2 > 0 ? euro(seuilCa / prog.shab_m2) : 0, prix_equilibre_libre_m2_ttc_eur: prixEqLibreTtc };

  const a_citer: Record<string, string> = {
    sdp_m2: `${nombreFr(prog.sdp_m2)} m²`, shab_m2: `${nombreFr(prog.shab_m2)} m²`, ratio_shab_sdp: nombreFr(prog.ratio_shab_sdp), logements: `${prog.logements}`,
    ...(prog.logements_lls ? { logements_lls: `${prog.logements_lls}` } : {}),
    ca_ttc_eur: enEuros(b0.ca_ttc_eur), tva_collectee_eur: enEuros(b0.tva_collectee_eur), ca_ht_eur: enEuros(b0.ca_ht_eur),
    cout_total_eur: enEuros(b0.cout_total_eur), resultat_eur: enEuros(b0.resultat_eur), marge_sur_ca_pct: enPct(b0.marge_sur_ca_pct),
    seuil_ca_ht_eur: enEuros(seuil.ca_ht_eur), prix_equilibre_m2_shab_ht_eur: enEuros(seuil.prix_equilibre_m2_shab_ht_eur, '€/m²'),
    ...(prixEqLibreTtc !== null ? { prix_equilibre_libre_m2_eur: enEuros(prixEqLibreTtc, `€/m² ${lot?.basePrix === 'HT' ? 'HT' : 'TTC'}`) } : {}),
  };
  for (const x of b0.postes) a_citer[`poste.${x.cle}`] = enEuros(x.montant_eur);
  for (const [s, v] of Object.entries(b0.totaux_sections_eur)) a_citer[`total.${s}`] = enEuros(v);
  scenarios.forEach((s, i) => { a_citer[`scenario.${i}.resultat_eur`] = enEuros(s.resultat_eur); a_citer[`scenario.${i}.marge_sur_ca_pct`] = enPct(s.marge_sur_ca_pct); });

  const structureSaisie = fini(p.postesBancaires?.fraisStructureEur) || fini(p.postesBancaires?.fraisStructurePctCaHt);
  const reservesFixes = structureSaisie ? RESERVES_FIXES.map((x) => (x === RESERVE_STRUCTURE ? 'Résultat avant impôt sur les sociétés, frais de structure comptés (saisis).' : x)) : RESERVES_FIXES;
  const zeros = b0.postes_a_zero.length ? [`Postes à 0 € faute de donnée (à compléter si besoin) : ${b0.postes_a_zero.join(', ')}.`] : [];
  // Avertissements du moteur repris sans leurs montants à décimales (le complément de fonds propres est reformulé).
  const avertMoteur = r0.avertissements.filter((x) => !/TRI sur fonds propres|Complément de fonds propres/.test(x)).slice(0, 4);
  if (!fini(p.fondsPropresEur)) avertMoteur.push('[H] Financement : aucun apport saisi — l’encours est porté par un crédit au taux du moteur (intérêts mois par mois sur l’encours) ; un déficit final est comblé par les fonds propres.');
  const defautsMoteur = r0.hypotheses.filter((x) => x.source === 'defaut' && !/^tva|plafondAvantLivraison|fraisStructure|coefficientRegional/.test(x.cle) && x.valeur !== 0)
    .map((x) => ({ libelle: x.libelle, valeur: x.valeur, unite: x.unite, source: `[H] défaut du moteur (${x.origine})` }));
  return {
    statut: 'ok', manques: [], hypotheses: base.hypotheses, programme: prog, avertissements: base.avertissements,
    question_unique: base.baseConfirmee ? null
      : `Le prix de ${nombreFr(p.prixVenteEurM2 ?? 0)} €/m² est-il TTC (TVA ${nombreFr(tvaLibre)} %, retenu ici) ou HT ?`,
    bilan: b0, seuil, scenarios, hypotheses_moteur_par_defaut: defautsMoteur, reserves: [...reserves, ...avertMoteur, ...zeros, ...reservesFixes], a_citer, moteur_statut: r0.statut,
    // BANQUE-MOTEUR-1 (champs ajoutés ; aucun montant existant ne change)
    tresorerie: tresorerieCompacte(r0, b0.totaux_sections_eur.financier ?? 0, !!options.tresorerieMensuelle),
    ...(options.tresorerieMensuelle ? { tresorerie_mensuelle: tresorerieMensuelle(r0) } : {}),
    postes_a_chiffrer: postesAChiffrer(r0, p.postesBancaires),
    appels_fonds_vefa: controleAppelsFondsVefa(r0, base.jalonsVefa),
  };
}
