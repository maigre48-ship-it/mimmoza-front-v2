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

import type { Bloc, BlocSyntheseFinanciere, Chiffre } from '../conversation/blocs.ts';
import { PanneModule, type ContexteExecution, type ResultatModule } from '../mission-carte/execution.ts';
import type { ClientMissionCarte } from '../mission-carte/port-supabase.ts';
import { OPERATION_DOSSIER_PROJET, cleIdempotenceMoteur } from '../moteur/fileMoteur.ts';
import { portMoteurServeur, type ClientMoteurServeur, type PortMoteurServeur } from '../moteur/fileMoteurServeur.ts';
import { bilanAvecDpgfMoteur, controleGabaritMoteur, demandeDossierProjetDepuisMission, noteVrdExterieursDpgf, retourMoteurDossierProjet, type ResultatPontBilan } from '../projet/pontMission.ts';
// PARCOURS-INTEGRATION-2 (interrupteur COPILOT_URBA_CHIFFRES, éteint par défaut) : contrôle du gabarit du moteur.
import { blocControleGabarit, markdownControle } from '../urbanisme/raccordementChiffres.ts';
import type { ControleGabarit } from '../urbanisme/chiffres.ts';
import type { IdentiteMission } from './identite.ts';
import { assurerEtatProjet, ecrirePont, lirePont, sortiesDepuisLivres, type EtatPont } from './pontProjet.ts';
// MISSION-M07-1 (interrupteur COPILOT_MISSION_M07, éteint : rien ne change) : en-tête du bloc M03 gardé pour la fin.
import { missionM07Active } from '../billing/grille-m07.ts';
import type { EtatTravail, ExecuteurLong } from './tranche.ts';

export const INTERRUPTEUR_MOTEUR_DOSSIER = 'COPILOT_MISSION_MOTEUR_DOSSIER';
export const MODULE_DOSSIER_PROJET = 'M07' as const;
export const moteurDossierActif = (lire: (k: string) => string | undefined): boolean => lire(INTERRUPTEUR_MOTEUR_DOSSIER) === 'actif';
/** PARCOURS-INTEGRATION-2 : même interrupteur que le chat (copilot-chat/agent/urbanisme.ts), lu par l'exécutant long. */
export const INTERRUPTEUR_URBA_CHIFFRES = 'COPILOT_URBA_CHIFFRES';
export const urbaChiffresActifFond = (lire: (k: string) => string | undefined): boolean => lire(INTERRUPTEUR_URBA_CHIFFRES) === 'actif';

/** Contrôle du gabarit du moteur, joint au résultat de mission et au second bilan (PARCOURS-INTEGRATION-2). */
export interface ControleJoint { readonly controle: ControleGabarit; readonly objet: string }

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

