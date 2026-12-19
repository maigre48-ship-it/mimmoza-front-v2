// supabase/functions/copilot-chat/agent/mission-m13b.ts
// =============================================================================
// M17-RESERVE-1 (lot 2) — exécutant PRÉPARÉ de M13b « Trésorerie et TRI » de la mission à la carte : plan de trésorerie
// MENSUEL du bilan de M13 (appels de fonds VEFA encaissés, décaissements, apports de fonds propres, tirages et
// remboursements du crédit, encours, trésorerie fin de mois), besoin maximal, encours maximal du crédit, TRI de
// l'opération et TRI des fonds propres, contrôle des plafonds R261-14 et postes bancaires à chiffrer.
//
// Aucun calcul nouveau : MÊME moteur (bilanProgramme, BANQUE-MOTEUR-1 / BANQUE-REPRISE-1), MÊMES entrées que le bilan
// de M13 (gardées par M13 dans `entrees_tresorerie`, interrupteur allumé seulement), même foncier (charge foncière
// admissible ou prix saisi). Le bilan rejoué doit redonner À L'EURO le CA, le coût et le résultat de M13 ; sinon panne
// (jamais deux bilans différents). Les postes bancaires et les appels de fonds par jalons ne sont pris que s'ils sont
// SAISIS (lecture partagée `lireEntreesBanque`) ; jamais supposés.
//
// INTERRUPTEUR : COPILOT_MISSION_M13B_TRESORERIE=actif (ÉTEINT par défaut ; lu par _shared/mission-carte/sans-amont.ts).
// Éteint : M13 ne garde rien de plus, M13b n'a pas d'exécutant (rien ne change). Allumé, M13b n'est JAMAIS appelé tant
// que la grille active déclare M13b « bientôt » (le devis l'écarte, la base refuse tout devis qui le contient).
// M13B-TRESORERIE-1 (18/12/2026) : M13b rendu livrable (même interrupteur) — calendrier calé sur les durées du bilan de M13
// (acquisition, permis, purge, travaux, commercialisation ; source ou [H] par durée), dépenses par nature et recettes VEFA par
// période, plan de financement (fonds propres, crédit, appels de fonds VEFA, GFA), frais financiers expliqués, VAN de
// l'opération et des fonds propres (taux saisissables, sinon [H]), variante indicative d'apport [H] quand aucun apport n'est
// saisi (bilan de M13 intact). M17 cite M13b s'il est livré dans la mission.
// TRI-SIGNIFICATIF-1 (19/12/2026) : règle de lecture du TRI (non significatif au-delà de SEUIL_TRI_SIGNIFICATIF_PCT, ou
// quand le capital engagé est nul ou très faible devant le résultat) et indicateurs robustes (marge sur CA, marge sur prix
// de revient, résultat / besoin maximal, durée de portage, pic de crédit). Interrupteur COPILOT_TRI_SIGNIFICATIF=actif
// (ÉTEINT par défaut) ; éteint : blocs et données d'avant à l'octet. Aucun calcul du moteur changé : le TRI brut reste
// dans `tresorerie` et dans `tri_significatif.*.tri_brut`.
// Module pur (aucune E/S ; l'interrupteur est lu à l'exécution, lecteur injectable).
// =============================================================================

import { fnv1a, jsonCanonique, MENTION_PROFESSIONNEL } from '../../_shared/billing/catalogue.ts';
import type { Bloc } from '../../_shared/conversation/blocs.ts';
import { PanneModule, type ContexteExecution, type Executeur, type Prealable, type ResultatModule } from '../../_shared/mission-carte/execution.ts';
import { bilanProgramme, enEuros, type EntreesProgramme } from '../../_shared/finance/bilan/programme.ts';
import { lireEntreesBanque, type EntreesBanqueLues } from '../../_shared/finance/bilan/tresorerieProgramme.ts';
import { calendrierEtFraisFinanciers } from '../../_shared/finance/bilan/calendrier.ts';
import { van } from '../../_shared/finance/bilan/tri.ts';
import type { TriSortie } from '../../_shared/finance/bilan/tresorerieProgramme.ts';
import { lireEnv as lireInterrupteur, valeurInterrupteur } from '../../_shared/config/interrupteurs.ts';
import { texteReserveProgramme } from './mission-carte-documents.ts';

type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj => (v && typeof v === 'object' && !Array.isArray(v) ? v as Obj : {});
const nb = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const tx = (v: unknown, max = 400): string | null => (typeof v === 'string' && v.trim() ? v.trim().replace(/\s+/g, ' ').slice(0, max) : null);
const e0 = (v: number) => enEuros(Math.round(v));
const pctFr = (v: number) => `${String(Math.round(v * 100) / 100).replace('.', ',')} %`;

/** Données gardées par M13 (interrupteur allumé) : entrées EXACTES du bilan transmis et foncier retenu. */
export interface EntreesTresorerieM13 {
  readonly entrees: EntreesProgramme;
  readonly foncier_eur: number;
  readonly foncier: 'charge_admissible' | 'prix_saisi';
}

