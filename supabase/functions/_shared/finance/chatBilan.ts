import { computeFinancialBalance } from './proForma.ts';
import { empreinte, executerOmbre, ombreTchat, type MontantsTchat } from './bilan/ombre.ts';
import { bilanProgramme, enEuros as enEurosChat, estIleDeFrance, type EntreesProgramme, type ProvenanceProgramme } from './bilan/programme.ts';
import { lireEntreesBanque, MOTIF_GFA_DOUBLE } from './bilan/tresorerieProgramme.ts';
import type { LotTravaux } from './bilan/types.ts';
import { calendrierEtFraisFinanciers } from './bilan/calendrier.ts';
import { bilanHypothesesCoutActif, hypothesesCout, type ContexteDpgf } from './hypothesesCout.ts';
import { chiffrageControleActif, controlerCoutTravaux, type GammeControle, type TypologieControle } from './controleCoutTravaux.ts';
import { chiffrageSousSolActif, sousSolACompter } from './sousSolBilan.ts';
import { MARQUE_H } from '../texte/client.ts';
import { valeurInterrupteur } from '../config/interrupteurs.ts';

/**
 * BANQUE-REPRISE-1 — interrupteur COPILOT_BILAN_TRESORERIE (ÉTEINT par défaut ; seule la valeur exacte « actif »
 * allume). BANQUE-MOTEUR-1 joignait À TOUT bilan programme trois champs nouveaux (`tresorerie`, `postes_a_chiffrer`,
 * `appels_fonds_vefa`), y compris sans aucune donnée banque : la sortie lue par le modèle changeait pour tous les
 * utilisateurs. Éteint : ces champs ne sortent QUE si l'utilisateur a donné une entrée banque (postes bancaires, frais
 * de structure, appels de fonds VEFA) ou si l'écran demande le détail mensuel ; sinon, sortie de main à l'octet près.
 * Le dossier banque du site sait lire les deux formes (sans trésorerie transmise : il rejoue le moteur).
 */
export const INTERRUPTEUR_BILAN_TRESORERIE = 'COPILOT_BILAN_TRESORERIE';
export const bilanTresorerieActif = (lire: (k: string) => string | undefined): boolean =>
  valeurInterrupteur(lire, INTERRUPTEUR_BILAN_TRESORERIE) === 'actif';

export const COST_FIELDS = {
  foncier_eur: 'Foncier / acquisition',
  frais_acquisition_eur: 'Frais d’acquisition',
  travaux_eur: 'Travaux, VRD et équipements',
  honoraires_eur: 'Études et honoraires',
  assurances_eur: 'Assurances',
  taxes_eur: 'Taxes de l’opération',
  commercialisation_eur: 'Commercialisation',
  financement_eur: 'Intérêts et frais de financement',
  aleas_eur: 'Provision pour aléas',
  autres_couts_eur: 'Autres coûts',
} as const;
const money = { type: 'number', minimum: 0, maximum: 1e12 };
const pctField = (description: string) => ({ type: 'number', minimum: 0, maximum: 100, description });
export const CHAT_BILAN_SCHEMA = {
  type: 'object' as const, // QUALITE-1 : littéral attendu par ToolDef.input_schema (valeur inchangée)
  properties: {
    titre: { type: 'string', description: 'Nom du projet ou de la variante.' },
    // ── BILAN-2 : MODE PROGRAMME (sdp_m2 fourni) — le moteur calcule TOUS les postes ──
    sdp_m2: { type: 'number', exclusiveMinimum: 0, maximum: 1e7, description: 'MODE PROGRAMME (à privilégier dès qu’une SDP est connue) : surface de plancher. Le moteur passe à la SHAB, convertit le prix TTC en HT et calcule frais d’acquisition, travaux, honoraires, DO, aléas, taxe d’aménagement + RAP, commercialisation et financement. Ne passe alors AUCUN montant de poste ni recettes_eur.' },
    base_prix_vente: { type: 'string', enum: ['TTC', 'HT'], description: 'Base du prix de vente au m², SEULEMENT si l’utilisateur l’a dite. Absente : prix retenu TTC (usage) et question posée par l’outil.' },
    tva_vente_pct: { type: 'number', minimum: 0, maximum: 20, description: 'TVA des ventes libres si l’utilisateur l’indique (5,5 en ANRU/QPV ou PSLA). Défaut 20.' },
    surface_habitable_m2: { type: 'number', exclusiveMinimum: 0, maximum: 1e7, description: 'SHAB vendue, si l’utilisateur la donne (sinon SDP × ratio).' },
    ratio_shab_sdp: { type: 'number', exclusiveMinimum: 0, maximum: 1, description: 'Ratio SHAB/SDP si l’utilisateur le donne.' },
    nombre_logements: { type: 'integer', minimum: 1, maximum: 100000, description: 'Nombre de logements SEULEMENT si l’utilisateur l’a dit (sinon le moteur l’estime).' },
    part_lls_pct: pctField('Part de logements sociaux (servitude de mixité) si elle s’applique, en % du nombre de logements.'),
    logements_lls: { type: 'integer', minimum: 0, maximum: 100000, description: 'Nombre de logements sociaux si l’utilisateur le donne.' },
    prix_lls_m2_ht_eur: { ...money, description: 'Prix HT au m² SHAB de la vente en bloc des logements sociaux au bailleur (prix plafonné). Absent avec des LLS : bilan bloquant, l’outil donne le prix d’équilibre.' },
    tva_lls_pct: { type: 'number', minimum: 0, maximum: 20, description: 'TVA de la vente en bloc des LLS (10 ou 5,5).' },
    regime_acquisition: { type: 'string', enum: ['promoteur', 'droit_commun'], description: 'promoteur (défaut : assujetti TVA avec engagement de construire, droit fixe) ou droit_commun (droits de mutation).' },
    cout_travaux_eur_m2_sdp: { ...money, description: 'Coût des travaux HT au m² de SDP (de l’utilisateur ou de get_couts_construction).' },
    cout_travaux_source: { type: 'string', description: 'Source du coût des travaux si ce n’est pas l’utilisateur (ex. « get_couts_construction, barème Mimmoza indexé BT01 »).' },
    commune_insee: { type: 'string', description: 'Code INSEE de la commune (valeur de la taxe d’aménagement en Île-de-France).' },
    taux_ta_communal_pct: pctField('Taux communal de la taxe d’aménagement s’il est connu (outil ou utilisateur).'),
    taux_ta_departemental_pct: pctField('Taux départemental de la taxe d’aménagement s’il est connu.'),
    moe_pct: pctField('Honoraires de MOE en % des travaux, si l’utilisateur le donne.'),
    assurance_do_pct: pctField('Assurance dommages-ouvrage en % des travaux, si l’utilisateur le donne.'),
    aleas_pct: pctField('Aléas en % des travaux, si l’utilisateur le donne.'),
    commercialisation_pct: pctField('Commercialisation en % du CA HT, si l’utilisateur le donne.'),
    // ── BANQUE-MOTEUR-1 / BANQUE-FUSION-5 : postes bancaires, frais de structure, appels de fonds VEFA (mode programme) ──
    // Absents : 0 € comme avant, signalés « à chiffrer » dans data.postes_a_chiffrer ; jamais de valeur par défaut.
    garantie_financiere_achevement_pct_ca_ht: pctField('Mode programme : garantie financière d’achèvement en % du CA HT, SEULEMENT si l’utilisateur la donne.'),
    // BANQUE-GFA-CHAT-1 : montant forfaitaire, exclusif du % (les deux ensemble : refus).
    garantie_financiere_achevement_eur: { ...money, description: 'Mode programme : garantie financière d’achèvement en MONTANT total (€), SEULEMENT si l’utilisateur la donne en euros ; jamais avec garantie_financiere_achevement_pct_ca_ht.' },
    commission_engagement_pct: pctField('Mode programme : commission d’engagement du crédit en % du plafond du crédit, SEULEMENT si l’utilisateur la donne (avec plafond_credit_eur).'),
    plafond_credit_eur: { ...money, description: 'Mode programme : plafond du crédit d’accompagnement accordé ou demandé, SEULEMENT si l’utilisateur le donne.' },
    frais_bancaires_eur: { ...money, description: 'Mode programme : frais bancaires (dossier, garanties) en total HT, SEULEMENT si l’utilisateur les donne ; 0 seulement s’il le confirme.' },
    frais_structure_eur: { ...money, description: 'Mode programme : frais de structure du promoteur en forfait HT, SEULEMENT si l’utilisateur les donne.' },
    frais_structure_pct_ca_ht: pctField('Mode programme : frais de structure en % du CA HT, SEULEMENT si l’utilisateur les donne.'),
    appels_fonds_vefa: { type: 'string', enum: ['avancement', 'jalons'], description: 'Mode programme : appels de fonds VEFA. avancement (défaut) = au prorata des travaux ; jalons = paliers de l’art. R261-14 du CCH, seulement avec les deux avancements ci-dessous donnés par l’utilisateur.' },
    avancement_fondations_pct_duree_travaux: pctField('Mode programme : avancement (en % de la durée des travaux) à l’achèvement des fondations, selon le planning donné par l’utilisateur.'),
    avancement_hors_eau_pct_duree_travaux: pctField('Mode programme : avancement (en % de la durée des travaux) à la mise hors d’eau, selon le planning donné par l’utilisateur.'),
    // ── Mode déclaré (sans sdp_m2) : montants totaux fournis par l’utilisateur ──
    base_montants: { type: 'string', enum: ['HT', 'TTC'], description: 'Mode déclaré : base commune confirmée par l’utilisateur. Aucune conversion de TVA implicite des coûts.' },
    recettes_eur: { ...money, description: 'Mode déclaré : recettes totales de vente du programme, pas un revenu annuel d’exploitation.' },
    surface_vendable_m2: { type: 'number', exclusiveMinimum: 0, maximum: 1e8, description: 'Mode déclaré : surface habitable vendue (SHAB), pas la SDP.' },
    prix_vente_m2_eur: { ...money, description: 'Prix de vente au m² de surface habitable (logements libres). Base : base_prix_vente (défaut TTC, converti en HT).' },
    ...Object.fromEntries(Object.entries(COST_FIELDS).map(([key, label]) => [key, { ...money, description: key === 'foncier_eur'
      ? 'Prix d’acquisition du terrain (les deux modes).'
      : key === 'travaux_eur' ? `${label} : total HT donné par l’utilisateur (les deux modes ; en mode programme, remplace le coût au m²).`
      : `${label} (mode déclaré seulement) : total, sans double compte. Zéro uniquement si confirmé ou explicitement exclu par l’utilisateur.` }])),
    // BANQUE-GFA-CHAT-1 (consigne À VALIDER PAR ALBÉ) : en mode programme, l'apport entre dans la trésorerie du moteur.
    fonds_propres_eur: { ...money, description: 'Apport en fonds propres, SEULEMENT si l’utilisateur le donne. Mode programme : apport du porteur dans la trésorerie du moteur (le crédit finance le reste ; TRI des fonds propres calculé). Mode déclaré : ratio résultat / fonds propres seulement, sans TRI.' },
    marge_cible_pct: { type: 'number', minimum: 0, exclusiveMaximum: 100, description: 'Facultatif, cible sur chiffre d’affaires.' },
    hypotheses: { type: 'array', items: { type: 'string' }, description: 'Hypothèses, sources des montants et exclusions explicitement acceptées. N’invente aucun montant.' },
  },
};

