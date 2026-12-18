// src/spaces/copilot/accueil/cartesAccueil.ts
// =============================================================================
// Intégration MPP 2 — grille d'accueil de /mimmozia (« tout le champ des possibles », demande d'Albé). Module PUR.
//
// HONNÊTETÉ : chaque carte dit ce qui marche AUJOURD'HUI depuis le chat seul, sans onglet Studio ouvert
// (MISSION-A-LA-CARTE.md § 2.1, colonne « Studio aujourd'hui »). Une capacité qui exige encore le Studio, le service
// de calcul ou un interrupteur non posé porte la mention « bientôt » : la carte préremplit alors une demande que Mimmo
// sait traiter aujourd'hui, ou explique ce qui est en cours. Un clic ne fait que PRÉREMPLIR la barre de saisie (ou
// ouvrir le sélecteur de fichiers) : rien n'est envoyé, aucun jeton n'est consommé sans action de l'utilisateur.
//
// ACCUEIL-CARTES-1 (18/12/2026) : quand la GRILLE ACTIVE publiée (Administration › Tarifs) a été appliquée au démarrage
// (main.tsx → grilleActiveNavigateur.ts → grillePublieeEnVigueur()), l'état de chaque carte VIENT DE LA GRILLE : une carte
// est « disponible » dès qu'au moins un des modules qu'elle représente est « disponible » dans la grille active, sinon
// « bientôt ». Sans grille publiée (lecture lente, panne, grille refusée), comportement d'avant, inchangé.
// =============================================================================

export type EtatCarte = 'disponible' | 'bientot';
export type ActionCarte =
  | { readonly type: 'preremplir'; readonly texte: string }
  | { readonly type: 'fichier' }
  | { readonly type: 'expliquer' };

export interface CarteAccueil {
  readonly id: string;
  readonly titre: string;
  /** Une ligne d'explication (ce que fait la carte, sans promesse). */
  readonly explication: string;
  readonly etat: EtatCarte;
  readonly action: ActionCarte;
  /** Phrase affichée au clic d'une carte « bientôt » : ce qui est en cours, et ce qui marche déjà. */
  readonly enCours?: string;
  /** Module de MISSION-A-LA-CARTE § 2.1 (traçabilité). */
  readonly modules: readonly string[];
}

/** Interrupteur du front, posé EN MÊME TEMPS que le secret serveur COPILOT_MIMMO_BIM17=actif (lecture des plans). */
export function lecturePlansActive(env: Record<string, unknown> | undefined): boolean {
  return env?.['VITE_MIMMO_LECTURE_PLANS'] === 'actif';
}

/** Statut d'un module dans la grille active (sous-ensemble de ModuleMission, pour garder ce module pur). */
export interface ModuleGrilleAccueil { readonly code: string; readonly statutOffre: string }

export interface OptionsCartesAccueil {
  readonly lecturePlans: boolean;
  /** ACCUEIL-CARTES-1 : modules de la grille ACTIVE publiée ; absent ou null = grille non chargée (comportement d'avant). */
  readonly grille?: readonly ModuleGrilleAccueil[] | null;
}

/** Modules lus dans la grille active, par carte (ACCUEIL-CARTES-1). Une carte absente ne dépend pas de la grille. */
export const MODULES_GRILLE_PAR_CARTE: Readonly<Record<string, readonly string[]>> = {
  'deposer-plan': ['M02'],
  'mission-complete': ['M01', 'M02', 'M03', 'M04', 'M05', 'M06', 'M07', 'M08', 'M09', 'M10', 'M11', 'M12a', 'M12b', 'M13', 'M13b', 'M14', 'M15', 'M16', 'M17', 'M18', 'M19'],
  faisabilite: ['M06'],
  'bim-cout': ['M07', 'M12a', 'M12b'],
  'plans-architecte': ['M08'],
  visuels: ['M14', 'M15', 'M16'],
};

/** Vrai si au moins un des codes est « disponible » dans la grille. */
export function unModuleDisponible(grille: readonly ModuleGrilleAccueil[], codes: readonly string[]): boolean {
  return codes.some((c) => grille.some((m) => m.code === c && m.statutOffre === 'disponible'));
}

export function cartesAccueil(o: OptionsCartesAccueil): readonly CarteAccueil[] {
  if (o.grille) return cartesDepuisGrille(o.lecturePlans, o.grille);
  return cartesSansGrille(o);
}