/** Ce que M13 range dans ses données quand M13b est allumé (sinon rien : M13 d'avant). Pure. */
export function entreesTresorerieDeM13(entrees: EntreesProgramme, foncierEur: number, prixSaisi: boolean): { entrees_tresorerie: EntreesTresorerieM13 } {
  return { entrees_tresorerie: { entrees, foncier_eur: foncierEur, foncier: prixSaisi ? 'prix_saisi' : 'charge_admissible' } };
}

/** Clé de saisie de l'apport en fonds propres (même nom que l'entrée de `calculer_bilan_financier`). */
export const CLE_FONDS_PROPRES = 'fonds_propres_eur';

/**
 * M13B-TRESORERIE-1 — taux d'actualisation de la VAN, saisissables (% par an) : opération et fonds propres. Sans saisie :
 *   · opération : taux annuel du crédit RETENU par le bilan (même hypothèse que les intérêts, [H] si défaut du moteur) —
 *     la VAN dit alors ce que l'opération crée au-delà du coût de son financement ;
 *   · fonds propres : TAUX_ACTUALISATION_FP_A_VALIDER, hypothèse [H] À FIXER PAR ALBÉ (aucune source publique : rentabilité
 *     exigée par l'investisseur, propre à chaque promoteur).
 */
export const CLE_TAUX_ACTUALISATION_PROJET = 'taux_actualisation_projet_pct';
export const CLE_TAUX_ACTUALISATION_FP = 'taux_actualisation_fonds_propres_pct';
export const TAUX_ACTUALISATION_FP_A_VALIDER = 15;
/**
 * M13B-TRESORERIE-1 — sans apport saisi, le moteur porte tout le besoin par le crédit (aucun TRI des fonds propres). M13b
 * montre ALORS, à part et sans toucher au bilan de M13, une VARIANTE indicative où l'apport vaut cette part du coût total HT
 * (hypothèse [H] À FIXER PAR ALBÉ : ordre de grandeur demandé par les banques, aucune source publique retenue).
 */
export const PART_FONDS_PROPRES_A_VALIDER = 10;

/**
 * Préalable de M13b : entrées banque SAISIES par l'utilisateur (postes bancaires, appels de fonds VEFA, apport), lues
 * par la MÊME fonction que l'outil et le dossier du site (`lireEntreesBanque`). Rien de saisi : undefined. Une valeur
 * illisible est ignorée et dite (jamais corrigée). Pure.
 */
export const prealableM13b: Prealable = ({ saisies }) => {
  const invalides: string[] = [];
  const num = (k: string, max: number): number | undefined => {
    const v = saisies[k];
    if (v === undefined || v === null) return undefined;
    if (typeof v !== 'number' || !Number.isFinite(v) || v < 0 || v > max) { invalides.push(k); return undefined; }
    return v;
  };
  let gfaDouble = false;
  const lues: EntreesBanqueLues = lireEntreesBanque(saisies, num, () => invalides.push('appels_fonds_vefa'), () => { gfaDouble = true; });
  const fp = num(CLE_FONDS_PROPRES, 1e12);
  // M13B-TRESORERIE-1 : taux d'actualisation saisis (absents : clés absentes, préalable d'avant).
  const tap = num(CLE_TAUX_ACTUALISATION_PROJET, 100);
  const taf = num(CLE_TAUX_ACTUALISATION_FP, 100);
  const out: Obj = {
    ...(lues.postesBancaires && !gfaDouble ? { postesBancaires: lues.postesBancaires } : {}),
    ...(lues.appelsFondsVefa ? { appelsFondsVefa: lues.appelsFondsVefa } : {}),
    ...(fp !== undefined ? { fondsPropresEur: fp } : {}),
    ...(tap !== undefined ? { tauxActualisationProjetPct: tap } : {}),
    ...(taf !== undefined ? { tauxActualisationFpPct: taf } : {}),
    ...(invalides.length ? { invalides } : {}),
    ...(gfaDouble ? { gfa_double: true } : {}),
  };
  return Promise.resolve(Object.keys(out).length ? out : undefined);
};

// ── TRI-SIGNIFICATIF-1 ─────────────────────────────────────────────────────────────────────────────────────────────
/** Interrupteur (ÉTEINT par défaut ; seule la valeur « actif » allume, secret individuel ou liste COPILOT_INTERRUPTEURS). */
export const INTERRUPTEUR_TRI_SIGNIFICATIF = 'COPILOT_TRI_SIGNIFICATIF';
export function triSignificatifActif(lire?: (k: string) => string | undefined): boolean {
  return (lire ? valeurInterrupteur(lire, INTERRUPTEUR_TRI_SIGNIFICATIF) : lireInterrupteur(INTERRUPTEUR_TRI_SIGNIFICATIF)) === 'actif';
}
/**
 * Règle de lecture du TRI — HYPOTHÈSES [H] À VALIDER PAR ALBÉ (aucune norme publique ne fixe de seuil ; usage de la
 * promotion : on juge une opération d'abord sur sa marge et son besoin en fonds propres, le TRI n'ayant de sens que sur
 * un capital réellement engagé). Un TRI (annualisé, déjà calculé par le moteur) est dit NON SIGNIFICATIF quand :
 *   1. il dépasse SEUIL_TRI_SIGNIFICATIF_PCT % par an ; ou
 *   2. le résultat est positif et le capital engagé (besoin maximal de trésorerie pour l'opération, apport pour les fonds
 *      propres) est nul ou inférieur à PART_CAPITAL_MIN_DU_RESULTAT_PCT % du résultat (multiple résultat / capital > 10).
 * Un TRI négatif ou faible (perte, marge mince) reste toujours affiché : il est significatif.
 */