/**
 * BILAN-DUREES-1 — champs de durée du bilan programme, ajoutés au schéma SEULEMENT quand l'interrupteur
 * COPILOT_BILAN_DUREES est « actif » (CHAT_BILAN_SCHEMA_DUREES). Éteint : CHAT_BILAN_SCHEMA d'avant, à l'octet.
 */
const dureeField = (description: string) => ({ type: 'number', minimum: 0, maximum: 240, description: `${description} En mois, SEULEMENT si l’utilisateur l’a dite (sinon le moteur suppose une durée et l’outil te dit de la faire confirmer).` });
export const CHAMPS_DUREES = {
  duree_acquisition_mois: dureeField('Mode programme : durée de la promesse de vente jusqu’au dépôt du permis (montage, études).'),
  duree_permis_mois: dureeField('Mode programme : durée d’instruction et d’obtention du permis de construire.'),
  duree_purge_recours_mois: dureeField('Mode programme : délai de purge des recours des tiers et du retrait, jusqu’à l’acte d’acquisition.'),
  duree_travaux_mois: dureeField('Mode programme : durée des travaux jusqu’à la livraison.'),
  duree_commercialisation_mois: dureeField('Mode programme : durée de commercialisation (ventes).'),
  taux_credit_pct: { type: 'number', minimum: 0, maximum: 30, description: 'Mode programme : taux annuel du crédit promoteur en %, si l’utilisateur le donne.' },
  date_debut_operation: { type: 'string', pattern: '^[0-9]{4}-[0-9]{2}$', description: 'Mode programme : mois de signature de la promesse (AAAA-MM), si l’utilisateur le donne, pour dater le calendrier.' },
} as const;
export const CHAT_BILAN_SCHEMA_DUREES = {
  ...CHAT_BILAN_SCHEMA,
  properties: { ...CHAT_BILAN_SCHEMA.properties, ...CHAMPS_DUREES },
};
/**
 * CHIFFRAGE-CONTROLE-1 — champs du contrôle du coût des travaux, ajoutés au schéma SEULEMENT quand l'interrupteur
 * COPILOT_CHIFFRAGE_CONTROLE est « actif » (voir copilot-chat/agent/bilan-durees.ts). Tous facultatifs : absents, le
 * contrôle suppose (et le dit) un collectif de gamme standard, zone et niveaux non connus.
 */
export const CHAMPS_CONTROLE_COUT = {
  typologie_construction: { type: 'string', enum: ['collectif', 'individuel_groupe', 'maison_individuelle'], description: 'Mode programme : typologie des logements construits, si elle est connue (programme, variante retenue ou utilisateur).' },
  niveaux: { type: 'integer', minimum: 1, maximum: 60, description: 'Mode programme : nombre de niveaux, rez-de-chaussée compris (R+2 = 3), si connu.' },
  gamme_prestations: { type: 'string', enum: ['economique', 'standard', 'premium'], description: 'Mode programme : niveau de prestations, SEULEMENT si l’utilisateur l’a dit.' },
  zone_abc: { type: 'string', enum: ['A bis', 'A', 'B1', 'B2', 'C'], description: 'Mode programme : zone ABC de la commune, si un outil ou l’utilisateur l’a donnée.' },
  places_sous_sol: { type: 'integer', minimum: 0, maximum: 10000, description: 'Mode programme : nombre de places de stationnement en sous-sol prévues (programme, PLU ou utilisateur), si connu.' },
} as const;
/**
 * Options de calcul. Absentes : comportement d'avant.
 * `durees` (BILAN-DUREES-1) ; `hypothesesCout` (CHIFFRAGE-1, voir plus bas). Fusion BILAN-COUT-UI-1 : un seul type
 * pour les deux, sinon l'appel `{ durees: true }` de copilot-chat/index.ts aurait éteint les hypothèses de coût.
 */
