// supabase/functions/_shared/urbanisme/rnu.ts
// =============================================================
// URBA-RNU-1 — SYNTHÈSE « RÈGLES NATIONALES » pour une commune au RNU ou couverte par une carte communale.
//
// Ce que le module dit (et seulement cela) :
//   · RNU : principe de constructibilité limitée aux parties urbanisées (art. L111-3) et ses exceptions (art. L111-4,
//     avis de la CDPENAF : art. L111-5) ; la parcelle est-elle dans une « partie urbanisée » ? → non chiffré, à vérifier
//     en mairie (appréciation au cas par cas) ;
//   · carte communale : secteur lu au Géoportail de l'urbanisme (couche secteur-cc, attribut TYPESECT du standard CNIG)
//     si la donnée est fournie, puis application du RNU ;
//   · règles R111-2 à R111-27 : la liste, avec l'objet de chaque article QUAND son texte a été lu dans une source
//     officielle (sinon « texte non relu », lien Légifrance) ; seules deux règles portent une valeur ou une formule
//     nationale : R111-16 (distance à l'alignement opposé ≥ différence d'altitude) et R111-17 (distance aux limites
//     ≥ moitié de la différence d'altitude, jamais moins de 3 m, sauf bâtiment en limite) ;
//   · le RNU ne fixe ni hauteur maximale ni emprise au sol : « non chiffré, à vérifier en mairie », avec l'article.
//
// RÈGLES D'HONNÊTETÉ : aucune valeur inventée, aucun calcul de hauteur ni d'emprise pour la parcelle.
// Les sources ont été lues le 09/12/2026 par l'agent URBA-RNU-1 (copies conservées par l'outil de lecture web :
// Légifrance refusait la lecture directe ce jour-là) ; la date de chaque copie est indiquée.
// Module PUR : aucune E/S, aucune horloge. Interrupteur COPILOT_URBA_RNU (ÉTEINT par défaut) : voir urbaRnuActif.
// =============================================================

import { valeurInterrupteur } from "../config/interrupteurs.ts";
export const VERSION_RNU = 'urba-rnu-1' as const;
/** Interrupteur : la synthèse RNU n'est jointe que si la variable vaut exactement « actif ». */
export const INTERRUPTEUR_URBA_RNU = 'COPILOT_URBA_RNU';
export const urbaRnuActif = (lire: (k: string) => string | undefined): boolean => valeurInterrupteur(lire, INTERRUPTEUR_URBA_RNU) === 'actif';

/** Mention fixe reproduite pour tout ce qui n'est pas chiffré. */
export const A_VERIFIER_EN_MAIRIE = 'non chiffré, à vérifier en mairie';

// ── Sources lues (09/12/2026) ────────────────────────────────────────────────────────────────────────────

export interface SourceJuridique {
  readonly cle: string;
  readonly nom: string;
  readonly url: string;
  /** Version du texte telle qu'affichée par la source (null si la source n'en donne pas). */
  readonly version: string | null;
  /** Date à laquelle l'agent a lu la source. */
  readonly lu_le: string;
  /** Date de la copie conservée par l'outil de lecture (Légifrance refusant la lecture directe), si connue. */
  readonly copie_du: string | null;
  readonly officielle: boolean;
}

const LU_LE = '2026-12-09';
const LF = 'https://www.legifrance.gouv.fr/codes/';

