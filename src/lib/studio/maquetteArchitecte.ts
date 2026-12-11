// src/lib/studio/maquetteArchitecte.ts
// =============================================================================
// « Images & film pro » depuis la maquette 3D de la visite — contrat `fiche.maquette_architecte` (nom prévu par le
// Studio en VIS-81), module PUR partagé par le front et la fonction commande-image-v1 (aucun import : Deno et Node).
//
//   fiche.maquette_architecte = {
//     v: 1, source: "maquette-3d", format: "glb", bucket: "maquettes",
//     chemin: "<user_id>/<maquette_id>/<horodatage>-<empreinte8>.glb", empreinte: "sha256:…",
//     json: "<user_id>/<maquette_id>/<horodatage>-<empreinte8>/maquette-complete.json",
//     maquette_id, titre, site: { adresse?, parcelle?, insee?, orientation_nord_deg?, placement? } | null
//   }
// Le worker lit le .glb (repère et rôles : extras du nœud racine) et l'instantané maquette-complete.json dans le
// bucket privé « maquettes » avec sa clé de service. site = null : terrain neutre (le worker le dit).
// =============================================================================

export const BUCKET_MAQUETTES = 'maquettes';
export const SOURCE_MAQUETTE = 'maquette-3d';

export interface SiteMaquette {
  readonly adresse?: string;
  /** Identifiant cadastral (14 caractères, ex. 75056000AB0123). */
  readonly parcelle?: string;
  readonly insee?: string;
  /**
   * Angle (degrés, sens trigonométrique) du NORD RÉEL par rapport à l'axe +y du plan de la maquette (= −z du .glb).
   * 0 : le « nord » du plan est le nord réel. Absent : inconnu.
   */
  readonly orientation_nord_deg?: number;
  /**
   * Placement complet de la maison sur la parcelle réelle (11/12/2026) : contour de la parcelle PLACÉ dans le repère
   * de la maquette (x = est du plan, y = nord du plan, mètres ; le .glb : X = x, Z = −y), transformation appliquée à la
   * parcelle (rotation rot_deg autour de son centre puis translation dx, dy) et centre réel en WGS84 [lon, lat].
   * Le rendu pose la maison sur la parcelle réelle et oriente le nord avec orientation_nord_deg.
   */
  readonly placement?: PlacementSite;
}

export interface PlacementSite {
  readonly polygone_m: readonly (readonly [number, number])[];
  readonly dx: number;
  readonly dy: number;
  readonly rot_deg: number;
  readonly centre_wgs84?: readonly [number, number];
  readonly surface_m2?: number;
}

function lirePlacement(v: unknown): PlacementSite | null {
  if (!estObjet(v)) return null;
  const cles = Object.keys(v);
  if (cles.some((k) => !['polygone_m', 'dx', 'dy', 'rot_deg', 'centre_wgs84', 'surface_m2'].includes(k))) return null;
  const fini = (x: unknown, max: number): x is number => typeof x === 'number' && Number.isFinite(x) && Math.abs(x) <= max;
  const poly = v['polygone_m'];
  if (!Array.isArray(poly) || poly.length < 3 || poly.length > 2000) return null;
  if (!poly.every((p) => Array.isArray(p) && p.length === 2 && fini(p[0], 100_000) && fini(p[1], 100_000))) return null;
  if (!fini(v['dx'], 100_000) || !fini(v['dy'], 100_000) || !fini(v['rot_deg'], 360)) return null;
  const c = v['centre_wgs84'];
  if (c !== undefined && !(Array.isArray(c) && c.length === 2 && fini(c[0], 180) && fini(c[1], 90))) return null;
  const s = v['surface_m2'];
  if (s !== undefined && !fini(s, 1e8)) return null;
  return {
    polygone_m: (poly as [number, number][]).map(([x, y]) => [x, y] as [number, number]),
    dx: v['dx'] as number, dy: v['dy'] as number, rot_deg: v['rot_deg'] as number,
    ...(c !== undefined ? { centre_wgs84: [(c as number[])[0], (c as number[])[1]] as [number, number] } : {}),
    ...(s !== undefined ? { surface_m2: s as number } : {}),
  };
}

export interface MaquetteArchitecte {
  readonly v: 1;
  readonly source: typeof SOURCE_MAQUETTE;
  readonly format: 'glb';
  readonly bucket: typeof BUCKET_MAQUETTES;
  readonly chemin: string;
  readonly empreinte: string;
  readonly json: string;
  readonly maquette_id: string;
  readonly titre: string;
  readonly site: SiteMaquette | null;
}

const RE_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const RE_ID = /^[A-Za-z0-9_-]{1,80}$/;
const RE_EMPREINTE = /^sha256:[0-9a-f]{64}$/;
const RE_FICHIER = /^(\d{8}T\d{6}Z)-([0-9a-f]{8})$/;

type Obj = Record<string, unknown>;
const estObjet = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);
const texteCourt = (v: unknown, max: number): string | null => (typeof v === 'string' && v.trim() && v.trim().length <= max ? v.trim() : null);

