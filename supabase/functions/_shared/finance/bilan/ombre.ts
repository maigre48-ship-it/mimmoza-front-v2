// supabase/functions/_shared/finance/bilan/ombre.ts
// =============================================================================
// T3.5 — MODE OMBRE. Le moteur unique tourne en parallèle des moteurs actuels,
// calcule les mêmes indicateurs et ENREGISTRE les écarts, sans rien changer aux
// montants affichés (les fonctions de ce fichier ne renvoient rien aux écrans).
//
// Pour chaque moteur actuel :
//   1. un ADAPTATEUR traduit ses hypothèses en `EntreesBilan` ;
//   2. le moteur unique est lancé en règle de COMPATIBILITÉ (même assiette de
//      frais financiers, mêmes postes que l'ancien moteur) : l'écart résiduel
//      doit être nul ; sinon c'est un DÉFAUT (de l'ancien moteur ou de l'adaptateur) ;
//   3. il est relancé avec les règles D-5, étape par étape (cascade) : chaque
//      étape isole une DIFFÉRENCE DE RÈGLE (question 1, 3 ou 6 de D-5).
//
// Journal : tampon mémoire (200 entrées, dédoublonnées), lisible par
// `lireJournalOmbre()` et, dans le navigateur, `globalThis.__mimmozaBilanOmbre`.
// Sortie console : `console.debug` dans le navigateur ; dans Deno ou Node
// seulement si la variable d'environnement BILAN_OMBRE_JOURNAL vaut « 1 ».
// Toute erreur du mode ombre est avalée par l'appelant (try/catch) : le mode
// ombre ne peut pas casser un écran ni un outil du tchat.
// =============================================================================
import type { Assumptions } from '../proForma.ts';
import { chargeFonciereMaximale } from './inversion.ts';
import { arrondi2, calculerBilanUnique } from './moteur.ts';
import type { EntreesBilan, ResultatBilanUnique } from './types.ts';

export type MoteurActuel = 'proForma' | 'chatBilan' | 'calculerChargeFonciere' | 'bilanCalcul' | 'bilanSaisi';
export type CauseEcart = 'aucune' | 'regle' | 'defaut';

export interface Ecart {
  readonly indicateur: string;
  readonly actuel: number | null;
  readonly unique: number | null;
  readonly ecart: number | null;
  readonly cause: CauseEcart;
  readonly explication: string;
}

export interface EntreeJournalOmbre {
  readonly moteur: MoteurActuel;
  readonly cle: string;
  readonly ecarts: readonly Ecart[];
  /** Plus grand écart en euros (indicateurs monétaires seulement). */
  readonly ecartMaxEur: number;
}

// ── Journal ─────────────────────────────────────────────────────────────────

const TAMPON: EntreeJournalOmbre[] = [];
const MAX = 200;

function sortieConsoleActive(): 'debug' | 'log' | null {
  const g = globalThis as unknown as { window?: unknown; Deno?: { env?: { get(k: string): string | undefined } }; process?: { env?: Record<string, string | undefined> } };
  if (typeof g.window !== 'undefined') return 'debug';
  try {
    if (g.Deno?.env?.get('BILAN_OMBRE_JOURNAL') === '1') return 'log';
  } catch { /* permission d'environnement absente : silencieux */ }
  if (g.process?.env?.BILAN_OMBRE_JOURNAL === '1') return 'log';
  return null;
}

export function journaliserOmbre(entree: EntreeJournalOmbre): void {
  const i = TAMPON.findIndex((x) => x.moteur === entree.moteur && x.cle === entree.cle);
  if (i >= 0) TAMPON.splice(i, 1);
  TAMPON.push(entree);
  if (TAMPON.length > MAX) TAMPON.splice(0, TAMPON.length - MAX);
  (globalThis as unknown as { __mimmozaBilanOmbre?: readonly EntreeJournalOmbre[] }).__mimmozaBilanOmbre = TAMPON;
  const sortie = i >= 0 ? null : sortieConsoleActive();
  if (sortie === 'debug') console.debug('[bilan-ombre]', entree.moteur, `écart max ${entree.ecartMaxEur} €`, entree.ecarts);
  else if (sortie === 'log') console.log(JSON.stringify({ evenement: 'bilan-ombre', ...entree }));
}

