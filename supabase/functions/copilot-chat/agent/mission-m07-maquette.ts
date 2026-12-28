// supabase/functions/copilot-chat/agent/mission-m07-maquette.ts
// =============================================================================
// TOUT-EN-LIGNE-1 (15/12/2026) — M07 de la mission à la carte = la MAQUETTE 3D PROPOSÉE (« Mimmoza dessine »).
// -----------------------------------------------------------------------------
// Décision d'Albé du 15/12 : la maquette 3D (/maquette-3d) est le seul espace 3D visible ; le Studio est un moteur caché.
// Le livrable de M07 n'est donc plus le travail `dossier-projet` du service moteur (PC d'Albé) mais une PROPOSITION de
// maquette tirée de ce que la mission vient de livrer :
//   · parcelle(s) de M01 (IDU ; contours relus au cadastre API Carto, comme MULTI-PARCELLES-1) ;
//   · règles chiffrées LUES par M03 (hauteur et point de mesure, niveaux, emprise, reculs, pleine terre, mixité) ;
//   · programme de M06 (logements, niveaux ; variante retenue si M06 la porte).
// Le serveur assemble l'ENTRÉE de planPropose.ts (src/lib/maquette3d, module du site) ; le site construit le plan, le
// meuble et l'ouvre sur /maquette-3d/<id> (bouton « Ouvrir la maquette 3D », événement mimmoza:ouvrir-maquette-3d).
// Rien n'est rendu, aucune machine n'est sollicitée, aucun coût d'IA : seul l'appel au cadastre (gratuit) est fait.
//
// INTERRUPTEUR : COPILOT_M07_MAQUETTE=actif, INERTE sans COPILOT_MAQUETTE_3D=actif (libellés 3D du chat). Éteint : rien
// de ce module n'est appelé (M07 garde le chemin du service moteur derrière COPILOT_MISSION_M07, ou reste « bientôt »).
// Allumé, il PRIME sur le service moteur pour M07 ; M08 / M09 / M12 (qui lisent la maquette du moteur) sont alors
// « impossibles ici » avec leur raison (livrablesMoteur.ts) : jamais vendus pour rien.
// La vente de M07 dépend de la grille ACTIVE (M07 « disponible » : grille 2026-12-h, ou publication depuis
// Administration › Tarifs) : cet interrupteur ne change aucun prix.
// =============================================================================

import { valeurInterrupteur } from '../../_shared/config/interrupteurs.ts';
import { MENTION_PROFESSIONNEL, type CodeModule } from '../../_shared/billing/catalogue.ts';
import type { Bloc } from '../../_shared/conversation/blocs.ts';
import { PanneModule, type ContexteExecution, type Executeur, type ResultatModule } from '../../_shared/mission-carte/execution.ts';
import { chercherReseau, lireReferenceCadastrale, resoudreReferenceCadastrale, type Chercher, type SortieResolution } from '../../_shared/mission-carte/parcelle-cadastrale.ts';
import { chiffresDeDonnees } from '../../_shared/urbanisme/raccordementChiffres.ts';
import { EVENEMENT_OUVRIR_MAQUETTE_3D, LIBELLE_OUVRIR_MAQUETTE_3D, maquette3dActive } from './maquette-3d.ts';
import { programmeRetenuDeM06 } from './mission-carte-documents.ts';

export const INTERRUPTEUR_M07_MAQUETTE = 'COPILOT_M07_MAQUETTE';
export const CODE_M07_MAQUETTE: CodeModule = 'M07';

const lireEnv = (k: string): string | undefined => (typeof Deno !== 'undefined' ? Deno.env.get(k) : undefined);

/**
 * MAQUETTE-PROGRAMME-1 (28/12/2026, décision D-BU2-2 d'Albé : « la maquette est dessinée pour la surface vendue ») :
 * allumé, M07 transmet au dessin la SHAB vendue du programme de M06 (`shab_cible_m2`) et ses typologies ; planPropose.ts
 * dessine alors la maquette pour cette surface (mode « au programme »). ÉTEINT par défaut : proposition d'avant, à l'octet.
 */
