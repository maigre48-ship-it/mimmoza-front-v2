// src/lib/maquette3d/rechercheParcelles.ts
// =============================================================================
// Recherche de parcelles au cadastre, partagée par le champ « Parcelle(s) » de l'écran de la visite 3D
// (EncartParcelles.tsx) et par le choix de parcelle de l'onglet Jardin (ChoixParcelle.tsx) — PARCELLES-CHAMP-1.
//   · services : API Carto IGN (apicarto.ign.fr/api/cadastre/parcelle) et Base adresse nationale
//     (api-adresse.data.gouv.fr) — les mêmes que la confirmation de parcelle du chat ;
//   · `recuperer` (fetch) est injectable : les tests simulent les réponses, sans réseau ;
//   · plusieurs références : une requête par parcelle, en parallèle, puis union (unionParcelles.ts).
// =============================================================================
import type { Feature, MultiPolygon, Polygon } from "geojson";
import { iduReference, libelleCourtReference, lireSaisieParcelles, MAX_PARCELLES, parametresApiCarto, type ReferenceCadastrale } from "./referenceCadastrale";
import { unirParcelles } from "./unionParcelles";

export type Recuperer = (url: string, init?: RequestInit) => Promise<Response>;

export interface Adresse { label: string; citycode: string; lat: number; lon: number }
export type Parcelle = Feature<Polygon | MultiPolygon, Record<string, unknown>>;

interface AdresseFeature { properties: { label: string; citycode: string }; geometry: { coordinates: [number, number] } }

const recupererParDefaut: Recuperer = (url, init) => fetch(url, init);
const delai = (ms: number): AbortSignal | undefined => (typeof AbortSignal !== "undefined" && "timeout" in AbortSignal ? AbortSignal.timeout(ms) : undefined);

/** Adresses (ou communes) correspondant à la saisie. */
export async function chercherAdresses(q: string, limit: number, recuperer: Recuperer = recupererParDefaut): Promise<Adresse[]> {
  const r = await recuperer(`https://api-adresse.data.gouv.fr/search/?q=${encodeURIComponent(q)}&limit=${limit}&autocomplete=1`, { signal: delai(8000) });
  if (!r.ok) throw new Error("La Base adresse nationale ne répond pas.");
  const d = await r.json() as { features?: AdresseFeature[] };
  return (d.features ?? []).map((f) => ({ label: f.properties.label, citycode: f.properties.citycode, lon: f.geometry.coordinates[0], lat: f.geometry.coordinates[1] }));
}

const premiereParcelle = (d: { features?: Parcelle[] }): Parcelle | null => {
  const f = d.features?.[0];
  return f && (f.geometry?.type === "Polygon" || f.geometry?.type === "MultiPolygon") ? { ...f, properties: f.properties ?? {} } : null;
};

/** Parcelle sous le point d'une adresse. */
export async function parcelleSousLePoint(a: Adresse, recuperer: Recuperer = recupererParDefaut): Promise<Parcelle | null> {
  const geom = JSON.stringify({ type: "Point", coordinates: [a.lon, a.lat] });
  const r = await recuperer(`https://apicarto.ign.fr/api/cadastre/parcelle?geom=${encodeURIComponent(geom)}&_limit=1`, { signal: delai(12000) });
  if (!r.ok) throw new Error("Le cadastre IGN ne répond pas.");
  return premiereParcelle(await r.json() as { features?: Parcelle[] });
}

/** Parcelle par sa référence (API Carto IGN : code_insee, section, numéro) ; null si introuvable. */
export async function parcelleParReference(q: URLSearchParams, recuperer: Recuperer = recupererParDefaut): Promise<Parcelle | null> {
  const p = new URLSearchParams(q);
  p.set("_limit", "1");
  const r = await recuperer(`https://apicarto.ign.fr/api/cadastre/parcelle?${p.toString()}`, { signal: delai(12000) });
  if (!r.ok) throw new Error("Le cadastre IGN ne répond pas.");
  return premiereParcelle(await r.json() as { features?: Parcelle[] });
}

/** Centre approximatif (moyenne des sommets de l'anneau extérieur), pour ouvrir la carte sur la parcelle. */
export function centreParcelle(p: Parcelle): { lat: number; lon: number } | null {
  const c = p.geometry.coordinates as number[][][] | number[][][][];
  const anneau = (p.geometry.type === "MultiPolygon" ? (c as number[][][][])[0]?.[0] : (c as number[][][])[0]) ?? [];
  if (!anneau.length) return null;
  const s = anneau.reduce((a, [x, y]) => [a[0] + x, a[1] + y], [0, 0]);
  return { lon: s[0] / anneau.length, lat: s[1] / anneau.length };
}

const texte = (v: unknown): string => (typeof v === "string" || typeof v === "number" ? String(v).trim() : "");

/** « AI 0002 » d'après les propriétés IGN (section, numéro, ancienne commune), sinon la référence saisie. */
function libelleCourtParcelle(p: Parcelle, ref?: ReferenceCadastrale): string {
  const q = p.properties;
  const section = texte(q["section"]);
  const numero = texte(q["numero"]);
  const abs = texte(q["com_abs"]);
  if (section && numero) return [abs && abs !== "000" ? abs : "", section, numero].filter(Boolean).join(" ");
  return ref ? libelleCourtReference(ref) : texte(q["idu"] ?? q["id"]);
}

/** Libellé d'une parcelle seule : « Parcelle AI 0002 · Ascain ». */
export function libelleParcelle(p: Parcelle): string {
  const q = p.properties;
  const section = texte(q["section"]);
  const numero = texte(q["numero"]);
  const commune = texte(q["nom_com"]);
  return section && numero ? `Parcelle ${section} ${numero}${commune ? ` · ${commune}` : ""}` : `Parcelle ${texte(q["idu"] ?? q["id"])}`.trim();
}

