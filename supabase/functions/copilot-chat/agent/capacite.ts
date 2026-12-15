// supabase/functions/copilot-chat/agent/capacite.ts
// =============================================================
// ORCH-3 (02/12/2026) — premier essai réel du nouveau Mimmo en production (Ascain, 64065000AI0002) :
// « Que puis-je construire … ? génère 3 variantes » a donné trois variantes RÉDIGÉES (aucun outil du Studio), un R+2
// annoncé sous 7 m à l'égout, une variante qui contredisait son propre seuil de logements sociaux, deux calculs de tête
// (« 2 283 m² × 40 % = 913 », « 3 lgts × 2 pl. = 6 ») et un PPRI cité « selon la mémoire du projet ».
//
// Ce module est PUR (aucun accès réseau ni base). Il fournit :
//   · calculerCapacite / OUTIL_CALCULER_CAPACITE_DEF : capacité réglementaire calculée par le CODE à partir des règles
//     LUES (valeur + article + page) — gabarit déduit de la hauteur, emprise, pleine terre, surface de plancher BRUTE,
//     logements sociaux exigés et stationnement d'un programme, incohérences d'un programme ;
//   · demandeQueConstruire / demandeVariantes : le message demande la capacité ou des variantes (sans IA) ;
//   · consigneConstruire : le parcours « que construire + variantes » (règles → risques → capacité → variantes du Studio) ;
//   · variantesRedigees / avisVariantesRedigees : garde (signalement, jamais réécriture) quand des variantes sont
//     écrites en texte sans que le Studio les ait générées.
// Hauteur d'étage : celle du moteur de volume du Dossier 3D (HYPOTHESES_VOLUME.hauteurEtageM = 3 m), qui est aussi
// celle de l'enveloppe URBA-1 (_shared/urbanisme/enveloppe.ts, HAUTEUR_ETAGE_M = 3) : le chat, la 3D et l'enveloppe
// donnent le MÊME nombre de niveaux pour une même hauteur. Le fichier d'URBA-1 n'est pas importé (branche non fusionnée,
// 40 Ko de plus dans copilot-chat) ; ce module n'ajoute aucun fichier au graphe de déploiement en dehors de lui-même.
// =============================================================

import { valeurInterrupteur } from '../../_shared/config/interrupteurs.ts';
import { libelleSeuilSdp, logementsRehabilitation, seuilSdpAtteint, type SeuilSdp, type TrancheRehabilitation } from './mixite-suite.ts';
import { HYPOTHESES_VOLUME } from '../../../../src/spaces/copilot/studio3d/volumeParcelle.ts';
import type { OutilDef, ResultatOutil } from './types.ts';

export const OUTIL_CALCULER_CAPACITE = 'calculer_capacite';
export const SOURCE_CAPACITE = 'Mimmoza · capacité réglementaire (calcul du code, agent/capacite.ts)';
/** Hauteur d'étage documentée : convention du moteur de volume du Dossier 3D (et de l'enveloppe URBA-1). */
export const HAUTEUR_ETAGE_M: number = HYPOTHESES_VOLUME.hauteurEtageM;

/* ───────────────────────── Entrées ───────────────────────── */

export interface RegleChiffree { valeur: number; article?: string | null; page?: number | string | null }
export type MesureHauteur = 'egout' | 'acrotere' | 'faitage' | 'totale' | 'non_precisee';
export interface RegleHauteur extends RegleChiffree { mesure?: MesureHauteur }
export interface RegleStationnement {
  places_par_logement: number; places_par_logement_social?: number | null; visiteurs_une_place_pour_n_logements?: number | null;
  article?: string | null; page?: number | string | null;
  /**
   * MENAGE-2 (interrupteur COPILOT_STATIONNEMENT_LLS ; posés par le SERVEUR depuis la règle LUE, jamais par le modèle) :
   * places visiteurs exigées seulement au-delà de N logements, et « une place pour N m² de SDP » (le plus exigeant avec le
   * minimum par logement, sur la SDP du programme). Clés absentes : calcul et texte d'avant.
   */
  visiteurs_au_dela_de_logements?: number | null;
  une_place_pour_m2_sdp?: number | null;
}
export interface RegleMixite {
  part_lls_pct: number; a_partir_de_logements?: number | null; article?: string | null; page?: number | string | null;
  /**
   * MIXITE-LLS-1 (interrupteur COPILOT_URBA_MIXITE ; posé par le SERVEUR depuis la règle lue, jamais par le modèle) : règle
   * d'arrondi du règlement ; null = non lue → entier supérieur, dit comme hypothèse [H]. Clé absente : comportement d'avant.
   */
  arrondi_regle?: 'superieur' | 'inferieur' | 'plus_proche' | null;
  /**
   * MIXITE-SUITE-1 (même interrupteur, posé par le SERVEUR seulement) : seuil LU en m² de surface de plancher, comparé à la
   * SDP de chaque programme (`ProgrammeAVerifier.sdp_m2`) ; SDP inconnue → exigés non calculés (« à vérifier »).
   */
  a_partir_de_sdp?: SeuilSdp | null;
  /** MIXITE-SUITE-1 : cas de la réhabilitation (projet DIT « réhabilitation » par l'utilisateur) — remplace la part. */
  tranche_rehabilitation?: TrancheRehabilitation | null;
}
/** MIXITE-LLS-1 — logements sociaux exigés selon l'arrondi lu (absent ou null : entier supérieur). Pure. */
export function logementsSociauxExiges(n: number, partPct: number, arrondi: RegleMixite['arrondi_regle'] = null): number {
  const x = n * partPct / 100;
  return arrondi === 'inferieur' ? Math.floor(x + 1e-9) : arrondi === 'plus_proche' ? Math.round(x) : Math.ceil(x - 1e-9);
}
export interface ProgrammeAVerifier { nom?: string; nb_logements?: number | null; nb_logements_sociaux?: number | null; gabarit?: string | null; /** MIXITE-SUITE-1 : SDP du programme (seuil en m²). */ sdp_m2?: number | null }
export interface EntreeCapacite {
  surface_terrain_m2: number; source_surface?: string | null;
  hauteur_max_m?: RegleHauteur | null; niveaux_max?: RegleChiffree | null;
  emprise_sol_max_pct?: RegleChiffree | null; pleine_terre_min_pct?: RegleChiffree | null;
  stationnement?: RegleStationnement | null; mixite_sociale?: RegleMixite | null;
  programmes?: ProgrammeAVerifier[] | null;
}