export const INTERRUPTEUR_MAQUETTE_AU_PROGRAMME = 'COPILOT_MAQUETTE_AU_PROGRAMME';
export function maquetteAuProgrammeActive(lire: (k: string) => string | undefined = lireEnv): boolean {
  return valeurInterrupteur(lire, INTERRUPTEUR_MAQUETTE_AU_PROGRAMME) === 'actif';
}

/** Allumé seulement avec COPILOT_MAQUETTE_3D (le site doit savoir ouvrir la maquette). */
export function m07MaquetteActive(lire: (k: string) => string | undefined = lireEnv): boolean {
  return valeurInterrupteur(lire, INTERRUPTEUR_M07_MAQUETTE) === 'actif' && maquette3dActive(lire);
}

/** Mention portée par la maquette (même texte que MENTION_PROPOSITION de src/lib/maquette3d/planPropose.ts, testé égal). */
export const MENTION_PROPOSITION_M07 = "Proposition indicative Mimmoza — ni plan d'architecte ni étude de capacité : à faire vérifier par un professionnel.";

export type PointMesureM07 = 'egout' | 'faitage' | 'acrotere';
export type TypoM07 = 'T1' | 'T2' | 'T3' | 'T4' | 'T5';
/** Entrée de « Mimmoza dessine » (forme d'EntreePlanPropose du site ; `parcelles_geo` : contours WGS84 du cadastre). */
export interface PropositionMaquetteM07 {
  readonly version: 'm07-maquette/1';
  readonly titre: string;
  readonly parcelles: readonly string[];
  readonly commune: string | null;
  readonly code_insee: string | null;
  readonly parcelles_geo: readonly unknown[];
  readonly regles: {
    readonly hauteur_max_m: number | null; readonly point_mesure: PointMesureM07 | null; readonly niveaux_max: number | null;
    readonly emprise_sol_max_pct: number | null; readonly recul_voie_m: number | null; readonly recul_limites_m: number | null;
    readonly pleine_terre_min_pct: number | null; readonly mixite_sociale_pct: number | null;
  };
  readonly programme: {
    readonly nb_logements: number | null; readonly typologies: Readonly<Partial<Record<TypoM07, number>>> | null; readonly niveaux: number | null; readonly nb_lls: number | null;
    /** MAQUETTE-PROGRAMME-1 (COPILOT_MAQUETTE_AU_PROGRAMME ; absent sinon) : SHAB vendue du programme de M06. */
    readonly shab_cible_m2?: number;
  };
  /** D'où vient chaque valeur (affiché sous la carte et dans le rapport). */
  readonly sources: readonly string[];
}

/** Carte du chat (data.maquette_3d de la sortie de mission_carte) : ouverte par le site, sans identifiant de préparation. */
export interface CarteMaquette3DMission {
  readonly type: 'maquette_3d';
  readonly libelle: typeof LIBELLE_OUVRIR_MAQUETTE_3D;
  readonly evenement: typeof EVENEMENT_OUVRIR_MAQUETTE_3D;
  readonly module: 'M07';
  readonly proposition: PropositionMaquetteM07;
}

type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj => (v && typeof v === 'object' && !Array.isArray(v) ? v as Obj : {});
const nb = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const pos = (v: unknown): number | null => { const n = nb(v); return n !== null && n > 0 ? n : null; };
const tx = (v: unknown, max = 120): string | null => (typeof v === 'string' && v.trim() ? v.trim().replace(/\s+/g, ' ').slice(0, max) : null);
const RE_IDU = /^(?:2[AB]\d{3}|\d{5})\d{3}[0-9A-Z]{2}\d{4}$/;
const fr = (n: number) => String(Math.round(n * 100) / 100).replace('.', ',');

/** Point de mesure de la hauteur LUE ; « égout ou acrotère » → égout (le plus restrictif, comme planPropose) ; sinon null. */
export function pointMesureDeReference(r: unknown): PointMesureM07 | null {
  return r === 'egout' || r === 'egout_ou_acrotere' ? 'egout' : r === 'faitage' ? 'faitage' : r === 'acrotere' ? 'acrotere' : null;
}

/**
 * Entrée de la proposition à partir des modules LIVRÉS (pur). Erreur motivée si la parcelle, une hauteur (ou un nombre de
 * niveaux) ou le programme manquent : jamais de valeur supposée.
 */