export const SOURCES_RNU: Readonly<Record<string, SourceJuridique>> = {
  L111_3: { cle: 'L111_3', nom: "Légifrance — Code de l'urbanisme, article L111-3", url: `${LF}article_lc/LEGIARTI000031210179/2023-03-12`, version: "en vigueur depuis le 01/01/2016 (créé par l'ordonnance n° 2015-1174 du 23/09/2015), version affichée au 12/03/2023", lu_le: LU_LE, copie_du: '2026-11-10', officielle: true },
  L111_4: { cle: 'L111_4', nom: "Légifrance — Code de l'urbanisme, article L111-4", url: `${LF}article_lc/LEGIARTI000047303702/2023-03-12`, version: 'en vigueur depuis le 12/03/2023 (modifié par la loi n° 2023-175 du 10/03/2023, art. 78)', lu_le: LU_LE, copie_du: '2026-11-28', officielle: true },
  L111_5: { cle: 'L111_5', nom: "Légifrance — Code de l'urbanisme, article L111-5", url: `${LF}id/LEGIARTI000047303696/2023-03-12`, version: 'en vigueur depuis le 12/03/2023 (modifié par la loi n° 2023-175 du 10/03/2023, art. 78)', lu_le: LU_LE, copie_du: '2026-11-27', officielle: true },
  R111_17: { cle: 'R111_17', nom: "Légifrance — Code de l'urbanisme, article R111-17", url: `${LF}id/LEGIARTI000031721286/2020-04-06/`, version: 'en vigueur depuis le 01/01/2016 (créé par le décret n° 2015-1783 du 28/12/2015), version affichée au 06/04/2020', lu_le: LU_LE, copie_du: '2026-12-03', officielle: true },
  AN_QE_6653: { cle: 'AN_QE_6653', nom: 'Assemblée nationale — question écrite n° 6653 (16e législature), réponse ministérielle publiée au JO le 31/10/2023, p. 9785 : texte cité des articles R111-1, R111-16 et R111-17', url: 'https://questions.assemblee-nationale.fr/dyn/16/questions/QANR5L16QE6653.pdf', version: 'réponse du 31/10/2023', lu_le: LU_LE, copie_du: '2026-11-30', officielle: true },
  CE_427408: { cle: 'CE_427408', nom: "Conseil d'État, 13/03/2020, n° 427408 et 427618 (analyse ArianeWeb) — article R111-27", url: 'https://www.conseil-etat.fr/fr/arianeweb/CE/analyse/2020-03-13/427408', version: null, lu_le: LU_LE, copie_du: '2026-12-08', officielle: true },
  CNIG_CC: { cle: 'CNIG_CC', nom: 'CNIG — standard de numérisation des cartes communales v2024 rév. 2025-11 (énumération TYPESECT)', url: 'https://cnig.gouv.fr/IMG/pdf/252212_standard_cnig_cc_v2024_rev2025-11.pdf', version: 'v2025-11 (document du 24/10/2025, validé le 12/06/2025)', lu_le: LU_LE, copie_du: null, officielle: true },
  COLLECTIVITES_CC: { cle: 'COLLECTIVITES_CC', nom: 'collectivites-locales.gouv.fr — « Les cartes communales » (cite l’ancienne numérotation L124-1 à L124-4, antérieure à la recodification de 2015)', url: 'https://www.collectivites-locales.gouv.fr/competences/les-cartes-communales', version: null, lu_le: LU_LE, copie_du: null, officielle: true },
  NOTAIRES_2024: { cle: 'NOTAIRES_2024', nom: '120e Congrès des notaires (2024) — « L’application de la règle de la constructibilité limitée » (doctrine, source NON officielle)', url: 'https://www.rapport-congresdesnotaires.fr/2024-rapport-du-120e-congres/lapplication-de-la-regle-de-la-constructibilite-limitee', version: null, lu_le: LU_LE, copie_du: null, officielle: false },
  NOTAIRES_R111_2: { cle: 'NOTAIRES_R111_2', nom: '120e Congrès des notaires (2024) — « Appréciation par le juge des atteintes prohibées par l’article R. 111-2 » (doctrine, source NON officielle, mise à jour du 31/01/2024)', url: 'https://www.rapport-congresdesnotaires.fr/2024-rapport-du-120e-congres/appreciation-par-le-juge-des-atteintes-prohibees-par-larticle-r-111-2-du-code-de-lurbanisme', version: null, lu_le: LU_LE, copie_du: null, officielle: false },
  SECTION_RNU: { cle: 'SECTION_RNU', nom: "Légifrance — Code de l'urbanisme, partie réglementaire, chapitre Ier « Règlement national d'urbanisme » (R111-1 à R111-64) — NON lu le 09/12/2026 (accès refusé à l'outil)", url: `${LF}section_lc/LEGITEXT000006074075/LEGISCTA000031719326/`, version: null, lu_le: LU_LE, copie_du: null, officielle: true },
};

// ── Articles ─────────────────────────────────────────────────────────────────────────────────────────────

