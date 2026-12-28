// supabase/functions/_shared/permis/piecesPermis.ts — M10-M19-PERMIS-1 (18/12/2026)
// =============================================================================
// M19 « Pièces préparatoires au permis » — DOSSIER PRÉPARATOIRE (pas un dépôt). Module PUR : aucune base, aucun réseau,
// aucune horloge. Utilisé par mission-plans-v1 (fichier PDF) ; copilot-chat n'en reçoit que le résultat.
//
// Pour chaque pièce du formulaire de demande de permis de construire (Cerfa n° 13409, autres constructions que la
// maison individuelle) : ce que Mimmoza PRÉPARE (brouillon tiré des plans de principe M08, de l'urbanisme M03 et du
// contrôle PMR M10) et ce qui reste À FOURNIR par le demandeur ou son architecte. Mimmoza ne remplit JAMAIS le Cerfa au
// nom du client et ne dépose rien.
//
// Sources (articles cités par numéro, aucun texte long recopié) :
//   · service-public.gouv.fr, fiche F1986 « Permis de construire » ;
//   · code de l'urbanisme : R.431-2 a) (dispense d'architecte : personne physique construisant pour elle-même, au plus
//     150 m² de surface de plancher), R.431-7 a) (plan de situation) et b) (projet architectural), R.431-8 (notice),
//     R.431-9 (plan de masse), R.431-10 a) à d) (façades et toitures, coupe, insertion, photographies), R.431-14 (notice
//     complétée : abords de monument historique, site patrimonial remarquable, site classé — pas le site inscrit),
//     R.431-16 f) (attestation de l'étude préalable exigée par un PPR) et j) (attestation de prise en compte de la
//     réglementation environnementale — PC16-1), R.425-1 (accord de l'architecte des Bâtiments de France en abords),
//     R.425-30 (site inscrit : avis simple de l'ABF), R.423-24 (délai d'instruction majoré d'un mois en abords et en SPR),
//     R.423-31 (délai porté à huit mois en site classé), R.111-22 (surface de plancher) ;
//   · loi n° 77-2 du 3 janvier 1977 sur l'architecture, art. 3 (recours obligatoire) et 4 (dispenses) : personne morale
//     autre qu'une exploitation agricole → architecte toujours obligatoire.
//   Vérification des citations (sources, dates) : docs/mon-petit-promoteur/PMR-ARTICLES-1.md.
// =============================================================================

import { noteSurfaceMesuree, pctDuTerrain, type SurfaceReference } from '../urbanisme/surfaceTerrain.ts';

export const VERSION_PIECES_PERMIS = 'permis-preparatoire/1' as const;
export const MENTION_PERMIS = 'Dossier préparatoire — ce n’est pas une demande de permis : aucune pièce n’est déposée et aucun formulaire Cerfa n’est rempli au nom du demandeur.';
export const MENTION_ARCHITECTE_PERMIS = 'Le projet architectural et les pièces graphiques définitives sont établis par l’architecte : les brouillons Mimmoza (plans de principe, coupe de principe, notice pré-remplie) servent de point de départ, ils ne se déposent pas en l’état.';
export const SOURCES_PERMIS: readonly { readonly titre: string; readonly url: string }[] = [
  { titre: 'Service-public.gouv.fr — Permis de construire (F1986)', url: 'https://www.service-public.gouv.fr/particuliers/vosdroits/F1986' },
  { titre: 'Légifrance — Code de l’urbanisme, art. R.431-1 et suivants (contenu de la demande de permis de construire)', url: 'https://www.legifrance.gouv.fr/codes/id/LEGISCTA000006143424' },
];

/** État d'une servitude ou d'un risque relevé par M03 : constaté, à vérifier, non constaté, non vérifié. */
export type EtatSituation = 'constate' | 'a_verifier' | 'non_constate' | 'non_verifie';
export interface SituationsPermis {
  /** AC1 : abords de monument historique. */
  readonly abords_mh: EtatSituation;
  /** AC2 : site classé ou inscrit. */
  readonly site: EtatSituation;
  /** AC4 : site patrimonial remarquable. */
  readonly spr: EtatSituation;
  /** Plan de prévention du risque inondation (ou autre PPR naturel). */
  readonly ppr: EtatSituation;
}

