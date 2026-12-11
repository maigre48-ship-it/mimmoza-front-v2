// scripts/parcours/banc-grille.ts — PARCOURS-BANC-1 (lot PC-L) ; bloc B12 revu par PARCOURS-BANC-3 (grille parcours-banc-3)
// PARCOURS-BANC-5 — grille VALIDÉE PAR ALBÉ le 11/12/2026 (D-B5-1, noté par PARCOURS-BANC-6) : grille « v5 » (par défaut) = grille « v4 » (parcours-banc-3, inchangée par
// parcours-banc-4) avec B9 (la DPGF de M07 → second bilan est créditée, D-M07-4) et B12 (une question posée AU LIEU d'une
// panne est comptée, D-M06-5). La grille « v4 » reste disponible (`--grille v4`) pour comparer, et les planchers mesurés
// avec elle restent vérifiés avec elle.
// PARCOURS-BANC-7 — GRILLE v6 À VALIDER PAR ALBÉ (D-B6-1, recommandée) : grille « v6 » (par défaut) = grille « v5 » avec
// B12 seul changé : un arrêt de M06 MOTIVÉ PAR UNE RÈGLE LUE (secteur de carte communale TYPESECT 03 « non ouvert à la
// construction » ou TYPESECT 02 « réservé aux activités », avec son motif) n'est plus une « panne sans question » : la
// mission n'est pas « bloquée », elle a conclu à bon droit. La grille « v5 » reste disponible (`--grille v5`) et ses
// planchers restent vérifiés avec elle.
// =============================================================================
// Grille « Parcours complet » sur 100 (PARCOURS-COMPLET-1 § 6 : 13 blocs pondérés) et calcul du score à partir des
// ÉTAPES notées par le banc (scripts/parcours/banc.ts). Module PUR : aucune lecture de fichier, aucun réseau.
//
// Notes d'étape : reussi · question (la mission attend une réponse de l'utilisateur) · echec · hors_mission (module
// « bientôt » dans la grille active : la mission ne peut pas le commander) · pc_albe (l'étape s'exécute sur le PC
// d'Albé : service moteur du Studio, worker Unreal) · non_rejouable (aucune donnée réelle collectée pour la rejouer
// hors ligne : l'étape est EXCLUE du dénominateur de son bloc, jamais comptée comme réussie ni comme échouée).
//
// Points d'un bloc = poids × part des parcelles RE-JOUABLES qui passent (sauf blocs binaires). Les règles de chaque
// bloc sont écrites ci-dessous, une par bloc, et recopiées dans le journal (docs/mon-petit-promoteur/PARCOURS-BANC-1-journal.md).
// =============================================================================

export type NoteEtape = 'reussi' | 'question' | 'echec' | 'hors_mission' | 'pc_albe' | 'non_rejouable';

export const LIBELLE_NOTE: Readonly<Record<NoteEtape, string>> = {
  reussi: 'réussi', question: 'question', echec: 'échec', hors_mission: 'hors mission', pc_albe: 'PC d’Albé requis', non_rejouable: 'non rejouable hors ligne',
};

/** Étape notée d'un module de la mission, pour une parcelle et une entrée. */
export interface Etape {
  readonly code: string;
  readonly note: NoteEtape;
  /** Raison lisible (message de panne, question posée, constat). */
  readonly raison: string | null;
}

