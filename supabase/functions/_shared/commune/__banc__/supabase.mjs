// Remplace @supabase/supabase-js : createClient() délègue à globalThis.__bancSupabase (voir banc.mjs).
export function createClient(...args) {
  if (typeof globalThis.__bancSupabase !== 'function') throw new Error('[banc] __bancSupabase non défini');
  return globalThis.__bancSupabase(...args);
}
export class SupabaseClient {}