export interface OptionsBilan { readonly durees?: boolean; readonly hypothesesCout?: boolean; readonly controleCout?: boolean; readonly sousSol?: boolean; readonly tresorerie?: boolean }
const CLES_DUREES = [
  ['duree_acquisition_mois', 'dureeAcquisitionMois'], ['duree_permis_mois', 'dureePermisMois'], ['duree_purge_recours_mois', 'dureePurgeMois'],
  ['duree_travaux_mois', 'dureeTravauxMois'], ['duree_commercialisation_mois', 'dureeCommercialisationMois'],
] as const;

const round = (v: number) => Math.sign(v) * Math.round((Math.abs(v) + Number.EPSILON) * 100) / 100;
/** BILAN-2 : postes déclarés refusés en mode programme (le moteur les calcule). */
const POSTES_CALCULES_PAR_LE_MOTEUR = ['frais_acquisition_eur', 'honoraires_eur', 'assurances_eur', 'taxes_eur', 'commercialisation_eur', 'financement_eur', 'aleas_eur', 'recettes_eur', 'surface_vendable_m2', 'base_montants'] as const;
/** BILAN-2 : coquille corrigée — la source ne répète plus « avant fiscalité » (le libellé du résultat le dit déjà). */
const SOURCE_DECLARE = 'Moteur partagé Bilan Mimmoza — montants déclarés';
const SOURCE_PROGRAMME = 'Moteur de bilan unique Mimmoza — bilan programme (SDP → SHAB, prix TTC → HT)';

/**
 * BRANCHEMENTS-CHAT-1 — complément du bilan programme venu du CONTEXTE de la page (jamais de l'entrée d'outil du modèle) :
 * DPGF de la maquette → `travauxParLot` (prioritaire dans le moteur unique), taux d'aléas de la DPGF si l'utilisateur n'en
 * a pas donné. Absent (défaut) : bilan STRICTEMENT identique à avant.
 */
export interface ComplementProgramme {
  readonly travauxParLot: { readonly lots: readonly LotTravaux[]; readonly source: string };
  /** Taux d'aléas de la DPGF, en % ; pris seulement si `aleas_pct` n'est pas donné. */
  readonly aleasPct?: number | null;
  /** Phrases à dire (DPGF partielle…), jointes à la sortie dans `travaux_dpgf.notes`. */
  readonly notes?: readonly string[];
  /** CHIFFRAGE-1 : coefficient régional, département et date de valeur de la DPGF, si la page les transmet. */
  readonly dpgf?: ContexteDpgf;
}

/**
 * CHIFFRAGE-1 — options du bilan du chat. `hypothesesCout` (interrupteur COPILOT_BILAN_HYPOTHESES_COUT, éteint par
 * défaut) : ajoute `cout_travaux` (source du coût, €/m² SDP, coefficient régional, aléas, écart DPGF / ratio, mention
 * « à valider par un économiste ») à la sortie du mode programme. Absent ou faux : sortie d'avant, à l'octet près.
 */
export type OptionsBilanChat = OptionsBilan;
export const optionsBilanChat = (lire: (k: string) => string | undefined): OptionsBilanChat => ({
  ...(bilanHypothesesCoutActif(lire) ? { hypothesesCout: true } : {}),
  // CHIFFRAGE-CONTROLE-1 (COPILOT_CHIFFRAGE_CONTROLE, éteint par défaut : clé absente, sortie d'avant).
  ...(chiffrageControleActif(lire) ? { controleCout: true } : {}),
  // CHIFFRAGE-2 (COPILOT_CHIFFRAGE_SOUS_SOL, éteint par défaut : clé absente, sortie d'avant).
  ...(chiffrageSousSolActif(lire) ? { sousSol: true } : {}),
  // BANQUE-REPRISE-1 (COPILOT_BILAN_TRESORERIE, éteint par défaut : clé absente, sortie d'avant).
  ...(bilanTresorerieActif(lire) ? { tresorerie: true } : {}),
});
/**
 * Options lues dans l'environnement de la fonction Edge quand l'appelant n'en passe pas : `copilot-chat/index.ts` n'est
 * PAS modifié (ses deux appels restent tels quels). Hors Deno (site, tests sans variable) : {} → sortie d'avant.
 */
function optionsDeLEnvironnement(): OptionsBilanChat {
  try {
    const env = (globalThis as { Deno?: { env?: { get(k: string): string | undefined } } }).Deno?.env;
    return env ? optionsBilanChat((k) => env.get(k)) : {};
  } catch { return {}; }
}

function avecComplementProgramme(p: EntreesProgramme, c: ComplementProgramme | null): EntreesProgramme {
  if (!c || !c.travauxParLot.lots.length) return p;
  const aleas = p.taux?.aleasPct === undefined && typeof c.aleasPct === 'number' && Number.isFinite(c.aleasPct) ? c.aleasPct : undefined;
  const source = c.travauxParLot.source;
  return {
    ...p,
    travauxParLot: c.travauxParLot,
    taux: { ...p.taux, ...(aleas !== undefined ? { aleasPct: aleas } : {}) },
    provenances: { ...p.provenances, travauxParLot: 'outil', ...(aleas !== undefined ? { 'taux.aleasPct': 'outil' as const } : {}) },
    sources: { ...p.sources, travauxParLot: source, ...(aleas !== undefined ? { 'taux.aleasPct': `taux d’aléas de la ${source}` } : {}) },
  };
}

/**
 * BANQUE-MOTEUR-1 — entrées ADDITIVES du mode programme (6 postes bancaires / structure, 3 appels de fonds VEFA).
 * BANQUE-FUSION-5 : définies et lues dans bilan/tresorerieProgramme.ts (même lecture pour l'outil et pour le rejeu du
 * dossier de financement côté navigateur) ; réexportées ici sous le même nom. Déclarées dans CHAT_BILAN_SCHEMA.
 */
export { ENTREE_GFA_MONTANT, ENTREES_APPELS_FONDS, ENTREES_POSTES_BANCAIRES } from './bilan/tresorerieProgramme.ts';

/** BANQUE-MOTEUR-1 — options de sortie. `tresorerieMensuelle` : joint `affichage.tresorerie_mensuelle` (réservé à l'écran). */
export interface OptionsSortieBilan { readonly tresorerieMensuelle?: boolean }

