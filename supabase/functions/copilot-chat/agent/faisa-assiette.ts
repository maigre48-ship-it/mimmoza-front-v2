// supabase/functions/copilot-chat/agent/faisa-assiette.ts
// =============================================================
// FAISA-ASSIETTE-1 (15/12/2026, copilot-chat v389) — mission de faisabilité sur une ASSIETTE choisie dans le chat.
//
// Constat en production (Ascain, AI0001 66 m² + AI0002 2 283 m², assiette choisie par l'utilisateur, 12 logements
// R+2, prix foncier donné : 100 000 €) :
//   1. le rapport classait AI0002 (#1) et AI0001 (#2) comme deux terrains CONCURRENTS, chacun avec les 12 logements
//      du programme commun (deux colonnes dans l'Excel du bilan) : l'assiette choisie n'était pas consolidée ;
//   2. le prix d'acquisition donné dans le chat n'arrivait ni au rapport ni à l'Excel (ligne « Prix d'acquisition
//      négocié » vide) ;
//   5. le prix de vente libre retenu (3 500 €/m² SHAB) citait une médiane DVF — ventes de l'ANCIEN ou tous biens
//      confondus — sans le dire : il passait pour un prix du neuf.
//   (4. le devis annonçait 56 à 140 jetons pour un coût réel de 24 : voir devis.ts, `minimumRealiste`.)
//
// Ce module est PUR (aucun réseau, aucune écriture). Il n'invente rien :
//   · l'assiette n'est consolidée que si la DEMANDE la désigne (critères parcel_ids / idus / parcelles / assiette,
//     ou mot « assiette » / « unité foncière » dans l'objectif avec les références des parcelles déposées) ;
//   · la surface consolidée est la SOMME des surfaces déposées (cadastre) ; une surface manquante → surface inconnue,
//     dite dans les limites, jamais devinée ;
//   · le bilan consolidé est RECALCULÉ par le moteur déterministe (calculerChargeFonciere), sur les hypothèses
//     communes et les hypothèses propres déjà déposées pour la parcelle principale ;
//   · le prix d'acquisition vient des critères ou de l'objectif (phrase de l'utilisateur reprise par le modèle), avec
//     sa source ; aucune valeur par défaut ;
//   · le prix de vente libre n'est PAS changé : sa source est qualifiée « ancien / tous biens (DVF), à confirmer pour du
//     neuf » quand rien n'indique un prix du neuf.
//
// INTERRUPTEUR : COPILOT_FAISA_ASSIETTE=actif (ÉTEINT par défaut). Éteint, rien ne change (rapport, devis).
// =============================================================

import { valeurInterrupteur } from '../../_shared/config/interrupteurs.ts';
import { idusDeLaDemande } from './assiette.ts';
import {
  calculerChargeFonciere, lireHypothesesPartielles, type BilanTerrain, type BrouillonRapport,
} from './rapport.ts';

export const INTERRUPTEUR_FAISA_ASSIETTE = 'COPILOT_FAISA_ASSIETTE';

/** SEULE la valeur exacte « actif » allume le lot. */
export function faisaAssietteActif(lire: (k: string) => string | undefined = (k) => (typeof Deno !== 'undefined' ? Deno.env.get(k) : undefined)): boolean {
  return valeurInterrupteur(lire, INTERRUPTEUR_FAISA_ASSIETTE) === 'actif';
}

/** Types de mission dont le rapport compare des terrains (une assiette y est UN terrain). */
export const TYPES_RAPPORT_TERRAINS: readonly string[] = ['faisabilite', 'prospection_fonciere', 'libre', 'etude_marche'];

