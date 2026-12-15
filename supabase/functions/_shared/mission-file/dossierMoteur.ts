// supabase/functions/_shared/mission-file/dossierMoteur.ts
// =============================================================================
// PARCOURS-INTEGRATION-1 — exécutant LONG « dossier projet » d'une mission de fond (service moteur, PC d'Albé).
// -----------------------------------------------------------------------------
// INTERRUPTEUR : COPILOT_MISSION_MOTEUR_DOSSIER=actif (ÉTEINT par défaut ; sans lui, aucun exécutant long n'est
// branché : les modules restent ceux d'aujourd'hui). Module porteur : M07 « Maquette 3D et volumétrie » (la tâche
// `dossier-projet` produit d'un seul travail maquette, plans, IFC et DPGF) ; M07 reste « bientôt » au catalogue tant
// qu'Albé n'ouvre pas la grille : cet exécutant n'est donc atteint qu'après cette décision.
//
//   enfiler    état du projet écrit par le pont (projet de la mission, version SANS bâtiment) → demande
//              `dossier-projet` (programme M06 + parcelle + options, AUCUN gabarit calculé côté site) → file du moteur
//              par la variante SERVEUR (fileMoteurServeur.ts, identité de mission) ; état « en attente du moteur ».
//   lire       état du travail (propriétaire seulement) ; 24 h sans prise en charge → arrêté, remboursé (tranche.ts).
//   finaliser  `retourMoteurDossierProjet` → `bilanAvecDpgfMoteur` → SECOND bilan affiché avec le bouton « Retenir ce
//              bilan » : le bilan de M13 n'est JAMAIS remplacé automatiquement (décision d'Albé du 09/12).
// =============================================================================

import { valeurInterrupteur } from '../config/interrupteurs.ts';
import type { Bloc, BlocSyntheseFinanciere, Chiffre } from '../conversation/blocs.ts';
import { PanneModule, type ContexteExecution, type ResultatModule } from '../mission-carte/execution.ts';
import type { CodeModule } from '../billing/catalogue.ts';
import type { ClientMissionCarte } from '../mission-carte/port-supabase.ts';
import { OPERATION_DOSSIER_PROJET, cleIdempotenceMoteur } from '../moteur/fileMoteur.ts';
import { portMoteurServeur, type ClientMoteurServeur, type PortMoteurServeur } from '../moteur/fileMoteurServeur.ts';
import { bilanAvecDpgfMoteur, controleGabaritMoteur, demandeDossierProjetDepuisMission, noteVrdExterieursDpgf, retourMoteurDossierProjet, type ResultatPontBilan, type SortiesMission } from '../projet/pontMission.ts';
// PARCOURS-INTEGRATION-2 (interrupteur COPILOT_URBA_CHIFFRES, éteint par défaut) : contrôle du gabarit du moteur.
import { blocControleGabarit, markdownControle } from '../urbanisme/raccordementChiffres.ts';
import type { ControleGabarit } from '../urbanisme/chiffres.ts';
import type { IdentiteMission } from './identite.ts';
import { assurerEtatProjet, ecrirePont, lirePont, sortiesDepuisLivres, type EtatPont } from './pontProjet.ts';
// MISSION-M07-1 (interrupteur COPILOT_MISSION_M07, éteint : rien ne change) : en-tête du bloc M03 gardé pour la fin.
import { missionM07Active } from '../config/interrupteurs-figes.ts';
import type { ComplementRecalcule, EtatTravail, ExecuteurLong } from './tranche.ts';
// PONT-M07-ATELIER-1 (interrupteur COPILOT_M07_VERSION_ATELIER, éteint : rien n'est lu ni écrit) : version de l'Atelier 3D.
import { m07VersionAtelierActive, versionAtelierDeM07, type ClientAtelier } from './pontAtelier.ts';
// MISSION-EXECUTANTS-1 (interrupteurs COPILOT_MISSION_M08 / _M09 / _M12, éteints : {}) : fichiers du moteur gardés pour M08, M09, M12.
import { donneesLivrablesMoteur } from './livrablesMoteur.ts';

