// supabase/functions/_shared/registre/meta-copilot.ts
// T1.4 — MÉTADONNÉES § 8 des 88 outils (84 + projet_choisir et projet_bilan, ORCH/T1.7, + analyser_plan, intégration MPP 2, + calculer_capacite, ORCH-3) de copilot-chat (tableau TOOLS d'index.ts et OutilDef d'agent/*.ts).
// Le ToolDef n'est PAS déplacé (ARCHITECTURE_CIBLE § 4.2) : ce fichier le référence par son `name` et ajoute ce qui
// manque. Les descriptions et schémas vus par le modèle restent ceux du ToolDef (golden test T0.4).
//
// Sources des valeurs : lecture du code (commentaires des `case` d'executeTool, descriptions, protocoles « confirmer »),
// audit OUTILS-CANDIDATS-site.md. Coût fournisseur et durée : `inconnu` tant qu'ils ne sont pas MESURÉS (usage_couts,
// T1.8) — sauf valeur écrite dans le code, citée dans `source`.
import {
  COUT_INCONNU, DUREE_INCONNUE, IDEMPOTENCE_LECTURE, RETRY_AUCUN, RETRY_LECTURE,
  type Confirmation, type Cout, type Duree, type Effet, type MetaOutil, type Precondition, type Risque,
} from './contrat.ts';

/** Délai des appels de fonctions internes : INTERNAL_FN_TIMEOUT_MS d'index.ts (défaut 25 000 ms, secret COPILOT_FN_TIMEOUT_MS). */
const DUREE_EDGE_INTERNE: Duree = { typiqueS: 'inconnu', maxS: 25, source: 'index.ts INTERNAL_FN_TIMEOUT_MS (défaut 25 s, réglable)' };
/** Commentaires « aucun débit » / « aucun jeton » des `case` d'executeTool et des modules agent/*.ts. */
const SANS_DEBIT: Cout = { jetonsMimmoza: 0, eurFournisseur: 'inconnu', gpu: false, source: 'commentaire du case (executeTool) ou du module agent : aucun jeton débité par l’outil' };

const PRE_PARCELLE: Precondition = { sujet: 'contexte.parcelle | entrée parcelle/adresse/coordonnées', etat: 'present', verifieeParRegistre: false, note: 'l’outil répond not_found sans localisation' };
const PRE_STUDIO: Precondition = { sujet: 'onglet Studio ouvert sur le projet', etat: 'present', verifieeParRegistre: false, note: 'sinon la commande attend son ouverture (pont du Studio)' };

type Gabarit = 'lecture' | 'lecture-volatile' | 'ecriture-deux-temps' | 'ecriture' | 'proposition' | 'production' | 'studio';

interface Ligne {
  famille: string;
  gabarit: Gabarit;
  alias?: string[];
  risque?: Risque;
  effet?: Effet;
  confirmation?: Confirmation;
  sensible?: boolean;
  session?: boolean;
  edge?: boolean;          // appelle une fonction interne (délai 25 s)
  sansDebit?: boolean;
  cout?: Cout;
  lit?: string[];
  ecrit?: string[];
  services?: string[];
  pre?: Precondition[];
  /** Intégration MPP 2 : validation d'entrée propre à l'outil (défaut « signalee »). */
  validation?: 'signalee' | 'bloquante';
  duree?: Duree;
  note?: string;
}

function construire(l: Ligne): MetaOutil {
  const lecture = l.gabarit === 'lecture' || l.gabarit === 'lecture-volatile';
  const effet: Effet = l.effet ?? (lecture || l.gabarit === 'proposition' ? 'lecture' : l.gabarit === 'production' ? 'production' : 'modification');
  const confirmation: Confirmation = l.confirmation
    ?? (l.gabarit === 'ecriture-deux-temps' ? 'outil-deux-temps' : l.gabarit === 'proposition' ? 'carte' : 'jamais');
  const risque: Risque = l.risque ?? (lecture || l.gabarit === 'proposition' ? 'faible' : 'moyen');
  return {
    alias: l.alias,
    famille: l.famille,
    executant: l.gabarit === 'studio' ? 'studio-onglet' : 'edge',
    effet,
    permissions: { portee: l.session ? 'utilisateur' : (lecture ? 'public' : 'utilisateur'), sessionRequise: Boolean(l.session) },
    preconditions: l.pre ?? [],
    dependances: { lit: l.lit ?? [], ecrit: l.ecrit ?? [], services: l.services },
    cout: l.cout ?? (l.sansDebit ? SANS_DEBIT : COUT_INCONNU),
    duree: l.duree ?? (l.edge ? DUREE_EDGE_INTERNE : DUREE_INCONNUE),
    risque,
    confirmation,
    validationEntree: l.validation ?? 'signalee',
    retry: l.gabarit === 'lecture' ? RETRY_LECTURE : RETRY_AUCUN,
    journalisation: l.sensible ? 'sans-entrees-sensibles' : 'complete',
    idempotence: l.gabarit === 'lecture' ? IDEMPOTENCE_LECTURE : 'non-idempotent',
    schemaDonnees: null,
    note: l.note,
  };
}