/** Résultat d'une mission rejouée (une parcelle, une entrée). */
export interface MissionRejouee {
  readonly cas: string;
  /** `parcours` : entrée par adresse (adresse réelle si connue, sinon adresse de rejeu résolue sur la parcelle) ;
   *  `identifiant` : entrée par l'identifiant cadastral seul. */
  readonly entree: 'parcours' | 'identifiant';
  /** L'adresse donnée est une adresse postale RÉELLE (et non une adresse de rejeu). */
  readonly adresseReelle: boolean;
  readonly statutMission: string;
  readonly etapes: readonly Etape[];
  /** PARCOURS-BANC-3 : la mission a posé une question, reçu la réponse (simulée pour le banc) et repris. Absent = non. */
  readonly repriseApresReponse?: boolean;
  /** Mesures complémentaires lues sur les livrables. */
  readonly mesures: {
    readonly sdpM03: number | null;
    readonly prixNeufM05: number | null;
    /** Dossier banque du site (code du site, depuis la conversation) : statut affiché sur la page de garde. */
    readonly gardeDossierBanque: 'bilan calculé' | 'bilan à compléter' | 'bilan non renseigné' | null;
    /** PARCOURS-BANC-5 : M07 a rendu un second bilan calculé sur la DPGF du moteur (donnees.M07.second_bilan). Absent = non. */
    readonly secondBilanM07?: boolean;
    /** PARCOURS-BANC-5 : M07 a livré une DPGF (dossier_projet.total_ht > 0) ; raison du refus du second bilan, s'il y en a une. */
    readonly dpgfM07?: boolean;
    readonly refusSecondBilanM07?: string | null;
    /** PARCOURS-BANC-7 : modules des livrables de M07 retirés par le filtrage (COPILOT_M07_LIVRABLES_ACHETES) ; null = pas de filtrage. */
    readonly livrablesNonCompris?: readonly string[] | null;
    /** PARCOURS-BANC-7 : version de l'Atelier écrite par M07 (COPILOT_M07_VERSION_ATELIER) : « ecrite », « refus : … », « absente ». */
    readonly versionAtelierM07?: string | null;
    /** PARCOURS-BANC-7 : module de rendu exercé (M15 / M14), sa grille, livré ou non, maquette rendue (modele_ref déposé au worker simulé). */
    readonly rendu?: { readonly code: string; readonly grille: string; readonly livre: boolean; readonly conceptionRendue: string | null } | null;
  };
}

/** Constats déclarés, chacun avec sa PREUVE vérifiée par le banc (fichier présent, sortie réelle figée). */
export interface Constats {
  /** Sortie réelle du service moteur du Studio (maquette + plans + IFC + DPGF) : prouvée si terminée, IFC valide, DPGF > 0. */
  readonly moteurProuve: boolean;
  /** Code de la chaîne DPGF → bilan présent dans la branche (interrupteur éteint en production). */
  readonly codeDpgfBilan: boolean;
  /** Code des rendus (image, film, visite) présent dans la branche (commande hors mission). */
  readonly codeRendus: boolean;
}

export interface Bloc {
  readonly code: string;
  readonly libelle: string;
  readonly poids: number;
  readonly critere: string;
}

/** Versions de la grille de notation : `v6` (PARCOURS-BANC-7, par défaut, À VALIDER PAR ALBÉ) ; `v5` (PARCOURS-BANC-5,
 *  validée) ; `v4` (parcours-banc-3 / parcours-banc-4). */
export type VersionGrille = 'v4' | 'v5' | 'v6';
export const VERSIONS_GRILLE: readonly VersionGrille[] = ['v4', 'v5', 'v6'];
export const GRILLE_PAR_DEFAUT: VersionGrille = 'v6';
export const NOM_GRILLE: Readonly<Record<VersionGrille, string>> = { v4: 'parcours-banc-3 (v4)', v5: 'parcours-banc-5 (v5, validée par Albé le 11/12, D-B5-1)', v6: 'parcours-banc-7 (v6, À VALIDER PAR ALBÉ, D-B6-1)' };

