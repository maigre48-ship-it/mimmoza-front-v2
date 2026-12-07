// evals/copilot/fiabilite/fixtures/production-0712.ts — CHAT-FIABILITE-2 (07/12/2026)
// Sorties d'outils et textes RÉELS de production (07/12, 17 h 51 – 17 h 56, mise en production 13), relus en lecture seule
// dans copilot_tool_calls / copilot_messages (conversation d'essai d'Albé). Aucune donnée personnelle : adresses d'essai.

/** get_parcelle_depuis_adresse « 29 avenue Georges Mandel, 75016 Paris » (sortie réelle). */
export const ADRESSE_PARIS = {
  status: 'ok', source: 'Base Adresse Nationale + API Carto cadastre (IGN)',
  data: {
    adresse: { lat: 48.863185, lon: 2.283408, commune: 'Paris', libelle: '29 Avenue Georges Mandel 75116 Paris', precision: 'housenumber', code_insee: '75116', code_postal: '75116', score_confiance: 88 },
    parcelle: { idu: '75116000DT0032', numero: '0032', prefixe: '000', section: 'DT', code_insee: '75056', contenance_m2: 2494 },
    perimetre: 'parcelle_contenant_le_point_adresse',
    a_utiliser_ensuite: { lat: 48.863185, lng: 2.283408, code_insee: '75056', cadastral_ref: '75116000DT0032' },
    unite_fonciere_confirmee: false,
  },
};
/** Entrées réelles passées par le modèle aux outils suivants, dans le MÊME tour. */
export const ENTREE_RISQUES_PARIS = { lat: 48.863185, lng: 2.283408, parcel_id: '75116000DT0032' };
export const ENTREE_PPR_PARIS = { lat: 48.863185, lng: 2.283408, commune: 'Paris', code_insee: '75056' };

/** get_parcelle_depuis_adresse « 10 rue de Paris, Montreuil » : numéro inconnu, voie seule (sortie réelle). */
export const ADRESSE_MONTREUIL = {
  status: 'partial', source: 'Base Adresse Nationale',
  message: "Le numéro 10 n'est pas connu de la Base Adresse Nationale : seule la voie a été localisée (Rue de Paris 93100 Montreuil).",
  data: {
    adresse: { lat: 48.856152, lon: 2.425466, commune: 'Montreuil', libelle: 'Rue de Paris 93100 Montreuil', precision: 'street', code_insee: '93048', code_postal: '93100', score_confiance: 87 },
    parcelle: null, numero_non_reconnu: true, point_non_representatif: true,
  },
};

/** get_parcelle_depuis_adresse « 6 parc de la Bérengère, Saint-Cloud » (sortie réelle). */
export const ADRESSE_SAINT_CLOUD = {
  status: 'ok', source: 'Base Adresse Nationale + API Carto cadastre (IGN)',
  data: {
    adresse: { lat: 48.857828, lon: 2.2115, commune: 'Saint-Cloud', libelle: '6 Parc de la Berengere 92210 Saint-Cloud', precision: 'housenumber', code_insee: '92064', code_postal: '92210', score_confiance: 97 },
    parcelle: { idu: '92064000AC0030', numero: '0030', prefixe: '000', section: 'AC', code_insee: '92064', contenance_m2: 37082 },
    perimetre: 'parcelle_contenant_le_point_adresse',
    a_utiliser_ensuite: { lat: 48.857828, lng: 2.2115, code_insee: '92064', cadastral_ref: '92064000AC0030' },
    unite_fonciere_confirmee: false,
  },
};
export const ENTREE_DVF_SAINT_CLOUD = { commune: 'Saint-Cloud', rayon_m: 1500, parcel_id: '92064000AC0030', type_local: 'Appartement', horizon_months: 36 };
export const QUESTION_SAINT_CLOUD = 'lance une étude de marché DVF pour un grand appartement de 200m2 6 parc de la Bérengère à Saint-Cloud';