export type StatutArticle =
  /** Valeur nationale lue (ex. 3 m minimum de R111-17). */
  | 'chiffre_national'
  /** Règle géométrique nationale sans valeur fixe (ex. R111-16 : distance ≥ différence d'altitude). */
  | 'formule_nationale'
  /** Rien de chiffré : appréciation du service instructeur. */
  | 'non_chiffre_a_verifier_en_mairie';

export interface ArticleRnu {
  readonly article: string;
  /** Objet de l'article, tel que LU ; null si le texte n'a pas été relu (voir `texte_lu`). */
  readonly objet: string | null;
  readonly statut: StatutArticle;
  /** Valeurs nationales lues (jamais calculées pour la parcelle). */
  readonly valeurs: ReadonlyArray<{ readonly libelle: string; readonly valeur: number; readonly unite: 'm' }>;
  /** Formule lue, en clair (null si aucune). */
  readonly formule: string | null;
  /** « integral » (texte lu), « cite » (lu dans une source officielle qui le cite), « partiel » (extrait), « non_relu ». */
  readonly texte_lu: 'integral' | 'cite' | 'partiel' | 'non_relu';
  readonly sources: readonly string[];
  /** Lien Légifrance de l'article quand son identifiant est connu, sinon la section du RNU. */
  readonly url: string;
}

const art = (a: Omit<ArticleRnu, 'valeurs' | 'formule' | 'statut' | 'url'> & Partial<Pick<ArticleRnu, 'valeurs' | 'formule' | 'statut' | 'url'>>): ArticleRnu => ({
  valeurs: [], formule: null, statut: 'non_chiffre_a_verifier_en_mairie', url: SOURCES_RNU.SECTION_RNU.url, ...a,
});

/** Identifiants Légifrance des articles en vigueur relevés dans les résultats de recherche (pages non lues, sauf R111-17). */
const ID_LEGI: Readonly<Record<string, string>> = {
  'R111-2': 'LEGIARTI000031721316', 'R111-15': 'LEGIARTI000031721290', 'R111-16': 'LEGIARTI000031721288',
  'R111-17': 'LEGIARTI000031721286', 'R111-18': 'LEGIARTI000031721284', 'R111-19': 'LEGIARTI000031721282',
};
const urlArticle = (a: string) => (ID_LEGI[a] ? `${LF}article_lc/${ID_LEGI[a]}` : SOURCES_RNU.SECTION_RNU.url);

/** Constructibilité limitée (RNU) : règle et exceptions, texte lu sur Légifrance. */
export const CONSTRUCTIBILITE_LIMITEE: readonly ArticleRnu[] = [
  art({ article: 'L111-3', objet: "En l'absence de plan local d'urbanisme, de document d'urbanisme en tenant lieu ou de carte communale, les constructions ne peuvent être autorisées que dans les parties urbanisées de la commune.", texte_lu: 'integral', sources: ['L111_3'], url: SOURCES_RNU.L111_3.url }),
  art({ article: 'L111-4, 1°', objet: "Exception : adaptation, changement de destination, réfection ou extension des constructions existantes ; constructions de bâtiments nouveaux à usage d'habitation à l'intérieur du périmètre regroupant les bâtiments d'une ancienne exploitation agricole, dans le respect des traditions architecturales locales.", texte_lu: 'integral', sources: ['L111_4'], url: SOURCES_RNU.L111_4.url }),
  art({ article: 'L111-4, 2°', objet: "Exception : constructions et installations nécessaires à l'exploitation agricole, à des équipements collectifs, à la réalisation d'aires d'accueil ou de terrains de passage des gens du voyage, à la mise en valeur des ressources naturelles et à la réalisation d'opérations d'intérêt national, si elles ne sont pas incompatibles avec l'exercice d'une activité agricole, pastorale ou forestière sur le terrain (la méthanisation par des exploitants agricoles y est assimilée, aux conditions de l'article L311-1 du code rural).", texte_lu: 'integral', sources: ['L111_4'], url: SOURCES_RNU.L111_4.url }),
  art({ article: 'L111-4, 2° bis', objet: "Exception : constructions et installations nécessaires à la transformation, au conditionnement et à la commercialisation des produits agricoles, lorsqu'elles prolongent l'acte de production ; interdites en zone naturelle ; avis de la CDPENAF.", texte_lu: 'integral', sources: ['L111_4'], url: SOURCES_RNU.L111_4.url }),
  art({ article: 'L111-4, 3°', objet: 'Exception : constructions et installations incompatibles avec le voisinage des zones habitées, et extension mesurée des constructions et installations existantes.', texte_lu: 'integral', sources: ['L111_4'], url: SOURCES_RNU.L111_4.url }),
  art({ article: 'L111-4, 4°', objet: "Exception : constructions ou installations autorisées sur délibération motivée du conseil municipal, si l'intérêt de la commune le justifie (ex. éviter une diminution de la population), sans atteinte aux espaces naturels et aux paysages, à la salubrité et à la sécurité publiques, sans surcroît important de dépenses publiques et dans le respect de l'article L101-2.", texte_lu: 'integral', sources: ['L111_4'], url: SOURCES_RNU.L111_4.url }),
  art({ article: 'L111-5', objet: "Avis préalable de la CDPENAF pour les bâtiments nouveaux du 1°, la méthanisation et les projets des 2° et 3° qui réduisent des surfaces agricoles hors espaces urbanisés ; la délibération du 4° est soumise à un avis de la CDPENAF qui s'impose à la décision (réputé favorable sans réponse dans un délai d'un mois).", texte_lu: 'integral', sources: ['L111_5'], url: SOURCES_RNU.L111_5.url }),
];

