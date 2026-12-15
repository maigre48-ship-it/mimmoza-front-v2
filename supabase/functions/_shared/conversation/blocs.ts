// supabase/functions/_shared/conversation/blocs.ts
// =============================================================================
// « Mimmoza — Mon petit promoteur » — CONTRAT DES BLOCS de réponse (UI-2, v1).
//
// Module PUR : aucune dépendance, aucun accès réseau, navigateur ou horloge.
// Importable par les Edge Functions (Deno : `../_shared/conversation/blocs.ts`),
// par le front (alias Vite `@shared/conversation/blocs`) et par Node (`node --test`).
//
// Principes (cahier §§ 5, 17, 18, 19) :
//   · l'orchestrateur choisit la PRÉSENTATION, jamais les chiffres : tout montant
//     porte sa provenance (calculé / saisi / défaut) et la référence du calcul ;
//   · le front n'exécute aucun code venu du modèle : un registre FERMÉ de
//     composants rend les types ci-dessous, rien d'autre ;
//   · les seules images admises sont des fichiers des seaux du projet
//     (`studio-rendus`, `bim-livrables`, `visites`) : aucune URL arbitraire,
//     donc aucune photo d'un programme réel ou d'un site tiers ;
//   · un bloc invalide n'empêche jamais l'affichage du reste : il est remplacé
//     par un bloc `bloc_invalide` lisible (fallback), produit par le validateur.
//
// Transport (voir `extraireMessagesBlocs`) :
//   1. bloc de code ```mimmoza-blocs``` dans le texte de la réponse (persisté avec
//      le message, relu tel quel au rechargement) ;
//   2. clé `mimmoza_blocs` dans la sortie d'un outil (persistée dans copilot_tool_calls) ;
//   3. champ `blocs` d'un événement de flux (facultatif, même format).
// Action utilisateur → orchestrateur : bloc ```mimmoza-action``` ajouté au message
// envoyé (masqué dans la bulle, comme ```mimmoza-brief```), voir `encoderAction`.
// =============================================================================

export const VERSION_BLOCS = 1 as const;
export const LANGAGE_BLOCS = 'mimmoza-blocs';
export const LANGAGE_ACTION = 'mimmoza-action';
export const CLE_SORTIE_OUTIL = 'mimmoza_blocs';

// ── Limites (validation sans confiance) ───────────────────────────────────────
export const LIMITES = Object.freeze({
  blocs: 40,
  elements: 60,
  texte: 20_000,
  libelle: 300,
  identifiant: 200,
  chemin: 500,
  actions: 8,
  json: 400_000,
});

// ── Chiffres ──────────────────────────────────────────────────────────────────

/** Provenance, même vocabulaire que le moteur de bilan unique (`_shared/finance/bilan/types.ts`). */
export type Provenance = 'calcule' | 'saisi' | 'defaut';
export const PROVENANCES: readonly Provenance[] = ['calcule', 'saisi', 'defaut'];

export type Unite = 'EUR' | 'EUR_M2' | 'PCT' | 'M2' | 'MOIS' | 'NOMBRE';
export const UNITES: readonly Unite[] = ['EUR', 'EUR_M2', 'PCT', 'M2', 'MOIS', 'NOMBRE'];

/**
 * Un chiffre affiché. `ref` : référence du calcul ou de la donnée (ex. `bilan-unique:v1:<empreinte>#indicateurs.caHT`,
 * `promoteur_studies:<id>#bilan.ca_previsionnel`, `dvf-comparables-v1:<insee>#stats.price_median_eur_m2`).
 * OBLIGATOIRES : `source` et `ref`. Un chiffre sans l'un des deux rend son bloc invalide.
 */
export interface Chiffre {
  readonly valeur: number;
  readonly unite: Unite;
  readonly source: Provenance;
  readonly ref: string;
  /** Formule en clair (moteur de bilan) ; facultative. */
  readonly formule?: string;
  /** MARCHE-1 : date de la donnée (AAAA-MM-JJ, « données jusqu'au … ») ; facultative. */
  readonly date?: string;
}

// ── Médias : uniquement des fichiers des seaux du projet ──────────────────────

export type Seau = 'studio-rendus' | 'bim-livrables' | 'visites';
export const SEAUX: readonly Seau[] = ['studio-rendus', 'bim-livrables', 'visites'];

/**
 * Référence à un fichier produit pour le projet. Le front signe l'URL à l'affichage (seaux privés) ;
 * `url` facultative = URL déjà signée/publique de CE fichier (https, chemin `/storage/v1/object/`).
 */
export interface RefMedia {
  readonly seau: Seau;
  readonly chemin: string;
  readonly url?: string;
  readonly largeur?: number;
  readonly hauteur?: number;
}

/** Origine vérifiable d'un fichier : un travail du Studio (`studio_jobs.id`) ou un livrable (`bim-livrables`, artefact). */
export interface OrigineMedia {
  readonly type: 'studio_job' | 'livrable';
  readonly id: string;
}

/** Nature d'une image : TOUJOURS distinguée à l'écran (cahier § 12). */
export type NatureImage = 'rendu_fidele' | 'inspiration_ia';
export const NATURES_IMAGE: readonly NatureImage[] = ['rendu_fidele', 'inspiration_ia'];

export interface ImageProjet {
  readonly id: string;
  readonly media: RefMedia;
  readonly nature: NatureImage;
  readonly legende: string;
  readonly origine: OrigineMedia;
  readonly versionSource?: string | null;
}

// ── Actions ───────────────────────────────────────────────────────────────────

export type NomAction =
  | 'developper_variante' | 'comparer_variantes' | 'modifier_variante' | 'afficher_bilan' | 'visualiser_3d'
  | 'ouvrir_livrable' | 'actualiser_livrable' | 'produire_rendu' | 'regenerer_image' | 'modifier_image'
  | 'telecharger' | 'annuler_tache' | 'reprendre_tache' | 'commencer_visite' | 'detailler_marche'
  // CONFIG-1 : validation EXPLICITE d'une mission à la carte (configurateur du chat), toujours confirmée dans le bloc.
  | 'valider_mission'
  // BANQUE-DECLENCHEMENT-1 : réponse saisie sur la carte d'une mission à la carte EN ATTENTE (prix HT du neuf, projet
  // sur un terrain déjà bâti) ; contexte { champ, valeur } ; aucun projet requis.
  | 'repondre_mission'
  // MISSION-UX-1 (D-MF-2) : « Ajouter ce module » sous un livrable de M07 retiré faute d'achat (interrupteur serveur
  // COPILOT_M07_LIVRABLES_ACHETES ; jamais émise sinon) ; contexte { module, adresse? } ; aucun projet requis. Le serveur
  // rouvre le configurateur avec le module coché (prix lus dans la grille, jamais dans l'action). Nom AJOUTÉ en fin de
  // liste : tout message d'avant reste valide à l'identique (rétrocompatible).
  | 'commander_module';
export const NOMS_ACTION: readonly NomAction[] = [
  'developper_variante', 'comparer_variantes', 'modifier_variante', 'afficher_bilan', 'visualiser_3d',
  'ouvrir_livrable', 'actualiser_livrable', 'produire_rendu', 'regenerer_image', 'modifier_image',
  'telecharger', 'annuler_tache', 'reprendre_tache', 'commencer_visite', 'detailler_marche', 'valider_mission',
  'repondre_mission', 'commander_module',
];

/** Libellés par défaut (le bloc peut en fournir un plus précis). */
export const LIBELLES_ACTION: Readonly<Record<NomAction, string>> = {
  developper_variante: 'Développer cette variante', comparer_variantes: 'Comparer', modifier_variante: 'Modifier',
  afficher_bilan: 'Afficher le bilan', visualiser_3d: 'Visualiser en 3D', ouvrir_livrable: 'Ouvrir',
  actualiser_livrable: 'Actualiser', produire_rendu: 'Produire un rendu', regenerer_image: 'Régénérer',
  modifier_image: 'Modifier cette image', telecharger: 'Télécharger', annuler_tache: 'Annuler', reprendre_tache: 'Reprendre',
  commencer_visite: 'Commencer la visite', detailler_marche: 'Voir le détail du marché', valider_mission: 'Valider la mission',
  repondre_mission: 'Envoyer ma réponse', commander_module: 'Ajouter ce module',
};

export type TypeObjet = 'variante' | 'livrable' | 'image' | 'tache' | 'projet' | 'document' | 'etude_marche' | 'bilan' | 'mission';
export const TYPES_OBJET: readonly TypeObjet[] = ['variante', 'livrable', 'image', 'tache', 'projet', 'document', 'etude_marche', 'bilan', 'mission'];

export interface ObjetCible { readonly type: TypeObjet; readonly id: string }
export type Contexte = Readonly<Record<string, string | number | boolean | null>>;

/** Action proposée dans un bloc (bouton contextuel). */
export interface ActionProposee {
  readonly action: NomAction;
  readonly objet: ObjetCible;
  readonly libelle?: string;
  readonly contexte?: Contexte;
}

/** Action renvoyée par un composant à l'orchestrateur. L'utilisateur ne recopie jamais d'identifiant. */
export interface ActionUtilisateur {
  readonly action: NomAction;
  readonly projetId: string;
  readonly versionProjet?: string;
  readonly objet: ObjetCible;
  readonly contexte?: Contexte;
}

// ── Blocs ─────────────────────────────────────────────────────────────────────

interface BlocBase {
  /** Identifiant du bloc dans le message (facultatif). */
  readonly id?: string;
  /** Résumé en une phrase : texte de secours et libellé accessible. */
  readonly resume?: string;
  readonly actions?: readonly ActionProposee[];
}

export interface BlocTexte extends BlocBase { readonly type: 'texte'; readonly markdown: string }

export interface Variante {
  /** Identifiant du Project Core (projet_versions.id ou identifiant de variante du graphe). */
  readonly id: string;
  readonly nom: string;
  readonly logements: number | null;
  /** Taux de marge sur CA, en PCT. */
  readonly marge: Chiffre | null;
  readonly indicateur?: { readonly libelle: string; readonly chiffre: Chiffre } | null;
  /** Image : rendu réel de la variante, sinon absente (le front montre la volumétrie ou « aucun visuel »). */
  readonly image: ImageProjet | null;
  /** Aperçu de volumétrie ou de plan (fichier réel), utilisé quand `image` est absente. */
  readonly volumetrie?: RefMedia | null;
  readonly versionProjet?: string;
}
export interface BlocGalerieVariantes extends BlocBase {
  readonly type: 'galerie_variantes';
  readonly titre?: string;
  readonly variantes: readonly Variante[];
  /** Actions proposées sur chaque variante (au survol ou après sélection). */
  readonly actionsVariante?: readonly NomAction[];
}

export type TypeLivrable =
  | 'etude_marche' | 'faisabilite' | 'bilan' | 'plans' | 'bim' | 'perspectives' | 'film' | 'visite'
  | 'dossier_banque' | 'brochure' | 'document';
export const TYPES_LIVRABLE: readonly TypeLivrable[] = [
  'etude_marche', 'faisabilite', 'bilan', 'plans', 'bim', 'perspectives', 'film', 'visite', 'dossier_banque', 'brochure', 'document',
];
export type StatutLivrable = 'pret' | 'en_cours' | 'a_actualiser' | 'indisponible';
export const STATUTS_LIVRABLE: readonly StatutLivrable[] = ['pret', 'en_cours', 'a_actualiser', 'indisponible'];

export interface Livrable {
  readonly id: string;
  readonly type: TypeLivrable;
  readonly titre: string;
  readonly format?: string;
  readonly statut: StatutLivrable;
  /** Version du projet dont le livrable est issu (projet_versions.id) ; null si inconnue. */
  readonly versionSource: string | null;
  readonly info?: string;
  readonly apercu?: RefMedia | null;
  /** 0-100, seulement `en_cours`. */
  readonly progression?: number | null;
}
export interface BlocGrilleLivrables extends BlocBase { readonly type: 'grille_livrables'; readonly titre?: string; readonly livrables: readonly Livrable[] }

/** Référence au calcul du moteur de bilan (jamais de calcul du LLM). */
export interface ReferenceCalcul {
  readonly moteur: 'bilan-unique' | 'chat-bilan-vente' | 'bilan-enregistre';
  readonly ref: string;
  readonly version?: string | number;
  readonly calculeLe?: string | null;
}
export interface PosteCout { readonly cle: string; readonly libelle: string; readonly montant: Chiffre }
export interface BlocSyntheseFinanciere extends BlocBase {
  readonly type: 'synthese_financiere';
  readonly titre?: string;
  readonly base: 'HT' | 'TTC';
  readonly ca: Chiffre;
  readonly prixRevient: Chiffre;
  readonly marge: Chiffre;
  readonly tauxMarge: Chiffre;
  readonly repartitionCouts: readonly PosteCout[];
  readonly reference: ReferenceCalcul;
  readonly statut?: 'complet' | 'incomplet' | 'brouillon';
  readonly avertissements?: readonly string[];
  /** Livrable « bilan détaillé » ouvert dans le workspace. */
  readonly livrableId?: string;
}