/** BILAN-2 — mode programme : tous les montants sortent du moteur unique (bilan/programme.ts). */
// BANQUE-REPRISE-1 : les options de main (interrupteurs) et l'option de sortie de BANQUE-MOTEUR-1 se cumulent.
export function calculerBilanProgramme(input: Record<string, unknown>, complement: ComplementProgramme | null = null, options: OptionsBilan & OptionsSortieBilan = optionsDeLEnvironnement()) {
  const invalid: string[] = [];
  const num = (k: string, max = 1e12): number | undefined => {
    const v = input[k];
    if (v === undefined || v === null) return undefined;
    if (typeof v !== 'number' || !Number.isFinite(v) || v < 0 || v > max) { invalid.push(k); return undefined; }
    return v;
  };
  const interdits = POSTES_CALCULES_PAR_LE_MOTEUR.filter((k) => input[k] !== undefined && input[k] !== null);
  if (interdits.length) {
    return { status: 'error' as const, source: SOURCE_PROGRAMME, message: `Mode programme (sdp_m2) : ne passe pas ${interdits.join(', ')} — le moteur calcule le CA et ces postes. Relance avec les seules données de l’utilisateur (SDP, prix, foncier, logements, LLS, coût des travaux, taux connus).`, data: { invalid: interdits, missing: [] } };
  }
  const sdp = num('sdp_m2', 1e7);
  const base = input.base_prix_vente === 'TTC' || input.base_prix_vente === 'HT' ? input.base_prix_vente : undefined;
  if (input.base_prix_vente !== undefined && !base) invalid.push('base_prix_vente');
  const regime = input.regime_acquisition === 'promoteur' || input.regime_acquisition === 'droit_commun' ? input.regime_acquisition : undefined;
  if (input.regime_acquisition !== undefined && !regime) invalid.push('regime_acquisition');
  const e = {
    prix: num('prix_vente_m2_eur'), tva: num('tva_vente_pct', 20), shab: num('surface_habitable_m2', 1e7), ratio: num('ratio_shab_sdp', 1),
    nb: num('nombre_logements', 1e5), partLls: num('part_lls_pct', 100), nbLls: num('logements_lls', 1e5), prixLls: num('prix_lls_m2_ht_eur'), tvaLls: num('tva_lls_pct', 20),
    foncier: num('foncier_eur'), cout: num('cout_travaux_eur_m2_sdp'), travaux: num('travaux_eur'), autres: num('autres_couts_eur'),
    tc: num('taux_ta_communal_pct', 100), td: num('taux_ta_departemental_pct', 100),
    moe: num('moe_pct', 100), doPct: num('assurance_do_pct', 100), aleas: num('aleas_pct', 100), com: num('commercialisation_pct', 100),
    fp: num('fonds_propres_eur'), cible: num('marge_cible_pct', 99.99),
  };
  // BILAN-DUREES-1 (options.durees seulement ; sinon ces clés sont ignorées comme avant).
  const planning: Record<string, number> = {};
  let tauxCredit: number | undefined;
  let debutOperation: string | null = null;
  if (options.durees) {
    for (const [cle, cleMoteur] of CLES_DUREES) { const v = num(cle, 240); if (v !== undefined) planning[cleMoteur] = v; }
    tauxCredit = num('taux_credit_pct', 30);
    const d = input.date_debut_operation;
    if (d !== undefined && d !== null) { if (typeof d === 'string' && /^\d{4}-(0[1-9]|1[0-2])$/.test(d)) debutOperation = d; else invalid.push('date_debut_operation (AAAA-MM)'); }
  }
  // BANQUE-MOTEUR-1 : postes bancaires / structure et appels de fonds VEFA (absents : rien ne change).
  // BANQUE-FUSION-5 : lecture partagée avec le rejeu du dossier de financement (même ordre, mêmes bornes, mêmes refus).
  // BANQUE-GFA-CHAT-1 : GFA en % ET en € → refus clair (une seule forme).
  const { postesBancaires, appelsFondsVefa } = lireEntreesBanque(input, num, () => invalid.push('appels_fonds_vefa (avancement ou jalons)'), () => invalid.push(MOTIF_GFA_DOUBLE));
  // BANQUE-REPRISE-1 : champs banque de la sortie (voir INTERRUPTEUR_BILAN_TRESORERIE).
  const sortieBanque = !!(options.tresorerie ?? optionsDeLEnvironnement().tresorerie) || !!options.tresorerieMensuelle || !!postesBancaires || !!appelsFondsVefa;
  if (!sdp || sdp <= 0) invalid.push('sdp_m2 strictement positive');
  if (e.autres !== undefined && e.autres > 0) invalid.push('autres_couts_eur (non pris en compte en mode programme : à signaler à l’utilisateur)');
  if (invalid.length) return { status: 'error' as const, source: SOURCE_PROGRAMME, message: 'Corriger les données avant de calculer.', data: { invalid, missing: [] } };
  const coutSource = typeof input.cout_travaux_source === 'string' && input.cout_travaux_source.trim() ? input.cout_travaux_source.trim().slice(0, 160) : null;
  const idf = estIleDeFrance(typeof input.commune_insee === 'string' ? input.commune_insee : null);
  const provenances: Partial<Record<string, ProvenanceProgramme>> = coutSource ? { coutTravauxEurM2Sdp: 'outil' } : {};
  // FAISA-SUITE-1 (F-4) : SHAB et logements posés par le SERVEUR depuis la variante retenue (champ réservé, retiré de
  // toute entrée du modèle par la boucle) → provenance « outil » et source dite. Absent : rien ne change.
  const vr = input._variante_retenue as { source?: unknown } | null | undefined;
  const srcVariante = vr && typeof vr === 'object' && typeof vr.source === 'string' && vr.source.trim() ? vr.source.trim().slice(0, 400) : null;
  if (srcVariante) { provenances.shabM2 = 'outil'; provenances.nombreLogements = 'outil'; }
  const pSaisi: EntreesProgramme = {
    titre: typeof input.titre === 'string' ? input.titre : 'Bilan promoteur',
    sdpM2: sdp!, prixVenteEurM2: e.prix ?? null, basePrixVente: base, tvaVentePct: e.tva,
    shabM2: e.shab, ratioShabSdp: e.ratio, nombreLogements: e.nb,
    lls: { partPct: e.partLls, nombre: e.nbLls, prixEurM2Ht: e.prixLls, tvaPct: e.tvaLls },
    foncierEur: e.foncier ?? null, regimeAcquisition: regime,
    coutTravauxEurM2Sdp: e.cout, travauxEur: e.travaux,
    taxeAmenagement: { tauxCommunalPct: e.tc, tauxDepartementalPct: e.td, ileDeFrance: idf === true },
    taux: { moePct: e.moe, assuranceDoPct: e.doPct, aleasPct: e.aleas, commercialisationPctCa: e.com },
    fondsPropresEur: e.fp, margeCiblePct: e.cible,
    provenances, sources: { ...(coutSource ? { coutTravauxEurM2Sdp: coutSource } : {}), ...(srcVariante ? { shabM2: srcVariante, nombreLogements: srcVariante } : {}) },
    ...(Object.keys(planning).length ? { planning } : {}),
    ...(tauxCredit !== undefined ? { tauxCreditPct: tauxCredit } : {}),
    // BILAN-DUREES-1 — À VALIDER PAR ALBÉ : ventes à partir de l'obtention du permis (règle d'usage proposée ; le moteur
    // les fait partir du mois 0, dès la promesse). Seulement interrupteur allumé.
    ...(options.durees ? { debutCommercialisation: 'permis' as const } : {}),
    ...(debutOperation ? { debut: debutOperation } : {}),
    ...(postesBancaires ? { postesBancaires } : {}),
    ...(appelsFondsVefa ? { appelsFondsVefa } : {}),
  };
  // CHIFFRAGE-2 (COPILOT_CHIFFRAGE_SOUS_SOL, éteint : `sousSol` est null et `p0` EST `pSaisi`, même objet) : places en
  // sous-sol déclarées et aucun poste de stationnement → poste « Stationnements » = places × coût par place [H].
  // Jamais avec une DPGF de la maquette (le sous-sol peut déjà y être chiffré). Ajouté AVANT le complément : `p !== p0`
  // continue de signifier « DPGF du contexte appliquée ».
  const sousSol = (options.sousSol ?? optionsDeLEnvironnement().sousSol) ? sousSolACompter(input.places_sous_sol, !!complement?.travauxParLot.lots.length) : null;
  const p0: EntreesProgramme = sousSol ? {
    ...pSaisi, stationnementsEur: sousSol.montant_eur,
    provenances: { ...pSaisi.provenances, stationnementsEur: 'defaut' }, sources: { ...pSaisi.sources, stationnementsEur: sousSol.source },
  } : pSaisi;
  // BRANCHEMENTS-CHAT-1 : sans complément, `p` EST `p0` (même objet).
  const p = avecComplementProgramme(p0, complement);
  const travauxDpgf = p !== p0 && complement ? { travaux_dpgf: { corps_etat: complement.travauxParLot.lots.length, source: complement.travauxParLot.source, notes: [...(complement.notes ?? [])] } } : {};
  if (p.foncierEur === null) {
    return { status: 'partial' as const, source: SOURCE_PROGRAMME, message: 'Demander uniquement le prix d’acquisition du terrain (ou proposer le bilan à rebours de projet_bilan). Aucun montant.', data: { missing: ['Prix d’acquisition du terrain'], question_unique: 'Quel prix d’acquisition du terrain retenez-vous ?', chiffres_recus: input } };
  }
  const r = bilanProgramme(p, options.tresorerieMensuelle ? { tresorerieMensuelle: true } : {});
  const hypothesesTexte = [
    ...r.hypotheses.map((h) => `${h.libelle} : ${typeof h.valeur === 'number' ? String(h.valeur).replace('.', ',') : h.valeur}${h.unite ? ` ${h.unite}` : ''} — ${h.provenance === 'utilisateur' ? 'donnée utilisateur' : h.source}`),
    ...(Array.isArray(input.hypotheses) ? input.hypotheses.filter((x): x is string => typeof x === 'string') : []),
  ];
  if (r.statut !== 'ok' || !r.bilan || !r.scenarios || !r.seuil) {
    return {
      status: 'partial' as const, source: SOURCE_PROGRAMME,
      message: r.statut === 'bloquant'
        ? 'BILAN BLOQUANT : logements sociaux sans prix. Présente le programme et le calcul exact de « bloquant_lls » (a_citer), puis pose UNE question : question_unique. Aucun autre chiffre.'
        : 'Demander uniquement la donnée manquante (question_unique). Aucun montant.',
      data: { missing: r.manques, question_unique: r.question_unique, programme: r.programme, ...(r.bloquant_lls ? { bloquant_lls: r.bloquant_lls } : {}), hypotheses: hypothesesTexte, reserves: r.reserves, a_citer: r.a_citer, chiffres_recus: input, ...travauxDpgf },
    };
  }
  const b = r.bilan;
  const sc = r.scenarios;
  const fp = e.fp !== undefined && e.fp > 0 ? e.fp : undefined;
  const scenarios = sc.map((s) => ({
    label: s.label, recettes_eur: s.recettes_eur, cout_total_eur: s.cout_total_eur, resultat_eur: s.resultat_eur, marge_sur_ca_pct: s.marge_sur_ca_pct,
    ecart_resultat_base_eur: s.ecart_resultat_base_eur, travaux_eur: s.travaux_eur, honoraires_eur: s.honoraires_eur, commercialisation_eur: s.commercialisation_eur, financier_eur: s.financier_eur,
    ...(fp ? { resultat_sur_fonds_propres_pct: Math.round(s.resultat_eur / fp * 1000) / 10 } : {}),
    ...(s.cible_atteinte !== undefined ? { cible_atteinte: s.cible_atteinte } : {}),
  }));
  const pire = scenarios.reduce((m, x) => (x.resultat_eur < m.resultat_eur ? x : m));
  // BILAN-DUREES-1 : calendrier et frais financiers expliqués (aucun montant du bilan ne change).
  const cal = options.durees ? calendrierEtFraisFinanciers(p) : null;
  const aCiterDurees: Record<string, string> = {};
  if (cal) {
    for (const d of cal.calendrier.durees) aCiterDurees[`duree.${d.cle}`] = `${d.mois} mois${d.provenance === 'defaut' ? ` ${MARQUE_H}` : ''}`;
    aCiterDurees['calendrier.duree_operation_mois'] = `${cal.calendrier.duree_operation_mois} mois`;
    aCiterDurees['financier.interets_eur'] = enEurosChat(cal.frais_financiers.interets_eur);
    aCiterDurees['financier.portage_foncier_eur'] = enEurosChat(cal.frais_financiers.dont_portage_foncier_eur);
    aCiterDurees['financier.cout_mois_permis_supplementaire_eur'] = enEurosChat(cal.frais_financiers.cout_mois_permis_supplementaire_eur);
  }
  const messageDurees = cal ? ` CALENDRIER : présente les phases de « calendrier » (promesse, permis, purge des recours, travaux, commercialisation) et la durée totale ; explique les frais financiers avec « frais_financiers_detail.explication » (intérêts, dont portage du foncier, coût d’un mois de permis en plus).${cal.durees_supposees.length ? ' Pour chaque durée par défaut, dis-le tel quel avec « durees_supposees » (ex. « J’ai supposé 6 mois pour… — dites-moi si c’est différent ») ; si l’utilisateur donne une autre durée, relance l’outil avec le champ duree_*_mois correspondant.' : ''}` : '';
  // CHIFFRAGE-1 (interrupteur éteint : `cout` est null, rien n'est ajouté ni changé). Aucun montant du bilan n'est touché.
  // Fusion BILAN-COUT-UI-1 : option non précisée (ex. `{ durees: true }`) → interrupteur lu dans l'environnement ; `false` éteint.
  const cout = (options.hypothesesCout ?? optionsDeLEnvironnement().hypothesesCout) ? hypothesesCout({ programme: p, sansDpgf: p0, bilan: b, hypotheses: r.hypotheses, defautsMoteur: r.hypotheses_moteur_par_defaut ?? [], dpgf: p !== p0 ? complement?.dpgf ?? null : null }) : null;
  // CHIFFRAGE-CONTROLE-1 (interrupteur éteint : `controle` est null, rien n'est ajouté ni changé). Aucun montant du bilan
  // n'est touché : le coût retenu est comparé à une fourchette, et la marge est REJOUÉE par le même moteur au centre et en
  // haut de la fourchette — seulement quand le coût vient d'un ratio au m² (une DPGF ou un montant donné ne sont pas rejoués).
  const controle = (options.controleCout ?? optionsDeLEnvironnement().controleCout) ? controleDuBilan(input, p, b) : null;
  return {
    status: 'ok' as const, source: SOURCE_PROGRAMME,
    message: (sousSol ? `STATIONNEMENT EN SOUS-SOL : dis « sous_sol_compte.phrase » telle quelle (poste ajouté au bilan, hypothèse à valider). ` : '') + (controle ? 'CONTRÔLE DU COÛT DES TRAVAUX : dis d’abord les phrases de « controle_cout.phrases » telles quelles (verdict face à la fourchette de référence, hypothèses du contrôle, marge rejouée, sous-sol), sans rien recalculer ; un verdict « sous_fourchette » se dit en premier, avant la marge. ' : '') + (cout ? 'COÛT DES TRAVAUX : dis les phrases de « cout_travaux.phrases » telles quelles (source du coût, coefficient régional, aléas, écart éventuel, mention « à valider par un économiste de la construction »). ' : '') + 'BILAN PROGRAMME calculé par le moteur unique. Cite les montants de « a_citer » TELS QUELS (arrondis une seule fois par le moteur ; aucun recalcul, aucun autre arrondi). Dis que le prix de vente est retenu TTC et converti en HT (sauf base donnée), que le CA porte sur la SHAB (SDP × ratio), marque [H] chaque hypothèse par défaut, puis pose UNE question : question_unique s’il y en a une. Résultat avant impôt sur les sociétés.' + messageDurees,
    data: {
      kind: 'chat_bilan_vente_v1', mode: 'programme', titre: p.titre,
      base_montants: 'HT', programme: r.programme,
      recettes_detail: b.recettes, recettes_ttc_eur: b.ca_ttc_eur, tva_collectee_eur: b.tva_collectee_eur,
      postes: b.postes.map((x) => ({ label: x.label, montant_eur: x.montant_eur, formule: x.formule })),
      totaux_sections_eur: b.totaux_sections_eur,
      recettes_eur: b.ca_ht_eur, cout_total_eur: b.cout_total_eur, resultat_eur: b.resultat_eur, marge_sur_ca_pct: b.marge_sur_ca_pct,
      seuil_equilibre_recettes_eur: r.seuil.ca_ht_eur, surface_vendable_m2: r.programme.shab_m2, prix_equilibre_m2_eur: r.seuil.prix_equilibre_m2_shab_ht_eur,
      ...(r.seuil.prix_equilibre_libre_m2_ttc_eur !== null ? { prix_equilibre_libre_m2_eur: r.seuil.prix_equilibre_libre_m2_ttc_eur } : {}),
      ...(fp ? { fonds_propres_eur: fp, resultat_sur_fonds_propres_pct: Math.round(b.resultat_eur / fp * 1000) / 10 } : {}),
      ...(e.cible !== undefined ? { marge_cible_pct: e.cible, ecart_cible_points: Math.round((b.marge_sur_ca_pct - e.cible) * 10) / 10 } : {}),
      scenarios,
      synthese_scenarios: {
        nombre_scenarios: scenarios.length,
        nombre_resultats_positifs: scenarios.filter((x) => x.resultat_eur > 0).length,
        nombre_resultats_nuls: scenarios.filter((x) => x.resultat_eur === 0).length,
        nombre_resultats_negatifs: scenarios.filter((x) => x.resultat_eur < 0).length,
        scenario_minimum: { label: pire.label, resultat_eur: pire.resultat_eur, marge_sur_ca_pct: pire.marge_sur_ca_pct },
        interpretation: 'Chaque scénario rejoue le moteur : les coûts proportionnels (commercialisation, honoraires, DO, aléas, VRD) et les intérêts y sont recalculés.',
      },
      hypotheses: hypothesesTexte,
      hypotheses_detail: r.hypotheses,
      hypotheses_moteur_par_defaut: r.hypotheses_moteur_par_defaut ?? [],
      question_unique: r.question_unique,
      a_citer: cal ? { ...r.a_citer, ...aCiterDurees } : r.a_citer,
      reserves: r.reserves,
      chiffres_entree: input,
      ...travauxDpgf,
      ...(cal ? { calendrier: cal.calendrier, frais_financiers_detail: cal.frais_financiers, durees_supposees: cal.durees_supposees } : {}),
      ...(cout ? { cout_travaux: cout } : {}),
      ...(controle ? { controle_cout: controle } : {}),
      ...(sousSol ? { sous_sol_compte: sousSol } : {}),
      // BANQUE-MOTEUR-1 (champs ajoutés, compacts ; aucun montant existant ne change)
      // BANQUE-REPRISE-1 : seulement interrupteur allumé, entrée banque saisie ou détail mensuel demandé (sortieBanque).
      ...(sortieBanque && r.tresorerie ? { tresorerie: r.tresorerie } : {}),
      ...(sortieBanque ? { postes_a_chiffrer: r.postes_a_chiffrer ?? [] } : {}),
      ...(sortieBanque && r.appels_fonds_vefa ? { appels_fonds_vefa: r.appels_fonds_vefa } : {}),
    },
    // BANQUE-MOTEUR-1 : réservé à l'écran, seulement sur demande (copilot-chat devra le retirer avant le modèle).
    ...(r.tresorerie_mensuelle ? { affichage: { tresorerie_mensuelle: r.tresorerie_mensuelle } } : {}),
  };
}

