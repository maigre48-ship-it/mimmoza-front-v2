// supabase/functions/copilot-chat/agent/variantes-programme.ts
// =============================================================
// FAISABILITE-VARIANTES-1 (07/12/2026) — « propose trois programmes et sélectionne celui présentant le meilleur compromis
// entre rentabilité et qualité architecturale ». Avant : aucun outil ne chiffrait plusieurs programmes ; la règle
// 4sexdecies-bis faisait RÉDIGER « deux ou trois scénarios » par le modèle, sans marge ; calculer_bilan_financier ne
// prend qu'un programme dont le modèle choisit la SDP ; le parcours ORCH-3 ne reconnaît pas « trois programmes ».
//
// Outil `comparer_trois_programmes` (module PUR : aucun réseau, aucune base, aucune horloge) :
//   1. plafond de surface de plancher = capacité réglementaire du CODE (calculerCapacite, ORCH-3), plafonné par
//      l'enveloppe de la synthèse d'urbanisme si elle est fournie (reculs appliqués) ;
//   2. trois programmes DÉTERMINISTES (taux d'utilisation du plafond et typologies documentés, [H]) : surfaces
//      (SDP, SHAB, logements par typologie), emprise, logements sociaux exigés et stationnement (calculerCapacite) ;
//   3. un bilan par programme par le MOTEUR UNIQUE (bilanProgramme, BILAN-2 ; décisions D1 SHAB/SDP 0,85 et
//      D2 commercialisation 5 % comprises), TRI du moteur, charge foncière admissible (inversion du moteur) ;
//   4. comparaison, recommandation selon une RÈGLE ÉCRITE (jamais de calcul du modèle), question de validation.
// Derrière l'interrupteur COPILOT_VARIANTES_PROGRAMME=actif (ÉTEINT par défaut) : éteint, l'outil n'est ni dans
// TOOLS, ni proposé, ni exécuté — goldens, registre et prompt système inchangés (patron de COPILOT_SYNTHESE_URBANISME).
// Implantation et volumétrie 3D : le Studio (programme_studio de la variante validée), voir le journal § 5.
// =============================================================
import { valeurInterrupteur } from '../../_shared/config/interrupteurs.ts';
import { calculerCapacite, fr, HAUTEUR_ETAGE_M, OUTIL_CALCULER_CAPACITE_DEF, type RegleChiffree, type RegleHauteur, type RegleMixite, type RegleStationnement } from './capacite.ts';
import { bilanProgramme, DEFAUTS_PROGRAMME, enEuros, enPct, entreesDepuisProgramme, estIleDeFrance, type EntreesProgramme, type ResultatProgramme } from '../../_shared/finance/bilan/programme.ts';
import { calculerBilanUnique } from '../../_shared/finance/bilan/moteur.ts';
import { chargeFonciereMaximale } from '../../_shared/finance/bilan/inversion.ts';
import { DEFAUTS } from '../../_shared/finance/bilan/defauts.ts';
import type { OutilDef, ResultatOutil } from './types.ts';

export const INTERRUPTEUR_VARIANTES_PROGRAMME = 'COPILOT_VARIANTES_PROGRAMME';
export const OUTIL_VARIANTES_PROGRAMME = 'comparer_trois_programmes';
export const SOURCE_VARIANTES_PROGRAMME = 'Mimmoza · trois programmes comparés (calcul du code : capacité réglementaire + moteur de bilan unique)';

/** SEULE la valeur exacte « actif » allume l'outil. */
export function variantesProgrammeActif(lire: (k: string) => string | undefined): boolean {
  return valeurInterrupteur(lire, INTERRUPTEUR_VARIANTES_PROGRAMME) === 'actif';
}

/* ───────────────────────── Hypothèses des trois programmes ([H], documentées) ───────────────────────── */

export type Typo = 'T1' | 'T2' | 'T3' | 'T4' | 'T5';
/** Surfaces habitables par typologie : DEFAULT_SURFACES de src/spaces/promoteur/store/promoteurProgramme.store.ts. */
export const SURFACES_TYPOLOGIES: Readonly<Record<Typo, number>> = { T1: 35, T2: 50, T3: 68, T4: 85, T5: 105 };
export const SOURCE_SURFACES_TYPOLOGIES = '[H] surfaces habitables par typologie du programme du site (promoteurProgramme.store.ts, DEFAULT_SURFACES : T1 35, T2 50, T3 68, T4 85, T5 105 m²)';
/** Surface d'une place de stationnement en surface, circulation comprise. */
export const SURFACE_PLACE_M2 = 25;
export const SOURCE_SURFACE_PLACE = '[H] ordre de grandeur courant : place de 2,5 × 5 m plus sa part de voie de desserte ≈ 25 m² — à remplacer par le plan de masse';

export interface DefinitionVariante {
  readonly code: 'A' | 'B' | 'C';
  readonly nom: string;
  /** Part du plafond de surface de plancher utilisée. */
  readonly utilisation: number;
  /** Répartition des logements (part du nombre de logements). */
  readonly mix: Readonly<Partial<Record<Typo, number>>>;
  readonly intention: string;
}
/** Ordre = densité croissante (A la moins dense). */
export const VARIANTES: readonly DefinitionVariante[] = [
  { code: 'A', nom: 'Densité prudente, grands logements', utilisation: 0.6, mix: { T3: 0.4, T4: 0.4, T5: 0.2 },
    intention: 'emprise réduite (plus d’espaces libres), familles, marge de manœuvre sous le plafond réglementaire' },
  { code: 'B', nom: 'Densité médiane, typologies équilibrées', utilisation: 0.8, mix: { T2: 0.3, T3: 0.4, T4: 0.3 },
    intention: 'compromis entre surface vendue et espaces libres' },
  { code: 'C', nom: 'Densité maximale autorisée, logements compacts', utilisation: 1, mix: { T1: 0.1, T2: 0.4, T3: 0.4, T4: 0.1 },
    intention: 'tout le plafond théorique : surface vendue maximale, aucune marge sous les règles' },
];
export const SOURCE_UTILISATION = '[H] taux d’utilisation du plafond de surface de plancher retenus pour encadrer le champ des possibles (60 %, 80 %, 100 %) — convention de cet outil, à ajuster';