const L = (famille: string, extra: Omit<Ligne, 'famille' | 'gabarit'> = {}): Ligne => ({ famille, gabarit: 'lecture', ...extra });
const LV = (famille: string, extra: Omit<Ligne, 'famille' | 'gabarit'> = {}): Ligne => ({ famille, gabarit: 'lecture-volatile', ...extra });

/** Une entrée par outil de copilot-chat. L'ORDRE n'a pas d'effet (le modèle voit l'ordre de TOOLS). */
const LIGNES: Record<string, Ligne> = {
  // ── Foncier, cadastre ─────────────────────────────────────────────────────────────────────────────
  get_etude_parcelle: L('foncier', { alias: ['analyze_site'], edge: true, pre: [PRE_PARCELLE], lit: ['parcelle', 'plu', 'marche', 'risques'], services: ['etude-parcelle-v1'], note: '≈ 11 appels imbriqués (budget de trace Supabase)' }),
  get_parcel_summary: L('foncier', { alias: ['get_cadastral_data'], lit: ['parcelle'] }),
  get_parcelle_depuis_adresse: L('foncier', { alias: ['get_cadastral_data'], lit: ['parcelle'], services: ['BAN', 'cadastre'] }),
  rechercher_parcelles: L('foncier', { alias: ['search_parcels'], edge: true, lit: ['parcelle'], services: ['rechercher-parcelles-v1'] }),
  get_proprietaire_parcelle: L('foncier', { alias: ['get_parcel_owner'], sensible: true, lit: ['parcelle'], note: 'personnes morales uniquement ; RGPD : entrées masquées au journal' }),
  get_altimetrie: L('foncier', { alias: ['get_topography'], pre: [PRE_PARCELLE], lit: ['parcelle'], services: ['RGE Alti IGN'] }),
  // ── Marché ────────────────────────────────────────────────────────────────────────────────────────
  get_etude_marche: L('marche', { alias: ['analyze_market'], edge: true, lit: ['marche'] }),
  get_dvf_comparables: L('marche', { alias: ['get_dvf_comparables'], edge: true, pre: [PRE_PARCELLE], lit: ['marche'] }),
  get_quick_market_insight: L('marche', { lit: ['marche'] }),
  recherche_biens: L('marche', { lit: ['marche'] }),
  get_loyers_reference: L('marche', { alias: ['get_rent_reference'], lit: ['marche'] }),
  get_sitadel: L('marche', { alias: ['get_new_build_competition'], edge: true, lit: ['marche'] }),
  get_etablissements_proches: L('marche', { alias: ['get_local_amenities'], lit: ['marche'] }),
  get_operateurs_candidats: L('marche', { lit: ['marche'] }),
  get_equipements_proches: L('marche', { alias: ['get_local_amenities'], lit: ['marche'] }),
  get_logement_social: L('marche', { alias: ['get_social_housing_needs'], edge: true, lit: ['marche'] }),
  compute_smartscore: L('marche', { edge: true, pre: [PRE_PARCELLE], lit: ['marche'] }),
  get_analyse_predictive: L('marche', { lit: ['marche'] }),
  get_contexte_commune: L('marche', { lit: ['marche'] }),
  get_contacts_mairies: L('marche', { edge: true, lit: ['marche'], note: 'données publiques des mairies' }),
  get_appels_offres: L('marche', { edge: true, lit: ['marche'] }),
  get_veille_marche: LV('veille', { edge: true, session: true, lit: ['veilles'] }),
  // ── Urbanisme, risques ────────────────────────────────────────────────────────────────────────────
  get_parcel_plu: L('urbanisme', { alias: ['analyze_plu'], pre: [PRE_PARCELLE], lit: ['plu'] }),
  get_zonage_plu: L('urbanisme', { alias: ['analyze_plu'], lit: ['plu'], services: ['gpu-parcelle-v1'] }),
  get_prescriptions_urbanisme: L('urbanisme', { alias: ['analyze_plu'], lit: ['plu'] }),
  get_servitudes: L('urbanisme', { alias: ['get_easements'], lit: ['plu'] }),
  get_risks_georisques: L('risques', { alias: ['analyze_risks'], edge: true, pre: [PRE_PARCELLE], lit: ['risques'] }),
  get_ppr_detail: L('risques', { alias: ['analyze_risks'], lit: ['risques'] }),
  get_classement_sonore: L('risques', { alias: ['analyze_risks'], lit: ['risques'] }),
  get_monuments_historiques: L('urbanisme', { alias: ['get_heritage_constraints'], pre: [PRE_PARCELLE], lit: ['plu'] }),
  get_dpe_ademe: L('batiment', { lit: ['batiment-existant'] }),
  get_batiment_bdnb: L('batiment', { lit: ['batiment-existant'] }),
  get_potentiel_solaire: L('batiment', { lit: ['parcelle'] }),
  get_zonage_abc: L('fiscalite', { lit: ['marche'] }),
  get_taxes_locales: L('fiscalite', { lit: ['marche'] }),
  get_assainissement: L('urbanisme', { lit: ['parcelle'] }),
  get_dispositif_fiscal: L('fiscalite', { lit: ['bilan'] }),
  // ── Finance ───────────────────────────────────────────────────────────────────────────────────────
  get_couts_construction: L('finance', { alias: ['estimate_construction_cost'], lit: ['bilan'] }),
  get_couts_renovation: L('finance', { alias: ['estimate_construction_cost'], lit: ['bilan'] }),
  calculer_bilan_financier: L('finance', { alias: ['calculate_developer_budget'], lit: ['bilan'], note: 'calcul déterministe (_shared/finance/chatBilan.ts)' }),
  get_bilan_promoteur: LV('finance', { alias: ['calculate_developer_budget'], session: true, lit: ['bilan'], note: 'filtre user_id : correctif securite-p0' }),
  // ── Veilles et watchlists (protocole aperçu → confirmer de l'outil) ──────────────────────────────
  creer_zone_veille: { famille: 'veille', gabarit: 'ecriture-deux-temps', session: true, ecrit: ['veilles'] },
  lister_zones_veille: LV('veille', { session: true, lit: ['veilles'] }),
  desactiver_zone_veille: { famille: 'veille', gabarit: 'ecriture-deux-temps', session: true, ecrit: ['veilles'], note: 'réversible (is_active = false)' },
  creer_watchlist: { famille: 'veille', gabarit: 'ecriture-deux-temps', session: true, ecrit: ['veilles'] },
  lister_watchlists: LV('veille', { session: true, lit: ['veilles'] }),
  desactiver_watchlist: { famille: 'veille', gabarit: 'ecriture-deux-temps', session: true, ecrit: ['veilles'], note: 'réversible' },
  creer_veille_appels_offres: { famille: 'veille', gabarit: 'ecriture-deux-temps', session: true, ecrit: ['veilles'] },
  modifier_veille_appels_offres: { famille: 'veille', gabarit: 'ecriture-deux-temps', session: true, ecrit: ['veilles'] },
  desactiver_veille_appels_offres: { famille: 'veille', gabarit: 'ecriture-deux-temps', session: true, ecrit: ['veilles'], note: 'réversible' },
  lister_veilles_appels_offres: LV('veille', { session: true, lit: ['veilles'] }),
  lister_nouveautes_appels_offres: LV('veille', { session: true, lit: ['veilles'] }),
  marquer_nouveautes_lues: { famille: 'veille', gabarit: 'ecriture', risque: 'faible', session: true, ecrit: ['veilles'] },
  // ── Projet, navigation, mémoire ──────────────────────────────────────────────────────────────────
  get_suivi_projet: LV('projet', { session: true, lit: ['suivi'] }),
  proposer_suivi_projet: { famille: 'projet', gabarit: 'proposition', session: true, note: 'n’écrit rien : l’acheteur vérifie et enregistre' },
  action_ouvrir_page: { famille: 'navigation', gabarit: 'proposition' },
  action_creer_operation: { famille: 'projet', gabarit: 'proposition', risque: 'moyen', note: 'propose ; l’utilisateur crée l’opération' },
  action_lancer_etape: { famille: 'projet', gabarit: 'proposition', risque: 'moyen', note: 'propose ; l’utilisateur lance l’étape' },
  memoriser: { famille: 'projet', gabarit: 'ecriture', risque: 'faible', session: true, ecrit: ['memoire'], note: 'même clé = mise à jour' },
  // ORCH / T1.7 (01/12) : projet_etat lit d'abord le Project Core (projet, versions, v_jobs).
  projet_etat: LV('projet', { alias: ['get_project_state'], session: true, sansDebit: true, lit: ['projet', 'versions', 'jobs', 'programme', 'maquette', 'chiffrage', 'controles', 'livrables', 'historique'] }),
  projet_choisir: { famille: 'projet', gabarit: 'ecriture', risque: 'faible', session: true, sansDebit: true, lit: ['projets'], ecrit: ['conversation', 'projets'], note: 'rattache la conversation à un projet de l’utilisateur ; ne crée un projet (code de projet-core-v1) que si le message de l’utilisateur le demande' },
  // Intégration MPP 2 : lecture d'un plan joint (META_ANALYSER_PLAN du Studio, src/core/importPlans/outilChat.ts), famille
  // du nouveau Mimmo (interrupteur COPILOT_MIMMO_BIM17). Nouvel outil : validation d'entrée BLOQUANTE.
  analyser_plan: {
    famille: 'bim17', gabarit: 'ecriture', alias: ['import_plan', 'importer_plan'], risque: 'moyen', session: true, sansDebit: true, sensible: true,
    validation: 'bloquante',
    duree: { typiqueS: 'inconnu', maxS: 45, source: 'agent/outil-analyser-plan.ts (délai d’appel 45 s) ; mesures Node seulement (journal IMPORT-PLANS § 6)' },
    lit: ['piece-jointe', 'projet', 'versions'], ecrit: ['projet-version', 'modele-batiment', 'plan-import'], services: ['import-plans-v1', 'storage', 'projet-core-v1'],
    pre: [
      { sujet: 'pièce jointe du tour (copilot-pieces-jointes, dossier de l’utilisateur)', etat: 'present', verifieeParRegistre: false, note: 'validerCheminPieceJointe dans import-plans-v1 (RLS du bucket)' },
      { sujet: 'conversation rattachée à un projet (copilot_conversations.projet_id)', etat: 'present', verifieeParRegistre: false, note: 'sinon le plan est rendu sans être enregistré ; versions v2 : PROJET_CORE_ACCEPTER_V2=1' },
    ],
    note: 'aucun appel à un fournisseur externe ; écrit une NOUVELLE version (les précédentes restent) ; carte du plan pour l’interface, retirée de ce que lit le modèle',
  },
  // ORCH-3 (02/12) : capacité réglementaire calculée par le code (agent/capacite.ts), famille du nouveau Mimmo (interrupteur COPILOT_MIMMO_BIM17).
  calculer_capacite: L('bim17', { sansDebit: true, lit: ['plu'], note: 'calcul pur du code (gabarit depuis la hauteur à 3 m par niveau, emprise, pleine terre, logements sociaux, stationnement) à partir des règles lues passées par le modèle ; aucune lecture ni écriture' }),
  projet_bilan: LV('projet', { alias: ['get_developer_budget'], session: true, sansDebit: true, lit: ['etudes', 'bilan', 'programme'], note: 'bilan enregistré, sinon premier bilan du moteur unique _shared/finance/bilan (hypothèses marquées)' }),
  // ── Missions autonomes ───────────────────────────────────────────────────────────────────────────
  proposer_mission: { famille: 'mission', gabarit: 'proposition', effet: 'production', risque: 'eleve', confirmation: 'carte', cout: { jetonsMimmoza: 'devis', eurFournisseur: 'inconnu', gpu: false, source: 'devis affiché avant lancement (agent/mission.ts)' }, note: 'dépense de crédits : devis puis accord de l’utilisateur sur la carte' },
  etat_mission: LV('mission', { session: true, lit: ['missions'] }),
  lister_missions: LV('mission', { session: true, lit: ['missions'] }),
  // ── Studio 3D, rendus, parcours ──────────────────────────────────────────────────────────────────
  studio_preparer_3d: { famille: 'studio', gabarit: 'production', alias: ['generate_massing'], session: true, cout: { jetonsMimmoza: 0, eurFournisseur: 0, gpu: false, source: 'description de l’outil : « aucune IA, aucun coût de calcul »' }, ecrit: ['geometrie'] },
  studio_lancer_rendu: { famille: 'rendu', gabarit: 'ecriture-deux-temps', effet: 'production', risque: 'eleve', alias: ['render_architectural_image', 'render_architectural_film', 'publish_virtual_tour'], session: true, cout: { jetonsMimmoza: 'devis', eurFournisseur: 'inconnu', gpu: true, source: 'devis présenté avant confirmation (agent/studio.ts)' }, ecrit: ['rendus'], note: 'dépense de crédits : aperçu (devis) puis confirmer' },
  studio_etat_rendu: LV('rendu', { session: true, lit: ['rendus'] }),
  extension_maison: { famille: 'parcours', gabarit: 'production', session: true, ecrit: ['conception'] },
  maison_neuve: { famille: 'parcours', gabarit: 'production', session: true, ecrit: ['conception'] },
  studio_decrire_batiment: { famille: 'studio', gabarit: 'proposition', effet: 'production', alias: ['generate_massing'], note: 'description structurée reproduite par le site (carte)' },
  studio_dessiner_batiment: { famille: 'studio', gabarit: 'proposition', effet: 'production', alias: ['generate_massing'] },
  studio_retoucher_batiment: { famille: 'studio', gabarit: 'proposition', effet: 'modification', alias: ['modify_massing'] },
  studio_commander: { famille: 'studio', gabarit: 'studio', confirmation: 'outil-deux-temps', pre: [PRE_STUDIO], note: 'VIS-45 : paramètre `confirme` pour les commandes à accord' },
  studio_proposer_film: { famille: 'rendu', gabarit: 'proposition', alias: ['generate_camera_path'], sansDebit: true, note: 'lecture bornée ; rien n’est écrit (VIS-46)' },
  studio_dossier_client: LV('vente', { alias: ['generate_sales_brochure'], session: true, sansDebit: true, lit: ['rendus'] }),
  quartier_atouts: L('vente', { sansDebit: true, lit: ['marche'] }),
  grille_vente: { famille: 'vente', gabarit: 'studio', risque: 'faible', confirmation: 'carte', sansDebit: true, pre: [PRE_STUDIO] },
  variantes_facade: { famille: 'studio', gabarit: 'studio', risque: 'faible', confirmation: 'carte', alias: ['generate_facade'], sansDebit: true, pre: [PRE_STUDIO] },
  configurateur_lot: { famille: 'vente', gabarit: 'studio', risque: 'faible', confirmation: 'carte', sansDebit: true, pre: [PRE_STUDIO] },
  revue_commentaires: LV('vente', { session: true, sansDebit: true, lit: ['rendus'] }),
  bim_cout_travaux: { famille: 'bim', gabarit: 'studio', risque: 'faible', confirmation: 'carte', alias: ['create_bim_model', 'extract_quantities', 'export_ifc'], sansDebit: true, pre: [PRE_STUDIO], note: 'calcul local du Studio, aucun jeton' },
  amenager_interieur: { famille: 'interieur', gabarit: 'production', edge: true, services: ['interior-architect-v1'], note: 'coût fournisseur de la fonction appelée non mesuré' },
  // ── BIM-17 : agent du projet ─────────────────────────────────────────────────────────────────────
  studio_catalogue: L('bim17', { alias: ['search_studio_commands'], sansDebit: true, note: 'lecture du catalogue figé (175 commandes)' }),
  studio_commande: { famille: 'bim17', gabarit: 'studio', confirmation: 'outil-deux-temps', sansDebit: true, pre: [PRE_STUDIO], note: 'risque = celui de la commande du catalogue (risqueDe) ; accord lu dans le message pour les destructions' },
  studio_attendre: LV('bim17', { alias: ['wait_for_job'], session: true, sansDebit: true, lit: ['traces-studio'] }),
};

