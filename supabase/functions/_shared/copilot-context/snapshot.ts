export const CONTEXT_SNAPSHOT_SCHEMA_VERSION = 1 as const;
export const CONTEXT_SNAPSHOT_LIMITS = { maxDepth: 12, maxArrayItems: 200, maxObjectKeys: 300, maxStringLength: 16_000, maxSerializedBytes: 96_000 } as const;

export type JsonValue = string | number | boolean | null | JsonValue[] | { [key: string]: JsonValue };
export interface ContextSnapshot {
  schema_version: typeof CONTEXT_SNAPSHOT_SCHEMA_VERSION;
  captured_at: string;
  context: Record<string, JsonValue>;
  context_hash: string;
}

const BLOCKED_KEYS = /^(?:authorization|api[_-]?key|access[_-]?token|refresh[_-]?token|password|secret|attachments?|file|files)$/i;
const LONG_BASE64 = /^[A-Za-z0-9+/]+={0,2}$/;

function looksLikeBase64(value: string): boolean {
  const compact = value.replace(/\s/g, '');
  return /^data:[^;,]+;base64,/i.test(value) || (compact.length > 512 && compact.length % 4 === 0 && LONG_BASE64.test(compact));
}

function sanitizeValue(value: unknown, depth: number, seen: WeakSet<object>): JsonValue | undefined {
  if (value === null) return null;
  if (typeof value === 'boolean') return value;
  if (typeof value === 'string') return looksLikeBase64(value) ? undefined : value.slice(0, CONTEXT_SNAPSHOT_LIMITS.maxStringLength);
  if (typeof value === 'number') return Number.isFinite(value) ? value : undefined;
  if (typeof value !== 'object' || depth >= CONTEXT_SNAPSHOT_LIMITS.maxDepth || seen.has(value)) return undefined;
  seen.add(value);
  if (Array.isArray(value)) {
    const result = value.slice(0, CONTEXT_SNAPSHOT_LIMITS.maxArrayItems)
      .map((item) => sanitizeValue(item, depth + 1, seen)).filter((item): item is JsonValue => item !== undefined);
    seen.delete(value);
    return result;
  }
  const result: Record<string, JsonValue> = {};
  const entries = Object.entries(value as Record<string, unknown>).filter(([key]) => !BLOCKED_KEYS.test(key))
    .sort(([a], [b]) => a.localeCompare(b)).slice(0, CONTEXT_SNAPSHOT_LIMITS.maxObjectKeys);
  for (const [key, item] of entries) {
    const sanitized = sanitizeValue(item, depth + 1, seen);
    if (sanitized !== undefined) result[key] = sanitized;
  }
  seen.delete(value);
  return result;
}