/* ───────────────────────── Lecture des entrées ───────────────────────── */

const fini = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const nombre = (v: unknown): number | null => {
  if (fini(v)) return v;
  if (typeof v === 'string' && v.trim() !== '') { const n = Number(v.replace(/\s/g, '').replace(',', '.')); return Number.isFinite(n) ? n : null; }
  return null;
};
const obj = (v: unknown): Record<string, unknown> | null => (v && typeof v === 'object' && !Array.isArray(v) ? v as Record<string, unknown> : null);
const txt = (v: unknown, max = 200): string | null => (typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : null);
/** { valeur, source } : valeur positive lue, sinon null. */
function valeurSourcee(v: unknown): { valeur: number; source: string | null } | null {
  const o = obj(v);
  const n = o ? nombre(o.valeur) : nombre(v);
  return n !== null && n > 0 ? { valeur: n, source: o ? txt(o.source) : null } : null;
}
const m2 = (v: number) => `${fr(v, 1)} m²`;

/* ───────────────────────── Répartition par typologie (code) ───────────────────────── */

/**
 * Logements par typologie tenant dans `shabMax` : n = ⌊shabMax ÷ surface moyenne pondérée⌋, répartition au plus fort
 * reste (ordre T1 → T5 à égalité), puis on retire un logement de la plus grande typologie tant que la somme dépasse.
 * Pure et déterministe.
 */
export function repartirTypologies(shabMax: number, mix: Readonly<Partial<Record<Typo, number>>>): { comptes: Partial<Record<Typo, number>>; logements: number; shab_m2: number } {
  const cles = (Object.keys(SURFACES_TYPOLOGIES) as Typo[]).filter((k) => (mix[k] ?? 0) > 0);
  const total = cles.reduce((s, k) => s + mix[k]!, 0);
  const moyenne = cles.reduce((s, k) => s + mix[k]! / total * SURFACES_TYPOLOGIES[k], 0);
  let n = shabMax > 0 && moyenne > 0 ? Math.floor(shabMax / moyenne + 1e-9) : 0;
  const comptes: Partial<Record<Typo, number>> = {};
  const repartir = (nb: number) => {
    const bruts = cles.map((k) => ({ k, v: nb * mix[k]! / total }));
    for (const b of bruts) comptes[b.k] = Math.floor(b.v + 1e-9);
    let reste = nb - bruts.reduce((s, b) => s + Math.floor(b.v + 1e-9), 0);
    for (const b of [...bruts].sort((x, y) => (y.v - Math.floor(y.v + 1e-9)) - (x.v - Math.floor(x.v + 1e-9)))) { if (reste <= 0) break; comptes[b.k]! += 1; reste--; }
  };
  repartir(n);
  const somme = () => cles.reduce((s, k) => s + (comptes[k] ?? 0) * SURFACES_TYPOLOGIES[k], 0);
  while (n > 0 && somme() > shabMax + 1e-9) {
    const k = [...cles].reverse().find((c) => (comptes[c] ?? 0) > 0)!;
    comptes[k]! -= 1; n--;
  }
  for (const k of cles) if (!comptes[k]) delete comptes[k];
  return { comptes, logements: n, shab_m2: somme() };
}
const typologiesTexte = (c: Partial<Record<Typo, number>>) => (Object.keys(c) as Typo[]).map((k) => `${c[k]} ${k}`).join(', ');

/* ───────────────────────── Calcul ───────────────────────── */

export interface EntreeTroisProgrammes {
  surface_terrain_m2: number; source_surface?: string | null;
  hauteur_max_m?: RegleHauteur | null; niveaux_max?: RegleChiffree | null;
  emprise_sol_max_pct?: RegleChiffree | null; pleine_terre_min_pct?: RegleChiffree | null;
  stationnement?: RegleStationnement | null; mixite_sociale?: RegleMixite | null;
  enveloppe_sdp_brute_m2?: { valeur: number; source?: string | null } | null;
  prix_vente_neuf_eur_m2?: { valeur: number; base?: 'TTC' | 'HT' | null; source?: string | null } | null;
  foncier_eur?: { valeur: number; source?: string | null } | null;
  cout_travaux_eur_m2_sdp?: { valeur: number; source?: string | null } | null;
  prix_lls_eur_m2_ht?: { valeur: number; source?: string | null } | null;
  /** MIXITE-LLS-1 (posé par le SERVEUR, interrupteur COPILOT_URBA_MIXITE) : prix HT PAR LOGEMENT payé par le bailleur, écrit
   *  par l'utilisateur ; converti par variante en € HT/m² SHAB (prix × logements ÷ SHAB : même SHAB moyenne par logement). */
  prix_lls_eur_logement_ht?: { valeur: number; source?: string | null } | null;
  commune_insee?: string | null;
  marge_cible_pct?: number | null;
}

export interface VarianteCalculee {
  code: 'A' | 'B' | 'C'; nom: string; intention: string; disponible: boolean; motif_indisponible: string | null;
  surfaces: null | {
    utilisation_plafond_pct: number; sdp_m2: number; niveaux: number; gabarit: string; hauteur_indicative_m: number;
    emprise_m2: number; espaces_libres_m2: number; espaces_libres_pct: number; shab_theorique_m2: number; shab_vendue_m2: number;
    logements: number; typologies: Partial<Record<Typo, number>>; surface_moyenne_logement_m2: number; part_t4_plus_pct: number;
    logements_sociaux: number; stationnement_places: number | null; stationnement_detail: string | null;
    stationnement_surface_m2: number | null; surface_libre_hors_pleine_terre_m2: number;
  };
  bilan: null | {
    statut: ResultatProgramme['statut']; ca_ht_eur: number | null; cout_total_eur: number | null; resultat_eur: number | null; marge_sur_ca_pct: number | null;
    resultat_stress_eur: number | null; tri_projet_pct: number | null; tri_motif: string | null;
    charge_fonciere_admissible_eur: number | null; charge_fonciere_motif: string | null; manques: string[]; question: string | null; prix_lls_equilibre_m2_ht_eur: number | null;
  };
  risques: string[]; risques_majeurs: string[];
  programme_studio: null | { nb_logements: number; typologies: Partial<Record<Typo, number>>; shab_cible_m2: number; sdp_cible_m2: number; gabarit: string; stationnement: number | null };
}