export function lireJournalOmbre(): readonly EntreeJournalOmbre[] { return [...TAMPON]; }
export function viderJournalOmbre(): void { TAMPON.splice(0, TAMPON.length); }

/** Empreinte courte et déterministe d'un objet (FNV-1a 32 bits du JSON), pour dédoublonner le journal. */
export function empreinte(o: unknown): string {
  const s = JSON.stringify(o) ?? '';
  let h = 0x811c9dc5;
  for (let k = 0; k < s.length; k++) { h ^= s.charCodeAt(k); h = Math.imul(h, 0x01000193) >>> 0; }
  return h.toString(16).padStart(8, '0');
}

const TOLERANCE_EUR = 1;
const ecartDe = (indicateur: string, actuel: number | null, unique: number | null, causeSiEcart: CauseEcart, explication: string, tolerance = TOLERANCE_EUR): Ecart => {
  const e = actuel === null || unique === null ? null : arrondi2(unique - actuel);
  const cause: CauseEcart = e !== null && Math.abs(e) <= tolerance ? 'aucune' : causeSiEcart;
  return { indicateur, actuel: actuel === null ? null : arrondi2(actuel), unique: unique === null ? null : arrondi2(unique), ecart: e, cause, explication: cause === 'aucune' ? 'identique' : explication };
};
const maxEur = (ecarts: readonly Ecart[]) =>
  arrondi2(Math.max(0, ...ecarts.filter((x) => !x.indicateur.includes('%') && !x.indicateur.startsWith('TRI')).map((x) => Math.abs(x.ecart ?? 0))));

// ── 1. Page « Bilan promoteur » (computeProForma + synthèse + foncier max + TRI simplifié) ──

const nb = (v: unknown, d = 0) => { const x = Number(v); return Number.isFinite(x) ? x : d; };
const pc = (v: unknown, d = 0) => Math.max(0, Math.min(100, nb(v, d)));

/** Champs de `computeProForma` lus par l'adaptateur (structurel). */
export interface ProFormaLu {
  readonly caTotal: number; readonly coutTotal: number; readonly travauxBase: number; readonly foncier: number;
  readonly ascenseursCost: number; readonly sousSolCost: number; readonly totalFin: number; readonly useMassing?: boolean; readonly useRehab?: boolean;
}

export interface EntreePage {
  readonly ass: Assumptions;
  readonly sdpM2: number;
  readonly surfaceVendableM2: number;
  /** Résultat de computeProForma tel que la page l'a obtenu (multiplicateur 1). */
  readonly pf: ProFormaLu;
  readonly terrassementEur: number;
  readonly parkingCost: number;
  /** Affichés par la page. */
  readonly coutTotalAffiche: number;
  readonly margeAffichee: number;
  readonly foncierMaxAffiche: number | null;
  readonly triAffichePct: number | null;
  readonly dureeOperationMois: number | null;
}

export interface OptionsAdaptateurPage {
  /** true = règles D-5 (frais financiers sur l'encours) ; false = assiette de la page (compatibilité). */
  readonly encours: boolean;
  /** true = parking compté dans le coût total (corrige le défaut de la page). */
  readonly parkingDansCout: boolean;
  readonly fondsPropresEur?: number;
}