/**
 * BANQUE-MOTEUR-1 — pour l'écran (dossier de financement, tableur) : rejoue l'outil sur ses données d'entrée
 * (`data.chiffres_entree`) avec le détail mensuel. MÊME code et même lecture des champs que l'outil : pas de
 * duplication côté front. null si le bilan n'est pas complet. `complement` : DPGF du contexte, si l'outil l'a reçue.
 */
export function tresorerieDepuisChiffresEntree(chiffres: Record<string, unknown>, complement: ComplementProgramme | null = null) {
  if (chiffres.sdp_m2 === undefined || chiffres.sdp_m2 === null) return null;
  // BANQUE-REPRISE-1 : mêmes interrupteurs que l'outil (environnement), plus le détail mensuel.
  const s = calculerBilanProgramme(chiffres, complement, { ...optionsDeLEnvironnement(), tresorerieMensuelle: true });
  if (s.status !== 'ok' || !('affichage' in s) || !s.affichage) return null;
  const d = s.data as { tresorerie?: unknown; postes_a_chiffrer?: unknown; appels_fonds_vefa?: unknown; cout_total_eur: number; recettes_eur: number; resultat_eur: number };
  return {
    tresorerie: d.tresorerie, tresorerie_mensuelle: s.affichage.tresorerie_mensuelle, postes_a_chiffrer: d.postes_a_chiffrer, appels_fonds_vefa: d.appels_fonds_vefa,
    controle: { recettes_eur: d.recettes_eur, cout_total_eur: d.cout_total_eur, resultat_eur: d.resultat_eur },
  };
}