export interface ResultatTroisProgrammes {
  plafond: { sdp_brute_m2: number | null; limite_par: string | null; niveaux: number | null; gabarit: string | null; emprise_retenue_m2: number | null; pleine_terre_min_m2: number | null; calcul: string[] };
  variantes: VarianteCalculee[];
  recommandation: { variante: 'A' | 'B' | 'C' | null; niveau: 'ferme' | 'sous_reserve' | 'aucune'; regle: string; texte: string; critere: string };
  question_validation: string;
  hypotheses: string[]; regles_citees: { regle: string; valeur: string; source: string }[]; manquants: string[]; contraintes_non_verifiees: string[];
  tableau_markdown: string;
  a_citer: Record<string, string>;
}

export const REGLE_RECOMMANDATION =
  'Règle de choix (code, dans cet ordre) : (1) écarter les variantes non disponibles, sans bilan calculé, déficitaires ou avec un risque majeur ; ' +
  '(2) parmi les autres, retenir la MOINS DENSE dont la marge sur CA atteint la marge cible et dont le résultat reste positif dans le scénario « ventes −5 % et travaux +10 % » ' +
  '(qualité : plus d’espaces libres, logements plus grands, marge de manœuvre sous les règles) — recommandation « ferme » ; (3) à défaut, la plus forte marge sur CA parmi les variantes restantes — recommandation « sous réserve », l’opération ne tenant pas la marge cible en l’état ; (4) sinon, aucune recommandation.';