export interface EntreePiecesPermis {
  readonly titre: string;
  readonly commune: string | null;
  readonly parcelles: readonly string[];
  readonly bilan: {
    readonly logements: number; readonly niveaux: number; readonly hauteur_egout_m: number | null; readonly emprise_m2: number | null;
    readonly emprise_pct: number | null; readonly surface_parcelle_m2: number | null; readonly sdp_approchee_m2: number | null;
    readonly shab_m2: number | null; readonly recul_min_mesure_m: number | null;
  };
  /**
   * Urbanisme de M03. TEXTES-PERMIS-1 : `hauteur_max_m` / `emprise_max_m2` sont les PLAFONDS CALCULÉS par l'enveloppe de
   * M03 (règles combinées : reculs, prospect…), pas des valeurs lues ; les valeurs LUES au règlement (article, page)
   * viennent à part dans `regle_hauteur` / `regle_emprise` (absentes : rien n'est dit « lu »). `*_limitante` : la règle
   * qui fixe le plafond, telle que M03 l'écrit (« Prospect sur limites séparatives « (H - 3) » avec 3 m de recul… »).
   */
  readonly urbanisme: {
    readonly zone: string | null; readonly hauteur_max_m: number | null; readonly emprise_max_m2: number | null;
    readonly regle_hauteur?: { readonly valeur_m: number; readonly mesure: string | null; readonly reference: string | null } | null;
    readonly regle_emprise?: { readonly pct: number; readonly m2: number | null; readonly reference: string | null } | null;
    readonly hauteur_limitante?: string | null; readonly emprise_limitante?: string | null;
  };
  readonly situations: SituationsPermis;
  /** Résumé de M10 (null : M10 non livré). */
  readonly pmr: { readonly conformes: number; readonly non_conformes: number; readonly non_controlables: number; readonly points_non_conformes: readonly string[] } | null;
  /** Perspective photoréaliste (M14) livrée dans la mission. */
  readonly perspective: boolean;
  /**
   * SURFACE-TERRAIN-1 (interrupteur COPILOT_SURFACE_TERRAIN_UNIQUE, lu par copilot-chat ; éteint : absent) : surface de
   * référence de la mission (celle de M03, contenance cadastrale). Présente : la ligne « Terrain » la donne, le % d'emprise
   * se calcule sur elle et la surface mesurée sur le contour (`bilan.surface_parcelle_m2`) n'est dite qu'une fois, en
   * note, si l'écart dépasse 2 %. Absente : notice identique à l'octet.
   */
  readonly surface_reference?: SurfaceReference | null;
}

export type StatutPiece = 'preparee' | 'a_fournir' | 'requise' | 'a_verifier' | 'sans_objet';
export const LIBELLE_STATUT_PIECE: Readonly<Record<StatutPiece, string>> = {
  preparee: 'brouillon préparé par Mimmoza', a_fournir: 'à fournir par vous / l’architecte', requise: 'requise ici — à fournir par vous / l’architecte',
  a_verifier: 'selon votre situation — à vérifier', sans_objet: 'sans objet d’après les relevés de Mimmoza (non exhaustifs)',
};

export interface PiecePermis {
  readonly code: string;
  readonly intitule: string;
  readonly article: string;
  readonly statut: StatutPiece;
  /** Ce que Mimmoza a préparé (brouillon), ou null. */
  readonly prepare: string | null;
  /** Ce qui reste à fournir / compléter. */
  readonly a_faire: string;
}

export interface LigneNotice { readonly libelle: string; readonly valeur: string; readonly source: string }

export interface DossierPermis {
  readonly version: typeof VERSION_PIECES_PERMIS;
  readonly titre: string;
  readonly pieces: readonly PiecePermis[];
  readonly notice: readonly LigneNotice[];
  readonly architecte: { readonly obligatoire: boolean; readonly texte: string };
  /** Points à signaler en tête (avis de l'ABF, PPR, non-conformités PMR…). */
  readonly alertes: readonly string[];
  readonly mentions: readonly string[];
  readonly sources: readonly { readonly titre: string; readonly url: string }[];
}

