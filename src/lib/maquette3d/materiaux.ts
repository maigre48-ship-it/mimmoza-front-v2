// src/lib/maquette3d/materiaux.ts
// =============================================================================
// Matières de la maquette 3D : textures dessinées sur canevas (parquet, carrelage,
// faïence, platelage, tissu, tapis) et matériaux PBR partagés. Aucune image à
// télécharger : la maquette s'affiche aussi hors ligne et sans dépôt d'assets.
// =============================================================================

import * as THREE from "three";
import type { DessinMur, DessinSol, FinitionMur, FinitionSol } from "./finitions";
import type { FinitionFacade } from "./exterieur";

/** Matières de l'extérieur (toitures, abords). */
export type MatiereExterieure = "tuile" | "ardoise" | "zinc" | "gravier" | "pelouse" | "dallage";

export interface Materiaux {
  readonly mur: THREE.MeshStandardMaterial;
  readonly arase: THREE.MeshStandardMaterial;
  readonly plinthe: THREE.MeshStandardMaterial;
  readonly dalle: THREE.MeshStandardMaterial;
  readonly vitre: THREE.MeshStandardMaterial;
  readonly alu: THREE.MeshStandardMaterial;
  readonly chrome: THREE.MeshStandardMaterial;
  readonly blanc: THREE.MeshStandardMaterial;
  readonly laque: THREE.MeshStandardMaterial;
  readonly noir: THREE.MeshStandardMaterial;
  readonly pierre: THREE.MeshStandardMaterial;
  readonly chene: THREE.MeshStandardMaterial;
  readonly noyer: THREE.MeshStandardMaterial;
  readonly porcelaine: THREE.MeshStandardMaterial;
  readonly eau: THREE.MeshStandardMaterial;
  readonly ecran: THREE.MeshStandardMaterial;
  readonly feuille: THREE.MeshStandardMaterial;
  readonly feuille2: THREE.MeshStandardMaterial;
  readonly pot: THREE.MeshStandardMaterial;
  readonly terre: THREE.MeshStandardMaterial;
  readonly lampe: THREE.MeshStandardMaterial;
  readonly marche: THREE.MeshStandardMaterial;
  readonly sol: (type: TypeSol) => THREE.MeshStandardMaterial;
  readonly tissu: (teinte: string | number, repetition?: number) => THREE.MeshStandardMaterial;
  readonly tapis: () => THREE.MeshStandardMaterial;
  /** Sol choisi dans le catalogue des finitions (texture en mètres réels). */
  readonly solFinition: (f: FinitionSol) => THREE.MeshStandardMaterial;
  /** Peinture ou revêtement de mur (UV des murs en mètres réels). */
  readonly murFinition: (f: FinitionMur) => THREE.MeshStandardMaterial;
  /** Revêtement de façade (UV des murs en mètres réels). */
  readonly facade: (f: FinitionFacade) => THREE.MeshStandardMaterial;
  /** Toitures et abords (UV en mètres réels) ; la teinte remplace celle par défaut. */
  readonly exterieur: (nom: MatiereExterieure, teinte?: string) => THREE.MeshStandardMaterial;
  /** Matière unie partagée (menuiseries, volets, garde-corps). */
  readonly teinte: (couleur: string, metal?: number, rugosite?: number) => THREE.MeshStandardMaterial;
  dispose(): void;
}

export type TypeSol = "parquet" | "carrelage" | "faience" | "platelage";

type Dessin = (g: CanvasRenderingContext2D, n: number) => void;

const hasard = (a: number, b: number): number => a + Math.random() * (b - a);

function bruit(g: CanvasRenderingContext2D, n: number, alpha: number, taille = 2): void {
  for (let i = 0; i < (n * n) / 18; i++) {
    g.fillStyle = `rgba(${Math.random() < 0.5 ? "0,0,0" : "255,255,255"},${alpha * Math.random()})`;
    g.fillRect(Math.random() * n, Math.random() * n, taille, taille);
  }
}

