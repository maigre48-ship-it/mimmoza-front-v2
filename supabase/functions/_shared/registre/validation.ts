// supabase/functions/_shared/registre/validation.ts
// T1.4 — validation d'une entrée contre le JSON Schema d'un outil (sous-ensemble utilisé par les outils de copilot-chat
// et du catalogue Studio : type, enum, required, properties, items, minimum/maximum, minLength/maxLength,
// minItems/maxItems, additionalProperties: false). Mots-clés inconnus : ignorés (jamais un faux refus).
// Les champs posés par le SERVEUR (préfixe `__`, ex. `__appel_id` de BIM-17) ne sont pas contrôlés.
import type { JSONSchema } from './contrat.ts';

export interface ResultatValidation { ok: boolean; erreurs: string[] }

const typeDe = (v: unknown): string =>
  v === null ? 'null' : Array.isArray(v) ? 'array' : typeof v === 'number' ? (Number.isInteger(v) ? 'integer' : 'number') : typeof v;

function typeAccepte(attendu: string, reel: string): boolean {
  if (attendu === reel) return true;
  if (attendu === 'number' && reel === 'integer') return true;
  return false;
}

function verifier(schema: JSONSchema | undefined, v: unknown, chemin: string, erreurs: string[]): void {
  if (!schema || typeof schema !== 'object') return;
  const s = schema as Record<string, unknown>;
  const reel = typeDe(v);
  if (s.type !== undefined) {
    const types = Array.isArray(s.type) ? (s.type as string[]) : [s.type as string];
    if (!types.some((t) => typeAccepte(t, reel))) {
      erreurs.push(`${chemin || 'entrée'} : type ${reel}, attendu ${types.join(' | ')}`);
      return;
    }
  }
  if (Array.isArray(s.enum) && !s.enum.some((e) => e === v)) erreurs.push(`${chemin} : valeur hors liste (${JSON.stringify(v)?.slice(0, 60)})`);
  if (reel === 'integer' || reel === 'number') {
    if (typeof s.minimum === 'number' && (v as number) < s.minimum) erreurs.push(`${chemin} : ${v} < minimum ${s.minimum}`);
    if (typeof s.maximum === 'number' && (v as number) > s.maximum) erreurs.push(`${chemin} : ${v} > maximum ${s.maximum}`);
  }
  if (reel === 'string') {
    const n = (v as string).length;
    if (typeof s.minLength === 'number' && n < s.minLength) erreurs.push(`${chemin} : longueur ${n} < ${s.minLength}`);
    if (typeof s.maxLength === 'number' && n > s.maxLength) erreurs.push(`${chemin} : longueur ${n} > ${s.maxLength}`);
  }
  if (reel === 'array') {
    const a = v as unknown[];
    if (typeof s.minItems === 'number' && a.length < s.minItems) erreurs.push(`${chemin} : ${a.length} éléments < ${s.minItems}`);
    if (typeof s.maxItems === 'number' && a.length > s.maxItems) erreurs.push(`${chemin} : ${a.length} éléments > ${s.maxItems}`);
    if (s.items && typeof s.items === 'object') a.forEach((x, i) => verifier(s.items as JSONSchema, x, `${chemin}[${i}]`, erreurs));
  }
  if (reel === 'object') {
    const o = v as Record<string, unknown>;
    const props = (s.properties ?? {}) as Record<string, JSONSchema>;
    for (const r of (Array.isArray(s.required) ? s.required : []) as string[]) {
      if (o[r] === undefined) erreurs.push(`${chemin ? chemin + '.' : ''}${r} : obligatoire`);
    }
    for (const [k, x] of Object.entries(o)) {
      if (k.startsWith('__')) continue;
      if (props[k]) verifier(props[k], x, chemin ? `${chemin}.${k}` : k, erreurs);
      else if (s.additionalProperties === false) erreurs.push(`${chemin ? chemin + '.' : ''}${k} : champ non prévu`);
    }
  }
}

export function validerEntree(schema: JSONSchema, entree: unknown): ResultatValidation {
  const erreurs: string[] = [];
  verifier(schema, entree, '', erreurs);
  return { ok: erreurs.length === 0, erreurs };
}
