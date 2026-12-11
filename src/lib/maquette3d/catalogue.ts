// src/lib/maquette3d/catalogue.ts
// =============================================================================
// Catalogue de meubles de la maquette 3D — module PUR (testé par modele.test.ts).
//
// Deux sources fusionnées :
//   * le catalogue INTÉGRÉ ci-dessous (volumes dessinés en code, toujours
//     disponibles, même sans fichier 3D) ;
//   * le catalogue du STUDIO, publié à côté de la visite : catalogue-meubles.json
//     (format mimmozia.catalogue-meubles v1). Un article du Studio peut porter un
//     modèle .glb (même dossier) ; sinon il est dessiné avec la « forme » indiquée.
// Un article du Studio de même identifiant remplace l'article intégré.
// =============================================================================

export const FORMAT_CATALOGUE = "mimmozia.catalogue-meubles";
export const FICHIER_CATALOGUE = "catalogue-meubles.json";

export const CATEGORIES = ["Séjour", "Chambre", "Cuisine", "Salle de bains", "Bureau", "Décoration", "Escaliers", "Architecture", "Jardin"] as const;
export type Categorie = (typeof CATEGORIES)[number];

/** Formes dessinées en code (src/lib/maquette3d/meubles3d.ts). */
export const FORMES = [
  "lit_double", "lit_simple", "chevet", "armoire", "commode",
  "canape", "fauteuil", "table_basse", "table_repas", "chaise", "meuble_tv", "etagere",
  "cuisine_lineaire", "refrigerateur", "ilot",
  "baignoire", "douche", "vasque", "lave_main", "wc",
  "bureau", "plante", "tapis", "lampadaire",
  // Escalier droit : sa hauteur est celle du niveau (jusqu'au plancher du dessus), la trémie est découpée dans l'étage.
  "escalier_droit", "escalier_quart",
  // Jardin : posés hors du bâtiment, sur le terrain.
  "arbre", "conifere", "arbuste", "haie", "cloture", "terrasse_bois", "dallage_jardin", "allee", "piscine",
  "salon_jardin", "transat", "parasol", "garage", "portail", "portique", "voiture",
  // Architecture : contre les façades (adossés automatiquement).
  "balcon", "auvent", "marquise", "brise_soleil", "jardiniere", "pergola", "perron", "colonne",
] as const;
export type Forme = (typeof FORMES)[number];

export interface ArticleCatalogue {
  readonly id: string;
  readonly nom: string;
  readonly categorie: Categorie;
  readonly forme: Forme;
  /** Largeur (x), profondeur (y du plan), hauteur — en mètres. */
  readonly dimensions_m: readonly [number, number, number];
  /** Teinte principale facultative (#rrggbb) appliquée au tissu ou à la laque. */
  readonly teinte?: string;
  /** Modèle 3D (.glb) publié dans le dossier de la visite. */
  readonly glb?: string;
  readonly source: "integre" | "studio";
}

const a = (id: string, nom: string, categorie: Categorie, forme: Forme, l: number, p: number, h: number, teinte?: string): ArticleCatalogue => ({
  id, nom, categorie, forme, dimensions_m: [l, p, h], ...(teinte ? { teinte } : {}), source: "integre",
});

