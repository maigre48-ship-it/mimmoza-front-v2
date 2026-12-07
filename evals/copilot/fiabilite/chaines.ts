// evals/copilot/fiabilite/chaines.ts — BANC-FIABILITE-1 (07/12/2026)
// Chaînes de production rejouées HORS LIGNE, sans modifier le code produit :
//   faux Géorisques (réponses enregistrées) → gestionnaire RÉEL de risk-study-v1 / ppr-detail-v1 → fonctions RÉELLES de
//   copilot-chat qui préparent ce que le modèle lit (summarizeRisks, buildRiskStudyBlock, summarizePprDedicated).
// Le texte produit par ces chaînes est ce que Mimmo REÇOIT : s'il dit « 0 arrêté » ou tait une donnée manquante, le
// modèle le répétera. Ce que le modèle ÉCRIT ensuite n'est pas déterministe → mode réel (questions-fiabilite.json).
import { avecFauxReseau, type AppelRelevé, type Route } from './fixtures/faux-reseau.ts';

// deno-lint-ignore no-explicit-any
type Json = any;
type Gestionnaire = (req: Request) => Promise<Response>;

/** Arbre visé : le dépôt courant, ou FIABILITE_RACINE (chemin absolu d'un autre arbre de travail, ex. une branche). */
const RACINE = process.env.FIABILITE_RACINE
  ? new URL(`file://${process.env.FIABILITE_RACINE.replace(/\\/g, '/').replace(/^([A-Za-z]:)/, '/$1').replace(/\/?$/, '/')}`)
  : new URL('../../../', import.meta.url);
const cache = new Map<string, Promise<unknown>>();

/** Importe un module du dépôt une seule fois. `racine` permet de viser un autre arbre de travail (--racine). */
export function importer<T = Json>(chemin: string, racine: URL = RACINE): Promise<T> {
  const url = new URL(chemin, racine).href;
  if (!cache.has(url)) cache.set(url, import(url));
  return cache.get(url) as Promise<T>;
}

/** Existe-t-il ce fichier dans l'arbre visé ? (ex. module absent de main) */
export async function existe(chemin: string, racine: URL = RACINE): Promise<boolean> {
  const { existsSync } = await import('node:fs');
  return existsSync(new URL(chemin, racine));
}

let gestionnaireRiskStudy: Gestionnaire | null = null;
/** Clé de service FICTIVE du banc (jamais une vraie clé ; ≥ 20 caractères comme l'exige clesService). */
const CLE_SERVICE_BANC = 'banc-fiabilite-cle-service-fictive-0000';
let gestionnairePpr: Gestionnaire | null = null;

async function capturerRiskStudy(): Promise<Gestionnaire> {
  if (gestionnaireRiskStudy) return gestionnaireRiskStudy;
  const g = globalThis as Json;
  g.__bancFiabiliteServe = null;
  await importer('supabase/functions/risk-study-v1/index.ts');
  if (typeof g.__bancFiabiliteServe !== 'function') {
    throw new Error("risk-study-v1 : gestionnaire non capturé (lancer avec --import ./evals/copilot/fiabilite/__outils__/capture-serve.mjs)");
  }
  gestionnaireRiskStudy = g.__bancFiabiliteServe;
  return gestionnaireRiskStudy!;
}

async function capturerPpr(): Promise<Gestionnaire> {
  if (gestionnairePpr) return gestionnairePpr;
  const D = (globalThis as Json).Deno;
  const avant = D.serve;
  let capte: Gestionnaire | null = null;
  D.serve = (a: unknown, b?: unknown) => { capte = (typeof a === 'function' ? a : b) as Gestionnaire; return { finished: Promise.resolve(), shutdown: async () => {} }; };
  try { await importer('supabase/functions/ppr-detail-v1/index.ts'); } finally { D.serve = avant; }
  if (!capte) throw new Error('ppr-detail-v1 : gestionnaire non capturé');
  gestionnairePpr = capte;
  return capte;
}

const silence = async <T>(fn: () => Promise<T>): Promise<T> => {
  const { log, warn, error, info } = console;
  console.log = console.warn = console.error = console.info = () => {};
  try { return await fn(); } finally { Object.assign(console, { log, warn, error, info }); }
};

export interface SortieChaine { json: Json; appels: AppelRelevé[] }

/** Appelle le gestionnaire RÉEL de risk-study-v1 avec le faux réseau. */
export async function riskStudy(routes: Route[], payload: Record<string, unknown>): Promise<SortieChaine> {
  const h = await capturerRiskStudy();
  const { resultat, appels } = await avecFauxReseau(routes, () => silence(async () => {
    // INTÉGRATION 14 : risk-study-v1 exige désormais un appelant (SÉCURITÉ-NETTOYAGE-1, 401 sinon). Le banc appelle comme
    // copilot-chat en production : avec une clé de service (FICTIVE, posée pour le seul processus du banc).
    const env = (globalThis as Json).process?.env as Record<string, string | undefined> | undefined;
    if (env && !env.SUPABASE_SERVICE_ROLE_KEY) env.SUPABASE_SERVICE_ROLE_KEY = CLE_SERVICE_BANC;
    const cle = env?.SUPABASE_SERVICE_ROLE_KEY ?? CLE_SERVICE_BANC;
    const res = await h(new Request('http://banc.local/risk-study-v1', { method: 'POST', body: JSON.stringify(payload), headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${cle}` } }));
    return await res.json();
  }));
  return { json: resultat, appels };
}

/** Appelle le gestionnaire RÉEL de ppr-detail-v1 avec le faux réseau. */
export async function pprDetail(routes: Route[], body: Record<string, unknown>): Promise<SortieChaine> {
  const h = await capturerPpr();
  const { resultat, appels } = await avecFauxReseau(routes, () => silence(async () => {
    const res = await h(new Request('http://banc.local/ppr-detail-v1', { method: 'POST', body: JSON.stringify(body), headers: { 'Content-Type': 'application/json' } }));
    return await res.json();
  }));
  return { json: resultat, appels };
}

/** Module copilot-chat/index.ts (Deno.serve neutralisé le temps de l'import). */
export async function indexChat(): Promise<Json> {
  const D = (globalThis as Json).Deno;
  const avant = D.serve;
  D.serve = () => ({ finished: Promise.resolve(), shutdown: async () => {}, ref() {}, unref() {} });
  try { return await silence(() => importer('supabase/functions/copilot-chat/index.ts')); } finally { D.serve = avant; }
}

/** Ce que le modèle lit après get_risks_georisques : résultat d'outil résumé + bloc « Étude de risques ». */
export async function vuParLeModeleRisques(json: Json): Promise<{ resume: Json; bloc: string; texte: string }> {
  const idx = await indexChat();
  const resume = idx.summarizeRisks(json);
  const bloc = String(idx.buildRiskStudyBlock(json) ?? '');
  return { resume, bloc, texte: `${JSON.stringify(resume)}\n${bloc}` };
}