const DESSINS: Record<TypeSol | "tissu" | "tapis", Dessin> = {
  parquet: (g, n) => {
    const ph = n / 8;
    const pl = n / 2;
    for (let r = 0; r < 8; r++) {
      const dec = ((r % 3) * pl) / 3;
      for (let x = -dec; x < n; x += pl) {
        const h = hasard(24, 30);
        const l = hasard(42, 54);
        g.fillStyle = `hsl(${h},42%,${l}%)`;
        g.fillRect(x, r * ph, pl, ph);
        for (let k = 0; k < 26; k++) {
          const y = r * ph + hasard(2, ph - 2);
          g.strokeStyle = `hsla(${h - 4},50%,${l - 14}%,${hasard(0.05, 0.16)})`;
          g.lineWidth = hasard(0.6, 1.8);
          g.beginPath();
          g.moveTo(x, y);
          for (let s = 0; s <= 8; s++) g.lineTo(x + (s * pl) / 8, y + Math.sin(s * hasard(0.5, 1.2) + k) * hasard(0.4, 2));
          g.stroke();
        }
        g.fillStyle = "rgba(60,35,15,.35)";
        g.fillRect(x, r * ph, 2, ph);
        g.fillRect(x, r * ph, pl, 2);
      }
    }
    bruit(g, n, 0.05);
  },
  carrelage: (g, n) => {
    g.fillStyle = "#bfb3a3";
    g.fillRect(0, 0, n, n);
    const s = n / 2;
    for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) {
      const l = hasard(70, 74);
      const gr = g.createLinearGradient(i * s, j * s, i * s + s, j * s + s);
      gr.addColorStop(0, `hsl(34,26%,${l}%)`);
      gr.addColorStop(1, `hsl(31,24%,${l - 4}%)`);
      g.fillStyle = gr;
      g.fillRect(i * s + 3, j * s + 3, s - 6, s - 6);
      for (let k = 0; k < 40; k++) {
        g.strokeStyle = `rgba(150,130,110,${hasard(0.02, 0.07)})`;
        g.lineWidth = hasard(1, 4);
        g.beginPath();
        g.moveTo(i * s + hasard(0, s), j * s + hasard(0, s));
        g.bezierCurveTo(i * s + hasard(0, s), j * s + hasard(0, s), i * s + hasard(0, s), j * s + hasard(0, s), i * s + hasard(0, s), j * s + hasard(0, s));
        g.stroke();
      }
    }
    bruit(g, n, 0.04);
  },
  faience: (g, n) => {
    g.fillStyle = "#a9b2b6";
    g.fillRect(0, 0, n, n);
    const s = n / 8;
    for (let i = 0; i < 8; i++) for (let j = 0; j < 8; j++) {
      g.fillStyle = `hsl(200,8%,${hasard(84, 90)}%)`;
      g.fillRect(i * s + 2, j * s + 2, s - 4, s - 4);
    }
    bruit(g, n, 0.03);
  },
  platelage: (g, n) => {
    const ph = n / 10;
    for (let r = 0; r < 10; r++) {
      g.fillStyle = `hsl(28,24%,${hasard(48, 56)}%)`;
      g.fillRect(0, r * ph, n, ph);
      g.fillStyle = "rgba(0,0,0,.35)";
      g.fillRect(0, r * ph, n, 3);
    }
    bruit(g, n, 0.06);
  },
  tissu: (g, n) => {
    g.fillStyle = "#808080";
    g.fillRect(0, 0, n, n);
    for (let y = 0; y < n; y += 3) { g.fillStyle = `rgba(255,255,255,${hasard(0.04, 0.12)})`; g.fillRect(0, y, n, 1); }
    for (let x = 0; x < n; x += 3) { g.fillStyle = `rgba(0,0,0,${hasard(0.04, 0.12)})`; g.fillRect(x, 0, 1, n); }
    bruit(g, n, 0.08, 1);
  },
  tapis: (g, n) => {
    g.fillStyle = "#d9d2c4";
    g.fillRect(0, 0, n, n);
    g.strokeStyle = "#8f8576";
    g.lineWidth = 14;
    g.strokeRect(40, 40, n - 80, n - 80);
    g.lineWidth = 4;
    g.strokeRect(80, 80, n - 160, n - 160);
    for (let y = 0; y < n; y += 4) { g.fillStyle = `rgba(0,0,0,${hasard(0, 0.06)})`; g.fillRect(0, y, n, 2); }
    bruit(g, n, 0.1, 1);
  },
};

