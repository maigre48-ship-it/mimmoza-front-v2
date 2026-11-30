// src/spaces/copilot/studio3d/visionneuseIfc/analyseIfc.ts
//
// BIM-10 — ANALYSE d'un IFC déjà en mémoire par une instance web-ifc INJECTÉE (même code dans le Web Worker et dans le
// fil principal de repli ; testée sous Node avec le vrai web-ifc) :
//   · « flux » (Worker) : StreamAllMeshes d'un bloc, progression RÉELLE par élément maillé (le fil principal reste libre) ;
//   · « lots » (repli fil principal) : éléments rattachés maillés par lots avec une pause entre deux lots, PUIS les
//     éléments hors structure spatiale (s'il en manque) ;
//   · dans les deux cas, les éléments sans structure spatiale sont maillés et rangés « Hors structure » ;
//   · mesures de durée (ouverture, géométrie, structure) rendues à l'écran et au journal.
// Géométrie en MÈTRES : web-ifc applique l'unité du projet (mm, pied…) — vérifié par les tests BIM-10.
import { refus, type Refus } from './diagnostic.ts';
import { extraireMorceaux, morceauxDuMaillage, triangles, type ApiGeometrieIfc, type Morceau } from './geometrie.ts';
import { idsElementsRattaches, lireMaquette, type ApiLectureIfc, type ApiReperageIfc } from './lectureIfc.ts';
import type { MaquetteIfc } from './types.ts';

export type EtapeAnalyse = 'lecteur' | 'analyse' | 'geometrie' | 'structure';

export interface ApiAnalyseIfc extends ApiLectureIfc, ApiReperageIfc, ApiGeometrieIfc {
  OpenModel(data: Uint8Array, settings?: Record<string, unknown>): number;
  CloseModel(modelID: number): void;
}

export interface MesuresAnalyse {
  readonly ouvertureMs: number;
  readonly geometrieMs: number;
  readonly structureMs: number;
  readonly instances: number;
  readonly elementsMailles: number;
  readonly horsStructure: number;
  readonly triangles: number;
}

export interface ResultatAnalyse { readonly ok: true; readonly maquette: MaquetteIfc; readonly morceaux: Morceau[]; readonly mesures: MesuresAnalyse }

export interface OptionsAnalyse {
  readonly nomFichier?: string | null;
  readonly mode: 'flux' | 'lots';
  readonly progression?: (part: number, etape: EtapeAnalyse) => void;
  readonly annule?: () => boolean;
  readonly pause?: () => Promise<void>;
  readonly maintenant?: () => number;
}

function compter(api: ApiAnalyseIfc, modele: number, nom: string): number {
  try { const c = api.GetTypeCodeFromName(nom); return c ? api.GetLineIDsWithType(modele, c).size() : 0; } catch { return 0; }
}