export function entreesDepuisPage(x: EntreePage, o: OptionsAdaptateurPage): EntreesBilan {
  const a = x.ass;
  const comm = pc(a.commercialisationPct, 100);
  const travauxLib = x.pf.useRehab ? 'Travaux (montant de réhabilitation ou chiffrage du modèle)' : x.pf.useMassing ? 'Travaux (métré Massing 3D × prix unitaires)' : 'Travaux (ratio × SDP × coef. régional)';
  return {
    titre: 'ombre — page Bilan promoteur',
    foncier: { prixEur: nb(a.landPriceEur, 0), fraisAcquisitionPct: pc(a.notaryFeesPct, 7.5), droitsPct: pc(a.acquisitionTaxesPct, 0) },
    surfaces: { sdpM2: x.sdpM2, shabM2: x.surfaceVendableM2 },
    construction: {
      base: { mode: 'montant', montantHT: x.pf.travauxBase, libelle: travauxLib },
      vrdPct: pc(a.vrdPct, 6), exterieursPct: pc(a.extPct, 3), aleasPct: pc(a.contingencyPct, 3),
      ascenseursEur: x.pf.ascenseursCost, sousSolEur: x.pf.sousSolCost, terrassementEur: x.terrassementEur,
      stationnementsEur: o.parkingDansCout ? x.parkingCost : 0,
    },
    honoraires: {
      moePct: pc(a.moePct, 10), betPct: pc(a.betPct, 3), assuranceDoPct: pc(a.insuranceDoPct, 2),
      geometreEur: nb(a.surveyorEur, 0), etudeSolEur: nb(a.geotechEur, 0), spsCtOpcEur: nb(a.spsCtOpcEur, 0), diversEur: nb(a.miscEur, 0),
    },
    commercial: {
      commercialisationPctCa: pc(a.marketingPctCa, 2), commercialisationFixeEur: nb(a.marketingFixedEur, 0),
      taxeAmenagementEurM2Sdp: nb(a.taxeAmenagementEurM2Sdp, 0), taxesAutresEur: 0, communicationEur: 0, fraisStructureEur: 0,
    },
    recettes: [comm === 100
      ? { type: 'libre', surfaceM2: x.surfaceVendableM2, prixEurM2: nb(a.salePriceEurM2Hab, 0) }
      : { type: 'libre', montantEur: x.surfaceVendableM2 * nb(a.salePriceEurM2Hab, 0) * comm / 100, libelle: `Logements (${comm} % commercialisés)` }],
    planning: {
      dureeAcquisitionMois: nb(a.dureeAcquisitionMois, 3), dureePermisMois: nb(a.dureePermisMois, 6), dureePurgeMois: nb(a.dureePurgeMois, 3),
      dureeTravauxMois: nb(a.dureeTravauxMois, 18), dureeCommercialisationMois: nb(a.dureeCommercialisationMois, 24),
    },
    financement: o.encours
      ? { mode: 'encours', tauxCreditPct: pc(a.financingRatePct, 4), fraisDossierEur: nb(a.financingFeesEur, 0), ...(o.fondsPropresEur !== undefined ? { fondsPropresEur: o.fondsPropresEur } : {}) }
      : { mode: 'proforma', tauxCreditPct: pc(a.financingRatePct, 4), fraisDossierEur: nb(a.financingFeesEur, 0) },
    margeCiblePctCa: pc(a.targetMarginPct, 18),
  };
}

/** Clé de dédoublonnage du journal pour la page (hypothèses + quantités qui font le bilan). */
export function cleOmbrePage(x: EntreePage): string {
  return empreinte({ a: x.ass, s: x.sdpM2, v: x.surfaceVendableM2, b: x.pf.travauxBase, t: x.terrassementEur, p: x.parkingCost, m: x.margeAffichee });
}

