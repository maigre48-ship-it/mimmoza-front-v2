// supabase/functions/copilot-chat/__outils__/deno-node-hooks.mjs
// Crochets de résolution Node pour les spécificateurs Deno. Aucune dépendance n'est installée :
//   · jsr:@std/assert et deno.land/std/assert → adaptateur sur node:assert (std-assert.mjs) ;
//   · npm:@supabase/supabase-js, esm.sh/@supabase → client factice qui lève à l'usage (les tests injectent leurs dépôts) ;
//   · tout autre npm: (pglite, unpdf…) → module qui lève à l'import : le test qui en dépend est signalé, pas masqué.
import { pathToFileURL } from 'node:url';
const ASSERT = new URL('./std-assert.mjs', import.meta.url).href;
const SUPABASE = new URL('./supabase-factice.mjs', import.meta.url).href;
export async function resolve(specifier, context, next) {
  if (/^jsr:@std\/assert|deno\.land\/std@[^/]+\/assert/.test(specifier)) return { url: ASSERT, shortCircuit: true };
  if (/^npm:@supabase\/supabase-js|esm\.sh\/@supabase\/supabase-js/.test(specifier)) return { url: SUPABASE, shortCircuit: true };
  if (/^(npm|jsr):|^https?:/.test(specifier)) {
    return { url: 'data:text/javascript,' + encodeURIComponent(`throw new Error(${JSON.stringify('[deno-node] dépendance non disponible sous Node : ' + specifier)});`), shortCircuit: true };
  }
  try {
    return await next(specifier, context);
  } catch (e) {
    // Paquet nu introuvable (ex. 'zod') : dossier node_modules de secours, désigné explicitement (jamais deviné) :
    //   $env:DENO_NODE_MODULES = 'C:\Users\maigr\Dev\mimmoza-front-v2\node_modules'
    const secours = process.env.DENO_NODE_MODULES;
    if (secours && e?.code === 'ERR_MODULE_NOT_FOUND' && /^[@a-z]/i.test(specifier)) {
      return next(specifier, { ...context, parentURL: pathToFileURL(secours.replace(/[\\/]+$/, '') + '/../package.json').href });
    }
    throw e;
  }
}