export const INTERRUPTEUR_MOTEUR_DOSSIER = 'COPILOT_MISSION_MOTEUR_DOSSIER';
export const MODULE_DOSSIER_PROJET = 'M07' as const;
export const moteurDossierActif = (lire: (k: string) => string | undefined): boolean => valeurInterrupteur(lire, INTERRUPTEUR_MOTEUR_DOSSIER) === 'actif';
/** PARCOURS-INTEGRATION-2 : même interrupteur que le chat (copilot-chat/agent/urbanisme.ts), lu par l'exécutant long. */
export const INTERRUPTEUR_URBA_CHIFFRES = 'COPILOT_URBA_CHIFFRES';
export const urbaChiffresActifFond = (lire: (k: string) => string | undefined): boolean => valeurInterrupteur(lire, INTERRUPTEUR_URBA_CHIFFRES) === 'actif';

/** Contrôle du gabarit du moteur, joint au résultat de mission et au second bilan (PARCOURS-INTEGRATION-2). */
export interface ControleJoint { readonly controle: ControleGabarit; readonly objet: string }

// BILAN-SECOND-PRIX-1 (décision D-B5-3) — le second bilan reprend le prix de vente RETENU PAR M13 (repli ECLN
// départemental, médiane DVF du neuf ou prix saisi par l'utilisateur), avec sa source affichée. Interrupteur
// COPILOT_SECOND_BILAN_PRIX_M13=actif (ÉTEINT par défaut ; seule la valeur exacte « actif » l'allume) ; éteint : sortie
// identique à l'octet près. Jamais de prix inventé : sans prix retenu par M13, le refus motivé d'avant reste.
export const INTERRUPTEUR_SECOND_BILAN_PRIX_M13 = 'COPILOT_SECOND_BILAN_PRIX_M13';
export const secondBilanPrixM13Actif = (lire: (k: string) => string | undefined): boolean => valeurInterrupteur(lire, INTERRUPTEUR_SECOND_BILAN_PRIX_M13) === 'actif';

/** Prix de vente retenu par M13, tel que M13 l'a livré dans ses données, et sa source affichée. */
export interface PrixRetenuM13 {
  readonly prixEurM2: number;
  readonly base: 'TTC' | 'HT';
  /** Origine : moyenne départementale ECLN, médiane DVF du neuf, ou saisie de l'utilisateur. */
  readonly origine: 'ecln_departemental' | 'dvf_neuf' | 'saisi_utilisateur';
  /** Provenance passée au moteur de bilan, EXACTEMENT comme `m13` (ECLN = donnée publique tierce « outil »). */
  readonly provenance: 'outil' | 'etude' | 'utilisateur';
  /** ECLN : millésime (trimestre SDES) lu dans le libellé de M13 ; null sinon ou s'il n'y est pas. */
  readonly millesime: string | null;
  /** Source affichée dans le second bilan (texte complet). */
  readonly source: string;
  /** Forme courte (avertissement du bloc de synthèse, borné à 300 caractères). */
  readonly court: string;
}

/**
 * Prix retenu par M13 (module LIVRÉ, données `prix_vente_*` de mission-carte-reels.ts), ou null : M13 non livré, prix
 * absent, nul, non fini, base ou provenance inconnue. Pur ; ne lit QUE ce que M13 a livré (aucune estimation).
 */