/** Taille réelle (m) couverte par une répétition de la texture de sol : la géométrie extrudée a des UV en mètres. */
// ───── Motifs NEUTRES des finitions (presque blancs) : la teinte du catalogue est portée par la couleur du matériau.
// Chaque motif couvre 2 × 2 modules (lames, carreaux, briques…) : la répétition vaut 1 / (2 × module).
type DessinFinition = DessinSol | Exclude<DessinMur, "peinture"> | "uni" | "enduit" | "bardage" | MatiereExterieure;
const DESSINS_FINITION: Record<DessinFinition, Dessin> = {
  uni: (g, n) => { g.fillStyle = "#ffffff"; g.fillRect(0, 0, n, n); bruit(g, n, 0.025, 2); },
  parquet: (g, n) => {
    // 2 modules = 2 longueurs de lame ; 8 rangs de lames de 15 cm environ pour un module de 1,2 m.
    const rangs = 16;
    const ph = n / rangs;
    const pl = n / 2;
    for (let r = 0; r < rangs; r++) {
      const dec = ((r * 7) % 4) * (pl / 4);
      for (let x = -dec; x < n; x += pl) {
        const l = hasard(78, 96);
        g.fillStyle = `hsl(0,0%,${l}%)`;
        g.fillRect(x, r * ph, pl, ph);
        for (let k = 0; k < 14; k++) {
          const y = r * ph + hasard(1, ph - 1);
          g.strokeStyle = `rgba(0,0,0,${hasard(0.03, 0.1)})`;
          g.lineWidth = hasard(0.5, 1.4);
          g.beginPath();
          g.moveTo(x, y);
          for (let s = 0; s <= 8; s++) g.lineTo(x + (s * pl) / 8, y + Math.sin(s * hasard(0.5, 1.2) + k) * hasard(0.3, 1.5));
          g.stroke();
        }
        g.fillStyle = "rgba(0,0,0,.28)";
        g.fillRect(x, r * ph, 2, ph);
        g.fillRect(x, r * ph, pl, 1.5);
      }
    }
    bruit(g, n, 0.04);
  },
  carrelage: (g, n) => {
    g.fillStyle = "#b9b9b9";
    g.fillRect(0, 0, n, n);
    const s = n / 2;
    for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) {
      const l = hasard(93, 99);
      g.fillStyle = `hsl(0,0%,${l}%)`;
      g.fillRect(i * s + 2, j * s + 2, s - 4, s - 4);
      for (let k = 0; k < 30; k++) {
        g.strokeStyle = `rgba(0,0,0,${hasard(0.01, 0.04)})`;
        g.lineWidth = hasard(1, 5);
        g.beginPath();
        g.moveTo(i * s + hasard(0, s), j * s + hasard(0, s));
        g.bezierCurveTo(i * s + hasard(0, s), j * s + hasard(0, s), i * s + hasard(0, s), j * s + hasard(0, s), i * s + hasard(0, s), j * s + hasard(0, s));
        g.stroke();
      }
    }
    bruit(g, n, 0.03);
  },
  terre_cuite: (g, n) => {
    g.fillStyle = "#d8d8d8";
    g.fillRect(0, 0, n, n);
    const s = n / 4;
    for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) {
      g.fillStyle = `hsl(0,0%,${hasard(80, 100)}%)`;
      g.fillRect(i * s + 3, j * s + 3, s - 6, s - 6);
    }
    bruit(g, n, 0.08, 2);
  },
  beton: (g, n) => {
    g.fillStyle = "#f2f2f2";
    g.fillRect(0, 0, n, n);
    for (let k = 0; k < 220; k++) {
      const r = hasard(20, 140);
      const x = hasard(0, n);
      const y = hasard(0, n);
      const gr = g.createRadialGradient(x, y, 0, x, y, r);
      const c = Math.random() < 0.5 ? "0,0,0" : "255,255,255";
      gr.addColorStop(0, `rgba(${c},${hasard(0.02, 0.06)})`);
      gr.addColorStop(1, `rgba(${c},0)`);
      g.fillStyle = gr;
      g.fillRect(x - r, y - r, 2 * r, 2 * r);
    }
    bruit(g, n, 0.05, 1);
  },
  marbre: (g, n) => {
    g.fillStyle = "#ffffff";
    g.fillRect(0, 0, n, n);
    for (let k = 0; k < 18; k++) {
      g.strokeStyle = `rgba(90,90,95,${hasard(0.05, 0.22)})`;
      g.lineWidth = hasard(0.6, 3);
      g.beginPath();
      let x = hasard(0, n);
      let y = 0;
      g.moveTo(x, y);
      while (y < n) { x += hasard(-40, 40); y += hasard(20, 60); g.lineTo(x, y); }
      g.stroke();
    }
    g.strokeStyle = "rgba(0,0,0,.12)";
    g.lineWidth = 2;
    g.strokeRect(0, 0, n / 2, n / 2);
    g.strokeRect(n / 2, n / 2, n / 2, n / 2);
    bruit(g, n, 0.02);
  },
  moquette: (g, n) => {
    g.fillStyle = "#e6e6e6";
    g.fillRect(0, 0, n, n);
    bruit(g, n, 0.25, 1);
    bruit(g, n, 0.1, 2);
  },
  brique: (g, n) => {
    // Motif coloré (la teinte du catalogue reste blanche) : briques rouges, joints clairs.
    g.fillStyle = "#d9d2c7";
    g.fillRect(0, 0, n, n);
    const rangs = 16;
    const h = n / rangs;
    const l = n / 4;
    for (let r = 0; r < rangs; r++) {
      for (let x = (r % 2) * (-l / 2); x < n; x += l) {
        g.fillStyle = `hsl(${hasard(8, 18)},${hasard(38, 52)}%,${hasard(36, 48)}%)`;
        g.fillRect(x + 2, r * h + 2, l - 4, h - 4);
      }
    }
    bruit(g, n, 0.12, 2);
  },
  pierre: (g, n) => {
    g.fillStyle = "#cfc7bb";
    g.fillRect(0, 0, n, n);
    let y = 0;
    while (y < n) {
      const h = hasard(n / 12, n / 7);
      let x = -hasard(0, 60);
      while (x < n) {
        const l = hasard(n / 8, n / 4);
        g.fillStyle = `hsl(${hasard(30, 42)},${hasard(10, 22)}%,${hasard(62, 80)}%)`;
        g.beginPath();
        g.roundRect(x + 3, y + 3, l - 6, h - 6, 6);
        g.fill();
        x += l;
      }
      y += h;
    }
    bruit(g, n, 0.12, 2);
  },
  lambris: (g, n) => {
    const lames = 12;
    const w = n / lames;
    for (let i = 0; i < lames; i++) {
      g.fillStyle = `hsl(0,0%,${hasard(80, 96)}%)`;
      g.fillRect(i * w, 0, w, n);
      for (let k = 0; k < 10; k++) {
        g.strokeStyle = `rgba(0,0,0,${hasard(0.03, 0.08)})`;
        g.beginPath();
        const x = i * w + hasard(2, w - 2);
        g.moveTo(x, 0);
        g.bezierCurveTo(x + hasard(-3, 3), n / 3, x + hasard(-3, 3), (2 * n) / 3, x, n);
        g.stroke();
      }
      g.fillStyle = "rgba(0,0,0,.3)";
      g.fillRect(i * w, 0, 2, n);
    }
  },
  faience: (g, n) => {
    g.fillStyle = "#c9c9c9";
    g.fillRect(0, 0, n, n);
    const c = 8;
    const s = n / c;
    for (let i = 0; i < c; i++) for (let j = 0; j < c; j++) {
      const gr = g.createLinearGradient(i * s, j * s, i * s + s, j * s + s);
      gr.addColorStop(0, "#ffffff");
      gr.addColorStop(1, `hsl(0,0%,${hasard(90, 95)}%)`);
      g.fillStyle = gr;
      g.fillRect(i * s + 2, j * s + 2, s - 4, s - 4);
    }
  },
  enduit: (g, n) => {
    // Enduit gratté : grain fin et légères ondulations, presque blanc (la teinte vient de la matière).
    g.fillStyle = "#f4f4f4";
    g.fillRect(0, 0, n, n);
    for (let i = 0; i < 260; i++) {
      g.fillStyle = `rgba(0,0,0,${hasard(0.01, 0.035)})`;
      g.beginPath();
      g.ellipse(hasard(0, n), hasard(0, n), hasard(10, 60), hasard(6, 30), hasard(0, Math.PI), 0, Math.PI * 2);
      g.fill();
    }
    bruit(g, n, 0.09, 2);
  },
  bardage: (g, n) => {
    // Lames verticales de 12 cm environ (module 1,2 m → 20 lames par tuile), joints creux.
    const lames = 20;
    const w = n / lames;
    for (let i = 0; i < lames; i++) {
      g.fillStyle = `hsl(0,0%,${hasard(82, 98)}%)`;
      g.fillRect(i * w, 0, w, n);
      for (let k = 0; k < 8; k++) {
        g.strokeStyle = `rgba(0,0,0,${hasard(0.03, 0.09)})`;
        g.beginPath();
        const x = i * w + hasard(2, w - 2);
        g.moveTo(x, 0);
        g.bezierCurveTo(x + hasard(-2, 2), n / 3, x + hasard(-2, 2), (2 * n) / 3, x, n);
        g.stroke();
      }
      g.fillStyle = "rgba(0,0,0,.45)";
      g.fillRect(i * w, 0, 3, n);
    }
  },
  tuile: (g, n) => {
    // Tuiles romanes vues de face : rangs horizontaux, ondes, teinte variable (motif coloré).
    g.fillStyle = "#7a3a22";
    g.fillRect(0, 0, n, n);
    const rangs = 8;
    const h = n / rangs;
    const l = n / 8;
    for (let r = 0; r < rangs; r++) {
      for (let k = 0; k < 8; k++) {
        const x = k * l + (r % 2) * (l / 2);
        const grad = g.createLinearGradient(x, 0, x + l, 0);
        const t = `${hasard(10, 20)},${hasard(45, 60)}%`;
        grad.addColorStop(0, `hsl(${t},${hasard(30, 36)}%)`);
        grad.addColorStop(0.5, `hsl(${t},${hasard(44, 52)}%)`);
        grad.addColorStop(1, `hsl(${t},${hasard(28, 34)}%)`);
        g.fillStyle = grad;
        for (const dx of [0, -n, n]) g.fillRect(x + dx + 1, r * h, l - 2, h - 3);
      }
      g.fillStyle = "rgba(0,0,0,.35)";
      g.fillRect(0, (r + 1) * h - 4, n, 4);
    }
    bruit(g, n, 0.1, 2);
  },
  ardoise: (g, n) => {
    g.fillStyle = "#6a6a6a";
    g.fillRect(0, 0, n, n);
    const rangs = 12;
    const h = n / rangs;
    const l = n / 6;
    for (let r = 0; r < rangs; r++) {
      for (let k = -1; k < 7; k++) {
        const x = k * l + (r % 2) * (l / 2);
        g.fillStyle = `hsl(0,0%,${hasard(78, 96)}%)`;
        g.fillRect(x + 2, r * h, l - 4, h - 3);
      }
      g.fillStyle = "rgba(0,0,0,.4)";
      g.fillRect(0, (r + 1) * h - 3, n, 3);
    }
    bruit(g, n, 0.08, 2);
  },
  zinc: (g, n) => {
    g.fillStyle = "#f0f0f0";
    g.fillRect(0, 0, n, n);
    const bandes = 4;
    const w = n / bandes;
    for (let i = 0; i < bandes; i++) {
      g.fillStyle = `hsl(0,0%,${hasard(88, 98)}%)`;
      g.fillRect(i * w + 6, 0, w - 12, n);
      g.fillStyle = "rgba(0,0,0,.35)";
      g.fillRect(i * w, 0, 3, n);
      g.fillStyle = "rgba(255,255,255,.9)";
      g.fillRect(i * w + 3, 0, 3, n);
    }
    bruit(g, n, 0.04, 2);
  },
  gravier: (g, n) => {
    g.fillStyle = "#c9c3b8";
    g.fillRect(0, 0, n, n);
    for (let i = 0; i < (n * n) / 60; i++) {
      g.fillStyle = `hsl(${hasard(25, 45)},${hasard(5, 18)}%,${hasard(55, 88)}%)`;
      g.beginPath();
      g.ellipse(hasard(0, n), hasard(0, n), hasard(1.5, 4), hasard(1.5, 3.5), hasard(0, Math.PI), 0, Math.PI * 2);
      g.fill();
    }
  },
  pelouse: (g, n) => {
    g.fillStyle = "#5d8a3c";
    g.fillRect(0, 0, n, n);
    for (let i = 0; i < 120; i++) {
      g.fillStyle = `rgba(${Math.random() < 0.5 ? "40,70,20" : "140,170,80"},${hasard(0.04, 0.1)})`;
      g.beginPath();
      g.ellipse(hasard(0, n), hasard(0, n), hasard(20, 90), hasard(20, 90), 0, 0, Math.PI * 2);
      g.fill();
    }
    for (let i = 0; i < (n * n) / 25; i++) {
      g.strokeStyle = `hsla(${hasard(80, 110)},${hasard(35, 55)}%,${hasard(25, 50)}%,0.7)`;
      const x = hasard(0, n);
      const y = hasard(0, n);
      g.beginPath();
      g.moveTo(x, y);
      g.lineTo(x + hasard(-2, 2), y - hasard(3, 7));
      g.stroke();
    }
  },
  dallage: (g, n) => {
    // Dalles de pierre 60 × 40 environ, joints gazonnés clairs.
    g.fillStyle = "#b9b4a6";
    g.fillRect(0, 0, n, n);
    const rangs = 5;
    const h = n / rangs;
    for (let r = 0; r < rangs; r++) {
      let x = -hasard(0, n / 4);
      while (x < n) {
        const l = hasard(n / 5, n / 3);
        g.fillStyle = `hsl(${hasard(32, 42)},${hasard(8, 18)}%,${hasard(70, 86)}%)`;
        g.fillRect(x + 4, r * h + 4, l - 8, h - 8);
        x += l;
      }
    }
    bruit(g, n, 0.1, 2);
  },
};