/* ───────────────────────── Outils de calcul ───────────────────────── */

const fini = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const nombre = (v: unknown): number | null => {
  if (fini(v)) return v;
  if (typeof v === 'string' && v.trim() !== '') { const n = Number(v.replace(/\s/g, '').replace(',', '.')); return Number.isFinite(n) ? n : null; }
  return null;
};
/** Format français (espace fine insécable des milliers, virgule décimale). Pure. */
export function fr(v: number, dec = 0): string {
  return v.toLocaleString('fr-FR', { minimumFractionDigits: 0, maximumFractionDigits: dec }).replace(/\u202f|\u00a0/g, ' ');
}
const citer = (r: { article?: string | null; page?: number | string | null } | null | undefined): string | null => {
  const a = typeof r?.article === 'string' && r.article.trim() ? r.article.trim() : null;
  const p = r?.page !== undefined && r?.page !== null && String(r.page).trim() ? String(r.page).trim() : null;
  return a ? `${a}${p ? `, p. ${p}` : ''}` : p ? `p. ${p}` : null;
};
const SANS_ARTICLE = 'article non cité : à vérifier dans le règlement avant de s’en servir';
const LIBELLE_MESURE: Record<MesureHauteur, string> = {
  egout: 'à l’égout du toit', acrotere: 'à l’acrotère', faitage: 'au faîtage', totale: 'hauteur totale', non_precisee: 'mesure non précisée',
};

/** Gabarit « R+n » d'un nombre de niveaux (1 = rez-de-chaussée seul). Pure. */
export function gabaritDeNiveaux(niveaux: number): string {
  return niveaux <= 1 ? 'R (rez-de-chaussée seul)' : `R+${niveaux - 1}`;
}

/** Niveaux d'un gabarit écrit « R+2 », « R + 1 », « RDC », « R+1+C » (combles non comptés). null si illisible. Pure. */
export function niveauxDuGabaritTexte(g: string | null | undefined): number | null {
  const s = (g ?? '').toUpperCase().replace(/\s/g, '');
  const m = /^R(?:DC)?(?:\+(\d+))?/.exec(s);
  if (!m) return null;
  return m[1] ? Number(m[1]) + 1 : 1;
}

/**
 * Niveaux entiers qui tiennent sous une hauteur réglementaire, à HAUTEUR_ETAGE_M par niveau (arrondi à l'entier
 * INFÉRIEUR : un niveau qui dépasse n'est pas un niveau). Même règle que le moteur de volume du Dossier 3D. Pure.
 */
export function niveauxSousHauteur(hauteurM: number, hauteurEtageM = HAUTEUR_ETAGE_M): number {
  if (!(hauteurM > 0) || !(hauteurEtageM > 0)) return 0;
  return Math.floor(hauteurM / hauteurEtageM + 1e-9);
}

/* ───────────────────────── Calcul ───────────────────────── */

export interface ProgrammeVerifie {
  nom: string; nb_logements: number | null; gabarit_demande: string | null;
  logements_sociaux_exiges: number | null; logements_sociaux_prevus: number | null;
  stationnement_places: number | null; stationnement_detail: string | null;
  incoherent: boolean; raisons: string[];
}
export interface Capacite {
  surface_terrain_m2: number; source_surface: string | null;
  gabarit: { hauteur_max_m: number | null; mesure: string | null; hauteur_etage_m: number; niveaux_max: number | null; gabarit_max: string | null; calcul: string | null; source: string | null };
  emprise: { emprise_max_m2: number | null; pleine_terre_min_m2: number | null; emprise_retenue_m2: number | null; limitee_par: string | null; calcul: string[] };
  surface_plancher_brute_max_m2: number | null;
  programmes: ProgrammeVerifie[];
  regles_citees: { regle: string; valeur: string; source: string }[];
  hypotheses: string[]; manquants: string[];
  a_citer: Record<string, string>;
  /**
   * CHAT-FAISA-2 (interrupteur COPILOT_CHAT_FAISA_2, option `chatFaisa2` ; éteint : clé ABSENTE) : lectures du gabarit
   * AU-DELÀ des niveaux pleins de 3 m (combles au-dessus de l'égout, niveau supplémentaire à hauteur d'étage réduite),
   * chacune avec SA surface de plancher brute — jamais tranchées par le code ni par le modèle : l'utilisateur choisit.
   */
  gabarit_options?: OptionsGabarit;
}

/** CHAT-FAISA-2 — une lecture possible du gabarit, calculée par le code (jamais retenue d'office). */
export interface OptionGabarit {
  code: 'niveaux_pleins' | 'combles' | 'etage_reduit';
  gabarit: string; niveaux_pleins: number; hauteur_etage_m: number;
  surface_plancher_brute_m2: number | null; explication: string;
}
export interface OptionsGabarit {
  /** Ce que mesure la hauteur lue (égout, acrotère, faîtage…), en clair. */
  point_de_mesure: string;
  options: OptionGabarit[];
  /** Programme(s) dont le gabarit dépasse les niveaux pleins : la question à poser (une seule), sinon null. */
  question: string | null;
}

/** CHAT-FAISA-2 — hauteur d'étage usuelle minimale du logement collectif neuf (hauteur sous plafond 2,50 m + plancher), [H]. */
export const HAUTEUR_ETAGE_USUELLE_MIN_M = 2.7;

