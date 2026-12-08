// src/spaces/copilot/lib/libellesOutils.ts
// =============================================================================
// UX-IMAGES-1 (03/12/2026) — RÈGLE DU PRODUIT : aucun nom d'outil interne n'est visible dans le chat.
// Défaut constaté en production le 03/12 : pendant une mission à la carte, la puce d'outil affichait « mission_carte ·
// En cours… ». La table de CopilotToolCallCard ne couvrait qu'une partie des outils et un nom absent s'affichait BRUT.
// Désormais : table de libellés français pour TOUS les outils connus du serveur (copilot-chat, relevés le 03/12), puis
// un repli générique français par famille (get_ → « Consultation de données »…), puis « Étape de travail de Mimmo ».
// Module PUR (testé par node --test : libellesOutils.test.ts).
// =============================================================================
import { libelleEtapeAgent, OUTILS_AGENT_BIM17 } from './etapesAgent.ts';

export const LIBELLES_OUTILS: Readonly<Record<string, string>> = {
  // Calculs et recherche
  calculer_bilan_financier: 'Calcul du bilan financier',
  // INTÉGRATION 14 : outil du bilan marchand de biens (MARCHAND-BILAN-1).
  calculer_bilan_marchand: 'Calcul du bilan marchand de biens',
  calculer_charge_fonciere: 'Calcul de la charge foncière',
  calculer_capacite: 'Calcul de la capacité du terrain',
  // INTEGRATION-13 : outil de FAISABILITE-VARIANTES-1 (derrière l'interrupteur, éteint par défaut), absent de la table.
  comparer_trois_programmes: 'Comparaison de trois programmes',
  web_search: 'Recherche sur Internet',
  web_fetch: 'Vérification d’une source',
  // Parcelle et urbanisme
  get_parcel_summary: 'Résumé parcelle',
  get_etude_parcelle: 'Étude parcelle',
  get_parcel_plu: 'Règles PLU',
  get_zonage_plu: 'Zonage PLU',
  get_zonage_abc: 'Zonage ABC',
  get_prescriptions_urbanisme: 'Prescriptions d’urbanisme',
  get_servitudes: 'Servitudes',
  get_monuments_historiques: 'Monuments historiques',
  get_proprietaire_parcelle: 'Propriétaire (personne morale)',
  get_altimetrie: 'Altimétrie',
  get_assainissement: 'Assainissement',
  get_classement_sonore: 'Classement sonore',
  get_parcelle_depuis_adresse: 'Recherche de la parcelle à l’adresse',
  recuperer_parcelle: 'Lecture de la parcelle',
  rechercher_parcelles: 'Recherche de parcelles',
  synthese_urbanisme: 'Synthèse d’urbanisme',
  lire_reglement_pdf: 'Lecture du règlement du PLU',
  lire_regles_plu_importees: 'Lecture des règles du PLU importées',
  enregistrer_regles_conception: 'Enregistrement des règles de conception',
  get_potentiel_solaire: 'Potentiel solaire',
  get_contexte_commune: 'Contexte de la commune',
  get_contacts_mairies: 'Contacts en mairie',
  // Marché et valeur
  get_quick_market_insight: 'Analyse marché',
  get_etude_marche: 'Étude de marché',
  get_dvf_comparables: 'Comparables DVF',
  get_loyers_reference: 'Loyers de référence',
  get_taxes_locales: 'Fiscalité locale',
  get_dispositif_fiscal: 'Dispositif fiscal',
  get_analyse_predictive: 'Analyse prédictive du marché',
  get_veille_marche: 'Veille du marché',
  get_logement_social: 'Logement social',
  get_operateurs_candidats: 'Opérateurs candidats',
  get_equipements_proches: 'Équipements à proximité',
  get_etablissements_proches: 'Établissements à proximité',
  recherche_biens: 'Recherche de biens',
  grille_vente: 'Grille de prix de vente',
  quartier_atouts: 'Atouts du quartier',
  // Risques et bâti
  get_risks_georisques: 'Risques Géorisques',
  get_ppr_detail: 'Détail PPR',
  get_dpe_ademe: 'DPE ADEME',
  get_batiment_bdnb: 'Bâtiment BDNB',
  get_sitadel: 'Permis Sitadel',
  // Coûts et bilan
  get_couts_construction: 'Coûts de construction',
  get_couts_renovation: 'Coûts de rénovation',
  get_bilan_promoteur: 'Bilan promoteur',
  bim_cout_travaux: 'Coût des travaux (maquette BIM)',
  compute_smartscore: 'SmartScore',
  // Veille et watchlists
  creer_zone_veille: 'Création zone de veille',
  desactiver_zone_veille: 'Désactivation zone de veille',
  lister_zones_veille: 'Zones de veille',
  creer_watchlist: 'Création watchlist',
  desactiver_watchlist: 'Désactivation watchlist',
  lister_watchlists: 'Watchlists',
  creer_veille_appels_offres: 'Création veille appels d’offres',
  modifier_veille_appels_offres: 'Modification veille appels d’offres',
  desactiver_veille_appels_offres: 'Désactivation veille appels d’offres',
  lister_veilles_appels_offres: 'Veilles appels d’offres',
  lister_nouveautes_appels_offres: 'Nouveaux appels d’offres',
  marquer_nouveautes_lues: 'Nouveautés marquées comme lues',
  get_appels_offres: 'Appels d’offres',
  // Missions, suivi, projet
  mission_carte: 'Mission à la carte',
  proposer_mission: 'Préparation du devis de la mission',
  etat_mission: 'Suivi de la mission',
  lister_missions: 'Vos missions',
  terminer_mission: 'Clôture de la mission',
  proposer_suivi_projet: 'Proposition de suivi du projet',
  get_suivi_projet: 'Suivi du projet',
  projet_choisir: 'Choix du projet',
  projet_bilan: 'Bilan du projet',
  projet_etat: 'Lecture de l’état du projet',
  enregistrer_programme: 'Enregistrement du programme',
  configurateur_lot: 'Configurateur du logement',
  variantes_facade: 'Variantes de façade',
  revue_commentaires: 'Commentaires de la revue client',
  analyser_plan: 'Lecture du plan',
  // Actions et rapports
  action_creer_operation: 'Création de l’opération',
  action_lancer_etape: 'Lancement de l’étape',
  action_ouvrir_page: 'Ouverture de la page',
  rediger_action_externe: 'Rédaction du message',
  envoyer_dossier: 'Envoi du dossier',
  demander_utilisateur: 'Question pour vous',
  memoriser: 'Mémorisation',
  noter_carnet: 'Note au carnet du projet',
  rapport_terrain: 'Rapport sur le terrain',
  rapport_contact: 'Rapport de contact',
  rapport_hypotheses: 'Rapport des hypothèses',
  // Studio, 3D et rendus
  studio_preparer_3d: 'Préparation de la 3D',
  studio_lancer_rendu: 'Préparation du rendu',
  studio_etat_rendu: 'Suivi du rendu',
  studio_dossier_client: 'Dossier client',
  studio_dessiner_batiment: 'Dessin du bâtiment',
  studio_retoucher_batiment: 'Retouche du bâtiment',
  studio_decrire_batiment: 'Description du bâtiment',
  studio_proposer_film: 'Scénarios du film',
  studio_commander: 'Commande au Studio',
  studio_commande: 'Commande au Studio',
  studio_catalogue: 'Recherche d’une commande du Studio',
  studio_attendre: 'Attente du compte rendu du Studio',
  commander_image: 'Commande d’images',
  amenager_interieur: 'Aménagement de l’intérieur',
  extension_maison: 'Projet d’extension',
  maison_neuve: 'Projet de maison neuve',
};