export const SEUIL_TRI_SIGNIFICATIF_PCT = 100;
export const PART_CAPITAL_MIN_DU_RESULTAT_PCT = 10;

export interface JugementTri {
  /** TRI tel que calculé par le moteur (inchangé). */
  readonly tri_brut: TriSortie;
  /** null : TRI non calculable (rien à juger). */
  readonly significatif: boolean | null;
  /** Motifs courts (dossier banque) ; vide si significatif. */
  readonly motifs: readonly string[];
  /** Texte affiché dans la cellule du module. */
  readonly affichage: string;
}

const multipleFr = (v: number) => `${String(Math.round(v * 100) / 100).replace('.', ',')} fois`;

/** Juge un TRI déjà calculé (aucun recalcul). `capitalEur` : capital engagé ; `libelleCapital` : son nom. Pure. */
export function jugerTri(tri: TriSortie, capitalEur: number, resultatEur: number, libelleCapital: string, complement = ''): JugementTri {
  const v = tri.valeur_pct;
  if (v === null) return { tri_brut: tri, significatif: null, motifs: [], affichage: `non calculable (${tri.motif ?? 'motif non donné'})` };
  const motifs: string[] = [];
  if (v > SEUIL_TRI_SIGNIFICATIF_PCT) motifs.push(`au-delà de ${SEUIL_TRI_SIGNIFICATIF_PCT} % par an [H]`);
  if (resultatEur > 0 && !(capitalEur > 0.5)) motifs.push(`${libelleCapital} nul`);
  else if (resultatEur > 0 && capitalEur < resultatEur * PART_CAPITAL_MIN_DU_RESULTAT_PCT / 100) motifs.push(`${libelleCapital} inférieur à ${PART_CAPITAL_MIN_DU_RESULTAT_PCT} % du résultat [H]`);
  if (!motifs.length) return { tri_brut: tri, significatif: true, motifs, affichage: pctFr(v) };
  const ctx = capitalEur > 0.5 ? `${libelleCapital} ${e0(capitalEur)} pour un résultat de ${e0(resultatEur)} (${multipleFr(resultatEur / capitalEur)})` : `${libelleCapital} nul pour un résultat de ${e0(resultatEur)}`;
  return {
    tri_brut: tri, significatif: false, motifs,
    affichage: `non significatif (${pctFr(v)} calculé : ${motifs.join(' ; ')}) — ${ctx} ; le crédit et les appels de fonds VEFA portent l’essentiel de l’opération, lisez plutôt les indicateurs robustes${complement}`,
  };
}

export interface IndicateursRobustes {
  readonly marge_sur_ca_pct: number | null;
  readonly marge_sur_prix_revient_pct: number | null;
  /** Résultat / besoin maximal de trésorerie (null si aucun besoin). */
  readonly multiple_resultat_sur_besoin_max: number | null;
  /** Mois où la trésorerie cumulée de l'opération (hors financement) est négative : durée pendant laquelle il faut la financer. */
  readonly duree_portage_mois: number;
  readonly portage_premier_mois: number | null;
  readonly portage_dernier_mois: number | null;
  readonly pic_credit_eur: number;
  readonly besoin_max_tresorerie_eur: number;
  readonly duree_operation_mois: number;
}

/** Indicateurs robustes, tirés du bilan et de la trésorerie DÉJÀ calculés (aucun calcul du moteur). Pure. */
export function indicateursRobustes(
  b: { readonly ca_ht_eur: number; readonly cout_total_eur: number; readonly resultat_eur: number },
  t: { readonly besoin_max_tresorerie_eur: number; readonly credit_max_encours_eur: number; readonly duree_operation_mois: number },
  mois: readonly Obj[],
): IndicateursRobustes {
  const r2 = (x: number) => Math.round(x * 100) / 100;
  const enBesoin = mois.map((m, i) => ((nb(m.cumulOperation) ?? 0) < -0.5 ? (nb(m.mois) ?? i) + 1 : null)).filter((x): x is number => x !== null);
  return {
    marge_sur_ca_pct: b.ca_ht_eur > 0 ? r2(b.resultat_eur / b.ca_ht_eur * 100) : null,
    marge_sur_prix_revient_pct: b.cout_total_eur > 0 ? r2(b.resultat_eur / b.cout_total_eur * 100) : null,
    multiple_resultat_sur_besoin_max: t.besoin_max_tresorerie_eur > 0.5 ? r2(b.resultat_eur / t.besoin_max_tresorerie_eur) : null,
    duree_portage_mois: enBesoin.length,
    portage_premier_mois: enBesoin.length ? enBesoin[0] : null,
    portage_dernier_mois: enBesoin.length ? enBesoin[enBesoin.length - 1] : null,
    pic_credit_eur: t.credit_max_encours_eur,
    besoin_max_tresorerie_eur: t.besoin_max_tresorerie_eur,
    duree_operation_mois: t.duree_operation_mois,
  };
}