export function prixRetenuParM13(s: SortiesMission): PrixRetenuM13 | null {
  if (!s.lignes.some((l) => l.code === 'M13' && l.statut === 'livre')) return null;
  const d = s.donnees['M13'];
  if (!d || typeof d !== 'object') return null;
  const m = d as Record<string, unknown>;
  const prix = typeof m.prix_vente_eur_m2 === 'number' && Number.isFinite(m.prix_vente_eur_m2) && m.prix_vente_eur_m2 > 0 ? m.prix_vente_eur_m2 : null;
  const base = m.prix_vente_base === 'HT' || m.prix_vente_base === 'TTC' ? m.prix_vente_base : null;
  if (prix === null || base === null) return null;
  const p = `${fr0(prix)} €/m²`;
  if (m.prix_vente_provenance === 'ecln' && base === 'TTC') {
    const libelle = typeof m.prix_vente_libelle === 'string' ? m.prix_vente_libelle.slice(0, 160) : null;
    const millesime = libelle?.match(/ECLN\s+(\d{4}-T[1-4])/)?.[1] ?? null;
    return {
      prixEurM2: prix, base, origine: 'ecln_departemental', provenance: 'outil', millesime,
      court: `ECLN départemental (SDES), millésime ${millesime ?? 'non transmis'}, ${p} TTC hors parking — repère départemental, pas une vente autour du terrain`,
      source: `ECLN départemental (SDES), millésime ${millesime ?? 'non transmis par M13'} — ${libelle ?? 'moyenne départementale ECLN'} : ${p} TTC hors parking, appartements neufs réservés ; repère retenu par M13 faute de ventes de neuf autour du terrain, moins précis que des ventes proches`,
    };
  }
  if (m.prix_vente_provenance === 'utilisateur' && base === 'HT') {
    return { prixEurM2: prix, base, origine: 'saisi_utilisateur', provenance: 'utilisateur', millesime: null, court: `saisi par l’utilisateur, non vérifié (${p} SHAB HT)`, source: `saisi par l’utilisateur, non vérifié : ${p} SHAB HT (logements neufs)` };
  }
  if (m.prix_vente_provenance === 'etude' && base === 'TTC') {
    return { prixEurM2: prix, base, origine: 'dvf_neuf', provenance: 'etude', millesime: null, court: `DVF neuf, médiane retenue par M13 (${p} SHAB, tenue pour TTC)`, source: `DVF neuf : médiane des ventes d’appartements neufs (VEFA) retenue par M13, ${p} SHAB, tenue pour TTC ([H])` };
  }
  return null;
}

/** Sorties de mission où M13 porte `prix_retenu` (lu par `entreesBilanMission`, pontMission.ts). Pur ; copie. */
export function sortiesAvecPrixM13(s: SortiesMission, p: PrixRetenuM13): SortiesMission {
  const m13 = (s.donnees['M13'] && typeof s.donnees['M13'] === 'object' ? s.donnees['M13'] : {}) as Record<string, unknown>;
  return { ...s, donnees: { ...s.donnees, M13: { ...m13, prix_retenu: { prixEurM2: p.prixEurM2, base: p.base, provenance: p.provenance, source: p.source } } } };
}

/** MISSION-M07-1 : en-tête (sans règle) du bloc de contraintes de M03, ou null. Pur. */
export function enteteBlocM03(blocs: readonly unknown[] | undefined): NonNullable<EtatPont['enteteM03']> | null {
  const b = (blocs ?? []).find((x) => !!x && typeof x === 'object' && (x as { type?: unknown }).type === 'contraintes_reglementaires') as Record<string, unknown> | undefined;
  if (!b || typeof b.document !== 'string' || typeof b.dateConsultation !== 'string') return null;
  return { type: 'contraintes_reglementaires', document: b.document.slice(0, 300), dateConsultation: b.dateConsultation.slice(0, 40), zone: typeof b.zone === 'string' ? b.zone.slice(0, 40) : null };
}

/** Action du bouton « Retenir ce bilan » (lue par le serveur dans le message de l'utilisateur, jamais par le modèle). */
export const RETENIR_BILAN = 'dpgf_moteur';
export const LIBELLE_RETENIR_BILAN = 'Retenir ce bilan';

const fr0 = (v: number) => String(Math.round(v)).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
const eur = (v: number) => `${v < 0 ? '−' : ''}${fr0(Math.abs(v))} €`;

// SECOND-BILAN-RECALC-1 (décision D-BSP-3) — M13 livré APRÈS M07 (M13 attendait une réponse de l'utilisateur) : le
// second bilan, refusé faute de prix à la finalisation de M07, est recalculé UNE fois à la livraison de M13, avec le
// prix retenu par M13 et le même résultat du moteur. Même interrupteur COPILOT_SECOND_BILAN_PRIX_M13 (éteint : rien).
// Aucun nouveau débit ; le bilan de M13 n'est pas remplacé ; le bouton « Retenir ce bilan » reste offert.
/** Recalcul du second bilan : date (ISO) et module déclencheur, affichés dans le bloc « Second bilan (recalculé) ». */
export interface RecalculSecondBilan { readonly le: string; readonly declencheur: 'M13' }

