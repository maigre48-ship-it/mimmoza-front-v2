/**
 * VALIDATEUR JSON SCHEMA DRAFT-07 MINIMAL — FUS-03.
 *
 * Couvre exactement les mots-clés employés par `project-graph.v1.schema.json`
 * (contrat FUS-02). Aucune dépendance : le Studio n'embarque pas de validateur
 * JSON Schema et le lot interdit toute installation comme toute dépendance
 * d'exécution vers le `node_modules` d'un dépôt voisin.
 *
 * Un mot-clé NON géré rencontré dans le schéma lève une erreur au chargement
 * (`assertSupportedKeywords`) : le validateur ne peut pas ignorer en silence
 * une contrainte du contrat.
 */

export type JsonValue = null | boolean | number | string | JsonValue[] | { [k: string]: JsonValue };
export type SchemaNode = { readonly [k: string]: unknown } | boolean;

export interface SchemaError {
  readonly path: string;
  readonly keyword: string;
  readonly message: string;
}

const SUPPORTED = new Set([
  '$schema', '$id', 'title', 'description', 'definitions', '$ref',
  'type', 'properties', 'required', 'additionalProperties', 'propertyNames',
  'enum', 'const', 'pattern', 'minLength', 'maxLength', 'minimum', 'maximum',
  'minItems', 'maxItems', 'uniqueItems', 'items', 'oneOf', 'anyOf', 'allOf', 'not',
  'if', 'then', 'else', 'format',
]);

export function assertSupportedKeywords(schema: unknown, path = '#'): void {
  if (typeof schema !== 'object' || schema === null) return;
  if (Array.isArray(schema)) {
    schema.forEach((s, i) => assertSupportedKeywords(s, `${path}/${i}`));
    return;
  }
  for (const [k, v] of Object.entries(schema)) {
    if (!SUPPORTED.has(k)) throw new Error(`Mot-clé JSON Schema non pris en charge : ${k} (${path})`);
    if (k === 'properties' || k === 'definitions') {
      for (const [pk, pv] of Object.entries(v as Record<string, unknown>)) assertSupportedKeywords(pv, `${path}/${k}/${pk}`);
    } else if (k === 'const' || k === 'enum') {
      continue;
    } else if (typeof v === 'object' && v !== null) {
      assertSupportedKeywords(v, `${path}/${k}`);
    }
  }
}

export function deepEqual(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (typeof a !== typeof b || a === null || b === null || typeof a !== 'object') return false;
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  if (Array.isArray(a) && Array.isArray(b)) return a.length === b.length && a.every((x, i) => deepEqual(x, b[i]));
  const ka = Object.keys(a as object).sort();
  const kb = Object.keys(b as object).sort();
  return deepEqual(ka, kb) && ka.every((k) => deepEqual((a as Record<string, unknown>)[k], (b as Record<string, unknown>)[k]));
}

function typeOf(v: unknown): string {
  if (v === null) return 'null';
  if (Array.isArray(v)) return 'array';
  if (typeof v === 'number') return Number.isInteger(v) ? 'integer' : 'number';
  return typeof v;
}

function matchesType(v: unknown, t: string): boolean {
  const actual = typeOf(v);
  if (t === 'number') return actual === 'number' || actual === 'integer';
  return actual === t;
}

const DATE_TIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?(Z|[+-]\d{2}:\d{2})$/;

export class JsonSchemaValidator {
  private readonly root: Record<string, unknown>;
  private readonly patterns = new Map<string, RegExp>();

  constructor(schema: unknown) {
    if (typeof schema !== 'object' || schema === null) throw new Error('Schéma invalide');
    assertSupportedKeywords(schema);
    this.root = schema as Record<string, unknown>;
  }

  validate(instance: unknown): SchemaError[] {
    const errors: SchemaError[] = [];
    this.check(this.root, instance, '', errors);
    return errors;
  }

  isValid(node: SchemaNode, instance: unknown): boolean {
    const errs: SchemaError[] = [];
    this.check(node, instance, '', errs);
    return errs.length === 0;
  }

  resolve(ref: string): SchemaNode {
    if (!ref.startsWith('#/')) throw new Error(`Référence externe non prise en charge : ${ref}`);
    let cur: unknown = this.root;
    for (const part of ref.slice(2).split('/')) {
      cur = (cur as Record<string, unknown>)[part];
      if (cur === undefined) throw new Error(`Référence introuvable : ${ref}`);
    }
    return cur as SchemaNode;
  }

  private re(p: string): RegExp {
    let r = this.patterns.get(p);
    if (!r) {
      r = new RegExp(p, 'u');
      this.patterns.set(p, r);
    }
    return r;
  }

