// supabase/functions/_shared/finance/marchand/regles.ts
// =============================================================================
// MARCHAND-BILAN-1 — Règles fiscales et hypothèses du bilan marchand de biens.
// Module PUR. Chaque règle porte sa source officielle (URL + date de la version
// lue) ; une valeur qui n'est PAS une règle officielle est marquée h: true et
// affichée « [H] hypothèse » — jamais présentée comme certaine.
// Sources consultées le 07/12/2026 (WebFetch ; copies servies datées du 27/10/2026).
// =============================================================================
import { DEFAUTS_PROGRAMME } from '../bilan/programme.ts';

export interface RegleFiscale {
  readonly cle: string;
  readonly libelle: string;
  readonly valeur: number | string;
  readonly unite: string;
  /** true = hypothèse Mimmoza (non officielle), affichée « [H] ». */
  readonly h: boolean;
  readonly source: string;
  readonly url?: string;
}

const BOI_DMTOI_10_50 = 'https://bofip.impots.gouv.fr/bofip/3290-PGP.html/identifiant=BOI-ENR-DMTOI-10-50-20140429';
const BOI_TVA_IMM_10_20_10 = 'https://bofip.impots.gouv.fr/bofip/2487-PGP.html/identifiant=BOI-TVA-IMM-10-20-10-20200513';
const BOI_TVA_DED_10_10 = 'https://bofip.impots.gouv.fr/bofip/1521-PGP.html';

export const REGLES_MARCHAND = {
  // ── Acquisition ──
  tpfMarchandPct: {
    cle: 'tpfMarchandPct', libelle: 'Taxe de publicité foncière (achat avec engagement de revendre)', valeur: 0.715, unite: '% du prix', h: false,
    source: 'CGI art. 1115 et 1020 ; BOI-ENR-DMTOI-10-50 (version du 29/04/2014, en vigueur) : acquisition par un assujetti à la TVA exonérée des droits de mutation s\'il s\'engage à revendre dans les 5 ans, « néanmoins soumise à la taxe de publicité foncière au taux global de 0,715 % »',
    url: BOI_DMTOI_10_50,
  },
  delaiReventeMois: {
    cle: 'delaiReventeMois', libelle: 'Délai de l\'engagement de revendre', valeur: 60, unite: 'mois', h: false,
    source: 'CGI art. 1115 ; BOI-ENR-DMTOI-10-50 (29/04/2014) : 5 ans, ramené à 2 ans pour les ventes par lots déclenchant un droit de préemption des locataires (lois de 1975 / 1989)',
    url: BOI_DMTOI_10_50,
  },
  delaiReventeLotsPreemptionMois: {
    cle: 'delaiReventeLotsPreemptionMois', libelle: 'Délai réduit (vente par lots avec droit de préemption)', valeur: 24, unite: 'mois', h: false,
    source: 'BOI-ENR-DMTOI-10-50 (29/04/2014) : « le délai de cinq ans est ramené à deux ans » pour les ventes par lots ouvrant un droit de préemption',
    url: BOI_DMTOI_10_50,
  },
  decheance: {
    cle: 'decheance', libelle: 'Défaut de revente dans le délai', valeur: 'droits de droit commun + intérêt de retard', unite: '', h: false,
    source: 'CGI art. 1840 G ter et 1727 ; BOI-ENR-DMTOI-10-50 (29/04/2014) § 70 et 110 : droits dont l\'acquéreur a été dispensé, au tarif du jour de l\'acquisition, plus l\'intérêt de retard',
    url: BOI_DMTOI_10_50,
  },
  fraisNotairePct: {
    cle: 'fraisNotairePct', libelle: DEFAUTS_PROGRAMME.fraisNotairePct.libelle, valeur: DEFAUTS_PROGRAMME.fraisNotairePct.valeur, unite: '% du prix', h: true,
    source: `${DEFAUTS_PROGRAMME.fraisNotairePct.source} (même valeur que le bilan programme, programme.ts)`,
  },
  droitsDroitCommunPct: {
    cle: 'droitsDroitCommunPct', libelle: DEFAUTS_PROGRAMME.droitsDroitCommunPct.libelle, valeur: DEFAUTS_PROGRAMME.droitsDroitCommunPct.valeur, unite: '% du prix', h: true,
    source: `${DEFAUTS_PROGRAMME.droitsDroitCommunPct.source} (même valeur que le bilan programme, programme.ts)`,
  },
  // ── TVA de la revente ──
  tvaVentePct: {
    cle: 'tvaVentePct', libelle: 'Taux de TVA de la revente (si taxable)', valeur: 20, unite: '%', h: false,
    source: 'CGI art. 278 (taux normal) ; BOI-TVA-IMM-10-20-10 (13/05/2020)',
    url: BOI_TVA_IMM_10_20_10,
  },
  tvaImmeubleNeuf: {
    cle: 'tvaImmeubleNeuf', libelle: 'Immeuble achevé depuis 5 ans au plus', valeur: 'TVA sur le prix total', unite: '', h: false,
    source: 'BOI-TVA-IMM-10-20-10 (13/05/2020) § 100 (taxation sur le prix total) et § 220 (régime de la marge exclu, même sans droit à déduction à l\'achat)',
    url: BOI_TVA_IMM_10_20_10,
  },
  tvaImmeubleAncien: {
    cle: 'tvaImmeubleAncien', libelle: 'Immeuble achevé depuis plus de 5 ans', valeur: 'exonéré, sauf option', unite: '', h: false,
    source: 'CGI art. 261, 5 et 260, 5° bis ; BOI-TVA-IMM-10-20-10 (13/05/2020) § 30 et § 100 : exonéré sans option ; avec option, prix total si l\'achat a ouvert droit à déduction, sinon marge (§ 220)',
    url: BOI_TVA_IMM_10_20_10,
  },
  tvaTerrainABatir: {
    cle: 'tvaTerrainABatir', libelle: 'Terrain à bâtir', valeur: 'marge si l\'achat n\'a pas ouvert droit à déduction', unite: '', h: false,
    source: 'CGI art. 268 ; BOI-TVA-IMM-10-20-10 (13/05/2020) § 220',
    url: BOI_TVA_IMM_10_20_10,
  },
  baseMarge: {
    cle: 'baseMarge', libelle: 'Base de la TVA sur marge', valeur: '(prix de vente − prix d\'achat y compris droits de mutation) × t / (100 + t)', unite: '', h: false,
    source: 'CGI art. 268 ; BOI-TVA-IMM-10-20-10 (13/05/2020) § 240 (prix de vente − prix d\'achat), § 250 (base « réputée toute taxe comprise » : marge / (1 + t)), § 270 (le prix d\'achat comprend notamment les droits de mutation, pas les autres frais grevés de TVA déductible). Les travaux ne sont PAS déduits de la marge',
    url: BOI_TVA_IMM_10_20_10,
  },
  deductionTva: {
    cle: 'deductionTva', libelle: 'TVA sur travaux et honoraires', valeur: 'récupérable si la revente est taxée, sinon coût TTC', unite: '', h: false,
    source: 'BOI-TVA-DED-10-10 (12/09/2012) : la TVA grevant un bien ou un service est déductible s\'il sert à une opération imposable ouvrant droit à déduction (CGI art. 271 ; ann. II art. 206) ; revente exonérée → TVA d\'amont non déductible (déduction appliquée par Mimmoza, à confirmer par l\'expert-comptable)',
    url: BOI_TVA_DED_10_10,
  },
  // ── Hypothèses (non officielles) ──
  tvaTravauxPct: {
    cle: 'tvaTravauxPct', libelle: 'TVA sur travaux et honoraires', valeur: 20, unite: '%', h: true,
    source: 'taux normal retenu par prudence ; 10 % ou 5,5 % possibles selon la nature des travaux en logement de plus de 2 ans (CGI art. 279-0 bis, 278-0 bis A) — à confirmer sur les devis',
  },
  repartitionAchatLots: {
    cle: 'repartitionAchatLots', libelle: 'Répartition du prix d\'achat entre lots (TVA sur marge)', valeur: 'au prorata des prix de vente', unite: '', h: true,
    source: 'convention Mimmoza en cas de division : à remplacer par la ventilation retenue par le notaire ou l\'expert-comptable',
  },
  margeCiblePctCout: {
    cle: 'margeCiblePctCout', libelle: 'Marge visée (prix d\'achat cible)', valeur: 15, unite: '% du coût de revient', h: true,
    source: 'seuil « GO » déjà employé par le Deal Center (FinancialEngineTab.tsx : marge ≥ 15 % du coût de revient) ; convention marchand (conventionsFinancieres.ts)',
  },
  calendrier: {
    cle: 'calendrier', libelle: 'Calendrier des flux', valeur: 'achat au mois 0, travaux étalés mois 1..T, portage mensuel, toutes les ventes au mois T + C', unite: '', h: true,
    source: 'convention Mimmoza (flux mensuels, TRI par dichotomie de bilan/tri.ts) ; honoraires et frais de division au mois 0',
  },
  quotiteCredit: {
    cle: 'quotiteCredit', libelle: 'Crédit marchand', valeur: 'in fine, tiré à la quotité de chaque dépense d\'achat et de travaux, intérêts payés chaque mois, remboursé à la vente', unite: '', h: true,
    source: 'convention Mimmoza (crédit marchand in fine) — à remplacer par l\'offre de la banque',
  },
} as const satisfies Record<string, RegleFiscale>;