/** Ouvre, maille et lit la maquette ; ferme toujours le modèle ; jamais d'exception (refus motivé). */
export async function analyserOctets(api: ApiAnalyseIfc, octets: Uint8Array, o: OptionsAnalyse): Promise<ResultatAnalyse | Refus> {
  const t = o.maintenant ?? (() => performance.now());
  const annule = () => o.annule?.() === true;
  const t0 = t();
  o.progression?.(0.3, 'analyse');
  let modele = -1;
  try {
    // COORDINATE_TO_ORIGIN : ramène les grandes coordonnées (Lambert-93) près de l'origine, sans perte de précision.
    modele = api.OpenModel(octets, { COORDINATE_TO_ORIGIN: true });
    if (modele < 0) return refus('lecture', 'Le lecteur IFC n’a pas pu ouvrir ce fichier : il est peut-être tronqué ou mal formé.');
    const t1 = t();
    const formes = compter(api, modele, 'IFCPRODUCTDEFINITIONSHAPE');
    const rattaches = idsElementsRattaches(api, modele);
    o.progression?.(0.45, 'geometrie');
    let morceaux: Morceau[] = [];
    const avance = (fait: number, total: number) => o.progression?.(0.45 + 0.45 * Math.min(1, fait / Math.max(1, total)), 'geometrie');
    if (o.mode === 'flux' || rattaches.length === 0) {
      let n = 0;
      api.StreamAllMeshes(modele, (m) => {
        if (annule()) return;
        morceaux.push(...morceauxDuMaillage(api, modele, m));
        n += 1;
        if (n % 200 === 0) avance(n, formes);
      });
      avance(1, 1);
    } else {
      if (o.pause) await o.pause();
      morceaux = await extraireMorceaux(api, modele, { ids: rattaches, tailleLot: 250, ...(o.pause ? { pause: o.pause } : {}), annule, progression: (f, tot) => avance(f, tot + Math.max(0, formes - tot)) });
      const vus = new Set(morceaux.map((m) => m.id));
      // Éléments hors structure spatiale : maillés à part (sinon invisibles), seulement s'il en manque.
      if (!annule() && vus.size < formes) {
        api.StreamAllMeshes(modele, (m) => { if (!vus.has(m.expressID)) morceaux.push(...morceauxDuMaillage(api, modele, m)); });
      }
    }
    if (annule()) return refus('lecture', 'Ouverture annulée.');
    const t2 = t();
    o.progression?.(0.92, 'structure');
    if (o.pause) await o.pause();
    const ids = [...new Set(morceaux.map((m) => m.id))];
    const maquette = lireMaquette(api, modele, { nomFichier: o.nomFichier ?? null, idsAvecGeometrie: ids });
    const instances = (() => { try { return api.GetAllLines(modele).size(); } catch { return 0; } })();
    const t3 = t();
    o.progression?.(1, 'structure');
    if (morceaux.length === 0 && maquette.objets.size <= 1) return refus('vide', 'La maquette ne contient aucun élément affichable (ni géométrie, ni structure).');
    const rattacheSet = new Set(rattaches);
    const horsStructure = ids.filter((id) => !rattacheSet.has(id) && (maquette.objets.get(id)?.niveau ?? null) === null && !maquette.objets.get(id)?.spatial).length;
    return {
      ok: true, maquette, morceaux,
      mesures: { ouvertureMs: Math.round(t1 - t0), geometrieMs: Math.round(t2 - t1), structureMs: Math.round(t3 - t2), instances, elementsMailles: ids.length, horsStructure, triangles: Math.round(triangles(morceaux)) },
    };
  } catch (e) {
    return refus('lecture', `La maquette n’a pas pu être lue jusqu’au bout (${e instanceof Error ? e.message : 'erreur du lecteur'}). Essayez un export IFC 4 depuis le logiciel d’origine.`);
  } finally {
    if (modele >= 0) { try { api.CloseModel(modele); } catch { /* déjà fermé */ } }
  }
}

/* ─── Protocole fil principal ↔ Worker (pur, testé) ─── */

export type MessageVersLecteur = { readonly type: 'lire'; readonly octets: Uint8Array; readonly nomFichier: string | null };
export type MessageDuLecteur =
  | { readonly type: 'progression'; readonly part: number; readonly etape: EtapeAnalyse }
  | { readonly type: 'ok'; readonly maquette: MaquetteIfc; readonly morceaux: Morceau[]; readonly mesures: MesuresAnalyse }
  | { readonly type: 'refus'; readonly refus: Refus }
  /** Le lecteur n'a pas pu démarrer dans le Worker (web-ifc absent, wasm refusé…) : le fil principal reprend. */
  | { readonly type: 'repli'; readonly raison: string };

const ETAPES: readonly string[] = ['lecteur', 'analyse', 'geometrie', 'structure'];
/** Lecture sans confiance d'un message du Worker (null : ignoré). */
export function lireMessageDuLecteur(d: unknown): MessageDuLecteur | null {
  if (typeof d !== 'object' || d === null) return null;
  const m = d as Record<string, unknown>;
  if (m.type === 'progression' && typeof m.part === 'number' && Number.isFinite(m.part) && ETAPES.includes(String(m.etape))) return { type: 'progression', part: Math.min(1, Math.max(0, m.part)), etape: m.etape as EtapeAnalyse };
  if (m.type === 'ok' && m.maquette && typeof m.maquette === 'object' && (m.maquette as MaquetteIfc).objets instanceof Map && Array.isArray(m.morceaux) && m.mesures) return d as MessageDuLecteur;
  if (m.type === 'refus' && m.refus && typeof m.refus === 'object') return d as MessageDuLecteur;
  if (m.type === 'repli') return { type: 'repli', raison: typeof m.raison === 'string' ? m.raison.slice(0, 300) : 'inconnue' };
  return null;
}

/** Tampons à transférer (sans copie) du Worker vers le fil principal. */
export const tamponsDe = (morceaux: readonly Morceau[]): ArrayBuffer[] => {
  const s = new Set<ArrayBuffer>();
  for (const m of morceaux) for (const a of [m.positions, m.normales, m.indices]) s.add(a.buffer as ArrayBuffer);
  return [...s];
};