export function ombrePage(x: EntreePage): EntreeJournalOmbre {
  const compat = calculerBilanUnique(entreesDepuisPage(x, { encours: false, parkingDansCout: false }));
  const avecParking = calculerBilanUnique(entreesDepuisPage(x, { encours: false, parkingDansCout: true }));
  const d5 = calculerBilanUnique(entreesDepuisPage(x, { encours: true, parkingDansCout: true }));
  const ecarts: Ecart[] = [
    ecartDe('CA HT', x.pf.caTotal, d5.indicateurs.caHT.valeur, 'defaut', 'recettes reconstruites différemment (adaptateur)'),
    ecartDe('Coût total — règle de la page reproduite', x.coutTotalAffiche, compat.indicateurs.prixRevientHT.valeur, 'defaut', 'résidu à règle égale : défaut de l\'adaptateur ou d\'un moteur'),
    ecartDe('Coût total — parking compté', compat.indicateurs.prixRevientHT.valeur, avecParking.indicateurs.prixRevientHT.valeur, 'defaut',
      'DÉFAUT de la page : le parking est affiché dans « Total travaux » mais absent du « Coût total » (il est pourtant déduit du foncier maximal)'),
    ecartDe('Frais financiers', compat.indicateurs.totalFinancier.valeur, d5.indicateurs.totalFinancier.valeur, 'regle',
      'RÈGLE (D-5 q. 1) : taux × (foncier acte en main + 0,5 × travaux) sans durée → intérêts sur l\'encours mensuel'),
    ecartDe('Marge (affichée → moteur unique D-5)', x.margeAffichee, d5.indicateurs.margeNette.valeur, 'regle', 'somme des deux lignes précédentes'),
    ecartDe('Marge % CA', x.pf.caTotal > 0 ? 100 * x.margeAffichee / x.pf.caTotal : 0, d5.indicateurs.margeSurCaPct.valeur, 'regle', 'conséquence des écarts de coût', 0.005),
  ];
  if (x.foncierMaxAffiche !== null) {
    const inv = chargeFonciereMaximale(entreesDepuisPage(x, { encours: true, parkingDansCout: true }));
    ecarts.push(ecartDe('Foncier maximal', x.foncierMaxAffiche, inv.chargeFonciereMax, 'regle', 'même dichotomie, mais sur le moteur unique (intérêts sur l\'encours)'));
  }
  if (x.triAffichePct !== null) {
    const fp30 = 0.3 * x.coutTotalAffiche;
    const avecFp = calculerBilanUnique(entreesDepuisPage(x, { encours: true, parkingDansCout: true, fondsPropresEur: fp30 }));
    ecarts.push(ecartDe('TRI (%) — fonds propres 30 % du coût', x.triAffichePct, avecFp.tri.fondsPropres.valeurPct, 'regle',
      'RÈGLE (D-5) : ((FP + marge)/FP)^(1/années) − 1 → TRI des flux mensuels de fonds propres', 0.05));
    ecarts.push(ecartDe('TRI (%) — projet, hors financement', x.triAffichePct, d5.tri.projet.valeurPct, 'regle', 'TRI de l\'opération sur ses flux, sans hypothèse de fonds propres', 0.05));
  }
  return { moteur: 'proForma', cle: cleOmbrePage(x), ecarts, ecartMaxEur: maxEur(ecarts) };
}

// ── 2. Bilan à rebours (calculerChargeFonciere, serveur ; calculerBilan, copie du site) ──

/** Hypothèses du bilan à rebours, en POURCENT (serveur). La copie du site (fractions) est convertie par l'appelant. */
export interface HypothesesRebours {
  readonly shab_m2: number | null; readonly sdp_m2: number | null;
  readonly prix_vente_libre_eur_m2_shab: number | null; readonly part_lls_pct: number | null; readonly prix_cession_lls_eur_m2_shab: number | null;
  readonly cout_travaux_eur_m2_sdp: number | null; readonly honoraires_pct_travaux: number | null; readonly aleas_pct_travaux: number | null;
  readonly commercialisation_pct_ca: number | null; readonly frais_financiers_pct_ca: number | null; readonly frais_acquisition_pct_foncier: number | null;
  readonly taxes_urbanisme_eur: number | null; readonly vrd_eur: number | null; readonly demolition_eur: number | null; readonly marge_cible_pct_ca: number | null;
  readonly surface_terrain_m2: number | null;
}

export interface OptionsAdaptateurRebours {
  /** D-5 q. 3 : postes de la page comptés par défaut (BET, DO, géomètre, étude de sol, SPS/CT/OPC, extérieurs, divers, taxe d'aménagement, frais de dossier). */
  readonly postesPage: boolean;
  /** D-5 q. 1 : frais financiers sur l'encours (sinon % du CA). */
  readonly encours: boolean;
  /** Taux annuel du crédit en règle « encours » (défaut : celui du registre, 4 %/an de la page). */
  readonly tauxCreditPct?: number;
}

