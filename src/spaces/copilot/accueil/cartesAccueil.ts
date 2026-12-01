// src/spaces/copilot/accueil/cartesAccueil.ts
// =============================================================================
// Intégration MPP 2 — grille d'accueil de /mimmozia (« tout le champ des possibles », demande d'Albé). Module PUR.
//
// HONNÊTETÉ : chaque carte dit ce qui marche AUJOURD'HUI depuis le chat seul, sans onglet Studio ouvert
// (MISSION-A-LA-CARTE.md § 2.1, colonne « Studio aujourd'hui »). Une capacité qui exige encore le Studio, le service
// de calcul ou un interrupteur non posé porte la mention « bientôt » : la carte préremplit alors une demande que Mimmo
// sait traiter aujourd'hui, ou explique ce qui est en cours. Un clic ne fait que PRÉREMPLIR la barre de saisie (ou
// ouvrir le sélecteur de fichiers) : rien n'est envoyé, aucun jeton n'est consommé sans action de l'utilisateur.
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

export function cartesAccueil(o: { readonly lecturePlans: boolean }): readonly CarteAccueil[] {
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