/** Repli par famille de nom (jamais le nom brut). */
const FAMILLES: ReadonlyArray<[RegExp, string]> = [
  [/^studio_/, 'Travail dans le Studio'],
  [/^(get_|lire_|lister_|recherche)/, 'Consultation de données'],
  [/^(creer_|enregistrer_|modifier_|desactiver_)/, 'Mise à jour de vos réglages'],
  [/^(calculer_|compute_)/, 'Calcul'],
  [/^(mission|proposer_mission|etat_mission)/, 'Mission en cours'],
  [/^rapport_/, 'Rédaction d’un rapport'],
  [/^action_/, 'Action dans Mimmoza'],
];
export const LIBELLE_OUTIL_INCONNU = 'Étape de travail de Mimmo';

/** Libellé français d'un appel d'outil : étape d'agent détaillée, table, famille, sinon générique. Jamais le nom brut. */
export function libelleOutil(nom: string, entree?: unknown, sortie?: unknown): string {
  // (garde : un nom comme « toString » ne doit pas tomber sur le prototype de la table de etapesAgent)
  const etape = (OUTILS_AGENT_BIM17 as readonly string[]).includes(nom) ? libelleEtapeAgent(nom, entree, sortie) : null;
  if (etape) return etape;
  if (Object.prototype.hasOwnProperty.call(LIBELLES_OUTILS, nom)) return LIBELLES_OUTILS[nom]!;
  for (const [re, libelle] of FAMILLES) if (re.test(nom)) return libelle;
  return LIBELLE_OUTIL_INCONNU;
}

/** Statut d'un appel en français (un statut inconnu n'est jamais affiché brut). */
export function libelleStatutOutilInconnu(statut: string): string {
  return statut === 'pending' ? 'En attente…' : 'Terminé';
}