export function entreesDepuisRebours(h: HypothesesRebours, o: OptionsAdaptateurRebours): EntreesBilan {
  const shab = h.shab_m2 ?? 0;
  const lls = (h.part_lls_pct ?? 0) / 100;
  const recettes: EntreesBilan['recettes'] = [
    { type: 'libre', surfaceM2: shab * (1 - lls), prixEurM2: h.prix_vente_libre_eur_m2_shab ?? 0 },
    ...(lls > 0 ? [{ type: 'social' as const, surfaceM2: shab * lls, prixEurM2: h.prix_cession_lls_eur_m2_shab ?? 0 }] : []),
  ];
  const zero = !o.postesPage;
  return {
    titre: 'ombre — bilan à rebours',
    foncier: { prixEur: null, fraisAcquisitionPct: h.frais_acquisition_pct_foncier ?? 0, droitsPct: 0, demolitionEur: h.demolition_eur ?? 0 },
    surfaces: { sdpM2: h.sdp_m2, shabM2: h.shab_m2, terrainM2: h.surface_terrain_m2 },
    construction: {
      base: { mode: 'ratio', coutEurM2Sdp: h.cout_travaux_eur_m2_sdp ?? 0, coefficientRegional: 1 },
      vrdEur: h.vrd_eur ?? 0, aleasPct: h.aleas_pct_travaux ?? 0,
      ...(zero ? { exterieursPct: 0 } : {}),
    },
    honoraires: zero
      ? { moePct: h.honoraires_pct_travaux ?? 0, betPct: 0, assuranceDoPct: 0, geometreEur: 0, etudeSolEur: 0, spsCtOpcEur: 0, diversEur: 0 }
      : { moePct: h.honoraires_pct_travaux ?? 0 },
    commercial: {
      commercialisationPctCa: h.commercialisation_pct_ca ?? 0, commercialisationFixeEur: 0, taxesAutresEur: h.taxes_urbanisme_eur ?? 0,
      // Les « taxes d'urbanisme » saisies remplacent la taxe d'aménagement au m² (jamais les deux).
      ...(zero || h.taxes_urbanisme_eur !== null ? { taxeAmenagementEurM2Sdp: 0 } : {}),
    },
    recettes,
    financement: o.encours
      ? { mode: 'encours', ...(o.tauxCreditPct !== undefined ? { tauxCreditPct: o.tauxCreditPct } : {}), ...(zero ? { fraisDossierEur: 0 } : {}) }
      : { mode: 'pctCa', pctCa: h.frais_financiers_pct_ca ?? 0, fraisDossierEur: 0 },
    margeCiblePctCa: h.marge_cible_pct_ca ?? undefined,
  };
}

export interface ResultatReboursLu {
  readonly ca: number | null; readonly coutsHorsFoncier: number | null; readonly chargeFonciere: number | null;
}

export function ombreRebours(moteur: 'calculerChargeFonciere' | 'bilanCalcul', h: HypothesesRebours, actuel: ResultatReboursLu): EntreeJournalOmbre {
  const cle = empreinte(h);
  if (actuel.chargeFonciere === null) {
    return { moteur, cle, ecarts: [{ indicateur: 'Charge foncière', actuel: null, unique: null, ecart: null, cause: 'aucune', explication: 'bilan incomplet : pas de comparaison' }], ecartMaxEur: 0 };
  }
  const compat = chargeFonciereMaximale(entreesDepuisRebours(h, { postesPage: false, encours: false }));
  const postes = chargeFonciereMaximale(entreesDepuisRebours(h, { postesPage: true, encours: false }));
  const d5 = chargeFonciereMaximale(entreesDepuisRebours(h, { postesPage: true, encours: true }));
  const caUnique = calculerBilanUnique({ ...entreesDepuisRebours(h, { postesPage: false, encours: false }), foncier: { prixEur: 0 } }).indicateurs.caHT.valeur;
  const ecarts: Ecart[] = [
    ecartDe('CA HT', actuel.ca, caUnique, 'defaut', 'recettes reconstruites différemment (adaptateur)'),
    ecartDe('Charge foncière — règle à rebours reproduite (inversion)', actuel.chargeFonciere, compat.chargeFonciereMax, 'defaut', 'résidu à règle égale : formule fermée et inversion devraient coïncider à 1 € près'),
    ecartDe('Charge foncière — postes de la page comptés', compat.chargeFonciereMax, postes.chargeFonciereMax, 'regle',
      'RÈGLE (D-5 q. 3) : BET, DO, géomètre, étude de sol, SPS/CT/OPC, extérieurs, divers, taxe d\'aménagement et frais de dossier comptés par défaut'),
    ecartDe('Charge foncière — frais financiers sur l\'encours', postes.chargeFonciereMax, d5.chargeFonciereMax, 'regle',
      'RÈGLE (D-5 q. 1) : % du CA → intérêts sur l\'encours mensuel'),
    ecartDe('Charge foncière (actuelle → moteur unique D-5)', actuel.chargeFonciere, d5.chargeFonciereMax, 'regle', 'somme des étapes'),
  ];
  return { moteur, cle, ecarts, ecartMaxEur: maxEur(ecarts) };
}