/** Lignes du tableau « Indicateurs robustes » (markdown). Pure. */
export function lignesIndicateursRobustes(x: IndicateursRobustes): string[] {
  const p = (v: number | null) => (v === null ? 'non calculable' : pctFr(v));
  return [
    '\n**Indicateurs robustes** (à lire avant le TRI : ils ne dépendent ni de l’apport ni du rythme des appels de fonds)',
    '| Indicateur | Valeur |\n|---|---|',
    `| Marge sur chiffre d’affaires HT | ${p(x.marge_sur_ca_pct)} |`,
    `| Marge sur prix de revient HT | ${p(x.marge_sur_prix_revient_pct)} |`,
    `| Résultat / besoin maximal de trésorerie | ${x.multiple_resultat_sur_besoin_max === null ? 'non calculable (aucun besoin de trésorerie)' : multipleFr(x.multiple_resultat_sur_besoin_max)} (besoin maximal ${e0(x.besoin_max_tresorerie_eur)}) |`,
    `| Durée de portage (mois où l’opération doit être financée) | ${x.duree_portage_mois} mois${x.portage_premier_mois !== null ? ` (mois ${x.portage_premier_mois} à ${x.portage_dernier_mois})` : ''} sur ${x.duree_operation_mois} |`,
    `| Pic de crédit (encours maximal) | ${e0(x.pic_credit_eur)} |`,
    `\nLecture du TRI [H] : « non significatif » au-delà de ${SEUIL_TRI_SIGNIFICATIF_PCT} % par an, ou quand le capital engagé est nul ou inférieur à ${PART_CAPITAL_MIN_DU_RESULTAT_PCT} % du résultat (seuils Mimmoza à valider, aucune norme publique) ; la valeur calculée reste rappelée.`,
  ];
}

const ligneMois = (m: Obj): string => {
  const n = (k: string) => nb(m[k]) ?? 0;
  return `| ${String(n('mois') + 1)}${tx(m.date, 10) ? ` (${tx(m.date, 10)})` : ''} | ${e0(n('encaissements'))} | ${e0(n('decaissementsOperation'))} | ${e0(n('fraisFinanciers'))} | ${e0(n('apportFondsPropres'))} | ${e0(n('tirageCredit'))} | ${e0(n('remboursementCredit'))} | ${e0(n('encoursCredit'))} | ${e0(n('tresorerieFinDeMois'))} | ${Math.round(n('ventesCumuleesPct'))} % | ${Math.round(n('avancementTravauxPct'))} % |`;
};

/** M13B-TRESORERIE-1 — VAN (€, arrondie) de flux MENSUELS à un taux ANNUEL (%) : mois 0 non actualisé, taux mensuel
 *  équivalent (1 + a)^(1/12) − 1 — même convention que le TRI annualisé du moteur (tri.ts). Pure. */
export function vanAnnuelle(flux: readonly number[], tauxAnnuelPct: number): number {
  return Math.round(van(flux, Math.pow(1 + tauxAnnuelPct / 100, 1 / 12) - 1)) || 0;
}
/** Flux de l'opération (encaissements − décaissements, hors financement) et des fonds propres (distribution − apports). */
const fluxOperation = (mois: readonly Obj[]) => mois.map((m) => nb(m.fluxOperation) ?? 0);
const fluxFondsPropres = (mois: readonly Obj[]) => mois.map((m) => (nb(m.distributionFondsPropres) ?? 0) - (nb(m.apportFondsPropres) ?? 0));
const aDesApports = (mois: readonly Obj[]) => mois.some((m) => (nb(m.apportFondsPropres) ?? 0) > 0.005);

const NATURES = [['foncier', 'Foncier'], ['travaux', 'Travaux'], ['honoraires', 'Honoraires et études'], ['taxes', 'Taxes'], ['commercial', 'Commercialisation'], ['structure', 'Structure']] as const;
const CLE_DUREE_PHASE: Readonly<Record<string, string>> = { acquisition: 'dureeAcquisitionMois', permis: 'dureePermisMois', purge: 'dureePurgeMois', travaux: 'dureeTravauxMois', commercialisation: 'dureeCommercialisationMois' };

/** Dépenses (par nature) et recettes cumulées sur 3 périodes du calendrier : avant l'acte, acte → livraison, après. Pure. */
export function depensesParPeriode(mois: readonly Obj[], moisActe: number, livraison: number): { libelle: string; de: number; a: number; encaissements_eur: number; frais_financiers_eur: number; natures_eur: Record<string, number> }[] {
  const fin = mois.length;
  const periodes = [
    { libelle: 'Avant l’acte (promesse, permis, purge)', de: 0, a: Math.min(moisActe, fin) },
    { libelle: 'De l’acte à la livraison (travaux)', de: Math.min(moisActe, fin), a: Math.min(livraison, fin) },
    { libelle: 'Après la livraison (solde des ventes)', de: Math.min(livraison, fin), a: fin },
  ];
  return periodes.filter((x) => x.a > x.de).map((x) => {
    const tranche = mois.slice(x.de, x.a);
    const somme = (f: (m: Obj) => number) => Math.round(tranche.reduce((s, m) => s + f(m), 0));
    const natures_eur: Record<string, number> = {};
    for (const [k] of NATURES) natures_eur[k] = somme((m) => nb(obj(m.decaissementsParNature)[k]) ?? 0);
    return { ...x, encaissements_eur: somme((m) => nb(m.encaissements) ?? 0), frais_financiers_eur: somme((m) => nb(m.fraisFinanciers) ?? 0), natures_eur };
  });
}

