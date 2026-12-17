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
// Module pur (aucune E/S).
// =============================================================================

import { fnv1a, jsonCanonique, MENTION_PROFESSIONNEL } from '../../_shared/billing/catalogue.ts';
import type { Bloc } from '../../_shared/conversation/blocs.ts';
import { PanneModule, type ContexteExecution, type Executeur, type Prealable, type ResultatModule } from '../../_shared/mission-carte/execution.ts';
import { bilanProgramme, enEuros, type EntreesProgramme } from '../../_shared/finance/bilan/programme.ts';
import { lireEntreesBanque, type EntreesBanqueLues } from '../../_shared/finance/bilan/tresorerieProgramme.ts';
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
  const out: Obj = {
    ...(lues.postesBancaires && !gfaDouble ? { postesBancaires: lues.postesBancaires } : {}),
    ...(lues.appelsFondsVefa ? { appelsFondsVefa: lues.appelsFondsVefa } : {}),
    ...(fp !== undefined ? { fondsPropresEur: fp } : {}),
    ...(invalides.length ? { invalides } : {}),
    ...(gfaDouble ? { gfa_double: true } : {}),
  };
  return Promise.resolve(Object.keys(out).length ? out : undefined);
};

const ligneMois = (m: Obj): string => {
  const n = (k: string) => nb(m[k]) ?? 0;
  return `| ${String(n('mois') + 1)}${tx(m.date, 10) ? ` (${tx(m.date, 10)})` : ''} | ${e0(n('encaissements'))} | ${e0(n('decaissementsOperation'))} | ${e0(n('fraisFinanciers'))} | ${e0(n('apportFondsPropres'))} | ${e0(n('tirageCredit'))} | ${e0(n('remboursementCredit'))} | ${e0(n('encoursCredit'))} | ${e0(n('tresorerieFinDeMois'))} | ${Math.round(n('ventesCumuleesPct'))} % | ${Math.round(n('avancementTravauxPct'))} % |`;
};

/** M13b — plan de trésorerie mensuel du bilan de M13 (même moteur, mêmes entrées). */
export function executeurM13b(): Executeur {
  return (c: ContexteExecution) => Promise.resolve().then((): ResultatModule => {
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
    const LIB_JALON = { fondations: 'achèvement des fondations', hors_eau: 'mise hors d’eau', achevement: 'achèvement' } as const;
    const postes = r.postes_a_chiffrer ?? [];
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
      `| TRI de l’opération | ${tri(t.tri_operation)} |`,
      `| TRI des fonds propres | ${tri(t.tri_fonds_propres)} |`,
      '\n**Mois par mois** (€ HT ; encaissements = appels de fonds VEFA des acquéreurs)',
      '| Mois | Encaissements | Décaissements | Frais financiers | Apport FP | Tirage crédit | Remboursement | Encours crédit | Trésorerie fin de mois | Ventes cumulées | Travaux |\n|---|---|---|---|---|---|---|---|---|---|---|',
      ...mois.slice(0, 120).map(ligneMois),
      ...(av ? [
        `\n**Appels de fonds VEFA** (${av.reference}) : mode « ${av.mode === 'jalons' ? 'jalons du chantier' : 'à l’avancement des travaux'} »${av.jalons_indisponibles ? ` — jalons non calculés : ${av.jalons_indisponibles}` : ''}.`,
        ...av.controles.map((x) => `- Plafond ${x.plafond_pct} % à l’${LIB_JALON[x.jalon]} : ${x.tenu === null ? 'non vérifiable' : `${x.tenu ? 'tenu' : 'DÉPASSÉ'} (au plus ${x.part_max_pct !== null ? pctFr(x.part_max_pct) : '?'} du prix encaissé)`}`),
      ] : []),
      ...(postes.length ? ['\n**Postes attendus par la banque, comptés 0 € faute de saisie** (le prix de revient est sous-estimé d’autant) :', ...postes.map((x) => `- ${x.libelle} : ${x.motif}`)] : []),
      ...(Array.isArray(pre.invalides) && pre.invalides.length ? [`\nValeurs saisies illisibles, non prises : ${(pre.invalides as string[]).join(', ')}.`] : []),
      ...(pre.gfa_double ? ['\nGarantie financière d’achèvement donnée en % ET en € : aucune des deux n’est prise (une seule forme).'] : []),
      `\nCalendrier, taux du crédit et rythme des ventes : valeurs [H] du moteur sauf saisie. _${MENTION_PROFESSIONNEL}_`,
    ].join('\n');
    const bloc: Bloc = { type: 'texte', markdown: md.slice(0, 19_000), resume: `Trésorerie : besoin maximal ${e0(t.besoin_max_tresorerie_eur)}, TRI fonds propres ${tri(t.tri_fonds_propres)}${reserve ? ' (programme non vérifié)' : ''}.`.slice(0, 280) };
    const idu = tx(obj(c.livres.get('M01')?.donnees).idu, 20) ?? 'parcelle';
    return {
      blocs: [bloc],
      artefacts: [`tresorerie:${idu}:${fnv1a(jsonCanonique({ t, n: mois.length }))}`],
      donnees: {
        tresorerie: t, mois: mois.length,
        ...(av ? { appels_fonds_vefa: av } : {}),
        postes_a_chiffrer: postes,
        saisies_banque: saisie,
        ...(reserve ? { programme_non_verifie: { sans_m06: true, raison_m06: tx(pnv.raison_m06)! } } : {}),
      },
    };
  });
}