// ── 3. Bilan du tchat (calculateChatBilan : addition des montants déclarés) ──

export interface MontantsTchat {
  readonly recettes: number; readonly foncier_eur: number; readonly frais_acquisition_eur: number; readonly travaux_eur: number;
  readonly honoraires_eur: number; readonly assurances_eur: number; readonly taxes_eur: number; readonly commercialisation_eur: number;
  readonly financement_eur: number; readonly aleas_eur: number; readonly autres_couts_eur: number;
}

export function entreesDepuisTchat(x: MontantsTchat): EntreesBilan {
  return {
    titre: 'ombre — bilan du tchat',
    foncier: x.foncier_eur > 0
      ? { prixEur: x.foncier_eur, fraisAcquisitionPct: 100 * x.frais_acquisition_eur / x.foncier_eur, droitsPct: 0 }
      : { prixEur: 0, fraisAcquisitionPct: 0, droitsPct: 0, honorairesNegociationEur: x.frais_acquisition_eur },
    surfaces: { sdpM2: null },
    construction: {
      base: { mode: 'montant', montantHT: x.travaux_eur, libelle: 'Travaux déclarés' },
      vrdPct: 0, exterieursPct: 0, aleasPct: x.travaux_eur > 0 ? 100 * x.aleas_eur / x.travaux_eur : 0,
    },
    honoraires: { moePct: 0, betPct: 0, assuranceDoPct: 0, geometreEur: 0, etudeSolEur: 0, spsCtOpcEur: 0, diversEur: x.honoraires_eur + x.assurances_eur },
    commercial: {
      commercialisationPctCa: 0, commercialisationFixeEur: x.commercialisation_eur, taxeAmenagementEurM2Sdp: 0, taxesAutresEur: x.taxes_eur,
      autresEur: x.autres_couts_eur + (x.travaux_eur > 0 ? 0 : x.aleas_eur),
    },
    recettes: [{ type: 'autre', montantEur: x.recettes, libelle: 'Recettes déclarées' }],
    financement: { mode: 'montant', montantEur: x.financement_eur, fraisDossierEur: 0 },
    fiscalite: { modeTva: 'aucune' },
  };
}

export function ombreTchat(x: MontantsTchat, actuel: { recettes_eur: number; cout_total_eur: number; resultat_eur: number; marge_sur_ca_pct: number }): EntreeJournalOmbre {
  const u = calculerBilanUnique(entreesDepuisTchat(x));
  const ecarts: Ecart[] = [
    ecartDe('Recettes', actuel.recettes_eur, u.indicateurs.caHT.valeur, 'defaut', 'adaptateur'),
    ecartDe('Coût total', actuel.cout_total_eur, u.indicateurs.prixRevientHT.valeur, 'defaut', 'addition des postes déclarés : ne devrait jamais différer'),
    ecartDe('Résultat', actuel.resultat_eur, u.indicateurs.margeNette.valeur, 'defaut', 'idem'),
    ecartDe('Marge % CA', actuel.marge_sur_ca_pct, u.indicateurs.margeSurCaPct.valeur, 'defaut', 'idem', 0.01),
  ];
  return { moteur: 'chatBilan', cle: empreinte(x), ecarts, ecartMaxEur: maxEur(ecarts) };
}

// ── 4. Bilan saisi (pages/Bilan.tsx) : intérêts forfaitaires, ROI, TRI saisi ──