/** M13b — plan de trésorerie mensuel du bilan de M13 (même moteur, mêmes entrées). */
export function executeurM13b(o: { readonly triSignificatif?: boolean; readonly lire?: (k: string) => string | undefined } = {}): Executeur {
  return (c: ContexteExecution) => Promise.resolve().then((): ResultatModule => {
    // TRI-SIGNIFICATIF-1 : lu à l'exécution (éteint : sortie d'avant à l'octet).
    const triSig = o.triSignificatif ?? triSignificatifActif(o.lire);
    const d13 = obj(c.livres.get('M13')?.donnees);
    const et = obj(d13.entrees_tresorerie);
    const entrees = obj(et.entrees) as unknown as EntreesProgramme;
    const foncier = nb(et.foncier_eur);
    if (!c.livres.get('M13')?.blocs.length) throw new PanneModule('bilan promoteur non livré dans cette mission (M13) : aucune trésorerie sans bilan');
    if (foncier === null || !(foncier > 0) || !nb(entrees.sdpM2)) throw new PanneModule('entrées du bilan de M13 non transmises (bilan à rebours sans foncier positif, ou M13 calculé avant l’ouverture de M13b) : la trésorerie n’est pas calculée');
    const bp = obj(obj(d13.bilan_programme).data);
    const prixSaisi = et.foncier === 'prix_saisi';
    const base: EntreesProgramme = { ...entrees, foncierEur: foncier, provenances: { ...(entrees.provenances ?? {}), foncierEur: prixSaisi ? 'utilisateur' : 'outil' } };
    // Contrôle : sans saisie banque, le moteur redonne À L'EURO le bilan transmis par M13.
    const r0 = bilanProgramme(base);
    if (r0.statut !== 'ok' || !r0.bilan || r0.bilan.ca_ht_eur !== nb(bp.recettes_eur) || r0.bilan.cout_total_eur !== nb(bp.cout_total_eur) || r0.bilan.resultat_eur !== nb(bp.resultat_eur)) {
      throw new PanneModule('le bilan rejoué ne redonne pas celui de M13 (CA, coût, résultat) : aucune trésorerie sur un autre bilan');
    }
    const pre = obj(c.prealable);
    const saisie = !!(pre.postesBancaires || pre.appelsFondsVefa || nb(pre.fondsPropresEur) !== null);
    const entreesT: EntreesProgramme = {
      ...base,
      ...(pre.postesBancaires ? { postesBancaires: pre.postesBancaires as EntreesProgramme['postesBancaires'] } : {}),
      ...(pre.appelsFondsVefa ? { appelsFondsVefa: pre.appelsFondsVefa as EntreesProgramme['appelsFondsVefa'] } : {}),
      ...(nb(pre.fondsPropresEur) !== null ? { fondsPropresEur: nb(pre.fondsPropresEur)! } : {}),
    };
    const r = saisie ? bilanProgramme(entreesT, { tresorerieMensuelle: true }) : bilanProgramme(base, { tresorerieMensuelle: true });
    if (r.statut !== 'ok' || !r.bilan || !r.tresorerie || !r.tresorerie_mensuelle) throw new PanneModule('trésorerie non calculable par le moteur');
    const t = r.tresorerie;
    const mois = r.tresorerie_mensuelle.mois as unknown as readonly Obj[];
    // M17-RESERVE-1 : M13 calculé sans M06 → même réserve que le dossier banque.
    const pnv = obj(d13.programme_non_verifie);
    const reserve = pnv.sans_m06 === true && tx(pnv.raison_m06) ? texteReserveProgramme(tx(pnv.raison_m06)!) : null;
    const tri = (x: { valeur_pct: number | null; motif: string | null }) => (x.valeur_pct !== null ? pctFr(x.valeur_pct) : `non calculable (${x.motif ?? 'motif non donné'})`);
    const av = r.appels_fonds_vefa;
    const LIB_JALON = { fondations: 'à l’achèvement des fondations', hors_eau: 'à la mise hors d’eau', achevement: 'à l’achèvement' } as const; // M13B-TRESORERIE-1 : « à la mise » (avant : « à l’mise »)
    const postes = r.postes_a_chiffrer ?? [];

    // ── M13B-TRESORERIE-1 : calendrier calé sur les durées du bilan de M13 (mêmes règles que le moteur), VAN, financement ──
    const cf = calendrierEtFraisFinanciers(base);
    if (!cf) throw new PanneModule('calendrier du bilan non calculable : aucune trésorerie');
    const cal = cf.calendrier;
    const phase = (k: string) => cal.phases.find((x) => x.cle === k);
    const moisActe = phase('purge')?.fin_mois ?? 0;
    const livraison = phase('travaux')?.fin_mois ?? mois.length;
    const periodes = depensesParPeriode(mois, moisActe, livraison);
    const tauxCredit = cf.frais_financiers.taux_credit_pct;
    const tauxCreditH = cf.frais_financiers.taux_credit_provenance === 'defaut';
    const tap = nb(pre.tauxActualisationProjetPct);
    const taf = nb(pre.tauxActualisationFpPct);
    const vanOp = { taux_pct: tap ?? tauxCredit, provenance: tap !== null ? 'utilisateur' : tauxCreditH ? 'defaut_taux_credit' : 'taux_credit', valeur_eur: vanAnnuelle(fluxOperation(mois), tap ?? tauxCredit) };
    const tauxFp = taf ?? TAUX_ACTUALISATION_FP_A_VALIDER;
    const vanFp = aDesApports(mois) ? { taux_pct: tauxFp, provenance: taf !== null ? 'utilisateur' : 'defaut', valeur_eur: vanAnnuelle(fluxFondsPropres(mois), tauxFp) } : null;
    const srcVanOp = tap !== null ? 'taux saisi' : `taux du crédit du bilan${tauxCreditH ? ' [H]' : ''}`;
    const srcVanFp = taf !== null ? 'taux saisi' : '[H] rentabilité exigée des fonds propres, à remplacer par la vôtre';
    // Variante indicative : aucun apport SAISI → apport [H] = PART_FONDS_PROPRES_A_VALIDER % du coût total (bilan de M13 intact).
    const sansApportSaisi = nb(entreesT.fondsPropresEur) === null;
    const fpH = Math.round(r.bilan.cout_total_eur * PART_FONDS_PROPRES_A_VALIDER / 100);
    const rv = sansApportSaisi && fpH > 0 ? bilanProgramme({ ...entreesT, fondsPropresEur: fpH }, { tresorerieMensuelle: true }) : null;
    const moisV = rv?.tresorerie_mensuelle?.mois as unknown as readonly Obj[] | undefined;
    const variante = rv && rv.statut === 'ok' && rv.bilan && rv.tresorerie && moisV ? {
      part_cout_total_pct: PART_FONDS_PROPRES_A_VALIDER, apport_eur: fpH,
      fonds_propres_apportes_eur: rv.tresorerie.fonds_propres_apportes_eur, credit_max_encours_eur: rv.tresorerie.credit_max_encours_eur,
      frais_financiers_eur: rv.tresorerie.frais_financiers_eur, resultat_eur: rv.bilan.resultat_eur,
      tri_fonds_propres: rv.tresorerie.tri_fonds_propres, van_fonds_propres: { taux_pct: tauxFp, valeur_eur: vanAnnuelle(fluxFondsPropres(moisV), tauxFp) },
    } : null;
    const gfa = r.bilan.postes.find((x) => x.cle === 'financier.garantie');
    const gfaAChiffrer = postes.some((x) => x.cle === 'financier.garantie');
    const vefaAvantLivraison = Math.round(mois.slice(0, livraison).reduce((s, m) => s + (nb(m.encaissements) ?? 0), 0));
    const dureeDe = (k: string) => cal.durees.find((x) => x.cle === CLE_DUREE_PHASE[k]);
    const moisDe = (de: number, a: number) => (a > de ? `mois ${de + 1} à ${a}` : '—');
    // TRI-SIGNIFICATIF-1 (interrupteur allumé seulement) : jugements des TRI DÉJÀ calculés et indicateurs robustes.
    const js = triSig ? {
      regle: { seuil_tri_pct: SEUIL_TRI_SIGNIFICATIF_PCT, part_capital_min_du_resultat_pct: PART_CAPITAL_MIN_DU_RESULTAT_PCT, statut: 'hypothese_a_valider' as const },
      operation: jugerTri(t.tri_operation, t.besoin_max_tresorerie_eur, r.bilan.resultat_eur, 'besoin maximal de trésorerie', sansApportSaisi ? ' (aucun apport saisi : saisissez votre apport réel)' : ''),
      fonds_propres: jugerTri(t.tri_fonds_propres, t.fonds_propres_apportes_eur, r.bilan.resultat_eur, 'apport de fonds propres'),
      ...(variante ? { variante_fonds_propres: jugerTri(variante.tri_fonds_propres, variante.fonds_propres_apportes_eur, variante.resultat_eur, 'apport de fonds propres') } : {}),
    } : null;
    const robustes = triSig ? indicateursRobustes(r.bilan, t, mois) : null;

    const md = [
      `### Plan de trésorerie mensuel${reserve ? ' — SOUS RÉSERVE (programme non vérifié)' : ''}`,
      ...(reserve ? [`> **Réserve — ${reserve}.**\n`] : []),
      `Bilan de M13 rejoué par le même moteur (CA ${e0(r0.bilan.ca_ht_eur)} HT, coût ${e0(r0.bilan.cout_total_eur)} HT, foncier ${prixSaisi ? 'au prix saisi' : '= charge foncière admissible'} ${e0(foncier)} HT). ${t.base}.`,
      ...(saisie ? [`Avec vos saisies banque : coût ${e0(r.bilan.cout_total_eur)} HT, résultat ${e0(r.bilan.resultat_eur)} HT${r.bilan.cout_total_eur !== r0.bilan.cout_total_eur ? ` (au lieu de ${e0(r0.bilan.resultat_eur)} HT sans elles)` : ''}.`] : []),
      '\n| Indicateur | Valeur |\n|---|---|',
      `| Durée de l’opération | ${t.duree_operation_mois} mois |`,
      `| Besoin maximal de trésorerie | ${e0(t.besoin_max_tresorerie_eur)} |`,
      `| Encours maximal du crédit | ${e0(t.credit_max_encours_eur)} |`,
      `| Fonds propres apportés | ${e0(t.fonds_propres_apportes_eur)}${nb(entreesT.fondsPropresEur) !== null && saisie ? ' (apport saisi, complément éventuel compris)' : ' [H] aucun apport saisi'} |`,
      `| Tirages cumulés du crédit | ${e0(t.tirages_credit_cumules_eur)} |`,
      `| Intérêts sur l’encours | ${e0(t.interets_eur)} |`,
      `| Frais financiers (total du bilan) | ${e0(t.frais_financiers_eur)} |`,
      `| TRI de l’opération | ${js ? js.operation.affichage : tri(t.tri_operation)} |`,
      `| VAN de l’opération (à ${pctFr(vanOp.taux_pct)} par an, ${srcVanOp}) | ${e0(vanOp.valeur_eur)} |`,
      `| TRI des fonds propres | ${js ? js.fonds_propres.affichage : tri(t.tri_fonds_propres)} |`,
      `| VAN des fonds propres | ${vanFp ? `${e0(vanFp.valeur_eur)} (à ${pctFr(vanFp.taux_pct)} par an, ${srcVanFp})` : 'non calculable (aucun apport en fonds propres) — voir la variante ci-dessous'} |`,
      ...(robustes ? lignesIndicateursRobustes(robustes) : []),
      '\n**Plan de financement** (€ HT, au besoin maximal de l’opération)',
      '| Ressource | Montant | Source |\n|---|---|---|',
      `| Fonds propres | ${e0(t.fonds_propres_apportes_eur)} | ${sansApportSaisi ? '[H] aucun apport saisi (un déficit final serait comblé par les fonds propres)' : 'apport saisi'} |`,
      `| Crédit promoteur (encours maximal) | ${e0(t.credit_max_encours_eur)} | taux de ${pctFr(tauxCredit)} par an${tauxCreditH ? ' [H]' : ''}, intérêts sur l’encours réel |`,
      `| Appels de fonds VEFA encaissés avant la livraison | ${e0(vefaAvantLivraison)} | ventes au rythme du bilan [H], plafonds de l’art. R261-14 du CCH |`,
      `| Garantie financière d’achèvement (coût) | ${gfaAChiffrer || !gfa ? 'à chiffrer (0 € compté)' : e0(gfa.montant_eur)} | ${gfaAChiffrer || !gfa ? 'non saisie : demandez le taux à votre banque ou à votre assureur' : 'saisie'} |`,
      '\n**Calendrier** (durées du bilan de M13, mêmes règles que le moteur ; mois 1 = signature de la promesse)',
      '| Phase | Période | Durée | Source |\n|---|---|---|---|',
      ...cal.phases.map((x) => { const d = dureeDe(x.cle); return `| ${x.libelle} | ${moisDe(x.debut_mois, x.fin_mois)} | ${x.duree_mois} mois | ${d ? (d.provenance === 'utilisateur' ? 'donnée de l’utilisateur' : '[H] valeur par défaut du bilan Mimmoza') : 'calcul'} |`; }),
      `Acte d’acquisition (foncier payé) au mois ${moisActe + 1}, livraison à la fin du mois ${livraison} (solde des ventes appelé le mois suivant). ${cal.legende_hypothese ?? ''}`.trim(),
      '\n**Dépenses et recettes par période** (€ HT, sommes des mois arrondies à l’euro)',
      `| Période | Mois | Recettes (VEFA) | ${NATURES.map(([, l]) => l).join(' | ')} | Frais financiers |\n|---|---|---|${NATURES.map(() => '---|').join('')}---|`,
      ...periodes.map((x) => `| ${x.libelle} | ${moisDe(x.de, x.a)} | ${e0(x.encaissements_eur)} | ${NATURES.map(([k]) => e0(x.natures_eur[k])).join(' | ')} | ${e0(x.frais_financiers_eur)} |`),
      ...(!saisie ? [`\n**Frais financiers expliqués** : ${cf.frais_financiers.explication}`] : []),
      ...(variante ? [
        `\n**Variante indicative — apport de fonds propres de ${PART_FONDS_PROPRES_A_VALIDER} % du coût total [H]** (ce n’est PAS le bilan de M13 : l’apport remplace une partie du crédit, donc moins d’intérêts ; saisissez votre apport réel pour le chiffre exact)`,
        '| Indicateur | Variante |\n|---|---|',
        `| Apport de fonds propres | ${e0(variante.fonds_propres_apportes_eur)} |`,
        `| Encours maximal du crédit | ${e0(variante.credit_max_encours_eur)} |`,
        `| Frais financiers | ${e0(variante.frais_financiers_eur)} |`,
        `| Résultat | ${e0(variante.resultat_eur)} HT (M13 : ${e0(r0.bilan.resultat_eur)} HT) |`,
        `| TRI des fonds propres | ${js?.variante_fonds_propres ? js.variante_fonds_propres.affichage : tri(variante.tri_fonds_propres)} |`,
        `| VAN des fonds propres (à ${pctFr(tauxFp)} par an, ${srcVanFp}) | ${e0(variante.van_fonds_propres.valeur_eur)} |`,
      ] : []),
      ...(av ? [
        `\n**Appels de fonds VEFA** (${av.reference}) : mode « ${av.mode === 'jalons' ? 'jalons du chantier' : 'à l’avancement des travaux'} »${av.jalons_indisponibles ? ` — jalons non calculés : ${av.jalons_indisponibles}` : ''}.`,
        ...av.controles.map((x) => `- Plafond ${x.plafond_pct} % ${LIB_JALON[x.jalon]} : ${x.tenu === null ? 'non vérifiable' : `${x.tenu ? 'tenu' : 'DÉPASSÉ'} (au plus ${x.part_max_pct !== null ? pctFr(x.part_max_pct) : '?'} du prix encaissé)`}`),
      ] : []),
      ...(postes.length ? ['\n**Postes attendus par la banque, comptés 0 € faute de saisie** (le prix de revient est sous-estimé d’autant) :', ...postes.map((x) => `- ${x.libelle} : ${x.motif}`)] : []),
      ...(Array.isArray(pre.invalides) && pre.invalides.length ? [`\nValeurs saisies illisibles, non prises : ${(pre.invalides as string[]).join(', ')}.`] : []),
      ...(pre.gfa_double ? ['\nGarantie financière d’achèvement donnée en % ET en € : aucune des deux n’est prise (une seule forme).'] : []),
      '\n**Mois par mois** (€ HT ; encaissements = appels de fonds VEFA des acquéreurs)',
      '| Mois | Encaissements | Décaissements | Frais financiers | Apport FP | Tirage crédit | Remboursement | Encours crédit | Trésorerie fin de mois | Ventes cumulées | Travaux |\n|---|---|---|---|---|---|---|---|---|---|---|',
    ].join('\n');
    const pied = `\nCalendrier, taux du crédit, rythme des ventes et taux d’actualisation : valeurs [H] sauf saisie. _${MENTION_PROFESSIONNEL}_`;
    // Le tableau mensuel vient en dernier ; il est coupé (et la coupure dite) s'il ne tient pas dans le bloc.
    const lignes: string[] = [];
    let taille = md.length + pied.length + 120;
    for (const m of mois.slice(0, 120)) { const l = ligneMois(m); if (taille + l.length + 1 > 19_000) break; lignes.push(l); taille += l.length + 1; }
    const coupe = lignes.length < mois.length ? [`\n_Tableau limité aux ${lignes.length} premiers mois sur ${mois.length} (indicateurs calculés sur toute la durée)._`] : [];
    const markdown = [md, ...lignes, ...coupe, pied].join('\n');
    const bloc: Bloc = { type: 'texte', markdown: markdown.slice(0, 19_000), resume: (js && robustes
      ? `Trésorerie : besoin maximal ${e0(t.besoin_max_tresorerie_eur)}, marge ${robustes.marge_sur_ca_pct !== null ? pctFr(robustes.marge_sur_ca_pct) : '?'} du CA, TRI opération ${js.operation.significatif === false ? 'non significatif' : tri(t.tri_operation)}, TRI fonds propres ${js.fonds_propres.significatif === false ? 'non significatif' : tri(t.tri_fonds_propres)}${reserve ? ' (programme non vérifié)' : ''}.`
      : `Trésorerie : besoin maximal ${e0(t.besoin_max_tresorerie_eur)}, TRI opération ${tri(t.tri_operation)}, TRI fonds propres ${tri(t.tri_fonds_propres)}${reserve ? ' (programme non vérifié)' : ''}.`).slice(0, 280) };
    const idu = tx(obj(c.livres.get('M01')?.donnees).idu, 20) ?? 'parcelle';
    return {
      blocs: [bloc],
      artefacts: [`tresorerie:${idu}:${fnv1a(jsonCanonique({ t, n: mois.length }))}`],
      donnees: {
        tresorerie: t, mois: mois.length,
        ...(av ? { appels_fonds_vefa: av } : {}),
        postes_a_chiffrer: postes,
        saisies_banque: saisie,
        // M13B-TRESORERIE-1 : VAN, calendrier, dépenses par période, financement, variante indicative (lus par M17).
        van: { operation: vanOp, fonds_propres: vanFp },
        calendrier: { mois_acte: moisActe, livraison_mois: livraison, phases: cal.phases.map((x) => ({ cle: x.cle, debut_mois: x.debut_mois, fin_mois: x.fin_mois, provenance: dureeDe(x.cle)?.provenance ?? null })) },
        depenses_par_periode: periodes,
        financement: { fonds_propres_eur: t.fonds_propres_apportes_eur, credit_max_encours_eur: t.credit_max_encours_eur, vefa_avant_livraison_eur: vefaAvantLivraison, gfa_eur: gfaAChiffrer || !gfa ? null : gfa.montant_eur, taux_credit_pct: tauxCredit, taux_credit_hypothese: tauxCreditH },
        ...(variante ? { variante_fonds_propres: variante } : {}),
        // TRI-SIGNIFICATIF-1 (allumé seulement ; éteint : clés absentes) : lecture des TRI et indicateurs robustes (lus par M17).
        ...(js && robustes ? { tri_significatif: js, indicateurs_robustes: robustes } : {}),
        ...(reserve ? { programme_non_verifie: { sans_m06: true, raison_m06: tx(pnv.raison_m06)! } } : {}),
      },
    };
  });
}
