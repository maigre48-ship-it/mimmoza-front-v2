// market-study-investisseur-v1/marche-donnees-1.faux.mjs — MARCHE-DONNEES-1 (10/12/2026)
// Données et réponses simulées pour les tests marche-donnees-1 des deux études de marché.
// Ne sert qu'aux tests : aucun index.ts ne l'importe (rien n'est déployé).
//
// La table simulée APPLIQUE les filtres PostgREST (eq / gte / lte / lt / not is null), puis
// `.limit(n)` et `.range(a, b)`, et un plafond serveur `maxRows` (max_rows PostgREST) :
// une requête plafonnée rend un échantillon tronqué, exactement comme en production.

/** Ventes DVF de Paris 16e : `n` ventes sur 23 mois, les plus RÉCENTES sont les MOINS chères. */
export function ventesParis16(n = 1960) {
  const auj = new Date();
  return Array.from({ length: n }, (_, i) => {
    const d = new Date(auj); d.setDate(d.getDate() - 5 - Math.floor((i * 690) / n));
    // i = 0 : la plus récente. Prix croissant avec l'ancienneté → médiane des 500 récentes biaisée basse.
    const prix = 8000 + Math.round((i * 6000) / n);
    return { code_departement: '75', code_commune: '116', date_mutation: d.toISOString().slice(0, 10), valeur_fonciere: prix * 50, surface_reelle_bati: 50, type_local: 'Appartement', commune: 'PARIS 16', prix_m2: prix };
  });
}

export function medianeExacte(valeurs) {
  const v = [...valeurs].sort((a, b) => a - b); const m = Math.floor(v.length / 2);
  return v.length % 2 ? v[m] : (v[m - 1] + v[m]) / 2;
}

/** Applique filtres + limit/range + max_rows à `lignes` pour la requête enregistrée `q`. */
export function servir(q, lignes, { maxRows = 1000 } = {}) {
  let r = lignes.filter((l) => q.filtres.every((f) => {
    const [op, col, v] = f;
    if (op === 'eq') return String(l[col]) === String(v);
    if (op === 'gte') return l[col] >= v;
    if (op === 'lte') return l[col] <= v;
    if (op === 'lt') return l[col] < v;
    if (op === 'gt') return l[col] > v;
    if (op === 'not') return l[col] != null;
    return true; // order / limit / range / like…
  }));
  const total = r.length;
  const range = q.filtres.find((f) => f[0] === 'range');
  const limit = q.filtres.find((f) => f[0] === 'limit')?.[1];
  if (range) r = r.slice(range[1], range[2] + 1);
  if (limit != null) r = r.slice(0, limit);
  r = r.slice(0, maxRows);
  return { data: q.head ? null : r, count: total };
}

/** Arrêts mobility_stops autour du 29 av. Georges Mandel (coordonnées réelles de la base, 10/12/2026). */
export const ARRETS_GEORGES_MANDEL = [
  { stop_id: 'IDFM:StopPlaceEntrance:50148271', stop_name: 'av. Georges Mandel', lat: 48.86325, lon: 2.28627, mode: 'metro' }, // accès : écarté
  { stop_id: 'IDFM:71285', stop_name: 'Trocadéro', lat: 48.86304, lon: 2.28725, mode: 'metro' },
  { stop_id: '87381046', stop_name: 'Avenue Henri Martin', lat: 48.86441, lon: 2.27224, mode: 'ter' },
  { stop_id: 'IDFM:71283', stop_name: 'Albert de Mun', lat: 48.86373, lon: 2.29119, mode: 'metro' },
  { stop_id: 'IDFM:LOIN', stop_name: 'Hors rayon', lat: 48.8725, lon: 2.2836, mode: 'metro' },
];

/** Enveloppe un fetch simulé : Overpass répond selon `overpass` ('coupe' | { corps } ). Mémorise les requêtes Overpass. */
export function avecOverpass(faux, overpass = 'coupe') {
  const requetes = [];
  const fetch = async (entree, init) => {
    const url = String(entree?.url ?? entree);
    if (/overpass|interpreter/.test(url)) {
      requetes.push(decodeURIComponent(String(init?.body ?? '')).replace(/^data=/, ''));
      if (overpass === 'coupe') throw new TypeError('fetch failed (réseau simulé coupé) : ' + url.slice(0, 60));
      return new Response(JSON.stringify(overpass.corps), { status: overpass.status ?? 200, headers: { 'Content-Type': 'application/json' } });
    }
    return faux.fetch(entree, init);
  };
  return { fetch, appels: faux.appels, requetesOverpass: requetes };
}