// ───── Export .glb (« Images & film pro ») : famille et teinte affichée de chaque matière (userData), lues par
// exportGlb.ts pour nommer les matériaux « modele-<famille>-<rrggbb> ». Teinte = couleur moyenne des motifs colorés.
const FAMILLE_SOL: Record<TypeSol, [string, string]> = { parquet: ["parquet", "#a97c52"], carrelage: ["carrelage", "#d4c6b4"], faience: ["carrelage", "#dfe4e6"], platelage: ["bois", "#8a7058"] };
const FAMILLE_DESSIN: Record<string, string> = {
  parquet: "parquet", carrelage: "carrelage", terre_cuite: "carrelage", beton: "beton", marbre: "pierre", moquette: "textile_sol",
  peinture: "peinture", brique: "brique", pierre: "pierre", lambris: "bois", faience: "carrelage", enduit: "enduit", bardage: "bois",
};
/** Motifs colorés (teinte du catalogue blanche) : teinte moyenne affichée. */
const TEINTE_MOTIF: Record<string, string> = { brique: "#a5543e", pierre: "#d3c9ba", tuile: "#b8613f" };
const FAMILLE_EXTERIEUR: Record<MatiereExterieure, string> = { tuile: "tuile", ardoise: "ardoise", zinc: "zinc", gravier: "pierre", pelouse: "vegetal", dallage: "pierre" };
const TEINTE_EXTERIEUR: Record<MatiereExterieure, string> = { tuile: "#b8613f", ardoise: "#4a4e56", zinc: "#a7abb0", gravier: "#c9c3b8", pelouse: "#5d8a3c", dallage: "#cfc8b8" };
const FAMILLES_FIXES: Readonly<Record<string, string>> = {
  mur: "peinture", arase: "beton", plinthe: "peinture", dalle: "beton", vitre: "verre", alu: "metal", chrome: "metal", blanc: "peinture",
  laque: "peinture", noir: "metal", pierre: "plan_travail", chene: "bois", noyer: "bois", porcelaine: "sanitaire", eau: "autre",
  ecran: "autre", feuille: "vegetal", feuille2: "vegetal", pot: "autre", terre: "autre", lampe: "autre", marche: "bois",
};
const marquer = <T extends THREE.Material>(m: T, famille: string, teinte?: string, finition?: string): T => {
  m.userData.famille = famille;
  if (teinte) m.userData.teinte = teinte;
  if (finition) m.userData.finition = finition;
  return m;
};