export function propositionDepuisLivres(livres: ReadonlyMap<CodeModule, ResultatModule>, o: { readonly auProgramme?: boolean } = {}):
  { ok: true; proposition: Omit<PropositionMaquetteM07, 'parcelles_geo'> } | { ok: false; raison: string } {
  const m01 = obj(livres.get('M01')?.donnees), m03 = obj(livres.get('M03')?.donnees), m06d = livres.get('M06')?.donnees;
  const m06 = obj(m06d);
  const idu = tx(m01.idu, 20)?.toUpperCase() ?? null;
  if (!idu || !RE_IDU.test(idu)) return { ok: false, raison: 'parcelle non identifiée (M01 non livré)' };
  if (!livres.get('M03')) return { ok: false, raison: 'règles d’urbanisme (M03) non livrées' };
  if (!m06d) return { ok: false, raison: 'programme (M06) non livré' };
  const uf = obj(m01.unite_fonciere);
  const listeUf = (Array.isArray(uf.parcelles) ? uf.parcelles : []).map((p) => tx(obj(p).idu, 20)?.toUpperCase() ?? '').filter((x) => RE_IDU.test(x));
  const parcelles = listeUf.length ? [...new Set(listeUf)] : [idu];
  const sources: string[] = [];
  const ch = chiffresDeDonnees(m03.chiffres);
  // Hauteur : valeur LUE (chiffres de M03) avec son point de mesure, sinon l'enveloppe de la synthèse (point inconnu).
  const hLue = ch?.hauteur_max_m ?? null;
  const hauteur = hLue ? hLue.valeur : pos(m03.hauteur_max_m);
  const point = hLue ? pointMesureDeReference(hLue.reference) : null;
  if (hauteur !== null) sources.push(`hauteur maximale ${fr(hauteur)} m${point ? ` (${point === 'egout' ? 'à l’égout' : point === 'faitage' ? 'au faîtage' : 'à l’acrotère'})` : ''} lue par M03`);
  const niveauxMax = ch?.niveaux_max?.valeur ?? null;
  if (niveauxMax !== null) sources.push(`${niveauxMax} niveau(x) au plus, lus par M03`);
  // Emprise : pourcentage LU, sinon emprise de la synthèse ÷ surface du terrain.
  const surf = pos(m03.surface_terrain_m2), empM2 = pos(m03.emprise_max_m2);
  const emprise = ch?.emprise_max_pct?.valeur ?? (surf && empM2 ? Math.round((empM2 / surf) * 1000) / 10 : null);
  if (emprise !== null) sources.push(`emprise au sol ${fr(emprise)} % ${ch?.emprise_max_pct ? 'lue par M03' : 'tirée de l’enveloppe de M03'}`);
  const reculVoie = ch?.recul_voie_m?.valeur ?? null;
  const rl = ch?.recul_limites_m ?? null;
  // Recul aux limites : valeur fixe, ou prospect (H / d, H − s) calculé sur la hauteur lue, au moins le minimum cité.
  const prospect = rl?.prospect && hauteur !== null
    ? (rl.prospect.diviseur ? hauteur / rl.prospect.diviseur : rl.prospect.soustrait_m !== null ? hauteur - rl.prospect.soustrait_m : null) : null;
  const reculLim = rl ? (rl.valeur !== null || prospect !== null ? Math.max(rl.valeur ?? 0, prospect ?? 0) : null) : null;
  if (reculVoie !== null) sources.push(`recul de la voie ${fr(reculVoie)} m lu par M03`);
  if (reculLim !== null) sources.push(`recul des limites ${fr(reculLim)} m${rl?.formule ? ` (${rl.formule})` : ''} lu par M03`);
  const pleineTerre = ch?.pleine_terre_pct?.valeur ?? null;
  if (pleineTerre !== null) sources.push(`pleine terre ${fr(pleineTerre)} % lue par M03`);
  const mx = obj(m03.mixite);
  const mixite = mx.cle === 'mixite_sociale' && mx.statut === 'extraite' ? nb(mx.part_pct) : null;
  if (mixite !== null) sources.push(`mixité sociale ${fr(mixite)} % lue par M03`);
  // Programme : variante retenue (VARIANTE-MISSION) sinon logements de M06 ; niveaux lus / saisis / déclarés par M06.
  const vr = programmeRetenuDeM06(m06d);
  const logements = vr?.logements ?? pos(m06.logements);
  const niveaux = pos(m06.niveaux_lus) ?? pos(m06.niveaux_saisis) ?? pos(m06.niveaux_declares);
  if (hauteur === null && niveauxMax === null && niveaux === null) {
    return { ok: false, raison: 'aucune hauteur ni aucun nombre de niveaux lus ou saisis : la maquette ne peut pas être proposée sans supposer un gabarit' };
  }
  if (logements === null) return { ok: false, raison: 'nombre de logements du programme (M06) absent' };
  sources.push(`${logements} logement(s) du programme de M06${vr ? (vr.origine === 'souhaite' ? ` (programme souhaité au configurateur, retenu par M06 dans l’enveloppe — plafond calculé : ${vr.plafond.logements ?? '?'} logements)` : ` (variante ${vr.code} retenue)`) : m06.plafond_theorique === true || m06.logements_au_plus !== undefined ? ' (plafond théorique : réduit sur le dessin si la parcelle ne le permet pas)' : ''}`);
  // MAQUETTE-PROGRAMME-1 (allumé seulement) : SHAB vendue (programme retenu, sinon M06) et typologies de M06 (somme = logements).
  const auProg = o.auProgramme ? auProgrammeDeM06(m06, vr?.shab_m2 ?? pos(m06.shab_m2), logements) : null;
  if (auProg) sources.push(`maquette dessinée pour la surface vendue : ${fr(auProg.shab_cible_m2)} m² habitables du programme de M06${auProg.typologies ? ` (${(['T1', 'T2', 'T3', 'T4', 'T5'] as const).filter((t) => auProg.typologies![t]).map((t) => `${auProg.typologies![t]} ${t}`).join(' + ')})` : ''} ; l’écart restant est dit sur la maquette`);
  const commune = tx(m01.commune, 120);
  return {
    ok: true,
    proposition: {
      version: 'm07-maquette/1',
      titre: `Proposition Mimmoza — ${[commune, parcelles.length > 1 ? `parcelles ${parcelles.join(' + ')}` : `parcelle ${idu}`].filter(Boolean).join(', ')}`.slice(0, 200),
      parcelles, commune, code_insee: tx(m01.code_insee, 5),
      regles: {
        hauteur_max_m: hauteur, point_mesure: point, niveaux_max: niveauxMax, emprise_sol_max_pct: emprise, recul_voie_m: reculVoie,
        recul_limites_m: reculLim, pleine_terre_min_pct: pleineTerre, mixite_sociale_pct: mixite,
      },
      programme: {
        nb_logements: logements, typologies: auProg?.typologies ?? null, niveaux, nb_lls: vr && vr.logements_sociaux > 0 ? vr.logements_sociaux : null,
        ...(auProg ? { shab_cible_m2: auProg.shab_cible_m2 } : {}),
      },
      sources,
    },
  };
}