  private check(node: SchemaNode, v: unknown, path: string, errors: SchemaError[]): void {
    if (node === true) return;
    if (node === false) {
      errors.push({ path, keyword: 'false', message: 'aucune valeur autorisée' });
      return;
    }
    const s = node as Record<string, unknown>;
    const err = (keyword: string, message: string, p = path) => errors.push({ path: p, keyword, message });

    if (typeof s['$ref'] === 'string') {
      // draft-07 : les mots-clés voisins d'un $ref sont ignorés.
      this.check(this.resolve(s['$ref']), v, path, errors);
      return;
    }
    if (s['type'] !== undefined) {
      const types = Array.isArray(s['type']) ? (s['type'] as string[]) : [s['type'] as string];
      if (!types.some((t) => matchesType(v, t))) {
        err('type', `type ${typeOf(v)} au lieu de ${types.join('|')}`);
        return;
      }
    }
    if ('const' in s && !deepEqual(v, s['const'])) err('const', `valeur différente de la constante ${JSON.stringify(s['const'])}`);
    if (Array.isArray(s['enum']) && !(s['enum'] as unknown[]).some((e) => deepEqual(e, v))) err('enum', 'valeur hors énumération');

    if (typeof v === 'string') {
      if (typeof s['pattern'] === 'string' && !this.re(s['pattern']).test(v)) err('pattern', `ne respecte pas le motif ${s['pattern']}`);
      const len = [...v].length;
      if (typeof s['minLength'] === 'number' && len < s['minLength']) err('minLength', 'chaîne trop courte');
      if (typeof s['maxLength'] === 'number' && len > s['maxLength']) err('maxLength', 'chaîne trop longue');
      if (s['format'] === 'date-time' && (!DATE_TIME.test(v) || Number.isNaN(Date.parse(v)))) err('format', 'date-time invalide');
    }
    if (typeof v === 'number') {
      if (typeof s['minimum'] === 'number' && v < s['minimum']) err('minimum', `valeur < ${s['minimum']}`);
      if (typeof s['maximum'] === 'number' && v > s['maximum']) err('maximum', `valeur > ${s['maximum']}`);
    }
    if (Array.isArray(v)) {
      if (typeof s['minItems'] === 'number' && v.length < s['minItems']) err('minItems', `moins de ${s['minItems']} éléments`);
      if (typeof s['maxItems'] === 'number' && v.length > s['maxItems']) err('maxItems', `plus de ${s['maxItems']} éléments`);
      if (s['uniqueItems'] === true) {
        for (let i = 0; i < v.length; i++) for (let j = i + 1; j < v.length; j++) {
          if (deepEqual(v[i], v[j])) err('uniqueItems', `éléments ${i} et ${j} identiques`);
        }
      }
      if (s['items'] !== undefined && !Array.isArray(s['items'])) {
        v.forEach((item, i) => this.check(s['items'] as SchemaNode, item, `${path}/${i}`, errors));
      }
    }
    if (typeOf(v) === 'object') {
      const obj = v as Record<string, unknown>;
      const props = (s['properties'] ?? {}) as Record<string, SchemaNode>;
      if (Array.isArray(s['required'])) {
        for (const r of s['required'] as string[]) if (!(r in obj)) err('required', `propriété requise absente : ${r}`);
      }
      for (const [k, val] of Object.entries(obj)) {
        const child = `${path}/${k}`;
        if (s['propertyNames'] !== undefined) {
          const pe: SchemaError[] = [];
          this.check(s['propertyNames'] as SchemaNode, k, child, pe);
          if (pe.length) err('propertyNames', `nom de propriété refusé : ${k}`, child);
        }
        if (k in props) {
          this.check(props[k] as SchemaNode, val, child, errors);
        } else if (s['additionalProperties'] === false) {
          err('additionalProperties', `propriété non autorisée : ${k}`, child);
        } else if (typeof s['additionalProperties'] === 'object' && s['additionalProperties'] !== null) {
          this.check(s['additionalProperties'] as SchemaNode, val, child, errors);
        }
      }
    }
    if (Array.isArray(s['allOf'])) for (const sub of s['allOf'] as SchemaNode[]) this.check(sub, v, path, errors);
    if (Array.isArray(s['anyOf']) && !(s['anyOf'] as SchemaNode[]).some((sub) => this.isValidAt(sub, v))) {
      err('anyOf', 'aucune alternative anyOf ne convient');
    }
    if (Array.isArray(s['oneOf'])) {
      const ok = (s['oneOf'] as SchemaNode[]).filter((sub) => this.isValidAt(sub, v)).length;
      if (ok !== 1) err('oneOf', ok === 0 ? 'aucune alternative oneOf ne convient' : `${ok} alternatives oneOf conviennent`);
    }
    if (s['not'] !== undefined && this.isValidAt(s['not'] as SchemaNode, v)) err('not', 'la valeur satisfait un schéma interdit');
    if (s['if'] !== undefined) {
      if (this.isValidAt(s['if'] as SchemaNode, v)) {
        if (s['then'] !== undefined) this.check(s['then'] as SchemaNode, v, path, errors);
      } else if (s['else'] !== undefined) {
        this.check(s['else'] as SchemaNode, v, path, errors);
      }
    }
  }

  private isValidAt(node: SchemaNode, v: unknown): boolean {
    const errs: SchemaError[] = [];
    this.check(node, v, '', errs);
    return errs.length === 0;
  }
}