export interface EntreeBilanSaisi {
  readonly prixFoncier: number | null; readonly coutTotal: number | null; readonly ca: number | null; readonly marge: number | null;
  readonly fondsPropres: number | null; readonly creditPromotion: number | null; readonly tauxCreditPct: number | null; readonly dureeMois: number | null;
  readonly interetsAffiches: number | null; readonly roiAffichePct: number | null; readonly triSaisiPct: number | null;
}

export function ombreBilanSaisi(x: EntreeBilanSaisi): EntreeJournalOmbre {
  const cle = empreinte(x);
  const ok = x.ca !== null && x.coutTotal !== null && x.prixFoncier !== null && x.dureeMois !== null && x.dureeMois > 0;
  if (!ok) return { moteur: 'bilanSaisi', cle, ecarts: [{ indicateur: 'Bilan saisi', actuel: null, unique: null, ecart: null, cause: 'aucune', explication: 'données insuffisantes (CA, coût total, foncier, durée) : pas de comparaison' }], ecartMaxEur: 0 };
  // Coût hors foncier réparti sur la durée saisie ; recettes à la livraison (prudent) — le bilan saisi n'a pas d'échéancier.
  const r: ResultatBilanUnique = calculerBilanUnique({
    titre: 'ombre — bilan saisi',
    foncier: { prixEur: x.prixFoncier, fraisAcquisitionPct: 0, droitsPct: 0 },
    surfaces: { sdpM2: null },
    construction: { base: { mode: 'montant', montantHT: Math.max(0, x.coutTotal! - x.prixFoncier!) }, vrdPct: 0, exterieursPct: 0, aleasPct: 0 },
    honoraires: { moePct: 0, betPct: 0, assuranceDoPct: 0, geometreEur: 0, etudeSolEur: 0, spsCtOpcEur: 0, diversEur: 0 },
    commercial: { commercialisationPctCa: 0, taxeAmenagementEurM2Sdp: 0 },
    recettes: [{ type: 'autre', montantEur: x.ca!, encaissement: 'livraison', libelle: 'CA saisi' }],
    planning: { moisActe: 0, moisDebutTravaux: 0, dureeTravauxMois: x.dureeMois!, dureeCommercialisationMois: 1, moisDebutCommercialisation: 0 },
    financement: {
      mode: 'encours', tauxCreditPct: x.tauxCreditPct ?? 0, fraisDossierEur: 0,
      ...(x.fondsPropres !== null ? { fondsPropresEur: x.fondsPropres } : {}),
      ...(x.creditPromotion !== null ? { plafondCreditEur: x.creditPromotion } : {}),
    },
    fiscalite: { modeTva: 'aucune' },
    triSaisiPct: x.triSaisiPct,
  });
  const ecarts: Ecart[] = [
    ecartDe('Intérêts du crédit', x.interetsAffiches, r.indicateurs.interets.valeur, 'regle',
      'RÈGLE : crédit × taux × durée / 12 (crédit tiré en totalité dès le début) → intérêts sur l\'encours réellement tiré'),
  ];
  if (x.triSaisiPct !== null) {
    ecarts.push(ecartDe('TRI (%) saisi → TRI des fonds propres calculé', x.triSaisiPct, r.tri.fondsPropres.valeurPct, 'regle', 'le TRI saisi reste affiché « saisi » ; le moteur propose le TRI sur flux', 0.05));
  }
  return { moteur: 'bilanSaisi', cle, ecarts, ecartMaxEur: maxEur(ecarts) };
}

// ── Exécution par les moteurs actuels ───────────────────────────────────────

/**
 * Lance un calcul d'ombre SANS bloquer ni modifier l'appelant : différé (setTimeout 0),
 * ignoré si la même clé est déjà au journal, toute erreur avalée. `synchrone` sert aux tests.
 */
export function executerOmbre(moteur: MoteurActuel, cle: string, calcul: () => EntreeJournalOmbre, synchrone = false): void {
  if (TAMPON.some((x) => x.moteur === moteur && x.cle === cle)) return;
  const lancer = () => { try { journaliserOmbre(calcul()); } catch { /* le mode ombre ne casse jamais l'appelant */ } };
  if (synchrone || typeof setTimeout !== 'function') lancer();
  else setTimeout(lancer, 0);
}