export function construireMaquetteArchitecte(p: {
  readonly chemin: string; readonly json: string; readonly empreinte: string; readonly maquetteId: string; readonly titre: string; readonly site: SiteMaquette | null;
}): MaquetteArchitecte {
  return {
    v: 1, source: SOURCE_MAQUETTE, format: 'glb', bucket: BUCKET_MAQUETTES,
    chemin: p.chemin, empreinte: p.empreinte, json: p.json,
    maquette_id: p.maquetteId, titre: p.titre.trim().slice(0, 120) || 'Maquette 3D', site: p.site,
  };
}

function lireSite(v: unknown): { ok: true; site: SiteMaquette | null } | { ok: false } {
  if (v === null || v === undefined) return { ok: true, site: null };
  if (!estObjet(v)) return { ok: false };
  const cles = Object.keys(v);
  if (cles.some((k) => !['adresse', 'parcelle', 'insee', 'orientation_nord_deg', 'placement'].includes(k))) return { ok: false };
  const site: { adresse?: string; parcelle?: string; insee?: string; orientation_nord_deg?: number; placement?: PlacementSite } = {};
  if (v['placement'] !== undefined) { const pl = lirePlacement(v['placement']); if (!pl) return { ok: false }; site.placement = pl; }
  if (v['adresse'] !== undefined) { const a = texteCourt(v['adresse'], 200); if (!a) return { ok: false }; site.adresse = a; }
  if (v['parcelle'] !== undefined) {
    const p = texteCourt(v['parcelle'], 40);
    if (!p || !/^[0-9A-Za-z_-]+$/.test(p)) return { ok: false };
    site.parcelle = p;
  }
  if (v['insee'] !== undefined) {
    const i = texteCourt(v['insee'], 5);
    if (!i || !/^(\d{5}|2[AB]\d{3})$/.test(i)) return { ok: false };
    site.insee = i;
  }
  if (v['orientation_nord_deg'] !== undefined) {
    const o = v['orientation_nord_deg'];
    if (typeof o !== 'number' || !Number.isFinite(o) || Math.abs(o) > 360) return { ok: false };
    site.orientation_nord_deg = o;
  }
  return { ok: true, site: Object.keys(site).length ? site : null };
}

/**
 * Valide une fiche.maquette_architecte venue du client : forme exacte, fichiers sous le dossier du COMPTE
 * (<user_id>/…), .json à côté du .glb, empreinte cohérente avec le nom du fichier. Renvoie une copie propre.
 */
export function validerMaquetteArchitecte(v: unknown, userId: string): { ok: true; valeur: MaquetteArchitecte } | { ok: false; message: string } {
  const non = (message: string) => ({ ok: false as const, message });
  if (!RE_UUID.test(userId)) return non('Compte non reconnu.');
  if (!estObjet(v)) return non('Maquette absente.');
  if (v['v'] !== 1 || v['source'] !== SOURCE_MAQUETTE || v['format'] !== 'glb' || v['bucket'] !== BUCKET_MAQUETTES) return non('Maquette : format inconnu.');
  const chemin = typeof v['chemin'] === 'string' ? v['chemin'] : '';
  const json = typeof v['json'] === 'string' ? v['json'] : '';
  const empreinte = typeof v['empreinte'] === 'string' ? v['empreinte'] : '';
  const maquetteId = typeof v['maquette_id'] === 'string' ? v['maquette_id'] : '';
  if (!RE_EMPREINTE.test(empreinte)) return non('Maquette : empreinte invalide.');
  if (!RE_ID.test(maquetteId)) return non('Maquette : identifiant invalide.');
  const morceaux = chemin.split('/');
  if (morceaux.length !== 3 || morceaux[0] !== userId || morceaux[1] !== maquetteId || !morceaux[2]!.endsWith('.glb')) {
    return non('Maquette : le fichier doit être dans votre dossier.');
  }
  const nom = morceaux[2]!.slice(0, -4);
  const m = RE_FICHIER.exec(nom);
  if (!m || m[2] !== empreinte.slice(7, 15)) return non('Maquette : nom de fichier incohérent.');
  if (json !== `${userId}/${maquetteId}/${nom}/maquette-complete.json`) return non('Maquette : instantané maquette-complete.json introuvable.');
  const titre = texteCourt(v['titre'], 120);
  if (!titre) return non('Maquette : titre invalide.');
  const s = lireSite(v['site']);
  if (!s.ok) return non('Maquette : site invalide.');
  return { ok: true, valeur: construireMaquetteArchitecte({ chemin, json, empreinte, maquetteId, titre, site: s.site }) };
}

/**
 * Identifiant de « travail de départ » d'une commande faite depuis la maquette (aucun aperçu n'existe) : dérivé de
 * l'empreinte du .glb, au format uuid. Il n'existe dans aucune table : la vraie source est fiche.maquette_architecte.
 */
export function idSourceMaquette(empreinte: string): string {
  const h = empreinte.replace(/^sha256:/, '').padEnd(32, '0');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-8${h.slice(13, 16)}-8${h.slice(17, 20)}-${h.slice(20, 32)}`;
}