const m2 = (v: number) => `${String(Math.round(v)).replace(/\B(?=(\d{3})+(?!\d))/g, ' ')} m²`;
const fr = (v: number, d = 1) => v.toFixed(d).replace('.', ',').replace(/,0+$/, '');
const niveauTexte = (n: number) => (n <= 1 ? 'RDC' : `R+${n - 1}`);
const present = (e: EtatSituation) => e === 'constate' || e === 'a_verifier';
const SEUIL_ARCHITECTE_M2 = 150;
const minusculeInitiale = (t: string) => t.charAt(0).toLowerCase() + t.slice(1);

/**
 * TEXTES-PERMIS-1 — « règle lue au PLU : … ; plafond calculé par Mimmoza … : … » (emprise ou hauteur). Le mot « lu »
 * n'est écrit que pour une valeur lue (article, page) ; le plafond calculé est toujours dit « calculé ». Pure.
 */
function maximaUrbanisme(u: EntreePiecesPermis['urbanisme'], quoi: 'emprise' | 'hauteur'): string {
  const ref = (r: string | null) => (r ? ` (${r})` : '');
  let lu: string | null = null, luValeur: number | null = null;
  if (quoi === 'emprise' && u.regle_emprise) {
    const r = u.regle_emprise;
    lu = `${fr(r.pct)} % du terrain${r.m2 !== null ? `, soit ${m2(r.m2)}` : ''}${ref(r.reference)}`;
    luValeur = r.m2 !== null ? Math.round(r.m2) : null;
  }
  if (quoi === 'hauteur' && u.regle_hauteur) {
    const r = u.regle_hauteur;
    lu = `${fr(r.valeur_m, 2)} m${r.mesure ? ` (${r.mesure})` : ''}${ref(r.reference)}`;
    luValeur = r.valeur_m;
  }
  const plafond = quoi === 'emprise' ? u.emprise_max_m2 : u.hauteur_max_m;
  const limitante = (quoi === 'emprise' ? u.emprise_limitante : u.hauteur_limitante) ?? null;
  const plafondTexte = plafond === null ? null : quoi === 'emprise' ? m2(plafond) : `${fr(plafond, 2)} m`;
  if (lu === null) {
    if (plafondTexte === null) return ` ; maximum du PLU non lu`;
    return ` ; plafond calculé par Mimmoza : ${plafondTexte}${limitante ? ` — ${minusculeInitiale(limitante)}` : ' (synthèse d’urbanisme, règles combinées)'} ; valeur calculée, ce n’est pas la règle écrite du PLU`;
  }
  if (plafondTexte === null) return ` ; règle lue au PLU : ${lu} ; plafond non calculé par Mimmoza`;
  const egal = luValeur !== null && (quoi === 'emprise' ? Math.round(plafond!) === luValeur : Math.abs(plafond! - luValeur) < 0.005);
  if (egal) return ` ; règle lue au PLU : ${lu} — c’est aussi le plafond retenu par Mimmoza`;
  return ` ; règle lue au PLU : ${lu} ; plafond calculé par Mimmoza : ${plafondTexte}${limitante ? ` — ${minusculeInitiale(limitante)}` : ' (règles combinées : reculs, prospect…)'}`;
}