export const META_COPILOT: Readonly<Record<string, MetaOutil>> = Object.fromEntries(
  Object.entries(LIGNES).map(([n, l]) => [n, construire(l)]),
);
// Durée vérifiée dans le code (remplace l'inconnu) : attente bornée de studio_attendre.
(META_COPILOT.studio_attendre as MetaOutil).duree = { typiqueS: 'inconnu', maxS: 25, source: 'agent-bim17.ts ATTENTE_MAX_MS = 25 000' };

/**
 * CONFIG-1 — métadonnées des outils posés DERRIÈRE UN INTERRUPTEUR, gardées HORS de META_COPILOT : interrupteur éteint,
 * l'outil n'est pas dans TOOLS et le registre (registre.json, 87 outils) est inchangé ; allumé, `definitionsCopilot`
 * les lit ici (instantané allumé : copilot-chat/__golden__/mission-carte/registre.json).
 */
export const META_INTERRUPTEURS: Readonly<Record<string, MetaOutil>> = {
  // COPILOT_MISSION_CARTE=actif : configurateur de mission à la carte (proposer / devis / valider).
  mission_carte: construire({
    famille: 'mission', gabarit: 'proposition', effet: 'production', risque: 'eleve', confirmation: 'carte', session: true,
    cout: { jetonsMimmoza: 'devis', eurFournisseur: 'inconnu', gpu: false, source: 'devis calculé par _shared/billing/mission.ts (catalogue 2026-12-a), validé explicitement dans le configurateur' },
    lit: ['catalogue-facturation'], ecrit: ['mission-carte'],
    note: 'CONFIG-1 : aucun débit avant la validation explicite lue dans le message ; débit module par module au livrable ; ce lot : exécution SIMULÉE (données fictives, port en mémoire, aucune écriture en base)',
  }),
  // INTEGRATION-7 — COPILOT_COMMANDE_IMAGES=actif : commande d'images de commercialisation (IMAGES-1, commande-image-v1).
  commander_image: construire({
    famille: 'studio', gabarit: 'ecriture-deux-temps', effet: 'production', risque: 'eleve', confirmation: 'outil-deux-temps', session: true, edge: true,
    cout: { jetonsMimmoza: 'devis', eurFournisseur: 'inconnu', gpu: true, source: 'devis catalogue M14 calculé et signé par commande-image-v1 ; réservation à la confirmation, règlement aux vues livrées' },
    lit: ['rendus'], ecrit: ['rendu-commandes'], services: ['commande-image-v1'],
    note: 'INTEGRATION-7 : devis puis confirmation dans une requête SUIVANTE avec accord explicite lu dans le message ; identité = JWT revérifié par la fonction',
  }),
  // URBA-1 — COPILOT_SYNTHESE_URBANISME=actif : synthèse d'urbanisme (lecture seule, assemblage par le code des outils existants).
  synthese_urbanisme: construire({
    famille: 'urbanisme', gabarit: 'lecture', alias: ['urban_planning_summary'], edge: true, pre: [PRE_PARCELLE],
    lit: ['plu', 'risques', 'parcelle'], services: ['gpu-parcelle-v1', 'plu-reglement-v1', 'servitudes-gpu-v1', 'risques-v1', 'ppr-detail-v1', 'patrimoine-merimee-v1'],
    note: 'URBA-1 : règles extraites par le code (article, page, document), SUP et risques datés, enveloppe indicative ; jamais « conforme »',
  }),
  // INTÉGRATION 14 — COPILOT_BILAN_MARCHAND=actif : bilan marchand de biens (moteur _shared/finance/marchand, calcul pur).
  calculer_bilan_marchand: construire({
    famille: 'finance', gabarit: 'lecture', lit: ['bilan'],
    note: 'calcul déterministe (_shared/finance/marchand/chat.ts) ; INTÉGRATION 14 : derrière COPILOT_BILAN_MARCHAND, éteint par défaut',
  }),
  // FAISABILITE-VARIANTES-1 — COPILOT_VARIANTES_PROGRAMME=actif : trois programmes chiffrés et comparés (calcul pur).
  comparer_trois_programmes: construire({
    famille: 'finance', gabarit: 'lecture', sansDebit: true, lit: ['plu', 'bilan', 'programme'],
    note: 'FAISABILITE-VARIANTES-1 : capacité du code (calculer_capacite) + moteur de bilan unique pour 3 programmes, recommandation par règle écrite ; aucune lecture ni écriture, aucun débit (grille M06/M13 réservée à la mission à la carte, avec devis)',
  }),
  // BRANCHEMENTS-CHAT-1 — COPILOT_CHAINE_RENDUS=actif : état de la chaîne des rendus (version des plans, plan de visite,
  // séquence du film, DPGF du bilan) ; lecture des traces du Studio de la conversation, aucun débit.
  studio_etat_chaine: construire({
    famille: 'rendu', gabarit: 'lecture', session: true, sansDebit: true, lit: ['rendus', 'traces-studio'],
    note: 'BRANCHEMENTS-CHAT-1 : lecture seule (copilot_action_runs du Studio, contexte DPGF de la page) ; derrière COPILOT_CHAINE_RENDUS, éteint par défaut',
  }),
};