type Obj = Record<string, unknown>;
const estObj = (v: unknown): v is Obj => !!v && typeof v === 'object' && !Array.isArray(v);
const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const str = (v: unknown): string | null => (typeof v === 'string' && v.trim() ? v.trim() : null);
const milliers = (n: number) => `${n < 0 ? '−' : ''}${String(Math.round(Math.abs(n))).replace(/\B(?=(\d{3})+(?!\d))/g, ' ')}`;
const eur = (n: number) => `${milliers(n)} €`;
const m2 = (n: number) => `${milliers(n)} m²`;
/** Référence courte d'une parcelle (« 64065000AI0002 » → « AI0002 »). */
export const refCourte = (idu: string) => (idu.length > 8 ? idu.slice(-6) : idu);

// ── 1. Assiette de la demande ───────────────────────────────────────────────

/** La demande parle d'une assiette / unité foncière (et pas d'une comparaison). */
const RE_ASSIETTE = /assiette|unit[ée]\s+fonci[èe]re|parcelles?\s+(?:r[ée]unies|regroup[ée]es|group[ée]es|contigu[ëe]s)|terrain\s+(?:r[ée]uni|regroup[ée])/i;

export interface MissionAssiette { type?: string | null; objectif?: string | null; criteres?: unknown }

/**
 * Parcelles de l'assiette choisie (≥ 2), ou null.
 *   · critères `assiette` (liste) → l'assiette, sans autre condition ;
 *   · critères parcel_ids / idus / parcelles (≥ 2) → assiette SEULEMENT si l'objectif ou les critères disent
 *     « assiette » / « unité foncière » / « parcelles réunies » (sinon : terrains à comparer, comportement inchangé) ;
 *   · sinon, objectif qui dit « assiette » et cite ≥ 2 des parcelles déposées (IDU entier ou référence courte AI0001).
 */
export function assietteDeLaMission(m: MissionAssiette, idusDeposes: readonly string[]): string[] | null {
  if (!TYPES_RAPPORT_TERRAINS.includes(String(m.type ?? ''))) return null;
  const c = estObj(m.criteres) ? m.criteres : {};
  const explicite = idusDeLaDemande({ assiette: c.assiette });
  if (explicite.length >= 2) return explicite;
  const texteDemande = `${m.objectif ?? ''}\n${JSON.stringify(c)}`;
  if (!RE_ASSIETTE.test(texteDemande)) return null;
  const listees = idusDeLaDemande({ parcel_ids: c.parcel_ids, idus: c.idus, parcelles: c.parcelles, idu: c.idu });
  if (listees.length >= 2) return listees;
  // Références citées dans l'objectif (« AI0001 + AI0002 »), rapprochées des parcelles déposées par la mission.
  const objectif = (m.objectif ?? '').toUpperCase().replace(/\s+/g, '');
  const citees = [...new Set(idusDeposes)].filter((idu) => objectif.includes(idu) || objectif.includes(refCourte(idu)));
  return citees.length >= 2 ? citees : null;
}

// ── 2. Prix d'acquisition donné par l'utilisateur ───────────────────────────

export interface PrixAcquisition { valeur_eur: number; source: string }

const CLES_PRIX: ReadonlyArray<readonly [string, string]> = [
  ['prix_acquisition_eur', 'prix d’acquisition'], ['prix_acquisition', 'prix d’acquisition'],
  ['prix_negocie_eur', 'prix négocié'], ['prix_negocie', 'prix négocié'],
  ['prix_foncier_eur', 'prix du foncier'], ['prix_foncier', 'prix du foncier'],
  ['prix_terrain_eur', 'prix du terrain'], ['prix_terrain', 'prix du terrain'],
  ['prix_achat_eur', 'prix d’achat'], ['prix_achat', 'prix d’achat'],
  ['cout_foncier_eur', 'coût du foncier'], ['foncier_eur', 'foncier'],
];

/** « 100 000 € », « 100000 », « 100 k€ », « 1,2 M€ » → euros ; null si illisible. */
export function lireMontant(v: unknown): number | null {
  if (typeof v === 'number') return Number.isFinite(v) && v > 0 ? v : null;
  if (typeof v !== 'string') return null;
  const m = /(\d[\d\s  .]*(?:,\d+)?)\s*(k|m|millions?)?\s*(?:€|eur|euros?)?/i.exec(v);
  if (!m) return null;
  const base = Number(m[1].replace(/[\s  .]/g, '').replace(',', '.'));
  if (!Number.isFinite(base) || base <= 0) return null;
  const mult = !m[2] ? 1 : /^k/i.test(m[2]) ? 1e3 : 1e6;
  return Math.round(base * mult);
}