/**
 * « 11/12/2026 à 15:02 (heure de Paris) » (pur ; fuseau Europe/Paris fixe, heure d'été comprise, jamais l'heure locale du
 * serveur). DÉCISION ALBÉ 11/12 (D-SBR-4) : heure de Paris au lieu de l'UTC (produit français).
 */
const FORMAT_DATE_PARIS = new Intl.DateTimeFormat('fr-FR', {
  timeZone: 'Europe/Paris', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
});
export function dateRecalcul(iso: string): string {
  const d = new Date(iso);
  if (!Number.isFinite(d.getTime())) return 'date non transmise';
  const p: Record<string, string> = {};
  for (const x of FORMAT_DATE_PARIS.formatToParts(d)) p[x.type] = x.value;
  return `${p.day}/${p.month}/${p.year} à ${p.hour}:${p.minute} (heure de Paris)`;
}

/**
 * VARIANTE-MISSION-2 — code de la variante quand elle est le programme RETENU de la mission : M06 livré la porte
 * (`programme_variante.appliquee`, posé par `avecVarianteMission`, interrupteur COPILOT_VARIANTE_MISSION) ET le bilan de
 * M13 est calculé dessus. null sinon (interrupteur éteint : toujours null → libellés d'avant). Pure.
 */
export function varianteDeLaMission(livres: ReadonlyMap<CodeModule, ResultatModule>): string | null {
  const o = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' && !Array.isArray(v) ? v as Record<string, unknown> : {});
  const g = o(livres.get('M06')?.donnees), pv = o(g.programme_variante);
  const code = typeof g.variante_retenue === 'string' && /^[A-C]$/.test(g.variante_retenue) ? g.variante_retenue : null;
  return code && pv.appliquee === true && pv.code === code && o(o(livres.get('M13')?.donnees).programme_retenu).variante === code ? code : null;
}