/** Options d'un calcul de capacité (interrupteurs lus par l'appelant). */
export interface OptionsCapacite { chatFaisa2?: boolean }
/** CHAT-FAISA-2 : interrupteur lu par l'exécuteur de l'outil (même nom que chat-faisa-2.ts, INTERRUPTEUR_CHAT_FAISA_2). */
const lireEnv = (k: string): string | undefined => {
  try { return typeof Deno !== 'undefined' ? Deno.env.get(k) : undefined; } catch { return undefined; }
};
/** Options de l'outil lues dans l'environnement : COPILOT_CHAT_FAISA_2=actif seulement (éteint : calcul d'avant). */
export function optionsCapaciteEnv(lire: (k: string) => string | undefined = lireEnv): OptionsCapacite {
  return valeurInterrupteur(lire, 'COPILOT_CHAT_FAISA_2') === 'actif' ? { chatFaisa2: true } : {};
}

const POINT_DE_MESURE: Record<MesureHauteur, string> = {
  egout: 'hauteur mesurée à l’égout du toit : avec une toiture à pentes, les combles au-dessus de l’égout ne comptent pas dans cette hauteur',
  acrotere: 'hauteur mesurée à l’acrotère (toiture terrasse) : tout niveau est compris dans cette hauteur',
  faitage: 'hauteur mesurée au faîtage : toiture et combles compris dans cette hauteur',
  totale: 'hauteur totale (point le plus haut) : toiture et combles compris',
  non_precisee: 'point de mesure non précisé (égout, acrotère ou faîtage) : à lire dans le règlement avant de conclure',
};

/**
 * CHAT-FAISA-2 — lectures du gabarit sous une hauteur lue. Niveaux pleins à 3 m (convention du moteur 3D) ; à l'ÉGOUT,
 * un niveau de combles au-dessus de l'égout ; pour toute mesure, un niveau de plus à hauteur d'étage réduite (h ÷ (n+1)),
 * comparée à l'usage. Aucune option n'est retenue : la question revient à l'utilisateur. Pure.
 */
export function optionsGabarit(h: number, mesure: MesureHauteur, niveaux: number, empRetenue: number | null, programmes: readonly ProgrammeAVerifier[] = []): OptionsGabarit {
  const sdp = (n: number) => (empRetenue !== null ? Math.round(empRetenue * n) : null);
  const options: OptionGabarit[] = [];
  if (niveaux >= 1) {
    options.push({ code: 'niveaux_pleins', gabarit: gabaritDeNiveaux(niveaux), niveaux_pleins: niveaux, hauteur_etage_m: HAUTEUR_ETAGE_M, surface_plancher_brute_m2: sdp(niveaux),
      explication: `${niveaux} niveau${niveaux > 1 ? 'x' : ''} plein${niveaux > 1 ? 's' : ''} de ${fr(HAUTEUR_ETAGE_M, 2)} m sous ${fr(h, 2)} m (${LIBELLE_MESURE[mesure]}).` });
  }
  if (mesure === 'egout' && niveaux >= 1) {
    options.push({ code: 'combles', gabarit: `${gabaritDeNiveaux(niveaux)} + combles`, niveaux_pleins: niveaux, hauteur_etage_m: HAUTEUR_ETAGE_M, surface_plancher_brute_m2: sdp(niveaux),
      explication: `${niveaux} niveau${niveaux > 1 ? 'x' : ''} plein${niveaux > 1 ? 's' : ''} sous l’égout + un niveau de combles aménagés sous la toiture à pentes (au-dessus de l’égout, hors hauteur mesurée) : surface des combles NON chiffrée ici (partie sous 1,80 m exclue), pente, faîtage éventuel et aspect des toitures à vérifier au règlement.` });
  }
  const n2 = niveaux + 1;
  const he = Math.floor((h / n2) * 100 + 1e-9) / 100;
  if (h > 0) {
    options.push({ code: 'etage_reduit', gabarit: gabaritDeNiveaux(n2), niveaux_pleins: n2, hauteur_etage_m: he, surface_plancher_brute_m2: sdp(n2),
      explication: `${n2} niveaux sous ${fr(h, 2)} m (${LIBELLE_MESURE[mesure]}) : ${fr(he, 2)} m d’étage à étage au plus, ${he < HAUTEUR_ETAGE_USUELLE_MIN_M ? `sous l’usage du logement collectif neuf ([H] ${fr(HAUTEUR_ETAGE_USUELLE_MIN_M, 2)} m : hauteur sous plafond 2,50 m + plancher) — faisabilité à faire confirmer par l’architecte` : 'à faire confirmer par l’architecte'}${mesure === 'egout' ? ' ; ou dernier niveau partiellement sous la toiture (mansardé), ce qui revient aux combles' : ''}.` });
  }
  const depassent = programmes.filter((p) => { const nv = niveauxDuGabaritTexte(typeof p.gabarit === 'string' ? p.gabarit : null); return nv !== null && nv > niveaux; });
  const gabDem = depassent.length ? String(depassent[0].gabarit).toUpperCase().replace(/\s/g, '') : null;
  const question = gabDem
    ? `Le ${gabDem} demandé dépasse ${gabaritDeNiveaux(niveaux)} en niveaux pleins de ${fr(HAUTEUR_ETAGE_M, 2)} m sous ${fr(h, 2)} m (${LIBELLE_MESURE[mesure]}). Quelle lecture étudier : ${options.filter((o) => o.code !== 'niveaux_pleins').map((o) => o.gabarit).concat(gabaritDeNiveaux(niveaux)).join(', ou ')} ?`
    : null;
  return { point_de_mesure: POINT_DE_MESURE[mesure], options, question };
}

