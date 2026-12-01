// supabase/functions/_shared/auth/appelant.ts
// =============================================================================
// SÉCURITÉ P0 (30/11/2026) — identification de l'appelant d'une Edge Function
// déployée avec verify_jwt = false (la passerelle laisse tout passer : c'est au
// code de vérifier).
//
// Trois appelants possibles, chaque fonction choisit ceux qu'elle accepte :
//   · 'cron'        : en-tête `x-mimmoza-cron` égal au secret MIMMOZA_CRON_SECRET
//                     (le même secret est lu dans Vault par pg_cron : `cron_edge_secret`) ;
//   · 'service'     : `Authorization: Bearer <clé de service>` — clés `sb_secret_…`
//                     (SUPABASE_SECRET_KEYS) ou clé legacy service_role (appels
//                     internes : copilot-chat, api-gateway, market-study-v1…) ;
//   · 'utilisateur' : `Authorization: Bearer <JWT d'un compte connecté>`, vérifié
//                     auprès de GoTrue (/auth/v1/user). La clé anon publique n'est
//                     PAS un utilisateur : elle est refusée.
//
// Comparaisons de secrets en temps constant. Aucun secret n'est journalisé.
// =============================================================================

export type TypeAppelant = 'cron' | 'service' | 'utilisateur';
export type Appelant =
  | { type: 'cron' }
  | { type: 'service' }
  | { type: 'utilisateur'; userId: string };

export interface OptionsAppelant {
  env?: (nom: string) => string | undefined;
  fetch?: typeof fetch;
}

const envDeno = (n: string): string | undefined => (globalThis as { Deno?: { env: { get(k: string): string | undefined } } }).Deno?.env.get(n);

/** Égalité en temps constant (ne s'arrête pas au premier octet différent). */
export function egalTempsConstant(a: string, b: string): boolean {
  const ea = new TextEncoder().encode(a);
  const eb = new TextEncoder().encode(b);
  let diff = ea.length ^ eb.length;
  const n = Math.max(ea.length, eb.length);
  for (let i = 0; i < n; i++) diff |= (ea[i] ?? 0) ^ (eb[i] ?? 0);
  return diff === 0;
}

function valeursJson(brut: string | undefined): string[] {
  if (!brut) return [];
  try {
    const p = JSON.parse(brut);
    if (typeof p === 'string') return [p];
    if (p && typeof p === 'object') return Object.values(p).filter((v): v is string => typeof v === 'string');
  } catch { return [brut]; }
  return [];
}

/** Clés de service acceptées : clés secrètes ET clé legacy (les appels internes existants utilisent l'une ou l'autre). */
export function clesService(env: (nom: string) => string | undefined = envDeno): string[] {
  const cles = [
    ...valeursJson(env('SUPABASE_SECRET_KEYS')),
    env('SUPABASE_SERVICE_ROLE_KEY') ?? '',
    env('SERVICE_ROLE_KEY') ?? '',
  ].map((c) => c.trim());
  return [...new Set(cles.filter((c) => c.length >= 20))];
}

function jetonBearer(req: Request): string {
  const brut = (req.headers.get('authorization') ?? '').trim();
  return brut.toLowerCase().startsWith('bearer ') ? brut.slice(7).trim() : '';
}

/** Vrai si l'en-tête `x-mimmoza-cron` porte le secret partagé (32 caractères minimum côté serveur). */
export function estAppelCron(req: Request, env: (nom: string) => string | undefined = envDeno): boolean {
  const attendu = (env('MIMMOZA_CRON_SECRET') ?? '').trim();
  const recu = (req.headers.get('x-mimmoza-cron') ?? '').trim();
  if (attendu.length < 32 || !recu) return false;
  return egalTempsConstant(attendu, recu);
}

/** Vrai si `Authorization: Bearer` porte exactement une clé de service connue. */
export function estAppelService(req: Request, env: (nom: string) => string | undefined = envDeno): boolean {
  const jeton = jetonBearer(req);
  if (!jeton) return false;
  let ok = false;
  for (const c of clesService(env)) ok = egalTempsConstant(c, jeton) || ok;   // pas de sortie anticipée
  return ok;
}

function clePublique(env: (nom: string) => string | undefined): string {
  return valeursJson(env('SUPABASE_PUBLISHABLE_KEYS'))[0] ?? env('SUPABASE_ANON_KEY') ?? env('SUPABASE_PUBLISHABLE_KEY') ?? '';
}

/** Identifiant du compte connecté porteur du JWT, vérifié par GoTrue ; null sinon (anon, expiré, falsifié). */
export async function utilisateurDuJwt(req: Request, o: OptionsAppelant = {}): Promise<string | null> {
  const env = o.env ?? envDeno;
  const f = o.fetch ?? fetch;
  const jeton = jetonBearer(req);
  const url = (env('SUPABASE_URL') ?? '').replace(/\/+$/, '');
  const apikey = clePublique(env);
  // Un JWT a trois segments ; une clé `sb_…` ou une chaîne vide n'est pas un utilisateur.
  if (!jeton || jeton.split('.').length !== 3 || !url || !apikey) return null;
  try {
    const r = await f(`${url}/auth/v1/user`, {
      headers: { apikey, Authorization: `Bearer ${jeton}` },
      signal: AbortSignal.timeout(8000),
    });
    if (!r.ok) return null;
    const u = await r.json() as { id?: unknown; role?: unknown };
    if (typeof u?.id !== 'string' || !u.id) return null;
    if (u.role !== undefined && u.role !== 'authenticated') return null;
    return u.id;
  } catch {
    return null;
  }
}

/** Premier appelant reconnu parmi ceux que la fonction accepte ; null = refuser (401). */
export async function identifierAppelant(
  req: Request,
  accepter: readonly TypeAppelant[],
  o: OptionsAppelant = {},
): Promise<Appelant | null> {
  const env = o.env ?? envDeno;
  if (accepter.includes('cron') && estAppelCron(req, env)) return { type: 'cron' };
  if (accepter.includes('service') && estAppelService(req, env)) return { type: 'service' };
  if (accepter.includes('utilisateur')) {
    const userId = await utilisateurDuJwt(req, o);
    if (userId) return { type: 'utilisateur', userId };
  }
  return null;
}

/** Réponse 401 homogène (aucun détail sur la cause). */
export function reponseNonAutorise(entetes: Record<string, string> = {}): Response {
  return new Response(JSON.stringify({ success: false, error: 'UNAUTHORIZED' }), {
    status: 401,
    headers: { ...entetes, 'Content-Type': 'application/json' },
  });
}
