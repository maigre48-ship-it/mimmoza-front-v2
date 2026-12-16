// supabase/functions/_shared/finance/bilan/tresorerieProgramme.ts
// =============================================================================
// BANQUE-MOTEUR-1 (08/12/2026) — compléments ADDITIFS du bilan « programme » pour le dossier de financement :
//   1. trésorerie du moteur unique transmise par l'outil (indicateurs compacts pour le modèle ; détail mensuel,
//      décaissements par nature compris, réservé à l'affichage) ;
//   2. postes bancaires et de structure « à chiffrer » (GFA, commission d'engagement, frais bancaires, frais de
//      structure) : 0 € par défaut comme avant, SIGNALÉS quand ils valent 0 sans saisie — aucune valeur par défaut ;
//   3. appels de fonds VEFA par jalons (art. R261-14 du CCH), pilotables, désactivés par défaut, et contrôle des
//      plafonds légaux sur les encaissements calculés.
// Module PUR (aucun réseau, aucune horloge). Journal : docs/mon-petit-promoteur/BANQUE-MOTEUR-1-journal.md.
// =============================================================================

import type { MoisTresorerie, ResultatBilanUnique, ResultatTri } from './types.ts';

/** Arrondi à l'euro, demi-euro éloigné de zéro (même règle que `euro` de programme.ts). */
const euro = (v: number): number => { const r = Math.sign(v) * Math.round(Math.abs(v) + 1e-9); return r === 0 ? 0 : r; };
const pct1 = (v: number): number => { const r = Math.sign(v) * Math.round(Math.abs(v) * 10 + 1e-9) / 10; return r === 0 ? 0 : r; };
const fini = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

/* ───────────────────────── 3. VEFA : plafonds légaux et jalons ───────────────────────── */

/**
 * Plafonds CUMULÉS des paiements en VEFA (secteur protégé), art. R261-14 du code de la construction et de l'habitation :
 * « les paiements ou dépôts ne peuvent excéder au total : 35 % du prix à l'achèvement des fondations ; 70 % à la mise
 * hors d'eau ; 95 % à l'achèvement de l'immeuble. Le solde est payable lors de la mise du local à la disposition de
 * l'acquéreur ». Texte relu le 08/12/2026 dans la réponse ministérielle publiée au JO le 09/03/2021, p. 2082 (question
 * écrite n° 24934, XVe législature, assemblee-nationale.fr) et sur service-public.gouv.fr F39743 (vérifié le
 * 18/09/2026). Légifrance n'a pas répondu depuis l'environnement : à relire sur Légifrance.
 */
export const PLAFONDS_VEFA_R261_14 = Object.freeze({
  fondationsPct: 35,
  horsEauPct: 70,
  achevementPct: 95,
  reference: 'art. R261-14 du code de la construction et de l’habitation',
  source: 'R261-14 CCH, texte cité par la réponse ministérielle au JO du 09/03/2021 p. 2082 (QE n° 24934) et service-public.gouv.fr F39743 (vérifié le 18/09/2026) — à relire sur Légifrance',
});

/**
 * Avancement des travaux (en % de la DURÉE des travaux, courbe linéaire du bilan programme) auquel sont atteints
 * l'achèvement des fondations et la mise hors d'eau. AUCUNE source publique trouvée (service-public.gouv.fr, ADIL,
 * FPI) : valeurs À FIXER PAR ALBÉ. Tant qu'elles valent null, le mode « jalons » n'est disponible que si l'utilisateur
 * donne lui-même ces avancements (planning de son chantier) ; sinon le calcul reste au mode « avancement » (défaut).
 */
export const JALONS_VEFA_A_VALIDER: { readonly avancementFondationsPct: number | null; readonly avancementHorsEauPct: number | null; readonly source: string } = Object.freeze({
  avancementFondationsPct: null,
  avancementHorsEauPct: null,
  source: 'à fixer par Albé : aucune source publique trouvée le 08/12/2026 pour la part de la durée des travaux à l’achèvement des fondations et à la mise hors d’eau',
});

