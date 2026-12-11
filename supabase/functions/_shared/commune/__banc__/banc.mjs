// _shared/commune/__banc__/banc.mjs — COMMUNE-RESOLUTION-3 : banc « handler complet » des études de marché.
// Charge le index.ts d'une fonction Edge sous Node (adaptateur deno-node.mjs), avec :
//   · un client Supabase factice qui ENREGISTRE chaque requête (table, filtres) et répond par `repondre` ;
//   · un fetch simulé (geo.api, BAN, Overpass… : rien ne sort de la machine).
import { register } from 'node:module';

let enregistre = false;
export async function chargerHandler(urlIndex) {
  if (!enregistre) { register(new URL('./hooks.mjs', import.meta.url)); enregistre = true; }
  process.env.SUPABASE_URL ??= 'http://banc.local';
  process.env.SUPABASE_SERVICE_ROLE_KEY ??= 'cle-banc';
  globalThis.__bancHandler = undefined;
  await import(urlIndex);
  if (typeof globalThis.__bancHandler !== 'function') throw new Error('[banc] handler non capturé pour ' + urlIndex);
  return globalThis.__bancHandler;
}

/** Client Supabase factice. `repondre({ table, filtres, head })` → { data, error, count }. Journal : `requetes`. */
export function fauxSupabase(repondre) {
  const requetes = [];
  const client = {
    from(table) {
      const q = { table, filtres: [], head: false, select: null };
      requetes.push(q);
      const resultat = () => {
        const r = repondre(q) ?? {};
        return { data: r.data ?? (q.head ? null : []), error: r.error ?? null, count: r.count ?? (Array.isArray(r.data) ? r.data.length : 0) };
      };
      const b = new Proxy({}, {
        get(_, prop) {
          if (prop === 'then') return (ok, ko) => Promise.resolve(resultat()).then(ok, ko);
          if (prop === 'maybeSingle' || prop === 'single') return () => {
            const r = resultat();
            return Promise.resolve({ ...r, data: Array.isArray(r.data) ? (r.data[0] ?? null) : r.data });
          };
          return (...args) => {
            if (prop === 'select') { q.select = args[0]; if (args[1]?.head) q.head = true; }
            else q.filtres.push([String(prop), ...args]);
            return b;
          };
        },
      });
      return b;
    },
    rpc: (nom, params) => { requetes.push({ table: 'rpc:' + nom, filtres: [['rpc', params]], head: false }); return Promise.resolve({ data: null, error: { message: 'rpc simulée' } }); },
  };
  return { client, requetes };
}

/** Valeur d'un filtre `.eq(colonne, v)` d'une requête enregistrée (undefined si absent). */
export const eq = (q, colonne) => q.filtres.find((f) => f[0] === 'eq' && f[1] === colonne)?.[2];

/**
 * fetch simulé. `geo` : 'ok' (reverse = commune parente, comme geo.api en production) ou 'hors_delai'.
 * `reverse` : réponse de /communes?lat&lon (sans type). `arrondissement` : réponse avec type=arrondissement-municipal.
 * Tout autre appel réseau échoue (VM sans accès : geo.api, BAN, Overpass, data.gouv bloqués).
 */
export function fauxFetch({ geo = 'ok', reverse = null, arrondissement = null, ban = null } = {}) {
  const appels = [];
  const fetch = async (entree, init) => {
    const url = String(entree?.url ?? entree);
    appels.push(url);
    const json = (corps) => new Response(JSON.stringify(corps), { status: 200, headers: { 'Content-Type': 'application/json' } });
    if (url.startsWith('https://geo.api.gouv.fr/')) {
      if (geo === 'hors_delai') throw new DOMException('The operation was aborted due to timeout', 'TimeoutError');
      if (/\/communes\?lat=/.test(url)) return json(/type=arrondissement-municipal/.test(url) ? (arrondissement ? [arrondissement] : []) : (reverse ? [reverse] : []));
      return new Response('introuvable', { status: 404 });
    }
    if (ban && url.startsWith('https://api-adresse.data.gouv.fr/reverse/')) return json(ban);
    throw new TypeError('fetch failed (réseau simulé coupé) : ' + url.slice(0, 60));
  };
  return { fetch, appels };
}

export const REVERSE = {
  paris: { code: '75056', nom: 'Paris', departement: { code: '75' }, region: { nom: 'Île-de-France' }, population: 2133111 },
  lyon: { code: '69123', nom: 'Lyon', departement: { code: '69' }, region: { nom: 'Auvergne-Rhône-Alpes' }, population: 520774 },
  marseille: { code: '13055', nom: 'Marseille', departement: { code: '13' }, region: { nom: "Provence-Alpes-Côte d'Azur" }, population: 873076 },
  ascain: { code: '64065', nom: 'Ascain', departement: { code: '64' }, region: { nom: 'Nouvelle-Aquitaine' }, population: 4658 },
};

/** Points de référence (coordonnées réelles, dans l'arrondissement visé). */
export const POINTS = {
  paris16: { insee: '75116', lat: 48.8637, lon: 2.2769, dep: '75', dvf: '116', reverse: 'paris' },
  lyon6: { insee: '69386', lat: 45.7690, lon: 4.8500, dep: '69', dvf: '386', reverse: 'lyon' },
  marseille16: { insee: '13216', lat: 43.3600, lon: 5.3150, dep: '13', dvf: '216', reverse: 'marseille' },
};

/** Ventes DVF factices (prix_m2 renseigné) — assez pour le périmètre communal (seuils 10 et 30). */
export function ventesDvf(n = 40, commune = 'COMMUNE') {
  const auj = new Date();
  return Array.from({ length: n }, (_, i) => {
    const d = new Date(auj); d.setDate(d.getDate() - 10 - i * 7);
    return { date_mutation: d.toISOString().slice(0, 10), valeur_fonciere: 500000 + i * 1000, surface_reelle_bati: 50, type_local: 'Appartement', commune, prix_m2: 10000 + i * 20, code_postal: '00000', nature_mutation: 'Vente' };
  });
}

/** Lance le handler sur un payload, avec un fetch simulé installé le temps de l'appel. */
export async function appeler(handler, payload, faux) {
  const fetchOrigine = globalThis.fetch;
  globalThis.fetch = faux.fetch;
  const avert = console.warn, log = console.log, err = console.error;
  const journal = [];
  console.warn = (...a) => journal.push(a.join(' ')); console.log = () => {}; console.error = (...a) => journal.push(a.join(' '));
  try {
    const res = await handler(new Request('http://banc.local/', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) }));
    return { status: res.status, corps: await res.json(), journal };
  } finally {
    globalThis.fetch = fetchOrigine; console.warn = avert; console.log = log; console.error = err;
  }
}