/** Règles R111-2 à R111-27 (et R111-1, champ d'application). Objet renseigné SEULEMENT quand il a été lu. */
export const REGLES_R111: readonly ArticleRnu[] = [
  art({ article: 'R111-1', objet: "Le règlement national d'urbanisme est applicable aux constructions et aménagements (cité par la question écrite n° 6653) ; la liste des articles écartés dans les territoires dotés d'un PLU n'a pas été relue.", texte_lu: 'partiel', sources: ['AN_QE_6653'] }),
  art({ article: 'R111-2', objet: "Salubrité et sécurité publique : l'atteinte s'apprécie au regard de la probabilité du risque et de la gravité de ses conséquences (jurisprudence citée par le 120e Congrès des notaires ; texte de l'article non relu).", texte_lu: 'non_relu', sources: ['NOTAIRES_R111_2'], url: urlArticle('R111-2') }),
  ...['R111-3', 'R111-4', 'R111-5', 'R111-6', 'R111-7', 'R111-8', 'R111-9', 'R111-10', 'R111-11', 'R111-12', 'R111-13', 'R111-14', 'R111-15']
    .map((a) => art({ article: a, objet: null, texte_lu: 'non_relu', sources: [], url: urlArticle(a) })),
  art({
    article: 'R111-16', statut: 'formule_nationale', texte_lu: 'cite', sources: ['AN_QE_6653'], url: urlArticle('R111-16'),
    objet: "Bâtiment édifié en bordure d'une voie publique : la distance comptée horizontalement de tout point de l'immeuble au point le plus proche de l'alignement opposé doit être au moins égale à la différence d'altitude entre ces deux points ; une obligation de construire en retrait se substitue à l'alignement ; voies privées assimilées ; une implantation à l'alignement ou dans le prolongement des constructions existantes peut être imposée.",
    formule: "distance horizontale à l'alignement opposé ≥ différence d'altitude (aucune hauteur fixe : dépend de la largeur de la voie et du terrain)",
  }),
  art({
    article: 'R111-17', statut: 'chiffre_national', texte_lu: 'integral', sources: ['R111_17', 'AN_QE_6653'], url: SOURCES_RNU.R111_17.url,
    objet: "Sauf si le bâtiment jouxte la limite parcellaire, la distance comptée horizontalement de tout point du bâtiment au point le plus proche de la limite parcellaire doit être au moins égale à la moitié de la différence d'altitude entre ces deux points, sans pouvoir être inférieure à trois mètres.",
    formule: "distance à la limite ≥ ½ différence d'altitude, et ≥ 3 m (sauf construction en limite)",
    valeurs: [{ libelle: 'distance minimale aux limites séparatives (sauf bâtiment en limite)', valeur: 3, unite: 'm' }],
  }),
  ...['R111-18', 'R111-19', 'R111-20', 'R111-21', 'R111-22', 'R111-23', 'R111-24', 'R111-25', 'R111-26']
    .map((a) => art({ article: a, objet: null, texte_lu: 'non_relu', sources: [], url: urlArticle(a) })),
  art({ article: 'R111-27', objet: "Le projet peut être refusé ou assorti de prescriptions s'il porte, par ses caractéristiques et son aspect extérieur, une atteinte visible au caractère ou à l'intérêt des lieux avoisinants (analyse du Conseil d'État du 13/03/2020 ; texte intégral non relu).", texte_lu: 'partiel', sources: ['CE_427408'] }),
];