export interface SourceDonnee {
  readonly nom: string;
  readonly date: string | null;
  readonly ref?: string;
  /** MARCHE-1 : licence de réutilisation (ex. « Licence Ouverte 2.0 ») et millésimes lus ; facultatifs. */
  readonly licence?: string;
  readonly millesimes?: readonly number[];
}
export interface Comparable {
  readonly date: string | null;
  readonly prixM2: number;
  readonly surfaceM2?: number | null;
  readonly typeLocal?: string | null;
  readonly distanceM?: number | null;
  readonly commune?: string | null;
  readonly adresse?: string | null;
  /** MARCHE-1 : ancien (« Vente ») ou neuf (VEFA) ; facultatif. */
  readonly segment?: SegmentMarche | null;
}
/** MARCHE-1 : neuf = ventes en VEFA ; ancien = ventes (« Vente »). Jamais confondus. */
export type SegmentMarche = 'ancien' | 'neuf';
export const SEGMENTS_MARCHE: readonly SegmentMarche[] = ['ancien', 'neuf'];
/** MARCHE-2 : appartements et maisons ont des médianes séparées (absent = tous types confondus). */
export type TypeBienMarche = 'Appartement' | 'Maison';
export const TYPES_BIEN_MARCHE: readonly TypeBienMarche[] = ['Appartement', 'Maison'];
/** MARCHE-1 : chiffres d'un segment. Médiane ou moyenne absentes = effectif insuffisant (`motif` le dit). */
export interface SegmentEtude {
  readonly segment: SegmentMarche;
  /** MARCHE-2 : type de bien de la ligne ; absent = tous types confondus. */
  readonly typeBien?: TypeBienMarche;
  readonly transactions: number;
  readonly mediane: Chiffre | null;
  readonly moyenne: Chiffre | null;
  readonly fourchette?: { readonly nature: 'q1_q3' | 'min_max'; readonly bas: Chiffre; readonly haut: Chiffre } | null;
  readonly motif?: string | null;
}
/** MARCHE-1 : répartition par typologie (type de bien × nombre de pièces). */
export interface TypologieEtude {
  readonly libelle: string;
  readonly transactions: number;
  /** Part des ventes retenues, en %. */
  readonly partPct: number;
  readonly mediane: Chiffre | null;
}
/** MARCHE-1 : carte des ventes (coordonnées DVF géolocalisées par Etalab). */
export interface CarteEtude {
  readonly centre: { readonly lat: number; readonly lon: number } | null;
  readonly rayonM: number | null;
  readonly points: readonly { readonly lat: number; readonly lon: number; readonly prixM2: number; readonly segment: SegmentMarche; readonly date: string | null }[];
}
/** MARCHE-UI-1 : d'où viennent les ventes comparées au projet (MARCHE-TYPE-1, `selection_type`). */
export type SourceSelectionMarche = 'type_projet' | 'type_projet_perimetre_elargi' | 'autre_type' | 'insuffisant';
export const SOURCES_SELECTION_MARCHE: readonly SourceSelectionMarche[] = ['type_projet', 'type_projet_perimetre_elargi', 'autre_type', 'insuffisant'];
export type TypeProjetMarche = 'collectif' | 'individuel' | 'mixte';
export const TYPES_PROJET_MARCHE: readonly TypeProjetMarche[] = ['collectif', 'individuel', 'mixte'];
/** MARCHE-UI-1 : ventes retenues pour un segment. Source « insuffisant » : AUCUN chiffre (effectif, médiane et phrase nuls). */
export interface LigneSelectionMarche {
  readonly segment: SegmentMarche;
  readonly typeDemande: TypeBienMarche;
  readonly typeRetenu: TypeBienMarche;
  readonly source: SourceSelectionMarche;
  /** Périmètre réellement utilisé pour ce segment. */
  readonly perimetre: string | null;
  readonly transactions: number | null;
  readonly mediane: Chiffre | null;
  /** Phrase d'élargissement (périmètre ou autre type), telle que produite par MARCHE-TYPE-1. */
  readonly elargissement: string | null;
}
/** MARCHE-UI-1 : type du projet comparé, périmètre utilisé, élargissements dits. */
export interface SelectionTypeMarche {
  readonly typeProjet: TypeProjetMarche;
  readonly statut: 'ok' | 'non_disponible';
  readonly lignes?: readonly LigneSelectionMarche[];
  readonly substitutions: readonly string[];
}
export interface BlocEtudeMarche extends BlocBase {
  readonly type: 'etude_marche';
  readonly titre?: string;
  readonly zone?: string;
  readonly synthese?: string;
  readonly prixM2: { readonly statistique: 'median' | 'moyen'; readonly chiffre: Chiffre } | null;
  readonly transactions: number | null;
  readonly fourchette?: { readonly nature: 'q1_q3' | 'min_max'; readonly bas: Chiffre; readonly haut: Chiffre } | null;
  readonly evolution?: { readonly chiffre: Chiffre; readonly periode: string } | null;
  /** Série datée (graphique affiché seulement à partir de 3 points). */
  readonly serie?: readonly { readonly periode: string; readonly valeur: number }[];
  readonly comparables?: readonly Comparable[];
  readonly sources: readonly SourceDonnee[];
  readonly confiance: 'elevee' | 'moyenne' | 'faible';
  /** MARCHE-1 (facultatifs) : périmètre réel, segments neuf / ancien, typologies, carte, données manquantes, avertissements. */
  readonly perimetre?: string;
  readonly segments?: readonly SegmentEtude[];
  /** MARCHE-2 : type de bien du prix principal (`prixM2`, `fourchette`, `evolution`, `serie`). */
  readonly typeReference?: TypeBienMarche;
  readonly typologies?: readonly TypologieEtude[];
  readonly carte?: CarteEtude | null;
  readonly manques?: readonly string[];
  readonly avertissements?: readonly string[];
  /** MARCHE-UI-1 (facultatif) : type du projet comparé ; absent = bloc d'avant, affichage inchangé. */
  readonly selectionType?: SelectionTypeMarche;
}

export interface BlocGalerieImages extends BlocBase { readonly type: 'galerie_images'; readonly titre?: string; readonly images: readonly ImageProjet[] }

export interface DocumentProjet {
  readonly id: string;
  readonly titre: string;
  readonly format: 'PDF' | 'XLSX' | 'DOCX' | 'PPTX' | 'CSV' | 'ZIP' | 'IFC' | 'DXF';
  readonly statut: StatutLivrable;
  readonly media?: RefMedia | null;
  readonly tailleOctets?: number | null;
  readonly versionSource?: string | null;
}
export const FORMATS_DOCUMENT: readonly DocumentProjet['format'][] = ['PDF', 'XLSX', 'DOCX', 'PPTX', 'CSV', 'ZIP', 'IFC', 'DXF'];
export interface BlocListeDocuments extends BlocBase { readonly type: 'liste_documents'; readonly titre?: string; readonly documents: readonly DocumentProjet[] }

export type StatutEtape = 'en_attente' | 'en_cours' | 'attente_utilisateur' | 'termine' | 'echec' | 'annule';
export const STATUTS_ETAPE: readonly StatutEtape[] = ['en_attente', 'en_cours', 'attente_utilisateur', 'termine', 'echec', 'annule'];
export interface EtapeTache {
  readonly id: string;
  readonly libelle: string;
  readonly statut: StatutEtape;
  readonly progression?: number | null;
  readonly detail?: string | null;
  /** v_jobs.id lorsque l'étape est un travail suivi. */
  readonly jobId?: string | null;
}
export interface BlocProgressionTaches extends BlocBase {
  readonly type: 'progression_taches';
  readonly titre?: string;
  /** D'où viennent les états : la vue `v_jobs` ou le gestionnaire de tâches de l'orchestrateur. */
  readonly origine: 'v_jobs' | 'gestionnaire_taches';
  readonly etapes: readonly EtapeTache[];
}

export interface BlocApercuPlan extends BlocBase {
  readonly type: 'apercu_plan';
  readonly livrableId: string;
  readonly titre: string;
  /** PNG ou SVG du plan (le PDF/DXF s'ouvre dans le workspace). */
  readonly media: RefMedia;
  readonly niveaux?: readonly { readonly id: string; readonly libelle: string; readonly media: RefMedia }[];
  readonly versionSource: string | null;
}
export interface BlocApercuBim extends BlocBase {
  readonly type: 'apercu_bim';
  readonly livrableId: string;
  readonly titre: string;
  /** Fichier IFC réel (une maquette de meshes n'est pas une maquette BIM). */
  readonly ifc: RefMedia;
  readonly apercu?: RefMedia | null;
  readonly versionSource: string | null;
}
export interface BlocVideo extends BlocBase {
  readonly type: 'video';
  readonly livrableId: string;
  readonly titre: string;
  readonly statut: StatutLivrable;
  readonly media: RefMedia | null;
  readonly affiche?: RefMedia | null;
  readonly dureeS?: number | null;
  readonly progression?: number | null;
  readonly origine: OrigineMedia;
}
export interface BlocVisiteVirtuelle extends BlocBase {
  readonly type: 'visite_virtuelle';
  readonly livrableId: string;
  readonly titre: string;
  readonly statut: StatutLivrable;
  /** `visites` : identifiant de la visite (page /visite/<id>). */
  readonly visiteId: string | null;
  readonly apercu?: RefMedia | null;
  readonly progression?: number | null;
  readonly origine: OrigineMedia;
}
export interface BlocAction extends BlocBase { readonly type: 'action'; readonly actions: readonly ActionProposee[] }

/**
 * CONFIG-1 — configurateur de mission à la carte (MISSION-A-LA-CARTE § 1.5 et § 5.6). Le bloc ne porte AUCUN prix ni
 * total : le composant les lit dans le catalogue validé (`_shared/billing/catalogue.ts`) et les calcule par le code
 * (`_shared/billing/mission.ts`), le serveur les recalcule à la validation. Un prix écrit par le modèle serait refusé
 * (clé inconnue). `versionGrille` et `empreinteCatalogue` désignent la grille du devis : si elle n'est plus celle du
 * catalogue chargé, la validation est bloquée.
 */
export interface ModuleImpossible { readonly code: string; readonly raison: string }
export interface BlocConfigurateurMission extends BlocBase {
  readonly type: 'configurateur_mission';
  /** Identifiant de la proposition (pas encore une mission en base). */
  readonly missionId: string;
  readonly titre: string;
  readonly adresse?: string | null;
  /** Modules cochés au départ (codes du catalogue, ex. pack Faisabilité). */
  readonly selection: readonly string[];
  /** Modules impossibles ici (pré-vol), avec la raison : ils restent visibles, non cochables. */
  readonly impossibles?: readonly ModuleImpossible[];
  readonly versionGrille: string;
  readonly empreinteCatalogue: string;
  /** Solde lu côté serveur (credit_accounts), en jetons ; null si inconnu. */
  readonly soldeJetons?: number | null;
  /** Données FICTIVES (démonstration, simulation) : un bandeau le dit, toujours. */
  readonly fictif?: boolean;
  /** `validee` : déjà validée (le bloc relu dans l'historique est en lecture seule). */
  readonly statut?: 'proposition' | 'validee';
  /**
   * FILM-L5-1 (interrupteur serveur COPILOT_MISSION_FILM, éteint par défaut ; absent sinon) : scénarios du film (M15)
   * proposés AU DEVIS, parmi ceux du chat. Quand M15 est coché, le choix d'UN scénario est OBLIGATOIRE ; il part avec la
   * validation (`scenario_film`, empreinte « sf1-… ») et le serveur relit le scénario complet par son empreinte.
   */
  readonly scenariosFilm?: readonly ScenarioFilmDevis[];
  /** Empreinte du scénario proposé par défaut (l'un de `scenariosFilm`). */
  readonly scenarioFilmDefaut?: string;
  /**
   * FILM-PONT-ATELIER-1 (interrupteur serveur COPILOT_MISSION_FILM, éteint par défaut ; absent sinon) : versions
   * ENREGISTRÉES de l'Atelier 3D du projet de la conversation, proposées au devis (plus récente d'abord). Quand M15 est
   * coché, le choix d'UNE version est OBLIGATOIRE ; il part avec la validation (`version_atelier`, clé « va1-… ») et le
   * serveur la relit parmi celles qu'il propose. Aucune version : M15 « impossible ici » (bloc sans ce champ).
   */
  readonly versionsAtelier?: readonly VersionAtelierDevis[];
  /** Clé de la version proposée par défaut (l'une de `versionsAtelier`, la plus récente). */
  readonly versionAtelierDefaut?: string;
  /**
   * IMAGES-MISSION-1 (interrupteur serveur COPILOT_MISSION_IMAGES, éteint par défaut ; absent sinon) : vues de M14
   * proposées AU DEVIS, parmi le catalogue des vues (VIS-03/VIS-04). Quand M14 est coché, le choix de 1 à 6 vues est
   * OBLIGATOIRE ; il part avec la validation (`vues_images`) et fixe la quantité de M14 (une vue = une unité).
   */
  readonly vuesImages?: readonly VueImageDevis[];
  /** Vues cochées par défaut (parmi `vuesImages`). */
  readonly vuesImagesDefaut?: readonly string[];
  /**
   * MULTI-PARCELLES-UI-2 (interrupteur serveur COPILOT_MISSION_MULTI_PARCELLES, éteint par défaut ; absent sinon) : le
   * terrain désigne plusieurs parcelles et l'urbanisme, le programme et le bilan ne peuvent PAS porter sur l'ensemble
   * (zones différentes du PLU, parcelles non contiguës…). Un CHOIX EXPLICITE est alors OBLIGATOIRE avant de valider :
   * « traiter séparément » (une demande de devis pré-remplie par groupe) ou « continuer sur la parcelle de référence »
   * (case à cocher reprenant la réserve « à valider par un professionnel »). Absent : configurateur d'avant, à l'identique.
   */
  readonly choixUnite?: ChoixUniteMission;
  /**
   * CARTE-FONCIER-1 (interrupteur serveur COPILOT_CARTE_PRIX_FONCIER, éteint par défaut ; absent sinon) : la confirmation
   * porte un champ « Prix d'acquisition du foncier (€ HT, facultatif) » à côté du prix de vente, PRÉREMPLI avec le prix
   * cité dans la conversation (`valeurEur`, null : champ vide). Il part avec la validation (`prix_acquisition_eur`) ; le
   * bilan M13 le prend comme foncier et le compare à la charge foncière admissible. Absent : configurateur d'avant.
   */
  readonly foncier?: PrixFoncierDevis;
  /**
   * CARTE-PROGRAMME-1 (interrupteur serveur COPILOT_CARTE_PROGRAMME, éteint par défaut ; absent sinon) : la confirmation
   * porte les champs « Nombre de logements souhaité (facultatif) » (M06 coché) et « Marge cible (% du CA HT, facultatif) »
   * (M13 coché), PRÉREMPLIS avec les valeurs citées dans la conversation, et la surface moyenne citée (sinon 62 m² SHAB,
   * défaut du moteur). Ils partent avec la validation ; M06 retient le programme s'il tient dans l'enveloppe, M13 prend la
   * marge cible. Absent : configurateur d'avant.
   */
  readonly programmeSouhaite?: ProgrammeSouhaiteDevis;
}