/** Comportement d'avant ACCUEIL-CARTES-1 (grille active non chargée) : états écrits dans le code. */
function cartesSansGrille(o: { readonly lecturePlans: boolean }): readonly CarteAccueil[] {
  return [
    {
      id: 'deposer-plan', titre: 'Déposer un plan', modules: ['M02'],
      explication: 'DXF ou PDF + adresse : Mimmo lit niveaux, pièces et surfaces, puis pose ses questions.',
      etat: o.lecturePlans ? 'disponible' : 'bientot', action: { type: 'fichier' },
      ...(o.lecturePlans ? {} : { enCours: 'La lecture des plans par Mimmo (niveaux, pièces, surfaces) est en cours d’activation. Vous pouvez déjà joindre un plan : un PDF est lu comme document, un DXF de maison est lu dans le parcours « agrandir ma maison ».' }),
    },
    {
      id: 'mission-complete', titre: 'Mission complète à la carte', modules: ['M01-M19'],
      explication: 'Choisissez les études, recevez le dossier.',
      etat: 'bientot', action: { type: 'preremplir', texte: 'Je voudrais une mission complète pour ' },
      enCours: 'Le configurateur de mission arrive : en attendant, complétez l’adresse et Mimmo vous présente les études disponibles.',
    },
    {
      id: 'etudier-terrain', titre: 'Étudier un terrain', modules: ['M01', 'M03', 'M04'],
      explication: 'PLU, constructibilité, risques.', etat: 'disponible',
      action: { type: 'preremplir', texte: 'Étudie ce terrain : règles du PLU, constructibilité, risques et contraintes : ' },
    },
    {
      id: 'etude-marche', titre: 'Étude de marché', modules: ['M05'],
      explication: 'Prix DVF, évolution, comparables, population.', etat: 'disponible',
      action: { type: 'preremplir', texte: 'Fais l’étude de marché autour de cette adresse (prix DVF, évolution, comparables, population) : ' },
    },
    {
      id: 'faisabilite', titre: 'Faisabilité et programme', modules: ['M06'],
      explication: 'Règles de constructibilité aujourd’hui ; programme de logements bientôt.', etat: 'bientot',
      action: { type: 'preremplir', texte: 'Quelles sont les règles de constructibilité de ce terrain (hauteur, emprise, reculs, stationnement) ? Adresse : ' },
      enCours: 'Le programme de logements calculé automatiquement arrive ; Mimmo répond déjà sur les règles de constructibilité du terrain.',
    },
    {
      id: 'bilan-promoteur', titre: 'Bilan promoteur', modules: ['M13'],
      explication: 'Chiffre d’affaires, prix de revient, marge, seuil d’équilibre.', etat: 'disponible',
      action: { type: 'preremplir', texte: 'Calcule le bilan promoteur de mon opération (chiffre d’affaires, coûts, marge) : ' },
    },
    {
      id: 'bim-cout', titre: 'Maquette BIM et coût travaux', modules: ['M09', 'M12a', 'M12b'],
      explication: 'IFC, chiffrage par lots, DPGF.', etat: 'bientot', action: { type: 'expliquer' },
      enCours: 'La maquette IFC et le chiffrage par lots se calculent aujourd’hui dans le Studio 3D (mode expert, dans Paramètres) ; ils arrivent dans le chat seul avec le service de calcul de Mimmoza.',
    },
    {
      id: 'plans-architecte', titre: 'Plans d’architecte', modules: ['M08', 'M10', 'M19'],
      explication: 'Niveaux, coupes, façades, contrôle PMR.', etat: 'bientot', action: { type: 'expliquer' },
      enCours: 'Les plans d’architecte et le contrôle PMR se produisent aujourd’hui dans le Studio 3D (mode expert, dans Paramètres) ; ils arrivent dans le chat seul avec le service de calcul de Mimmoza.',
    },
    {
      id: 'visuels', titre: 'Perspectives, film et visite', modules: ['M14', 'M15', 'M16'],
      explication: 'Visuels du projet, avec devis avant tout lancement.', etat: 'bientot',
      action: { type: 'preremplir', texte: 'Quels visuels (perspectives, film, visite) peux-tu préparer pour mon projet, et à quel prix ? ' },
      enCours: 'Les rendus sont calculés par le moteur de rendu de Mimmoza, qui n’est pas encore disponible en continu : Mimmo vous dit ce qu’il peut lancer et présente toujours le devis avant.',
    },
  ];
}

/**
 * ACCUEIL-CARTES-1 : cartes dont l'état vient de la grille active publiée. Textes corrigés : « Plans de principe cotés »
 * (pas de coupes, façades ni contrôle PMR), maquette 3D + chiffrage par lot + DPGF (pas d'IFC promis), programme de
 * logements disponible quand M06 l'est. Les cartes non pilotées par la grille (terrain, marché, bilan) restent disponibles.
 */
/** Retire la phrase « en cours » d'une carte devenue disponible. */
function sansEnCours(c: CarteAccueil, retirer: boolean): CarteAccueil {
  if (!retirer) return c;
  const { enCours: _ignore, ...reste } = c;
  return reste;
}