export function calculerCapacite(e: EntreeCapacite, opts: OptionsCapacite = {}): Capacite {
  const S = nombre(e.surface_terrain_m2) ?? 0;
  const hypotheses: string[] = [], manquants: string[] = [], regles: Capacite['regles_citees'] = [];
  const a_citer: Record<string, string> = { surface_terrain: `${fr(S)} m²` };
  const noter = (regle: string, valeur: string, r: { article?: string | null; page?: number | string | null } | null | undefined) =>
    regles.push({ regle, valeur, source: citer(r) ?? SANS_ARTICLE });

  // ── Gabarit : niveaux déduits de la hauteur (code), plafonnés par une règle de niveaux si elle existe ──
  const h = e.hauteur_max_m && nombre(e.hauteur_max_m.valeur) !== null ? nombre(e.hauteur_max_m.valeur)! : null;
  const mesure = (e.hauteur_max_m?.mesure && LIBELLE_MESURE[e.hauteur_max_m.mesure]) ? e.hauteur_max_m.mesure : 'non_precisee';
  let niveaux: number | null = null; let calculGabarit: string | null = null;
  if (h !== null && h > 0) {
    niveaux = niveauxSousHauteur(h);
    calculGabarit = `${fr(h, 2)} m ${LIBELLE_MESURE[mesure]} ÷ ${fr(HAUTEUR_ETAGE_M, 2)} m par niveau = ${fr(h / HAUTEUR_ETAGE_M, 2)} → ${niveaux} niveau${niveaux > 1 ? 'x' : ''} entier${niveaux > 1 ? 's' : ''}`;
    noter('Hauteur maximale', `${fr(h, 2)} m (${LIBELLE_MESURE[mesure]})`, e.hauteur_max_m);
    hypotheses.push(`Hauteur d’étage ${fr(HAUTEUR_ETAGE_M, 2)} m par niveau (convention du moteur de volume du Dossier 3D) ; arrondi à l’entier inférieur.`);
    if (mesure === 'egout' || mesure === 'faitage') hypotheses.push('Toiture à pentes : des combles éventuels au-dessus de l’égout ne sont pas comptés comme un niveau plein.');
    if (mesure === 'non_precisee') hypotheses.push('Point de mesure de la hauteur non précisé (égout, acrotère, faîtage) : à lire dans le règlement.');
  } else manquants.push('hauteur maximale (gabarit non déduit)');
  const nvMax = e.niveaux_max && nombre(e.niveaux_max.valeur) !== null ? nombre(e.niveaux_max.valeur)! : null;
  if (nvMax !== null && nvMax > 0) {
    noter('Nombre de niveaux maximal', `${fr(nvMax)}`, e.niveaux_max);
    if (niveaux === null || nvMax < niveaux) calculGabarit = `${calculGabarit ? `${calculGabarit} ; ` : ''}plafonné à ${fr(nvMax)} niveau(x) par la règle de niveaux`;
    niveaux = niveaux === null ? nvMax : Math.min(niveaux, nvMax);
  }
  const gabaritMax = niveaux !== null && niveaux >= 1 ? gabaritDeNiveaux(niveaux) : null;
  if (niveaux === 0) manquants.push(`hauteur inférieure à un niveau de ${fr(HAUTEUR_ETAGE_M, 2)} m : aucun niveau`);
  if (gabaritMax) { a_citer.gabarit_max = `${gabaritMax} (${niveaux} niveau${niveaux! > 1 ? 'x' : ''})`; a_citer.calcul_gabarit = calculGabarit!; }

  // ── Emprise et pleine terre ──
  const ces = e.emprise_sol_max_pct && nombre(e.emprise_sol_max_pct.valeur) !== null ? nombre(e.emprise_sol_max_pct.valeur)! : null;
  const pt = e.pleine_terre_min_pct && nombre(e.pleine_terre_min_pct.valeur) !== null ? nombre(e.pleine_terre_min_pct.valeur)! : null;
  const calcEmp: string[] = [];
  const empMax = ces !== null ? Math.round(S * ces / 100) : null;
  const ptMin = pt !== null ? Math.round(S * pt / 100) : null;
  if (ces !== null) { noter('Emprise au sol maximale', `${fr(ces, 1)} %`, e.emprise_sol_max_pct); calcEmp.push(`${fr(S)} m² × ${fr(ces, 1)} % = ${fr(empMax!)} m² d’emprise maximale`); a_citer.emprise_max = `${fr(empMax!)} m²`; }
  else manquants.push('emprise au sol maximale');
  if (pt !== null) { noter('Pleine terre minimale', `${fr(pt, 1)} %`, e.pleine_terre_min_pct); calcEmp.push(`${fr(S)} m² × ${fr(pt, 1)} % = ${fr(ptMin!)} m² de pleine terre minimale`); a_citer.pleine_terre_min = `${fr(ptMin!)} m²`; }
  else manquants.push('pleine terre minimale');
  // La pleine terre ne peut pas être bâtie : l'emprise ne dépasse jamais la surface qui reste hors pleine terre.
  const horsPleineTerre = ptMin !== null ? S - ptMin : null;
  let empRetenue: number | null = empMax; let limitee: string | null = empMax !== null ? 'emprise au sol' : null;
  if (horsPleineTerre !== null && (empRetenue === null || horsPleineTerre < empRetenue)) { empRetenue = horsPleineTerre; limitee = 'pleine terre'; }
  if (empRetenue !== null) a_citer.emprise_retenue = `${fr(empRetenue)} m² (limitée par la règle de ${limitee})`;
  hypotheses.push('Reculs (voies, limites séparatives) NON appliqués : la géométrie de la parcelle n’est pas lue ici. L’emprise réelle sera plus faible ; seule la 3D (studio_preparer_3d) les applique.');
  const sdpBrute = empRetenue !== null && niveaux ? Math.round(empRetenue * niveaux) : null;
  if (sdpBrute !== null) {
    a_citer.surface_plancher_brute_max = `${fr(sdpBrute)} m² (BRUTE, plafond théorique)`;
    hypotheses.push('Surface de plancher BRUTE = emprise retenue × niveaux : sans reculs, murs, circulations ni gaines ; ce n’est ni une SDP de projet ni une surface vendable.');
  }

  // ── Programmes à vérifier (nombre de logements, part sociale, stationnement, gabarit) ──
  const mix = e.mixite_sociale && nombre(e.mixite_sociale.part_lls_pct) !== null ? e.mixite_sociale : null;
  const partLls = mix ? nombre(mix.part_lls_pct)! : null;
  const seuil = mix && nombre(mix.a_partir_de_logements) !== null ? nombre(mix.a_partir_de_logements)! : null;
  // MIXITE-LLS-1 : `arrondi_regle` présent seulement interrupteur allumé (règle lue) ; absent : texte et calcul d'avant.
  const avecArrondi = !!mix && 'arrondi_regle' in mix;
  const arrondi = avecArrondi ? mix!.arrondi_regle ?? null : null;
  // MIXITE-SUITE-1 (clés absentes interrupteur éteint : texte et calcul d'avant).
  const seuilSdp = mix?.a_partir_de_sdp ?? null;
  const rehab = mix?.tranche_rehabilitation ?? null;
  if (mix && rehab) {
    noter('Mixité sociale (réhabilitation)', `${rehab.texte} (projet dit « réhabilitation » par l’utilisateur)`, mix);
    hypotheses.push(`Logements sociaux de la réhabilitation : ${rehab.logements_sociaux} par tranche COMPLÈTE${rehab.par_tranche_logements ? ` de ${rehab.par_tranche_logements} logements` : ''}${rehab.par_tranche_sdp_m2 ? `${rehab.par_tranche_logements ? ' ou' : ''} de ${fr(rehab.par_tranche_sdp_m2)} m² de SDP` : ''} (${rehab.reference})${rehab.par_tranche_logements && rehab.par_tranche_sdp_m2 ? ' — [H] le plus exigeant des deux retenu' : ''} ; la part générale n’est pas appliquée à une réhabilitation.`);
  } else if (mix) {
    noter('Mixité sociale', `${fr(partLls!, 1)} % de logements locatifs sociaux${seuil !== null ? ` dès ${fr(seuil)} logements` : ''}${seuilSdp ? ` ${libelleSeuilSdp(seuilSdp)}` : ''}`, mix);
    hypotheses.push(!avecArrondi ? 'Logements sociaux exigés : arrondis à l’entier SUPÉRIEUR (prudent) ; la règle d’arrondi du règlement n’est pas lue ici.'
      : arrondi ? `Logements sociaux exigés : arrondis à l’entier ${arrondi === 'superieur' ? 'supérieur' : arrondi === 'inferieur' ? 'inférieur' : 'le plus proche'}, comme le dit le règlement${mix!.article ? ` (${mix!.article}${mix!.page !== null && mix!.page !== undefined ? `, p. ${mix!.page}` : ''})` : ''}.`
      : '[H] Logements sociaux exigés : arrondis à l’entier SUPÉRIEUR (prudent) — règle d’arrondi non lue au règlement.');
  }
  const st = e.stationnement && nombre(e.stationnement.places_par_logement) !== null ? e.stationnement : null;
  if (st) {
    noter('Stationnement', `${fr(nombre(st.places_par_logement)!, 1)} place(s) par logement${nombre(st.une_place_pour_m2_sdp) !== null ? ` (et 1 place pour ${fr(nombre(st.une_place_pour_m2_sdp)!)} m² de surface de plancher)` : ''}${nombre(st.places_par_logement_social) !== null ? `, ${fr(nombre(st.places_par_logement_social)!, 1)} par logement social` : ''}${nombre(st.visiteurs_une_place_pour_n_logements) !== null ? `, 1 place visiteur pour ${fr(nombre(st.visiteurs_une_place_pour_n_logements)!)} logements${nombre(st.visiteurs_au_dela_de_logements) !== null ? ` au-delà de ${fr(nombre(st.visiteurs_au_dela_de_logements)!)} logements` : ''}` : ''}`, st);
    if (nombre(st.visiteurs_une_place_pour_n_logements) !== null) hypotheses.push('Places visiteurs arrondies à l’entier SUPÉRIEUR (prudent).');
    // MENAGE-2 (clés absentes interrupteur éteint : rien n'est ajouté).
    if (nombre(st.visiteurs_au_dela_de_logements) !== null) hypotheses.push(`Places visiteurs exigées seulement au-delà de ${fr(nombre(st.visiteurs_au_dela_de_logements)!)} logements (règle lue).`);
    if (nombre(st.une_place_pour_m2_sdp) !== null) hypotheses.push(`[H] Règle « une place pour ${fr(nombre(st.une_place_pour_m2_sdp)!)} m² de surface de plancher » appliquée aux logements libres sur leur part de la SDP du programme (même surface moyenne par logement), le minimum par logement s’appliquant si plus exigeant ; logements sociaux au minimum lu (la loi plafonne à 1 place par logement social, art. L.151-35).`);
  }
  const programmes: ProgrammeVerifie[] = (Array.isArray(e.programmes) ? e.programmes : []).slice(0, 3).map((p, i) => {
    const raisons: string[] = [];
    const n = nombre(p.nb_logements);
    const nom = typeof p.nom === 'string' && p.nom.trim() ? p.nom.trim().slice(0, 80) : `programme ${i + 1}`;
    const gab = typeof p.gabarit === 'string' && p.gabarit.trim() ? p.gabarit.trim().slice(0, 20) : null;
    const nvDem = niveauxDuGabaritTexte(gab);
    if (gab && nvDem !== null && niveaux !== null && nvDem > niveaux) {
      raisons.push(`${gab.toUpperCase().replace(/\s/g, '')} demande ${nvDem} niveaux : la hauteur permet ${gabaritMax ?? `${niveaux} niveau(x)`} (${calculGabarit}).`);
    }
    let exiges: number | null = null;
    if (n !== null && partLls !== null) exiges = seuil !== null && n < seuil ? 0 : avecArrondi ? logementsSociauxExiges(n, partLls, arrondi) : Math.ceil(n * partLls / 100 - 1e-9);
    // MIXITE-SUITE-1 : réhabilitation (tranches) ; seuil en m² de SDP comparé à la SDP du programme (inconnue : non calculé).
    if (n !== null && rehab) { const rh = logementsRehabilitation(rehab, n, nombre(p.sdp_m2)); exiges = rh.exiges; }
    else if (n !== null && seuilSdp && exiges !== null) { const at = seuilSdpAtteint(seuilSdp, nombre(p.sdp_m2)); exiges = at === null ? null : at ? exiges : 0; }
    const prevus = nombre(p.nb_logements_sociaux);
    if (n !== null && prevus !== null && prevus > n) raisons.push(`${fr(prevus)} logements sociaux pour ${fr(n)} logements au total.`);
    if (exiges !== null && prevus !== null && prevus < exiges) raisons.push(`${fr(prevus)} logements sociaux prévus, ${fr(exiges)} exigés (${rehab ? `réhabilitation, ${rehab.reference}` : `${fr(partLls!, 1)} %${seuil !== null ? ` dès ${fr(seuil)} logements` : ''}`}).`);
    let places: number | null = null; let detail: string | null = null;
    if (n !== null && st) {
      const sociaux = prevus ?? exiges ?? 0;
      const ppl = nombre(st.places_par_logement)!; const pls = nombre(st.places_par_logement_social) ?? ppl;
      const nVis = nombre(st.visiteurs_une_place_pour_n_logements);
      // MENAGE-2 : seuil des visiteurs et « une place pour N m² de SDP » (clés absentes : calcul d'avant, à l'identique).
      const seuilVis = nombre(st.visiteurs_au_dela_de_logements);
      const sousSeuilVis = seuilVis !== null && n <= seuilVis;
      const vis = nVis && nVis > 0 && !sousSeuilVis ? Math.ceil(n / nVis - 1e-9) : 0;
      const m2Place = nombre(st.une_place_pour_m2_sdp); const sdpProg = nombre(p.sdp_m2);
      const libres = n - sociaux;
      const parSdp = m2Place !== null && m2Place > 0 && sdpProg !== null && sdpProg > 0 && n > 0 ? Math.ceil(sdpProg * libres / n / m2Place - 1e-9) : null;
      const parMin = Math.ceil(libres * ppl - 1e-9);
      if (parSdp !== null && parSdp > parMin) {
        places = parSdp + Math.ceil(sociaux * pls - 1e-9) + vis;
        detail = `${fr(libres)} logement(s) libre(s) : ${fr(Math.round(sdpProg! * libres / n))} m² de SDP ÷ ${fr(m2Place!)} = ${fr(parSdp)} (plus que ${fr(ppl, 1)} par logement) + ${fr(sociaux)} social(aux) × ${fr(pls, 1)}${nVis ? ` + ${fr(vis)} visiteur(s) (1 pour ${fr(nVis)}${seuilVis !== null ? ` au-delà de ${fr(seuilVis)} logements` : ''})` : ''} = ${fr(places)} places`;
      } else {
        places = Math.ceil((n - sociaux) * ppl + sociaux * pls - 1e-9) + vis;
        detail = `${fr(n - sociaux)} logement(s) libre(s) × ${fr(ppl, 1)} + ${fr(sociaux)} social(aux) × ${fr(pls, 1)}${nVis ? (sousSeuilVis ? ` + 0 visiteur (${fr(n)} logements, pas plus de ${fr(seuilVis!)})` : ` + ${fr(vis)} visiteur(s) (1 pour ${fr(nVis)}${seuilVis !== null ? ` au-delà de ${fr(seuilVis)} logements` : ''})`) : ''} = ${fr(places)} places`;
      }
    }
    const vide = n === null && gab === null;
    return { nom, nb_logements: n, gabarit_demande: gab, logements_sociaux_exiges: exiges, logements_sociaux_prevus: prevus, stationnement_places: places, stationnement_detail: detail,
      incoherent: !vide && raisons.length > 0, raisons: vide ? ['aucun nombre de logements ni gabarit : rien à vérifier.'] : raisons };
  });
  for (const p of programmes) {
    if (p.logements_sociaux_exiges !== null) a_citer[`${p.nom} — logements sociaux exigés`] = `${fr(p.logements_sociaux_exiges)}`;
    if (p.stationnement_places !== null) a_citer[`${p.nom} — stationnement`] = `${fr(p.stationnement_places)} places`;
  }
  return {
    surface_terrain_m2: S, source_surface: typeof e.source_surface === 'string' && e.source_surface.trim() ? e.source_surface.trim().slice(0, 200) : null,
    gabarit: { hauteur_max_m: h, mesure: h !== null ? LIBELLE_MESURE[mesure] : null, hauteur_etage_m: HAUTEUR_ETAGE_M, niveaux_max: niveaux, gabarit_max: gabaritMax, calcul: calculGabarit, source: h !== null ? (citer(e.hauteur_max_m) ?? SANS_ARTICLE) : null },
    emprise: { emprise_max_m2: empMax, pleine_terre_min_m2: ptMin, emprise_retenue_m2: empRetenue, limitee_par: limitee, calcul: calcEmp },
    surface_plancher_brute_max_m2: sdpBrute, programmes, regles_citees: regles, hypotheses, manquants, a_citer,
    ...(opts.chatFaisa2 && h !== null && h > 0 && niveaux !== null
      ? { gabarit_options: optionsGabarit(h, mesure, niveaux, empRetenue, Array.isArray(e.programmes) ? e.programmes.slice(0, 3) : []) } : {}),
  };
}