// « prix (foncier | d'acquisition | du terrain | d'achat | négocié) … 100 000 € » ou « 100 000 € (pour le | de) foncier / terrain ».
const RE_PRIX_AVANT = /prix\s+(?:foncier|d['’]\s*acquisition|du\s+(?:terrain|foncier)|d['’]\s*achat|n[ée]goci[ée]|de\s+l['’]\s*assiette)[^0-9€]{0,40}(\d[\d\s  .]*(?:,\d+)?\s*(?:k|m|millions?)?\s*(?:€|eur|euros?))/i;
const RE_PRIX_APRES = /(\d[\d\s  .]*(?:,\d+)?\s*(?:k|m|millions?)?\s*(?:€|eur|euros?))\s*(?:HT\s*)?(?:pour\s+(?:le|l['’])|de|du)\s*(?:foncier|terrain|assiette)/i;

/**
 * Prix d'acquisition donné par l'utilisateur, repris dans les critères (clés usuelles) ou dans l'objectif de la
 * mission (phrase de l'utilisateur). À défaut, `budget_charge_fonciere_eur` (budget foncier dit par l'utilisateur),
 * marqué comme tel. null : aucun prix donné (rien n'est inventé).
 */
export function prixAcquisitionDeLaDemande(criteres: unknown, objectif: string | null | undefined): PrixAcquisition | null {
  const c = estObj(criteres) ? criteres : {};
  for (const [cle, libelle] of CLES_PRIX) {
    const v = lireMontant(c[cle]);
    if (v != null) return { valeur_eur: v, source: `Indiqué par l’utilisateur (${libelle}, critères de la mission)` };
  }
  const t = (objectif ?? '').replace(/[  ]/g, ' ');
  const m = RE_PRIX_AVANT.exec(t) ?? RE_PRIX_APRES.exec(t);
  const v = m ? lireMontant(m[1]) : null;
  if (v != null) return { valeur_eur: v, source: 'Indiqué par l’utilisateur (objectif de la mission)' };
  const budget = lireMontant(c.budget_charge_fonciere_eur);
  if (budget != null) return { valeur_eur: budget, source: 'Budget foncier indiqué par l’utilisateur (critères de la mission : budget_charge_fonciere_eur)' };
  return null;
}

// ── 3. Source du prix de vente libre ────────────────────────────────────────

export const MENTION_PRIX_ANCIEN = 'prix de l’ancien ou tous biens confondus (DVF), à confirmer pour du neuf';
const RE_NEUF = /\bneu(?:f|ve|fs|ves)\b|VEFA|programmes?\s+neufs?|promotion/i;
const RE_DVF = /DVF|m[ée]diane|comparables?|ancien|get_etude_marche|get_dvf|valeurs?\s+fonci[èe]res|march[ée]/i;

/**
 * Source qualifiée du prix de vente libre : une médiane DVF (ventes de l'ancien, ou neuf et ancien mélangés) n'est pas
 * un prix du neuf. Ajoute la mention quand la source cite DVF / une médiane / l'ancien sans parler du neuf, ou quand
 * elle manque. null : rien à changer (déjà qualifiée, ou source « neuf »).
 */
export function sourcePrixQualifiee(source: string | null | undefined, prix: number | null | undefined): string | null {
  if (prix == null) return null;
  const s = (source ?? '').trim();
  if (s.includes(MENTION_PRIX_ANCIEN)) return null;
  if (s && RE_NEUF.test(s) && !/\bancien\b/i.test(s)) return null;
  if (s && !RE_DVF.test(s)) return null;
  return `${s || 'Source non précisée'} — ${MENTION_PRIX_ANCIEN}`.slice(0, 300);
}

// ── 4. Consolidation du rapport ─────────────────────────────────────────────

const ORDRE_VERDICT = ['prioritaire', 'a_etudier', 'indetermine', 'ecarte'];

export interface IssueConsolidation { idu: string; idus: string[]; surface_m2: number | null; limite: string }

/**
 * Remplace, dans un rapport v2 assemblé, les fiches des parcelles de l'assiette par UNE fiche consolidée :
 * surface = somme, parcelles listées, propriétaire(s), contraintes / points / sources réunis, bilan recalculé sur
 * la surface de l'assiette. Le classement ne garde qu'une ligne pour l'assiette. Les autres terrains sont gardés.
 * Mute `r`. null : moins de deux parcelles de l'assiette dans le rapport (rien à consolider).
 */
export function consoliderAssiette(r: Obj, assiette: readonly string[], brouillon: Pick<BrouillonRapport, 'hypotheses_communes' | 'bilans'>): IssueConsolidation | null {
  const terrains = Array.isArray(r.terrains) ? (r.terrains as Obj[]) : [];
  const dans = new Set(assiette);
  const membres = terrains.filter((t) => dans.has(String(t.idu)));
  // Parcelles de l'assiette sans fiche déposée : comptées (surface inconnue), jamais oubliées.
  const sansFiche = assiette.filter((i) => !membres.some((t) => String(t.idu) === i));
  if (membres.length + sansFiche.length < 2 || membres.length === 0) return null;

  // Parcelle principale : celle dont le bilan a été calculé (la plus grande s'il y en a plusieurs), sinon la première.
  const avecBilan = membres.filter((t) => brouillon.bilans[String(t.idu)]);
  const parSurface = (a: Obj, b: Obj) => (num(b.surface_m2) ?? -1) - (num(a.surface_m2) ?? -1);
  const principale = (avecBilan.length ? [...avecBilan].sort(parSurface) : [...membres].sort((a, b) => assiette.indexOf(String(a.idu)) - assiette.indexOf(String(b.idu))))[0];
  const idu = String(principale.idu);
  const ordre = [...assiette];

  const surfaces = ordre.map((i) => num(membres.find((t) => String(t.idu) === i)?.surface_m2));
  const surface = surfaces.every((s): s is number => s != null) ? Math.round(surfaces.reduce((a, b) => a + b, 0)) : null;
  const parcelles = ordre.map((i, k) => ({ idu: i, surface_m2: surfaces[k] }));

  // Propriétaires (dédoublonnés par nom).
  const proprietaires: Obj[] = [];
  for (const t of membres) {
    const p = estObj(t.proprietaire) ? t.proprietaire : null;
    const nom = p ? str(p.nom) : null;
    if (p && nom && !proprietaires.some((x) => String(x.nom).toLowerCase() === nom.toLowerCase())) proprietaires.push({ ...p, idu: t.idu });
  }
  const union = (cle: string) => [...new Set(membres.flatMap((t) => (Array.isArray(t[cle]) ? t[cle] as unknown[] : [])).map((x) => (typeof x === 'string' ? x : JSON.stringify(x))))]
    .map((x) => { try { return x.startsWith('{') ? JSON.parse(x) : x; } catch { return x; } });
  const zones = [...new Set(membres.map((t) => str(t.zonage)).filter((z): z is string => !!z))];
  const verdicts = membres.map((t) => String(t.verdict ?? 'indetermine'));
  const verdict = String(principale.verdict ?? ORDRE_VERDICT.find((v) => verdicts.includes(v)) ?? 'indetermine');

  // Bilan recalculé sur la surface de l'assiette (hypothèses propres de la parcelle principale conservées).
  const bilanPrincipal = brouillon.bilans[idu] as BilanTerrain | undefined;
  const specs = bilanPrincipal ? { ...bilanPrincipal.hypotheses_specifiques } : {};
  const justification = typeof specs.justification === 'string' ? specs.justification : null;
  delete specs.justification;
  const bilan = calculerChargeFonciere(brouillon.hypotheses_communes, lireHypothesesPartielles(specs), surface);
  if (justification && Object.keys(bilan.hypotheses_specifiques).length) bilan.hypotheses_specifiques.justification = justification;

  const libelle = ordre.map(refCourte).join(' + ');
  const fiche: Obj = {
    ...principale,
    idu,
    surface_m2: surface,
    zonage: zones.length === 1 ? zones[0] : zones.length ? zones.join(' + ') : principale.zonage ?? null,
    verdict,
    proprietaire: proprietaires[0] ? (({ idu: _i, ...p }) => p)(proprietaires[0]) : principale.proprietaire ?? null,
    ...(proprietaires.length > 1 ? { proprietaires } : {}),
    contraintes: union('contraintes').slice(0, 20),
    points_forts: union('points_forts').slice(0, 20),
    points_bloquants: union('points_bloquants').slice(0, 20),
    sources: union('sources').slice(0, 30),
    potentiel_logements: num(principale.potentiel_logements) ?? membres.map((t) => num(t.potentiel_logements)).find((x) => x != null) ?? null,
    assiette: { idus: ordre, libelle, parcelles, surface_m2: surface, source: 'Assiette choisie par l’utilisateur (somme des surfaces cadastrales des parcelles)' },
    bilan,
    charge_fonciere_admissible: bilan.charge_fonciere_admissible_ht,
  };

  // Terrains : l'assiette prend la place de sa parcelle la mieux classée ; les autres terrains suivent.
  const autres = terrains.filter((t) => !dans.has(String(t.idu)));
  const rangsMembres = membres.map((t) => num(t.rang)).filter((x): x is number => x != null);
  const rangAssiette = rangsMembres.length ? Math.min(...rangsMembres) : null;
  const tous = [{ t: fiche, rang: rangAssiette }, ...autres.map((t) => ({ t, rang: num(t.rang) }))]
    .sort((a, b) => (a.rang ?? 1e9) - (b.rang ?? 1e9));
  let n = 0;
  r.terrains = tous.map(({ t, rang }) => ({ ...t, rang: rang == null ? null : ++n }));

  // Classement : une seule ligne pour l'assiette.
  if (Array.isArray(r.classement)) {
    const lignes = r.classement as Array<{ rang: number; idu: string; justification: string }>;
    const ligneAssiette = lignes.filter((c) => dans.has(c.idu)).sort((a, b) => a.rang - b.rang);
    const reste = lignes.filter((c) => !dans.has(c.idu));
    const fusion = ligneAssiette.length
      ? [{ rang: ligneAssiette[0].rang, idu, justification: `Assiette ${libelle} : ${ligneAssiette.map((c) => c.justification).filter(Boolean)[0] ?? ''}`.replace(/ : $/, '').slice(0, 600) }]
      : [];
    r.classement = [...fusion, ...reste].sort((a, b) => a.rang - b.rang).map((c, i) => ({ ...c, rang: i + 1 }));
  }

  const limite = `Assiette ${libelle} étudiée comme UN SEUL terrain (choix de l’utilisateur) : surface ${surface != null ? m2(surface) : 'inconnue (surface d’une parcelle non lue)'}`
    + `${surface != null ? ` = ${parcelles.map((p) => `${refCourte(p.idu)} ${p.surface_m2 != null ? m2(p.surface_m2) : '?'}`).join(' + ')}` : ''}`
    + ', bilan recalculé sur l’assiette ; les parcelles ne sont pas des terrains concurrents.'
    + (sansFiche.length ? ` Fiche non déposée pour ${sansFiche.map(refCourte).join(', ')}.` : '');
  if (!Array.isArray(r.limites)) r.limites = [];
  (r.limites as string[]).push(limite);
  r.assiette = { idus: ordre, libelle, surface_m2: surface, idu_principal: idu };
  return { idu, idus: ordre, surface_m2: surface, limite };
}

/**
 * Prix d'acquisition reporté dans le rapport, avec l'écart à la charge foncière admissible du terrain étudié
 * (UN terrain au rapport, ou l'assiette). Plusieurs terrains sans assiette : le prix est reporté sans écart
 * (on ne sait pas à quel terrain il s'applique). Mute `r`.
 */
export function appliquerPrixAcquisition(r: Obj, prix: PrixAcquisition, iduCible: string | null): void {
  const terrains = Array.isArray(r.terrains) ? (r.terrains as Obj[]) : [];
  const cible = iduCible ? terrains.find((t) => String(t.idu) === iduCible) : terrains.length === 1 ? terrains[0] : null;
  const bilan = cible && estObj(cible.bilan) ? cible.bilan : null;
  const cf = bilan ? num(bilan.charge_fonciere_admissible_ht) : null;
  const ecart = cf != null ? Math.round(cf - prix.valeur_eur) : null;
  const bloc: Obj = { valeur_eur: prix.valeur_eur, source: prix.source, idu: cible ? String(cible.idu) : null, charge_fonciere_admissible_ht: cf, ecart_eur: ecart };
  r.prix_acquisition = bloc;
  if (cible) cible.prix_acquisition_eur = prix.valeur_eur;
  if (!Array.isArray(r.limites)) r.limites = [];
  const phrase = cf == null
    ? `Prix d’acquisition indiqué : ${eur(prix.valeur_eur)} (${prix.source}) ; charge foncière admissible non calculée : écart non chiffré.`
    : `Prix d’acquisition indiqué : ${eur(prix.valeur_eur)} (${prix.source}) ; charge foncière admissible : ${eur(cf)} ; écart : ${eur(ecart!)}`
      + (ecart! >= 0 ? ' (le prix tient dans la charge foncière admissible).' : ' (le prix DÉPASSE la charge foncière admissible : l’opération n’atteint pas la marge cible à ce prix).');
  (r.limites as string[]).push(phrase);
}

/** Qualifie la source du prix de vente libre des hypothèses communes du rapport (mute `r`). true si changée. */
export function qualifierPrixDeVente(r: Obj): boolean {
  const h = estObj(r.hypotheses_communes) ? r.hypotheses_communes : null;
  if (!h) return false;
  const q = sourcePrixQualifiee(str(h.source_prix), num(h.prix_vente_libre_eur_m2_shab));
  if (!q) return false;
  h.source_prix = q;
  if (!Array.isArray(r.limites)) r.limites = [];
  (r.limites as string[]).push(`Prix de vente libre retenu : ${milliers(num(h.prix_vente_libre_eur_m2_shab)!)} €/m² SHAB — ${MENTION_PRIX_ANCIEN} (aucun prix du neuf lu par la mission).`);
  return true;
}

/**
 * Point d'entrée du moteur de mission (normaliserRapport), interrupteur allumé : consolide l'assiette, reporte le prix
 * d'acquisition, qualifie le prix de vente. Mute `r`.
 */
export function appliquerFaisaAssiette(
  r: Obj,
  m: MissionAssiette,
  brouillon: Pick<BrouillonRapport, 'hypotheses_communes' | 'bilans'>,
): { assiette: IssueConsolidation | null; prix: PrixAcquisition | null; prixVenteQualifie: boolean } {
  if (!TYPES_RAPPORT_TERRAINS.includes(String(m.type ?? ''))) return { assiette: null, prix: null, prixVenteQualifie: false };
  const deposes = Array.isArray(r.terrains) ? (r.terrains as Obj[]).map((t) => String(t.idu)) : [];
  const idus = assietteDeLaMission(m, deposes);
  const assiette = idus ? consoliderAssiette(r, idus, brouillon) : null;
  const prix = prixAcquisitionDeLaDemande(m.criteres, m.objectif);
  if (prix) appliquerPrixAcquisition(r, prix, assiette?.idu ?? null);
  const prixVenteQualifie = qualifierPrixDeVente(r);
  return { assiette, prix, prixVenteQualifie };
}
