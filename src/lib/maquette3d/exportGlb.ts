// src/lib/maquette3d/exportGlb.ts
// =============================================================================
// « Images & film pro » — export .glb de la maquette 3D telle qu'elle est affichée, en état COMPLET
// (tous les niveaux, murs entiers, toiture, terrain, jardin, meubles), pour le rendu Blender → Unreal.
//
//   preparerExport(sources, contexte) : COPIE (clone) des groupes de la visionneuse ; écarte tout ce qui est
//     interface (lignes, aides, matières « basic » des repères PMR, objets marqués interface, objets masqués) ;
//     nomme chaque objet « mz:<role>:<detail> » avec ses extras (role, niveau, piece, catalogue, finition, face) ;
//     nomme chaque matériau « modele-<famille>-<rrggbb> » ; pose le repère dans les extras du nœud racine.
//     La scène affichée n'est JAMAIS modifiée (matières clonées, objets clonés).
//   ecrireGlb(racine) : GLTFExporter, binaire, textures embarquées, sans Draco ni meshopt.
//   lireJsonGlb / bilanGlb : relecture du conteneur .glb (tests et contrôle avant envoi).
// Les marques (userData.mz) sont posées par scene.ts, exterieur3d.ts et meubles3d.ts (rolesExport.ts).
// =============================================================================

import * as THREE from "three";
import { GLTFExporter } from "three/examples/jsm/exporters/GLTFExporter.js";
import type { Maquette } from "./modele";
import type { Finitions } from "./finitions";
import { extrasRacine } from "./maquetteComplete";
import {
  estFamille, estRole, familleParDefaut, hexTeinte, nomMateriau, nomNoeud, ROLES_EXPORT,
  type FamilleExport, type MarqueMz, type RoleExport,
} from "./rolesExport";

/** Au-delà, l'envoi est refusé côté site (le bucket accepte 100 Mo) ; la cible du Studio est < 80 Mo. */
export const TAILLE_CIBLE_GLB = 80 * 1024 * 1024;

export interface SourcesExport {
  readonly niveaux: readonly THREE.Object3D[];
  readonly toit?: THREE.Object3D | null;
  readonly terrain?: THREE.Object3D | null;
  readonly meubles?: THREE.Object3D | null;
}

export interface ContexteExport {
  readonly maquette: Maquette;
  readonly finitions: Finitions;
  readonly cree_le: string;
  readonly maquette_id?: string | null;
}

/** Résultat de VisionneuseMaquette.exporterGlb() : le fichier et ce qu'il contient. */
export interface ExportGlbMaquette {
  readonly glb: ArrayBuffer;
  readonly bilan: BilanPreparation;
}

export interface BilanPreparation {
  readonly noeudsParRole: Readonly<Partial<Record<RoleExport, number>>>;
  readonly materiaux: readonly string[];
  /** Objets écartés comme interface (lignes, aides, repères, objets masqués). */
  readonly ecartes: number;
}

type Mat = THREE.Material & { color?: THREE.Color; transparent: boolean; opacity: number; metalness?: number };

const estInterface = (o: THREE.Object3D): boolean => {
  const x = o as THREE.Object3D & { isLine?: boolean; isPoints?: boolean; isSprite?: boolean };
  if (x.isLine || x.isPoints || x.isSprite || /Helper$/.test(o.type) || o.type === "Light" || (o as THREE.Light).isLight || (o as THREE.Camera).isCamera) return true;
  if ((o.userData?.mz as MarqueMz | undefined)?.interface) return true;
  const mesh = o as THREE.Mesh;
  if (mesh.isMesh) {
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    // Repères dessinés en matière « basic » (cercles PMR, sélection) : jamais de la maquette.
    if (mats.some((m) => (m as THREE.MeshBasicMaterial).isMeshBasicMaterial)) return true;
  }
  return false;
};

/**
 * Copie exportable des groupes de la visionneuse. À appeler pendant que la visionneuse est en état COMPLET :
 * la copie fige positions, échelles et visibilités (voir VisionneuseMaquette.exporterGlb).
 */