const CATALOGUE_INTERIEUR: readonly ArticleCatalogue[] = [
  a("canape-3p", "Canapé 3 places", "Séjour", "canape", 2.2, 0.95, 0.85),
  a("canape-2p", "Canapé 2 places", "Séjour", "canape", 1.6, 0.9, 0.85, "#8a7d6b"),
  a("fauteuil", "Fauteuil", "Séjour", "fauteuil", 0.85, 0.85, 0.8, "#c8b38d"),
  a("table-basse", "Table basse", "Séjour", "table_basse", 1.1, 0.6, 0.4),
  a("table-repas-4", "Table à manger 4 couverts", "Séjour", "table_repas", 1.4, 0.85, 0.75),
  a("table-repas-6", "Table à manger 6 couverts", "Séjour", "table_repas", 1.9, 0.95, 0.75),
  a("chaise", "Chaise", "Séjour", "chaise", 0.45, 0.5, 0.9),
  a("meuble-tv", "Meuble TV avec écran", "Séjour", "meuble_tv", 1.8, 0.42, 0.45),
  a("bibliotheque", "Bibliothèque", "Séjour", "etagere", 1.2, 0.35, 1.9),
  a("tapis-salon", "Tapis 2,4 × 1,7 m", "Séjour", "tapis", 2.4, 1.7, 0.01),
  a("lit-160", "Lit double 160 × 200", "Chambre", "lit_double", 1.6, 2.0, 1.0),
  a("lit-140", "Lit double 140 × 190", "Chambre", "lit_double", 1.4, 1.9, 1.0, "#a7b8c9"),
  a("lit-90", "Lit simple 90 × 190", "Chambre", "lit_simple", 0.9, 1.9, 0.9, "#d7a5a0"),
  a("chevet", "Table de chevet et lampe", "Chambre", "chevet", 0.42, 0.4, 0.45),
  a("armoire-160", "Armoire 160 cm", "Chambre", "armoire", 1.6, 0.6, 2.2),
  a("armoire-100", "Armoire 100 cm", "Chambre", "armoire", 1.0, 0.6, 2.2),
  a("commode", "Commode", "Chambre", "commode", 1.0, 0.45, 0.85),
  a("cuisine-240", "Cuisine linéaire 2,40 m", "Cuisine", "cuisine_lineaire", 2.4, 0.62, 2.2),
  a("cuisine-180", "Cuisine linéaire 1,80 m", "Cuisine", "cuisine_lineaire", 1.8, 0.62, 2.2),
  a("refrigerateur", "Réfrigérateur", "Cuisine", "refrigerateur", 0.65, 0.65, 2.0),
  a("ilot", "Îlot central", "Cuisine", "ilot", 1.6, 0.9, 0.92),
  a("baignoire", "Baignoire 170 cm", "Salle de bains", "baignoire", 0.75, 1.7, 0.55),
  a("douche", "Douche à l'italienne", "Salle de bains", "douche", 0.9, 1.2, 2.0),
  a("vasque", "Meuble vasque et miroir", "Salle de bains", "vasque", 0.8, 0.5, 1.8),
  a("wc", "WC suspendu", "Salle de bains", "wc", 0.4, 0.6, 0.85),
  a("lave-main", "Lave-mains", "Salle de bains", "lave_main", 0.4, 0.25, 0.85),
  a("bureau", "Bureau", "Bureau", "bureau", 1.4, 0.7, 0.75),
  a("plante-grande", "Grande plante", "Décoration", "plante", 0.6, 0.6, 1.5),
  a("plante-petite", "Petite plante", "Décoration", "plante", 0.4, 0.4, 0.8),
  a("lampadaire", "Lampadaire", "Décoration", "lampadaire", 0.4, 0.4, 1.7),
  // Largeur × longueur au sol ; la hauteur réelle (montée) vient des niveaux de la maquette. Départ côté façade (+Z).
  a("escalier-droit", "Escalier droit 90 cm", "Escaliers", "escalier_droit", 0.9, 3.75, 2.75),
  a("escalier-droit-large", "Escalier droit 100 cm", "Escaliers", "escalier_droit", 1.0, 3.75, 2.75),
  // Quart tournant : volée le long du côté gauche, palier d'angle au fond, volée vers la droite (gain de place).
  a("escalier-quart", "Escalier quart tournant 90 cm", "Escaliers", "escalier_quart", 2.0, 2.9, 2.75),
];

const j = (id: string, nom: string, forme: Forme, l: number, p: number, h: number): ArticleCatalogue => a(id, nom, "Jardin", forme, l, p, h);
/** Jardin : arbres, haies, terrasses, allées, piscine, mobilier d'extérieur (posés hors du bâtiment). */
export const CATALOGUE_JARDIN: readonly ArticleCatalogue[] = [
  j("arbre", "Arbre feuillu", "arbre", 3.6, 3.6, 6),
  j("arbre-petit", "Petit arbre", "arbre", 2.4, 2.4, 4),
  j("conifere", "Conifère", "conifere", 2.2, 2.2, 5.5),
  j("arbuste", "Arbuste", "arbuste", 1.1, 1.1, 1.1),
  j("haie", "Haie 2 m", "haie", 2, 0.6, 1.6),
  j("cloture", "Clôture 2 m", "cloture", 2, 0.08, 1.4),
  j("terrasse-bois", "Terrasse bois 4 × 3 m", "terrasse_bois", 4, 3, 0.2),
  j("dallage", "Dallage pierre 3 × 3 m", "dallage_jardin", 3, 3, 0.03),
  j("allee-gravier", "Allée gravier 1,2 × 2 m", "allee", 1.2, 2, 0.02),
  j("piscine", "Piscine 8 × 4 m", "piscine", 8, 4, 0.04),
  j("salon-jardin", "Salon de jardin", "salon_jardin", 2.2, 2.2, 0.75),
  j("transat", "Transat", "transat", 0.7, 1.9, 0.4),
  j("parasol", "Parasol", "parasol", 2.6, 2.6, 2.4),
  j("garage", "Garage 3,4 × 6 m", "garage", 3.4, 6, 2.7),
  j("portail", "Portail 3,6 m", "portail", 3.6, 0.4, 1.6),
  j("portillon", "Portillon", "portail", 1.3, 0.4, 1.5),
  j("portique", "Portique de jeux", "portique", 3.6, 1.9, 2.3),
  { ...j("voiture", "Voiture", "voiture", 4.4, 1.8, 1.5), teinte: "#5f6b78" },
  { ...j("voiture-citadine", "Citadine", "voiture", 3.9, 1.75, 1.45), teinte: "#e9e7e2" },
];


export function estJardin(a: Pick<ArticleCatalogue, "categorie">): boolean {
  return a.categorie === "Jardin";
}