/** Demande d'appels de fonds VEFA du bilan programme (entrée ADDITIVE ; absente = mode « avancement », comme avant). */
export interface DemandeAppelsFondsVefa {
  readonly mode: 'avancement' | 'jalons';
  /** Avancement des travaux (% de la durée des travaux) à l'achèvement des fondations, donné par l'utilisateur. */
  readonly avancementFondationsPct?: number;
  /** Avancement des travaux (% de la durée des travaux) à la mise hors d'eau, donné par l'utilisateur. */
  readonly avancementHorsEauPct?: number;
}

export interface JalonsVefaResolus {
  /** Mode demandé (absent : « avancement »). */
  readonly modeDemande: 'avancement' | 'jalons';
  /** Mode réellement calculé. */
  readonly mode: 'avancement' | 'jalons';
  readonly avancementFondationsPct: number | null;
  readonly avancementHorsEauPct: number | null;
  /** Provenance des avancements : 'utilisateur', 'reglage' (JALONS_VEFA_A_VALIDER) ou null. */
  readonly provenance: 'utilisateur' | 'reglage' | null;
  /** Jalons passés au moteur (mode « jalons » seulement). */
  readonly jalonsMoteur: readonly { readonly avancement: number; readonly cumulPct: number }[] | null;
  /** Motif quand le mode « jalons » est demandé mais indisponible, ou avancements incohérents. */
  readonly motif: string | null;
}

/** Résout le mode d'appels de fonds VEFA. Pure. */
export function resoudreJalonsVefa(d: DemandeAppelsFondsVefa | undefined): JalonsVefaResolus {
  const modeDemande = d?.mode === 'jalons' ? 'jalons' : 'avancement';
  const utilF = fini(d?.avancementFondationsPct) ? d!.avancementFondationsPct! : null;
  const utilH = fini(d?.avancementHorsEauPct) ? d!.avancementHorsEauPct! : null;
  const parUtilisateur = utilF !== null && utilH !== null;
  const f = parUtilisateur ? utilF : JALONS_VEFA_A_VALIDER.avancementFondationsPct;
  const h = parUtilisateur ? utilH : JALONS_VEFA_A_VALIDER.avancementHorsEauPct;
  const provenance = parUtilisateur ? 'utilisateur' as const : f !== null && h !== null ? 'reglage' as const : null;
  let motif: string | null = null;
  if (f === null || h === null) {
    motif = 'avancements des travaux à l’achèvement des fondations et à la mise hors d’eau non fixés (JALONS_VEFA_A_VALIDER, à fixer par Albé, ou planning du chantier à donner)';
  } else if (!(f > 0 && f < h && h < 100)) {
    motif = `avancements incohérents (fondations ${f} %, hors d’eau ${h} % de la durée des travaux : attendu 0 < fondations < hors d’eau < 100)`;
  }
  const ok = motif === null && f !== null && h !== null;
  const jalons = ok && modeDemande === 'jalons'
    ? [
      { avancement: f / 100, cumulPct: PLAFONDS_VEFA_R261_14.fondationsPct },
      { avancement: h / 100, cumulPct: PLAFONDS_VEFA_R261_14.horsEauPct },
      { avancement: 1, cumulPct: PLAFONDS_VEFA_R261_14.achevementPct },
    ]
    : null;
  return {
    modeDemande, mode: jalons ? 'jalons' : 'avancement',
    avancementFondationsPct: ok ? f : null, avancementHorsEauPct: ok ? h : null, provenance: ok ? provenance : null,
    jalonsMoteur: jalons, motif: modeDemande === 'jalons' || (utilF !== null || utilH !== null) ? motif : null,
  };
}

export interface ControlePlafondVefa {
  readonly jalon: 'fondations' | 'hors_eau' | 'achevement';
  /** Plafond cumulé de l'art. R261-14, en % du prix. */
  readonly plafond_pct: number;
  /** Part du prix des lots vendus encaissée, au plus haut sur la période où ce plafond s'applique (en %) ; null si non vérifiable. */
  readonly part_max_pct: number | null;
  /** true / false ; null = non vérifiable (jalons du chantier non fixés). */
  readonly tenu: boolean | null;
}

