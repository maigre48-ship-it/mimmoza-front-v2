// evals/copilot/fiabilite/__outils__/serve-capture.mjs — remplace std/http/server.ts : serve(h) mémorise h.
// Le dernier gestionnaire enregistré est lu par le banc (globalThis.__bancFiabiliteServe), puis effacé.
export function serve(gestionnaire) {
  globalThis.__bancFiabiliteServe = typeof gestionnaire === 'function' ? gestionnaire : gestionnaire?.handler ?? null;
  return { finished: Promise.resolve(), shutdown: async () => {} };
}