function cartesDepuisGrille(lecturePlans: boolean, g: readonly ModuleGrilleAccueil[]): readonly CarteAccueil[] {
  const dispo = (id: string) => unModuleDisponible(g, MODULES_GRILLE_PAR_CARTE[id] ?? []);
  const sans = cartesSansGrille({ lecturePlans });
  const base = (id: string) => sans.find((c) => c.id === id)!;
  const etat = (ok: boolean): EtatCarte => (ok ? 'disponible' : 'bientot');

  const m02 = dispo('deposer-plan');
  const planOk = lecturePlans || m02;
  const deposerPlan: CarteAccueil = {
    ...sansEnCours(base('deposer-plan'), planOk),
    explication: lecturePlans || !m02
      ? 'DXF ou PDF + adresse : Mimmo lit niveaux, pièces et surfaces, puis pose ses questions.'
      : 'DXF ou PDF + adresse : la lecture du plan est incluse dans une mission à la carte.',
    etat: etat(planOk),
  };

  const missionOk = dispo('mission-complete');
  const mission: CarteAccueil = missionOk
    ? { id: 'mission-complete', titre: 'Mission complète à la carte', modules: ['M01-M19'],
        explication: 'Choisissez les études, recevez le dossier.', etat: 'disponible',
        action: { type: 'preremplir', texte: 'Je voudrais une mission complète pour ' } }
    : base('mission-complete');

  const faisaOk = dispo('faisabilite');
  const faisabilite: CarteAccueil = faisaOk
    ? { id: 'faisabilite', titre: 'Faisabilité et programme', modules: ['M06'],
        explication: 'Constructibilité, programme de logements et variantes.', etat: 'disponible',
        action: { type: 'preremplir', texte: 'Étudie la faisabilité de ce terrain et propose un programme de logements. Adresse : ' } }
    : base('faisabilite');

  const bimOk = dispo('bim-cout');
  const bimCout: CarteAccueil = {
    id: 'bim-cout', titre: 'Maquette 3D et coût travaux', modules: ['M07', 'M12a', 'M12b'],
    explication: 'Maquette 3D, chiffrage par lot, DPGF.', etat: etat(bimOk),
    ...(bimOk
      ? { action: { type: 'preremplir', texte: 'Je voudrais la maquette 3D et le chiffrage des travaux par lot (DPGF) de mon projet. Adresse : ' } as const }
      : { action: { type: 'expliquer' } as const,
          enCours: 'La maquette 3D et le chiffrage par lot ne sont pas encore ouverts dans la grille de prix en vigueur ; Mimmo répond déjà sur la faisabilité et le bilan.' }),
  };

  const plansOk = dispo('plans-architecte');
  const plans: CarteAccueil = {
    id: 'plans-architecte', titre: 'Plans de principe cotés', modules: ['M08'],
    explication: 'Plan de masse et plans cotés par niveau, à reprendre par un architecte.', etat: etat(plansOk),
    ...(plansOk
      ? { action: { type: 'preremplir', texte: 'Je voudrais les plans de principe cotés (plan de masse, plans par niveau) de mon projet. Adresse : ' } as const }
      : { action: { type: 'expliquer' } as const,
          enCours: 'Les plans de principe cotés ne sont pas encore ouverts dans la grille de prix en vigueur.' }),
  };

  const visuelsOk = dispo('visuels');
  const visiteOk = unModuleDisponible(g, ['M16']);
  const visuels: CarteAccueil = {
    ...sansEnCours(base('visuels'), visuelsOk),
    explication: visiteOk ? 'Perspectives, film et visite, avec devis avant tout lancement.' : 'Perspectives et film, avec devis avant tout lancement ; visite 360° bientôt.',
    etat: etat(visuelsOk),
  };

  return [deposerPlan, mission, base('etudier-terrain'), base('etude-marche'), faisabilite, base('bilan-promoteur'), bimCout, plans, visuels];
}

/** Libellé accessible d'une carte (« bientôt » lu par les lecteurs d'écran). */
export function nomAccessible(c: CarteAccueil): string {
  return `${c.titre}${c.etat === 'bientot' ? ' (bientôt)' : ''} — ${c.explication}`;
}

export interface EffetsCarte {
  preremplir(texte: string): void;
  ouvrirFichiers(): void;
  annoncer(texte: string | null): void;
}

/** Effet d'un clic : jamais d'envoi au modèle. */
export function activerCarte(c: CarteAccueil, e: EffetsCarte): void {
  e.annoncer(c.etat === 'bientot' ? c.enCours ?? null : null);
  if (c.action.type === 'preremplir') e.preremplir(c.action.texte);
  else if (c.action.type === 'fichier') e.ouvrirFichiers();
}
