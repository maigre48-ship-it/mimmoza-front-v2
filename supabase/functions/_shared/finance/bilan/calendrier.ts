// supabase/functions/_shared/finance/bilan/calendrier.ts
// =============================================================================
// BILAN-DUREES-1 (12/12/2026) — calendrier de l'opération et frais financiers expliqués, pour le bilan programme du tchat.
//
// Le moteur unique (moteur.ts) tient DÉJÀ compte des durées (défauts de la page Bilan promoteur, defauts.ts) :
// acte d'acquisition = acquisition + permis + purge ; travaux de l'acte à la livraison ; ventes étalées sur la
// commercialisation ; intérêts = encours du crédit mois par mois × taux / 12. Ce module ne change AUCUN montant :
// il relit les durées retenues, construit le calendrier, et explique les frais financiers par deux recalculs du moteur :
//   · portage foncier = intérêts du bilan − intérêts du même bilan sans foncier (prix et frais d'acquisition à 0) ;
//   · coût d'un mois de permis en plus = résultat du bilan − résultat du même bilan avec un mois de permis de plus.
// Module PUR (aucun réseau, aucune horloge).
// =============================================================================

import { calculerBilanUnique, dateDuMois } from './moteur.ts';
import { arrondirBilan, entreesDepuisProgramme, euro, enEuros, LIBELLES_DUREES, type EntreesProgramme } from './programme.ts';
import type { EntreesBilan, ResultatBilanUnique } from './types.ts';
// SOURCES-BILAN-1 : textes de ce bloc lisibles par un client (ni fichier ni constante du code), marque [H] centralisée.
import { LEGENDE_H, MARQUE_H, sourceBilanClient } from '../../texte/client.ts';

export type CleDuree = typeof LIBELLES_DUREES[number][0];

export interface DureeRetenue {
  readonly cle: CleDuree;
  readonly libelle: string;
  readonly mois: number;
  /** « utilisateur » : dite par l'utilisateur ; « defaut » : hypothèse [H] du moteur, à faire confirmer. */
  readonly provenance: 'utilisateur' | 'defaut';
  readonly source: string;
}

export interface PhaseCalendrier {
  readonly cle: string;
  readonly libelle: string;
  /** Mois écoulés depuis le début de l'opération (mois 0 = signature de la promesse). */
  readonly debut_mois: number;
  readonly fin_mois: number;
  readonly duree_mois: number;
  readonly date_debut: string | null;
  readonly date_fin: string | null;
  readonly note?: string;
}

export interface CalendrierOperation {
  readonly durees: DureeRetenue[];
  readonly phases: PhaseCalendrier[];
  readonly jalons: { readonly libelle: string; readonly mois: number; readonly date: string | null }[];
  readonly duree_operation_mois: number;
  readonly date_debut: string | null;
  /** SOURCES-BILAN-1 : légende de la marque d'hypothèse, présente seulement si une durée ou le taux est par défaut. */
  readonly legende_hypothese?: string;
}

export interface FraisFinanciersExpliques {
  readonly methode: string;
  readonly taux_credit_pct: number;
  readonly taux_credit_provenance: 'utilisateur' | 'defaut';
  readonly interets_eur: number;
  readonly dont_portage_foncier_eur: number;
  readonly autres_frais_financiers_eur: number;
  readonly total_frais_financiers_eur: number;
  readonly encours_credit_max_eur: number;
  readonly cout_mois_permis_supplementaire_eur: number;
  readonly explication: string;
}

/**
 * À VALIDER PAR ALBÉ — durées par défaut proposées au tchat : ce sont les défauts du moteur (defauts.ts, repris de la
 * page Bilan promoteur : 3 / 6 / 3 / 18 / 24 mois), INCHANGÉS ; ce commit n'y ajoute que le repère dit à l'utilisateur.
 * Ce sont des hypothèses [H], jamais des délais garantis : chacune est modifiable par le champ duree_*_mois.
 */
export const REPERES_DUREES: Readonly<Record<CleDuree, string>> = {
  dureeAcquisitionMois: 'montage, études et dépôt du dossier après la promesse ; très variable selon le terrain',
  dureePermisMois: 'instruction de droit commun d’un permis de construire de 3 mois (C. urb. R*423-23), allongée en cas de consultation de l’architecte des Bâtiments de France ou de pièces complémentaires demandées',
  dureePurgeMois: 'recours des tiers : 2 mois à compter du premier jour d’affichage sur le terrain (C. urb. R600-2) ; retrait par l’administration : 3 mois après la décision (C. urb. L424-5)',
  dureeTravauxMois: 'ordre de grandeur d’un petit immeuble collectif ; plus long avec un sous-sol ou un grand nombre de logements',
  dureeCommercialisationMois: 'rythme des ventes à confirmer par l’étude de marché',
};

