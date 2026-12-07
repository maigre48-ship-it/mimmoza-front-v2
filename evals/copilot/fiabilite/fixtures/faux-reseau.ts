// evals/copilot/fiabilite/fixtures/faux-reseau.ts — BANC-FIABILITE-1 (07/12/2026)
// Faux réseau pour le banc hors ligne : chaque route répond par une réponse ENREGISTRÉE.
//   · origine 'reel'        : corps recopié des appels réels (fixtures des journaux RISQUES-3 / RISQUES-4 / URBA-3) ;
//   · origine 'synthetique' : corps fabriqué pour le banc, signalé comme tel dans le rapport (jamais présenté comme réel).
// Toute URL sans route répond 599 « hors banc » et est relevée : un cas qui en dépend le dit.
export type Origine = 'reel' | 'synthetique';
export interface Route { motif: RegExp; status?: number; corps: unknown; origine: Origine; note?: string }
export interface AppelRelevé { url: string; route: string | null; origine: Origine | null; status: number }

export function fauxFetch(routes: Route[]) {
  const appels: AppelRelevé[] = [];
  const f = async (entree: RequestInfo | URL, _init?: RequestInit): Promise<Response> => {
    const url = typeof entree === 'string' ? entree : entree instanceof URL ? entree.href : entree.url;
    const r = routes.find((x) => x.motif.test(url));
    if (!r) {
      appels.push({ url, route: null, origine: null, status: 599 });
      return new Response('hors banc', { status: 599 });
    }
    const status = r.status ?? 200;
    appels.push({ url, route: r.motif.source, origine: r.origine, status });
    const corps = typeof r.corps === 'string' ? r.corps : r.corps == null ? '' : JSON.stringify(r.corps);
    // 204 : aucun corps autorisé par la spécification Fetch.
    return new Response(status === 204 ? null : corps, { status, headers: { 'Content-Type': 'application/json' } });
  };
  return { fetch: f, appels };
}

/** Remplace globalThis.fetch le temps de `fn`, puis le restaure (même en cas d'exception). */
export async function avecFauxReseau<T>(routes: Route[], fn: () => Promise<T>): Promise<{ resultat: T; appels: AppelRelevé[] }> {
  const { fetch: f, appels } = fauxFetch(routes);
  const avant = globalThis.fetch;
  globalThis.fetch = f as typeof fetch;
  try {
    return { resultat: await fn(), appels };
  } finally {
    globalThis.fetch = avant;
  }
}
