// supabase/functions/_shared/dvf/depotDvf.ts
// =============================================================================
// DVF-IMPORT-1 — lecture du dépôt national DVF (public.dvf_mutations) via la RPC dvf_mutations_rayon,
// avec repli sur les CSV geo-dvf en ligne quand la zone n'est pas (encore) chargée.
// =============================================================================
// PRÊT À BRANCHER, NON BRANCHÉ : aucune fonction ne l'importe (décision de l'intégrateur / lot MARCHE-2).
// Léger : aucune dépendance (pas même supabase-js) ; le client est INJECTÉ (tout objet qui a `rpc(nom, args)`,
// donc un client supabase-js convient tel quel), `fetch` aussi (tests).
//
// Règle de source :
//   1. la base répond des lignes → source « base » ;
//   2. la base ne répond rien MAIS le département est déclaré chargé (public.dvf_couverture) pour les millésimes
//      demandés → source « base », liste vide (vraie absence de vente, pas une panne) ;
//   3. sinon (zone non chargée, couverture inconnue, RPC en erreur) → repli sur les CSV communaux geo-dvf
//      (https://files.data.gouv.fr/geo-dvf/latest/csv/<année>/communes/<dep>/<commune>.csv), qui exige le code
//      commune et NE VOIT QUE CETTE COMMUNE (avertissement explicite) ;
//   4. ni base ni code commune → source « aucune ».
// Les garde-fous reprennent ceux de la RPC (rayon 10 m-10 km, période ≤ 12 ans, 24 mois par défaut, ≤ 5 000 lignes),
// pour que le repli ne réponde jamais plus largement que la base.
// =============================================================================

import { departementDeCommune, distanceM, lireCsvGeoDvf, type MutationDvf } from './geoDvf.ts';

export const BASE_CSV_COMMUNES = 'https://files.data.gouv.fr/geo-dvf/latest/csv';

/** Tout client qui expose `rpc` à la manière de supabase-js. */
export interface ClientRpc {
  rpc(nom: string, args: Record<string, unknown>): PromiseLike<{ data: unknown; error: { message: string } | null }>;
}

export interface DemandeDvf {
  lat: number;
  lon: number;
  rayonM?: number;
  dateMin?: string | null;           // AAAA-MM-JJ
  dateMax?: string | null;           // AAAA-MM-JJ (défaut : aujourd'hui)
  typesLocal?: string[] | null;      // ex. ['Appartement'] ; null = tous
  natures?: string[] | null;         // défaut ['Vente'] ; null = toutes
  limite?: number;
  codeCommune?: string | null;       // INSEE (arrondissement pour Paris / Lyon / Marseille) — requis pour le repli
}

export interface MutationProche {
  id_mutation: string;
  date_mutation: string;
  nature_mutation: string | null;
  valeur_fonciere: number | null;
  nombre_lots: number | null;
  code_commune: string;
  nom_commune: string | null;
  code_postal: string | null;
  adresse: string | null;
  id_parcelle: string | null;
  type_local: string | null;
  surface_reelle_bati: number | null;
  nombre_pieces_principales: number | null;
  lot1_surface_carrez: number | null;
  lot2_surface_carrez: number | null;
  lot3_surface_carrez: number | null;
  lot4_surface_carrez: number | null;
  lot5_surface_carrez: number | null;
  surface_terrain: number | null;
  longitude: number | null;
  latitude: number | null;
  distance_m: number;
}

export type SourceDvf = 'base' | 'csv_en_ligne' | 'aucune';
export type CouvertureDvf = 'complete' | 'partielle' | 'absente' | 'inconnue';

export interface ResultatDepotDvf {
  source: SourceDvf;
  couverture: CouvertureDvf;
  mutations: MutationProche[];
  parametres: { rayonM: number; dateMin: string; dateMax: string; limite: number };
  avertissements: string[];
}