/** Phrases « j'ai supposé X mois… » pour chaque durée par défaut (à dire à l'utilisateur). */
export function phrasesDureesSupposees(durees: readonly DureeRetenue[]): string[] {
  return durees.filter((d) => d.provenance === 'defaut').map((d) => `J’ai supposé ${d.mois} mois pour « ${d.libelle.charAt(0).toLowerCase()}${d.libelle.slice(1)} » ${MARQUE_H} (repère : ${REPERES_DUREES[d.cle]}) — dites-moi si c’est différent.`);
}

const valeurHyp = (r: ResultatBilanUnique, cle: string): { valeur: number; saisi: boolean; origine: string } => {
  const h = r.hypotheses.find((x) => x.cle === cle);
  return { valeur: typeof h?.valeur === 'number' ? h.valeur : 0, saisi: h?.source === 'saisi', origine: h?.origine ?? '' };
};

/** Calendrier lu dans le résultat du moteur (durées retenues, mêmes règles que moteur.ts). Pure. */
export function calendrierDepuisResultat(r: ResultatBilanUnique, e: EntreesBilan, debut: string | null = null): CalendrierOperation {
  const durees: DureeRetenue[] = LIBELLES_DUREES.map(([cle, libelle]) => {
    const h = valeurHyp(r, cle);
    return { cle, libelle, mois: h.valeur, provenance: h.saisi ? 'utilisateur' : 'defaut', source: h.saisi ? 'donnée de l’utilisateur' : sourceBilanClient(`[H] défaut du moteur (${h.origine})`) } as DureeRetenue;
  });
  const d = (cle: CleDuree) => durees.find((x) => x.cle === cle)!.mois;
  const p = e.planning ?? {};
  // Mêmes règles que moteur.ts (moisActe, moisTravaux, moisCom ; durée des travaux au moins 1 mois).
  const moisActe = Number.isFinite(p.moisActe) && (p.moisActe as number) >= 0 ? Math.round(p.moisActe as number) : Math.round(d('dureeAcquisitionMois') + d('dureePermisMois') + d('dureePurgeMois'));
  const moisTravaux = Number.isFinite(p.moisDebutTravaux) && (p.moisDebutTravaux as number) >= 0 ? Math.round(p.moisDebutTravaux as number) : moisActe;
  const moisCom = Number.isFinite(p.moisDebutCommercialisation) && (p.moisDebutCommercialisation as number) >= 0 ? Math.round(p.moisDebutCommercialisation as number) : 0;
  const dTravaux = Math.max(1, Math.round(d('dureeTravauxMois')));
  const livraison = moisTravaux + dTravaux;
  const date = (m: number) => dateDuMois(debut ?? undefined, m);
  const phase = (cle: string, libelle: string, de: number, a: number, note?: string): PhaseCalendrier =>
    ({ cle, libelle, debut_mois: de, fin_mois: a, duree_mois: a - de, date_debut: date(de), date_fin: date(a), ...(note ? { note } : {}) });
  const fPermis = d('dureeAcquisitionMois') + d('dureePermisMois');
  const phases: PhaseCalendrier[] = [
    phase('acquisition', 'Promesse de vente, études et dépôt du permis', 0, d('dureeAcquisitionMois'), 'Foncier sous promesse : pas encore payé, donc pas encore porté (indemnité d’immobilisation non modélisée).'),
    phase('permis', 'Instruction et obtention du permis de construire', d('dureeAcquisitionMois'), fPermis),
    phase('purge', 'Purge des recours des tiers et du retrait', fPermis, moisActe, 'Acte authentique à la fin de la purge : le foncier est payé et son portage commence.'),
    phase('travaux', 'Travaux jusqu’à la livraison', moisTravaux, livraison),
    phase('commercialisation', 'Commercialisation (ventes en VEFA)', moisCom, moisCom + d('dureeCommercialisationMois'), 'Les appels de fonds VEFA suivent l’avancement des travaux (95 % au plus avant la livraison) : une vente signée avant les travaux n’encaisse rien avant leur démarrage.'),
  ];
  const fin = r.indicateurs.dureeOperationMois + 1;
  return {
    durees, phases,
    jalons: [
      { libelle: 'Signature de la promesse (début de l’opération)', mois: 0, date: date(0) },
      { libelle: 'Permis obtenu', mois: fPermis, date: date(fPermis) },
      { libelle: 'Acte d’acquisition du terrain', mois: moisActe, date: date(moisActe) },
      { libelle: 'Démarrage des travaux', mois: moisTravaux, date: date(moisTravaux) },
      { libelle: 'Livraison', mois: livraison, date: date(livraison) },
      { libelle: 'Fin de l’opération (dernier encaissement)', mois: fin, date: date(fin) },
    ],
    duree_operation_mois: fin,
    date_debut: debut,
  };
}

