// _shared/commune/__banc__/hooks.mjs — COMMUNE-RESOLUTION-3. Crochets de résolution du banc « handler complet » :
// enregistrés APRÈS ceux de copilot-chat/__outils__/deno-node.mjs, ils passent donc en premier.
//   · deno.land/std…/http/server.ts → serve.mjs (capture le handler au lieu de démarrer un serveur) ;
//   · esm.sh/@supabase/supabase-js  → supabase.mjs (client programmable : globalThis.__bancSupabase).
// Ne sert qu'aux tests : aucun fichier de ce dossier n'est importé par une fonction déployée.
const SERVE = new URL('./serve.mjs', import.meta.url).href;
const SUPABASE = new URL('./supabase.mjs', import.meta.url).href;
export async function resolve(specifier, context, next) {
  if (/deno\.land\/std@[^/]+\/http\/server\.ts$/.test(specifier)) return { url: SERVE, shortCircuit: true };
  if (/^npm:@supabase\/supabase-js|esm\.sh\/@supabase\/supabase-js/.test(specifier)) return { url: SUPABASE, shortCircuit: true };
  return next(specifier, context);
}