/* ───────────────────────── Outil ───────────────────────── */

const REGLE_SCHEMA = (desc: string) => ({
  type: 'object', description: desc,
  properties: { valeur: { type: 'number' }, article: { type: 'string', description: 'Article du règlement tel que lu (ex. « UC 9 »).' }, page: { type: 'string', description: 'Page du règlement tel que lue.' } },
  required: ['valeur'],
});

export const OUTIL_CALCULER_CAPACITE_DEF: OutilDef = {
  name: OUTIL_CALCULER_CAPACITE,
  description: 'CAPACITÉ RÉGLEMENTAIRE d’un terrain, CALCULÉE PAR LE CODE à partir des règles LUES (get_parcel_plu, règlement) : ' +
    'gabarit maximal (nombre de niveaux déduit de la hauteur à 3 m par niveau, comme le moteur 3D : 7 m → R+1), emprise maximale et ' +
    'pleine terre en m², surface de plancher BRUTE (plafond théorique, reculs non appliqués), et pour chaque programme à vérifier ' +
    '(au plus 3) : logements sociaux exigés, stationnement, incohérences (gabarit au-dessus de la hauteur, seuil de mixité contredit). ' +
    'À appeler AU LIEU de tout calcul de tête (emprise × %, logements × places, niveaux depuis une hauteur). Ce n’est PAS une variante ' +
    'de projet : les variantes viennent du Studio (generer-variantes). Chaque règle passée avec son article et sa page tels que lus ; ' +
    'une règle non lue ne se passe pas. Aucun coût, aucune écriture.',
  input_schema: {
    type: 'object',
    properties: {
      surface_terrain_m2: { type: 'number', description: 'Surface du terrain (contenance cadastrale lue par un outil, ou donnée par l’utilisateur).' },
      source_surface: { type: 'string', description: 'D’où vient la surface (outil, cadastre, utilisateur).' },
      hauteur_max_m: {
        type: 'object', description: 'Hauteur maximale du règlement.',
        properties: { valeur: { type: 'number' }, mesure: { type: 'string', enum: ['egout', 'acrotere', 'faitage', 'totale', 'non_precisee'] }, article: { type: 'string' }, page: { type: 'string' } },
        required: ['valeur'],
      },
      niveaux_max: REGLE_SCHEMA('Nombre maximal de niveaux SI le règlement en fixe un (sinon ne pas passer).'),
      emprise_sol_max_pct: REGLE_SCHEMA('Emprise au sol maximale en % de l’unité foncière.'),
      pleine_terre_min_pct: REGLE_SCHEMA('Pleine terre minimale en % de l’unité foncière.'),
      stationnement: {
        type: 'object', description: 'Règle de stationnement des logements.',
        properties: {
          places_par_logement: { type: 'number' }, places_par_logement_social: { type: 'number' },
          visiteurs_une_place_pour_n_logements: { type: 'number', description: '« 1 place visiteur pour 3 logements » → 3.' },
          article: { type: 'string' }, page: { type: 'string' },
        },
        required: ['places_par_logement'],
      },
      mixite_sociale: {
        type: 'object', description: 'Servitude de mixité sociale du règlement.',
        properties: {
          part_lls_pct: { type: 'number', description: 'Part minimale de logements locatifs sociaux, en %.' },
          a_partir_de_logements: { type: 'number', description: 'Seuil (nombre de logements) à partir duquel la règle s’applique.' },
          article: { type: 'string' }, page: { type: 'string' },
        },
        required: ['part_lls_pct'],
      },
      programmes: {
        type: 'array', maxItems: 3, description: 'Programmes à VÉRIFIER (ceux de l’utilisateur, ou celui que tu envisages) : le code dit ce qu’ils exigent et s’ils se contredisent.',
        items: { type: 'object', properties: { nom: { type: 'string' }, nb_logements: { type: 'number' }, nb_logements_sociaux: { type: 'number' }, gabarit: { type: 'string', description: '« R+1 », « R+2 »…' } } },
      },
    },
    required: ['surface_terrain_m2'],
  },
  available_in_modes: ['quick', 'advanced', 'report'],
};