/** Blocs du SECOND bilan (DPGF du moteur), avec le bouton « Retenir ce bilan ». Pur. */
export function blocsSecondBilan(b: Extract<ResultatPontBilan, { applique: true }>, o: { cleMission: string; travailId: string | null; noteVrd: string | null; resume: string | null; hypotheses: readonly string[]; controlesEnEchec: readonly string[]; controleGabarit?: ControleJoint | null; prixVente?: PrixRetenuM13 | null; recalcul?: RecalculSecondBilan | null; /** VARIANTE-MISSION-2 : code de la variante qui est le programme de la mission (absent : libellés d'avant). */ varianteMission?: string | null }): Bloc[] {
  const ref = `mission-carte:${o.cleMission}#M07.second-bilan`;
  const ch = (valeur: number, cle: string, unite: Chiffre['unite'] = 'EUR'): Chiffre => ({ valeur, unite, source: 'calcule', ref: `${ref}.${cle}` });
  const a = b.bilanApres;
  const synthese: BlocSyntheseFinanciere = {
    type: 'synthese_financiere',
    // SECOND-BILAN-RECALC-1 : titre propre au bloc recalculé (absent : titre d'avant).
    titre: o.recalcul ? 'Second bilan (recalculé) — travaux chiffrés par la DPGF du moteur (à retenir d’un clic)' : 'Second bilan — travaux chiffrés par la DPGF du moteur (à retenir d’un clic)',
    base: 'HT',
    ca: ch(a.ca_ht_eur, 'ca_ht_eur'), prixRevient: ch(a.cout_total_eur, 'cout_total_eur'), marge: ch(a.resultat_eur, 'resultat_eur'),
    tauxMarge: ch(a.marge_sur_ca_pct, 'marge_sur_ca_pct', 'PCT'),
    repartitionCouts: a.postes.filter((p) => p.montant_eur !== 0).slice(0, 30).map((p, n) => ({
      cle: `poste-${n + 1}`, libelle: p.label.slice(0, 80), montant: { valeur: p.montant_eur, unite: 'EUR' as const, source: 'calcule' as const, ref: `${ref}.postes.${n}` },
    })),
    reference: { moteur: 'bilan-unique', ref, version: 1 },
    statut: 'brouillon',
    avertissements: [
      `Charge foncière admissible : ${eur(b.avant.chargeFonciereEur)} (bilan de M13, travaux au ratio) → ${eur(b.apres.chargeFonciereEur)} (travaux de la DPGF).`,
      ...(o.recalcul ? [`Recalculé le ${dateRecalcul(o.recalcul.le)}, à la livraison du bilan de M13 (prix de vente connu après la DPGF) ; aucun nouveau débit.`] : []),
      'Le bilan de M13 reste celui de la mission tant que vous ne retenez pas celui-ci.',
      // BILAN-SECOND-PRIX-1 : prix de vente repris de M13, source dite (absent interrupteur éteint).
      ...(o.prixVente ? [`Prix de vente repris de M13 : ${o.prixVente.court}.`] : []),
      ...(o.noteVrd ? [o.noteVrd] : []),
      // PARCOURS-INTEGRATION-2 : alertes du contrôle du gabarit (valeurs lues), jamais « conforme ».
      ...(o.controleGabarit && o.controleGabarit.controle.depassements ? [`Gabarit du moteur : ${o.controleGabarit.controle.message}`] : []),
      ...b.notes.slice(0, 4),
    ].map((x) => x.slice(0, 300)).slice(0, 10),
  };
  const md = [
    o.recalcul ? '### Second bilan (recalculé) : avec la DPGF du service moteur' : '### Second bilan : avec la DPGF du service moteur',
    o.recalcul ? `_Recalculé le ${dateRecalcul(o.recalcul.le)}, à la livraison du bilan de M13 : le premier calcul, fait à la livraison de la DPGF, avait été refusé faute de prix de vente. Même DPGF du moteur, aucun nouveau débit._` : '',
    o.resume ? `Dossier projet du moteur : ${o.resume}` : '',
    o.prixVente ? `\n**Prix de vente** (le même que le bilan de M13) : ${o.prixVente.source}.` : '',
    // VARIANTE-MISSION-2 : colonne renommée SEULEMENT quand la variante retenue est le programme de la mission.
    `\n| | ${o.varianteMission ? `Bilan de M13 (ratio, variante ${o.varianteMission})` : 'Bilan de M13 (ratio)'} | DPGF, foncier constant | DPGF, à rebours |\n|---|---|---|---|`,
    `| Base travaux | ${eur(b.avant.baseTravauxEur)} | ${eur(b.aFoncierConstant.baseTravauxEur)} | ${eur(b.apres.baseTravauxEur)} |`,
    `| Coût total | ${eur(b.avant.coutTotalEur)} | ${eur(b.aFoncierConstant.coutTotalEur)} | ${eur(b.apres.coutTotalEur)} |`,
    `| Résultat | ${eur(b.avant.resultatEur)} | ${eur(b.aFoncierConstant.resultatEur)} | ${eur(b.apres.resultatEur)} |`,
    `| Charge foncière admissible | ${eur(b.avant.chargeFonciereEur)} | ${eur(b.aFoncierConstant.chargeFonciereEur)} | ${eur(b.apres.chargeFonciereEur)} |`,
    b.explication.length ? `\n**Pourquoi l’écart**\n${b.explication.map((e) => `- ${e}`).join('\n')}` : '',
    o.controlesEnEchec.length ? `\n**Contrôles du moteur en échec**\n${o.controlesEnEchec.map((e) => `- ${e}`).join('\n')}` : '',
    o.hypotheses.length ? `\n**Hypothèses du moteur**\n${o.hypotheses.slice(0, 8).map((e) => `- ${e}`).join('\n')}` : '',
    o.controleGabarit ? `\n${markdownControle(o.controleGabarit.controle, o.controleGabarit.objet)}` : '',
    '\nAucun remplacement automatique : cliquez « Retenir ce bilan » pour en faire le bilan de référence de la mission. Estimation à valider par un économiste.',
  ].filter(Boolean).join('\n');
  return [
    synthese,
    { type: 'texte', markdown: md.slice(0, 12_000), resume: `Second bilan${o.recalcul ? ' (recalculé)' : ''} avec la DPGF du moteur : charge foncière ${eur(b.apres.chargeFonciereEur)} (contre ${eur(b.avant.chargeFonciereEur)}).` },
    {
      type: 'action',
      actions: [{
        action: 'afficher_bilan', objet: { type: 'bilan', id: `dpgf-moteur-${o.cleMission}`.slice(0, 120) }, libelle: LIBELLE_RETENIR_BILAN,
        contexte: { retenir_bilan: RETENIR_BILAN, mission: o.cleMission.slice(0, 120) },
      }],
    },
  ];
}