// ── Carte communale : secteur ────────────────────────────────────────────────────────────────────────────

export interface SecteurCarteCommunale { readonly libelle: string | null; readonly libelong: string | null; readonly typesect: string | null }

export type StatutSecteur =
  | 'ouvert_a_la_construction'          // TYPESECT 01
  | 'reserve_aux_activites'             // TYPESECT 02
  | 'non_ouvert_a_la_construction'      // TYPESECT 03 (sauf exceptions prévues par la loi)
  | 'hors_carte_communale'              // TYPESECT 99
  | 'plusieurs_secteurs'                // secteurs de types différents au même endroit
  | 'type_inconnu'                      // TYPESECT absent ou hors énumération
  | 'aucun_secteur_renvoye'             // couche interrogée, aucun objet (ou couche non collectée)
  | 'non_lu';                           // donnée non fournie

/** Énumération TYPESECT du standard CNIG des cartes communales (lue le 09/12/2026). */
export const TYPESECT_CNIG: Readonly<Record<string, { statut: StatutSecteur; libelle: string }>> = {
  '01': { statut: 'ouvert_a_la_construction', libelle: 'Secteur ouvert à la construction' },
  '02': { statut: 'reserve_aux_activites', libelle: 'Secteur réservé aux activités' },
  '03': { statut: 'non_ouvert_a_la_construction', libelle: 'Secteur non ouvert à la construction, sauf exceptions prévues par la loi' },
  '99': { statut: 'hors_carte_communale', libelle: 'Zone non couverte par la carte communale' },
};

export interface LectureSecteur {
  readonly statut: StatutSecteur;
  readonly secteurs: ReadonlyArray<SecteurCarteCommunale & { readonly libelle_typesect: string | null }>;
  readonly interrogation: 'point' | 'parcelle' | null;
  readonly explication: string;
  readonly sources: readonly string[];
}