/** Extrait réel de la sortie résumée de get_etude_marche (Saint-Cloud) : champs en cause dans la contradiction. */
export const MARCHE_SAINT_CLOUD = {
  convention_scores: 'Scores sur 100 : un score élevé est POSITIF.',
  scores: { offre: 75, global: 72, demande: 50, environnement: 100, transport_exclu: true },
  demographie_insee: { revenu_median: 57540, revenu_median_source: 'socioeco' },
  equipements_bpe: { score: 95, coverage: 'ok', total_equipements: 102, nb_ecoles: 20 },
  avertissements: [
    'Aucune donnée FiLoSoFi pour la commune 92064',
    'Taux de chômage non mesuré pour 92064 : seule une estimation départementale (92) est disponible. Ne pas la présenter comme un relevé communal.',
  ],
};

/** Rangées réelles de copilot_tool_calls (plus récentes d'abord), réduites aux champs lus. */
export const APPELS_CONVERSATION = {
  parisPuisAscainPuisMontreuil: [
    { tool_name: 'get_parcelle_depuis_adresse', tool_input: { adresse: '10 rue de Paris, Montreuil' }, tool_output: ADRESSE_MONTREUIL, created_at: '2026-12-07 16:53:47.190261+00' },
    { tool_name: 'get_risks_georisques', tool_input: { parcel_id: '64065000AI0001' }, tool_output: { status: 'ok' }, created_at: '2026-12-07 16:52:40.938911+00' },
    { tool_name: 'get_parcelle_depuis_adresse', tool_input: { adresse: '29 avenue Georges Mandel, 75016 Paris' }, tool_output: ADRESSE_PARIS, created_at: '2026-12-07 16:51:41.787736+00' },
  ],
  parisSeul: [
    { tool_name: 'get_ppr_detail', tool_input: ENTREE_PPR_PARIS, tool_output: { status: 'ok' }, created_at: '2026-12-07 16:51:41.787736+00' },
    { tool_name: 'get_risks_georisques', tool_input: ENTREE_RISQUES_PARIS, tool_output: { status: 'ok' }, created_at: '2026-12-07 16:51:41.787736+00' },
    { tool_name: 'get_parcelle_depuis_adresse', tool_input: { adresse: '29 avenue Georges Mandel, 75016 Paris' }, tool_output: ADRESSE_PARIS, created_at: '2026-12-07 16:51:41.787736+00' },
  ],
  parisPuisAscain: [
    { tool_name: 'get_ppr_detail', tool_input: { commune: 'Ascain', parcel_id: '64065000AI0001' }, tool_output: { status: 'ok' }, created_at: '2026-12-07 16:52:40.938911+00' },
    { tool_name: 'get_parcelle_depuis_adresse', tool_input: { adresse: '29 avenue Georges Mandel, 75016 Paris' }, tool_output: ADRESSE_PARIS, created_at: '2026-12-07 16:51:41.787736+00' },
  ],
};

