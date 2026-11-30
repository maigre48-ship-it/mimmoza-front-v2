// src/spaces/copilot/studio3d/visionneuseIfc/chargeur.ts
//
// BIM-05 — OUVERTURE d'une maquette dans le navigateur : source (URL, fichier déposé,
// octets) → contrôle préalable → web-ifc (chargé À LA DEMANDE) → structure + géométrie.
// Ne lève jamais d'exception vers l'écran : tout échec devient un `Refus` motivé.
//
// web-ifc (MPL-2.0, même version que le Studio : 0.0.77) n'est PAS encore une dépendance
// du site. Il est repéré par `import.meta.glob` : tant qu'il n'est pas installé, la
// construction du site passe et la visionneuse dit quelle commande lancer ; une fois
// `npm i web-ifc@0.0.77` fait, son module et son fichier .wasm sont servis LOCALEMENT
// par Vite (aucun réseau externe), en fil unique (pas d'en-têtes COOP/COEP nécessaires).
//
// BIM-10 : lecture dans un WEB WORKER (lecteurIfc.worker.ts : l'onglet ne se fige plus, progression réelle,
// annulation = arrêt du Worker) ; si le Worker échoue, REPLI dans le fil principal (maillage par lots avec pauses).

import { diagnostiquerIfc, refus, TAILLE_MAX_OCTETS, type Diagnostic, type Refus } from './diagnostic.ts';
import type { ApiLectureIfc, ApiReperageIfc } from './lectureIfc.ts';
import type { ApiGeometrieIfc, Morceau } from './geometrie.ts';
import { analyserOctets, lireMessageDuLecteur, type MesuresAnalyse, type MessageVersLecteur, type ResultatAnalyse } from './analyseIfc.ts';
import type { MaquetteIfc } from './types.ts';

export const VERSION_WEB_IFC = '0.0.77';
export const COMMANDE_INSTALLATION = `npm i web-ifc@${VERSION_WEB_IFC}`;

/** Source d'une maquette : URL (signée ou publique), fichier déposé par l'utilisateur, ou octets déjà en mémoire. */
export type SourceIfc =
  | { readonly url: string; readonly nom?: string }
  | { readonly fichier: File }
  | { readonly octets: Uint8Array; readonly nom?: string };

export interface MaquetteOuverte {
  readonly ok: true;
  readonly maquette: MaquetteIfc;
  readonly morceaux: readonly Morceau[];
  readonly diagnostic: Diagnostic;
  readonly dureeMs: number;
  /** BIM-10 : durées mesurées et fil de lecture (Worker, ou fil principal en repli). */
  readonly mesures?: MesuresAnalyse;
  readonly fil?: 'worker' | 'principal';
}

export type EtapeOuverture = 'fichier' | 'lecteur' | 'analyse' | 'geometrie' | 'structure';
export const LIBELLES_ETAPES: Record<EtapeOuverture, string> = {
  fichier: 'Lecture du fichier',
  lecteur: 'Chargement du lecteur IFC',
  analyse: 'Analyse de la maquette',
  geometrie: 'Construction de la géométrie',
  structure: 'Arborescence et propriétés',
};

export interface OptionsOuverture {
  /** Avancement global 0 → 1 et étape en cours. */
  readonly progression?: (part: number, etape: EtapeOuverture) => void;
  readonly signal?: AbortSignal;
  /** BIM-10 : « principal » force la lecture dans le fil principal (sinon Worker, repli automatique). */
  readonly fil?: 'auto' | 'principal';
}

/* ───────────── web-ifc, à la demande ───────────── */

interface IfcApiNavigateur extends ApiLectureIfc, ApiReperageIfc, ApiGeometrieIfc {
  Init(localiser?: (chemin: string) => string, filUnique?: boolean): Promise<void>;
  OpenModel(data: Uint8Array, settings?: Record<string, unknown>): number;
  CloseModel(modelID: number): void;
}
interface ModuleWebIfc { IfcAPI: new () => IfcApiNavigateur }

// Résolus à la construction : objets VIDES si web-ifc n'est pas installé (aucune erreur de build).
const modulesWebIfc = import.meta.glob('/node_modules/web-ifc/web-ifc-api.js', { exhaustive: true });
const wasmWebIfc = import.meta.glob('/node_modules/web-ifc/web-ifc.wasm', { exhaustive: true, query: '?url', import: 'default' });

let apiChargee: Promise<IfcApiNavigateur> | null = null;

export function webIfcDisponible(): boolean {
  return Object.keys(modulesWebIfc).length > 0 && Object.keys(wasmWebIfc).length > 0;
}

function chargerWebIfc(): Promise<IfcApiNavigateur> {
  apiChargee ??= (async () => {
    const charger = Object.values(modulesWebIfc)[0];
    const chargerWasm = Object.values(wasmWebIfc)[0];
    if (!charger || !chargerWasm) throw new Error('web-ifc absent');
    const [W, wasm] = await Promise.all([charger() as Promise<ModuleWebIfc>, chargerWasm() as Promise<string>]);
    const api = new W.IfcAPI();
    await api.Init((chemin) => (chemin.endsWith('.wasm') ? wasm : chemin), true);
    return api;
  })();
  apiChargee.catch(() => { apiChargee = null; });
  return apiChargee;
}

/* ───────────── Lecture de la source ───────────── */

const pause = () => new Promise<void>((r) => { setTimeout(r, 0); });

function nomDeSource(s: SourceIfc): string | null {
  if ('fichier' in s) return s.fichier.name;
  if ('url' in s) {
    if (s.nom) return s.nom;
    try { return decodeURIComponent(new URL(s.url, 'https://x.invalid').pathname.split('/').pop() || '') || null; } catch { return null; }
  }
  return s.nom ?? null;
}