export interface DependancesDepot {
  client?: ClientRpc | null;
  fetchFn?: typeof fetch;
  baseCsv?: string;
  aujourdhui?: Date;
}

const borne = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));
const iso = (d: Date) => d.toISOString().slice(0, 10);
function moisAvant(dateIso: string, mois: number): string {
  const d = new Date(`${dateIso}T00:00:00Z`);
  d.setUTCMonth(d.getUTCMonth() - mois);
  return iso(d);
}

/** Normalise la demande avec les MÊMES garde-fous que la RPC SQL. */
export function normaliserDemande(d: DemandeDvf, aujourdhui = new Date()) {
  const dateMax = d.dateMax ?? iso(aujourdhui);
  const plancher = moisAvant(dateMax, 144);
  const dateMinBrute = d.dateMin ?? moisAvant(dateMax, 24);
  return {
    rayonM: borne(Math.round(d.rayonM ?? 1000), 10, 10000),
    dateMax,
    dateMin: dateMinBrute < plancher ? plancher : dateMinBrute,
    limite: borne(Math.round(d.limite ?? 500), 1, 5000),
    natures: d.natures === undefined ? ['Vente'] : d.natures,
    typesLocal: d.typesLocal ?? null,
  };
}

const coordonneesValides = (lat: number, lon: number) =>
  Number.isFinite(lat) && Number.isFinite(lon) && Math.abs(lat) <= 90 && Math.abs(lon) <= 180;

function anneesEntre(dateMin: string, dateMax: string): number[] {
  const a: number[] = [];
  for (let y = Number(dateMin.slice(0, 4)); y <= Number(dateMax.slice(0, 4)); y++) a.push(y);
  return a;
}

/** Couverture d'un département : millésimes demandés tous chargés (au-delà du dernier publié : ignorés). */
export function evaluerCouverture(lignes: Array<{ code_departement: string; millesime: number }>, dep: string | null, annees: number[]): CouvertureDvf {
  if (!dep) return 'inconnue';
  const charges = new Set(lignes.filter((l) => l.code_departement === dep).map((l) => Number(l.millesime)));
  if (charges.size === 0) return 'absente';
  const dernier = Math.max(...charges);
  const utiles = annees.filter((a) => a <= dernier);
  return utiles.every((a) => charges.has(a)) ? 'complete' : 'partielle';
}