/** CARTE-PROGRAMME-1 — valeur préremplie au devis et son origine (mêmes origines que le prix du foncier). */
export interface ValeurPreremplieDevis {
  readonly valeur: number | null;
  readonly origine: 'message' | 'outil' | 'validation' | null;
}
/** CARTE-PROGRAMME-1 — programme souhaité et marge cible proposés au devis (préremplis). */
export interface ProgrammeSouhaiteDevis {
  readonly logements: ValeurPreremplieDevis;
  readonly surfaceMoyenneM2: ValeurPreremplieDevis;
  readonly margeCiblePct: ValeurPreremplieDevis;
}

/** CARTE-FONCIER-1 — prix d'acquisition du foncier proposé au devis (prérempli) et son origine. */
export interface PrixFoncierDevis {
  readonly valeurEur: number | null;
  /**
   * `message` : lu dans le message de l'utilisateur ; `outil` : transmis par l'assistant (prix cité plus haut dans la
   * conversation) ; `validation` : repris d'une validation refusée (nouveau devis) ; null : rien de prérempli.
   */
  readonly origine: 'message' | 'outil' | 'validation' | null;
}

/** MULTI-PARCELLES-UI-2 — parcelle nommée : identifiant cadastral complet (14 caractères) et nom court (« ZY 1 »). */
export interface ParcelleNommee { readonly idu: string; readonly nom: string }
export const MOTIFS_CHOIX_UNITE = ['plusieurs_zones', 'non_contigues', 'contiguite_non_verifiable', 'contours_non_raccordables'] as const;
export type MotifChoixUnite = typeof MOTIFS_CHOIX_UNITE[number];
/** MULTI-PARCELLES-UI-2 — choix à faire avant de valider une mission sur plusieurs parcelles (voir `choixUnite`). */
export interface ChoixUniteMission {
  readonly motif: MotifChoixUnite;
  readonly reference: ParcelleNommee;
  /** Zone du PLU lue pour la parcelle de référence ; absente si elle n'a pas été lue. */
  readonly zoneReference?: string;
  /** Groupes à traiter séparément (un par zone, ou un par terrain d'un seul tenant) ; vide : rien à séparer. */
  readonly groupes: readonly { readonly libelle: string; readonly parcelles: readonly ParcelleNommee[] }[];
}

/** FILM-PONT-ATELIER-1 — une version enregistrée de l'Atelier 3D proposée au devis. */
export interface VersionAtelierDevis {
  /** « va1-<conception_id>-v<n> ». */
  readonly cle: string;
  /** Numéro de la version dans sa conception. */
  readonly n: number;
  /** « Version n · parcelle … (commune) · résumé » (≤ 160 caractères). */
  readonly libelle: string;
  /** Date d'enregistrement (ISO 8601) ou null. */
  readonly creeLe: string | null;
}
/** Clé d'une version de l'Atelier au devis : « va1-<uuid>-v<n> ». */
export const RE_CLE_VERSION_ATELIER = /^va1-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}-v[1-9][0-9]{0,5}$/;
/**
 * PARCOURS-INTEGRATION-6 (interrupteur serveur COPILOT_M07_VERSION_ATELIER, éteint par défaut ; jamais envoyée sinon) :
 * clé de l'entrée « Maquette produite par M07 (à venir) » — la version de l'Atelier que M07 écrira à sa finalisation
 * (PONT-M07-ATELIER-1). Son `n` vaut 0 (numéro pas encore connu) ; elle n'est montrée que si M07 est coché.
 */
export const CLE_VERSION_ATELIER_M07 = 'va1-m07';
/** Libellé de cette entrée au devis. */
export const LIBELLE_VERSION_ATELIER_M07 = 'Maquette produite par M07 (à venir)';
/** Clé de version au devis bien formée : une version enregistrée (« va1-<uuid>-v<n> ») ou l'entrée M07. */
export const cleVersionDevisValide = (k: string): boolean => k === CLE_VERSION_ATELIER_M07 || RE_CLE_VERSION_ATELIER.test(k);

/** IMAGES-MISSION-1 — une vue du catalogue proposée au devis de M14. */
export interface VueImageDevis {
  /** Identifiant du catalogue des vues (`catalogueVues.ts`, ex. « trois_quarts_gauche »). */
  readonly id: string;
  readonly libelle: string;
  /** Vue « sous condition » : condition affichée (sinon la machine de rendu la refuse, avec sa raison, et elle est remboursée). */
  readonly condition?: string;
}
const RE_VUE_DEVIS = /^[a-z][a-z_]{1,39}$/;

/** FILM-L5-1 — un scénario du film proposé au devis (résumé lisible ; le scénario complet reste côté serveur). */
export interface ScenarioFilmDevis {
  /** Empreinte du scénario (contrat ScenarioFilm v1) : « sf1-xxxxxxxx ». */
  readonly empreinte: string;
  readonly titre: string;
  /** Résumé lisible, une ligne par plan (`resumerScenario`). */
  readonly resume: string;
  readonly dureeS: number;
  /** D'où vient le scénario : carte « Scénario du film » du chat, message de l'utilisateur, ou scénarios standard du chat. */
  readonly origine: 'carte' | 'message' | 'standard';
}
export const RE_EMPREINTE_SCENARIO = /^sf1-[0-9a-f]{8}$/;

/**
 * URBA-1 — contraintes réglementaires d'une parcelle (cahier de refonte du chat § 5), construit PAR LE CODE depuis la
 * sortie de l'outil `synthese_urbanisme` (jamais par le modèle). Chaque ligne porte sa source ; les liens ne peuvent
 * viser que les sites publics du Géoportail de l'urbanisme et de Géorisques. `statutGlobal` n'a AUCUNE valeur
 * « conforme » : le bloc ne peut pas déclarer un projet conforme.
 */
export type StatutContrainte = 'lue' | 'a_verifier' | 'ambigue' | 'non_reglementee' | 'constate' | 'non_constate' | 'non_verifie';
export const STATUTS_CONTRAINTE: readonly StatutContrainte[] = ['lue', 'a_verifier', 'ambigue', 'non_reglementee', 'constate', 'non_constate', 'non_verifie'];
export type StatutGlobalUrbanisme = 'indicatif' | 'a_verifier_professionnel' | 'insuffisant';
export const STATUTS_GLOBAUX_URBANISME: readonly StatutGlobalUrbanisme[] = ['indicatif', 'a_verifier_professionnel', 'insuffisant'];
export interface LigneContrainte {
  readonly libelle: string;
  readonly valeur: string;
  readonly statut: StatutContrainte;
  readonly source: string;
  /** Article et page (« Article UC 10, p. 29 »). */
  readonly reference?: string | null;
  readonly date?: string | null;
  readonly lien?: string | null;
}
export interface EnveloppeAffichee {
  readonly empriseMax: Chiffre | null;
  readonly hauteurMaxM: number | null;
  readonly niveaux: number | null;
  readonly surfacePlancherBrute: Chiffre | null;
  readonly limitantes: readonly string[];
}
export interface BlocContraintesReglementaires extends BlocBase {
  readonly type: 'contraintes_reglementaires';
  readonly titre?: string;
  readonly zone: string | null;
  readonly document: string;
  readonly statutGlobal: StatutGlobalUrbanisme;
  readonly messageStatut: string;
  readonly regles: readonly LigneContrainte[];
  readonly risques: readonly LigneContrainte[];
  readonly enveloppe?: EnveloppeAffichee | null;
  readonly nonResolues: readonly string[];
  /** Carte publique du Géoportail de l'urbanisme centrée sur la parcelle. */
  readonly lienCarte?: string | null;
  readonly dateConsultation: string;
  /**
   * PARCOURS-INTEGRATION-2 (facultatif) : alertes du contrôle d'un gabarit (programme M06, gabarit du moteur) contre les
   * valeurs chiffrées LUES (`controlerGabarit`, _shared/urbanisme/chiffres.ts). Jamais « conforme » : dépassement à
   * vérifier par un professionnel, point non contrôlé, ou information.
   */
  readonly alertesGabarit?: AlertesGabaritAffichees | null;
}
export type NatureAlerteGabarit = 'depassement_a_verifier' | 'non_controle' | 'information';
export const NATURES_ALERTE_GABARIT: readonly NatureAlerteGabarit[] = ['depassement_a_verifier', 'non_controle', 'information'];
export interface AlerteGabaritAffichee {
  /** Grandeur contrôlée (« hauteur_max_m », « recul_limites_m »… ; « reglement » : règlement non lu). */
  readonly champ: string;
  readonly nature: NatureAlerteGabarit;
  readonly message: string;
  /** Article et page de la valeur lue (« Article UC 10, p. 28 »). */
  readonly reference?: string | null;
}
export interface AlertesGabaritAffichees {
  /** Ce qui est contrôlé (« Programme M06 », « Gabarit du service moteur, R+1 »). */
  readonly objet: string;
  readonly message: string;
  readonly alertes: readonly AlerteGabaritAffichee[];
  readonly mention: string;
}