/** Grille v4 (parcours-banc-3, utilisée par parcours-banc-3 et parcours-banc-4) : gardée telle quelle pour comparer. */
export const GRILLE_V4: readonly Bloc[] = [
  { code: 'B1', libelle: 'Entrée adresse ET identifiant', poids: 6, critere: 'M01 livré par adresse réelle (½) et par identifiant cadastral seul (½)' },
  { code: 'B2', libelle: 'Urbanisme chiffré', poids: 10, critere: 'M03 livré avec une SDP > 0' },
  { code: 'B3', libelle: 'Risques', poids: 4, critere: 'M04 livré' },
  { code: 'B4', libelle: 'Marché + prix du neuf', poids: 8, critere: 'M05 livré (½) avec un prix du neuf (½ : médiane VEFA de M05, ou bilan M13 livré sans saisie)' },
  { code: 'B5', libelle: 'Programme', poids: 6, critere: 'M06 livré' },
  { code: 'B6', libelle: 'Bilan sans saisie', poids: 8, critere: 'M13 livré sans question à l’utilisateur' },
  { code: 'B7', libelle: 'Pont mission → maquette', poids: 10, critere: 'binaire : M07 commandé dans la mission sur le programme de la mission (réussi ou exécuté sur le PC), sur au moins une parcelle' },
  { code: 'B8', libelle: 'Maquette, plans, IFC, DPGF', poids: 12, critere: 'moteur prouvé (½, sortie réelle figée) + part de M07, M08, M09, M12a, M12b atteints par la mission (½)' },
  { code: 'B9', libelle: 'DPGF → bilan', poids: 4, critere: 'code prêt (1) + M12a livré hors PC et M13 livré dans la même mission (3 ; 1,5 si M12a sur le PC)' },
  { code: 'B10', libelle: 'Visuels', poids: 12, critere: 'M14, M15, M16 (4 chacun) : livré sans PC 4, sur le PC 2, hors mission avec code prêt 1' },
  { code: 'B11', libelle: 'Documents', poids: 8, critere: 'M17 livré (4) + M18 livré (2) + page de garde du dossier banque « bilan calculé » quand M13 est livré (2)' },
  { code: 'B12', libelle: 'Orchestration', poids: 8, critere: 'part des 16 modules du parcours commandables en une validation (4) + part des missions interrompues PAR UNE QUESTION à l’utilisateur qui restent en attente de reprise ou ont repris après la réponse (4 ; 4 si aucune question). Grille parcours-banc-3 (décision d’Albé du 09/12, 21 h 55) : une panne sans question est comptée dans les blocs métier, pas ici' },
  { code: 'B13', libelle: 'Indépendance du PC', poids: 4, critere: 'binaire : aucun module du parcours hors mission ni sur le PC d’Albé' },
];

/** Grille v5 (PARCOURS-BANC-5, validée par Albé le 11/12/2026, D-B5-1) : B9 et B12 changent ; les 11 autres blocs sont ceux de la v4. */
export const GRILLE: readonly Bloc[] = GRILLE_V4.map((b) => {
  if (b.code === 'B9') return { ...b, critere: 'code prêt (1) + DPGF → bilan dans la même mission (3) : M12a livré hors PC et M13 livré (3) ; M12a sur le PC et M13 livré (1,5) ; NOUVEAU (D-M07-4) : M07 a rendu un second bilan sur la DPGF du moteur et M13 est livré (3 hors PC ; 1,5 sur le PC)' };
  if (b.code === 'B12') return { ...b, critere: 'part des 16 modules du parcours commandables en une validation (4) + part des missions BLOQUÉES (un module du parcours en panne, ou une question posée) où le blocage est une QUESTION à l’utilisateur, en attente de reprise ou reprise après la réponse (4 ; 4 si aucune mission bloquée). Grille parcours-banc-5 (D-M06-5) : une question posée AU LIEU d’une panne est comptée ; une panne sans question fait perdre ce demi-bloc (les étapes « non rejouables » n’entrent pas)' };
  return b;
});

/** Grille v6 (PARCOURS-BANC-7, GRILLE v6 À VALIDER PAR ALBÉ, D-B6-1) : B12 seul change ; les 12 autres blocs sont ceux de la v5. */
export const GRILLE_V6: readonly Bloc[] = GRILLE.map((b) => (b.code === 'B12' ? { ...b, critere: `${b.critere}. Grille parcours-banc-7 (D-B6-1) : un arrêt de M06 MOTIVÉ PAR UNE RÈGLE LUE (secteur de carte communale TYPESECT 03 « non ouvert à la construction » ou TYPESECT 02 « réservé aux activités », motif et secteur dits) n’est pas une panne : la mission n’est pas comptée comme bloquée` } : b));

/** Blocs d'une version de la grille. */
export const grilleDe = (v: VersionGrille): readonly Bloc[] => (v === 'v4' ? GRILLE_V4 : v === 'v6' ? GRILLE_V6 : GRILLE);

/**
 * PARCOURS-BANC-7 (grille v6, D-B6-1) : arrêt de M06 motivé par une règle LUE — M06 en échec dont la raison est l'un des
 * deux arrêts de `reglesDeclareesOuQuestion` (mission-carte-saisie.ts, D-M06-3 / URBA-SUITE-1) ET qui cite le secteur
 * lu (« TYPESECT 03 » ou « TYPESECT 02 ») : sans secteur cité, l'arrêt reste une panne (rien ne prouve que la règle a été lue).
 */