/** Exécutant long « dossier projet » (M07). Le port de la file est celui du serveur, au nom de l'identité de mission. */
export function executeurDossierProjet(a: {
  readonly db: ClientMissionCarte; readonly identite: IdentiteMission; readonly lire: (k: string) => string | undefined;
  readonly horloge: () => number; readonly port?: PortMoteurServeur; readonly nouvelUuid?: () => string;
}): ExecuteurLong {
  const port = a.port ?? portMoteurServeur(a.db as unknown as ClientMoteurServeur, a.identite);
  let dernierTravail: string | null = null;
  /**
   * SECOND-BILAN-RECALC-1 : second bilan recalculé à la livraison de M13, ou null (rien à faire : second bilan déjà
   * calculé ou déjà recalculé, M13 non livré ou sans prix retenu, travail du moteur illisible, bilan encore refusé).
   */
  const recalculer = async (x: { readonly resultat: ResultatModule; readonly travailId: string | null; readonly livres: ReadonlyMap<CodeModule, ResultatModule> }): Promise<ComplementRecalcule | null> => {
    if (!secondBilanPrixM13Actif(a.lire)) return null;
    const d = (x.resultat.donnees ?? {}) as Record<string, unknown>;
    // Seulement un second bilan REFUSÉ à la finalisation de M07, jamais déjà recalculé (double garde avec la marque du point).
    if (d.second_bilan !== null || !Array.isArray(d.second_bilan_refus) || 'second_bilan_recalcule' in d || !x.travailId) return null;
    const sorties = sortiesDepuisLivres(x.livres);
    const prixM13 = prixRetenuParM13(sorties);
    if (!prixM13) return null; // M13 non livré (en attente, « je ne sais pas », remboursé) ou sans prix : refus d'avant, inchangé
    const t = await port.lire(x.travailId);
    if (!t || t.statut !== 'termine' || !t.resultat) return null;
    const r = retourMoteurDossierProjet(t.resultat, `moteur:${x.travailId}#chiffrage.totalHT`);
    if ('erreur' in r) return null;
    const b = bilanAvecDpgfMoteur(sortiesAvecPrixM13(sorties, prixM13), r.retour);
    if (!b.applique) return null;
    const le = new Date(a.horloge()).toISOString();
    const cg = urbaChiffresActifFond(a.lire) ? controleGabaritMoteur(sorties, t.resultat) : null;
    const blocs = blocsSecondBilan(b, {
      cleMission: a.identite.cleMission, travailId: x.travailId, noteVrd: noteVrdExterieursDpgf(r.retour), resume: r.dossier.resume,
      hypotheses: r.dossier.hypotheses, controlesEnEchec: r.dossier.controlesEnEchec, ...(cg ? { controleGabarit: cg } : {}), prixVente: prixM13,
      recalcul: { le, declencheur: 'M13' },
      ...(varianteDeLaMission(x.livres) ? { varianteMission: varianteDeLaMission(x.livres) } : {}),
    });
    // Le clic « Retenir ce bilan » lit le pont : il retient le second bilan recalculé (jamais automatiquement).
    const pont = await lirePont(a.db, a.identite);
    await ecrirePont(a.db, a.identite, { ...pont, secondBilan: { travailId: x.travailId, resultatEur: b.apres.resultatEur, chargeFonciereEur: b.apres.chargeFonciereEur, le } });
    return {
      blocs, le, declencheur: 'M13',
      donnees: {
        second_bilan_recalcule: {
          charge_fonciere_eur: b.apres.chargeFonciereEur, resultat_eur: b.apres.resultatEur, retenu: false, recalcule_le: le, declencheur: 'M13',
          prix_vente: { eur_m2: prixM13.prixEurM2, base: prixM13.base, origine: prixM13.origine, millesime: prixM13.millesime, source: prixM13.source },
        },
      },
      journal: `M07 : second bilan recalculé à la livraison de M13 (prix ${prixM13.origine}), sans débit`,
    };
  };
  return {
    // SECOND-BILAN-RECALC-1 : présent seulement interrupteur allumé (éteint : objet d'avant, tranche inchangée).
    ...(secondBilanPrixM13Actif(a.lire) ? { recalculer } : {}),
    async enfiler(c: ContexteExecution) {
      const sorties = sortiesDepuisLivres(c.livres);
      // PARCOURS-INTEGRATION-2 : valeurs LUES de M03 dans l'entrée du moteur (interrupteur ; éteint : demande d'avant).
      const d = urbaChiffresActifFond(a.lire) ? demandeDossierProjetDepuisMission(sorties, { chiffres: true }) : demandeDossierProjetDepuisMission(sorties);
      if (!d.ok) throw new PanneModule(`dossier projet impossible : ${d.raisons.join(' ; ')}`);
      const proj = await assurerEtatProjet({ db: a.db, identite: a.identite, sorties, lire: a.lire, horloge: a.horloge, ...(a.nouvelUuid ? { nouvelUuid: a.nouvelUuid } : {}) });
      if (!proj.ok) throw new PanneModule(proj.raison);
      const { projetId, versionId } = proj.pont as { projetId: string; versionId: string };
      // MISSION-M07-1 : en-tête du bloc M03 gardé dans le pont (relu à la fin, quand les blocs livrés ne sont plus là).
      if (missionM07Active(a.lire)) {
        const entete = enteteBlocM03(c.livres.get('M03')?.blocs);
        if (entete) { const p = await lirePont(a.db, a.identite); if (JSON.stringify(p.enteteM03) !== JSON.stringify(entete)) await ecrirePont(a.db, a.identite, { ...p, enteteM03: entete }); }
      }
      const params = d.demande.params as unknown as Record<string, unknown>;
      const livrables = d.demande.livrables as unknown as Record<string, unknown>;
      const cle = await cleIdempotenceMoteur(versionId, OPERATION_DOSSIER_PROJET, params, livrables);
      const r = await port.demander({ projetId, versionId, operation: OPERATION_DOSSIER_PROJET, params, livrables, cle, conversationId: a.identite.conversationId });
      return { travailId: r.job.id };
    },
    async lire(travailId: string): Promise<EtatTravail | null> {
      dernierTravail = travailId;
      const t = await port.lire(travailId);
      return t ? { statut: t.statut, progression: t.progression ?? null, etape: t.etape ?? null, erreur: t.erreur ?? null, resultat: t.resultat ?? null } : null;
    },
    async finaliser(resultat, c) {
      const sorties = sortiesDepuisLivres(c.livres);
      const ref = `moteur:${dernierTravail ?? 'dossier-projet'}#chiffrage.totalHT`;
      const r = retourMoteurDossierProjet(resultat, ref);
      if ('erreur' in r) throw new PanneModule(`résultat du moteur illisible : ${r.erreur}`);
      // BILAN-SECOND-PRIX-1 (interrupteur ; éteint : appel d'avant, inchangé) : prix retenu par M13, jamais inventé.
      const prixM13 = secondBilanPrixM13Actif(a.lire) ? prixRetenuParM13(sorties) : null;
      const b = bilanAvecDpgfMoteur(prixM13 ? sortiesAvecPrixM13(sorties, prixM13) : sorties, r.retour);
      const artefacts = [`moteur:${dernierTravail ?? 'dossier-projet'}`];
      const dossier = { resume: r.dossier.resume, hypotheses: r.dossier.hypotheses, controles_en_echec: r.dossier.controlesEnEchec, total_ht: r.retour.chiffrage.totalHT, aleas_ht: r.retour.chiffrage.aleasHT, lots: r.retour.chiffrage.parLot.length };
      // PARCOURS-INTEGRATION-2 : gabarit du moteur contrôlé contre les valeurs LUES (interrupteur ; éteint : rien).
      const cg = urbaChiffresActifFond(a.lire) ? controleGabaritMoteur(sorties, resultat) : null;
      const blocM03 = (c.livres.get('M03')?.blocs ?? []).find((x) => x.type === 'contraintes_reglementaires')
        ?? (cg && missionM07Active(a.lire) ? (await lirePont(a.db, a.identite)).enteteM03 ?? undefined : undefined);
      const blocCg = cg ? blocControleGabarit(blocM03, cg.controle, cg.objet) : null;
      const donneesCg = cg ? { controle_gabarit: { objet: cg.objet, depassements: cg.controle.depassements, non_controles: cg.controle.non_controles, message: cg.controle.message, alertes: cg.controle.alertes.map((x) => ({ champ: x.champ, nature: x.nature, message: x.message })) } } : {};
      // PONT-M07-ATELIER-1 : maquette du moteur → version de l'Atelier 3D (origine « generation »), une fois par mission.
      // Éteint, ou résultat sans projet Studio (contrat v1) : {} — résultat de M07 identique.
      const donneesAtelier = m07VersionAtelierActive(a.lire) ? await versionAtelierDeM07({ db: a.db as ClientAtelier, identite: a.identite, sorties, resultat }) : {};
      // MISSION-EXECUTANTS-1 : plans, IFC et DPGF déclarés par le moteur, lus sans confiance ({} interrupteurs éteints).
      const donneesLivrables = donneesLivrablesMoteur(a.lire, resultat, { travailId: dernierTravail, userId: a.identite.userId });
      if (!b.applique) {
        return {
          blocs: [{ type: 'texte', markdown: `### Dossier projet du moteur\n${r.dossier.resume ?? 'Maquette, plans, IFC et DPGF produits par le service moteur.'}\n\n**Second bilan non calculé** : ${b.raisons.join(' ; ')}. Le bilan de M13 reste le bilan de la mission.${cg ? `\n\n${markdownControle(cg.controle, cg.objet)}` : ''}`, resume: 'Dossier projet du moteur ; second bilan non calculé.' }, ...(blocCg ? [blocCg] : [])],
          artefacts, donnees: { dossier_projet: dossier, second_bilan: null, second_bilan_refus: b.raisons, ...donneesCg, ...donneesAtelier, ...donneesLivrables },
        } satisfies ResultatModule;
      }
      const blocs = blocsSecondBilan(b, { cleMission: a.identite.cleMission, travailId: dernierTravail, noteVrd: noteVrdExterieursDpgf(r.retour), resume: r.dossier.resume, hypotheses: r.dossier.hypotheses, controlesEnEchec: r.dossier.controlesEnEchec, ...(cg ? { controleGabarit: cg } : {}), ...(prixM13 ? { prixVente: prixM13 } : {}), ...(varianteDeLaMission(c.livres) ? { varianteMission: varianteDeLaMission(c.livres) } : {}) });
      if (blocCg) blocs.push(blocCg);
      const pont = await lirePont(a.db, a.identite);
      await ecrirePont(a.db, a.identite, { ...pont, secondBilan: { travailId: dernierTravail, resultatEur: b.apres.resultatEur, chargeFonciereEur: b.apres.chargeFonciereEur, le: new Date(a.horloge()).toISOString() } });
      return {
        blocs, artefacts,
        donnees: {
          dossier_projet: dossier,
          second_bilan: {
            charge_fonciere_eur: b.apres.chargeFonciereEur, resultat_eur: b.apres.resultatEur, retenu: false,
            ...(prixM13 ? { prix_vente: { eur_m2: prixM13.prixEurM2, base: prixM13.base, origine: prixM13.origine, millesime: prixM13.millesime, source: prixM13.source } } : {}),
          },
          ...donneesCg,
          ...donneesAtelier,
          ...donneesLivrables,
        },
      } satisfies ResultatModule;
    },
  };
}