/** Dossier préparatoire (pur). */
export function preparerPiecesPermis(e: EntreePiecesPermis): DossierPermis {
  const b = e.bilan, u = e.urbanisme, s = e.situations;
  const secteurProtege = present(s.abords_mh) || present(s.site) || present(s.spr);
  const etat = (x: EtatSituation) => (x === 'constate' ? 'relevé' : x === 'a_verifier' ? 'à vérifier' : x === 'non_constate' ? 'non relevé' : 'non vérifié');

  // Recours à l'architecte (R.431-2 ; loi n° 77-2, art. 3 et 4).
  const sdp = b.sdp_approchee_m2;
  const auDela = sdp !== null && sdp > SEUIL_ARCHITECTE_M2;
  const architecte = {
    obligatoire: auDela,
    texte: `${auDela ? `Recours à l’architecte OBLIGATOIRE : surface de plancher approchée ${m2(sdp!)}, au-delà de ${SEUIL_ARCHITECTE_M2} m² (code de l’urbanisme, art. R.431-2).` : sdp !== null ? `Surface de plancher approchée ${m2(sdp)} : sous le seuil de ${SEUIL_ARCHITECTE_M2} m² (art. R.431-2), l’architecte n’est facultatif que pour une personne physique qui construit pour elle-même.` : `Surface de plancher non mesurée : le seuil de ${SEUIL_ARCHITECTE_M2} m² (art. R.431-2) n’est pas vérifiable.`} Pour une personne morale (société de promotion, SCI… ; seules les exploitations agricoles y échappent), le recours à l’architecte est TOUJOURS obligatoire (loi n° 77-2 du 3 janvier 1977, art. 3 et 4).`,
  };

  // Notice (PC4) pré-remplie.
  // SURFACE-TERRAIN-1 : avec une surface de référence, UNE surface du terrain (celle de M03) ; sans : lignes d'avant.
  const ref = e.surface_reference ?? null;
  const designation = `${e.parcelles.length > 1 ? `unité foncière de ${e.parcelles.length} parcelles` : 'parcelle'} ${e.parcelles.join(', ')}${e.commune ? ` à ${e.commune}` : ''}`;
  const noteMesure = ref ? noteSurfaceMesuree(ref, b.surface_parcelle_m2) : null;
  const ligneTerrain: LigneNotice = ref
    ? { libelle: 'Terrain', valeur: `${designation} — ${m2(ref.m2)} (${ref.source}), surface de référence de toute la mission${noteMesure ? ` ; ${noteMesure}` : ''}`, source: 'M01 / M03 (cadastre)' }
    : { libelle: 'Terrain', valeur: `${designation}${b.surface_parcelle_m2 ? ` — ${m2(b.surface_parcelle_m2)} mesurés sur le contour cadastral` : ''}`, source: 'M01 / cadastre' };
  const empriseTexte = b.emprise_m2 === null ? 'non mesurée'
    : ref ? `${m2(b.emprise_m2)} (${fr(pctDuTerrain(b.emprise_m2, ref.m2))} % des ${m2(ref.m2)} du terrain)`
    : `${m2(b.emprise_m2)}${b.emprise_pct !== null ? ` (${fr(b.emprise_pct)} % du terrain)` : ''}`;
  const notice: LigneNotice[] = [
    ligneTerrain,
    { libelle: 'Zonage du PLU', valeur: u.zone ? `zone ${u.zone}` : 'non lu par Mimmoza — à compléter', source: 'M03 (lecture du PLU)' },
    { libelle: 'Programme', valeur: `${b.logements} logement(s), ${niveauTexte(b.niveaux)}${b.shab_m2 ? `, ${m2(b.shab_m2)} habitables` : ''}${sdp !== null ? `, surface de plancher approchée ${m2(sdp)} (à recalculer selon l’art. R.111-22)` : ''}`, source: 'M08 (plans de principe)' },
    { libelle: 'Emprise au sol', valeur: `${empriseTexte}${maximaUrbanisme(u, 'emprise')}`, source: 'M08 / M03' },
    { libelle: 'Hauteur', valeur: `${niveauTexte(b.niveaux)}${b.hauteur_egout_m !== null ? `, environ ${fr(b.hauteur_egout_m, 2)} m à l’égout (hauteur d’étage de référence)` : ''}${maximaUrbanisme(u, 'hauteur')}`, source: 'M08 / M03' },
    { libelle: 'Implantation', valeur: b.recul_min_mesure_m !== null ? `recul de ${fr(b.recul_min_mesure_m, 2)} m au plus près des limites (mesuré sur le plan de masse)` : 'recul non mesuré', source: 'M08 (plan de masse)' },
    { libelle: 'Stationnement', valeur: 'règle du PLU non reprise par Mimmoza : nombre de places, dont au moins 5 % de places adaptées (arrêté du 24 décembre 2015, art. 3), à préciser par l’architecte', source: 'à compléter' },
    { libelle: 'Servitudes et risques relevés', valeur: [
      `abords de monument historique (AC1) : ${etat(s.abords_mh)}`, `site classé ou inscrit (AC2) : ${etat(s.site)}`, `site patrimonial remarquable (AC4) : ${etat(s.spr)}`, `plan de prévention des risques (PPR / PPRI) : ${etat(s.ppr)}`,
    ].join(' ; '), source: 'M03 (Géoportail de l’urbanisme, Géorisques) — relevé non exhaustif' },
    { libelle: 'Accessibilité', valeur: e.pmr ? `contrôle indicatif M10 : ${e.pmr.conformes} point(s) conforme(s), ${e.pmr.non_conformes} non conforme(s), ${e.pmr.non_controlables} non contrôlable(s) sur plan de principe` : 'contrôle PMR (M10) non livré', source: 'M10' },
    { libelle: 'À rédiger par l’architecte', valeur: `état initial du terrain et de ses abords, parti d’insertion, matériaux et couleurs, traitement des accès, des clôtures et des espaces libres${secteurProtege ? ' ; en abords de monument historique, en site patrimonial remarquable ou en site classé, matériaux et modalités d’exécution des travaux (art. R.431-14)' : ''}`, source: 'art. R.431-8' },
  ];

  const pieces: PiecePermis[] = [
    { code: 'PC1', intitule: 'Plan de situation du terrain', article: 'R.431-7 a)', statut: 'a_fournir', prepare: `références cadastrales : ${e.parcelles.join(', ')}`, a_faire: 'extrait de carte ou de plan situant le terrain dans la commune (échelle et orientation indiquées)' },
    { code: 'PC2', intitule: 'Plan de masse', article: 'R.431-9', statut: 'preparee', prepare: 'plan de masse de principe au 1/500 (contour du terrain, emprise, recul mesuré, nord) — planche du dossier M08, reprise dans ce dossier', a_faire: 'cotes en trois dimensions, raccordements aux réseaux, accès et stationnement, plantations, constructions à démolir ou conserver' },
    { code: 'PC3', intitule: 'Plan en coupe du terrain et de la construction', article: 'R.431-10 b)', statut: 'preparee', prepare: `coupe de principe : ${niveauTexte(b.niveaux)}, hauteur à l’égout${u.hauteur_max_m !== null ? ' et hauteur maximale retenue' : ''} — dans ce dossier`, a_faire: 'profil du terrain naturel et du terrain fini, implantation altimétrique réelle, toiture' },
    { code: 'PC4', intitule: 'Notice décrivant le terrain et présentant le projet', article: 'R.431-8', statut: 'preparee', prepare: 'notice pré-remplie (zonage, programme, emprise, hauteur, implantation, servitudes relevées, accessibilité) — dans ce dossier', a_faire: 'parties à rédiger par l’architecte (état initial, insertion, matériaux, accès, espaces libres)' },
    { code: 'PC5', intitule: 'Plans des façades et des toitures', article: 'R.431-10 a)', statut: 'a_fournir', prepare: null, a_faire: 'façades et toitures dessinées par l’architecte (les plans de principe n’en comportent pas)' },
    { code: 'PC6', intitule: 'Document graphique d’insertion', article: 'R.431-10 c)', statut: 'a_fournir', prepare: e.perspective ? 'la perspective photoréaliste de la mission (M14) peut servir de base' : null, a_faire: 'insertion du projet dans son environnement (photomontage depuis l’espace public)' },
    { code: 'PC7', intitule: 'Photographie de l’environnement proche', article: 'R.431-10 d)', statut: 'a_fournir', prepare: null, a_faire: 'photographie situant le terrain dans son environnement proche, points de prise de vue reportés sur le plan de situation et le plan de masse' },
    { code: 'PC8', intitule: 'Photographie de l’environnement lointain', article: 'R.431-10 d)', statut: 'a_fournir', prepare: null, a_faire: 'photographie situant le terrain dans le paysage lointain' },
    { code: 'PC16-1', intitule: 'Attestation de prise en compte de la réglementation environnementale (RE2020)', article: 'R.431-16 j)', statut: 'requise', prepare: null, a_faire: 'attestation établie à partir de l’étude thermique et environnementale du bureau d’études' },
    { code: 'Étude PPR', intitule: 'Attestation de réalisation de l’étude préalable exigée par un plan de prévention des risques', article: 'R.431-16 f)', statut: present(s.ppr) ? 'a_verifier' : s.ppr === 'non_constate' ? 'sans_objet' : 'a_verifier',
      prepare: null, a_faire: present(s.ppr) ? 'PPR relevé sur le terrain : si son règlement exige une étude préalable, attestation de l’architecte ou d’un expert certifiant qu’elle a été réalisée et que le projet en tient compte' : 'à confirmer sur la carte réglementaire du PPR de la commune' },
    { code: 'Secteur protégé', intitule: 'Abords de monument historique, site classé ou inscrit, site patrimonial remarquable', article: 'R.425-1, R.425-30, R.431-14', statut: secteurProtege ? 'requise' : s.abords_mh === 'non_verifie' && s.site === 'non_verifie' ? 'a_verifier' : 'sans_objet',
      prepare: secteurProtege ? `servitudes relevées : ${[present(s.abords_mh) ? 'AC1 (abords de monument historique)' : '', present(s.site) ? 'AC2 (site)' : '', present(s.spr) ? 'AC4 (site patrimonial remarquable)' : ''].filter(Boolean).join(', ')}` : null,
      a_faire: secteurProtege ? 'avis de l’architecte des Bâtiments de France (accord en abords et en site patrimonial remarquable, avis simple en site inscrit) ; en site classé, autorisation spéciale au titre du code de l’environnement (art. L.341-10) ; notice complétée (matériaux, modalités d’exécution) ; délai d’instruction majoré d’un mois en abords et en site patrimonial remarquable (art. R.423-24), porté à huit mois en site classé (art. R.423-31) — rencontrer l’UDAP avant le dépôt' : 'aucune servitude patrimoniale relevée (relevé non exhaustif)' },
    { code: 'Accessibilité', intitule: 'Accessibilité des logements', article: 'arrêté du 24 décembre 2015', statut: 'a_verifier',
      prepare: e.pmr ? 'contrôle indicatif des plans de principe (M10), joint à ce dossier' : null,
      a_faire: 'aucune notice d’accessibilité n’est demandée au dépôt pour des logements (les pièces PC39 / PC40 concernent les établissements recevant du public) ; une attestation de respect des règles d’accessibilité, établie par un contrôleur technique ou un architecte, est exigée à l’achèvement des travaux' },
  ];

  const alertes: string[] = [];
  if (secteurProtege) alertes.push(`Secteur protégé relevé (${[present(s.abords_mh) ? 'abords de monument historique — AC1' : '', present(s.site) ? 'site — AC2' : '', present(s.spr) ? 'site patrimonial remarquable — AC4' : ''].filter(Boolean).join(', ')}) : le permis sera soumis à l’avis de l’architecte des Bâtiments de France ; prévoir un échange avec l’UDAP avant le dépôt et un délai d’instruction majoré.`);
  if (present(s.ppr)) alertes.push('Plan de prévention des risques relevé sur le terrain : le règlement de sa zone (rouge, bleue…) peut interdire ou conditionner la construction et exiger une étude préalable (art. R.431-16 f) — à lire avant toute esquisse définitive.');
  if (e.pmr && e.pmr.non_conformes > 0) alertes.push(`Contrôle PMR indicatif : ${e.pmr.non_conformes} point(s) non conforme(s) sur les plans de principe (${e.pmr.points_non_conformes.slice(0, 4).join(' ; ')}) — à corriger par l’architecte.`);
  // TEXTES-PERMIS-1 : le recours à l'architecte n'est plus répété ici (une seule occurrence complète : `architecte.texte`,
  // mise en évidence par l'appelant quand il est obligatoire).

  return {
    version: VERSION_PIECES_PERMIS, titre: e.titre.slice(0, 160), pieces, notice, architecte, alertes,
    mentions: [MENTION_PERMIS, MENTION_ARCHITECTE_PERMIS], sources: SOURCES_PERMIS,
  };
}