/** CHIFFRAGE-CONTROLE-1 — lecture sans confiance des champs du contrôle (valeur illisible : non connue) et contrôle. */
function controleDuBilan(input: Record<string, unknown>, p: EntreesProgramme, b: NonNullable<ReturnType<typeof bilanProgramme>['bilan']>) {
  const parmi = <T extends string>(v: unknown, admis: readonly T[]): T | null => (typeof v === 'string' && (admis as readonly string[]).includes(v) ? v as T : null);
  const entier = (v: unknown, max: number): number | null => (typeof v === 'number' && Number.isInteger(v) && v >= 0 && v <= max ? v : null);
  const ratio = !(p.travauxParLot?.lots.length) && !(typeof p.travauxEur === 'number' && p.travauxEur > 0);
  return controlerCoutTravaux({
    sdpM2: p.sdpM2, bilan: b,
    typologie: parmi<TypologieControle>(input.typologie_construction, ['collectif', 'individuel_groupe', 'maison_individuelle']),
    niveaux: entier(input.niveaux, 60) || null,
    gamme: parmi<GammeControle>(input.gamme_prestations, ['economique', 'standard', 'premium']),
    zoneAbc: typeof input.zone_abc === 'string' ? input.zone_abc : null,
    placesSousSol: entier(input.places_sous_sol, 10000),
    rejouer: ratio ? (c) => {
      const r = bilanProgramme({ ...p, coutTravauxEurM2Sdp: c });
      return r.statut === 'ok' && r.bilan ? { resultat_eur: r.bilan.resultat_eur, marge_sur_ca_pct: r.bilan.marge_sur_ca_pct } : null;
    } : null,
  });
}