const TUILE_SOL: Record<TypeSol, [number, number, number]> = {
  parquet: [2.4, 1.2, 0.5],
  carrelage: [1.6, 1.6, 0.35],
  faience: [1.2, 1.2, 0.3],
  platelage: [1.5, 1.5, 0.85],
};

export function creerMateriaux(renderer: THREE.WebGLRenderer, mobile: boolean): Materiaux {
  const aJeter: { dispose(): void }[] = [];
  const anisotropie = renderer.capabilities.getMaxAnisotropy();
  const cache = new Map<string, THREE.CanvasTexture>();
  const texture = (nom: keyof typeof DESSINS, n = mobile ? 512 : 1024): THREE.CanvasTexture => {
    const deja = cache.get(nom);
    if (deja) return deja;
    const c = document.createElement("canvas");
    c.width = c.height = n;
    const g = c.getContext("2d");
    if (g) DESSINS[nom](g, n);
    const t = new THREE.CanvasTexture(c);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = anisotropie;
    cache.set(nom, t);
    aJeter.push(t);
    return t;
  };
  const std = (p: THREE.MeshStandardMaterialParameters): THREE.MeshStandardMaterial => {
    const m = new THREE.MeshStandardMaterial(p);
    aJeter.push(m);
    return m;
  };

  const sols = new Map<TypeSol, THREE.MeshStandardMaterial>();
  const finitions = new Map<string, THREE.MeshStandardMaterial>();
  const texturesFinition = new Map<string, THREE.CanvasTexture>();
  /** Texture d'un motif de finition, partagée ; répétée pour que 2 modules couvrent 1 tuile de texture. */
  const textureFinition = (motif: DessinFinition, module_m: number): THREE.Texture => {
    let base = texturesFinition.get(motif);
    if (!base) {
      const n = mobile ? 512 : 1024;
      const c = document.createElement("canvas");
      c.width = c.height = n;
      const g = c.getContext("2d");
      if (g) DESSINS_FINITION[motif](g, n);
      base = new THREE.CanvasTexture(c);
      base.wrapS = base.wrapT = THREE.RepeatWrapping;
      base.colorSpace = THREE.SRGBColorSpace;
      base.anisotropy = anisotropie;
      texturesFinition.set(motif, base);
      aJeter.push(base);
    }
    const t = base.clone();
    t.needsUpdate = true;
    const k = 1 / (2 * Math.max(0.05, module_m));
    t.repeat.set(k, k);
    aJeter.push(t);
    return t;
  };
  const tissus = new Map<string, THREE.MeshStandardMaterial>();

  const M: Materiaux = {
    mur: std({ color: 0xfafafc, roughness: 0.92 }),
    arase: std({ color: 0x5c5a66, roughness: 0.8 }),
    plinthe: std({ color: 0xe9e8ee, roughness: 0.6 }),
    dalle: std({ color: 0xf1f0f4, roughness: 0.9 }),
    vitre: std({ color: 0xcfe9ef, transparent: true, opacity: 0.22, roughness: 0.05, metalness: 0, envMapIntensity: 1.4, depthWrite: false }),
    alu: std({ color: 0x6e6c78, metalness: 0.85, roughness: 0.35 }),
    chrome: std({ color: 0xdddddd, metalness: 1, roughness: 0.15 }),
    blanc: std({ color: 0xf6f6f8, roughness: 0.35 }),
    laque: std({ color: 0xf2f1f4, roughness: 0.22 }),
    noir: std({ color: 0x1c1b21, roughness: 0.45 }),
    pierre: std({ color: 0x2f2d33, roughness: 0.25, metalness: 0.1 }),
    chene: std({ color: 0xc9a77f, roughness: 0.55 }),
    noyer: std({ color: 0x7a5a40, roughness: 0.5 }),
    porcelaine: std({ color: 0xffffff, roughness: 0.12 }),
    eau: std({ color: 0x9fd3e0, roughness: 0.05, transparent: true, opacity: 0.7 }),
    ecran: std({ color: 0x0b0b10, roughness: 0.12, metalness: 0.3 }),
    feuille: std({ color: 0x4b7d38, roughness: 0.7, side: THREE.DoubleSide }),
    feuille2: std({ color: 0x6a9a46, roughness: 0.7, side: THREE.DoubleSide }),
    pot: std({ color: 0xd8d2c8, roughness: 0.8 }),
    terre: std({ color: 0x3b2a1e, roughness: 1 }),
    lampe: std({ color: 0xfff2d6, emissive: 0xffd9a0, emissiveIntensity: 1.4, roughness: 0.6 }),
    marche: std({ color: 0xd8c3a5, roughness: 0.55 }),
    sol: (type) => {
      const deja = sols.get(type);
      if (deja) return deja;
      const t = texture(type).clone();
      t.needsUpdate = true;
      const [tx, ty, rugosite] = TUILE_SOL[type];
      t.repeat.set(1 / tx, 1 / ty);
      aJeter.push(t);
      const m = marquer(std({ map: t, roughness: rugosite }), FAMILLE_SOL[type][0], FAMILLE_SOL[type][1]);
      sols.set(type, m);
      return m;
    },
    tissu: (teinte, repetition = 3) => {
      const cle = `${String(teinte)}|${repetition}`;
      const deja = tissus.get(cle);
      if (deja) return deja;
      const t = texture("tissu", 512).clone();
      t.needsUpdate = true;
      t.repeat.set(repetition, repetition);
      aJeter.push(t);
      const m = marquer(std({ color: new THREE.Color(teinte), map: t, roughness: 0.95 }), "tissu");
      tissus.set(cle, m);
      return m;
    },
    tapis: () => {
      const t = texture("tapis").clone();
      t.needsUpdate = true;
      t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
      aJeter.push(t);
      return marquer(std({ map: t, roughness: 1 }), "textile_sol", "#d9d2c4");
    },
    solFinition: (f) => {
      const cle = `sol|${f.id}`;
      const deja = finitions.get(cle);
      if (deja) return deja;
      const t = textureFinition(f.dessin, f.module_m);
      const m = marquer(std({ map: t, color: new THREE.Color(f.teinte), roughness: f.rugosite }), FAMILLE_DESSIN[f.dessin] ?? "autre", undefined, f.id);
      finitions.set(cle, m);
      return m;
    },
    murFinition: (f) => {
      const cle = `mur|${f.id}`;
      const deja = finitions.get(cle);
      if (deja) return deja;
      const motif: DessinFinition = f.dessin === "peinture" ? "uni" : f.dessin;
      const t = textureFinition(motif, f.dessin === "faience" ? f.module_m / 4 : f.module_m);
      const brillant = f.dessin === "faience" ? 0.15 : f.dessin === "peinture" ? 0.9 : 0.85;
      const m = marquer(std({ map: t, color: new THREE.Color(f.teinte), roughness: brillant }), FAMILLE_DESSIN[f.dessin] ?? "autre", TEINTE_MOTIF[f.dessin], f.id);
      finitions.set(cle, m);
      return m;
    },
    facade: (f) => {
      const cle = `facade|${f.id}`;
      const deja = finitions.get(cle);
      if (deja) return deja;
      const t = textureFinition(f.dessin, f.module_m);
      const m = marquer(std({ map: t, color: new THREE.Color(f.teinte), roughness: f.dessin === "beton" ? 0.8 : 0.92 }), FAMILLE_DESSIN[f.dessin] ?? "enduit", TEINTE_MOTIF[f.dessin], f.id);
      finitions.set(cle, m);
      return m;
    },
    exterieur: (nom, teinte) => {
      const cle = `ext|${nom}|${teinte ?? ""}`;
      const deja = finitions.get(cle);
      if (deja) return deja;
      // Module (m) : une tuile de texture couvre 2 modules (rangs de tuiles de 20 cm, ardoises de 10 cm, bacs de zinc de 50 cm…).
      const module: Record<MatiereExterieure, number> = { tuile: 0.8, ardoise: 0.6, zinc: 1, gravier: 0.3, pelouse: 1.5, dallage: 1 };
      const t = textureFinition(nom, module[nom]);
      const couleur = teinte && nom !== "tuile" ? new THREE.Color(teinte) : new THREE.Color(0xffffff);
      const toit = nom === "tuile" || nom === "ardoise" || nom === "zinc";
      const m = std({
        map: t, color: couleur,
        roughness: nom === "zinc" ? 0.45 : nom === "ardoise" ? 0.6 : 0.9,
        metalness: nom === "zinc" ? 0.5 : 0,
        ...(toit ? { side: THREE.DoubleSide } : {}),
      });
      marquer(m, FAMILLE_EXTERIEUR[nom], nom === "tuile" ? (teinte ?? TEINTE_EXTERIEUR.tuile) : teinte ?? TEINTE_EXTERIEUR[nom]);
      finitions.set(cle, m);
      return m;
    },
    teinte: (couleur, metal = 0, rugosite = 0.5) => {
      const cle = `teinte|${couleur}|${metal}|${rugosite}`;
      const deja = finitions.get(cle);
      if (deja) return deja;
      const m = marquer(std({ color: new THREE.Color(couleur), metalness: metal, roughness: rugosite }), metal >= 0.5 ? "metal" : "peinture");
      finitions.set(cle, m);
      return m;
    },
    dispose: () => {
      for (const x of aJeter) x.dispose();
    },
  };
  for (const [cle, famille] of Object.entries(FAMILLES_FIXES)) {
    const m = (M as unknown as Record<string, unknown>)[cle];
    if (m instanceof THREE.Material) marquer(m, famille);
  }
  return M;
}