export function calculerTroisProgrammes(e: EntreeTroisProgrammes): ResultatTroisProgrammes {
  const S = nombre(e.surface_terrain_m2) ?? 0;
  const regles = {
    surface_terrain_m2: S, source_surface: e.source_surface ?? null, hauteur_max_m: e.hauteur_max_m ?? null, niveaux_max: e.niveaux_max ?? null,
    emprise_sol_max_pct: e.emprise_sol_max_pct ?? null, pleine_terre_min_pct: e.pleine_terre_min_pct ?? null, stationnement: e.stationnement ?? null, mixite_sociale: e.mixite_sociale ?? null,
  };
  const cap = calculerCapacite(regles);
  const hypotheses = [...cap.hypotheses];
  const manquants = [...cap.manquants];
  const contraintes: string[] = [];
  const calcul = [...cap.emprise.calcul];
  if (cap.gabarit.calcul) calcul.unshift(cap.gabarit.calcul);
  // ── Plafond : capacité du code, plafonnée par l'enveloppe (reculs appliqués) si elle est fournie ──
  const env = valeurSourcee(e.enveloppe_sdp_brute_m2);
  let plafond = cap.surface_plancher_brute_max_m2;
  let limite: string | null = plafond !== null ? `capacité réglementaire (emprise retenue × niveaux, reculs non appliqués)` : null;
  if (env && (plafond === null ? cap.gabarit.niveaux_max : true)) {
    if (plafond === null || env.valeur < plafond) { plafond = Math.round(env.valeur); limite = `enveloppe constructible${env.source ? ` (${env.source})` : ''}`; }
    calcul.push(`enveloppe constructible fournie : ${m2(env.valeur)}${env.source ? ` (${env.source})` : ''}`);
  } else if (!env) contraintes.push('Reculs (voies, limites séparatives) et prospects non appliqués : aucune enveloppe constructible fournie — les surfaces sont des plafonds théoriques, l’implantation 3D les réduira.');
  const niveaux = cap.gabarit.niveaux_max && cap.gabarit.niveaux_max >= 1 ? cap.gabarit.niveaux_max : null;
  const motifPlafond = niveaux === null
    ? 'non disponible : hauteur maximale (ou nombre de niveaux) non lue dans le règlement — gabarit non déduit, aucune surface ne peut être calculée'
    : plafond === null ? 'non disponible : emprise au sol maximale et pleine terre non lues — surface de plancher non calculée' : null;

  // ── Prix, foncier, coûts : valeurs sourcées passées par le modèle (jamais inventées) ──
  const prix = valeurSourcee(e.prix_vente_neuf_eur_m2);
  const base = obj(e.prix_vente_neuf_eur_m2)?.base === 'HT' ? 'HT' : obj(e.prix_vente_neuf_eur_m2)?.base === 'TTC' ? 'TTC' : undefined;
  const foncier = valeurSourcee(e.foncier_eur);
  const cout = valeurSourcee(e.cout_travaux_eur_m2_sdp);
  const prixLls = valeurSourcee(e.prix_lls_eur_m2_ht);
  const margeCible = fini(e.marge_cible_pct) && e.marge_cible_pct > 0 && e.marge_cible_pct < 100 ? e.marge_cible_pct : DEFAUTS.margeCiblePctCa.valeur;
  if (!prix) manquants.push('prix de vente du NEUF au m² (aucune vente neuve lue, aucun prix donné) : bilans non calculés — l’ancien n’est jamais converti en neuf');
  if (!foncier) manquants.push('prix du terrain : marge non calculée, charge foncière admissible donnée à la place');
  if (!e.stationnement) contraintes.push('Stationnement : aucune règle passée (non lue ou absente) — non vérifié.');
  if (!e.mixite_sociale) contraintes.push('Mixité sociale : aucune règle passée (non lue ou absente) — à vérifier dans le règlement et le PLH.');
  contraintes.push('Risques, servitudes, ABF, OAP : non vérifiés par cet outil — les reprendre des outils de risques et d’urbanisme.');
  contraintes.push('Qualité architecturale (orientation, vues, façades, insertion) : non mesurée par le code ; les indicateurs donnés (espaces libres, taille des logements) en sont des approximations, à apprécier sur l’implantation 3D.');
  hypotheses.push(`${SOURCE_UTILISATION}.`, `${SOURCE_SURFACES_TYPOLOGIES}.`, `${SOURCE_SURFACE_PLACE}.`,
    `Ratio SHAB/SDP ${String(DEFAUTS_PROGRAMME.ratioShabSdp.valeur).replace('.', ',')} (décision D1) ; commercialisation ${DEFAUTS.commercialisationPctCa.valeur} % du CA (décision D2) ; marge cible ${fr(margeCible, 1)} % du CA${fini(e.marge_cible_pct) ? ' (donnée)' : ' ([H] défaut du moteur de bilan)'}.`,
    'Emprise d’une variante = SDP ÷ niveaux (même gabarit pour les trois) ; hauteur indicative = niveaux × hauteur d’étage.');

  const ptMin = cap.emprise.pleine_terre_min_m2;
  const brutes = VARIANTES.map((v) => {
    if (motifPlafond || plafond === null || niveaux === null) return { v, sdp: 0, rep: null as null | ReturnType<typeof repartirTypologies>, motif: motifPlafond ?? 'non disponible' };
    const sdp = Math.round(plafond * v.utilisation);
    const rep = repartirTypologies(sdp * DEFAUTS_PROGRAMME.ratioShabSdp.valeur, v.mix);
    return { v, sdp, rep, motif: rep.logements < 1 ? 'non disponible : surface trop faible pour un logement de cette typologie' : null };
  });
  // Logements sociaux exigés et stationnement : calculerCapacite (même code que calculer_capacite).
  const verif = calculerCapacite({ ...regles, programmes: brutes.map((b) => ({ nom: b.v.code, nb_logements: b.rep && b.rep.logements >= 1 ? b.rep.logements : null, ...(e.mixite_sociale?.a_partir_de_sdp || e.mixite_sociale?.tranche_rehabilitation || e.stationnement?.une_place_pour_m2_sdp ? { sdp_m2: b.sdp } : {}) })) }).programmes;

  const variantes: VarianteCalculee[] = brutes.map((b, i) => {
    const vide: VarianteCalculee = { code: b.v.code, nom: b.v.nom, intention: b.v.intention, disponible: false, motif_indisponible: b.motif, surfaces: null, bilan: null, risques: [], risques_majeurs: [], programme_studio: null };
    if (b.motif || !b.rep || niveaux === null) return vide;
    const rep = b.rep;
    const emprise = Math.round(b.sdp / niveaux);
    const libres = Math.max(0, Math.round(S - emprise));
    const p = verif[i];
    const lls = p?.logements_sociaux_exiges ?? 0;
    // MIXITE-LLS-1 : prix par logement (absent interrupteur éteint) → € HT/m² SHAB de cette variante.
    const parLogement = !prixLls ? valeurSourcee(e.prix_lls_eur_logement_ht) : null;
    const prixLlsV = prixLls ?? (parLogement && rep.shab_m2 > 0 ? { valeur: Math.round(parLogement.valeur * rep.logements / rep.shab_m2 * 100) / 100, source: `${parLogement.source ?? 'prix par logement'} — ${fr(parLogement.valeur)} € HT par logement converti en € HT/m² SHAB (SHAB moyenne de la variante)` } : null);
    const places = p?.stationnement_places ?? null;
    const horsPt = Math.max(0, Math.round(S - emprise - (ptMin ?? 0)));
    const risques: string[] = [], majeurs: string[] = [];
    const surfPlaces = places !== null ? places * SURFACE_PLACE_M2 : null;
    if (surfPlaces !== null && surfPlaces > horsPt) majeurs.push(`Stationnement : ${places} places × ${SURFACE_PLACE_M2} m² = ${m2(surfPlaces)} à loger, pour ${m2(horsPt)} libres hors emprise${ptMin !== null ? ' et hors pleine terre' : ''} — parking enterré ou sous le bâtiment nécessaire, coût NON compté au bilan.`);
    if (b.v.utilisation >= 1) risques.push('Plafond théorique utilisé en entier : la moindre règle non appliquée (recul, prospect, stationnement) réduit le programme.');
    if (lls > 0 && !prixLlsV) risques.push(`${lls} logement(s) social(aux) exigé(s) sans prix de vente au bailleur : bilan bloqué (prix d’équilibre donné).`);
    const shabMoy = rep.logements ? Math.round(rep.shab_m2 / rep.logements * 10) / 10 : 0;
    const t4 = (rep.comptes.T4 ?? 0) + (rep.comptes.T5 ?? 0);
    const surfaces: NonNullable<VarianteCalculee['surfaces']> = {
      utilisation_plafond_pct: Math.round(b.v.utilisation * 100), sdp_m2: b.sdp, niveaux, gabarit: cap.gabarit.gabarit_max ?? '', hauteur_indicative_m: niveaux * HAUTEUR_ETAGE_M,
      emprise_m2: emprise, espaces_libres_m2: libres, espaces_libres_pct: S > 0 ? Math.round(libres / S * 1000) / 10 : 0,
      shab_theorique_m2: Math.round(b.sdp * DEFAUTS_PROGRAMME.ratioShabSdp.valeur * 100) / 100, shab_vendue_m2: rep.shab_m2,
      logements: rep.logements, typologies: rep.comptes, surface_moyenne_logement_m2: shabMoy, part_t4_plus_pct: rep.logements ? Math.round(t4 / rep.logements * 1000) / 10 : 0,
      logements_sociaux: lls, stationnement_places: places, stationnement_detail: p?.stationnement_detail ?? null, stationnement_surface_m2: surfPlaces, surface_libre_hors_pleine_terre_m2: horsPt,
    };
    // ── Bilan par le moteur unique ──
    const entree: EntreesProgramme = {
      titre: `Programme ${b.v.code} — ${b.v.nom}`, sdpM2: b.sdp, shabM2: rep.shab_m2, nombreLogements: rep.logements,
      prixVenteEurM2: prix?.valeur ?? null, ...(base ? { basePrixVente: base } : {}),
      foncierEur: foncier?.valeur ?? null,
      ...(cout ? { coutTravauxEurM2Sdp: cout.valeur } : {}),
      ...(lls > 0 ? { lls: { nombre: lls, ...(prixLlsV ? { prixEurM2Ht: prixLlsV.valeur } : {}) } } : {}),
      taxeAmenagement: { ileDeFrance: estIleDeFrance(e.commune_insee ?? null) === true },
      ...(fini(e.marge_cible_pct) ? { margeCiblePct: margeCible } : {}),
      provenances: { shabM2: 'outil', nombreLogements: 'outil', prixVenteEurM2: 'etude', foncierEur: 'utilisateur', coutTravauxEurM2Sdp: 'outil', 'lls.nombre': 'outil' },
      sources: {
        shabM2: `typologies de la variante ${b.v.code} (${typologiesTexte(rep.comptes)}), calcul du code`, nombreLogements: `variante ${b.v.code}, calcul du code`,
        prixVenteEurM2: prix?.source ?? 'source non précisée', foncierEur: foncier?.source ?? 'source non précisée', coutTravauxEurM2Sdp: cout?.source ?? 'source non précisée',
        'lls.nombre': 'mixité sociale exigée, calcul du code (calculer_capacite)',
      },
    };
    let bilan: VarianteCalculee['bilan'] = null;
    if (prix) {
      const r = bilanProgramme(entree);
      const stress = r.scenarios?.[3]?.resultat_eur ?? null;
      let tri: number | null = null, triMotif: string | null = null, charge: number | null = null, chargeMotif: string | null = null;
      if (r.statut === 'ok' || (r.statut === 'incomplet' && !foncier && r.manques.length === 0)) {
        const ent = entreesDepuisProgramme(entree).entrees;
        if (r.statut === 'ok') { const t = calculerBilanUnique(ent).tri.projet; tri = t.valeurPct === null ? null : Math.round(t.valeurPct * 10) / 10; triMotif = t.valeurPct === null ? (t.motif ?? 'non calculable') : null; }
        const inv = chargeFonciereMaximale({ ...ent, surfaces: { ...ent.surfaces, terrainM2: S }, margeCiblePctCa: margeCible });
        charge = inv.chargeFonciereMax === null ? null : Math.floor(inv.chargeFonciereMax);
        chargeMotif = inv.motif ?? null;
      }
      // Sans prix du terrain, le moteur compte un foncier à 0 € : résultat, coût et marge ne sont PAS montrés (non disponibles).
      const sansFoncier = !foncier && r.statut === 'ok';
      bilan = sansFoncier ? {
        statut: 'incomplet', ca_ht_eur: r.bilan?.ca_ht_eur ?? null, cout_total_eur: null, resultat_eur: null, marge_sur_ca_pct: null, resultat_stress_eur: null,
        tri_projet_pct: null, tri_motif: 'prix du terrain non disponible', charge_fonciere_admissible_eur: charge, charge_fonciere_motif: chargeMotif,
        manques: ['Prix du terrain'], question: 'Quel est le prix du terrain (ou le prix demandé par le vendeur) ?', prix_lls_equilibre_m2_ht_eur: null,
      } : {
        statut: r.statut, ca_ht_eur: r.bilan?.ca_ht_eur ?? null, cout_total_eur: r.bilan?.cout_total_eur ?? null, resultat_eur: r.bilan?.resultat_eur ?? null,
        marge_sur_ca_pct: r.bilan?.marge_sur_ca_pct ?? null, resultat_stress_eur: stress, tri_projet_pct: tri, tri_motif: triMotif,
        charge_fonciere_admissible_eur: charge, charge_fonciere_motif: chargeMotif, manques: r.manques, question: r.question_unique,
        prix_lls_equilibre_m2_ht_eur: r.bloquant_lls?.prix_lls_equilibre_m2_ht_eur ?? null,
      };
      if (!sansFoncier && r.bilan && r.bilan.resultat_eur <= 0) majeurs.push(`Bilan déficitaire : résultat ${enEuros(r.bilan.resultat_eur)}.`);
      if (!sansFoncier && stress !== null && stress < 0 && r.bilan && r.bilan.resultat_eur > 0) risques.push(`Résultat négatif si les ventes baissent de 5 % et les travaux augmentent de 10 % (${enEuros(stress)}).`);
      if (foncier && charge !== null && charge < foncier.valeur) risques.push(`Prix du terrain (${enEuros(foncier.valeur)}) au-dessus de la charge foncière admissible à ${fr(margeCible, 1)} % de marge (${enEuros(charge)}).`);
    }
    return {
      ...vide, disponible: true, motif_indisponible: null, surfaces, bilan, risques, risques_majeurs: majeurs,
      programme_studio: { nb_logements: rep.logements, typologies: rep.comptes, shab_cible_m2: rep.shab_m2, sdp_cible_m2: b.sdp, gabarit: cap.gabarit.gabarit_max ?? '', stationnement: places },
    };
  });

  // ── Recommandation (règle écrite, jamais le modèle) ──
  const eligibles = variantes.filter((v) => v.disponible && v.bilan?.statut === 'ok' && (v.bilan.resultat_eur ?? 0) > 0 && v.risques_majeurs.length === 0);
  // Marge comparée sur les montants à l'euro (pas sur le pourcentage arrondi affiché).
  const atteintCible = (v: VarianteCalculee) => (v.bilan!.ca_ht_eur ?? 0) > 0 && v.bilan!.resultat_eur! >= v.bilan!.ca_ht_eur! * margeCible / 100;
  const robustes = eligibles.filter((v) => atteintCible(v) && (v.bilan!.resultat_stress_eur ?? -1) >= 0);
  let choix: VarianteCalculee | null = null; let critere: string; let niveau: 'ferme' | 'sous_reserve' | 'aucune' = 'aucune';
  if (robustes.length) { choix = robustes[0]; niveau = 'ferme'; critere = 'la moins dense des variantes qui atteignent la marge cible et restent positives dans le scénario dégradé'; }
  else if (eligibles.length) {
    choix = [...eligibles].sort((a, b) => (b.bilan!.marge_sur_ca_pct! - a.bilan!.marge_sur_ca_pct!) || a.code.localeCompare(b.code))[0]; niveau = 'sous_reserve';
    critere = `SOUS RÉSERVE — aucune variante restante n’atteint ${fr(margeCible, 1)} % de marge en résistant au scénario dégradé : ${eligibles.length > 1 ? `plus forte marge sur CA parmi les ${eligibles.length} variantes restantes` : 'seule variante restante'} ; l’opération ne tient pas la marge cible en l’état`;
  } else critere = 'aucune variante éligible';
  const pourquoiAucune = (): string => {
    if (variantes.every((v) => !v.disponible)) return `Aucune variante calculable : ${variantes[0].motif_indisponible}.`;
    if (!prix) return 'Aucune recommandation : le prix de vente du neuf n’est pas disponible, les bilans ne sont pas calculés.';
    if (!foncier && variantes.some((v) => v.bilan?.charge_fonciere_admissible_eur !== null && v.bilan?.charge_fonciere_admissible_eur !== undefined)) {
      return `Aucune recommandation : le prix du terrain n’est pas disponible. Charge foncière admissible pour ${fr(margeCible, 1)} % de marge : ` +
        variantes.map((v) => `${v.code} ${v.bilan?.charge_fonciere_admissible_eur === null || v.bilan?.charge_fonciere_admissible_eur === undefined ? 'non disponible' : v.bilan.charge_fonciere_admissible_eur === 0 && v.bilan.charge_fonciere_motif ? '0 € (marge cible inatteignable même avec un terrain gratuit)' : enEuros(v.bilan.charge_fonciere_admissible_eur)}`).join(', ') + '.';
    }
    const q = variantes.find((v) => v.bilan?.question)?.bilan?.question;
    if (variantes.some((v) => v.bilan && v.bilan.statut !== 'ok')) return `Aucune recommandation : bilans non calculés (${variantes.flatMap((v) => v.bilan?.manques ?? []).filter((x, k, t) => t.indexOf(x) === k).join(' ; ')})${q ? `. Question : ${q}` : '.'}`;
    return 'Aucune recommandation : toutes les variantes calculées sont déficitaires ou portent un risque majeur.';
  };
  let texte: string;
  if (choix) {
    const b = choix.bilan!, s = choix.surfaces!;
    const autres = variantes.filter((v) => v !== choix && v.disponible).map((v) => {
      const raison = v.risques_majeurs[0]?.replace(/\.$/, '') ?? (v.bilan?.statut !== 'ok' ? 'bilan non calculé' : !atteintCible(v) ? `marge ${enPct(v.bilan.marge_sur_ca_pct ?? 0)} sous la cible` : (v.bilan.resultat_stress_eur ?? 0) < 0 ? 'résultat négatif dans le scénario dégradé' : 'plus dense pour un gain de marge non nécessaire');
      return `${v.code} écartée : ${raison}`;
    });
    texte = `Variante ${choix.code} (${choix.nom}) ${niveau === 'ferme' ? 'recommandée' : 'retenue par défaut'} — ${critere}. ${s.logements} logements (${typologiesTexte(s.typologies)}), ${m2(s.sdp_m2)} de SDP, ${fr(s.espaces_libres_pct, 1)} % du terrain non bâti ; ` +
      `résultat ${enEuros(b.resultat_eur!)}, marge ${enPct(b.marge_sur_ca_pct!)} du CA HT (cible ${fr(margeCible, 1)} %), ${enEuros(b.resultat_stress_eur ?? 0)} si ventes −5 % et travaux +10 %. ` +
      (autres.length ? `${autres.join(' ; ')}. ` : '') +
      (niveau === 'sous_reserve' && b.charge_fonciere_admissible_eur !== null && foncier
        ? (b.charge_fonciere_admissible_eur === 0 && b.charge_fonciere_motif
          ? `Même avec un terrain gratuit, cette variante n’atteint pas ${fr(margeCible, 1)} % de marge : revoir le programme, le prix de vente ou le coût de construction. `
          : `Pour atteindre ${fr(margeCible, 1)} % de marge, le terrain devrait coûter au plus ${enEuros(b.charge_fonciere_admissible_eur)} contre ${enEuros(foncier.valeur)} : renégocier le foncier ou revoir le programme. `) : '') +
      'Recommandation sous les hypothèses affichées, à confirmer par l’implantation 3D et un professionnel.';
  } else texte = pourquoiAucune();

  // ── Tableau comparatif (construit par le code, à relayer tel quel) ──
  const cell = (v: VarianteCalculee, f: (x: VarianteCalculee) => string | null) => (v.disponible ? (f(v) ?? 'non disponible') : 'non disponible');
  const eur = (n: number | null | undefined) => (n === null || n === undefined ? null : enEuros(n));
  const lignes: [string, (x: VarianteCalculee) => string | null][] = [
    ['Surface de plancher', (x) => m2(x.surfaces!.sdp_m2) + ` (${x.surfaces!.utilisation_plafond_pct} % du plafond)`],
    ['Gabarit / emprise', (x) => `${x.surfaces!.gabarit}, ${m2(x.surfaces!.emprise_m2)}`],
    ['Espaces libres', (x) => `${m2(x.surfaces!.espaces_libres_m2)} (${fr(x.surfaces!.espaces_libres_pct, 1)} %)`],
    ['SHAB vendue', (x) => m2(x.surfaces!.shab_vendue_m2)],
    ['Logements', (x) => `${x.surfaces!.logements} (${typologiesTexte(x.surfaces!.typologies)})${x.surfaces!.logements_sociaux ? `, dont ${x.surfaces!.logements_sociaux} sociaux` : ''}`],
    ['Stationnement', (x) => (x.surfaces!.stationnement_places === null ? null : `${x.surfaces!.stationnement_places} places`)],
    ['CA HT', (x) => eur(x.bilan?.ca_ht_eur)],
    ['Coût total HT', (x) => eur(x.bilan?.cout_total_eur)],
    ['Résultat', (x) => eur(x.bilan?.resultat_eur)],
    ['Marge / CA HT', (x) => (x.bilan?.marge_sur_ca_pct === null || x.bilan?.marge_sur_ca_pct === undefined ? null : enPct(x.bilan.marge_sur_ca_pct))],
    ['Résultat ventes −5 % et travaux +10 %', (x) => eur(x.bilan?.resultat_stress_eur)],
    ['TRI du projet', (x) => (x.bilan?.tri_projet_pct === null || x.bilan?.tri_projet_pct === undefined ? null : enPct(x.bilan.tri_projet_pct))],
    [`Charge foncière admissible (${fr(margeCible, 1)} % de marge)`, (x) => (x.bilan?.charge_fonciere_admissible_eur === 0 && x.bilan.charge_fonciere_motif ? `0 € (${x.bilan.charge_fonciere_motif})` : eur(x.bilan?.charge_fonciere_admissible_eur))],
    ['Risques', (x) => [...x.risques_majeurs.map((r) => `⚠ ${r}`), ...x.risques].join(' ') || 'aucun relevé par le code'],
  ];
  const tableau = [
    `| | ${variantes.map((v) => `${v.code} — ${v.nom}`).join(' | ')} |`, `|---|${variantes.map(() => '---').join('|')}|`,
    ...lignes.map(([l, f]) => `| ${l} | ${variantes.map((v) => cell(v, f).replace(/\|/g, '/')).join(' | ')} |`),
  ].join('\n');

  const a_citer: Record<string, string> = { ...cap.a_citer };
  if (plafond !== null && niveaux !== null) a_citer.plafond_sdp = `${m2(plafond)} (${limite})`;
  for (const v of variantes) {
    if (!v.disponible) { a_citer[`${v.code}.statut`] = v.motif_indisponible ?? 'non disponible'; continue; }
    const s = v.surfaces!;
    a_citer[`${v.code}.sdp`] = m2(s.sdp_m2); a_citer[`${v.code}.shab_vendue`] = m2(s.shab_vendue_m2); a_citer[`${v.code}.logements`] = `${s.logements} (${typologiesTexte(s.typologies)})`;
    if (v.bilan?.resultat_eur !== null && v.bilan?.resultat_eur !== undefined) { a_citer[`${v.code}.resultat`] = enEuros(v.bilan.resultat_eur); a_citer[`${v.code}.marge_sur_ca`] = enPct(v.bilan.marge_sur_ca_pct ?? 0); }
    if (v.bilan?.charge_fonciere_admissible_eur !== null && v.bilan?.charge_fonciere_admissible_eur !== undefined) a_citer[`${v.code}.charge_fonciere_admissible`] = enEuros(v.bilan.charge_fonciere_admissible_eur);
  }
  const question = choix
    ? `Validez-vous la variante ${choix.code} comme programme de travail (${choix.surfaces!.logements} logements, ${m2(choix.surfaces!.sdp_m2)} de SDP)${niveau === 'sous_reserve' ? ', en sachant qu’elle n’atteint pas la marge cible en l’état' : ''} ? Vous pouvez aussi retenir une autre variante ou corriger une hypothèse (prix du terrain, prix de vente, coût de construction) ; l’implantation et la volumétrie 3D seront ensuite préparées sur le programme validé.`
    : variantes.find((v) => v.bilan?.question)?.bilan?.question
      ?? (!prix ? 'À quel prix de vente au m² (TTC) partez-vous pour les logements neufs, ou souhaitez-vous que je lise l’étude de marché du secteur ?'
        : !foncier ? 'Quel est le prix du terrain (ou le prix demandé par le vendeur) ?'
          : niveaux === null ? 'Pouvez-vous m’indiquer la hauteur maximale (ou le nombre de niveaux) du règlement, avec son article ?' : 'Quelle hypothèse souhaitez-vous modifier ?');
  return {
    plafond: { sdp_brute_m2: niveaux !== null ? plafond : null, limite_par: niveaux !== null ? limite : null, niveaux, gabarit: cap.gabarit.gabarit_max, emprise_retenue_m2: cap.emprise.emprise_retenue_m2, pleine_terre_min_m2: ptMin, calcul },
    variantes, recommandation: { variante: choix?.code ?? null, niveau, regle: REGLE_RECOMMANDATION, texte, critere },
    question_validation: question, hypotheses, regles_citees: cap.regles_citees, manquants, contraintes_non_verifiees: contraintes, tableau_markdown: tableau, a_citer,
  };
}