/** Sortie COMPACTE (lue par le modèle). */
export interface AppelsFondsVefaSortie {
  readonly mode: 'avancement' | 'jalons';
  /** Présent seulement si le mode « jalons » a été demandé sans pouvoir être calculé, ou avancements incohérents. */
  readonly jalons_indisponibles?: string;
  /** Avancements (% de la durée des travaux) des jalons fondations / hors d'eau, s'ils sont connus. */
  readonly jalons_pct_duree_travaux?: { readonly fondations: number; readonly hors_eau: number; readonly provenance: 'utilisateur' | 'reglage' };
  readonly controles: readonly ControlePlafondVefa[];
  /** Part appelée avant l'achèvement des fondations (le texte ne fixe pas de pourcentage avant ce jalon), si jalons connus. */
  readonly part_avant_fondations_max_pct?: number;
  readonly plafonds_tenus: boolean | null;
  readonly reference: string;
}

/**
 * Contrôle des plafonds de l'art. R261-14 sur les encaissements MENSUELS calculés par le moteur : part encaissée du prix
 * des lots vendus = Σ encaissements / (CA HT × ventes cumulées), mois par mois avant la livraison. Vaut pour le bilan
 * programme (tous les lots en VEFA, même rythme de vente). Pure.
 */
export function controleAppelsFondsVefa(r: ResultatBilanUnique, j: JalonsVefaResolus): AppelsFondsVefaSortie {
  const mois = r.tresorerie;
  const ca = r.indicateurs.caHT.valeur;
  const finTrav = mois.findIndex((m) => m.avancementTravauxPct >= 100);
  const livraison = finTrav >= 0 ? finTrav + 1 : mois.length;
  const f = j.avancementFondationsPct, h = j.avancementHorsEauPct;
  let cumul = 0;
  const maxi = { avant: null as number | null, f: null as number | null, h: null as number | null, a: null as number | null };
  const plus = (k: keyof typeof maxi, v: number) => { maxi[k] = maxi[k] === null ? v : Math.max(maxi[k]!, v); };
  for (let t = 0; t < livraison && t < mois.length; t++) {
    cumul += mois[t].encaissements;
    const vendu = ca * mois[t].ventesCumuleesPct / 100;
    if (vendu <= 0) continue;
    const part = cumul / vendu * 100;
    plus('a', part);
    const av = mois[t].avancementTravauxPct;
    if (f !== null && h !== null) {
      if (av + 1e-9 < f) plus('avant', part);
      else if (av + 1e-9 < h) plus('f', part);
      else if (av < 100) plus('h', part);
    }
  }
  const P = PLAFONDS_VEFA_R261_14;
  const tol = 0.05;
  const jalonsConnus = f !== null && h !== null;
  const ctrl = (jalon: ControlePlafondVefa['jalon'], plafond: number, v: number | null, verifiable: boolean): ControlePlafondVefa => ({
    jalon, plafond_pct: plafond, part_max_pct: verifiable && v !== null ? pct1(v) : null,
    tenu: verifiable ? (v === null ? true : v <= plafond + tol) : null,
  });
  // fondations : mois de [fondations, hors d'eau[ ; hors d'eau : [hors d'eau, achèvement[ ; achèvement : tous les mois avant la livraison.
  const controles = [
    ctrl('fondations', P.fondationsPct, maxi.f, jalonsConnus),
    ctrl('hors_eau', P.horsEauPct, maxi.h, jalonsConnus),
    ctrl('achevement', P.achevementPct, maxi.a, true),
  ];
  const tenus = controles.map((c) => c.tenu);
  return {
    mode: j.mode,
    ...(j.motif ? { jalons_indisponibles: j.motif } : {}),
    ...(jalonsConnus ? { jalons_pct_duree_travaux: { fondations: f!, hors_eau: h!, provenance: j.provenance! } } : {}),
    controles,
    ...(jalonsConnus && maxi.avant !== null ? { part_avant_fondations_max_pct: pct1(maxi.avant) } : {}),
    plafonds_tenus: tenus.includes(false) ? false : tenus.includes(null) ? null : true,
    reference: jalonsConnus ? P.reference : `${P.reference} ; plafonds 35 % et 70 % non vérifiables (jalons fondations et hors d’eau non fixés)`,
  };
}

/* ───────────────────────── 2. Postes bancaires et de structure à chiffrer ───────────────────────── */