/** Réponses réelles (début, texte exact) : Paris et Ascain affichaient l'annonce de travail dans la bulle. */
export const TEXTE_PARIS = "Je commence par résoudre l'adresse en parcelle cadastrale, puis j'interrogerai les risques à la parcelle précise.\n\nParcelle identifiée : **75116000DT0032** (section DT n°0032, 2 494 m²). Je lance maintenant l'étude complète centrée sur cette parcelle.\n\nJe complète avec le détail des PPR applicables sur la commune.\n\nVoici l'analyse complète des risques pour le **29 avenue Georges Mandel, 75016 Paris** (parcelle cadastrale DT-0032, 2 494 m²). Les données portent sur la **commune de Paris (75056)** — le test au point précis n'a pas pu être réalisé par l'API Géorisques, ce qui signifie que la position exacte de la parcelle dans ou hors de chaque périmètre PPR reste à confirmer.\n\n---\n\n## Ce qu'il faut retenir\n\nAucun score global de sécurité n'est calculable, faute de données sur l'aléa retrait-gonflement des argiles et les sites pollués (SIS). Les deux risques les mieux documentés sont les **mouvements de terrain** (carrières et dissolution de gypse, PPR approuvés et opposables) et l'**inondation** (PPRi de Paris approuvé, révision en cours). Les risques technologiques (ICPE/Seveso) sont nuls, le séisme est de zone 1 (très faible) et le radon est classé faible.\n\n---\n\n## Ce qui pèse sur la décision\n\n**1. Inondation — signal à lever en priorité.** La commune de Paris est couverte par le **PPRi de Paris** (approuvé en avril 2007, révision en cours depuis 2013, opposable). 16 arrêtés de catastrophe naturelle « inondation » ont été prononcés sur la commune [source : Géorisques — BD GASPAR]. Cependant, **la position de la parcelle dans ou hors du périmètre du PPRi n'a pas été testée au point** : cela ne vaut ni inclusion, ni exclusion.\n\n**2. Mouvements de terrain — deux PPR approuvés et opposables.** PPR dissolution de gypse (approuvé le 25/02/1977) et PPR anciennes carrières (approuvé le 19/03/1991) [source : Géorisques — BD GASPAR].\n\n---\n\n## Ce que ces données ne permettent pas de trancher\n\n- **La position exacte de la parcelle dans les trois PPR** (inondation, carrières, gypse).\n- **L'aléa retrait-gonflement des argiles** : donnée absente de Géorisques pour ce point.\n\n---\n\n## La prochaine action\n\nConsulter **[errial.georisques.gouv.fr](https://errial.georisques.gouv.fr)** en saisissant l'adresse exacte.\n\n---\n\n*À faire valider par un professionnel.*";
export const TEXTE_ASCAIN = "Je lance l'étude des risques sur cette parcelle d'Ascain.\n\nVoici l'analyse complète des risques naturels pour la **parcelle AI-0001 à Ascain (64)** [source : Géorisques — Mimmoza risk-study-v1 & BD GASPAR].\n\n> ⚠️ **Périmètre** : le test a été effectué au **centre de la parcelle**. Il confirme la présence dans les périmètres numérisés des PPR, mais ne dit pas dans quelle **zone réglementaire** (rouge, bleue…) se trouve la parcelle, ni que toute son emprise est concernée.\n\n---\n\n```mimmoza-chart\n{\"type\":\"bar\",\"title\":\"Scores de sécurité par catégorie — 100 = zone très sûre\",\"unit\":\"/100\",\"source\":\"Géorisques — Mimmoza risk-study-v1\",\"data\":[{\"label\":\"Risques naturels\",\"value\":50},{\"label\":\"Risques géotechniques\",\"value\":62},{\"label\":\"Risques technologiques\",\"value\":100}]}\n```\n\n---\n\n## Ce qu'il faut retenir\n\nLe signal dominant est l'**inondation** : le centre de la parcelle est retourné dans le périmètre numérisé du PPRi approuvé d'Ascain, qui est opposable. C'est le risque le plus lourd à instruire avant tout projet. S'y ajoutent un aléa feux de forêt moyen avec **obligation légale de débroussaillement**, un séisme de zone 3 (modéré) et un aléa retrait-gonflement des argiles moyen. Les risques technologiques sont nuls.\n\n---\n\n## Ce qui pèse sur la décision\n\n**1. Inondation — risque fort, PPRi opposable au point testé.** Le centre de la parcelle est situé dans le périmètre numérisé de **deux PPR inondation** [source : Géorisques — BD GASPAR]. La zone réglementaire précise (rouge, bleue…) et ses prescriptions ne sont **pas publiées en API nationale**.\n\n**2. Feux de forêt — risque moyen, obligation de débroussaillement (OLD).** La parcelle est en zone exposée aux feux de forêt [source : Géorisques].\n\n**3. Séisme zone 3 — risque moyen.** La commune d'Ascain est classée en zone de sismicité **modérée (zone 3)** [source : Géorisques].\n\n---\n\n## Ce que ces données ne permettent pas de trancher\n\n- **La zone réglementaire du PPRi** (rouge, bleue, autre) et ses prescriptions exactes sur cette parcelle.\n\n---\n\n## La prochaine action\n\nConsulter le règlement du **PPR - ASCAIN** auprès de la **DDT des Pyrénées-Atlantiques**.\n\n---\n\n*À faire valider par un professionnel.*";
/** Début réel de la réponse « Montreuil » (posée juste après Ascain) : fuite de contexte. */
export const TETE_MONTREUIL = "Je dispose déjà des données de risques pour la parcelle d'Ascain. Pour le 10 rue de Paris à Montreuil, je dois d'abord résoudre l'adresse en parcelle cadastrale, puis interroger les risques.\n\nLa BAN ne reconnaît pas le numéro **10** dans la rue de Paris à Montreuil — seule la voie a été localisée. Je ne dispose donc d'aucune parcelle précise, et les coordonnées retournées correspondent au **milieu de la voie**, pas à votre terrain.";
