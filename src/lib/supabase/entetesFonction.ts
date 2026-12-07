// src/lib/supabase/entetesFonction.ts
// =============================================================================
// SÉCURITÉ-NETTOYAGE-1 (07/12/2026) — en-têtes d'un appel `fetch` direct à une Edge Function.
//
// `risk-study-v1` et `dvf-comparables-v1` (verify_jwt = false) n'acceptent plus que la clé de service
// ou le JWT d'un compte connecté : la clé anon publique seule reçoit 401. Les pages qui appelaient
// `fetch(…/functions/v1/risk-study-v1)` avec `Authorization: Bearer <clé anon>` passent donc le jeton
// de la session courante (comme le fait déjà `supabase.functions.invoke`).
//
// Sans session (cas anormal : les pages concernées sont derrière PrivateRoute), on garde l'ancien
// comportement (clé anon) : la fonction répond 401 et la page affiche son message d'erreur habituel.
// =============================================================================

export type LecteurJeton = () => Promise<string | null | undefined>;

/** Jeton d'accès de la session Supabase courante (rafraîchi par supabase-js s'il a expiré), ou null. */
export const lireJetonSession: LecteurJeton = async () => {
  const { supabase } = await import("../supabaseClient");
  const { data } = await supabase.auth.getSession();
  return data.session?.access_token ?? null;
};

/** En-têtes JSON + `apikey` (clé anon, exigée par la passerelle) + `Authorization: Bearer <JWT de session>`. */
export async function entetesAppelFonction(
  cleAnon: string,
  lireJeton: LecteurJeton = lireJetonSession,
): Promise<Record<string, string>> {
  let jeton: string | null | undefined = null;
  try {
    jeton = await lireJeton();
  } catch {
    jeton = null;
  }
  const porteur = typeof jeton === "string" && jeton.trim() ? jeton.trim() : cleAnon;
  return { "Content-Type": "application/json", Authorization: `Bearer ${porteur}`, apikey: cleAnon };
}
