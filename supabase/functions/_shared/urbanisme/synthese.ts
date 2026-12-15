// supabase/functions/_shared/urbanisme/synthese.ts
// =============================================================
// URBA-1 / URBA-2 — SYNTHÈSE D'URBANISME d'une parcelle : document applicable, règles extraites (article, page, document,
// lien), contraintes graphiques, SUP et risques (source, dates), enveloppe indicative et règles limitantes, points
// non résolus, statut global et document exportable (Markdown → PDF / Word par les exports du chat).
// URBA-2 : valeur des règles graphiques (graphiques.ts), OAP applicables (oap.ts), versions et procédures publiées
// (procedures.ts), façade sur rue et largeur de voie (voirie.ts), bandes et hauteur relative à la voie (gabarit.ts),
// enveloppe structurée pour le Studio (versStudio.ts). Tous FACULTATIFS : sans `complements`, sortie d'URBA-1 + champs vides.
// Module PUR : entrées = sorties des outils existants ; aucune E/S, horloge injectée.
//
// RÈGLE D'HONNÊTETÉ : le statut global n'est JAMAIS « conforme ». Il vaut « indicatif » (tout est lu et résolu),
// « a_verifier_professionnel » (au moins un point ouvert) ou « insuffisant » (RNU, carte communale, règlement non lu,
// scanné, illisible). Le texte produit ne déclare jamais un projet conforme.
// =============================================================

import { documentDepuisSources, indicesProcedure, regimeDe, type DocumentUrbanisme, type Regime } from './document.ts';
import { extraireRegles, LIB_STATUT_MIXITE, mixiteLisible, pagesDepuisTexte, type NonResolue, type RegleExtraite, type RegleMixiteLue } from './regles.ts';
import { ficheRisques, type LigneRisque, type SortieOutil } from './risques.ts';
import { calculerEnveloppe, type Enveloppe, type Geometrie } from './enveloppe.ts';
import { lirePrescriptions, natureDePrescription as natureGraphique, piecesGraphiques, valeursPourCalcul, type ContrainteGraphique } from './graphiques.ts';
import { lireProcedures, type ProceduresDocument } from './procedures.ts';
import { oapApplicables, type OapApplicable } from './oap.ts';
import { extraireGabarit, type Gabarit } from './gabarit.ts';
import { identifierVoirie, type Voirie } from './voirie.ts';
import { enveloppeEchange, type EnveloppeEchange } from './versStudio.ts';
import { chiffresUrbanisme, type ChiffresUrbanisme } from './chiffres.ts';
import { alertesPerimetreAttente, alertesPourGabarit, alerteTerrainBati, niveauxDepuisGraphiques, type AlerteUrbanisme } from './ruptures.ts';
import { documentRnuMarkdown, syntheseRnu, type SecteurCarteCommunale, type SyntheseRnu } from './rnu.ts';
import { interrogationDuZonage } from './secteurCc.ts';
import { couper } from '../texte/client.ts';

export type { ContrainteGraphique } from './graphiques.ts';
export const VERSION_SYNTHESE = 'urba-2' as const;
export type StatutGlobal = 'indicatif' | 'a_verifier_professionnel' | 'insuffisant';

export const MENTION_LEGALE =
  "Synthèse INDICATIVE établie automatiquement par Mimmoza à partir de sources publiques, à la date indiquée. Elle ne vaut " +
  "ni certificat d'urbanisme, ni instruction d'une autorisation, ni avis de conformité : un professionnel (architecte, " +
  "géomètre, juriste en urbanisme) et le service instructeur de la commune font foi.";

export interface SyntheseUrbanisme {
  version: typeof VERSION_SYNTHESE;
  date_consultation: string;
  parcelle: { idu: string | null; commune: string | null; code_insee: string | null; surface_m2: number | null; lat: number | null; lon: number | null };
  zone: { code: string | null; libelle: string | null; type: string | null };
  document: DocumentUrbanisme;
  regime: Regime;
  lecture_reglement: { statut: string; message: string | null; pages_lues: number[]; fin_non_lue: boolean };
  procedure: { suspecte: boolean; motifs: string[] };
  statut_global: StatutGlobal;
  message_statut: string;
  regles: RegleExtraite[];
  contraintes_graphiques: ContrainteGraphique[];
  risques: LigneRisque[];
  enveloppe: Enveloppe | null;
  non_resolues: NonResolue[];
  sources: Array<{ nom: string; date: string | null; url: string | null }>;
  mention: string;
  /** URBA-2 — versions et procédures publiées au Géoportail de l'urbanisme. */
  procedures: ProceduresDocument;
  /** URBA-2 — OAP applicables (contenu cité, ou titre et lien). */
  oap: OapApplicable[];
  /** URBA-2 — façade sur rue et largeur de voie (BD TOPO, cadastre). */
  voirie: Voirie;
  /** URBA-2 — bandes de constructibilité et hauteur relative à la voie, lues dans le règlement. */
  gabarit: Gabarit | null;
  /** URBA-2 — enveloppe structurée destinée au Studio (contrat mimmoza-projet-v2, champ facultatif `enveloppe`). */
  enveloppe_studio: EnveloppeEchange | null;
  /** URBA-CHIFFRES-1 — valeurs chiffrées LUES (hauteur et sa référence, niveaux, emprise, reculs, COS, pleine terre), chacune
   *  avec article, page et extrait ; les valeurs non lues sont absentes, avec la raison (chiffres.ts). Facultatif. */
  chiffres?: ChiffresUrbanisme;
  /** URBA-RUPTURES-1 (interrupteur COPILOT_URBA_RUPTURES, éteint : champ absent) : terrain déjà bâti, périmètre d'attente. */
  alertes?: AlerteUrbanisme[];
  /** URBA-RNU-1 — règles nationales (RNU, carte communale) : présent SEULEMENT si l'entrée porte urbaRnu = true (interrupteur
   *  COPILOT_URBA_RNU, éteint par défaut) et que le régime est « rnu » ou « carte_communale » (rnu.ts). */
  rnu?: SyntheseRnu;
  /** MIXITE-LLS-1 — règle de mixité sociale lue (part, assiette, seuil, arrondi, catégories, article, page, extrait) :
   *  présent SEULEMENT si l'entrée porte urbaMixite = true (interrupteur COPILOT_URBA_MIXITE, éteint par défaut). */
  mixite?: RegleMixiteLue;
}

