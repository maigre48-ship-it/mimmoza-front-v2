// Adaptateur minimal de jsr:@std/assert sur node:assert (tests lancés sous Node par deno-node.mjs).
import * as na from 'node:assert/strict';
export class AssertionError extends Error {}
export const assert = (v, m) => na.ok(v, m);
export const assertEquals = (a, b, m) => na.deepStrictEqual(a, b, m);
export const assertStrictEquals = (a, b, m) => na.strictEqual(a, b, m);
export const assertNotEquals = (a, b, m) => na.notDeepStrictEqual(a, b, m);
export const assertNotStrictEquals = (a, b, m) => na.notStrictEqual(a, b, m);
export const assertExists = (v, m) => na.ok(v !== null && v !== undefined, m ?? 'valeur absente');
export const assertFalse = (v, m) => na.ok(!v, m);
export const assertMatch = (s, re, m) => na.match(s, re, m);
export const assertNotMatch = (s, re, m) => na.doesNotMatch(s, re, m);
export const assertStringIncludes = (s, x, m) => na.ok(String(s).includes(x), m ?? `« ${x} » absent de « ${String(s).slice(0, 200)} »`);
export const assertArrayIncludes = (a, b, m) => { for (const x of b) na.ok(a.some((y) => { try { na.deepStrictEqual(y, x); return true; } catch { return false; } }), m); };
export const assertAlmostEquals = (a, b, eps = 1e-7, m) => na.ok(Math.abs(a - b) <= eps, m ?? `${a} ≉ ${b}`);
export const assertGreater = (a, b, m) => na.ok(a > b, m ?? `${a} <= ${b}`);
export const assertGreaterOrEqual = (a, b, m) => na.ok(a >= b, m ?? `${a} < ${b}`);
export const assertLess = (a, b, m) => na.ok(a < b, m ?? `${a} >= ${b}`);
export const assertLessOrEqual = (a, b, m) => na.ok(a <= b, m ?? `${a} > ${b}`);
export const assertInstanceOf = (v, C, m) => na.ok(v instanceof C, m);
export const assertObjectMatch = (a, b, m) => { for (const k of Object.keys(b)) { if (b[k] && typeof b[k] === 'object' && !Array.isArray(b[k])) assertObjectMatch(a?.[k], b[k], m); else na.deepStrictEqual(a?.[k], b[k], m); } };
export const fail = (m) => na.fail(m);
export const unreachable = (m) => na.fail(m ?? 'unreachable');
export function assertThrows(fn, a, b, c) {
  let err; try { fn(); } catch (e) { err = e; }
  na.ok(err, 'aucune exception levée');
  const msg = typeof a === 'string' ? a : b;
  if (typeof msg === 'string' && typeof a === 'function') na.ok(String(err?.message).includes(msg), `message « ${err?.message} »`);
  return err;
}
export async function assertRejects(fn, a, b) {
  let err; try { await fn(); } catch (e) { err = e; }
  na.ok(err, 'aucun rejet');
  if (typeof a === 'function' && typeof b === 'string') na.ok(String(err?.message).includes(b), `message « ${err?.message} »`);
  return err;
}