/** Libellé de plusieurs parcelles : « Parcelles AI 0002 + AI 0003 · Ascain » (80 caractères au plus). */
export function libelleParcelles(courts: readonly string[], commune: string): string {
  const suffixe = commune ? ` · ${commune}` : "";
  if (courts.length <= 1) return `Parcelle ${courts[0] ?? ""}${suffixe}`.trim();
  const long = `Parcelles ${courts.join(" + ")}${suffixe}`;
  return long.length <= 80 ? long : `${courts.length} parcelles (${courts[0]} + …)${suffixe}`.slice(0, 80);
}

export type ResultatRecherche =
  | {
    readonly etat: "ok";
    /** Parcelle (ou union) en degrés ; propriétés : celles de la première parcelle, `idus` = toutes les parcelles. */
    readonly geo: Parcelle;
    readonly libelle: string;
    /** Libellés courts des parcelles retenues (« AI 0002 »). */
    readonly parcelles: readonly string[];
    readonly idus: readonly string[];
    readonly surface_m2: number;
    /** Remarques à afficher (parcelle introuvable, non contiguë, saisie en double). */
    readonly notes: readonly string[];
  }
  | { readonly etat: "erreur"; readonly motif: "saisie" | "commune" | "introuvable" | "indisponible"; readonly message: string };

const EXEMPLES = "exemples : AI 2 · 64065 AI 2 · AI 2 + AI 3";

/**
 * Saisie d'une ou plusieurs références → parcelle (ou union de parcelles) prête pour parcelleMimmoza.
 * `inseeConnu` : commune de la parcelle déjà en place, ou de l'adresse / commune saisie.
 */
export async function rechercherParcelles(saisie: string, opts: { inseeConnu?: string | null; recuperer?: Recuperer } = {}): Promise<ResultatRecherche> {
  const s = lireSaisieParcelles(saisie, opts.inseeConnu ?? null);
  if (s.invalides.length) {
    return { etat: "erreur", motif: "saisie", message: `${s.invalides.map((m) => `« ${m} »`).join(", ")} : référence${s.invalides.length > 1 ? "s" : ""} non reconnue${s.invalides.length > 1 ? "s" : ""} (${EXEMPLES}).` };
  }
  if (!s.refs.length) return { etat: "erreur", motif: "saisie", message: `Saisissez une référence cadastrale (${EXEMPLES}).` };
  if (s.refs.length > MAX_PARCELLES) return { etat: "erreur", motif: "saisie", message: `${MAX_PARCELLES} parcelles au plus à la fois.` };
  if (s.communeManquante) {
    return { etat: "erreur", motif: "commune", message: "Commune inconnue : indiquez la commune ou l'adresse du terrain, ou le code INSEE dans la référence (ex. 64065 AI 2)." };
  }
  const recuperer = opts.recuperer ?? recupererParDefaut;
  const reponses = await Promise.allSettled(s.refs.map((r) => parcelleParReference(parametresApiCarto(r, null)!, recuperer)));
  if (reponses.some((r) => r.status === "rejected")) {
    return { etat: "erreur", motif: "indisponible", message: "Cadastre IGN indisponible pour le moment : réessayez dans un instant." };
  }
  const notes: string[] = [];
  const trouvees: { ref: ReferenceCadastrale; geo: Parcelle }[] = [];
  s.refs.forEach((ref, i) => {
    const r = reponses[i];
    const geo = r.status === "fulfilled" ? r.value : null;
    if (geo) trouvees.push({ ref, geo });
    else notes.push(`${libelleCourtReference(ref)} introuvable au cadastre de la commune ${ref.insee}.`);
  });
  if (!trouvees.length) return { etat: "erreur", motif: "introuvable", message: notes.join(" ") };

  const union = unirParcelles(trouvees.map((t) => ({ libelle: libelleCourtParcelle(t.geo, t.ref), geo: t.geo })));
  notes.push(...union.refusees.map((x) => x.raison));
  if (!union.geo || !union.retenues.length) return { etat: "erreur", motif: "introuvable", message: notes.join(" ") };
  if (s.doublons.length) notes.push(`${s.doublons.join(", ")} saisie${s.doublons.length > 1 ? "s" : ""} deux fois : comptée${s.doublons.length > 1 ? "s" : ""} une fois.`);

  const retenues = union.retenues.map((i) => trouvees[i]);
  const premiere = retenues[0].geo;
  const idus = retenues.map((t) => {
    const idu = texte(t.geo.properties["idu"]).toUpperCase();
    return /^[0-9A-Z]{14}$/.test(idu) ? idu : iduReference(t.ref)!;
  });
  const parcelles = retenues.map((t) => libelleCourtParcelle(t.geo, t.ref));
  const contenances = retenues.map((t) => t.geo.properties["contenance"]);
  const props: Record<string, unknown> = { ...premiere.properties, idu: idus[0], idus };
  if (retenues.length > 1) {
    if (contenances.every((c) => typeof c === "number")) props["contenance"] = (contenances as number[]).reduce((a, b) => a + b, 0);
    else delete props["contenance"];
  }
  const geo: Parcelle = { type: "Feature", geometry: union.geo.geometry, properties: props };
  return {
    etat: "ok", geo,
    libelle: retenues.length > 1 ? libelleParcelles(parcelles, texte(premiere.properties["nom_com"])) : libelleParcelle(premiere),
    parcelles, idus, surface_m2: union.surface_m2, notes,
  };
}