export function lireSecteurCarteCommunale(secteurs: ReadonlyArray<SecteurCarteCommunale> | null | undefined, interrogation: 'point' | 'parcelle' | null = null): LectureSecteur {
  if (!Array.isArray(secteurs)) {
    return { statut: 'non_lu', secteurs: [], interrogation, sources: ['CNIG_CC'], explication: `Secteur de la carte communale non lu (couche « secteur-cc » du Géoportail de l'urbanisme non fournie) : constructible ou non, ${A_VERIFIER_EN_MAIRIE} (plan de la carte communale).` };
  }
  const lus = secteurs.map((s) => ({ ...s, libelle_typesect: s.typesect && TYPESECT_CNIG[s.typesect] ? TYPESECT_CNIG[s.typesect].libelle : null }));
  if (!lus.length) {
    return { statut: 'aucun_secteur_renvoye', secteurs: [], interrogation, sources: ['CNIG_CC'], explication: `Aucun secteur de carte communale renvoyé par le Géoportail de l'urbanisme${interrogation === 'point' ? ' au point interrogé' : ''} (ou couche non collectée) : constructible ou non, ${A_VERIFIER_EN_MAIRIE}.` };
  }
  const types = [...new Set(lus.map((s) => s.typesect ?? '?'))];
  const lieu = interrogation === 'point' ? ' au point interrogé (le reste de la parcelle peut relever d’un autre secteur)' : interrogation === 'parcelle' ? ' sur l’emprise de la parcelle' : '';
  const noms = lus.map((s) => `${s.libelle ?? 'secteur sans libellé'} (TYPESECT ${s.typesect ?? 'absent'}${s.libelle_typesect ? ` : ${s.libelle_typesect}` : ''})`).join(' ; ');
  if (types.length > 1) return { statut: 'plusieurs_secteurs', secteurs: lus, interrogation, sources: ['CNIG_CC'], explication: `Plusieurs secteurs de types différents${lieu} : ${noms}. Partie constructible : ${A_VERIFIER_EN_MAIRIE}.` };
  const t = TYPESECT_CNIG[types[0]];
  if (!t) return { statut: 'type_inconnu', secteurs: lus, interrogation, sources: ['CNIG_CC'], explication: `Secteur lu${lieu} : ${noms} ; type hors de l'énumération CNIG : ${A_VERIFIER_EN_MAIRIE}.` };
  const suite = t.statut === 'non_ouvert_a_la_construction'
    ? " Seules les exceptions prévues par la loi peuvent y être autorisées (selon la page « Les cartes communales » du ministère : travaux sur les constructions existantes ; constructions et installations nécessaires à des équipements collectifs, à l'exploitation agricole ou forestière, à la mise en valeur des ressources naturelles — article issu de la recodification de 2015 non relu sur Légifrance)."
    : t.statut === 'ouvert_a_la_construction' ? " La constructibilité limitée de l'article L111-3 ne vise que les communes SANS carte communale ; les règles du RNU (R111) s'appliquent au projet."
      : t.statut === 'reserve_aux_activites' ? ' Secteur réservé aux activités : un logement n’y est pas prévu par le zonage ; à confirmer en mairie.'
        : ' Partie hors carte communale : régime à confirmer en mairie.';
  return { statut: t.statut, secteurs: lus, interrogation, sources: ['CNIG_CC', 'COLLECTIVITES_CC', ...(t.statut === 'ouvert_a_la_construction' ? ['L111_3'] : [])], explication: `Secteur de la carte communale lu au Géoportail de l'urbanisme${lieu} : ${noms}.${suite}` };
}

// ── Synthèse ─────────────────────────────────────────────────────────────────────────────────────────────

export interface PointAVerifier { readonly sujet: string; readonly article: string; readonly raison: string }

export interface SyntheseRnu {
  readonly version: typeof VERSION_RNU;
  readonly regime: 'rnu' | 'carte_communale';
  readonly parcelle: { readonly idu: string | null; readonly commune: string | null };
  readonly date_consultation: string | null;
  readonly constructibilite: {
    readonly regle: string;
    readonly statut: 'limitee_aux_parties_urbanisees' | StatutSecteur;
    readonly explication: string;
    readonly secteur: LectureSecteur | null;
    readonly articles: readonly ArticleRnu[];
  };
  readonly regles_nationales: readonly ArticleRnu[];
  readonly hauteur: { readonly chiffree: false; readonly mention: string; readonly articles: readonly string[] };
  readonly emprise: { readonly chiffree: false; readonly mention: string; readonly articles: readonly string[] };
  /** Tout ce qui n'est pas chiffré, avec l'article : « non chiffré, à vérifier en mairie ». */
  readonly a_verifier_en_mairie: readonly PointAVerifier[];
  readonly sources: readonly SourceJuridique[];
  readonly limites: readonly string[];
  readonly mention: string;
}

export interface EntreeRnu {
  readonly regime: string | null | undefined;
  readonly idu?: string | null;
  readonly commune?: string | null;
  readonly date_consultation?: string | null;
  /** Secteurs de carte communale (couche secteur-cc du GPU) ; absent = non lu. */
  readonly secteurs_cc?: ReadonlyArray<SecteurCarteCommunale> | null;
  readonly interrogation_secteur?: 'point' | 'parcelle' | null;
}

export const MENTION_RNU =
  "Synthèse INDICATIVE des règles nationales d'urbanisme, établie automatiquement à partir des textes cités et datés. " +
  "Elle ne vaut ni certificat d'urbanisme ni instruction d'une autorisation : le service instructeur apprécie la " +
  "constructibilité et les règles non chiffrées ; un certificat d'urbanisme opérationnel peut être demandé.";