/* ───────────────────────── Outil ───────────────────────── */

const SOURCEE = (desc: string) => ({ type: 'object', description: desc, properties: { valeur: { type: 'number' }, source: { type: 'string', description: 'Outil ou personne qui a donné la valeur (ex. « get_couts_construction », « utilisateur »).' } }, required: ['valeur'] });
const { programmes: _p, ...REGLES_CAPACITE } = OUTIL_CALCULER_CAPACITE_DEF.input_schema.properties as Record<string, unknown>;

export const OUTIL_VARIANTES_PROGRAMME_DEF: OutilDef = {
  name: OUTIL_VARIANTES_PROGRAMME,
  description:
    'TROIS PROGRAMMES DE LOGEMENTS CHIFFRÉS ET COMPARÉS PAR LE CODE sur un terrain : A densité prudente (grands logements), B médiane, ' +
    'C maximale autorisée (logements compacts). Pour chacun : surface de plancher, SHAB, logements par typologie, emprise, espaces libres, ' +
    'logements sociaux exigés, stationnement, bilan promoteur complet par le moteur unique (CA, coûts, résultat, marge, scénario dégradé, TRI), ' +
    'charge foncière admissible, risques ; puis la variante recommandée selon une RÈGLE ÉCRITE et la question de validation. ' +
    'QUAND : « propose trois programmes », « compare des programmes », « meilleur compromis entre rentabilité et qualité ». ' +
    'AVANT : lis les règles (get_parcel_plu ou synthese_urbanisme : valeur, article, page), la surface (get_parcel_summary), le prix du NEUF ' +
    '(get_etude_marche / get_dvf_comparables : ventes neuves seulement, jamais l’ancien) et le coût de construction (get_couts_construction) ; ' +
    'passe chaque valeur avec sa source ; une valeur non lue ne se passe pas (elle sera « non disponible »). ' +
    'APRÈS : recopie « tableau_markdown », « recommandation.texte » et « question_validation » tels quels ; AUCUN calcul, aucun autre chiffre. Gratuit.',
  input_schema: {
    type: 'object',
    properties: {
      ...REGLES_CAPACITE,
      enveloppe_sdp_brute_m2: SOURCEE('Surface de plancher brute de l’enveloppe constructible de synthese_urbanisme (reculs appliqués), si elle a été calculée.'),
      prix_vente_neuf_eur_m2: {
        type: 'object', description: 'Prix de vente des logements NEUFS au m² habitable (médiane DVF du neuf, ou prix donné par l’utilisateur).',
        properties: { valeur: { type: 'number' }, base: { type: 'string', enum: ['TTC', 'HT'] }, source: { type: 'string' } }, required: ['valeur'],
      },
      foncier_eur: SOURCEE('Prix du terrain en euros (donné par l’utilisateur ou le vendeur).'),
      cout_travaux_eur_m2_sdp: SOURCEE('Coût de construction HT au m² de SDP (get_couts_construction ou utilisateur).'),
      prix_lls_eur_m2_ht: SOURCEE('Prix HT au m² habitable payé par le bailleur pour les logements sociaux, s’il est connu.'),
      commune_insee: { type: 'string', description: 'Code INSEE de la commune (taxe d’aménagement en Île-de-France).' },
      marge_cible_pct: { type: 'number', description: 'Marge cible en % du CA HT, si l’utilisateur l’a donnée.' },
    },
    required: ['surface_terrain_m2'],
  },
  available_in_modes: ['quick', 'advanced', 'report'],
};