/** MAQUETTE-PROGRAMME-1 — SHAB cible et typologies (entiers ≥ 0, somme = logements ; sinon null) lues dans M06. Pure. */
export function auProgrammeDeM06(m06: Obj, shab: number | null, logements: number):
  { shab_cible_m2: number; typologies: Partial<Record<TypoM07, number>> | null } | null {
  if (shab === null) return null;
  const t = obj(m06.typologies);
  const typologies: Partial<Record<TypoM07, number>> = {};
  let somme = 0;
  for (const k of ['T1', 'T2', 'T3', 'T4', 'T5'] as const) {
    const n = nb(t[k]);
    if (n !== null && Number.isInteger(n) && n > 0) { typologies[k] = n; somme += n; }
  }
  return { shab_cible_m2: Math.round(shab * 100) / 100, typologies: somme === logements ? typologies : null };
}

/** Contours des parcelles au cadastre (API Carto) ; erreur motivée si l'un manque (rien n'est livré sans parcelle). */
export async function contoursParcelles(idus: readonly string[], chercher: Chercher): Promise<{ ok: true; geo: unknown[] } | { ok: false; raison: string }> {
  const geo: unknown[] = [];
  for (const idu of idus) {
    const ref = lireReferenceCadastrale(idu);
    if (!ref) return { ok: false, raison: `identifiant cadastral illisible (${idu})` };
    const s: SortieResolution = await resoudreReferenceCadastrale(ref, chercher, { avecGeometrie: true })
      .catch((e): SortieResolution => ({ status: 'error', source: '', message: e instanceof Error ? e.message : String(e) }));
    const g = obj(obj(s.data).geometrie);
    if (s.status !== 'ok' || (g.type !== 'Polygon' && g.type !== 'MultiPolygon')) {
      return { ok: false, raison: `contour de la parcelle ${idu} non lu au cadastre${s.message ? ` (${String(s.message).slice(0, 160)})` : ''}` };
    }
    geo.push({ type: 'Feature', properties: { idu }, geometry: g });
  }
  return { ok: true, geo };
}