/** Exécute calculer_capacite (pur). */
export function executerCalculerCapacite(input: Record<string, unknown>, opts: OptionsCapacite = optionsCapaciteEnv()): ResultatOutil {
  const S = nombre(input.surface_terrain_m2);
  if (S === null || S <= 0) {
    return { status: 'error', source: SOURCE_CAPACITE, message: 'Surface du terrain absente ou invalide : lis-la d’abord (contenance cadastrale) ; ne l’estime pas.' };
  }
  const obj = (v: unknown) => (v && typeof v === 'object' && !Array.isArray(v) ? v as Record<string, unknown> : null);
  const regle = <T,>(v: unknown): T | null => { const o = obj(v); return o ? o as unknown as T : null; };
  const c = calculerCapacite({
    surface_terrain_m2: S, source_surface: typeof input.source_surface === 'string' ? input.source_surface : null,
    hauteur_max_m: regle<RegleHauteur>(input.hauteur_max_m), niveaux_max: regle<RegleChiffree>(input.niveaux_max),
    emprise_sol_max_pct: regle<RegleChiffree>(input.emprise_sol_max_pct), pleine_terre_min_pct: regle<RegleChiffree>(input.pleine_terre_min_pct),
    stationnement: regle<RegleStationnement>(input.stationnement), mixite_sociale: regle<RegleMixite>(input.mixite_sociale),
    programmes: Array.isArray(input.programmes) ? (input.programmes as unknown[]).map((p) => (obj(p) ?? {}) as ProgrammeAVerifier) : null,
  }, opts);
  const incoherents = c.programmes.filter((p) => p.incoherent);
  return {
    status: 'ok', source: SOURCE_CAPACITE,
    data: {
      ...c,
      consigne: 'Cite ces valeurs telles quelles (« a_citer »), avec l’article de chaque règle (« regles_citees ») ; ne refais aucun calcul. ' +
        'Le gabarit ne dépasse jamais « gabarit.gabarit_max ». Ce n’est pas une variante de projet (les variantes viennent du Studio). ' +
        (incoherents.length ? `Programme(s) INCOHÉRENT(S) : ${incoherents.map((p) => p.nom).join(', ')} — ne les présente pas ; dis pourquoi (« raisons »).` : '') +
        // CHAT-FAISA-2 (éteint : rien n'est ajouté) : lectures du gabarit, jamais tranchées.
        (c.gabarit_options ? ` Point de mesure : ${c.gabarit_options.point_de_mesure}. Lectures du gabarit (« gabarit_options ») : ne retiens AUCUNE d’office ` +
          '(ni une hauteur d’un autre secteur ou d’une dérogation non établie pour la parcelle) ; présente-les avec leur surface de plancher brute, ' +
          (c.gabarit_options.question ? `ou pose UNE question : « ${c.gabarit_options.question} » ; ` : '') +
          'un bilan ne dépasse jamais la surface de plancher de la lecture retenue PAR L’UTILISATEUR.' : ''),
    },
  };
}