const RE_ARRET_M06_REGLE_LUE = /secteur de la carte communale non ouvert à la construction|secteur réservé aux activités/;
export function arretM06RegleLue(e: Etape | undefined): boolean {
  if (!e || e.code !== 'M06' || e.note !== 'echec') return false;
  const r = e.raison ?? '';
  return RE_ARRET_M06_REGLE_LUE.test(r) && /TYPESECT 0[23]\b/.test(r);
}

/** Modules du parcours « dossier complet » (rapport § 2 : parcelle → … → dossier banque). M02, M10, M11, M13b, M19 : hors parcours. */
export const MODULES_PARCOURS = ['M01', 'M03', 'M04', 'M05', 'M06', 'M07', 'M08', 'M09', 'M12a', 'M12b', 'M13', 'M14', 'M15', 'M16', 'M17', 'M18'] as const;

export interface ScoreBloc { readonly code: string; readonly libelle: string; readonly poids: number; readonly points: number; readonly detail: string }
export interface Score { readonly total: number; readonly blocs: readonly ScoreBloc[] }

const arrondi = (x: number) => Math.round(x * 100) / 100;
const note = (m: MissionRejouee, code: string): NoteEtape | null => m.etapes.find((e) => e.code === code)?.note ?? null;

/** Part des missions (où l'étape est rejouable) qui satisfont `ok`. p = null si aucune mission n'est rejouable pour ce bloc. */
function part(missions: readonly MissionRejouee[], code: string, ok: (m: MissionRejouee) => boolean): { n: number; d: number; p: number | null } {
  const r = missions.filter((m) => { const n = note(m, code); return n !== null && n !== 'non_rejouable'; });
  const n = r.filter(ok).length;
  return { n, d: r.length, p: r.length ? n / r.length : null };
}
const fr = (x: { n: number; d: number }) => (x.d ? `${x.n} / ${x.d}` : 'aucune parcelle rejouable');