export function syntheseRnu(e: EntreeRnu): SyntheseRnu | null {
  if (e.regime !== 'rnu' && e.regime !== 'carte_communale') return null;
  const regime = e.regime;
  const aVerifier: PointAVerifier[] = [];
  let constructibilite: SyntheseRnu['constructibilite'];
  if (regime === 'rnu') {
    constructibilite = {
      regle: 'Constructibilité limitée aux parties urbanisées de la commune (art. L111-3), sauf exceptions (art. L111-4 ; avis de la CDPENAF : art. L111-5)',
      statut: 'limitee_aux_parties_urbanisees',
      explication: "Commune sans document d'urbanisme : une construction nouvelle n'est autorisable que si le terrain est dans une partie urbanisée de la commune, ou si le projet entre dans une exception de l'article L111-4. Les données publiques lues ne disent pas si la parcelle est en partie urbanisée : l'appréciation se fait au cas par cas (selon la doctrine notariale : bâti existant à proximité, desserte par les réseaux, contiguïté avec des parcelles bâties).",
      secteur: null,
      articles: CONSTRUCTIBILITE_LIMITEE,
    };
    aVerifier.push({ sujet: 'Terrain situé ou non dans une partie urbanisée de la commune', article: 'L111-3', raison: A_VERIFIER_EN_MAIRIE });
    aVerifier.push({ sujet: "Projet relevant d'une exception (constructions existantes, agricole, équipements, extension mesurée, délibération motivée)", article: 'L111-4 ; L111-5', raison: `${A_VERIFIER_EN_MAIRIE} (et avis de la CDPENAF selon le cas)` });
  } else {
    const secteur = lireSecteurCarteCommunale(e.secteurs_cc ?? null, e.interrogation_secteur ?? null);
    constructibilite = {
      regle: "Carte communale : secteurs où les constructions sont autorisées et secteurs où elles ne le sont pas (sauf exceptions) ; pas de règlement local, le RNU s'applique",
      statut: secteur.statut,
      explication: secteur.explication,
      secteur,
      articles: [],
    };
    if (secteur.statut !== 'ouvert_a_la_construction') {
      aVerifier.push({ sujet: 'Secteur de la carte communale (constructible ou non) sur toute la parcelle, et exceptions possibles', article: 'carte communale (plan de zonage)', raison: A_VERIFIER_EN_MAIRIE });
    } else if (secteur.interrogation !== 'parcelle') {
      aVerifier.push({ sujet: 'Secteur constructible sur toute l’emprise de la parcelle (lu au point seulement)', article: 'carte communale (plan de zonage)', raison: A_VERIFIER_EN_MAIRIE });
    }
  }
  for (const a of REGLES_R111) {
    if (a.statut === 'non_chiffre_a_verifier_en_mairie') aVerifier.push({ sujet: a.objet ? a.objet.split(/[:;(]/)[0].trim() : 'texte non relu par Mimmoza', article: a.article, raison: A_VERIFIER_EN_MAIRIE });
  }
  aVerifier.push({ sujet: 'Hauteur maximale (aucune valeur nationale)', article: 'R111-16 ; R111-17 ; R111-27', raison: A_VERIFIER_EN_MAIRIE });
  aVerifier.push({ sujet: "Emprise au sol maximale (aucun coefficient national)", article: 'RNU (aucun article lu ne la fixe)', raison: A_VERIFIER_EN_MAIRIE });
  aVerifier.push({ sujet: "Application de R111-16 : altitudes, alignement opposé, retrait ou alignement imposé", article: 'R111-16', raison: `${A_VERIFIER_EN_MAIRIE} (règle sans valeur fixe)` });
  const cles = new Set<string>([...constructibilite.articles, ...REGLES_R111].flatMap((a) => a.sources));
  for (const k of constructibilite.secteur?.sources ?? []) cles.add(k);
  if (regime === 'rnu') cles.add('NOTAIRES_2024');
  cles.add('SECTION_RNU');
  return {
    version: VERSION_RNU,
    regime,
    parcelle: { idu: e.idu ?? null, commune: e.commune ?? null },
    date_consultation: e.date_consultation ?? null,
    constructibilite,
    regles_nationales: REGLES_R111,
    hauteur: { chiffree: false, mention: `Le RNU ne fixe pas de hauteur maximale : ${A_VERIFIER_EN_MAIRIE}. Seules des règles de distance la bornent : R111-16 (distance à l'alignement opposé ≥ différence d'altitude) et R111-17 (distance aux limites ≥ moitié de la différence d'altitude, minimum 3 m, sauf construction en limite) ; l'insertion dans les lieux avoisinants (R111-27) peut aussi la limiter.`, articles: ['R111-16', 'R111-17', 'R111-27'] },
    emprise: { chiffree: false, mention: `Le RNU ne fixe pas d'emprise au sol maximale (aucun coefficient dans les articles lus) : ${A_VERIFIER_EN_MAIRIE}. Les distances de R111-16 et R111-17 réduisent la partie constructible du terrain sans la chiffrer.`, articles: ['R111-16', 'R111-17'] },
    a_verifier_en_mairie: aVerifier,
    sources: [...cles].map((k) => SOURCES_RNU[k]).filter(Boolean),
    limites: [
      "Légifrance refusait la lecture directe le 09/12/2026 : les articles ont été lus dans des copies conservées par l'outil de lecture (dates indiquées) ou dans des sources officielles qui les citent ; les modifications postérieures à ces copies ne sont pas vérifiées.",
      'Articles R111-3 à R111-15 et R111-18 à R111-26 : texte non relu ; leur objet n’est pas affiché pour ne rien inventer (lien Légifrance fourni).',
      regime === 'carte_communale'
        ? "Exceptions en secteur non constructible d'une carte communale : lues sur collectivites-locales.gouv.fr (ancienne numérotation L124-x) ; l'article recodifié n'a pas été relu sur Légifrance."
        : "La notion de « parties urbanisées » n'est définie par aucun chiffre : jurisprudence, appréciée par le service instructeur.",
    ],
    mention: MENTION_RNU,
  };
}

// ── Présentation ─────────────────────────────────────────────────────────────────────────────────────────

const LIB_TEXTE: Record<ArticleRnu['texte_lu'], string> = { integral: 'texte lu', cite: 'texte cité par une source officielle', partiel: 'extrait lu', non_relu: 'texte non relu' };
const cel = (s: string) => s.replace(/\|/g, '/').replace(/\s+/g, ' ').trim();
const dateFr = (iso: string | null) => (iso ? iso.slice(0, 10).split('-').reverse().join('/') : 'non datée');

/** Section Markdown « Règles nationales d'urbanisme » ; exportable avec la synthèse d'urbanisme. */
export function documentRnuMarkdown(s: SyntheseRnu): string {
  const l: string[] = [];
  l.push(`## Règles nationales d'urbanisme (${s.regime === 'rnu' ? 'commune au RNU' : 'carte communale + RNU'})`, '');
  l.push(`**Constructibilité.** ${s.constructibilite.regle}.`, '', s.constructibilite.explication, '');
  if (s.constructibilite.articles.length) {
    l.push('| Article | Contenu (lu) |', '|---|---|', ...s.constructibilite.articles.map((a) => `| ${a.article} | ${cel(a.objet ?? '—')} |`), '');
  }
  l.push('**Règles R111 (règlement national d’urbanisme) :**', '', '| Article | Objet | Valeur / formule | Lecture |', '|---|---|---|---|');
  for (const a of s.regles_nationales) {
    const v = a.statut === 'non_chiffre_a_verifier_en_mairie' ? A_VERIFIER_EN_MAIRIE : cel(a.formule ?? '');
    l.push(`| ${a.article} | ${cel(a.objet ?? 'texte non relu — voir Légifrance')} | ${v} | ${LIB_TEXTE[a.texte_lu]} |`);
  }
  l.push('', `**Hauteur.** ${s.hauteur.mention}`, '', `**Emprise au sol.** ${s.emprise.mention}`, '');
  l.push('**Non chiffré, à vérifier en mairie :**', '', ...s.a_verifier_en_mairie.map((p) => `- ${p.article} — ${p.sujet} : ${p.raison}`), '');
  l.push('**Sources (lues le 09/12/2026) :**', '', ...s.sources.map((x) => `- ${x.nom}${x.version ? ` — ${x.version}` : ''}${x.copie_du ? ` — copie du ${dateFr(x.copie_du)}` : ''} — ${x.url}`), '');
  l.push('**Limites :**', '', ...s.limites.map((x) => `- ${x}`), '', `_${s.mention}_`, '');
  return l.join('\n');
}