/** Saisie des postes bancaires et de structure (entrée ADDITIVE du bilan programme ; tout absent = 0 € comme avant). */
export interface PostesBancairesSaisis {
  /** Garantie financière d'achèvement, en % du CA HT (règle du moteur : payée au début des travaux). */
  readonly garantieFinanciereAchevementPctCaHt?: number;
  /** BANQUE-GFA-CHAT-1 : garantie financière d'achèvement en montant forfaitaire (€), exclusive du % du CA HT. */
  readonly garantieFinanciereAchevementEur?: number;
  /** Commission d'engagement, en % du plafond du crédit (règle du moteur : payée à l'acte). */
  readonly commissionEngagementPct?: number;
  /** Plafond du crédit (€) : assiette de la commission ; au-delà, le moteur appelle un complément de fonds propres. */
  readonly plafondCreditEur?: number;
  readonly fraisBancairesEur?: number;
  readonly fraisStructureEur?: number;
  readonly fraisStructurePctCaHt?: number;
}

export interface PosteAChiffrer { readonly cle: string; readonly libelle: string; readonly motif: string }

/**
 * BANQUE-MOTEUR-1 — entrées ADDITIVES du mode programme, lues dans l'entrée de l'outil (clé d'entrée → champ, maximum).
 * Absentes, le bilan est identique à l'euro. BANQUE-FUSION-5 : déplacées ici (module déjà importé par le front) pour
 * que l'outil (chatBilan.ts) et le rejeu du dossier de financement (dossierBanqueFinancement.ts) les lisent avec le
 * MÊME code — chatBilan.ts les réexporte sous le même nom.
 */
export const ENTREES_POSTES_BANCAIRES = {
  garantie_financiere_achevement_pct_ca_ht: ['garantieFinanciereAchevementPctCaHt', 100],
  commission_engagement_pct: ['commissionEngagementPct', 100],
  plafond_credit_eur: ['plafondCreditEur', 1e12],
  frais_bancaires_eur: ['fraisBancairesEur', 1e12],
  frais_structure_eur: ['fraisStructureEur', 1e12],
  frais_structure_pct_ca_ht: ['fraisStructurePctCaHt', 100],
} as const satisfies Record<string, readonly [keyof PostesBancairesSaisis, number]>;
/**
 * BANQUE-GFA-CHAT-1 — entrée ADDITIVE : garantie financière d'achèvement en MONTANT (€), exclusive du % du CA HT. Tenue à
 * part des 6 postes BANQUE-MOTEUR-1 (leur liste et leur ordre de lecture sont inchangés) ; lue juste après eux.
 */
export const ENTREE_GFA_MONTANT = { cle: 'garantie_financiere_achevement_eur', champ: 'garantieFinanciereAchevementEur', max: 1e12 } as const;
/** BANQUE-MOTEUR-1 — appels de fonds VEFA : `appels_fonds_vefa` ('avancement' | 'jalons') et avancements du chantier. */
export const ENTREES_APPELS_FONDS = ['appels_fonds_vefa', 'avancement_fondations_pct_duree_travaux', 'avancement_hors_eau_pct_duree_travaux'] as const;

export interface EntreesBanqueLues {
  /** Absent : aucun poste saisi (0 € comme avant). */
  readonly postesBancaires?: PostesBancairesSaisis;
  /** Absent : mode « avancement » par défaut, comme avant. */
  readonly appelsFondsVefa?: DemandeAppelsFondsVefa;
}

/** BANQUE-GFA-CHAT-1 — refus quand la GFA est donnée à la fois en % du CA HT et en montant (€). */
export const MOTIF_GFA_DOUBLE = 'garantie_financiere_achevement_eur et garantie_financiere_achevement_pct_ca_ht : une seule forme de la garantie financière d’achèvement (montant en € OU % du CA HT), pas les deux';

/**
 * Lecture des 10 entrées BANQUE-MOTEUR-1 / BANQUE-GFA-CHAT-1 (7 postes, 3 appels de fonds), dans cet ordre. `num` est le
 * lecteur numérique de l'appelant (borne max ; il peut noter les valeurs invalides) ; `modeVefaInvalide` est appelé, à sa
 * place dans cet ordre, si `appels_fonds_vefa` est présent sans valoir « avancement » ni « jalons » ; `gfaDouble` (BANQUE-
 * GFA-CHAT-1) est appelé, juste après les postes, si la GFA est donnée en % ET en € (l'appelant refuse le calcul). Pure ;
 * même résultat pour l'outil et le rejeu.
 */