async function lireSource(s: SourceIfc, o: OptionsOuverture): Promise<Uint8Array | Refus> {
  if ('octets' in s) return s.octets;
  if ('fichier' in s) {
    if (s.fichier.size > TAILLE_MAX_OCTETS) return diagnostiquerIfc({ length: s.fichier.size } as unknown as Uint8Array) as Refus;
    try { return new Uint8Array(await s.fichier.arrayBuffer()); } catch {
      return refus('lecture', 'Le fichier n’a pas pu être lu sur votre ordinateur (déplacé, ou accès refusé). Déposez-le à nouveau.');
    }
  }
  let rep: Response;
  try { rep = await fetch(s.url, { signal: o.signal }); } catch {
    return refus('reseau', 'La maquette n’a pas pu être téléchargée (connexion interrompue ?). Réessayez dans un instant.');
  }
  if (!rep.ok) return refus('reseau', `La maquette n’a pas pu être téléchargée (réponse ${rep.status}). Le lien a peut-être expiré : rouvrez-la depuis le projet.`);
  const total = Number(rep.headers.get('content-length')) || 0;
  if (total > TAILLE_MAX_OCTETS) return diagnostiquerIfc({ length: total } as unknown as Uint8Array) as Refus;
  if (!rep.body || total === 0) return new Uint8Array(await rep.arrayBuffer());
  const lecteur = rep.body.getReader();
  const parts: Uint8Array[] = [];
  let recu = 0;
  for (;;) {
    const { done, value } = await lecteur.read();
    if (done) break;
    parts.push(value);
    recu += value.length;
    o.progression?.(0.2 * Math.min(1, recu / total), 'fichier');
  }
  const res = new Uint8Array(recu);
  let k = 0;
  for (const p of parts) { res.set(p, k); k += p.length; }
  return res;
}

/* ───────────── Ouverture ───────────── */

/** BIM-10 — lecture dans un Web Worker (l'onglet ne se fige plus) ; « repli » : le fil principal reprend. */
function lireDansWorker(octets: Uint8Array, nomFichier: string | null, o: OptionsOuverture): Promise<ResultatAnalyse | Refus | 'repli'> {
  return new Promise((resoudre) => {
    let w: Worker;
    try { w = new Worker(new URL('./lecteurIfc.worker.ts', import.meta.url), { type: 'module' }); } catch { resoudre('repli'); return; }
    let fini = false;
    const finir = (r: ResultatAnalyse | Refus | 'repli') => { if (fini) return; fini = true; o.signal?.removeEventListener('abort', surAbandon); try { w.terminate(); } catch { /* */ } resoudre(r); };
    const surAbandon = () => finir(refus('lecture', 'Ouverture annulée.'));
    o.signal?.addEventListener('abort', surAbandon);
    w.onerror = (e) => { e.preventDefault?.(); finir('repli'); };
    w.onmessageerror = () => finir('repli');
    w.onmessage = (e: MessageEvent) => {
      const m = lireMessageDuLecteur(e.data);
      if (!m) return;
      if (m.type === 'progression') o.progression?.(m.part, m.etape);
      else if (m.type === 'ok') finir({ ok: true, maquette: m.maquette, morceaux: m.morceaux, mesures: m.mesures });
      else if (m.type === 'refus') finir(m.refus);
      else finir('repli');
    };
    // Copie transférée : les octets de l'appelant restent intacts.
    const copie = octets.slice();
    w.postMessage({ type: 'lire', octets: copie, nomFichier } satisfies MessageVersLecteur, [copie.buffer]);
  });
}

export async function ouvrirMaquette(source: SourceIfc, o: OptionsOuverture = {}): Promise<MaquetteOuverte | Refus> {
  const t0 = performance.now();
  const annule = () => o.signal?.aborted === true;
  o.progression?.(0, 'fichier');
  const octets = await lireSource(source, o);
  if (!(octets instanceof Uint8Array)) return octets;
  const diagnostic = diagnostiquerIfc(octets);
  if (!diagnostic.ok) return diagnostic;
  o.progression?.(0.2, 'lecteur');
  if (!webIfcDisponible()) {
    return refus('lecteur-absent', `Le lecteur IFC n’est pas encore installé sur ce site. Commande à lancer dans le dossier du site : ${COMMANDE_INSTALLATION}`);
  }
  const nom = nomDeSource(source);
  const fin = (r: ResultatAnalyse | Refus, fil: 'worker' | 'principal'): MaquetteOuverte | Refus =>
    (r.ok ? { ok: true, maquette: r.maquette, morceaux: r.morceaux, diagnostic, dureeMs: Math.round(performance.now() - t0), mesures: r.mesures, fil } : r);
  if (o.fil !== 'principal' && typeof Worker !== 'undefined') {
    const r = await lireDansWorker(octets, nom, o);
    if (r !== 'repli') return fin(r, 'worker');
    if (annule()) return refus('lecture', 'Ouverture annulée.');
  }
  // Repli : fil principal, maillage par lots avec pauses (barre de progression vivante).
  let api: IfcApiNavigateur;
  try { api = await chargerWebIfc(); } catch (e) {
    return refus('lecteur-absent', `Le lecteur IFC n’a pas pu être chargé (${e instanceof Error ? e.message : String(e)}). Rechargez la page.`);
  }
  await pause();
  const r = await analyserOctets(api, octets, { mode: 'lots', nomFichier: nom, pause, annule, ...(o.progression ? { progression: o.progression } : {}) });
  return fin(r, 'principal');
}
