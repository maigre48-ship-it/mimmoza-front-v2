// supabase/functions/copilot-chat/__outils__/deno-node-hooks.mjs
// Crochets de résolution Node pour les spécificateurs Deno. Aucune dépendance n'est installée :
//   · jsr:@std/assert et deno.land/std/assert → adaptateur sur node:assert (std-assert.mjs) ;
//   · npm:@supabase/supabase-js, esm.sh/@supabase → client factice qui lève à l'usage (les tests injectent leurs dépôts) ;
//   · tout autre npm: (pglite, unpdf…) → module qui lève à l'import : le test qui en dépend est signalé, pas masqué.
const ASSERT = new URL('./std-assert.mjs', import.meta.url).href;
const SUPABASE = new URL('./supabase-factice.mjs', import.meta.url).href;
export async function resolve(specifier, context, next) {
  if (/^jsr:@std\/assert|deno\.land\/std@[^/]+\/assert/.test(specifier)) return { url: ASSERT, shortCircuit: true };
  if (/^npm:@supabase\/supabase-js|esm\.sh\/@supabase\/supabase-js/.test(specifier)) return { url: SUPABASE, shortCircuit: true };
  if (/^(npm|jsr):|^https?:/.test(specifier)) {
    return { url: 'data:text/javascript,' + encodeURIComponent(`throw new Error(${JSON.stringify('[deno-node] dépendance non disponible sous Node : ' + specifier)});`), shortCircuit: true };
  }
  return next(specifier, context);
}
