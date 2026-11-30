// src/spaces/copilot/studio3d/visionneuseIfc/lecteurIfc.worker.ts
//
// BIM-10 — WEB WORKER de lecture IFC : l'analyse STEP et le maillage ne figent plus l'onglet. web-ifc est inclus dans
// CE morceau (import.meta.glob « eager » : aucun import dynamique, compatible avec le format iife des workers Vite) ;
// sans le paquet, le Worker répond « repli » et le fil principal affiche la commande d'installation.
// Annulation : le fil principal termine le Worker (terminate) — rien ne reste en mémoire.
/// <reference lib="webworker" />
import { analyserOctets, tamponsDe, type ApiAnalyseIfc, type MessageDuLecteur, type MessageVersLecteur } from './analyseIfc.ts';

interface ApiWorker extends ApiAnalyseIfc { Init(localiser?: (chemin: string) => string, filUnique?: boolean): Promise<void> }
const modules = import.meta.glob('/node_modules/web-ifc/web-ifc-api.js', { eager: true }) as Record<string, { IfcAPI?: new () => ApiWorker }>;
const wasms = import.meta.glob('/node_modules/web-ifc/web-ifc.wasm', { eager: true, query: '?url', import: 'default' }) as Record<string, string>;

const portee = self as unknown as DedicatedWorkerGlobalScope;
const poster = (m: MessageDuLecteur, t: Transferable[] = []) => portee.postMessage(m, t);

portee.onmessage = async (e: MessageEvent<MessageVersLecteur>) => {
  if (e.data?.type !== 'lire') return;
  const W = Object.values(modules)[0]?.IfcAPI;
  const wasm = Object.values(wasms)[0];
  if (!W || !wasm) { poster({ type: 'repli', raison: 'web-ifc absent du Worker' }); return; }
  let api: ApiWorker;
  try {
    api = new W();
    await api.Init((chemin) => (chemin.endsWith('.wasm') ? wasm : chemin), true);
  } catch (err) { poster({ type: 'repli', raison: err instanceof Error ? err.message : String(err) }); return; }
  poster({ type: 'progression', part: 0.3, etape: 'analyse' });
  const r = await analyserOctets(api, e.data.octets, { mode: 'flux', nomFichier: e.data.nomFichier, progression: (part, etape) => poster({ type: 'progression', part, etape }) });
  if (r.ok) poster({ type: 'ok', maquette: r.maquette, morceaux: r.morceaux, mesures: r.mesures }, tamponsDe(r.morceaux));
  else poster({ type: 'refus', refus: r });
};