export function preparerExport(sources: SourcesExport, ctx: ContexteExport): { racine: THREE.Group; bilan: BilanPreparation } {
  const racine = new THREE.Group();
  racine.name = "mz:racine";
  racine.userData = extrasRacine(ctx.maquette, { cree_le: ctx.cree_le, maquette_id: ctx.maquette_id ?? null });

  const compte: Partial<Record<RoleExport, number>> = {};
  const usages = new Map<string, number>();
  const matieres = new Map<THREE.Material, THREE.Material>();
  const noms = new Set<string>();
  let ecartes = 0;

  const finitionSol = (piece: string | undefined): string | undefined => (piece ? ctx.finitions[piece]?.sol : undefined);
  const finitionsMurs = (pieces: readonly string[] | undefined): Record<string, string> => {
    const out: Record<string, string> = {};
    for (const p of pieces ?? []) {
      const f = ctx.finitions[p]?.murs;
      if (f) out[p] = f;
    }
    return out;
  };

  const convertirMatiere = (m: THREE.Material, role: RoleExport): THREE.Material => {
    const deja = matieres.get(m);
    if (deja) return deja;
    const src = m as Mat;
    const u = (m.userData ?? {}) as { famille?: unknown; teinte?: unknown; finition?: unknown };
    const famille: FamilleExport = estFamille(u.famille)
      ? u.famille
      : familleParDefaut(role, { transparent: !!src.transparent, opacity: src.opacity ?? 1, metalness: src.metalness ?? 0 });
    const hex = hexTeinte(typeof u.teinte === "string" ? u.teinte : null) ?? (src.color ? src.color.getHexString() : "808080");
    const copie = m.clone();
    copie.name = nomMateriau(famille, hex);
    copie.userData = { famille, teinte: `#${hex}`, ...(typeof u.finition === "string" ? { finition: u.finition } : {}) };
    // Vitrages : transparents (alphaMode BLEND dans le .glb), écrits des deux côtés.
    if (famille === "verre") {
      copie.transparent = true;
      copie.side = THREE.DoubleSide;
    }
    matieres.set(m, copie);
    noms.add(copie.name);
    return copie;
  };

  const detailUnique = (role: RoleExport, detail: string): string => {
    const cle = `${role}:${detail}`;
    const n = (usages.get(cle) ?? 0) + 1;
    usages.set(cle, n);
    return n === 1 ? detail : `${detail}.${n}`;
  };

  /** Traite un objet copié ; renvoie faux s'il faut le retirer. */
  const traiter = (o: THREE.Object3D, herite: MarqueMz, chemin: string): boolean => {
    if (!o.visible || estInterface(o)) {
      ecartes++;
      return false;
    }
    const propre = (o.userData?.mz ?? {}) as MarqueMz;
    const marque: MarqueMz = { ...herite, ...propre };
    for (const enfant of [...o.children]) {
      if (!traiter(enfant, marque, chemin)) o.remove(enfant);
    }
    const mesh = o as THREE.Mesh;
    const role: RoleExport = estRole(marque.role) ? marque.role : "autre";
    if (mesh.isMesh) {
      const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      const conv = mats.map((m) => convertirMatiere(m, role));
      mesh.material = Array.isArray(mesh.material) ? conv : conv[0]!;
      // Groupes sans matière (index hors du tableau) : invisibles à l'écran, donc retirés de la copie exportée.
      if (Array.isArray(mesh.material) && mesh.geometry.groups.some((g) => (g.materialIndex ?? 0) >= conv.length)) {
        mesh.geometry = mesh.geometry.clone();
        mesh.geometry.groups = mesh.geometry.groups.filter((g) => (g.materialIndex ?? 0) < conv.length);
      }
    }
    // Nœud porteur d'un rôle (maillage, ou groupe qui en déclare un : meuble, toiture…) : nom et extras du contrat.
    if (mesh.isMesh || propre.role) {
      const detailBrut = marque.detail ?? (marque.catalogue ? `${marque.catalogue}${marque.meuble ? `-${marque.meuble}` : ""}` : marque.piece ?? (marque.niveau !== undefined ? `n${marque.niveau}` : chemin));
      const detail = detailUnique(role, detailBrut);
      o.name = nomNoeud(role, detail);
      const fSol = role === "sol" ? finitionSol(marque.piece) : undefined;
      const fMurs = role === "facade" || role === "mur_interieur" || role === "cloison" ? finitionsMurs(marque.pieces) : {};
      const finition = marque.finition ?? fSol ?? (Object.keys(fMurs).length === 1 ? Object.values(fMurs)[0] : undefined);
      o.userData = {
        role,
        ...(marque.niveau !== undefined ? { niveau: marque.niveau } : {}),
        ...(marque.piece ? { piece: marque.piece } : marque.pieces?.length === 1 ? { piece: marque.pieces[0] } : {}),
        ...(marque.pieces && marque.pieces.length > 1 ? { pieces: [...marque.pieces] } : {}),
        ...(marque.catalogue ? { catalogue: marque.catalogue } : {}),
        ...(finition ? { finition } : {}),
        ...(Object.keys(fMurs).length > 1 ? { finitions: fMurs } : {}),
        ...(marque.face ? { face: marque.face } : {}),
        ...(marque.detail ? { detail: marque.detail } : role === "autre" ? { detail: detailBrut } : {}),
      };
      if (mesh.isMesh) compte[role] = (compte[role] ?? 0) + 1;
    } else {
      o.name = `grp:${chemin}${o.name && !o.name.startsWith("grp:") ? `:${o.name}` : ""}`;
      o.userData = marque.niveau !== undefined && propre.niveau !== undefined ? { niveau: marque.niveau } : {};
    }
    return true;
  };

  const ajouter = (src: THREE.Object3D | null | undefined, chemin: string): void => {
    if (!src || !src.visible) return;
    const copie = src.clone(true);
    if (traiter(copie, {}, chemin)) racine.add(copie);
  };
  sources.niveaux.forEach((n, i) => ajouter(n, `niveau-${(n.userData?.mz as MarqueMz | undefined)?.niveau ?? i}`));
  ajouter(sources.toit, "toiture");
  ajouter(sources.terrain, "terrain");
  ajouter(sources.meubles, "meubles");
  racine.updateMatrixWorld(true);
  return { racine, bilan: { noeudsParRole: compte, materiaux: [...noms].sort(), ecartes } };
}