/** URBA-1 : liens publics admis dans un bloc de contraintes (Géoportail de l'urbanisme, Géorisques). */
export function lienPublicAdmis(url: string): boolean {
  return /^https:\/\/(?:www\.)?(?:geoportail-urbanisme\.gouv\.fr|georisques\.gouv\.fr)\/[^\s<>"'`]*$/i.test(url);
}

/** Produit par le VALIDATEUR seulement (jamais accepté en entrée) : remplace un bloc invalide. */
export interface BlocInvalide {
  readonly type: 'bloc_invalide';
  readonly typeOrigine: string;
  readonly raison: string;
  readonly resume?: string;
}

export type Bloc =
  | BlocTexte | BlocGalerieVariantes | BlocGrilleLivrables | BlocSyntheseFinanciere | BlocEtudeMarche
  | BlocGalerieImages | BlocListeDocuments | BlocProgressionTaches | BlocApercuPlan | BlocApercuBim
  | BlocVideo | BlocVisiteVirtuelle | BlocAction | BlocConfigurateurMission | BlocContraintesReglementaires;
export type BlocAffiche = Bloc | BlocInvalide;
export type TypeBloc = Bloc['type'];
export const TYPES_BLOCS: readonly TypeBloc[] = [
  'texte', 'galerie_variantes', 'grille_livrables', 'synthese_financiere', 'etude_marche', 'galerie_images',
  'liste_documents', 'progression_taches', 'apercu_plan', 'apercu_bim', 'video', 'visite_virtuelle', 'action',
  'configurateur_mission', 'contraintes_reglementaires',
];

/** Libellés lisibles (fallback, accessibilité). */
export const LIBELLES_BLOC: Readonly<Record<TypeBloc, string>> = {
  texte: 'texte', galerie_variantes: 'comparaison des variantes', grille_livrables: 'livrables du projet',
  synthese_financiere: 'synthèse financière', etude_marche: 'étude de marché', galerie_images: 'galerie d’images',
  liste_documents: 'liste de documents', progression_taches: 'avancement des tâches', apercu_plan: 'aperçu du plan',
  apercu_bim: 'aperçu de la maquette BIM', video: 'film', visite_virtuelle: 'visite virtuelle', action: 'actions proposées',
  configurateur_mission: 'configurateur de mission', contraintes_reglementaires: 'contraintes réglementaires',
};

export interface MessageBlocs {
  readonly version: 1;
  readonly projetId?: string;
  readonly versionProjet?: string;
  readonly blocs: readonly Bloc[];
}
export interface MessageBlocsValide {
  readonly version: 1;
  readonly projetId?: string;
  readonly versionProjet?: string;
  readonly blocs: readonly BlocAffiche[];
}

// ── Validation ────────────────────────────────────────────────────────────────

export interface ErreurBloc { readonly indice: number; readonly type: string; readonly chemin: string; readonly message: string }
export type ResultatValidation =
  | { readonly ok: true; readonly message: MessageBlocsValide; readonly erreurs: readonly ErreurBloc[] }
  | { readonly ok: false; readonly message: null; readonly erreurs: readonly ErreurBloc[] };

type Obj = Record<string, unknown>;
class Refus extends Error {
  readonly chemin: string;
  constructor(chemin: string, message: string) { super(message); this.chemin = chemin; }
}

const estObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);
const RE_ID = /^[A-Za-z0-9][A-Za-z0-9_.:\-/#]*$/;
const RE_CHEMIN = /^(?!\/)(?!.*\.\.)(?!.*\/\/)[^\\\0<>"'`]+$/;
// Contrôle des caractères de contrôle (sauf \t \n \r) dans les textes.
// eslint-disable-next-line no-control-regex
const RE_CONTROLE = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/;

function cles(o: Obj, chemin: string, permises: readonly string[]): void {
  for (const k of Object.keys(o)) if (!permises.includes(k)) throw new Refus(`${chemin}.${k}`, `clé inconnue « ${k} »`);
}
function objet(v: unknown, chemin: string): Obj {
  if (!estObj(v)) throw new Refus(chemin, 'objet attendu');
  return v;
}
function texte(v: unknown, chemin: string, max: number = LIMITES.libelle, vide = false): string {
  if (typeof v !== 'string') throw new Refus(chemin, 'texte attendu');
  if (!vide && !v.trim()) throw new Refus(chemin, 'texte vide');
  if (v.length > max) throw new Refus(chemin, `texte trop long (${v.length} > ${max})`);
  if (RE_CONTROLE.test(v)) throw new Refus(chemin, 'caractère de contrôle interdit');
  return v;
}
function texteOuNull(v: unknown, chemin: string, max: number = LIMITES.libelle): string | null {
  return v === null || v === undefined ? null : texte(v, chemin, max);
}
function ident(v: unknown, chemin: string): string {
  const s = texte(v, chemin, LIMITES.identifiant);
  if (!RE_ID.test(s)) throw new Refus(chemin, 'identifiant mal formé');
  return s;
}
function identOpt(v: unknown, chemin: string): string | undefined { return v === undefined ? undefined : ident(v, chemin); }
function identOuNull(v: unknown, chemin: string): string | null { return v === null || v === undefined ? null : ident(v, chemin); }
function nombre(v: unknown, chemin: string, min = -Infinity, max = Infinity, entier = false): number {
  if (typeof v !== 'number' || !Number.isFinite(v)) throw new Refus(chemin, 'nombre fini attendu');
  if (v < min || v > max) throw new Refus(chemin, `nombre hors bornes [${min}, ${max}]`);
  if (entier && !Number.isInteger(v)) throw new Refus(chemin, 'entier attendu');
  return v;
}
function nombreOuNull(v: unknown, chemin: string, min = -Infinity, max = Infinity, entier = false): number | null {
  return v === null || v === undefined ? null : nombre(v, chemin, min, max, entier);
}
/** CONFIG-1 : même motif que la contrainte SQL de agent_mission_modules.module_code. */
const RE_CODE_MODULE = /^M[0-9]{2}[ab]?$/;
/** MULTI-PARCELLES-UI-2 : identifiant cadastral d'une parcelle (14 caractères). */
const RE_IDU_PARCELLE = /^(?:2[AB]\d{3}|\d{5})\d{3}[0-9A-Z]{2}\d{4}$/;
function booleen(v: unknown, chemin: string): boolean {
  if (typeof v !== 'boolean') throw new Refus(chemin, 'booléen attendu');
  return v;
}
function parmi<T extends string>(v: unknown, chemin: string, valeurs: readonly T[]): T {
  if (typeof v !== 'string' || !(valeurs as readonly string[]).includes(v)) throw new Refus(chemin, `valeur non permise (${valeurs.join(', ')})`);
  return v as T;
}
function liste(v: unknown, chemin: string, min = 0, max: number = LIMITES.elements): unknown[] {
  if (!Array.isArray(v)) throw new Refus(chemin, 'liste attendue');
  if (v.length < min) throw new Refus(chemin, `au moins ${min} élément(s)`);
  if (v.length > max) throw new Refus(chemin, `au plus ${max} éléments`);
  return v;
}

/** Chiffre : provenance ET référence obligatoires. */
export function validerChiffre(v: unknown, chemin: string, unites?: readonly Unite[]): Chiffre {
  const o = objet(v, chemin);
  cles(o, chemin, ['valeur', 'unite', 'source', 'ref', 'formule', 'date']);
  if (o.source === undefined) throw new Refus(`${chemin}.source`, 'montant sans source (calculé / saisi / défaut)');
  if (o.ref === undefined) throw new Refus(`${chemin}.ref`, 'montant sans référence de calcul');
  const unite = parmi(o.unite, `${chemin}.unite`, unites ?? UNITES);
  return {
    valeur: nombre(o.valeur, `${chemin}.valeur`, -1e12, 1e12),
    unite,
    source: parmi(o.source, `${chemin}.source`, PROVENANCES),
    ref: texte(o.ref, `${chemin}.ref`, LIMITES.chemin),
    ...(o.formule !== undefined ? { formule: texte(o.formule, `${chemin}.formule`, 1000) } : {}),
    ...(o.date !== undefined ? { date: dateIso(o.date, `${chemin}.date`) } : {}),
  };
}
/** MARCHE-1 : date AAAA-MM-JJ (éventuellement suivie d'une heure). */
function dateIso(v: unknown, chemin: string): string {
  const t = texte(v, chemin, 40);
  if (!/^\d{4}-\d{2}-\d{2}/.test(t)) throw new Refus(chemin, 'date attendue au format AAAA-MM-JJ');
  return t;
}
/** MARCHE-1 : fourchette de prix au m² (bas ≤ haut). */
function fourchetteM2(v: unknown, chemin: string): { nature: 'q1_q3' | 'min_max'; bas: Chiffre; haut: Chiffre } {
  const f = objet(v, chemin);
  cles(f, chemin, ['nature', 'bas', 'haut']);
  const bas = validerChiffre(f.bas, `${chemin}.bas`, ['EUR_M2']);
  const haut = validerChiffre(f.haut, `${chemin}.haut`, ['EUR_M2']);
  if (bas.valeur > haut.valeur) throw new Refus(chemin, 'fourchette inversée');
  return { nature: parmi(f.nature, `${chemin}.nature`, ['q1_q3', 'min_max'] as const), bas, haut };
}
const textes = (v: unknown, chemin: string, max: number): string[] => liste(v, chemin, 0, 20).map((x, i) => texte(x, `${chemin}[${i}]`, max));
const chiffreOuNull = (v: unknown, chemin: string, unites?: readonly Unite[]): Chiffre | null =>
  v === null || v === undefined ? null : validerChiffre(v, chemin, unites);

/** URL admise : https vers le stockage Supabase (`/storage/v1/object/`) du même fichier. */
export function urlStockageAdmise(url: string, ref: { seau: string; chemin: string }): boolean {
  // Sans dépendance à `URL` (lib ES seule) : https, hôte simple sans identifiants, chemin du stockage, requête facultative.
  const m = /^https:\/\/[a-z0-9.-]+(?::\d{1,5})?(\/storage\/v1\/object\/(?:sign|public|authenticated)\/[^?#\s]+)(?:\?[^#\s]*)?$/i.exec(url);
  if (!m) return false;
  let p: string;
  try { p = decodeURIComponent(m[1]); } catch { return false; }
  const x = /^\/storage\/v1\/object\/(?:sign|public|authenticated)\/([^/]+)\/(.+)$/.exec(p);
  return !!x && x[1] === ref.seau && x[2] === ref.chemin;
}

export function validerMedia(v: unknown, chemin: string): RefMedia {
  const o = objet(v, chemin);
  cles(o, chemin, ['seau', 'chemin', 'url', 'largeur', 'hauteur']);
  const seau = parmi(o.seau, `${chemin}.seau`, SEAUX);
  const c = texte(o.chemin, `${chemin}.chemin`, LIMITES.chemin);
  if (!RE_CHEMIN.test(c)) throw new Refus(`${chemin}.chemin`, 'chemin de fichier mal formé');
  const r: { seau: Seau; chemin: string; url?: string; largeur?: number; hauteur?: number } = { seau, chemin: c };
  if (o.url !== undefined) {
    const url = texte(o.url, `${chemin}.url`, 2000);
    if (!urlStockageAdmise(url, r)) throw new Refus(`${chemin}.url`, 'URL non admise : seuls les fichiers du projet (stockage Mimmoza) sont affichables');
    r.url = url;
  }
  if (o.largeur !== undefined) r.largeur = nombre(o.largeur, `${chemin}.largeur`, 1, 20_000, true);
  if (o.hauteur !== undefined) r.hauteur = nombre(o.hauteur, `${chemin}.hauteur`, 1, 20_000, true);
  return r;
}
const mediaOuNull = (v: unknown, chemin: string): RefMedia | null => (v === null || v === undefined ? null : validerMedia(v, chemin));

function origine(v: unknown, chemin: string): OrigineMedia {
  const o = objet(v, chemin);
  cles(o, chemin, ['type', 'id']);
  return { type: parmi(o.type, `${chemin}.type`, ['studio_job', 'livrable'] as const), id: ident(o.id, `${chemin}.id`) };
}

function image(v: unknown, chemin: string): ImageProjet {
  const o = objet(v, chemin);
  cles(o, chemin, ['id', 'media', 'nature', 'legende', 'origine', 'versionSource']);
  if (o.nature === undefined) throw new Refus(`${chemin}.nature`, 'nature de l’image obligatoire (rendu_fidele ou inspiration_ia)');
  return {
    id: ident(o.id, `${chemin}.id`),
    media: validerMedia(o.media, `${chemin}.media`),
    nature: parmi(o.nature, `${chemin}.nature`, NATURES_IMAGE),
    legende: texte(o.legende, `${chemin}.legende`),
    origine: origine(o.origine, `${chemin}.origine`),
    ...(o.versionSource !== undefined ? { versionSource: identOuNull(o.versionSource, `${chemin}.versionSource`) } : {}),
  };
}

function contexte(v: unknown, chemin: string): Contexte {
  const o = objet(v, chemin);
  const r: Record<string, string | number | boolean | null> = {};
  const k = Object.keys(o);
  if (k.length > 20) throw new Refus(chemin, 'contexte trop grand (20 clés au plus)');
  for (const cle of k) {
    if (!/^[a-zA-Z_][a-zA-Z0-9_]{0,40}$/.test(cle)) throw new Refus(`${chemin}.${cle}`, 'clé de contexte mal formée');
    const x = o[cle];
    if (x === null || typeof x === 'boolean') r[cle] = x;
    else if (typeof x === 'number') r[cle] = nombre(x, `${chemin}.${cle}`);
    else r[cle] = texte(x, `${chemin}.${cle}`, 500, true);
  }
  return r;
}
function objetCible(v: unknown, chemin: string): ObjetCible {
  const o = objet(v, chemin);
  cles(o, chemin, ['type', 'id']);
  return { type: parmi(o.type, `${chemin}.type`, TYPES_OBJET), id: ident(o.id, `${chemin}.id`) };
}
function actionProposee(v: unknown, chemin: string): ActionProposee {
  const o = objet(v, chemin);
  cles(o, chemin, ['action', 'objet', 'libelle', 'contexte']);
  return {
    action: parmi(o.action, `${chemin}.action`, NOMS_ACTION),
    objet: objetCible(o.objet, `${chemin}.objet`),
    ...(o.libelle !== undefined ? { libelle: texte(o.libelle, `${chemin}.libelle`, 80) } : {}),
    ...(o.contexte !== undefined ? { contexte: contexte(o.contexte, `${chemin}.contexte`) } : {}),
  };
}

const CLES_BASE = ['type', 'id', 'resume', 'actions'] as const;
function base(o: Obj, chemin: string, autres: readonly string[]): { id?: string; resume?: string; actions?: ActionProposee[] } {
  cles(o, chemin, [...CLES_BASE, ...autres]);
  const r: { id?: string; resume?: string; actions?: ActionProposee[] } = {};
  if (o.id !== undefined) r.id = ident(o.id, `${chemin}.id`);
  if (o.resume !== undefined) r.resume = texte(o.resume, `${chemin}.resume`, 500);
  if (o.actions !== undefined) r.actions = liste(o.actions, `${chemin}.actions`, 0, LIMITES.actions).map((a, i) => actionProposee(a, `${chemin}.actions[${i}]`));
  return r;
}

function variante(v: unknown, chemin: string): Variante {
  const o = objet(v, chemin);
  cles(o, chemin, ['id', 'nom', 'logements', 'marge', 'indicateur', 'image', 'volumetrie', 'versionProjet']);
  let indicateur: Variante['indicateur'];
  if (o.indicateur !== undefined && o.indicateur !== null) {
    const i = objet(o.indicateur, `${chemin}.indicateur`);
    cles(i, `${chemin}.indicateur`, ['libelle', 'chiffre']);
    indicateur = { libelle: texte(i.libelle, `${chemin}.indicateur.libelle`, 80), chiffre: validerChiffre(i.chiffre, `${chemin}.indicateur.chiffre`) };
  }
  if (!('image' in o)) throw new Refus(`${chemin}.image`, 'image : référence réelle ou null explicite');
  return {
    id: ident(o.id, `${chemin}.id`),
    nom: texte(o.nom, `${chemin}.nom`, 80),
    logements: nombreOuNull(o.logements, `${chemin}.logements`, 0, 100_000, true),
    marge: chiffreOuNull(o.marge, `${chemin}.marge`, ['PCT']),
    ...(indicateur !== undefined ? { indicateur } : {}),
    image: o.image === null ? null : image(o.image, `${chemin}.image`),
    ...(o.volumetrie !== undefined ? { volumetrie: mediaOuNull(o.volumetrie, `${chemin}.volumetrie`) } : {}),
    ...(o.versionProjet !== undefined ? { versionProjet: ident(o.versionProjet, `${chemin}.versionProjet`) } : {}),
  };
}

function livrable(v: unknown, chemin: string): Livrable {
  const o = objet(v, chemin);
  cles(o, chemin, ['id', 'type', 'titre', 'format', 'statut', 'versionSource', 'info', 'apercu', 'progression']);
  if (!('versionSource' in o)) throw new Refus(`${chemin}.versionSource`, 'version source obligatoire (null si inconnue)');
  return {
    id: ident(o.id, `${chemin}.id`),
    type: parmi(o.type, `${chemin}.type`, TYPES_LIVRABLE),
    titre: texte(o.titre, `${chemin}.titre`, 120),
    ...(o.format !== undefined ? { format: texte(o.format, `${chemin}.format`, 20) } : {}),
    statut: parmi(o.statut, `${chemin}.statut`, STATUTS_LIVRABLE),
    versionSource: identOuNull(o.versionSource, `${chemin}.versionSource`),
    ...(o.info !== undefined ? { info: texte(o.info, `${chemin}.info`, 160) } : {}),
    ...(o.apercu !== undefined ? { apercu: mediaOuNull(o.apercu, `${chemin}.apercu`) } : {}),
    ...(o.progression !== undefined ? { progression: nombreOuNull(o.progression, `${chemin}.progression`, 0, 100) } : {}),
  };
}

/** Tolérance de cohérence (euros) : la marge doit égaler CA − prix de revient, au centime près (arrondis). */
export const TOLERANCE_EUR = 1;
export const TOLERANCE_PCT = 0.05;

function synthese(o: Obj, chemin: string): Omit<BlocSyntheseFinanciere, keyof BlocBase | 'type'> {
  const ref = objet(o.reference, `${chemin}.reference`);
  cles(ref, `${chemin}.reference`, ['moteur', 'ref', 'version', 'calculeLe']);
  const reference: ReferenceCalcul = {
    moteur: parmi(ref.moteur, `${chemin}.reference.moteur`, ['bilan-unique', 'chat-bilan-vente', 'bilan-enregistre'] as const),
    ref: texte(ref.ref, `${chemin}.reference.ref`, LIMITES.chemin),
    ...(ref.version !== undefined ? { version: typeof ref.version === 'number' ? nombre(ref.version, `${chemin}.reference.version`) : texte(ref.version, `${chemin}.reference.version`, 40) } : {}),
    ...(ref.calculeLe !== undefined ? { calculeLe: texteOuNull(ref.calculeLe, `${chemin}.reference.calculeLe`, 40) } : {}),
  };
  const ca = validerChiffre(o.ca, `${chemin}.ca`, ['EUR']);
  const prixRevient = validerChiffre(o.prixRevient, `${chemin}.prixRevient`, ['EUR']);
  const marge = validerChiffre(o.marge, `${chemin}.marge`, ['EUR']);
  const tauxMarge = validerChiffre(o.tauxMarge, `${chemin}.tauxMarge`, ['PCT']);
  // Cohérence (sans confiance) : un bloc qui contredit sa propre arithmétique n'est pas affiché.
  if (Math.abs(ca.valeur - prixRevient.valeur - marge.valeur) > TOLERANCE_EUR) throw new Refus(`${chemin}.marge`, 'incohérent : marge ≠ CA − prix de revient');
  if (ca.valeur > 0 && Math.abs((marge.valeur / ca.valeur) * 100 - tauxMarge.valeur) > TOLERANCE_PCT) throw new Refus(`${chemin}.tauxMarge`, 'incohérent : taux ≠ marge / CA');
  const repartitionCouts = liste(o.repartitionCouts, `${chemin}.repartitionCouts`, 0, 30).map((p, i) => {
    const c = `${chemin}.repartitionCouts[${i}]`;
    const x = objet(p, c);
    cles(x, c, ['cle', 'libelle', 'montant']);
    return { cle: ident(x.cle, `${c}.cle`), libelle: texte(x.libelle, `${c}.libelle`, 80), montant: validerChiffre(x.montant, `${c}.montant`, ['EUR']) };
  });
  return {
    ...(o.titre !== undefined ? { titre: texte(o.titre, `${chemin}.titre`, 120) } : {}),
    base: parmi(o.base, `${chemin}.base`, ['HT', 'TTC'] as const),
    ca, prixRevient, marge, tauxMarge, repartitionCouts, reference,
    ...(o.statut !== undefined ? { statut: parmi(o.statut, `${chemin}.statut`, ['complet', 'incomplet', 'brouillon'] as const) } : {}),
    ...(o.avertissements !== undefined ? { avertissements: liste(o.avertissements, `${chemin}.avertissements`, 0, 10).map((a, i) => texte(a, `${chemin}.avertissements[${i}]`, 300)) } : {}),
    ...(o.livrableId !== undefined ? { livrableId: ident(o.livrableId, `${chemin}.livrableId`) } : {}),
  };
}

/** MARCHE-UI-1 : une ligne « insuffisant » qui porterait un chiffre est REFUSÉE (rien d'indicatif n'est affiché). */
function selectionMarche(v: unknown, chemin: string): SelectionTypeMarche {
  const o = objet(v, chemin);
  cles(o, chemin, ['typeProjet', 'statut', 'lignes', 'substitutions']);
  const lignes = o.lignes === undefined ? undefined : liste(o.lignes, `${chemin}.lignes`, 0, 2).map((l, i): LigneSelectionMarche => {
    const c = `${chemin}.lignes[${i}]`; const x = objet(l, c);
    cles(x, c, ['segment', 'typeDemande', 'typeRetenu', 'source', 'perimetre', 'transactions', 'mediane', 'elargissement']);
    const source = parmi(x.source, `${c}.source`, SOURCES_SELECTION_MARCHE);
    const ligne = {
      segment: parmi(x.segment, `${c}.segment`, SEGMENTS_MARCHE),
      typeDemande: parmi(x.typeDemande, `${c}.typeDemande`, TYPES_BIEN_MARCHE), typeRetenu: parmi(x.typeRetenu, `${c}.typeRetenu`, TYPES_BIEN_MARCHE),
      source, perimetre: texteOuNull(x.perimetre, `${c}.perimetre`, 200),
      transactions: nombreOuNull(x.transactions, `${c}.transactions`, 0, 10_000_000, true),
      mediane: chiffreOuNull(x.mediane, `${c}.mediane`, ['EUR_M2']), elargissement: texteOuNull(x.elargissement, `${c}.elargissement`, 400),
    };
    if (source === 'insuffisant' && (ligne.transactions !== null || ligne.mediane !== null || ligne.elargissement !== null)) throw new Refus(c, 'source « insuffisant » : aucun chiffre attendu');
    return ligne;
  });
  return {
    typeProjet: parmi(o.typeProjet, `${chemin}.typeProjet`, TYPES_PROJET_MARCHE), statut: parmi(o.statut, `${chemin}.statut`, ['ok', 'non_disponible'] as const),
    ...(lignes !== undefined ? { lignes } : {}),
    substitutions: liste(o.substitutions, `${chemin}.substitutions`, 0, 6).map((t, i) => texte(t, `${chemin}.substitutions[${i}]`, 400)),
  };
}

function marche(o: Obj, chemin: string): Omit<BlocEtudeMarche, keyof BlocBase | 'type'> {
  let prixM2: BlocEtudeMarche['prixM2'] = null;
  if (o.prixM2 !== null) {
    const p = objet(o.prixM2, `${chemin}.prixM2`);
    cles(p, `${chemin}.prixM2`, ['statistique', 'chiffre']);
    prixM2 = { statistique: parmi(p.statistique, `${chemin}.prixM2.statistique`, ['median', 'moyen'] as const), chiffre: validerChiffre(p.chiffre, `${chemin}.prixM2.chiffre`, ['EUR_M2']) };
  }
  let fourchette: BlocEtudeMarche['fourchette'];
  if (o.fourchette !== undefined && o.fourchette !== null) fourchette = fourchetteM2(o.fourchette, `${chemin}.fourchette`);
  let evolution: BlocEtudeMarche['evolution'];
  if (o.evolution !== undefined && o.evolution !== null) {
    const e = objet(o.evolution, `${chemin}.evolution`);
    cles(e, `${chemin}.evolution`, ['chiffre', 'periode']);
    evolution = { chiffre: validerChiffre(e.chiffre, `${chemin}.evolution.chiffre`, ['PCT']), periode: texte(e.periode, `${chemin}.evolution.periode`, 160) };
  }
  const sources = liste(o.sources, `${chemin}.sources`, 1, 10).map((s, i) => {
    const c = `${chemin}.sources[${i}]`;
    const x = objet(s, c);
    cles(x, c, ['nom', 'date', 'ref', 'licence', 'millesimes']);
    if (!('date' in x)) throw new Refus(`${c}.date`, 'date de la source obligatoire (null si inconnue)');
    return {
      nom: texte(x.nom, `${c}.nom`, 120), date: texteOuNull(x.date, `${c}.date`, 40), ...(x.ref !== undefined ? { ref: texte(x.ref, `${c}.ref`, LIMITES.chemin) } : {}),
      ...(x.licence !== undefined ? { licence: texte(x.licence, `${c}.licence`, 80) } : {}),
      ...(x.millesimes !== undefined ? { millesimes: liste(x.millesimes, `${c}.millesimes`, 0, 20).map((a, k) => nombre(a, `${c}.millesimes[${k}]`, 1900, 2100, true)) } : {}),
    };
  });
  // MARCHE-1 : champs facultatifs (segments neuf / ancien, typologies, carte, manques, avertissements, périmètre).
  let segments: SegmentEtude[] | undefined;
  if (o.segments !== undefined) {
    segments = liste(o.segments, `${chemin}.segments`, 0, 6).map((s, i) => {
      const c = `${chemin}.segments[${i}]`; const x = objet(s, c);
      cles(x, c, ['segment', 'typeBien', 'transactions', 'mediane', 'moyenne', 'fourchette', 'motif']);
      return {
        segment: parmi(x.segment, `${c}.segment`, SEGMENTS_MARCHE),
        ...(x.typeBien !== undefined ? { typeBien: parmi(x.typeBien, `${c}.typeBien`, TYPES_BIEN_MARCHE) } : {}),
        transactions: nombre(x.transactions, `${c}.transactions`, 0, 10_000_000, true),
        mediane: chiffreOuNull(x.mediane, `${c}.mediane`, ['EUR_M2']), moyenne: chiffreOuNull(x.moyenne, `${c}.moyenne`, ['EUR_M2']),
        ...(x.fourchette !== undefined ? { fourchette: x.fourchette === null ? null : fourchetteM2(x.fourchette, `${c}.fourchette`) } : {}),
        ...(x.motif !== undefined ? { motif: texteOuNull(x.motif, `${c}.motif`, 300) } : {}),
      };
    });
    if (new Set(segments.map((x) => `${x.segment}|${x.typeBien ?? ''}`)).size !== segments.length) throw new Refus(`${chemin}.segments`, 'segment en double');
  }
  let carte: CarteEtude | null | undefined;
  if (o.carte !== undefined) {
    if (o.carte === null) carte = null;
    else {
      const c = `${chemin}.carte`; const x = objet(o.carte, c);
      cles(x, c, ['centre', 'rayonM', 'points']);
      const point = (v: unknown, cc: string) => { const y = objet(v, cc); cles(y, cc, ['lat', 'lon']); return { lat: nombre(y.lat, `${cc}.lat`, -90, 90), lon: nombre(y.lon, `${cc}.lon`, -180, 180) }; };
      carte = {
        centre: x.centre === null || x.centre === undefined ? null : point(x.centre, `${c}.centre`),
        rayonM: nombreOuNull(x.rayonM, `${c}.rayonM`, 0, 200_000),
        points: liste(x.points, `${c}.points`, 0, 200).map((v, i) => {
          const cc = `${c}.points[${i}]`; const y = objet(v, cc);
          cles(y, cc, ['lat', 'lon', 'prixM2', 'segment', 'date']);
          return {
            lat: nombre(y.lat, `${cc}.lat`, -90, 90), lon: nombre(y.lon, `${cc}.lon`, -180, 180), prixM2: nombre(y.prixM2, `${cc}.prixM2`, 0, 1e6),
            segment: parmi(y.segment, `${cc}.segment`, SEGMENTS_MARCHE), date: texteOuNull(y.date, `${cc}.date`, 40),
          };
        }),
      };
    }
  }
  return {
    ...(o.titre !== undefined ? { titre: texte(o.titre, `${chemin}.titre`, 120) } : {}),
    ...(o.zone !== undefined ? { zone: texte(o.zone, `${chemin}.zone`, 120) } : {}),
    ...(o.synthese !== undefined ? { synthese: texte(o.synthese, `${chemin}.synthese`, 1000) } : {}),
    prixM2,
    transactions: nombreOuNull(o.transactions, `${chemin}.transactions`, 0, 10_000_000, true),
    ...(fourchette !== undefined ? { fourchette } : {}),
    ...(evolution !== undefined ? { evolution } : {}),
    ...(o.serie !== undefined ? { serie: liste(o.serie, `${chemin}.serie`, 0, 120).map((p, i) => {
      const c = `${chemin}.serie[${i}]`; const x = objet(p, c); cles(x, c, ['periode', 'valeur']);
      return { periode: texte(x.periode, `${c}.periode`, 40), valeur: nombre(x.valeur, `${c}.valeur`, 0, 1e7) };
    }) } : {}),
    ...(o.comparables !== undefined ? { comparables: liste(o.comparables, `${chemin}.comparables`, 0, 50).map((p, i) => {
      const c = `${chemin}.comparables[${i}]`; const x = objet(p, c);
      cles(x, c, ['date', 'prixM2', 'surfaceM2', 'typeLocal', 'distanceM', 'commune', 'adresse', 'segment']);
      return {
        date: texteOuNull(x.date, `${c}.date`, 40), prixM2: nombre(x.prixM2, `${c}.prixM2`, 0, 1e6),
        surfaceM2: nombreOuNull(x.surfaceM2, `${c}.surfaceM2`, 0, 1e6), typeLocal: texteOuNull(x.typeLocal, `${c}.typeLocal`, 60),
        distanceM: nombreOuNull(x.distanceM, `${c}.distanceM`, 0, 1e6), commune: texteOuNull(x.commune, `${c}.commune`, 120),
        adresse: texteOuNull(x.adresse, `${c}.adresse`, 200),
        ...(x.segment !== undefined ? { segment: x.segment === null ? null : parmi(x.segment, `${c}.segment`, SEGMENTS_MARCHE) } : {}),
      };
    }) } : {}),
    sources,
    confiance: parmi(o.confiance, `${chemin}.confiance`, ['elevee', 'moyenne', 'faible'] as const),
    ...(o.perimetre !== undefined ? { perimetre: texte(o.perimetre, `${chemin}.perimetre`, 200) } : {}),
    ...(segments !== undefined ? { segments } : {}),
    ...(o.typeReference !== undefined ? { typeReference: parmi(o.typeReference, `${chemin}.typeReference`, TYPES_BIEN_MARCHE) } : {}),
    ...(o.typologies !== undefined ? { typologies: liste(o.typologies, `${chemin}.typologies`, 0, 20).map((t, i) => {
      const c = `${chemin}.typologies[${i}]`; const x = objet(t, c);
      cles(x, c, ['libelle', 'transactions', 'partPct', 'mediane']);
      return {
        libelle: texte(x.libelle, `${c}.libelle`, 80), transactions: nombre(x.transactions, `${c}.transactions`, 0, 10_000_000, true),
        partPct: nombre(x.partPct, `${c}.partPct`, 0, 100), mediane: chiffreOuNull(x.mediane, `${c}.mediane`, ['EUR_M2']),
      };
    }) } : {}),
    ...(carte !== undefined ? { carte } : {}),
    ...(o.manques !== undefined ? { manques: textes(o.manques, `${chemin}.manques`, 400) } : {}),
    ...(o.avertissements !== undefined ? { avertissements: textes(o.avertissements, `${chemin}.avertissements`, 400) } : {}),
    ...(o.selectionType !== undefined ? { selectionType: selectionMarche(o.selectionType, `${chemin}.selectionType`) } : {}),
  };
}

function validerBlocBrut(v: unknown, chemin: string): Bloc {
  const o = objet(v, chemin);
  const type = parmi(o.type, `${chemin}.type`, TYPES_BLOCS);
  switch (type) {
    case 'texte': {
      const b = base(o, chemin, ['markdown']);
      return { type, ...b, markdown: texte(o.markdown, `${chemin}.markdown`, LIMITES.texte) };
    }
    case 'galerie_variantes': {
      const b = base(o, chemin, ['titre', 'variantes', 'actionsVariante']);
      const variantes = liste(o.variantes, `${chemin}.variantes`, 1, 12).map((x, i) => variante(x, `${chemin}.variantes[${i}]`));
      const ids = new Set(variantes.map((x) => x.id));
      if (ids.size !== variantes.length) throw new Refus(`${chemin}.variantes`, 'identifiants de variantes en double');
      return {
        type, ...b, variantes,
        ...(o.titre !== undefined ? { titre: texte(o.titre, `${chemin}.titre`, 120) } : {}),
        ...(o.actionsVariante !== undefined ? { actionsVariante: liste(o.actionsVariante, `${chemin}.actionsVariante`, 0, LIMITES.actions).map((a, i) => parmi(a, `${chemin}.actionsVariante[${i}]`, NOMS_ACTION)) } : {}),
      };
    }
    case 'grille_livrables': {
      const b = base(o, chemin, ['titre', 'livrables']);
      return { type, ...b, ...(o.titre !== undefined ? { titre: texte(o.titre, `${chemin}.titre`, 120) } : {}), livrables: liste(o.livrables, `${chemin}.livrables`, 1, 24).map((x, i) => livrable(x, `${chemin}.livrables[${i}]`)) };
    }
    case 'synthese_financiere': {
      const b = base(o, chemin, ['titre', 'base', 'ca', 'prixRevient', 'marge', 'tauxMarge', 'repartitionCouts', 'reference', 'statut', 'avertissements', 'livrableId']);
      return { type, ...b, ...synthese(o, chemin) };
    }
    case 'etude_marche': {
      const b = base(o, chemin, ['titre', 'zone', 'synthese', 'prixM2', 'transactions', 'fourchette', 'evolution', 'serie', 'comparables', 'sources', 'confiance',
        'perimetre', 'segments', 'typeReference', 'typologies', 'carte', 'manques', 'avertissements', 'selectionType']);
      return { type, ...b, ...marche(o, chemin) };
    }
    case 'galerie_images': {
      const b = base(o, chemin, ['titre', 'images']);
      return { type, ...b, ...(o.titre !== undefined ? { titre: texte(o.titre, `${chemin}.titre`, 120) } : {}), images: liste(o.images, `${chemin}.images`, 1, 24).map((x, i) => image(x, `${chemin}.images[${i}]`)) };
    }
    case 'liste_documents': {
      const b = base(o, chemin, ['titre', 'documents']);
      return {
        type, ...b, ...(o.titre !== undefined ? { titre: texte(o.titre, `${chemin}.titre`, 120) } : {}),
        documents: liste(o.documents, `${chemin}.documents`, 1, 30).map((x, i) => {
          const c = `${chemin}.documents[${i}]`; const d = objet(x, c);
          cles(d, c, ['id', 'titre', 'format', 'statut', 'media', 'tailleOctets', 'versionSource']);
          return {
            id: ident(d.id, `${c}.id`), titre: texte(d.titre, `${c}.titre`, 120), format: parmi(d.format, `${c}.format`, FORMATS_DOCUMENT),
            statut: parmi(d.statut, `${c}.statut`, STATUTS_LIVRABLE),
            ...(d.media !== undefined ? { media: mediaOuNull(d.media, `${c}.media`) } : {}),
            ...(d.tailleOctets !== undefined ? { tailleOctets: nombreOuNull(d.tailleOctets, `${c}.tailleOctets`, 0, 1e11, true) } : {}),
            ...(d.versionSource !== undefined ? { versionSource: identOuNull(d.versionSource, `${c}.versionSource`) } : {}),
          };
        }),
      };
    }
    case 'progression_taches': {
      const b = base(o, chemin, ['titre', 'origine', 'etapes']);
      return {
        type, ...b, ...(o.titre !== undefined ? { titre: texte(o.titre, `${chemin}.titre`, 120) } : {}),
        origine: parmi(o.origine, `${chemin}.origine`, ['v_jobs', 'gestionnaire_taches'] as const),
        etapes: liste(o.etapes, `${chemin}.etapes`, 1, 20).map((x, i) => {
          const c = `${chemin}.etapes[${i}]`; const e = objet(x, c);
          cles(e, c, ['id', 'libelle', 'statut', 'progression', 'detail', 'jobId']);
          return {
            id: ident(e.id, `${c}.id`), libelle: texte(e.libelle, `${c}.libelle`, 120), statut: parmi(e.statut, `${c}.statut`, STATUTS_ETAPE),
            ...(e.progression !== undefined ? { progression: nombreOuNull(e.progression, `${c}.progression`, 0, 100) } : {}),
            ...(e.detail !== undefined ? { detail: texteOuNull(e.detail, `${c}.detail`, 600) } : {}),
            ...(e.jobId !== undefined ? { jobId: identOuNull(e.jobId, `${c}.jobId`) } : {}),
          };
        }),
      };
    }
    case 'apercu_plan': {
      const b = base(o, chemin, ['livrableId', 'titre', 'media', 'niveaux', 'versionSource']);
      const media = validerMedia(o.media, `${chemin}.media`);
      if (!/\.(png|svg)$/i.test(media.chemin)) throw new Refus(`${chemin}.media.chemin`, 'aperçu de plan : PNG ou SVG');
      if (!('versionSource' in o)) throw new Refus(`${chemin}.versionSource`, 'version source obligatoire (null si inconnue)');
      return {
        type, ...b, livrableId: ident(o.livrableId, `${chemin}.livrableId`), titre: texte(o.titre, `${chemin}.titre`, 120), media,
        versionSource: identOuNull(o.versionSource, `${chemin}.versionSource`),
        ...(o.niveaux !== undefined ? { niveaux: liste(o.niveaux, `${chemin}.niveaux`, 0, 40).map((x, i) => {
          const c = `${chemin}.niveaux[${i}]`; const n = objet(x, c); cles(n, c, ['id', 'libelle', 'media']);
          return { id: ident(n.id, `${c}.id`), libelle: texte(n.libelle, `${c}.libelle`, 60), media: validerMedia(n.media, `${c}.media`) };
        }) } : {}),
      };
    }
    case 'apercu_bim': {
      const b = base(o, chemin, ['livrableId', 'titre', 'ifc', 'apercu', 'versionSource']);
      const ifc = validerMedia(o.ifc, `${chemin}.ifc`);
      if (!/\.ifc$/i.test(ifc.chemin)) throw new Refus(`${chemin}.ifc.chemin`, 'maquette BIM : fichier IFC attendu');
      if (!('versionSource' in o)) throw new Refus(`${chemin}.versionSource`, 'version source obligatoire (null si inconnue)');
      return {
        type, ...b, livrableId: ident(o.livrableId, `${chemin}.livrableId`), titre: texte(o.titre, `${chemin}.titre`, 120), ifc,
        versionSource: identOuNull(o.versionSource, `${chemin}.versionSource`),
        ...(o.apercu !== undefined ? { apercu: mediaOuNull(o.apercu, `${chemin}.apercu`) } : {}),
      };
    }
    case 'video': {
      const b = base(o, chemin, ['livrableId', 'titre', 'statut', 'media', 'affiche', 'dureeS', 'progression', 'origine']);
      const statut = parmi(o.statut, `${chemin}.statut`, STATUTS_LIVRABLE);
      const media = mediaOuNull(o.media, `${chemin}.media`);
      if (statut === 'pret' && !media) throw new Refus(`${chemin}.media`, 'film prêt sans fichier : aucun lecteur fictif');
      return {
        type, ...b, livrableId: ident(o.livrableId, `${chemin}.livrableId`), titre: texte(o.titre, `${chemin}.titre`, 120), statut, media,
        origine: origine(o.origine, `${chemin}.origine`),
        ...(o.affiche !== undefined ? { affiche: mediaOuNull(o.affiche, `${chemin}.affiche`) } : {}),
        ...(o.dureeS !== undefined ? { dureeS: nombreOuNull(o.dureeS, `${chemin}.dureeS`, 0, 36_000) } : {}),
        ...(o.progression !== undefined ? { progression: nombreOuNull(o.progression, `${chemin}.progression`, 0, 100) } : {}),
      };
    }
    case 'visite_virtuelle': {
      const b = base(o, chemin, ['livrableId', 'titre', 'statut', 'visiteId', 'apercu', 'progression', 'origine']);
      const statut = parmi(o.statut, `${chemin}.statut`, STATUTS_LIVRABLE);
      const visiteId = identOuNull(o.visiteId, `${chemin}.visiteId`);
      if (statut === 'pret' && !visiteId) throw new Refus(`${chemin}.visiteId`, 'visite prête sans identifiant de visite');
      return {
        type, ...b, livrableId: ident(o.livrableId, `${chemin}.livrableId`), titre: texte(o.titre, `${chemin}.titre`, 120), statut, visiteId,
        origine: origine(o.origine, `${chemin}.origine`),
        ...(o.apercu !== undefined ? { apercu: mediaOuNull(o.apercu, `${chemin}.apercu`) } : {}),
        ...(o.progression !== undefined ? { progression: nombreOuNull(o.progression, `${chemin}.progression`, 0, 100) } : {}),
      };
    }
    case 'action': {
      const b = base(o, chemin, []);
      if (!b.actions?.length) throw new Refus(`${chemin}.actions`, 'au moins une action');
      return { type, ...b, actions: b.actions };
    }
    case 'configurateur_mission': {
      const b = base(o, chemin, ['missionId', 'titre', 'adresse', 'selection', 'impossibles', 'versionGrille', 'empreinteCatalogue', 'soldeJetons', 'fictif', 'statut', 'scenariosFilm', 'scenarioFilmDefaut', 'versionsAtelier', 'versionAtelierDefaut', 'vuesImages', 'vuesImagesDefaut', 'choixUnite', 'foncier', 'programmeSouhaite']);
      const code = (v: unknown, c: string): string => {
        const s = texte(v, c, 8);
        if (!RE_CODE_MODULE.test(s)) throw new Refus(c, 'code de module mal formé');
        return s;
      };
      const selection = liste(o.selection, `${chemin}.selection`, 0, 30).map((x, i) => code(x, `${chemin}.selection[${i}]`));
      if (new Set(selection).size !== selection.length) throw new Refus(`${chemin}.selection`, 'module coché deux fois');
      const versionGrille = texte(o.versionGrille, `${chemin}.versionGrille`, 20);
      // PARCOURS-INTEGRATION-7 : grille figée renommée « 2026-12-c-m07 » (hors numérotation de l'administration) : suffixe
      // facultatif accepté ; les versions publiées en base gardent le format AAAA-MM-lettre (contrainte de la table).
      if (!/^\d{4}-\d{2}-[a-z](?:-[a-z0-9]{1,8})?$/.test(versionGrille)) throw new Refus(`${chemin}.versionGrille`, 'version de grille mal formée');
      const empreinteCatalogue = texte(o.empreinteCatalogue, `${chemin}.empreinteCatalogue`, 8);
      if (!/^[0-9a-f]{8}$/.test(empreinteCatalogue)) throw new Refus(`${chemin}.empreinteCatalogue`, 'empreinte mal formée');
      return {
        type, ...b,
        missionId: ident(o.missionId, `${chemin}.missionId`),
        titre: texte(o.titre, `${chemin}.titre`, 160),
        ...(o.adresse !== undefined ? { adresse: texteOuNull(o.adresse, `${chemin}.adresse`, 200) } : {}),
        selection,
        ...(o.impossibles !== undefined ? { impossibles: liste(o.impossibles, `${chemin}.impossibles`, 0, 30).map((x, i) => {
          const c = `${chemin}.impossibles[${i}]`; const m = objet(x, c); cles(m, c, ['code', 'raison']);
          return { code: code(m.code, `${c}.code`), raison: texte(m.raison, `${c}.raison`, 200) };
        }) } : {}),
        versionGrille, empreinteCatalogue,
        ...(o.soldeJetons !== undefined ? { soldeJetons: nombreOuNull(o.soldeJetons, `${chemin}.soldeJetons`, 0, 1e9, true) } : {}),
        ...(o.fictif !== undefined ? { fictif: booleen(o.fictif, `${chemin}.fictif`) } : {}),
        ...(o.statut !== undefined ? { statut: parmi(o.statut, `${chemin}.statut`, ['proposition', 'validee'] as const) } : {}),
        // FILM-L5-1 : scénarios du film au devis (absents : bloc identique à avant).
        ...(o.scenariosFilm !== undefined ? { scenariosFilm: liste(o.scenariosFilm, `${chemin}.scenariosFilm`, 1, 8).map((x, i) => {
          const c = `${chemin}.scenariosFilm[${i}]`; const m = objet(x, c); cles(m, c, ['empreinte', 'titre', 'resume', 'dureeS', 'origine']);
          const e = texte(m.empreinte, `${c}.empreinte`, 12);
          if (!RE_EMPREINTE_SCENARIO.test(e)) throw new Refus(`${c}.empreinte`, 'empreinte de scénario mal formée');
          return {
            empreinte: e, titre: texte(m.titre, `${c}.titre`, 120), resume: texte(m.resume, `${c}.resume`, 1600),
            dureeS: nombre(m.dureeS, `${c}.dureeS`, 1, 600), origine: parmi(m.origine, `${c}.origine`, ['carte', 'message', 'standard'] as const),
          };
        }) } : {}),
        ...(o.scenarioFilmDefaut !== undefined ? { scenarioFilmDefaut: (() => {
          const e = texte(o.scenarioFilmDefaut, `${chemin}.scenarioFilmDefaut`, 12);
          if (!RE_EMPREINTE_SCENARIO.test(e)) throw new Refus(`${chemin}.scenarioFilmDefaut`, 'empreinte de scénario mal formée');
          return e;
        })() } : {}),
        // FILM-PONT-ATELIER-1 : versions de l'Atelier 3D au devis (absentes : bloc identique à avant).
        ...(o.versionsAtelier !== undefined ? { versionsAtelier: liste(o.versionsAtelier, `${chemin}.versionsAtelier`, 1, 8).map((x, i) => {
          const c = `${chemin}.versionsAtelier[${i}]`; const m = objet(x, c); cles(m, c, ['cle', 'n', 'libelle', 'creeLe']);
          const k = texte(m.cle, `${c}.cle`, 60);
          // PARCOURS-INTEGRATION-6 : l'entrée « M07 (à venir) » est admise, avec n = 0 (et seulement elle).
          if (!cleVersionDevisValide(k)) throw new Refus(`${c}.cle`, 'clé de version mal formée');
          const creeLe = texteOuNull(m.creeLe, `${c}.creeLe`, 40);
          if (creeLe !== null && !Number.isFinite(Date.parse(creeLe))) throw new Refus(`${c}.creeLe`, 'date mal formée');
          return { cle: k, n: k === CLE_VERSION_ATELIER_M07 ? nombre(m.n, `${c}.n`, 0, 0, true) : nombre(m.n, `${c}.n`, 1, 999_999, true), libelle: texte(m.libelle, `${c}.libelle`, 160), creeLe };
        }) } : {}),
        ...(o.versionAtelierDefaut !== undefined ? { versionAtelierDefaut: (() => {
          const k = texte(o.versionAtelierDefaut, `${chemin}.versionAtelierDefaut`, 60);
          if (!cleVersionDevisValide(k)) throw new Refus(`${chemin}.versionAtelierDefaut`, 'clé de version mal formée');
          return k;
        })() } : {}),
        // IMAGES-MISSION-1 : vues de M14 au devis (absentes : bloc identique à avant).
        ...(o.vuesImages !== undefined ? { vuesImages: (() => {
          const l = liste(o.vuesImages, `${chemin}.vuesImages`, 1, 20).map((x, i) => {
            const c = `${chemin}.vuesImages[${i}]`; const m = objet(x, c); cles(m, c, ['id', 'libelle', 'condition']);
            const id = texte(m.id, `${c}.id`, 40);
            if (!RE_VUE_DEVIS.test(id)) throw new Refus(`${c}.id`, 'identifiant de vue mal formé');
            return { id, libelle: texte(m.libelle, `${c}.libelle`, 80), ...(m.condition !== undefined ? { condition: texte(m.condition, `${c}.condition`, 200) } : {}) };
          });
          if (new Set(l.map((v) => v.id)).size !== l.length) throw new Refus(`${chemin}.vuesImages`, 'vue proposée deux fois');
          return l;
        })() } : {}),
        ...(o.vuesImagesDefaut !== undefined ? { vuesImagesDefaut: liste(o.vuesImagesDefaut, `${chemin}.vuesImagesDefaut`, 0, 6).map((x, i) => {
          const id = texte(x, `${chemin}.vuesImagesDefaut[${i}]`, 40);
          if (!RE_VUE_DEVIS.test(id)) throw new Refus(`${chemin}.vuesImagesDefaut[${i}]`, 'identifiant de vue mal formé');
          return id;
        }) } : {}),
        // MULTI-PARCELLES-UI-2 : choix explicite avant validation (absent : bloc identique à avant).
        ...(o.choixUnite !== undefined ? { choixUnite: (() => {
          const c = `${chemin}.choixUnite`; const m = objet(o.choixUnite, c); cles(m, c, ['motif', 'reference', 'zoneReference', 'groupes']);
          const parcelle = (x: unknown, cp: string): ParcelleNommee => {
            const p = objet(x, cp); cles(p, cp, ['idu', 'nom']);
            const idu = texte(p.idu, `${cp}.idu`, 14);
            if (!RE_IDU_PARCELLE.test(idu)) throw new Refus(`${cp}.idu`, 'identifiant cadastral mal formé');
            return { idu, nom: texte(p.nom, `${cp}.nom`, 20) };
          };
          const groupes = liste(m.groupes, `${c}.groupes`, 0, 8).map((x, i) => {
            const cg = `${c}.groupes[${i}]`; const g = objet(x, cg); cles(g, cg, ['libelle', 'parcelles']);
            return { libelle: texte(g.libelle, `${cg}.libelle`, 120), parcelles: liste(g.parcelles, `${cg}.parcelles`, 1, 8).map((y, k) => parcelle(y, `${cg}.parcelles[${k}]`)) };
          });
          const idus = groupes.flatMap((g) => g.parcelles.map((p) => p.idu));
          if (new Set(idus).size !== idus.length) throw new Refus(`${c}.groupes`, 'parcelle présente dans deux groupes');
          return {
            motif: parmi(m.motif, `${c}.motif`, MOTIFS_CHOIX_UNITE), reference: parcelle(m.reference, `${c}.reference`),
            ...(m.zoneReference !== undefined ? { zoneReference: texte(m.zoneReference, `${c}.zoneReference`, 80) } : {}),
            groupes,
          };
        })() } : {}),
        // CARTE-FONCIER-1 : champ du prix d'acquisition du foncier (absent : bloc identique à avant).
        ...(o.foncier !== undefined ? { foncier: (() => {
          const c = `${chemin}.foncier`; const m = objet(o.foncier, c); cles(m, c, ['valeurEur', 'origine']);
          const valeurEur = nombreOuNull(m.valeurEur, `${c}.valeurEur`, 1000, 1_000_000_000, true);
          const origine = m.origine === null || m.origine === undefined ? null : parmi(m.origine, `${c}.origine`, ['message', 'outil', 'validation'] as const);
          if ((valeurEur === null) !== (origine === null)) throw new Refus(c, 'origine et valeur vont ensemble');
          return { valeurEur, origine };
        })() } : {}),
        // CARTE-PROGRAMME-1 : nombre de logements souhaité, surface moyenne et marge cible (absent : bloc identique à avant).
        ...(o.programmeSouhaite !== undefined ? { programmeSouhaite: (() => {
          const c = `${chemin}.programmeSouhaite`; const m = objet(o.programmeSouhaite, c); cles(m, c, ['logements', 'surfaceMoyenneM2', 'margeCiblePct']);
          const val = (x: unknown, cc: string, min: number, max: number, entier: boolean) => {
            const n = objet(x, cc); cles(n, cc, ['valeur', 'origine']);
            const valeur = nombreOuNull(n.valeur, `${cc}.valeur`, min, max, entier);
            const origine = n.origine === null || n.origine === undefined ? null : parmi(n.origine, `${cc}.origine`, ['message', 'outil', 'validation'] as const);
            if ((valeur === null) !== (origine === null)) throw new Refus(cc, 'origine et valeur vont ensemble');
            return { valeur, origine };
          };
          return {
            logements: val(m.logements, `${c}.logements`, 1, 999, true),
            surfaceMoyenneM2: val(m.surfaceMoyenneM2, `${c}.surfaceMoyenneM2`, 20, 200, false),
            margeCiblePct: val(m.margeCiblePct, `${c}.margeCiblePct`, 0.5, 60, false),
          };
        })() } : {}),
      };
    }
    case 'contraintes_reglementaires': {
      const b = base(o, chemin, ['titre', 'zone', 'document', 'statutGlobal', 'messageStatut', 'regles', 'risques', 'enveloppe', 'nonResolues', 'lienCarte', 'dateConsultation', 'alertesGabarit']);
      const lien = (v: unknown, c: string): string | null => {
        const u = texteOuNull(v, c, 600);
        if (u !== null && !lienPublicAdmis(u)) throw new Refus(c, 'lien non admis : Géoportail de l’urbanisme ou Géorisques seulement');
        return u;
      };
      const ligne = (x: unknown, c: string): LigneContrainte => {
        const m = objet(x, c); cles(m, c, ['libelle', 'valeur', 'statut', 'source', 'reference', 'date', 'lien']);
        return {
          libelle: texte(m.libelle, `${c}.libelle`, 200), valeur: texte(m.valeur, `${c}.valeur`, 400), statut: parmi(m.statut, `${c}.statut`, STATUTS_CONTRAINTE),
          source: texte(m.source, `${c}.source`, 300),
          ...(m.reference !== undefined ? { reference: texteOuNull(m.reference, `${c}.reference`, 200) } : {}),
          ...(m.date !== undefined ? { date: texteOuNull(m.date, `${c}.date`, 40) } : {}),
          ...(m.lien !== undefined ? { lien: lien(m.lien, `${c}.lien`) } : {}),
        };
      };
      let enveloppe: EnveloppeAffichee | null | undefined;
      if (o.enveloppe !== undefined && o.enveloppe !== null) {
        const c = `${chemin}.enveloppe`; const m = objet(o.enveloppe, c); cles(m, c, ['empriseMax', 'hauteurMaxM', 'niveaux', 'surfacePlancherBrute', 'limitantes']);
        enveloppe = {
          empriseMax: chiffreOuNull(m.empriseMax, `${c}.empriseMax`, ['M2']), hauteurMaxM: nombreOuNull(m.hauteurMaxM, `${c}.hauteurMaxM`, 0, 1000),
          niveaux: nombreOuNull(m.niveaux, `${c}.niveaux`, 0, 200, true), surfacePlancherBrute: chiffreOuNull(m.surfacePlancherBrute, `${c}.surfacePlancherBrute`, ['M2']),
          limitantes: liste(m.limitantes, `${c}.limitantes`, 0, 8).map((x, i) => texte(x, `${c}.limitantes[${i}]`, 600)),
        };
      } else if (o.enveloppe === null) enveloppe = null;
      // PARCOURS-INTEGRATION-2 : alertes du contrôle de gabarit (facultatives) ; le mot « conforme » est refusé.
      let alertesGabarit: AlertesGabaritAffichees | null | undefined;
      if (o.alertesGabarit !== undefined && o.alertesGabarit !== null) {
        const c = `${chemin}.alertesGabarit`; const m = objet(o.alertesGabarit, c); cles(m, c, ['objet', 'message', 'alertes', 'mention']);
        const sansConforme = (v: string, cc: string): string => { if (/\bconformes?\b/i.test(v)) throw new Refus(cc, 'le contrôle ne déclare jamais un projet « conforme »'); return v; };
        alertesGabarit = {
          objet: sansConforme(texte(m.objet, `${c}.objet`, 200), `${c}.objet`), message: sansConforme(texte(m.message, `${c}.message`, 600), `${c}.message`),
          alertes: liste(m.alertes, `${c}.alertes`, 0, 12).map((x, i) => {
            const ca = `${c}.alertes[${i}]`; const a = objet(x, ca); cles(a, ca, ['champ', 'nature', 'message', 'reference']);
            const champ = texte(a.champ, `${ca}.champ`, 40);
            if (!/^[a-z_]+$/.test(champ)) throw new Refus(`${ca}.champ`, 'champ : lettres minuscules et « _ » seulement');
            return {
              champ, nature: parmi(a.nature, `${ca}.nature`, NATURES_ALERTE_GABARIT), message: sansConforme(texte(a.message, `${ca}.message`, 600), `${ca}.message`),
              ...(a.reference !== undefined ? { reference: texteOuNull(a.reference, `${ca}.reference`, 200) } : {}),
            };
          }),
          mention: sansConforme(texte(m.mention, `${c}.mention`, 400), `${c}.mention`),
        };
      } else if (o.alertesGabarit === null) alertesGabarit = null;
      return {
        type, ...b,
        ...(o.titre !== undefined ? { titre: texte(o.titre, `${chemin}.titre`, 160) } : {}),
        zone: texteOuNull(o.zone, `${chemin}.zone`, 40), document: texte(o.document, `${chemin}.document`, 400),
        statutGlobal: parmi(o.statutGlobal, `${chemin}.statutGlobal`, STATUTS_GLOBAUX_URBANISME),
        messageStatut: texte(o.messageStatut, `${chemin}.messageStatut`, 600),
        regles: liste(o.regles, `${chemin}.regles`, 0, 20).map((x, i) => ligne(x, `${chemin}.regles[${i}]`)),
        risques: liste(o.risques, `${chemin}.risques`, 0, 20).map((x, i) => ligne(x, `${chemin}.risques[${i}]`)),
        ...(enveloppe !== undefined ? { enveloppe } : {}),
        nonResolues: liste(o.nonResolues, `${chemin}.nonResolues`, 0, 40).map((x, i) => texte(x, `${chemin}.nonResolues[${i}]`, 600)),
        ...(o.lienCarte !== undefined ? { lienCarte: lien(o.lienCarte, `${chemin}.lienCarte`) } : {}),
        dateConsultation: texte(o.dateConsultation, `${chemin}.dateConsultation`, 40),
        ...(alertesGabarit !== undefined ? { alertesGabarit } : {}),
      };
    }
  }
}

/** Fallback lisible d'un bloc refusé. */
export function blocInvalide(brut: unknown, raison: string): BlocInvalide {
  const o = estObj(brut) ? brut : {};
  const typeOrigine = typeof o.type === 'string' && o.type.length <= 40 ? o.type : 'inconnu';
  const resume = typeof o.resume === 'string' && o.resume.trim() && o.resume.length <= 500 && !RE_CONTROLE.test(o.resume) ? o.resume : undefined;
  return { type: 'bloc_invalide', typeOrigine, raison, ...(resume ? { resume } : {}) };
}

/** Phrase de fallback affichée à l'utilisateur (sans détail technique). */
export function texteFallback(b: BlocInvalide): string {
  const nom = (LIBELLES_BLOC as Record<string, string>)[b.typeOrigine];
  const quoi = nom ? `Ce contenu (${nom})` : 'Ce contenu';
  return `${quoi} n’a pas pu être affiché : ses données sont incomplètes ou non vérifiées.${b.resume ? ` Résumé : ${b.resume}` : ''}`;
}

/** Valide un seul bloc. Ne lève jamais : renvoie le bloc ou un `bloc_invalide`. */
export function validerBloc(v: unknown, indice = 0): { bloc: BlocAffiche; erreur: ErreurBloc | null } {
  try {
    return { bloc: validerBlocBrut(v, `blocs[${indice}]`), erreur: null };
  } catch (e) {
    const chemin = e instanceof Refus ? e.chemin : `blocs[${indice}]`;
    const message = e instanceof Error ? e.message : 'erreur inconnue';
    const type = estObj(v) && typeof v.type === 'string' ? v.type.slice(0, 40) : 'inconnu';
    return { bloc: blocInvalide(v, message), erreur: { indice, type, chemin, message } };
  }
}

/**
 * Valide un message de blocs reçu (JSON non fiable). L'enveloppe invalide → `ok: false` (le front garde le texte) ;
 * un bloc invalide → remplacé par `bloc_invalide`, les autres sont rendus.
 */
export function validerMessageBlocs(v: unknown): ResultatValidation {
  const refus = (chemin: string, message: string): ResultatValidation => ({ ok: false, message: null, erreurs: [{ indice: -1, type: 'message', chemin, message }] });
  if (!estObj(v)) return refus('message', 'objet attendu');
  if (v.version !== VERSION_BLOCS) return refus('version', `version ${String(v.version)} non prise en charge (attendu ${VERSION_BLOCS})`);
  for (const k of Object.keys(v)) if (!['version', 'projetId', 'versionProjet', 'blocs'].includes(k)) return refus(k, `clé inconnue « ${k} »`);
  let projetId: string | undefined; let versionProjet: string | undefined;
  try {
    projetId = identOpt(v.projetId, 'projetId');
    versionProjet = identOpt(v.versionProjet, 'versionProjet');
  } catch (e) { return refus(e instanceof Refus ? e.chemin : 'message', e instanceof Error ? e.message : 'erreur'); }
  if (!Array.isArray(v.blocs)) return refus('blocs', 'liste attendue');
  if (v.blocs.length > LIMITES.blocs) return refus('blocs', `au plus ${LIMITES.blocs} blocs`);
  const erreurs: ErreurBloc[] = [];
  const blocs = v.blocs.map((b, i) => { const r = validerBloc(b, i); if (r.erreur) erreurs.push(r.erreur); return r.bloc; });
  return { ok: true, message: { version: 1, ...(projetId ? { projetId } : {}), ...(versionProjet ? { versionProjet } : {}), blocs }, erreurs };
}

/** Valide une action utilisateur (côté orchestrateur, à la réception). */
export function validerActionUtilisateur(v: unknown): { ok: true; action: ActionUtilisateur } | { ok: false; erreur: string } {
  try {
    const o = objet(v, 'action');
    cles(o, 'action', ['action', 'projetId', 'versionProjet', 'objet', 'contexte']);
    return {
      ok: true,
      action: {
        action: parmi(o.action, 'action.action', NOMS_ACTION),
        projetId: ident(o.projetId, 'action.projetId'),
        ...(o.versionProjet !== undefined ? { versionProjet: ident(o.versionProjet, 'action.versionProjet') } : {}),
        objet: objetCible(o.objet, 'action.objet'),
        ...(o.contexte !== undefined ? { contexte: contexte(o.contexte, 'action.contexte') } : {}),
      },
    };
  } catch (e) {
    return { ok: false, erreur: e instanceof Refus ? `${e.chemin} : ${e.message}` : 'action illisible' };
  }
}

// ── Transport ─────────────────────────────────────────────────────────────────

const RE_BLOC_BLOCS = /```mimmoza-blocs[ \t]*\r?\n([\s\S]*?)\r?\n```/g;
const RE_BLOC_ACTION = /\n*```mimmoza-action[ \t]*\r?\n([\s\S]*?)\r?\n```\s*$/;

function lireJson(s: string): unknown {
  if (s.length > LIMITES.json) return undefined;
  try { return JSON.parse(s); } catch { return undefined; }
}

/** Sérialise un message de blocs en bloc de code (côté orchestrateur). */
export function encoderBlocsDansTexte(m: MessageBlocs): string {
  return `\`\`\`${LANGAGE_BLOCS}\n${JSON.stringify(m)}\n\`\`\``;
}

/**
 * Sépare le texte visible des blocs ```mimmoza-blocs``` (fermés). Une ouverture jamais refermée (flux en cours
 * ou coupé) est retirée du texte visible, sans être interprétée.
 */
export function separerBlocsDuTexte(texteBrut: string): { visible: string; bruts: unknown[]; illisibles: number } {
  const bruts: unknown[] = [];
  let illisibles = 0;
  RE_BLOC_BLOCS.lastIndex = 0;
  let visible = texteBrut.replace(RE_BLOC_BLOCS, (_m, json: string) => {
    const v = lireJson(json);
    if (v === undefined) illisibles++; else bruts.push(v);
    return '';
  });
  const ouvert = visible.indexOf('```mimmoza-blocs');
  if (ouvert !== -1) visible = visible.slice(0, ouvert);
  return { visible: visible.replace(/\n{3,}/g, '\n\n').trim(), bruts, illisibles };
}

/** Message de blocs porté par la sortie d'un outil (`output.mimmoza_blocs` ou `output.data.mimmoza_blocs`). */
export function blocsDeSortieOutil(sortie: unknown): unknown | undefined {
  if (!estObj(sortie)) return undefined;
  if (sortie[CLE_SORTIE_OUTIL] !== undefined) return sortie[CLE_SORTIE_OUTIL];
  const data = sortie.data;
  return estObj(data) && data[CLE_SORTIE_OUTIL] !== undefined ? data[CLE_SORTIE_OUTIL] : undefined;
}

/** Ajoute une action au texte envoyé par l'utilisateur (le libellé reste lisible dans la bulle). */
export function encoderAction(a: ActionUtilisateur, libelle: string): string {
  return `${libelle.trim()}\n\n\`\`\`${LANGAGE_ACTION}\n${JSON.stringify(a)}\n\`\`\``;
}

/** Lit l'action d'un message utilisateur (côté orchestrateur) et rend le texte sans le bloc (côté bulle). */
export function lireAction(texteMessage: string): { visible: string; action: ActionUtilisateur | null; erreur: string | null } {
  const m = RE_BLOC_ACTION.exec(texteMessage);
  if (!m) return { visible: texteMessage, action: null, erreur: null };
  const visible = texteMessage.slice(0, m.index).trimEnd();
  const brut = lireJson(m[1]);
  if (brut === undefined) return { visible, action: null, erreur: 'action illisible' };
  const r = validerActionUtilisateur(brut);
  return r.ok ? { visible, action: r.action, erreur: null } : { visible, action: null, erreur: r.erreur };
}

/** Libellé lisible d'une action (bulle de l'utilisateur), sans identifiant. */
export function phraseAction(action: NomAction, nomObjet?: string): string {
  const l = LIBELLES_ACTION[action];
  return nomObjet ? `${l} — ${nomObjet}` : l;
}