/** URBA-2 — données complémentaires (réponses brutes des sources publiques), toutes facultatives. */
export interface ComplementsUrbanisme {
  /** /api/document?partition=… du Géoportail de l'urbanisme (historique des versions). */
  documents_partition?: unknown;
  /** /api/document/<id>/details du document en vigueur (pièces écrites et graphiques, procédure). */
  details_document?: unknown;
  /** Tronçons de route BD TOPO autour de la parcelle (FeatureCollection). */
  troncons?: unknown;
  /** Parcelles cadastrales voisines (FeatureCollection API Carto). */
  parcelles_voisines?: unknown;
  /** Texte des pièces OAP lues : pages[i] = page i + 1. */
  oap_textes?: ReadonlyArray<{ nom: string; pages: readonly string[] }>;
  /** Géorisques « resultats_rapport_risque » au point. */
  rapport_georisques?: unknown;
  /** URBA-RUPTURES-1 — bâtiments BD TOPO autour de la parcelle (WFS, Lambert-93), lus seulement interrupteur allumé. */
  batiments_bdtopo?: unknown;
}

export interface EntreeSynthese {
  dateConsultation: string;
  point: { lat: number | null; lon: number | null; idu: string | null };
  zonage?: SortieOutil | null;
  prescriptions?: SortieOutil | null;
  /** Réponse brute de plu-reglement-v1 (action gpu) ; null si non interrogé. */
  reglement?: Record<string, unknown> | null;
  servitudes?: SortieOutil | null;
  risques?: SortieOutil | null;
  ppr?: SortieOutil | null;
  monuments?: SortieOutil | null;
  parcelle?: { surface_m2: number | null; geometrie: Geometrie | null } | null;
  /** Zone désignée par l'utilisateur quand elle diffère de celle du point (sous-secteur connu de lui). */
  zoneUtilisateur?: string | null;
  /** URBA-2 — compléments (facultatifs). */
  complements?: ComplementsUrbanisme | null;
  /**
   * PARCOURS-INTEGRATION-2 — interrupteur COPILOT_URBA_CHIFFRES (lu par plu-reglement-v1, ÉTEINT par défaut) : lecture
   * de « H ≤ 9 m » / « Hmax = 9 m » par regles.ts et plafonds d'emprise arrondis au m² inférieur. Absent : inchangé.
   */
  urbaChiffres?: boolean;
  /**
   * URBA-RUPTURES-1 — interrupteur COPILOT_URBA_RUPTURES (lu par plu-reglement-v1, ÉTEINT par défaut) : retrait sur
   * limites ambigu non appliqué « par prudence » (enveloppe.ts), terrain déjà bâti et périmètre d'attente signalés,
   * niveaux « R+n » d'une prescription graphique chiffrés, PM1 recoupée avec l'information GPU « PPR Inondation ».
   * Absent : inchangé.
   */
  urbaRuptures?: boolean;
  /** URBA-RNU-1 — interrupteur COPILOT_URBA_RNU (ÉTEINT par défaut) : joint `rnu` (rnu.ts) aux synthèses RNU / carte communale. Absent : inchangé. */
  urbaRnu?: boolean;
  /**
   * FAISA-URBA-1 — interrupteur COPILOT_URBA_LECTURE_ELARGIE (lu par plu-reglement-v1, ÉTEINT par défaut) : regles.ts lit
   * aussi le CES écrit en fraction et les places « de stationnement » par logement / par tranche de SDP. Absent : inchangé.
   */
  urbaLectureElargie?: boolean;
  /** MIXITE-LLS-1 — interrupteur COPILOT_URBA_MIXITE (lu par plu-reglement-v1, ÉTEINT par défaut) : regles.ts lit la règle de
   *  mixité sociale (`mixite`) et ses points non résolus ; prescriptions graphiques de mixité rattachées. Absent : inchangé. */
  urbaMixite?: boolean;
  /** LIVRABLES-UX-1 — interrupteur COPILOT_MIXITE_ENTRE_PAGES (lu par plu-reglement-v1, ÉTEINT par défaut) : phrase de mixité
   *  coupée par un saut de page recollée (regles.ts, `mixiteEntrePages`). Sans effet sans `urbaMixite`. Absent : inchangé. */
  urbaMixiteEntrePages?: boolean;
  /** MENAGE-2 — interrupteur COPILOT_STATIONNEMENT_LLS (lu par plu-reglement-v1, ÉTEINT par défaut) : la règle de stationnement
   *  porte ses compléments lus (logements sociaux, visiteurs, une place pour N m² de SDP). Absent : inchangé. */
  urbaStationnementLls?: boolean;
}