/** .glb binaire (textures embarquées, PNG), sans compression Draco ni meshopt. */
export async function ecrireGlb(racine: THREE.Object3D): Promise<ArrayBuffer> {
  const sortie = await new GLTFExporter().parseAsync(racine, { binary: true, onlyVisible: true, maxTextureSize: 2048 });
  if (!(sortie instanceof ArrayBuffer)) throw new Error("export .glb : sortie binaire attendue");
  return sortie;
}

// ───────────── relecture du conteneur (tests, contrôle avant envoi) ─────────────

export interface JsonGltf {
  readonly asset?: { readonly version?: string };
  readonly scenes?: readonly { readonly nodes?: readonly number[] }[];
  readonly nodes?: readonly { readonly name?: string; readonly mesh?: number; readonly children?: readonly number[]; readonly extras?: Record<string, unknown> }[];
  readonly materials?: readonly { readonly name?: string; readonly alphaMode?: string; readonly extras?: Record<string, unknown> }[];
  readonly extensionsUsed?: readonly string[];
}

/** JSON du premier bloc d'un .glb (glTF 2.0 binaire). */
export function lireJsonGlb(octets: ArrayBuffer): JsonGltf {
  const v = new DataView(octets);
  if (octets.byteLength < 20 || v.getUint32(0, true) !== 0x46546c67) throw new Error("ce n'est pas un .glb");
  if (v.getUint32(4, true) !== 2) throw new Error("glTF 2 attendu");
  const longueur = v.getUint32(12, true);
  if (v.getUint32(16, true) !== 0x4e4f534a) throw new Error("bloc JSON absent");
  return JSON.parse(new TextDecoder().decode(new Uint8Array(octets, 20, longueur))) as JsonGltf;
}

export interface BilanGlb {
  readonly noeudsParRole: Readonly<Partial<Record<RoleExport, number>>>;
  readonly maillagesSansRole: readonly string[];
  readonly materiaux: readonly string[];
  readonly materiauxNonConformes: readonly string[];
  readonly vitragesOpaques: readonly string[];
  readonly racine: Record<string, unknown> | null;
  readonly extensions: readonly string[];
}

const RE_NOM_MATERIAU = /^modele-[a-z_]+-[0-9a-f]{6}$/;

/** Ce que contient un .glb exporté : maillages par rôle, matériaux, extras de la racine. */
export function bilanGlb(json: JsonGltf): BilanGlb {
  const noeuds = json.nodes ?? [];
  const compte: Partial<Record<RoleExport, number>> = {};
  const sansRole: string[] = [];
  for (const n of noeuds) {
    if (n.mesh === undefined) continue;
    const role = n.extras?.["role"];
    if (estRole(role) && n.name?.startsWith(`mz:${role}:`)) compte[role] = (compte[role] ?? 0) + 1;
    else sansRole.push(n.name ?? "(sans nom)");
  }
  const mats = json.materials ?? [];
  const racineIdx = json.scenes?.[0]?.nodes?.[0];
  const racine = racineIdx !== undefined ? (noeuds[racineIdx]?.extras ?? null) : null;
  return {
    noeudsParRole: compte,
    maillagesSansRole: sansRole,
    materiaux: [...new Set(mats.map((m) => m.name ?? ""))].sort(),
    materiauxNonConformes: mats.map((m) => m.name ?? "").filter((n) => !RE_NOM_MATERIAU.test(n) || !estFamille(n.split("-")[1])),
    vitragesOpaques: mats.filter((m) => m.name?.startsWith("modele-verre-") && m.alphaMode !== "BLEND").map((m) => m.name ?? ""),
    racine,
    extensions: json.extensionsUsed ?? [],
  };
}

/** Rôles dans l'ordre du contrat (pour un affichage stable). */
export const ordreRoles = (b: Pick<BilanGlb, "noeudsParRole">): [RoleExport, number][] =>
  ROLES_EXPORT.filter((r) => b.noeudsParRole[r]).map((r) => [r, b.noeudsParRole[r] ?? 0]);