const sectionFin = (r: ResultatBilanUnique) => arrondirBilan(r).totaux_sections_eur.financier ?? 0;
const interetsArrondis = (r: ResultatBilanUnique) => euro(r.couts.find((x) => x.cle === 'financier.interets')?.montantHT.valeur ?? 0);

/**
 * Calendrier + frais financiers expliqués d'un bilan programme. `null` si le programme n'est pas calculable
 * (même condition que bilanProgramme : entrées incomplètes). Ne change aucun montant du bilan. Pure.
 */
export function calendrierEtFraisFinanciers(p: EntreesProgramme, debut: string | null = p.debut ?? null): { calendrier: CalendrierOperation; frais_financiers: FraisFinanciersExpliques; durees_supposees: string[] } | null {
  const base = entreesDepuisProgramme(p);
  if (base.manques.length) return null;
  const r0 = calculerBilanUnique(base.entrees);
  if (r0.statut !== 'complet') return null;
  const lu = calendrierDepuisResultat(r0, base.entrees, debut);
  // Portage foncier : même bilan, foncier (prix, donc frais proportionnels) à 0.
  const sansFoncier = calculerBilanUnique(base.entrees, { foncier: 0 });
  const interets = interetsArrondis(r0);
  const portage = Math.max(0, interets - interetsArrondis(sansFoncier));
  // Un mois de permis en plus : tout ce qui suit le permis glisse d'un mois.
  const permis = lu.durees.find((x) => x.cle === 'dureePermisMois')!.mois;
  const plusUnMois = entreesDepuisProgramme({ ...p, planning: { ...(p.planning ?? {}), dureePermisMois: permis + 1 } }).entrees;
  const coutMois = arrondirBilan(r0).resultat_eur - arrondirBilan(calculerBilanUnique(plusUnMois)).resultat_eur;
  const taux = valeurHyp(r0, 'tauxCreditPct');
  const calendrier: CalendrierOperation = lu.durees.some((x) => x.provenance === 'defaut') || !taux.saisi ? { ...lu, legende_hypothese: LEGENDE_H } : lu;
  const total = sectionFin(r0);
  const frais_financiers: FraisFinanciersExpliques = {
    methode: 'Intérêts sur l’encours réel : chaque mois, encours du crédit en début de mois × taux annuel / 12. L’encours monte avec les dépenses (foncier payé à l’acte, travaux à l’avancement, honoraires) et baisse avec les appels de fonds des acquéreurs ; aucun apport saisi = tout le besoin est porté par le crédit.',
    taux_credit_pct: taux.valeur,
    taux_credit_provenance: taux.saisi ? 'utilisateur' : 'defaut',
    interets_eur: interets,
    dont_portage_foncier_eur: portage,
    autres_frais_financiers_eur: total - interets,
    total_frais_financiers_eur: total,
    encours_credit_max_eur: euro(r0.indicateurs.creditMaxEncours.valeur),
    cout_mois_permis_supplementaire_eur: coutMois,
    explication: `Intérêts ${enEuros(interets)}, dont ${enEuros(portage)} de portage du foncier (intérêts du bilan moins ceux du même bilan sans foncier), au taux de ${String(taux.valeur).replace('.', ',')} % par an${taux.saisi ? '' : ` ${MARQUE_H}`}. Un mois de permis en plus décale l’acte, les travaux${p.debutCommercialisation === 'permis' ? ', les ventes' : ''} et la livraison et ${coutMois > 0 ? `réduit le résultat de ${enEuros(coutMois)}` : coutMois < 0 ? `augmente le résultat de ${enEuros(-coutMois)} (les ventes, commencées dès la promesse, s’accumulent avant les travaux)` : 'ne change pas le résultat'}.`,
  };
  return { calendrier, frais_financiers, durees_supposees: phrasesDureesSupposees(calendrier.durees) };
}