/* ───────────────────────── Intention du message (sans IA) ───────────────────────── */

const norm = (t: string | null | undefined) => (t ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

/** « Que puis-je construire ? », « quoi construire », « capacité constructible », « combien de logements ». Pure. */
export function demandeQueConstruire(texte: string | null | undefined): boolean {
  const s = norm(texte);
  return /\b(que|quoi|qu.est-ce que)\b[^.?!\n]{0,40}\bconstruire\b/.test(s)
    || /\bcapacite (constructi|reglementaire|du terrain)/.test(s)
    || /\bpotentiel (constructible|de construction)/.test(s)
    || /\bcombien de logements\b/.test(s);
}

/** Variantes de PROJET demandées (« génère 3 variantes », « propose-moi des variantes ») — pas les variantes de façade. Pure. */
export function demandeVariantes(texte: string | null | undefined): boolean {
  const s = norm(texte);
  if (/variantes? de (facade|couleur|materiau|toiture)/.test(s)) return false;
  return /\bvariantes\b/.test(s) || /\b(\d|deux|trois|quatre|plusieurs|des)\s+(scenarios|options) de (projet|programme)/.test(s);
}

/** Outils ajoutés au tour « que construire / variantes » (ceux que la consigne fait appeler). */
export const OUTILS_CONSTRUIRE: readonly string[] = [
  OUTIL_CALCULER_CAPACITE, 'get_parcel_plu', 'get_parcel_summary', 'get_risks_georisques', 'get_ppr_detail',
  'studio_preparer_3d', 'proposer_mission',
];

/** Consigne du parcours « que puis-je construire / variantes » (ajoutée au prompt seulement quand le message le demande). */
export function consigneConstruire(variantes: boolean): string {
  return [
    'ORCH-3 — « QUE PUIS-JE CONSTRUIRE ? »' + (variantes ? ' + VARIANTES' : '') + ' (ce message). Cette consigne PRIME sur la règle 4sexdecies-bis : aucun scénario, aucune variante et aucun programme ne s’écrivent en texte libre.',
    '0. TERRAIN : une référence cadastrale ou une adresse désigne le terrain (adresse → get_parcelle_depuis_adresse d’abord). Sans lieu, pose seulement la question de la règle 2 (où se trouve ce terrain ?) et n’agis pas. Appelle en PARALLÈLE dans le même tour ce qui ne dépend de rien : get_parcel_plu, get_parcel_summary (surface), get_risks_georisques, get_ppr_detail, projet_etat.',
    '1. RÈGLES : chaque règle citée avec son article et sa page tels que lus dans get_parcel_plu ; une règle absente des pages lues est « non trouvée dans les pages lues », jamais complétée de mémoire. Mixité sociale : cite l’article et la page lus (« art. UC 2, p. 24 ») ; si tu ne les retrouves pas dans les pages lues, écris « article non retrouvé dans les pages lues : à vérifier » — ne change jamais le pourcentage sans source.',
    '2. RISQUES : get_risks_georisques et get_ppr_detail (parcelle ou coordonnées) ; cite leur source (Géorisques, GASPAR) et le statut rendu (approuvé, prescrit, dans le périmètre ou non). La MÉMOIRE DU PROJET n’est JAMAIS la source d’un risque, d’un PPR ni d’une règle : outil indisponible → « risque non vérifié (outil indisponible) ».',
    '3. CAPACITÉ : calculer_capacite avec la surface (outil) et les règles lues (valeur, article, page). Gabarit (niveaux), emprise, pleine terre, logements sociaux exigés et stationnement se citent depuis « a_citer » — AUCUN calcul de tête (ni « surface × % », ni « logements × places »). N’écris jamais un R+n au-dessus de gabarit.gabarit_max.',
    variantes
      ? '4. VARIANTES : elles viennent du STUDIO, jamais de toi. projet_etat ; aucune 3D préparée dans cette conversation (programme absent) → studio_preparer_3d (idu de la parcelle) ; « PAS ENCORE DE CONCEPTION » → proposer_mission (type « conception », idu) et dis que les variantes seront générées sur cette conception ; 3D prête → studio_commande generer-variantes, puis studio_attendre, puis cite les variantes RENDUES (compte rendu, analyse_variantes) avec leurs chiffres tels quels. Studio fermé (« en_attente ») ou commande refusée : dis-le en une phrase (la commande attend l’ouverture du Studio : « Ouvrir la 3D préparée ») et n’écris AUCUNE variante à la place.'
      : '4. PROGRAMME : un programme que tu envisages n’est pas une variante ; s’il est utile, vérifie-le par calculer_capacite (programmes) et propose les variantes du Studio (« génère 3 variantes »).',
    '5. COHÉRENCE : tout programme décrit (le tien ou celui de l’utilisateur) passe par calculer_capacite (programmes) ; un programme « incoherent » ne se présente pas, sa raison se dit. Jamais deux nombres de logements ni deux seuils différents pour une même option.',
    '6. FIN : ce qui est fait, ce qui attend (Studio, accord, mission), UNE action suivante ; au plus UNE question.',
  ].join('\n');
}

/* ───────────────────────── Garde : variantes rédigées sans le Studio ───────────────────────── */

/** Le texte présente-t-il au moins deux variantes / scénarios RÉDIGÉS (titres « Variante 1 », « Scénario B », « Option 2 ») ? Pure. */
export function variantesRedigees(texte: string | null | undefined): boolean {
  const titres = (texte ?? '').match(/^\s*(?:#{1,6}\s*|\*\*|\d+[.)]\s*\**)?\s*(?:variante|sc[ée]nario|option)\s+(?:n°\s*)?(?:\d+|[A-C])\b/gimu) ?? [];
  return titres.length >= 2;
}

/** generer-variantes est-il parti (studio_commande « ok ») dans ce tour ? Pure. */
export function variantesDuStudio(appels: ReadonlyArray<{ name: string; input?: unknown; status?: string }>): boolean {
  return appels.some((a) => a.name === 'studio_commande' && (a.input as Record<string, unknown> | undefined)?.commande === 'generer-variantes' && a.status !== 'error');
}

export const AVIS_VARIANTES_REDIGEES = '\n\n_[Contrôle Mimmoza : les variantes ci-dessus sont rédigées par l’assistant, elles n’ont pas été générées ni calculées ' +
  'par le Studio. Ne les utilisez pas telles quelles : demandez « génère les variantes dans le Studio ».]_';