const obj = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' && !Array.isArray(v) ? v as Record<string, unknown> : {});
const txt = (v: unknown): string | null => (typeof v === 'string' && v.trim() ? v.trim() : null);

/** Nature d'une prescription graphique, lue dans son LIBELLÉ officiel (les codes CNIG restent bruts). URBA-2 : graphiques.ts. */
export function natureDePrescription(libelle: string): string {
  return natureGraphique(libelle);
}

export function construireSynthese(e: EntreeSynthese): SyntheseUrbanisme {
  const zd = obj(e.zonage?.data);
  const zones = Array.isArray(zd.zones) ? (zd.zones as Record<string, unknown>[]) : [];
  const zp = obj(zd.zone_principale);
  const commune = obj(zd.commune);
  const r = e.reglement ?? null;
  const pret = r?.statut === 'pret' && typeof r.texte === 'string';
  const document = documentDepuisSources({ reglement: r, zonage: zd, lat: e.point.lat, lon: e.point.lon });
  const regime = regimeDe(document.type);
  const zoneCode = txt(e.zoneUtilisateur) ?? txt(r?.zone_complete) ?? txt(r?.zone) ?? txt(zp.zone) ?? txt(zones[0]?.zone);
  const nonResolues: NonResolue[] = [];

  // ── Règles ──
  let regles: RegleExtraite[] = [];
  let pagesLues: number[] = [];
  let gabarit: Gabarit | null = null;
  let mixite: RegleMixiteLue | null = null;
  const cx = e.complements ?? {};
  if (pret && regime !== 'rnu' && regime !== 'carte_communale') {
    const indices = Array.isArray(r!.decoupage_zone) ? (r!.decoupage_zone as Array<Record<string, unknown>>).map((x) => ({
      famille: String(x.famille) as 'voies' | 'limites' | 'emprise' | 'hauteur', indice: String(x.indice), pages: Array.isArray(x.pages) ? (x.pages as unknown[]).map(Number) : [],
    })) : null;
    const ex = extraireRegles({ pages: pagesDepuisTexte(r!.texte as string), zone: zoneCode, indices, document: { libelle: `${document.libelle_type}${document.territoire ? ` — ${document.territoire}` : ''}${document.date_approbation ? `, approuvé le ${document.date_approbation.split('-').reverse().join('/')}` : ''}${document.fichier_reglement ? ` (${document.fichier_reglement})` : ''}`, url: document.url_reglement }, ...(e.urbaChiffres === true ? { lectureSymboles: true } : {}), ...(e.urbaLectureElargie === true ? { lectureElargie: true } : {}), ...(e.urbaMixite === true ? { lectureMixite: true } : {}), ...(e.urbaMixite === true && e.urbaMixiteEntrePages === true ? { mixiteEntrePages: true } : {}), ...(e.urbaStationnementLls === true ? { lectureStationnementLls: true } : {}) });
    regles = ex.regles; mixite = ex.mixite ?? null; pagesLues = ex.pages_lues; nonResolues.push(...ex.non_resolues);
    // URBA-2 : bandes de constructibilité et hauteur relative à la voie (mêmes pages, même document).
    gabarit = extraireGabarit({ pages: pagesDepuisTexte(r!.texte as string), document: { libelle: document.libelle_type, url: document.url_reglement }, pagesThematiques: (indices ?? []).flatMap((x) => x.pages) });
    if (r!.tronque === true) nonResolues.push({ sujet: 'Fin du chapitre de zone', raison: 'non lue (budget de lecture atteint) : des règles peuvent manquer', page: null, article: null, extrait: null });
    for (const piece of Array.isArray(r!.autres_pieces_reglement) ? (r!.autres_pieces_reglement as unknown[]).slice(0, 6) : []) {
      nonResolues.push({ sujet: `Pièce du règlement non lue : ${String(piece)}`, raison: 'peut contenir des règles applicables (règlement graphique, annexes, OAP)', page: null, article: null, extrait: null });
    }
  } else if (regime === 'rnu') {
    nonResolues.push({ sujet: 'Règlement local', raison: "commune au Règlement national d'urbanisme : aucune règle locale chiffrée ; constructibilité limitée aux parties actuellement urbanisées (principe), appréciée au cas par cas", page: null, article: null, extrait: null });
  } else if (regime === 'carte_communale') {
    nonResolues.push({ sujet: 'Règlement local', raison: "carte communale : elle délimite les secteurs constructibles mais n'a pas de règlement ; les règles du RNU s'appliquent", page: null, article: null, extrait: null });
  } else {
    nonResolues.push({ sujet: 'Règlement écrit', raison: r ? `non lu : ${txt(r.message) ?? String(r.statut ?? 'statut inconnu')}` : 'non interrogé', page: null, article: null, extrait: null });
  }

  // ── Contraintes graphiques (prescriptions du GPU) ──
  const pd = obj(e.prescriptions?.data);
  const prescriptions = Array.isArray(pd.prescriptions) ? (pd.prescriptions as Record<string, unknown>[]) : [];
  const informations = Array.isArray(pd.informations) ? (pd.informations as Record<string, unknown>[]) : [];
  const plans = piecesGraphiques(cx.details_document);
  const graphiques: ContrainteGraphique[] = lirePrescriptions(prescriptions.slice(0, 30), plans);
  for (const g of graphiques) {
    nonResolues.push({ sujet: `${g.nature} : ${g.libelle}`, raison: g.statut === 'valeur_lue' ? `valeur lue dans les attributs du GPU (${g.valeur!.valeur} ${g.valeur!.unite}) ; emprise exacte à lire sur le plan` : g.renvoi, page: null, article: null, extrait: null });
  }
  // MIXITE-LLS-1 : prescription graphique de mixité sociale (« secteur de mixité sociale », « zone de déficit en logement
  // social ») : la part et le périmètre se lisent sur le plan ; une règle lue au texte reste « à vérifier » d'abord au plan.
  if (e.urbaMixite === true && pret && regime !== 'rnu' && regime !== 'carte_communale') {
    const auPlan = graphiques.filter((g) => /mixit[ée]\s+sociale|logements?\s+(?:locatifs?\s+)?sociaux|logement\s+social|L\.?\s?151-15/i.test(`${g.libelle} ${g.texte ?? ''}`));
    if (mixite && auPlan.length) {
      const libs = auPlan.map((g) => `« ${g.libelle} »${g.valeur ? ` (${g.valeur.valeur} ${g.valeur.unite})` : ''}`).join(', ');
      mixite = { ...mixite, conditions: [...mixite.conditions, ...auPlan.map((g) => ({ type: 'graphique' as const, texte: `Prescription du plan : ${g.libelle}${g.texte ? ` — ${g.texte}` : ''}`.slice(0, 280), page: null }))].slice(0, 10) };
      if (mixite.statut === 'extraite' || mixite.statut === 'non_trouvee') {
        const raison = `prescription graphique de mixité sociale sur la parcelle (${libs}) : périmètre et part à lire sur le plan`;
        mixite = { ...mixite, statut: 'a_verifier', raison: mixite.raison ? `${mixite.raison} ; ${raison}` : raison };
        nonResolues.push({ sujet: `${mixite.libelle} — prescription du plan`, raison, page: null, article: null, extrait: null });
      }
    }
  }
  if (e.prescriptions && e.prescriptions.status !== 'ok') nonResolues.push({ sujet: 'Prescriptions graphiques', raison: `non vérifiées : ${txt(e.prescriptions.message) ?? 'couche non lue'}`, page: null, article: null, extrait: null });

  // ── Risques ──
  const mentions = regles.length ? pagesDepuisTexte(String(r?.texte ?? '')).flatMap((p) => {
    const m = /[^.]{0,120}(?:PPRI|secteur inondable|zone inondable)[^.]{0,120}/i.exec(p.texte);
    return m ? [{ texte: m[0].replace(/\s+/g, ' ').trim(), page: p.page }] : [];
  }).slice(0, 2) : [];
  const risques = ficheRisques({ servitudes: e.servitudes, risques: e.risques, ppr: e.ppr, monuments: e.monuments, mentionsReglement: mentions, dateConsultation: e.dateConsultation, rapportGeorisques: cx.rapport_georisques, ...(e.urbaRuptures === true ? { informationsGpu: informations, recouperPm1: true } : {}) });
  for (const l of risques) if (l.statut === 'non_verifie' || l.statut === 'a_verifier') nonResolues.push({ sujet: l.libelle, raison: l.statut === 'non_verifie' ? `non vérifié : ${l.detail}` : l.detail, page: null, article: null, extrait: null });

  // ── Procédure ──
  const procedure = indicesProcedure({ zones, texte: pret ? String(r!.texte) : null });
  for (const m of procedure.motifs) nonResolues.push({ sujet: 'Version du document', raison: m, page: null, article: null, extrait: null });

  // ── URBA-2 : versions et procédures publiées (liste officielle du GPU) ──
  const procedures = lireProcedures(cx.documents_partition, cx.details_document, txt(zones[0]?.document_urbanisme));
  if (regime !== 'rnu') for (const a of procedures.alertes) nonResolues.push({ sujet: 'Procédure ou version du document', raison: a, page: null, article: null, extrait: null });
  // ── URBA-2 : OAP applicables ──
  const piecesDoc = (() => { const wm = obj(obj(cx.details_document).writingMaterials); return Object.entries(wm).filter(([, u]) => typeof u === 'string' && /^https:\/\//.test(u as string)).map(([nom, url]) => ({ nom, url: url as string })); })();
  const oap = oapApplicables({ perimetres: [...prescriptions, ...informations], pieces: piecesDoc, textes: cx.oap_textes });
  for (const n of oap.non_resolues) nonResolues.push({ sujet: 'OAP', raison: n, page: null, article: null, extrait: null });
  // ── URBA-2 : façade sur rue et largeur de voie ──
  const voirie = identifierVoirie({ geometrie: e.parcelle?.geometrie ?? null, troncons: cx.troncons ?? null, voisines: cx.parcelles_voisines ?? null, idu: e.point.idu });

  // ── URBA-RUPTURES-1 : terrain déjà bâti, périmètre d'attente (interrupteur) ──
  const alertes: AlerteUrbanisme[] = [];
  if (e.urbaRuptures === true) {
    const bati = alerteTerrainBati({ batimentsWfs: cx.batiments_bdtopo, geometrie: e.parcelle?.geometrie ?? null, dateConsultation: e.dateConsultation });
    if (bati) alertes.push(bati);
    alertes.push(...alertesPerimetreAttente(graphiques));
    const sujetAlerte: Record<AlerteUrbanisme['code'], string> = { terrain_deja_bati: 'Terrain déjà bâti', bati_non_verifie: 'Bâti existant', perimetre_attente: "Périmètre d'attente de projet (PAPAG)" };
    for (const a of alertes) nonResolues.push({ sujet: sujetAlerte[a.code], raison: a.message, page: null, article: null, extrait: null });
  }

  // ── Enveloppe ──
  const enveloppe = regles.length ? calculerEnveloppe({ regles, surface_m2: e.parcelle?.surface_m2 ?? null, geometrie: e.parcelle?.geometrie ?? null, voirie, gabarit, graphiques: valeursPourCalcul(graphiques), hauteurAuPlan: graphiques.find((g) => g.nature === 'Hauteur reportée au plan' && g.statut === 'au_plan')?.libelle ?? null, ...(e.urbaChiffres === true ? { arrondiPlafondBas: true } : {}), ...(e.urbaRuptures === true ? { urbaRuptures: true } : {}) }) : null;

  // ── Statut global ──
  const insuffisant = regime === 'rnu' || regime === 'carte_communale' || !pret || !regles.some((x) => x.statut !== 'non_reglementee');
  const statut: StatutGlobal = insuffisant ? 'insuffisant' : nonResolues.length || regles.some((x) => x.statut !== 'extraite') ? 'a_verifier_professionnel' : 'indicatif';
  const message = statut === 'insuffisant'
    ? (regime === 'rnu' ? "Commune au RNU : aucune règle locale chiffrée. À vérifier par un professionnel ; Mimmo ne se prononce pas sur la constructibilité."
      : regime === 'carte_communale' ? "Carte communale : pas de règlement local, le RNU s'applique. À vérifier par un professionnel ; Mimmo ne se prononce pas sur la constructibilité."
        : "Règlement non lu ou illisible (non numérisé, scanné, protégé, zone non repérée) : aucune règle chiffrée fiable. À vérifier par un professionnel.")
    : statut === 'a_verifier_professionnel'
      ? `Synthèse indicative avec ${nonResolues.length} point(s) non résolu(s) : à vérifier par un professionnel avant toute décision. Aucune conclusion de conformité.`
      : 'Synthèse indicative : toutes les règles cherchées ont été lues. Elle ne remplace ni le service instructeur ni un professionnel.';

  const sources: SyntheseUrbanisme['sources'] = [
    { nom: `${document.libelle_type}${document.idurba ? ` (${document.idurba})` : ''}`, date: document.date_approbation, url: document.url_reglement },
    { nom: "Géoportail de l'urbanisme — zonage et prescriptions (API Carto IGN)", date: e.dateConsultation.slice(0, 10), url: document.lien_carte_gpu },
    ...[...new Set(risques.map((x) => x.source))].map((nom) => ({ nom, date: e.dateConsultation.slice(0, 10), url: null })),
    ...(procedures.statut === 'lue' ? [{ nom: procedures.source, date: e.dateConsultation.slice(0, 10), url: null }] : []),
    ...(voirie.statut !== 'non_verifiee' ? [{ nom: voirie.source, date: e.dateConsultation.slice(0, 10), url: null }] : []),
  ];

  const synthese: SyntheseUrbanisme = {
    version: VERSION_SYNTHESE,
    date_consultation: e.dateConsultation,
    parcelle: { idu: e.point.idu, commune: txt(commune.nom), code_insee: txt(commune.code_insee), surface_m2: e.parcelle?.surface_m2 ?? null, lat: e.point.lat, lon: e.point.lon },
    zone: { code: zoneCode, libelle: txt(r?.zone_libelle_long) ?? txt(zp.libelle_long) ?? txt(zones[0]?.libelle_long), type: txt(r?.type_zone) ?? txt(zp.type_zone) ?? txt(zones[0]?.type_zone) },
    document, regime,
    lecture_reglement: { statut: String(r?.statut ?? 'non_interroge'), message: txt(r?.message), pages_lues: pagesLues, fin_non_lue: r?.tronque === true },
    procedure,
    statut_global: statut, message_statut: message,
    regles, contraintes_graphiques: graphiques, risques, enveloppe,
    non_resolues: nonResolues.slice(0, 40),
    sources, mention: MENTION_LEGALE,
    procedures, oap: oap.oap, voirie, gabarit, enveloppe_studio: null,
  };
  synthese.enveloppe_studio = enveloppeEchange(synthese);
  // URBA-CHIFFRES-1 : valeurs chiffrées sourcées (aucun point non résolu ajouté : la synthèse d'URBA-1/2/3 est inchangée).
  synthese.chiffres = chiffresUrbanisme({
    regles, non_resolues: nonResolues,
    pages: pret && regime !== 'rnu' && regime !== 'carte_communale' ? pagesDepuisTexte(r!.texte as string) : [],
    document: { libelle: regles[0]?.citation.document ?? document.libelle_type, url: document.url_reglement },
    reglement_non_lu: regime === 'rnu' ? 'commune au RNU' : regime === 'carte_communale' ? 'carte communale' : !pret ? (txt(r?.message) ?? (r ? String(r.statut ?? 'statut inconnu') : 'non interrogé')) : null,
  });
  // URBA-RUPTURES-1 : niveaux d'une prescription graphique (« R+2+A ») et alertes de contexte pour le contrôle du gabarit.
  if (e.urbaRuptures === true) {
    synthese.alertes = alertes;
    synthese.chiffres = niveauxDepuisGraphiques(synthese.chiffres, graphiques, document.lien_carte_gpu);
    const ag = alertesPourGabarit(alertes);
    if (ag.length) synthese.chiffres = { ...synthese.chiffres, alertes_prealables: ag };
  }
  // MIXITE-LLS-1 (interrupteur COPILOT_URBA_MIXITE) : jamais présent interrupteur éteint.
  if (e.urbaMixite === true && mixite) synthese.mixite = mixite;
  // URBA-RNU-1 (interrupteur COPILOT_URBA_RNU, éteint par défaut) : règles nationales ; secteur de carte communale lu au point si fourni.
  if (e.urbaRnu === true && (regime === 'rnu' || regime === 'carte_communale')) {
    const secteurs = Array.isArray(zd.secteurs_cc) ? (zd.secteurs_cc as SecteurCarteCommunale[]) : null;
    const rnu = syntheseRnu({ regime, idu: e.point.idu, commune: txt(commune.nom), date_consultation: e.dateConsultation, secteurs_cc: secteurs, interrogation_secteur: secteurs ? interrogationDuZonage(zd) : null });   // URBA-SUITE-1 : « parcelle » si gpu-parcelle-v1 l'a lue sur le contour
    if (rnu) synthese.rnu = rnu;
  }
  return synthese;
}

// ── Présentation (texte exportable) ───────────────────────────────────────────

const LIB_STATUT_REGLE: Record<RegleExtraite['statut'], string> = { extraite: 'lue', a_verifier: 'à vérifier', ambigue: 'ambiguë', non_reglementee: 'non réglementée' };
const LIB_STATUT_RISQUE: Record<LigneRisque['statut'], string> = { constate: 'constaté', non_constate: 'non constaté par la source', a_verifier: 'à vérifier', non_verifie: 'non vérifié' };
const LIB_STATUT_GLOBAL: Record<StatutGlobal, string> = { indicatif: 'Indicatif', a_verifier_professionnel: 'À vérifier par un professionnel', insuffisant: 'Insuffisant — à vérifier par un professionnel' };
const cellule = (s: string) => s.replace(/\|/g, '/').replace(/\s+/g, ' ').trim();
/**
 * FINITIONS-AFFICHAGE-1 — renvois au lexique du règlement (« voie* », « terrain* », PLU de Paris) retirés des extraits
 * affichés : l'astérisque collé à la fin d'un mot, suivi d'un blanc, d'une ponctuation ou de la fin. Une note sous le
 * tableau le dit. Le texte du règlement n'est pas modifié ailleurs (citation gardée telle quelle dans les données).
 */
export const sansRenvoisLexique = (t: string) => t.replace(/(\p{L})\*(?=[\s,.;:!?)\]»”’]|$)/gu, '$1');
export const NOTE_LEXIQUE = '« * » : terme défini au lexique du règlement (astérisques retirés des extraits ci-dessus).';
const dateFr = (iso: string | null) => (iso ? iso.slice(0, 10).split('-').reverse().join('/') : 'non publiée');

export function valeurLisible(r: RegleExtraite): string {
  if (r.statut === 'non_reglementee') return 'non réglementée';
  if (r.valeur !== null) return `${r.valeur} ${r.unite}${r.mesure ? ` (${r.mesure})` : ''}${r.formule ? ` ; formule ${r.formule}` : ''}`;
  const vals = r.valeurs.map((v) => `${v.valeur} ${r.unite}${v.bande ? ` bande ${v.bande}` : ''}${v.mesure ? ` (${v.mesure})` : ''}`);
  return vals.length ? vals.join(' / ') : r.formule ? `formule ${r.formule}` : '—';
}

/** Document de synthèse (Markdown) : sections fixes, sources et réserves ; exportable en PDF et Word par le chat. */
export function documentMarkdown(s: SyntheseUrbanisme): string {
  const l: string[] = [];
  const titre = `Synthèse d'urbanisme — ${s.parcelle.idu ?? 'parcelle'}${s.parcelle.commune ? `, ${s.parcelle.commune}` : ''}`;
  l.push(`# ${titre}`, '', `**Statut : ${LIB_STATUT_GLOBAL[s.statut_global]}.** ${s.message_statut}`, '', `Consultation des sources : ${dateFr(s.date_consultation)}.`, '');
  l.push('## 1. Document applicable', '', `- ${s.document.libelle_type}${s.document.territoire ? ` — ${s.document.territoire}` : ''}`,
    `- Identifiant : ${s.document.idurba ?? 'non publié'} ; approbation : ${dateFr(s.document.date_approbation)}`,
    `- Zone : ${s.zone.code ?? 'non connue'}${s.zone.libelle ? ` — ${s.zone.libelle}` : ''}${s.zone.type ? ` (type ${s.zone.type})` : ''}`,
    ...(s.document.url_reglement ? [`- Règlement : ${s.document.url_reglement}`] : []),
    ...(s.document.lien_carte_gpu ? [`- Carte du Géoportail de l'urbanisme : ${s.document.lien_carte_gpu}`] : []),
    ...s.procedure.motifs.map((m) => `- ⚠ ${m}`),
    ...(s.procedures?.statut === 'lue' && s.procedures.en_vigueur ? [`- Version en vigueur publiée : ${s.procedures.en_vigueur.nom ?? '?'} (approbation ${dateFr(s.procedures.en_vigueur.date_approbation)}, mise en ligne ${dateFr(s.procedures.en_vigueur.mise_en_ligne)}${s.procedures.en_vigueur.procedure ? `, procédure : ${s.procedures.en_vigueur.procedure}` : ''}) ; ${s.procedures.historique.length} version(s) publiée(s)`] : []),
    ...(s.procedures?.informations ?? []).map((m) => `- ${m}`),
    ...(s.procedures?.alertes ?? []).map((m) => `- ⚠ ${m}`),
    ...(s.procedures ? [`- ${s.procedures.limite}`] : []), '');
  l.push('## 2. Règles extraites du règlement', '');
  if (s.regles.length) {
    l.push('| Règle | Valeur | Statut | Article | Page | Extrait |', '|---|---|---|---|---|---|');
    let renvois = false;
    for (const r of s.regles) {
      const brut = cellule(r.citation.extrait);
      const extrait = sansRenvoisLexique(brut);
      if (extrait !== brut) renvois = true;
      // Coupé à la fin d'un mot (« … ») et non plus au 160e caractère, au milieu d'un mot.
      l.push(`| ${r.libelle} | ${cellule(valeurLisible(r))} | ${LIB_STATUT_REGLE[r.statut]} | ${cellule(r.citation.article ?? '—')} | ${r.citation.page ?? '—'} | ${couper(extrait, 160)} |`);
    }
    if (renvois) l.push('', NOTE_LEXIQUE);
    const conds = s.regles.flatMap((r) => r.conditions.filter((c) => c.type !== 'formule').slice(0, 3).map((c) => `- ${r.libelle} — ${c.type === 'alternative' ? 'règle alternative' : c.type === 'secteur' ? 'autre secteur' : c.type} (p. ${c.page ?? '?'}) : ${c.texte}`));
    if (conds.length) l.push('', 'Conditions, alternatives et exceptions citées :', '', ...conds.slice(0, 20));
  } else l.push('Aucune règle chiffrée extraite (voir statut et points non résolus).');
  l.push('');
  // MIXITE-LLS-1 : seulement si la synthèse porte `mixite` (interrupteur allumé).
  if (s.mixite) {
    const m = s.mixite;
    l.push(`### ${m.libelle}`, '', '| Valeur | Statut | Article | Page | Extrait |', '|---|---|---|---|---|',
      `| ${cellule(mixiteLisible(m))} | ${LIB_STATUT_MIXITE[m.statut]} | ${cellule(m.citation?.article ?? '—')} | ${m.citation?.page ?? '—'} | ${m.citation ? cellule(m.citation.extrait).slice(0, 160) : '—'} |`);
    if (m.raison) l.push('', `Point à vérifier : ${m.raison}.`);
    if (m.conditions.length) l.push('', ...m.conditions.slice(0, 5).map((c) => `- ${c.type === 'graphique' ? 'au plan' : c.type === 'alternative' ? 'cas particulier' : c.type}${c.page ? ` (p. ${c.page})` : ''} : ${c.texte}`));
    l.push('', `_${m.mention}_`, '');
  }
  if (s.contraintes_graphiques.length) {
    l.push('## 3. Contraintes reportées au plan (prescriptions)', '', '| Nature | Libellé officiel | Portée | Valeur | Où la lire |', '|---|---|---|---|---|');
    for (const g of s.contraintes_graphiques) l.push(`| ${g.nature} | ${cellule(g.libelle)}${g.texte ? ` — ${cellule(g.texte).slice(0, 120)}` : ''} | ${g.portee ?? '—'} | ${g.valeur ? `${g.valeur.valeur} ${g.valeur.unite}` : '—'} | ${cellule(g.renvoi ?? 'emprise exacte et valeur à lire sur le plan')}${g.document?.url ? ` (${g.document.url})` : ''} |`);
    l.push('');
  } else l.push('## 3. Contraintes reportées au plan (prescriptions)', '', "Aucune prescription publiée au Géoportail de l'urbanisme sur ce point (une absence n'est pas une preuve).", '');
  if (s.oap?.length) {
    l.push('### OAP (orientations d’aménagement et de programmation, opposables en compatibilité)', '');
    for (const o of s.oap) {
      l.push(`- **${o.titre}** — ${o.note}${o.lien ? ` Lien : ${o.lien}` : ''}`);
      for (const x of o.orientations) l.push(`  - p. ${x.page} : « ${x.texte} »`);
    }
    l.push('');
  }
  l.push('## 4. Servitudes et risques', '', '| Sujet | Statut | Détail | Source | Date de la donnée |', '|---|---|---|---|---|');
  for (const x of s.risques) l.push(`| ${x.libelle} | ${LIB_STATUT_RISQUE[x.statut]} | ${cellule(x.detail).slice(0, 220)} | ${cellule(x.source)} | ${dateFr(x.date_donnee)} |`);
  l.push('', `Sources consultées le ${dateFr(s.date_consultation)}. Une absence dans une source n'est pas une preuve d'absence.`, '');
  l.push('## 5. Enveloppe constructible indicative', '');
  const v = s.enveloppe;
  if (!v || v.statut === 'impossible') l.push('Non calculée : règles ou surface insuffisantes.', ...(v?.manquants ?? []).map((m) => `- Manque : ${m}`));
  else {
    l.push(`- Terrain : ${v.surface_terrain_m2} m² (${v.source_surface})`, `- Emprise bâtie plafond : ${v.emprise_max_m2 ?? '—'} m²${v.emprise_limitante ? ` — limitée par ${v.emprise_limitante}` : ''}`,
      `- Hauteur plafond : ${v.hauteur_max_m ?? '—'} m${v.hauteur_limitante ? ` — limitée par ${v.hauteur_limitante}` : ''} ; niveaux : ${v.niveaux ?? '—'}`,
      `- Surface de plancher BRUTE indicative : ${v.surface_plancher_brute_m2 ?? '—'} m²`, '', ...v.explications.map((x) => `- ${x}`), '', 'Hypothèses :', '', ...v.hypotheses.map((x) => `- ${x}`),
      ...(v.manquants.length ? ['', 'Non pris en compte :', '', ...v.manquants.map((x) => `- ${x}`)] : []));
    if (v.facade) l.push('', `Façade sur rue : ${v.facade.voie ?? 'voie sans nom'} ; largeur de voie retenue : ${v.facade.largeur_voie_m ?? '—'} m (${v.facade.methode_largeur ?? '—'}).`);
    if (v.hauteur_voie) l.push(`Hauteur relative à la voie : ${v.hauteur_voie.regle} → ${v.hauteur_voie.hauteur_m} m.`);
    if (v.bandes?.length) l.push('', '| Bande | Profondeur | Emprise possible | Hauteur | Niveaux | Source |', '|---|---|---|---|---|---|', ...v.bandes.map((b) => `| ${b.nom} | ${b.profondeur_debut_m}–${b.profondeur_fin_m ?? '…'} m | ${b.aire_m2} m² | ${b.hauteur_max_m ?? 'non lue'} | ${b.niveaux ?? '—'} | ${cellule(b.source)} |`));
  }
  if (s.rnu) l.push('', documentRnuMarkdown(s.rnu).trimEnd());   // URBA-RNU-1 : seulement si l'interrupteur l'a jointe
  l.push('', '## 6. Points non résolus (à vérifier par un professionnel)', '');
  if (s.non_resolues.length) for (const n of s.non_resolues) l.push(`- **${n.sujet}** : ${n.raison}${n.article ? ` (${n.article}${n.page ? `, p. ${n.page}` : ''})` : n.page ? ` (p. ${n.page})` : ''}`);
  else l.push('Aucun point ouvert repéré par la lecture automatique ; la synthèse reste indicative.');
  l.push('', '## 7. Sources', '', ...s.sources.map((x) => `- ${x.nom}${x.date ? ` — ${dateFr(x.date)}` : ''}${x.url ? ` — ${x.url}` : ''}`), '', `_${s.mention}_`);
  return l.join('\n');
}