/**
 * Outil calculer_bilan_financier. BILAN-2 : une SDP fournie → mode programme (le moteur unique calcule tous les postes).
 * Type de retour = celui du mode déclaré (inchangé pour les appelants typés : fiche, export, mission à la carte) ; la
 * sortie programme porte les mêmes champs lus par la fiche (kind, base_montants, postes, recettes_eur, cout_total_eur,
 * resultat_eur, marge_sur_ca_pct, scenarios, hypotheses, reserves) ; son type exact est celui de calculerBilanProgramme.
 */
export function calculateChatBilan(input: Record<string, unknown>, complement: ComplementProgramme | null = null, options: OptionsBilan = optionsDeLEnvironnement()): ReturnType<typeof calculerBilanDeclare> {
  if (input.sdp_m2 !== undefined && input.sdp_m2 !== null) return calculerBilanProgramme(input, complement, options) as unknown as ReturnType<typeof calculerBilanDeclare>;
  return calculerBilanDeclare(input);
}

/** Mode déclaré : montants totaux fournis par l'utilisateur (comportement d'origine, sensibilités BILAN-2). */
function calculerBilanDeclare(input: Record<string, unknown>) {
  const source = SOURCE_DECLARE;
  const missing: string[] = [];
  const invalid: string[] = [];
  const read = (key: string, label: string, required = true) => {
    const raw = input[key];
    if (raw === undefined || raw === null) { if (required) missing.push(label); return undefined; }
    if (typeof raw !== 'number' || !Number.isFinite(raw) || raw < 0 || raw > 1e12) { invalid.push(label); return undefined; }
    return raw;
  };
  const costs = Object.entries(COST_FIELDS).map(([key, label]) => ({ key, label, amount: read(key, label) }));
  const revenue = read('recettes_eur', 'Recettes totales de vente', false);
  const area = read('surface_vendable_m2', 'Surface vendable', false);
  const price = read('prix_vente_m2_eur', 'Prix de vente au m²', false);
  const equity = read('fonds_propres_eur', 'Fonds propres', false);
  const target = read('marge_cible_pct', 'Marge cible', false);
  const tvaVente = read('tva_vente_pct', 'TVA des ventes', false);
  if (area === 0) invalid.push('Surface vendable strictement positive');
  if (target !== undefined && target >= 100) invalid.push('Marge cible inférieure à 100 %');
  if (input.base_montants !== 'HT' && input.base_montants !== 'TTC') missing.push('Base commune des montants : HT ou TTC');
  if (input.base_prix_vente !== undefined && input.base_prix_vente !== 'HT' && input.base_prix_vente !== 'TTC') invalid.push('Base du prix de vente : HT ou TTC');
  // BILAN-2 : un prix de vente au m² est TTC sauf mention contraire ; en base HT, il est converti (TVA 20 % par défaut).
  const basePrix: 'HT' | 'TTC' = input.base_prix_vente === 'HT' ? 'HT' : 'TTC';
  const basePrixConfirmee = input.base_prix_vente === 'HT' || input.base_prix_vente === 'TTC';
  const tauxVente = tvaVente !== undefined && tvaVente <= 20 ? tvaVente : 20;
  const conversion = price !== undefined && input.base_montants === 'HT' && basePrix === 'TTC' ? 1 / (1 + tauxVente / 100) : 1;
  const derivedRevenue = area !== undefined && price !== undefined ? area * price * conversion : undefined;
  const ca = revenue ?? derivedRevenue;
  if (ca === undefined) missing.push('Recettes totales de vente, ou surface vendable et prix de vente au m²');
  if (ca !== undefined && (!Number.isFinite(ca) || ca <= 0 || ca > 1e12)) invalid.push('Recettes totales de vente strictement positives et au plus 1 000 milliards d’euros');
  if (revenue !== undefined && derivedRevenue !== undefined && Math.abs(revenue - derivedRevenue) > Math.max(1, revenue * 0.001)) invalid.push(`Recettes totales incohérentes avec surface × prix${conversion !== 1 ? ' (prix TTC converti en HT)' : ''} : préciser quelle base retenir`);
  if (input.hypotheses !== undefined && (!Array.isArray(input.hypotheses) || input.hypotheses.some((v) => typeof v !== 'string'))) invalid.push('Hypothèses textuelles');
  if (invalid.length) return { status: 'error' as const, source, message: 'Corriger les données avant de calculer.', data: { invalid, missing } };
  if (missing.length) return { status: 'partial' as const, source, message: 'Demander uniquement les données manquantes. Aucun poste absent ne vaut zéro ; un bilan partiel ne permet pas de conclure sur la marge.', data: { missing, chiffres_recus: input } };

  // Même calcul de solde et de marge que la page Bilan. Aucun barème,
  // pourcentage ni intérêt forfaitaire n’est appliqué en plus des totaux.
  const amounts = Object.fromEntries(costs.map((cost) => [cost.key, cost.amount!]));
  const totalCosts = costs.reduce((sum, cost) => sum + cost.amount!, 0);
  // BILAN-2 : sensibilités — la commercialisation suit le CA ; honoraires, assurances (DO) et aléas suivent les travaux.
  const suitTravaux = amounts.travaux_eur + amounts.honoraires_eur + amounts.assurances_eur + amounts.aleas_eur;
  const compute = (revenueFactor = 1, worksFactor = 1) => computeFinancialBalance(ca! * revenueFactor,
    totalCosts + amounts.commercialisation_eur * (revenueFactor - 1) + suitTravaux * (worksFactor - 1), area);
  const pf = compute();
  const scenario = (label: string, revenueFactor: number, worksFactor: number) => {
    const result = compute(revenueFactor, worksFactor);
    return { label, recettes_eur: round(result.caTotal), cout_total_eur: round(result.coutTotal), resultat_eur: round(result.marge), marge_sur_ca_pct: round(result.margePct),
      ecart_resultat_base_eur: round(result.marge - pf.marge),
      ...(pf.marge > 0 ? { baisse_resultat_base_pct: round((pf.marge - result.marge) / pf.marge * 100) } : {}),
      ...(equity && equity > 0 ? { resultat_sur_fonds_propres_pct: round(result.marge / equity * 100) } : {}),
      ...(area ? { prix_vente_m2_eur: round(result.caTotal / area) } : {}),
      ...(target !== undefined ? { cible_atteinte: result.margePct >= target } : {}) };
  };
  const targetRevenue = target !== undefined ? pf.coutTotal / (1 - target / 100) : undefined;
  const targetLevers = target !== undefined && targetRevenue !== undefined ? {
    cible_atteinte: pf.margePct >= target,
    resultat_cible_a_recettes_constantes_eur: round(pf.caTotal * target / 100),
    cout_max_a_recettes_constantes_eur: round(pf.caTotal * (1 - target / 100)),
    economies_necessaires_a_recettes_constantes_eur: round(Math.max(0, pf.coutTotal - pf.caTotal * (1 - target / 100))),
    recettes_cibles_a_couts_constants_eur: round(targetRevenue),
    hausse_recettes_necessaire_eur: round(Math.max(0, targetRevenue - pf.caTotal)),
    hausse_recettes_necessaire_pct: round(Math.max(0, (targetRevenue / pf.caTotal - 1) * 100)),
    ...(area ? {
      prix_vente_cible_a_surface_et_couts_constants_m2_eur: round(targetRevenue / area),
      hausse_prix_necessaire_m2_eur: round(Math.max(0, (targetRevenue - pf.caTotal) / area)),
      // Arrondi supérieur : le seuil affiché ne doit pas rester sous la cible.
      surface_cible_a_prix_et_couts_constants_m2: Math.ceil(targetRevenue / (pf.caTotal / area) * 100) / 100,
      surface_supplementaire_a_prix_et_couts_constants_m2: Math.ceil(Math.max(0, targetRevenue / (pf.caTotal / area) - area) * 100) / 100,
    } : {}),
    reserve: 'Leviers alternatifs. Une hausse des recettes est calculée à coûts constants ; une économie à recettes constantes. La surface cible est uniquement mathématique : sans validation PLU, programme et coûts des m² supplémentaires, ce n’est pas une recommandation de construction.',
  } : undefined;
  const scenarios = [scenario('Base déclarée', 1, 1), scenario('Ventes −5 %', 0.95, 1), scenario('Travaux +10 %', 1, 1.1), scenario('Ventes −5 % et travaux +10 %', 0.95, 1.1)];
  const worst = scenarios.reduce((lowest, item) => item.resultat_eur < lowest.resultat_eur ? item : lowest);
  const summary = {
    nombre_scenarios: scenarios.length,
    nombre_resultats_positifs: scenarios.filter((item) => item.resultat_eur > 0).length,
    nombre_resultats_nuls: scenarios.filter((item) => item.resultat_eur === 0).length,
    nombre_resultats_negatifs: scenarios.filter((item) => item.resultat_eur < 0).length,
    ...(target !== undefined ? { nombre_cibles_atteintes: scenarios.filter((item) => item.cible_atteinte).length } : {}),
    scenario_minimum: { label: worst.label, resultat_eur: worst.resultat_eur, marge_sur_ca_pct: worst.marge_sur_ca_pct },
    part_travaux_dans_couts_pct: pf.coutTotal > 0 ? round(amounts.travaux_eur / pf.coutTotal * 100) : null,
    interpretation: 'Décrire le signe des quatre résultats et leur écart à la cible. Un résultat positif sous la cible reste positif. Quantifier la réserve de résultat ; ne pas la qualifier de quasi nulle sans seuil défini. La pondération d’un coût ne prouve pas sa probabilité de dépassement. Les leviers de prix et de coûts sont des possibilités arithmétiques ; leur priorité nécessite marché, devis et calendrier.',
  };
  // T3.5 — mode ombre : le moteur de bilan unique refait l'addition et journalise l'écart. Rien de renvoyé ne change.
  try {
    const montantsOmbre = { ...amounts, recettes: ca! } as unknown as MontantsTchat;
    executerOmbre('chatBilan', empreinte(montantsOmbre), () => ombreTchat(montantsOmbre, {
      recettes_eur: round(pf.caTotal), cout_total_eur: round(pf.coutTotal), resultat_eur: round(pf.marge), marge_sur_ca_pct: round(pf.margePct),
    }));
  } catch { /* le mode ombre ne casse jamais l'outil */ }
  const notePrix = price !== undefined && revenue === undefined
    ? [conversion !== 1
      ? `Prix de vente ${price} €/m² retenu TTC${basePrixConfirmee ? '' : ' [H] (base non précisée : usage de la promotion)'}, converti en HT (TVA ${tauxVente} %).`
      : `Prix de vente ${price} €/m² pris en base ${input.base_montants === 'TTC' ? 'TTC' : 'HT'}${basePrixConfirmee ? '' : ' [H]'}.`]
    : [];
  return {
    status: 'ok' as const, source,
    message: 'Restituer uniquement les chiffres calculés ici, y compris leviers et ratios des scénarios. Aucun calcul supplémentaire de mémoire. Les économies se lisent à recettes constantes, les recettes cibles à coûts constants : ce sont des options distinctes. La surface cible mathématique ne prouve pas la constructibilité et doit garder sa réserve. Un ratio sur fonds propres non annualisé ne permet pas de juger une rémunération du risque suffisante ou insuffisante sans durée et exigences de l’utilisateur. Résultat avant impôt sur les sociétés, pas une validation de faisabilité ni un bénéfice net fiscal. Si une SDP est connue, préférer le mode programme (sdp_m2).',
    data: {
      kind: 'chat_bilan_vente_v1', mode: 'declare', titre: typeof input.titre === 'string' ? input.titre : 'Bilan prévisionnel',
      chiffres_entree: { ...amounts, recettes_eur: ca, base_montants: input.base_montants,
        ...(area !== undefined ? { surface_vendable_m2: area } : {}),
        ...(equity !== undefined ? { fonds_propres_eur: equity } : {}),
        ...(target !== undefined ? { marge_cible_pct: target } : {}) },
      base_montants: input.base_montants, postes: costs.map((cost) => ({ label: cost.label, montant_eur: round(cost.amount!) })),
      recettes_eur: round(pf.caTotal), cout_total_eur: round(pf.coutTotal), resultat_eur: round(pf.marge), marge_sur_ca_pct: round(pf.margePct),
      seuil_equilibre_recettes_eur: round(pf.coutTotal),
      ...(area ? { surface_vendable_m2: area, prix_equilibre_m2_eur: round(pf.coutTotal / area) } : {}),
      ...(equity && equity > 0 ? { fonds_propres_eur: equity, resultat_sur_fonds_propres_pct: round(pf.marge / equity * 100) } : {}),
      ...(target !== undefined ? { marge_cible_pct: target, ecart_cible_points: round(pf.margePct - target), recettes_pour_marge_cible_eur: round(pf.coutTotal / (1 - target / 100)) } : {}),
      ...(targetLevers ? { leviers_marge_cible: targetLevers } : {}),
      scenarios, synthese_scenarios: summary,
      ...(price !== undefined && revenue === undefined && !basePrixConfirmee ? { question_unique: `Le prix de ${price} €/m² est-il TTC (retenu ici, TVA ${tauxVente} %) ou HT ?` } : {}),
      hypotheses: [...notePrix, ...((input.hypotheses as string[] | undefined) ?? [])],
      reserves: [
        'Montants déclarés : vérifier que chaque coût est complet et compté une seule fois. Le zéro est une exclusion explicite, pas une donnée manquante.',
        input.base_montants === 'TTC' ? 'Bilan en TTC : solde avant traitement de la TVA collectée et récupérable ; ce n’est pas une marge économique HT.' : 'Base HT / nette de TVA récupérable déclarée : seul un prix de vente au m² TTC est converti en HT.',
        'Résultat avant impôt sur les bénéfices. TRI et trésorerie non calculés sans calendrier des encaissements, décaissements et financements.',
        'Sensibilités : la commercialisation suit les recettes ; honoraires, assurances et aléas suivent les travaux (taux implicites des montants déclarés) ; les autres coûts restent fixes. Elles ne prédisent pas le marché.',
      ],
    },
  };
}