const k = (id: string, nom: string, forme: Forme, l: number, p: number, h: number): ArticleCatalogue => a(id, nom, "Architecture", forme, l, p, h);
/** Architecture : éléments posés contre les façades, dos au mur (balcons aux étages, auvents au-dessus des portes…). */
export const CATALOGUE_ARCHITECTURE: readonly ArticleCatalogue[] = [
  k("balcon", "Balcon 2,4 m", "balcon", 2.4, 1.2, 1.18),
  k("balcon-filant", "Balcon filant 4 m", "balcon", 4, 1.4, 1.18),
  k("auvent", "Auvent d'entrée", "auvent", 1.8, 1, 2.75),
  k("marquise", "Marquise vitrée", "marquise", 1.6, 0.9, 2.6),
  k("brise-soleil", "Brise-soleil", "brise_soleil", 2, 0.5, 2.5),
  k("jardiniere", "Jardinière", "jardiniere", 1.2, 0.35, 0.45),
  k("pergola", "Pergola bois 4 × 3 m", "pergola", 4, 3, 2.6),
  k("perron", "Perron d'entrée", "perron", 1.6, 1.05, 0.2),
  k("colonne", "Colonne", "colonne", 0.3, 0.3, 2.5),
];

export function estArchitecture(a: Pick<ArticleCatalogue, "categorie">): boolean {
  return a.categorie === "Architecture";
}

/** Éléments d'architecture posés au sol du terrain (et non au plancher), quand ils sont au rez-de-chaussée. */
export function estAuSol(a: Pick<ArticleCatalogue, "forme">): boolean {
  return a.forme === "pergola" || a.forme === "perron" || a.forme === "colonne" || a.forme === "jardiniere";
}

/** Article d'escalier : monte jusqu'au niveau supérieur et ouvre une trémie dans son plancher. */
/** Catalogue intégré complet : intérieur, escaliers, architecture et jardin. */
export const CATALOGUE_INTEGRE: readonly ArticleCatalogue[] = [...CATALOGUE_INTERIEUR, ...CATALOGUE_ARCHITECTURE, ...CATALOGUE_JARDIN];

export function estEscalier(a: Pick<ArticleCatalogue, "forme">): boolean {
  return a.forme === "escalier_droit" || a.forme === "escalier_quart";
}

type J = Record<string, unknown>;
const estObjet = (v: unknown): v is J => typeof v === "object" && v !== null && !Array.isArray(v);
const estNombre = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const RE_ID = /^[A-Za-z0-9][A-Za-z0-9._-]{0,80}$/;
/** Modèle 3D : nom de fichier simple du dossier de la visite, jamais une URL arbitraire. */
const RE_GLB = /^[A-Za-z0-9][A-Za-z0-9._-]{0,120}\.glb$/i;
const RE_TEINTE = /^#[0-9a-f]{6}$/i;

/** Lit catalogue-meubles.json (Studio). Les articles invalides sont écartés sans bloquer la visite. */
export function lireCatalogue(brut: unknown): ArticleCatalogue[] {
  if (!estObjet(brut) || brut["format"] !== FORMAT_CATALOGUE || brut["version"] !== 1 || !Array.isArray(brut["articles"])) return [];
  const out: ArticleCatalogue[] = [];
  for (const v of brut["articles"]) {
    if (!estObjet(v)) continue;
    const id = v["id"];
    const forme = v["forme"];
    const cat = v["categorie"];
    const dims = v["dimensions_m"];
    if (typeof id !== "string" || !RE_ID.test(id)) continue;
    if (typeof forme !== "string" || !(FORMES as readonly string[]).includes(forme)) continue;
    if (!Array.isArray(dims) || dims.length !== 3 || !dims.every((d) => estNombre(d) && d > 0 && d < 10)) continue;
    const glb = v["glb"];
    const teinte = v["teinte"];
    out.push({
      id,
      nom: typeof v["nom"] === "string" && v["nom"].trim() ? v["nom"].trim().slice(0, 80) : id,
      categorie: typeof cat === "string" && (CATEGORIES as readonly string[]).includes(cat) ? (cat as Categorie) : "Décoration",
      forme: forme as Forme,
      dimensions_m: [dims[0] as number, dims[1] as number, dims[2] as number],
      ...(typeof teinte === "string" && RE_TEINTE.test(teinte) ? { teinte } : {}),
      ...(typeof glb === "string" && RE_GLB.test(glb) && !glb.includes("..") ? { glb } : {}),
      source: "studio",
    });
  }
  return out;
}

/** Catalogue du Studio d'abord (il remplace un article intégré de même identifiant), puis l'intégré. */
export function fusionnerCatalogues(integre: readonly ArticleCatalogue[], studio: readonly ArticleCatalogue[]): ArticleCatalogue[] {
  const ids = new Set(studio.map((x) => x.id));
  return [...studio, ...integre.filter((x) => !ids.has(x.id))];
}

const sansAccents = (s: string): string => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

export function rechercherArticles(cat: readonly ArticleCatalogue[], texte: string, categorie: Categorie | null): ArticleCatalogue[] {
  const q = sansAccents(texte.trim());
  return cat.filter((x) => (!categorie || x.categorie === categorie) && (!q || sansAccents(`${x.nom} ${x.categorie}`).includes(q)));
}