/** Liste ajoutée à TOOLS : vide si l'interrupteur est éteint. */
export function outilsVariantesProgramme(lire: (k: string) => string | undefined): OutilDef[] {
  return variantesProgrammeActif(lire) ? [OUTIL_VARIANTES_PROGRAMME_DEF] : [];
}

export function executerComparerProgrammes(input: Record<string, unknown>): ResultatOutil {
  const S = nombre(input.surface_terrain_m2);
  if (S === null || S <= 0) return { status: 'error', source: SOURCE_VARIANTES_PROGRAMME, message: 'Surface du terrain absente ou invalide : lis-la d’abord (contenance cadastrale) ; ne l’estime pas.' };
  const r = calculerTroisProgrammes({ ...(input as unknown as EntreeTroisProgrammes), surface_terrain_m2: S, commune_insee: txt(input.commune_insee, 10), marge_cible_pct: nombre(input.marge_cible_pct) });
  return {
    status: 'ok', source: SOURCE_VARIANTES_PROGRAMME,
    data: {
      ...r,
      consigne: 'Présente dans cet ordre : règles utilisées (« regles_citees », avec article et page), plafond, « tableau_markdown » TEL QUEL, ' +
        '« recommandation.texte » TEL QUEL avec sa règle de choix, hypothèses [H], « contraintes_non_verifiees », puis « question_validation » (une seule question). ' +
        'Ne refais aucun calcul et n’écris aucun chiffre absent du résultat ; une valeur « non disponible » le reste. N’écris jamais « conforme ». ' +
        'Les variantes ne sont ni implantées ni dessinées : après validation, propose de préparer la 3D du programme validé (programme_studio).',
    },
  };
}