/** Blocs du SECOND bilan (DPGF du moteur), avec le bouton « Retenir ce bilan ». Pur. */
export function blocsSecondBilan(b: Extract<ResultatPontBilan, { applique: true }>, o: { cleMission: string; travailId: string | null; noteVrd: string | null; resume: string | null; hypotheses: readonly string[]; controlesEnEchec: readonly string[]; controleGabarit?: ControleJoint | null }): Bloc[] {
  const ref = `mission-carte:${o.cleMission}#M07.second-bilan`;
  const ch = (valeur: number, cle: string, unite: Chiffre['unite'] = 'EUR'): Chiffre => ({ valeur, unite, source: 'calcule', ref: `${ref}.${cle}` });
  const a = b.bilanApres;
  const synthese: BlocSyntheseFinanciere = {
    type: 'synthese_financiere',
    titre: 'Second bilan — travaux chiffrés par la DPGF du moteur (à retenir d’un clic)',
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
      'Le bilan de M13 reste celui de la mission tant que vous ne retenez pas celui-ci.',
      ...(o.noteVrd ? [o.noteVrd] : []),
      // PARCOURS-INTEGRATION-2 : alertes du contrôle du gabarit (valeurs lues), jamais « conforme ».
      ...(o.controleGabarit && o.controleGabarit.controle.depassements ? [`Gabarit du moteur : ${o.controleGabarit.controle.message}`] : []),
      ...b.notes.slice(0, 4),
    ].map((x) => x.slice(0, 300)).slice(0, 10),
  };
  const md = [
    '### Second bilan : avec la DPGF du service moteur',
    o.resume ? `Dossier projet du moteur : ${o.resume}` : '',
    '\n| | Bilan de M13 (ratio) | DPGF, foncier constant | DPGF, à rebours |\n|---|---|---|---|',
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
    { type: 'texte', markdown: md.slice(0, 12_000), resume: `Second bilan avec la DPGF du moteur : charge foncière ${eur(b.apres.chargeFonciereEur)} (contre ${eur(b.avant.chargeFonciereEur)}).` },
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
  return {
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
      const b = bilanAvecDpgfMoteur(sorties, r.retour);
      const artefacts = [`moteur:${dernierTravail ?? 'dossier-projet'}`];
      const dossier = { resume: r.dossier.resume, hypotheses: r.dossier.hypotheses, controles_en_echec: r.dossier.controlesEnEchec, total_ht: r.retour.chiffrage.totalHT, aleas_ht: r.retour.chiffrage.aleasHT, lots: r.retour.chiffrage.parLot.length };
      // PARCOURS-INTEGRATION-2 : gabarit du moteur contrôlé contre les valeurs LUES (interrupteur ; éteint : rien).
      const cg = urbaChiffresActifFond(a.lire) ? controleGabaritMoteur(sorties, resultat) : null;
      const blocM03 = (c.livres.get('M03')?.blocs ?? []).find((x) => x.type === 'contraintes_reglementaires')
        ?? (cg && missionM07Active(a.lire) ? (await lirePont(a.db, a.identite)).enteteM03 ?? undefined : undefined);
      const blocCg = cg ? blocControleGabarit(blocM03, cg.controle, cg.objet) : null;
      const donneesCg = cg ? { controle_gabarit: { objet: cg.objet, depassements: cg.controle.depassements, non_controles: cg.controle.non_controles, message: cg.controle.message, alertes: cg.controle.alertes.map((x) => ({ champ: x.champ, nature: x.nature, message: x.message })) } } : {};
      if (!b.applique) {
        return {
          blocs: [{ type: 'texte', markdown: `### Dossier projet du moteur\n${r.dossier.resume ?? 'Maquette, plans, IFC et DPGF produits par le service moteur.'}\n\n**Second bilan non calculé** : ${b.raisons.join(' ; ')}. Le bilan de M13 reste le bilan de la mission.${cg ? `\n\n${markdownControle(cg.controle, cg.objet)}` : ''}`, resume: 'Dossier projet du moteur ; second bilan non calculé.' }, ...(blocCg ? [blocCg] : [])],
          artefacts, donnees: { dossier_projet: dossier, second_bilan: null, second_bilan_refus: b.raisons, ...donneesCg },
        } satisfies ResultatModule;
      }
      const blocs = blocsSecondBilan(b, { cleMission: a.identite.cleMission, travailId: dernierTravail, noteVrd: noteVrdExterieursDpgf(r.retour), resume: r.dossier.resume, hypotheses: r.dossier.hypotheses, controlesEnEchec: r.dossier.controlesEnEchec, ...(cg ? { controleGabarit: cg } : {}) });
      if (blocCg) blocs.push(blocCg);
      const pont = await lirePont(a.db, a.identite);
      await ecrirePont(a.db, a.identite, { ...pont, secondBilan: { travailId: dernierTravail, resultatEur: b.apres.resultatEur, chargeFonciereEur: b.apres.chargeFonciereEur, le: new Date(a.horloge()).toISOString() } });
      return {
        blocs, artefacts,
        donnees: { dossier_projet: dossier, second_bilan: { charge_fonciere_eur: b.apres.chargeFonciereEur, resultat_eur: b.apres.resultatEur, retenu: false }, ...donneesCg },
      } satisfies ResultatModule;
    },
  };
}