const nombreOuNull = (v: unknown): number | null => {
  if (v == null || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};

function depuisRpc(r: Record<string, unknown>): MutationProche {
  return {
    id_mutation: String(r.id_mutation), date_mutation: String(r.date_mutation),
    nature_mutation: (r.nature_mutation as string) ?? null, valeur_fonciere: nombreOuNull(r.valeur_fonciere),
    nombre_lots: nombreOuNull(r.nombre_lots), code_commune: String(r.code_commune), nom_commune: (r.nom_commune as string) ?? null,
    code_postal: (r.code_postal as string) ?? null, adresse: (r.adresse as string) ?? null, id_parcelle: (r.id_parcelle as string) ?? null,
    type_local: (r.type_local as string) ?? null, surface_reelle_bati: nombreOuNull(r.surface_reelle_bati),
    nombre_pieces_principales: nombreOuNull(r.nombre_pieces_principales),
    lot1_surface_carrez: nombreOuNull(r.lot1_surface_carrez), lot2_surface_carrez: nombreOuNull(r.lot2_surface_carrez),
    lot3_surface_carrez: nombreOuNull(r.lot3_surface_carrez), lot4_surface_carrez: nombreOuNull(r.lot4_surface_carrez),
    lot5_surface_carrez: nombreOuNull(r.lot5_surface_carrez), surface_terrain: nombreOuNull(r.surface_terrain),
    longitude: nombreOuNull(r.longitude), latitude: nombreOuNull(r.latitude), distance_m: Number(r.distance_m),
  };
}

function versProche(m: MutationDvf, distance: number): MutationProche {
  return {
    id_mutation: m.id_mutation, date_mutation: m.date_mutation, nature_mutation: m.nature_mutation,
    valeur_fonciere: m.valeur_fonciere, nombre_lots: m.nombre_lots, code_commune: m.code_commune,
    nom_commune: m.nom_commune, code_postal: m.code_postal, adresse: m.adresse, id_parcelle: m.id_parcelle,
    type_local: m.type_local, surface_reelle_bati: m.surface_reelle_bati, nombre_pieces_principales: m.nombre_pieces_principales,
    lot1_surface_carrez: m.lot1_surface_carrez, lot2_surface_carrez: m.lot2_surface_carrez,
    lot3_surface_carrez: m.lot3_surface_carrez, lot4_surface_carrez: m.lot4_surface_carrez,
    lot5_surface_carrez: m.lot5_surface_carrez, surface_terrain: m.surface_terrain,
    longitude: m.longitude, latitude: m.latitude, distance_m: Math.round(distance * 10) / 10,
  };
}

/** Repli : CSV communaux geo-dvf, filtrés comme la RPC. */
export async function lireCsvEnLigne(
  d: DemandeDvf, n: ReturnType<typeof normaliserDemande>, fetchFn: typeof fetch, base = BASE_CSV_COMMUNES,
): Promise<{ mutations: MutationProche[]; avertissements: string[] }> {
  const commune = d.codeCommune!;
  const dep = departementDeCommune(commune);
  const avertissements: string[] = [`repli CSV geo-dvf limité à la commune ${commune} (les communes voisines dans le rayon ne sont pas lues)`];
  const retenues: MutationProche[] = [];
  for (const annee of anneesEntre(n.dateMin, n.dateMax)) {
    let r: Response;
    try {
      r = await fetchFn(`${base}/${annee}/communes/${dep}/${commune}.csv`, { signal: AbortSignal.timeout(12000) });
    } catch (e) {
      avertissements.push(`${annee} : CSV injoignable (${e instanceof Error ? e.name : 'erreur'})`);
      continue;
    }
    if (r.status === 404) { await r.body?.cancel(); continue; } // millésime non publié ou commune sans vente
    if (!r.ok) { avertissements.push(`${annee} : HTTP ${r.status}`); await r.body?.cancel(); continue; }
    const { lignes } = lireCsvGeoDvf(await r.text(), annee);
    for (const m of lignes) {
      if (m.date_mutation < n.dateMin || m.date_mutation > n.dateMax) continue;
      if (n.natures && !n.natures.includes(m.nature_mutation ?? '')) continue;
      if (n.typesLocal && !n.typesLocal.includes(m.type_local ?? '')) continue;
      if (m.latitude == null || m.longitude == null) continue;
      const dist = distanceM(d.lat, d.lon, m.latitude, m.longitude);
      if (dist > n.rayonM) continue;
      retenues.push(versProche(m, dist));
    }
  }
  retenues.sort((a, b) => a.distance_m - b.distance_m || b.date_mutation.localeCompare(a.date_mutation) || a.id_mutation.localeCompare(b.id_mutation));
  return { mutations: retenues.slice(0, n.limite), avertissements };
}

/** Point d'entrée : mutations DVF dans un rayon et une période. Ne lève jamais (avertissements à la place). */
export async function lireMutationsProches(d: DemandeDvf, deps: DependancesDepot = {}): Promise<ResultatDepotDvf> {
  const n = normaliserDemande(d, deps.aujourdhui);
  const parametres = { rayonM: n.rayonM, dateMin: n.dateMin, dateMax: n.dateMax, limite: n.limite };
  const avertissements: string[] = [];
  if (!coordonneesValides(d.lat, d.lon)) {
    return { source: 'aucune', couverture: 'inconnue', mutations: [], parametres, avertissements: ['coordonnées invalides'] };
  }
  const dep = d.codeCommune ? departementDeCommune(d.codeCommune) : null;
  const annees = anneesEntre(n.dateMin, n.dateMax);
  let couverture: CouvertureDvf = 'inconnue';

  if (deps.client) {
    try {
      if (dep) {
        const c = await deps.client.rpc('dvf_couverture', { p_departements: [dep], p_millesime_min: annees[0], p_millesime_max: annees[annees.length - 1] });
        if (c.error) avertissements.push(`couverture DVF illisible : ${c.error.message}`);
        else couverture = evaluerCouverture((c.data as Array<{ code_departement: string; millesime: number }>) ?? [], dep, annees);
      }
      const r = await deps.client.rpc('dvf_mutations_rayon', {
        p_lat: d.lat, p_lon: d.lon, p_rayon_m: n.rayonM, p_date_min: n.dateMin, p_date_max: n.dateMax,
        p_types_local: n.typesLocal, p_natures: n.natures, p_limite: n.limite,
      });
      if (r.error) avertissements.push(`dépôt DVF en erreur : ${r.error.message}`);
      else {
        const lignes = ((r.data as Array<Record<string, unknown>>) ?? []).map(depuisRpc);
        if (lignes.length > 0 && couverture !== 'absente') {
          if (couverture === 'partielle') avertissements.push(`département ${dep} partiellement chargé pour ${annees.join(', ')}`);
          return { source: 'base', couverture, mutations: lignes, parametres, avertissements };
        }
        if (lignes.length === 0 && couverture === 'complete') {
          return { source: 'base', couverture, mutations: [], parametres, avertissements };
        }
      }
    } catch (e) {
      avertissements.push(`dépôt DVF injoignable : ${e instanceof Error ? e.message : String(e)}`);
    }
  }

  if (!d.codeCommune) {
    avertissements.push('repli CSV impossible sans code commune');
    return { source: 'aucune', couverture, mutations: [], parametres, avertissements };
  }
  const repli = await lireCsvEnLigne(d, n, deps.fetchFn ?? fetch, deps.baseCsv);
  return { source: 'csv_en_ligne', couverture, mutations: repli.mutations, parametres, avertissements: [...avertissements, ...repli.avertissements] };
}

/**
 * Regroupe les lignes par mutation (une vente multi-lots occupe plusieurs lignes ; la valeur foncière est celle de
 * la MUTATION, répétée sur chaque ligne). Surface bâtie = somme des surfaces des locaux Appartement / Maison /
 * Local (les dépendances n'en ont pas). Prix au m² laissé à l'appelant (voir _shared/dvf/stats.ts).
 */
export function regrouperParMutation(lignes: readonly MutationProche[]) {
  const parId = new Map<string, { id_mutation: string; date_mutation: string; nature_mutation: string | null; valeur_fonciere: number | null; types_local: string[]; surface_bati: number; nb_lignes: number; distance_m: number }>();
  const vus = new Set<string>();
  for (const l of lignes) {
    let g = parId.get(l.id_mutation);
    if (!g) {
      g = { id_mutation: l.id_mutation, date_mutation: l.date_mutation, nature_mutation: l.nature_mutation, valeur_fonciere: l.valeur_fonciere, types_local: [], surface_bati: 0, nb_lignes: 0, distance_m: l.distance_m };
      parId.set(l.id_mutation, g);
    }
    g.nb_lignes++;
    g.distance_m = Math.min(g.distance_m, l.distance_m);
    if (l.type_local && !g.types_local.includes(l.type_local)) g.types_local.push(l.type_local);
    // Un même local peut apparaître sur plusieurs lignes (une par parcelle) : compté une fois.
    const local = `${l.id_mutation}|${l.type_local}|${l.surface_reelle_bati}|${l.nombre_pieces_principales}|${l.adresse}`;
    if (l.surface_reelle_bati && l.type_local !== 'Dépendance' && !vus.has(local)) { vus.add(local); g.surface_bati += l.surface_reelle_bati; }
  }
  return [...parId.values()];
}