export function lireEntreesBanque(
  input: Readonly<Record<string, unknown>>, num: (cle: string, max: number) => number | undefined, modeVefaInvalide: () => void = () => {},
  gfaDouble: () => void = () => {},
): EntreesBanqueLues {
  const postesBancaires: { -readonly [K in keyof PostesBancairesSaisis]?: number } = {};
  for (const [k, [champ, max]] of Object.entries(ENTREES_POSTES_BANCAIRES)) { const v = num(k, max); if (v !== undefined) postesBancaires[champ] = v; }
  const gfaEur = num(ENTREE_GFA_MONTANT.cle, ENTREE_GFA_MONTANT.max);
  if (gfaEur !== undefined) postesBancaires[ENTREE_GFA_MONTANT.champ] = gfaEur;
  if (fini(postesBancaires.garantieFinanciereAchevementPctCaHt) && fini(postesBancaires.garantieFinanciereAchevementEur)) gfaDouble();
  const brut = input.appels_fonds_vefa;
  const modeVefa: 'jalons' | 'avancement' | undefined = brut === 'jalons' || brut === 'avancement' ? brut : undefined;
  if (brut !== undefined && brut !== null && !modeVefa) modeVefaInvalide();
  const avFond = num('avancement_fondations_pct_duree_travaux', 100);
  const avHe = num('avancement_hors_eau_pct_duree_travaux', 100);
  const appelsFondsVefa: DemandeAppelsFondsVefa | undefined = modeVefa || avFond !== undefined || avHe !== undefined
    ? { mode: modeVefa ?? 'avancement', ...(avFond !== undefined ? { avancementFondationsPct: avFond } : {}), ...(avHe !== undefined ? { avancementHorsEauPct: avHe } : {}) }
    : undefined;
  return {
    ...(Object.keys(postesBancaires).length ? { postesBancaires } : {}),
    ...(appelsFondsVefa ? { appelsFondsVefa } : {}),
  };
}

/** Postes attendus par un banquier, comptés 0 € tant qu'ils ne sont pas saisis. */
export const POSTES_BANCAIRES_A_CHIFFRER = Object.freeze([
  { cle: 'financier.garantie', libelle: 'Garantie financière d’achèvement' },
  { cle: 'financier.commission', libelle: 'Commission d’engagement' },
  { cle: 'financier.bancaires', libelle: 'Frais bancaires' },
  { cle: 'structure', libelle: 'Frais de structure' },
] as const);

const MOTIF_NON_SAISI = 'non saisi : 0 € — à chiffrer';

/** Postes à 0 € SANS saisie (une saisie à 0 est un choix de l'utilisateur et n'est pas listée). Pure. */
export function postesAChiffrer(r: ResultatBilanUnique, s: PostesBancairesSaisis | undefined): PosteAChiffrer[] {
  const montant = (cle: string) => r.couts.find((l) => l.cle === cle)?.montantHT.valeur ?? 0;
  const out: PosteAChiffrer[] = [];
  for (const p of POSTES_BANCAIRES_A_CHIFFRER) {
    if (euro(montant(p.cle)) !== 0) continue;
    let motif: string | null = null;
    if (p.cle === 'financier.garantie') motif = fini(s?.garantieFinanciereAchevementPctCaHt) || fini(s?.garantieFinanciereAchevementEur) ? null : MOTIF_NON_SAISI;
    else if (p.cle === 'financier.commission') {
      if (!fini(s?.commissionEngagementPct)) motif = MOTIF_NON_SAISI;
      else if (s!.commissionEngagementPct! > 0 && !fini(s?.plafondCreditEur)) motif = 'plafond du crédit non saisi : 0 € — à chiffrer';
    } else if (p.cle === 'financier.bancaires') motif = fini(s?.fraisBancairesEur) ? null : MOTIF_NON_SAISI;
    else motif = fini(s?.fraisStructureEur) || fini(s?.fraisStructurePctCaHt) ? null : MOTIF_NON_SAISI;
    if (motif) out.push({ cle: p.cle, libelle: p.libelle, motif });
  }
  return out;
}

/* ───────────────────────── 1. Trésorerie transmise ───────────────────────── */

