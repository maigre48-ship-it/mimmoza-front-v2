// evals/copilot/fiabilite/__outils__/capture-serve-hooks.mjs — voir capture-serve.mjs.
const MODULE = new URL('./serve-capture.mjs', import.meta.url).href;
export async function resolve(specifier, context, next) {
  if (/deno\.land\/std@[^/]+\/http\/server\.ts$/.test(specifier)) return { url: MODULE, shortCircuit: true };
  return next(specifier, context);
}