export function calculerScore(missions: readonly MissionRejouee[], constats: Constats, ouverts: readonly string[], grille: VersionGrille = GRILLE_PAR_DEFAUT): Score {
  const blocsGrille = grilleDe(grille);
  const P = missions.filter((m) => m.entree === 'parcours');
  const I = missions.filter((m) => m.entree === 'identifiant');
  const blocs: ScoreBloc[] = [];
  const pousser = (code: string, points: number, detail: string) => {
    const b = blocsGrille.find((x) => x.code === code)!;
    blocs.push({ code, libelle: b.libelle, poids: b.poids, points: arrondi(Math.min(b.poids, Math.max(0, points))), detail });
  };
  const livre = (code: string) => (m: MissionRejouee) => note(m, code) === 'reussi';

  // B1
  const b1a = part(P.filter((m) => m.adresseReelle), 'M01', livre('M01'));
  const b1b = part(I, 'M01', livre('M01'));
  pousser('B1', 3 * (b1a.p ?? 0) + 3 * (b1b.p ?? 0), `adresse réelle ${fr(b1a)} ; identifiant seul ${fr(b1b)}`);
  // B2
  const b2 = part(P, 'M03', (m) => note(m, 'M03') === 'reussi' && (m.mesures.sdpM03 ?? 0) > 0);
  pousser('B2', 10 * (b2.p ?? 0), `M03 avec SDP > 0 : ${fr(b2)}`);
  // B3
  const b3 = part(P, 'M04', livre('M04'));
  pousser('B3', 4 * (b3.p ?? 0), `M04 livré : ${fr(b3)}`);
  // B4
  const b4a = part(P, 'M05', livre('M05'));
  const b4b = part(P, 'M05', (m) => note(m, 'M05') === 'reussi' && ((m.mesures.prixNeufM05 ?? 0) > 0 || note(m, 'M13') === 'reussi'));
  pousser('B4', 4 * (b4a.p ?? 0) + 4 * (b4b.p ?? 0), `M05 livré ${fr(b4a)} ; prix du neuf ${fr(b4b)}`);
  // B5
  const b5 = part(P, 'M06', livre('M06'));
  pousser('B5', 6 * (b5.p ?? 0), `M06 livré : ${fr(b5)}`);
  // B6
  const b6 = part(P, 'M13', livre('M13'));
  const q6 = P.filter((m) => note(m, 'M13') === 'question').length;
  pousser('B6', 8 * (b6.p ?? 0), `M13 livré sans saisie : ${fr(b6)}${q6 ? ` (${q6} en attente d’une réponse de l’utilisateur)` : ''}`);
  // B7
  const pont = P.some((m) => ['reussi', 'pc_albe'].includes(note(m, 'M07') ?? ''));
  pousser('B7', pont ? 10 : 0, pont ? 'M07 commandé dans la mission sur son programme' : `M07 : ${[...new Set(P.map((m) => note(m, 'M07') ?? 'absent'))].join(', ')}`);
  // B8
  const aval = ['M07', 'M08', 'M09', 'M12a', 'M12b'];
  const atteints = aval.filter((c) => P.some((m) => ['reussi', 'pc_albe'].includes(note(m, c) ?? '')));
  pousser('B8', (constats.moteurProuve ? 6 : 0) + 6 * (atteints.length / aval.length),
    `moteur ${constats.moteurProuve ? 'prouvé (sortie réelle figée)' : 'non prouvé'} ; atteints par la mission : ${atteints.length} / ${aval.length}${atteints.length ? ` (${atteints.join(', ')})` : ''}`);
  // B9
  const dpgfM12a = P.some((m) => note(m, 'M12a') === 'reussi' && note(m, 'M13') === 'reussi') ? 3
    : P.some((m) => note(m, 'M12a') === 'pc_albe' && note(m, 'M13') === 'reussi') ? 1.5 : 0;
  // PARCOURS-BANC-5 (grille v5, D-M07-4) : la DPGF de M07 (moteur) → second bilan, M13 livré dans la même mission.
  const avecSecondBilan = (n: NoteEtape) => P.some((m) => note(m, 'M07') === n && m.mesures.secondBilanM07 === true && note(m, 'M13') === 'reussi');
  const dpgfM07 = grille === 'v4' ? 0 : avecSecondBilan('reussi') ? 3 : avecSecondBilan('pc_albe') ? 1.5 : 0;
  const dpgf = Math.max(dpgfM12a, dpgfM07);
  const refus = grille === 'v4' ? null : P.find((m) => m.mesures.dpgfM07 === true && !m.mesures.secondBilanM07 && m.mesures.refusSecondBilanM07)?.mesures.refusSecondBilanM07 ?? null;
  const origine = dpgf === 0 ? `non${refus ? ` (DPGF de M07 livrée, second bilan refusé : ${refus})` : ''}` : dpgfM12a >= dpgfM07 ? `oui (M12a → M13${dpgfM12a < 3 ? ', sur le PC' : ''})` : `oui (DPGF de M07 → second bilan, M13 livré${dpgfM07 < 3 ? ' ; M07 sur le PC' : ''})`;
  pousser('B9', (constats.codeDpgfBilan ? 1 : 0) + dpgf, `code prêt : ${constats.codeDpgfBilan ? 'oui' : 'non'} ; DPGF → bilan dans la mission : ${origine}`);
  // B10
  const visuels = ['M14', 'M15', 'M16'].map((c) => {
    const notes = P.map((m) => note(m, c));
    const v = notes.includes('reussi') ? 4 : notes.includes('pc_albe') ? 2 : notes.every((n) => n === 'hors_mission' || n === null) && constats.codeRendus ? 1 : 0;
    return { c, v };
  });
  pousser('B10', visuels.reduce((s, x) => s + x.v, 0), visuels.map((x) => `${x.c} ${x.v}`).join(' ; '));
  // B11
  const m17 = part(P, 'M17', livre('M17'));
  const m18 = part(P, 'M18', livre('M18'));
  const avecBilan = P.filter((m) => note(m, 'M13') === 'reussi');
  const garde = avecBilan.filter((m) => m.mesures.gardeDossierBanque === 'bilan calculé').length;
  pousser('B11', 4 * (m17.p ?? 0) + 2 * (m18.p ?? 0) + 2 * (avecBilan.length ? garde / avecBilan.length : 0),
    `M17 ${fr(m17)} ; M18 ${fr(m18)} ; page de garde cohérente ${avecBilan.length ? `${garde} / ${avecBilan.length}` : 'non mesurable (aucun bilan livré)'}`);
  // B12
  const ouvertsParcours = MODULES_PARCOURS.filter((c) => ouverts.includes(c));
  // Grille parcours-banc-3 (décision d'Albé du 09/12, 21 h 55, recommandation D-B2-1) : seules comptent les missions
  // interrompues par une QUESTION posée à l'utilisateur ; elles passent si elles restent en attente de reprise ou ont repris
  // après la réponse. Une panne réelle (ex. Bayonne, règlement non lu) est comptée dans les blocs métier (B2, B5, B6, B11…).
  const parQuestion = P.filter((m) => m.repriseApresReponse === true
    || m.etapes.some((e) => (MODULES_PARCOURS as readonly string[]).includes(e.code) && e.note === 'question'));
  const reprisables = parQuestion.filter((m) => m.repriseApresReponse === true || m.statutMission.startsWith('en_attente'));
  if (grille === 'v4') {
    pousser('B12', 4 * (ouvertsParcours.length / MODULES_PARCOURS.length) + 4 * (parQuestion.length ? reprisables.length / parQuestion.length : 1),
      `modules du parcours commandables : ${ouvertsParcours.length} / ${MODULES_PARCOURS.length} ; missions interrompues par une question, en attente de reprise ou reprises après la réponse : ${parQuestion.length ? `${reprisables.length} / ${parQuestion.length}` : 'aucune question posée'}`);
  } else {
    // PARCOURS-BANC-5 (grille v5, D-M06-5) : une mission est BLOQUÉE si un module du parcours tombe en panne (note « échec »
    // avec « Panne » dans sa raison ; un module seulement retiré parce qu'un amont manque n'en est pas une) ou si une question
    // est posée. Elle passe si le blocage est une question restée en attente de reprise ou reprise après la réponse (même
    // si la réponse est « je ne sais pas » : la question a été posée au lieu d'une panne). Une panne sans question échoue.
    // PARCOURS-BANC-7 (grille v6, D-B6-1) : un arrêt de M06 motivé par une règle lue n'est pas une panne.
    const enPanne = (m: MissionRejouee) => m.etapes.some((e) => (MODULES_PARCOURS as readonly string[]).includes(e.code) && e.note === 'echec' && /Panne/.test(e.raison ?? '')
      && !(grille === 'v6' && arretM06RegleLue(e)));
    const arretsRegleLue = grille === 'v6' ? P.filter((m) => m.etapes.some((e) => arretM06RegleLue(e))).length : 0;
    const bloquees = P.filter((m) => parQuestion.includes(m) || enPanne(m));
    // Une mission en attente d'une question mais AUSSI en panne sur un autre module, sans reprise, ne passe pas.
    const passent = bloquees.filter((m) => reprisables.includes(m) && (!enPanne(m) || m.repriseApresReponse === true));
    pousser('B12', 4 * (ouvertsParcours.length / MODULES_PARCOURS.length) + 4 * (bloquees.length ? passent.length / bloquees.length : 1),
      `modules du parcours commandables : ${ouvertsParcours.length} / ${MODULES_PARCOURS.length} ; missions bloquées (panne ou question) où une question a été posée au lieu d’une panne, en attente de reprise ou reprises après la réponse (interrompues par une question) : ${bloquees.length ? `${passent.length} / ${bloquees.length}` : 'aucune mission bloquée, aucune question posée'}${arretsRegleLue ? ` ; arrêt(s) de M06 motivé(s) par une règle lue, non comptés comme bloqués (v6) : ${arretsRegleLue}` : ''}`);
  }
  // B13
  const dependants = MODULES_PARCOURS.filter((c) => P.some((m) => ['pc_albe', 'hors_mission'].includes(note(m, c) ?? '')));
  pousser('B13', dependants.length ? 0 : 4, dependants.length ? `hors mission ou sur le PC : ${dependants.join(', ')}` : 'aucune étape sur le PC ni hors mission');

  return { total: arrondi(blocs.reduce((s, b) => s + b.points, 0)), blocs };
}

/** Tableau texte du score. */
export function tableauScore(s: Score): string {
  const l = ['Bloc | Poids | Points | Détail', '---|---|---|---'];
  for (const b of s.blocs) l.push(`${b.code} ${b.libelle} | ${b.poids} | ${String(b.points).replace('.', ',')} | ${b.detail}`);
  l.push(`TOTAL | 100 | ${String(s.total).replace('.', ',')} |`);
  return l.join('\n');
}
