// src/spaces/visite/bim/accesVisionneuse.ts — MAQUETTE-BIM-1 (11/12/2026)
// =============================================================================
// Accès en LECTURE à la scène, à la caméra et à la toile d'une VisionneuseMaquette (src/lib/maquette3d/scene.ts),
// sans modifier scene.ts : la classe ne les expose pas (champs TypeScript `private`, présents à l'exécution).
// Si la visionneuse gagne un jour des accesseurs publics (getScene / getCamera / getToile), ils sont pris d'abord.
// =============================================================================

import type * as THREE from "three";

export interface SceneBim {
  readonly scene: THREE.Object3D;
  readonly camera: THREE.Camera;
  readonly toile: HTMLElement;
}

type Fiche = Record<string, unknown>;
const appeler = (o: Fiche, nom: string): unknown => (typeof o[nom] === "function" ? (o[nom] as () => unknown).call(o) : undefined);

export function sceneDeVisionneuse(v: unknown): SceneBim | null {
  if (!v || typeof v !== "object") return null;
  const o = v as Fiche;
  const scene = (appeler(o, "getScene") ?? o["scene"]) as THREE.Object3D | undefined;
  const camera = (appeler(o, "getCamera") ?? o["camera"]) as THREE.Camera | undefined;
  const rendu = o["renderer"] as { domElement?: HTMLElement } | undefined;
  const toile = (appeler(o, "getToile") ?? rendu?.domElement) as HTMLElement | undefined;
  if (!scene || (scene as { isObject3D?: boolean }).isObject3D !== true) return null;
  if (!camera || (camera as { isCamera?: boolean }).isCamera !== true) return null;
  if (!toile || typeof (toile as HTMLElement).addEventListener !== "function") return null;
  return { scene, camera, toile };
}