/* ───────────────────────── Intention du message (sans IA) ───────────────────────── */

const norm = (t: string | null | undefined) => (t ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
/** « propose trois programmes », « compare 3 programmes », « meilleur compromis entre rentabilité et qualité ». Pure. */
export function demandeTroisProgrammes(texte: string | null | undefined): boolean {
  const s = norm(texte);
  return /\b(deux|trois|quatre|plusieurs|des|\d)\s+(programmes|scenarios de programme|variantes de programme|hypotheses de programme)\b/.test(s)
    || /\bcompar\w*\s+(les |des |mes |ces )?(programmes|variantes de programme)\b/.test(s)
    || /\bmeilleur compromis\b[^.?!\n]{0,60}\brentabilit/.test(s);
}
/**
 * ESSAIS-REELS-1 (13/12/2026, interrupteur COPILOT_VARIANTES_CHOIX_SANS_BILAN, posé par variantes-sources.ts) : sans
 * variante recommandée (prix du terrain ou du neuf manquant, toutes déficitaires…), la question de l'outil propose aussi de
 * retenir une variante calculée. Cette phrase n'existe dans aucune sortie quand l'interrupteur est éteint.
 */
export const PHRASE_CHOIX_SANS_BILAN = 'Vous pouvez aussi retenir dès maintenant l’une des variantes calculées comme programme de travail';
const RE_CHOIX_SANS_BILAN = /retenir dès maintenant l.une des variantes calculées comme programme de travail/;

/** La réponse précédente de Mimmo posait la question de validation de cet outil (suite du parcours). Pure. */
export function suiteTroisProgrammes(texteAssistant: string | null | undefined): boolean {
  return /Validez-vous la variante [ABC] comme programme de travail/.test(texteAssistant ?? '') || RE_CHOIX_SANS_BILAN.test(texteAssistant ?? '');
}

/** Outils de lecture utiles au parcours (filtrés ensuite par ce qui est disponible au tour). */
export const OUTILS_TROIS_PROGRAMMES: readonly string[] = [
  OUTIL_VARIANTES_PROGRAMME, 'get_parcel_summary', 'get_parcel_plu', 'synthese_urbanisme', 'get_etude_marche', 'get_dvf_comparables',
  'get_couts_construction', 'get_risks_georisques', 'get_ppr_detail', 'get_parcelle_depuis_adresse',
];

export function consigneTroisProgrammes(): string {
  return [
    'FAISABILITÉ — TROIS PROGRAMMES (ce message). Cette consigne PRIME sur la règle 4sexdecies-bis et sur l’étape « variantes » du parcours « que construire » : aucun programme, aucune surface, aucune marge ne s’écrit en texte libre.',
    '1. TERRAIN : la parcelle du contexte ou celle citée (adresse → get_parcelle_depuis_adresse). Sans terrain, demande lequel et n’agis pas.',
    '2. DONNÉES en parallèle : surface (get_parcel_summary), règles (synthese_urbanisme si disponible, sinon get_parcel_plu), risques (get_risks_georisques, get_ppr_detail), prix du NEUF (get_etude_marche ou get_dvf_comparables), coût de construction (get_couts_construction).',
    `3. CALCUL : ${OUTIL_VARIANTES_PROGRAMME} avec chaque valeur LUE et sa source (règles avec article et page). Une valeur non lue n’est pas passée.`,
    '4. RÉPONSE : étude de marché (chiffres de l’outil de marché avec leur portée et leur date), contraintes réglementaires et risques avec leurs sources, puis le tableau et la recommandation de l’outil TELS QUELS, les hypothèses [H] et les contraintes non vérifiées.',
    '4bis. AUCUN CHIFFRE HORS DES OUTILS : ni prix de vente, ni fourchette, ni ordre de grandeur, ni part de logements sociaux qui ne soit dans une sortie d’outil ou un message de l’utilisateur ; une valeur écartée par l’outil (« provenance ») ne se dit jamais « confirmée » ; une donnée manquante se dit manquante et se demande.',
    '5. FIN : la question de validation de l’outil, et rien d’autre comme question.',
  ].join('\n');
}