export interface TriSortie { readonly valeur_pct: number | null; readonly motif: string | null }
const triSortie = (t: ResultatTri): TriSortie => ({ valeur_pct: t.valeurPct, motif: t.valeurPct === null ? (t.motif ?? 'non calculable') : null });

/** Indicateurs de trésorerie, COMPACTS (lus par le modèle) : montants à l'euro, TRI à 0,01 point. */
export interface TresorerieCompacte {
  readonly base: string;
  readonly duree_operation_mois: number;
  readonly besoin_max_tresorerie_eur: number;
  readonly credit_max_encours_eur: number;
  /** Apports de fonds propres calculés (saisis + complément éventuel). */
  readonly fonds_propres_apportes_eur: number;
  readonly tirages_credit_cumules_eur: number;
  /** Total de la section « financier » du bilan (= somme des postes arrondis). */
  readonly frais_financiers_eur: number;
  /** Poste « Intérêts sur l'encours » du bilan. */
  readonly interets_eur: number;
  readonly tri_operation: TriSortie;
  readonly tri_fonds_propres: TriSortie;
  readonly detail_mensuel: string;
}

/** Trésorerie compacte du scénario de base. `fraisFinanciersEur` = total « financier » du bilan arrondi. Pure. */
export function tresorerieCompacte(r: ResultatBilanUnique, fraisFinanciersEur: number, detailJoint: boolean): TresorerieCompacte {
  const i = r.indicateurs;
  const interets = r.couts.find((l) => l.cle === 'financier.interets');
  return {
    base: 'HT, mois relatifs, calendrier et taux [H] du moteur, TVA non modélisée',
    duree_operation_mois: i.dureeOperationMois,
    besoin_max_tresorerie_eur: euro(i.besoinMaxTresorerie.valeur),
    credit_max_encours_eur: euro(i.creditMaxEncours.valeur),
    fonds_propres_apportes_eur: euro(i.fondsPropres.valeur),
    tirages_credit_cumules_eur: euro(r.tresorerie.reduce((s, m) => s + m.tirageCredit, 0)),
    frais_financiers_eur: fraisFinanciersEur,
    interets_eur: interets ? euro(interets.montantHT.valeur) : euro(i.interets.valeur),
    tri_operation: triSortie(r.tri.projet),
    tri_fonds_propres: triSortie(r.tri.fondsPropres),
    detail_mensuel: detailJoint ? 'affichage.tresorerie_mensuelle (écran seulement)' : 'non joint (écran du dossier)',
  };
}

/** Une ligne mensuelle : valeurs du moteur AU CENTIME (identiques à `ResultatBilanUnique.tresorerie`), + natures. */
export interface MoisTresorerieAffichage extends MoisTresorerie {
  readonly decaissementsParNature: Readonly<Record<'foncier' | 'travaux' | 'honoraires' | 'taxes' | 'commercial' | 'structure', number>> | null;
}

export interface TresorerieMensuelle {
  readonly unite: string;
  readonly natures: readonly { readonly cle: string; readonly libelle: string }[];
  readonly mois: readonly MoisTresorerieAffichage[];
}

export const NATURES_DECAISSEMENT = Object.freeze([
  { cle: 'foncier', libelle: 'Foncier' }, { cle: 'travaux', libelle: 'Travaux' }, { cle: 'honoraires', libelle: 'Honoraires et études' },
  { cle: 'taxes', libelle: 'Taxes' }, { cle: 'commercial', libelle: 'Commercialisation' }, { cle: 'structure', libelle: 'Frais de structure' },
] as const);

/** Détail mensuel réservé à l'affichage. `r` doit venir de `calculerBilanUnique(…, { detailDecaissements: true })`. Pure. */
export function tresorerieMensuelle(r: ResultatBilanUnique): TresorerieMensuelle {
  const d = r.decaissementsParSection;
  return {
    unite: '€ HT, au centime (valeurs du moteur) ; décaissements par nature hors frais financiers',
    natures: NATURES_DECAISSEMENT,
    mois: r.tresorerie.map((m, t) => ({
      ...m,
      decaissementsParNature: d ? { foncier: d.foncier[t], travaux: d.travaux[t], honoraires: d.honoraires[t], taxes: d.taxes[t], commercial: d.commercial[t], structure: d.structure[t] } : null,
    })),
  };
}