/** Carte du chat pour une proposition (pur). */
export function carteMaquette3DMission(p: PropositionMaquetteM07): CarteMaquette3DMission {
  return { type: 'maquette_3d', libelle: LIBELLE_OUVRIR_MAQUETTE_3D, evenement: EVENEMENT_OUVRIR_MAQUETTE_3D, module: 'M07', proposition: p };
}

function texteLivrable(p: PropositionMaquetteM07): Bloc {
  const r = p.regles;
  const md = [
    '### Maquette 3D et volumétrie — proposition Mimmoza',
    `Mimmoza dessine une maquette INDICATIVE sur ${p.parcelles.length > 1 ? `les parcelles ${p.parcelles.map((x) => `\`${x}\``).join(', ')}` : `la parcelle \`${p.parcelles[0]}\``}${p.commune ? ` (${p.commune})` : ''} à partir des règles lues et du programme de la mission :`,
    ...p.sources.map((s) => `- ${s}`),
    r.recul_limites_m === null && r.recul_voie_m === null ? '- reculs non lus : le dessin applique le recul par défaut de 3 m de toutes les limites (dit sur la maquette)' : '',
    `\nCliquez sur **« ${LIBELLE_OUVRIR_MAQUETTE_3D} »** : le plan (bâtiments, logements par typologie, cage d’escalier), les pièces meublées et l’extérieur s’ouvrent dans la maquette 3D ; images et film partent ensuite de « Images & film pro ».`,
    `\n_${MENTION_PROPOSITION_M07}_ _${MENTION_PROFESSIONNEL}_`,
  ].filter(Boolean).join('\n');
  return { type: 'texte', markdown: md.slice(0, 19_000), resume: `Maquette 3D proposée par Mimmoza (${p.programme.nb_logements} logement(s), ${p.parcelles.length} parcelle(s)) : bouton « ${LIBELLE_OUVRIR_MAQUETTE_3D} ».`.slice(0, 280) };
}

/** Exécutant de M07 « maquette proposée » (cadastre injecté : tests sans réseau). */
export function executeurM07Maquette(chercher: Chercher = chercherReseau, lire: (k: string) => string | undefined = lireEnv): Executeur {
  return async (c: ContexteExecution): Promise<ResultatModule> => {
    const e = propositionDepuisLivres(c.livres, maquetteAuProgrammeActive(lire) ? { auProgramme: true } : {});
    if (!e.ok) throw new PanneModule(`maquette 3D non proposée : ${e.raison}`);
    const g = await contoursParcelles(e.proposition.parcelles, chercher);
    if (!g.ok) throw new PanneModule(`maquette 3D non proposée : ${g.raison}`);
    const proposition: PropositionMaquetteM07 = { ...e.proposition, parcelles_geo: g.geo };
    return {
      blocs: [texteLivrable(proposition)],
      artefacts: [`maquette_3d:proposition:${proposition.parcelles.join('+')}`],
      donnees: { maquette_3d: carteMaquette3DMission(proposition) },
    };
  };
}

/** Carte à joindre à la sortie de mission_carte : celle du M07 LIVRÉ, sinon null (aucun changement de la sortie). */
export function carteMaquetteDuRapport(donneesLivrees: Readonly<Partial<Record<CodeModule, Readonly<Record<string, unknown>>>>> | undefined): CarteMaquette3DMission | null {
  const c = obj(obj(donneesLivrees?.M07).maquette_3d);
  return c.type === 'maquette_3d' && c.module === 'M07' && c.evenement === EVENEMENT_OUVRIR_MAQUETTE_3D && obj(c.proposition).version === 'm07-maquette/1'
    ? c as unknown as CarteMaquette3DMission : null;
}