export type CleRegle = keyof typeof REGLES_MARCHAND;

/** Montant de TVA contenu dans un montant TTC : x × t / (100 + t). */
export function tvaIncluse(montantTtc: number, tauxPct: number): number {
  return montantTtc * tauxPct / (100 + tauxPct);
}

/**
 * TVA sur marge (CGI art. 268 ; BOI-TVA-IMM-10-20-10 § 240-270) :
 * (prix de vente − prix d'achat y compris droits de mutation), réputée TTC → × t / (100 + t).
 * Marge négative → 0 (pas de TVA négative). Les travaux ne sont pas déduits.
 */
export function tvaSurMarge(prixVenteEur: number, prixAchatAvecDroitsEur: number, tauxPct = 20): number {
  const marge = prixVenteEur - prixAchatAvecDroitsEur;
  return marge > 0 ? tvaIncluse(marge, tauxPct) : 0;
}

export type NatureBien = 'immeuble_plus_5_ans' | 'immeuble_5_ans_au_plus' | 'terrain_a_batir';
export type RegimeTvaRevente = 'exoneree' | 'marge' | 'prix_total';

/** Régime de TVA de la revente par un assujetti (BOI-TVA-IMM-10-20-10 § 30, 100, 220). */
export function regimeTvaRevente(nature: NatureBien, optionTva: boolean, achatOuvreDroitDeduction: boolean): RegimeTvaRevente {
  if (nature === 'immeuble_5_ans_au_plus') return 'prix_total';
  if (nature === 'immeuble_plus_5_ans' && !optionTva) return 'exoneree';
  return achatOuvreDroitDeduction ? 'prix_total' : 'marge';
}