function stableStringify(value: JsonValue | Record<string, JsonValue>): string {
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(',')}]`;
  return `{${Object.keys(value).sort().map((key) => `${JSON.stringify(key)}:${stableStringify(value[key])}`).join(',')}}`;
}

/**
 * INTEGRATION-4 (B4) — clés gardées en priorité quand le contexte dépasse maxSerializedBytes : elles disent OÙ est
 * l'utilisateur et QUI il est. Elles ne sont réduites qu'en dernier recours (s'il ne reste qu'elles).
 */
export const CLES_CONTEXTE_PRIORITAIRES: readonly string[] = ['vertical', 'route', 'user'];

const octets = (v: JsonValue | Record<string, JsonValue>): number => new TextEncoder().encode(stableStringify(v)).length;

/**
 * Réduit une valeur pour qu'elle tienne à peu près dans `budget` octets (undefined = rien ne tient : la clé est retirée).
 * Objet : garde ses clés de la plus PETITE à la plus grosse tant qu'elles tiennent (les petites clés d'abord).
 * Tableau : garde un préfixe (l'ordre a un sens). Chaîne : tronquée. Nombre, booléen, null : rien à réduire.
 */
function reduireValeur(value: JsonValue, budget: number): JsonValue | undefined {
  if (budget <= 2) return undefined;
  if (typeof value === 'string') {
    let coupe = value.slice(0, Math.max(0, budget - 2));
    while (coupe.length && octets(coupe) > budget) coupe = coupe.slice(0, Math.floor(coupe.length * 0.9));
    return coupe.length ? coupe : undefined;
  }
  if (Array.isArray(value)) {
    const garde: JsonValue[] = [];
    let total = 2;
    for (const item of value) {
      const t = octets(item) + 1;
      if (total + t > budget) break;
      garde.push(item);
      total += t;
    }
    return garde.length ? garde : undefined;
  }
  if (value && typeof value === 'object') {
    const entrees = Object.entries(value).map(([k, v]) => ({ k, v, t: octets(k) + octets(v) + 2 })).sort((a, b) => a.t - b.t);
    const garde: Record<string, JsonValue> = {};
    let total = 2;
    for (const { k, v, t } of entrees) {
      if (total + t > budget) break;
      garde[k] = v;
      total += t;
    }
    return Object.keys(garde).length ? garde : undefined;
  }
  return undefined;
}

/**
 * Borne de taille (maxSerializedBytes). AVANT (QUALITE-1, B4) : retirait la DERNIÈRE clé par ordre alphabétique, donc
 * perdait `vertical`, `user`, `route`… et gardait le bloc volumineux. APRÈS : on réduit d'abord le PLUS GROS bloc hors
 * clés prioritaires (ses petites sous-clés sont gardées), puis le suivant ; les clés prioritaires et les petites clés
 * restent entières. Chaque tour retire ou rétrécit strictement une valeur : la boucle termine.
 */
export function sanitizeContext(value: unknown): Record<string, JsonValue> {
  const sanitized = sanitizeValue(value, 0, new WeakSet());
  if (!sanitized || Array.isArray(sanitized) || typeof sanitized !== 'object') return {};
  const result = { ...(sanitized as Record<string, JsonValue>) };
  const max = CONTEXT_SNAPSHOT_LIMITS.maxSerializedBytes;
  let total = octets(result);
  while (total > max) {
    const cles = Object.keys(result);
    if (!cles.length) break;
    const ordinaires = cles.filter((k) => !CLES_CONTEXTE_PRIORITAIRES.includes(k));
    const candidates = ordinaires.length ? ordinaires : cles;
    let cle = candidates[0];
    let taille = octets(result[cle]);
    for (const k of candidates.slice(1)) {
      const t = octets(result[k]);
      if (t > taille) { cle = k; taille = t; }
    }
    const reduit = reduireValeur(result[cle], taille - (total - max));
    if (reduit === undefined || octets(reduit) >= taille) delete result[cle];
    else result[cle] = reduit;
    total = octets(result);
  }
  return result;
}

function mergeObjects(persisted: Record<string, JsonValue>, current: Record<string, JsonValue>): Record<string, JsonValue> {
  const merged = { ...persisted };
  for (const [key, value] of Object.entries(current)) {
    const old = merged[key];
    merged[key] = old && value && !Array.isArray(old) && !Array.isArray(value) && typeof old === 'object' && typeof value === 'object'
      ? mergeObjects(old as Record<string, JsonValue>, value as Record<string, JsonValue>) : value;
  }
  return merged;
}

/**
 * Champs ATTACHÉS À UN BIEN PRÉCIS, purgés dès que le client annonce une
 * nouvelle route sans les fournir.
 *
 * Le problème corrigé : seul `pageContext` était purgé au changement de route.
 * `parcel`, `activeDeal`, `risk_study`, `pageSnapshot`, `implantation_2d`,
 * `predictive_snapshot` et `valuation_engine` ne sont envoyés par le front que
 * lorsqu'ils existent (spread conditionnel côté client) : leur absence n'était
 * donc jamais interprétée comme « il n'y en a plus », et la fusion les
 * reconduisait indéfiniment. Un « autour de mon projet » posé vingt messages
 * plus tard pouvait porter sur une parcelle abandonnée depuis longtemps — sans
 * qu'aucun écran ne le signale.
 *
 * `study` et `promoteur_chain` ne sont PAS dans cette liste : ils décrivent
 * l'opération promoteur active, qui survit légitimement à un changement de
 * page à l'intérieur de la chaîne d'études.
 */
const CHAMPS_LIES_AU_BIEN = [
  'parcel',
  'activeDeal',
  'risk_study',
  'pageSnapshot',
  'implantation_2d',
  'predictive_snapshot',
  'valuation_engine',
  'listing_id',
  'listing_url',
] as const;

/** BILAN-INDICES-5 — retire de la fusion le code commune du deal que la page courante n'a pas redonné. */
function retirerCodeDealNonRedonne(merged: Record<string, JsonValue>, incoming: Record<string, JsonValue>): void {
  const pc = merged.pageContext, inc = incoming.pageContext;
  if (!pc || typeof pc !== 'object' || Array.isArray(pc)) return;
  const recu = inc && typeof inc === 'object' && !Array.isArray(inc) ? inc as Record<string, JsonValue> : {};
  const p = pc as Record<string, JsonValue>;
  if (!Object.prototype.hasOwnProperty.call(recu, 'code_insee')) delete p.code_insee;
  if (!Object.prototype.hasOwnProperty.call(recu, 'code_insee_origine')) delete p.code_insee_origine;
}

export function mergeContexts(persisted: unknown, current: unknown): Record<string, JsonValue> {
  const previous = sanitizeContext(persisted);
  const incoming = sanitizeContext(current);
  const merged = mergeObjects(previous, incoming);

  const aRoute = Object.prototype.hasOwnProperty.call(incoming, 'route');
  const has = (o: Record<string, JsonValue>, k: string) => Object.prototype.hasOwnProperty.call(o, k);

  if (aRoute) {
    if (!has(incoming, 'pageContext')) delete merged.pageContext;
    // BILAN-INDICES-5 : le code commune du deal (pageContext.code_insee, origine « deal ») n'est valable que pour la
    // page qui l'envoie. La fusion profonde le reconduirait sur une page qui ne l'envoie plus : on le retire.
    else retirerCodeDealNonRedonne(merged, incoming);

    // Le client vient de décrire où il se trouve. Tout ce qui décrit un BIEN et
    // qu'il n'a pas redonné n'est plus d'actualité : on ne le reconduit pas.
    const routeChangee = previous.route !== incoming.route;
    if (routeChangee) {
      for (const champ of CHAMPS_LIES_AU_BIEN) {
        if (!has(incoming, champ)) delete merged[champ];
      }
    }
  }

  return sanitizeContext(merged);
}

export async function createContextSnapshot(context: unknown, capturedAt = new Date().toISOString()): Promise<ContextSnapshot> {
  const sanitized = sanitizeContext(context);
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(stableStringify(sanitized)));
  return {
    schema_version: CONTEXT_SNAPSHOT_SCHEMA_VERSION,
    captured_at: capturedAt,
    context: sanitized,
    context_hash: Array.from(new Uint8Array(bytes), (byte) => byte.toString(16).padStart(2, '0')).join(''),
  };
}
