// src/spaces/copilot/rendu/rendrePagePlan.ts
// =============================================================================
// RELECTURE-PLANS-1 — rendu de la page d'un plan en PNG DANS LE NAVIGATEUR (pdf.js → canvas → PNG), côté long 1568 px.
// Aucun serveur de rendu : l'image part ensuite à relire-plan-v1. Les calculs de taille sont purs (`dimensionsCible`,
// testés, dans relecturePlan.ts) ; le reste a besoin du DOM (canvas) et n'est appelé que par le composant de relecture.
// LECTURE-PLANS-16 : rendu d'un DXF (ordres de dessin purs de relecturePlanDxf.ts, paquet importPlans chargé à la
// demande) et rendu PAR TUILES (grille de _shared/plans/relectureTuiles.ts : PDF à 4 px/mm, image et DXF sans
// agrandissement) — les deux ne servent que si l'option correspondante est activée (désactivées par défaut).
// =============================================================================
import { supabase } from '@/lib/supabaseClient';
import { BUCKET_PIECES_JOINTES } from '../pieces-jointes/piecesJointesLogique';
import { COTE_LONG_PX, dimensionsCible } from './relecturePlan';
import { dessinDxf, lirePageDxf, pxParUniteLisible, type DessinDxf, type PageDxf, type PaquetDxf } from './relecturePlanDxf';
import { grillePapier, grillePixels, MM_PAR_POINT, type Grille } from '../../../../supabase/functions/_shared/plans/relectureTuiles';

export interface ImagePlan { readonly base64: string; readonly largeur: number; readonly hauteur: number; readonly nbPages: number }

let pdfjsPromesse: Promise<typeof import('pdfjs-dist')> | null = null;
/** pdf.js chargé à la demande, avec son worker (même schéma que pieces-jointes/televersement.ts). */
function chargerPdfjs(): Promise<typeof import('pdfjs-dist')> {
  pdfjsPromesse ??= (async () => {
    const pdfjs = await import('pdfjs-dist');
    if (!pdfjs.GlobalWorkerOptions.workerPort && !pdfjs.GlobalWorkerOptions.workerSrc) {
      // Import worker Vite (?worker), comme FoncierPluPage : typé par vite/client (module « *?worker »).
      const { default: PdfJsWorker } = await import('pdfjs-dist/build/pdf.worker.min.mjs?worker');
      pdfjs.GlobalWorkerOptions.workerPort = new PdfJsWorker();
    }
    return pdfjs;
  })();
  return pdfjsPromesse;
}

function canvasBlanc(largeur: number, hauteur: number): { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D } {
  const canvas = document.createElement('canvas');
  canvas.width = largeur; canvas.height = hauteur;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Votre navigateur ne permet pas de préparer l’image du plan.');
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, largeur, hauteur);
  return { canvas, ctx };
}
const base64Png = (canvas: HTMLCanvasElement) => canvas.toDataURL('image/png').split(',')[1] ?? '';

/** Page `page` (1 = première) d'un PDF → PNG, côté long 1568 px. */
export async function rendrePagePdf(octets: Uint8Array, page: number): Promise<ImagePlan> {
  const pdfjs = await chargerPdfjs();
  const tache = pdfjs.getDocument({ data: octets });
  const pdf = await tache.promise;
  try {
    const n = Math.min(Math.max(1, Math.floor(page)), pdf.numPages);
    const p = await pdf.getPage(n);
    const base = p.getViewport({ scale: 1 });
    const cible = dimensionsCible(base.width, base.height, COTE_LONG_PX, true);
    const viewport = p.getViewport({ scale: cible.echelle });
    const { canvas, ctx } = canvasBlanc(cible.largeur, cible.hauteur);
    await p.render({ canvas, canvasContext: ctx, viewport }).promise;
    return { base64: base64Png(canvas), largeur: canvas.width, hauteur: canvas.height, nbPages: pdf.numPages };
  } finally {
    void tache.destroy();
  }
}

/** Nombre de pages d'un PDF (sans rendu). */
export async function compterPages(octets: Uint8Array): Promise<number> {
  const pdfjs = await chargerPdfjs();
  const tache = pdfjs.getDocument({ data: octets });
  try { return (await tache.promise).numPages; } finally { void tache.destroy(); }
}

/** Image (PNG, JPEG) → PNG, côté long ramené à 1568 px au plus. */
export async function rendreImage(blob: Blob): Promise<ImagePlan> {
  const bmp = await createImageBitmap(blob);
  try {
    const cible = dimensionsCible(bmp.width, bmp.height);
    const { canvas, ctx } = canvasBlanc(cible.largeur, cible.hauteur);
    ctx.drawImage(bmp, 0, 0, cible.largeur, cible.hauteur);
    return { base64: base64Png(canvas), largeur: canvas.width, hauteur: canvas.height, nbPages: 1 };
  } finally {
    bmp.close();
  }
}

/** Octets d'une pièce jointe du chat (stockage, règle « propriétaire » : seul l'auteur la lit). */
export async function telechargerPieceJointe(chemin: string): Promise<Blob> {
  const { data, error } = await supabase.storage.from(BUCKET_PIECES_JOINTES).download(chemin);
  if (error || !data) throw new Error('Le plan joint n’a pas pu être relu depuis vos pièces jointes.');
  return data;
}

// ── LECTURE-PLANS-16 : DXF ───────────────────────────────────────────────────

let paquetDxf: Promise<PaquetDxf> | null = null;
/** Paquet importPlans chargé à la demande (déjà présent pour la lecture dans le navigateur ; morceau séparé). */
const chargerPaquetDxf = (): Promise<PaquetDxf> => (paquetDxf ??= (
  // @ts-expect-error -- paquet ESM généré par le Studio, sans déclarations de types (même règle que lecturePlan.worker.ts)
  import('../../../../supabase/functions/_shared/importPlans/importPlans.mjs') as Promise<PaquetDxf>
));

/** Exécute les ordres de dessin d'un DXF sur un canvas, décalés de (dx, dy) (tuile). */
function executerDessin(ctx: CanvasRenderingContext2D, d: DessinDxf, dx = 0, dy = 0): void {
  ctx.save();
  ctx.translate(-dx, -dy);
  ctx.strokeStyle = '#000000'; ctx.fillStyle = '#000000'; ctx.lineCap = 'square';
  for (const [x1, y1, x2, y2, e] of d.traits) { ctx.lineWidth = e; ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke(); }
  ctx.lineWidth = 1;
  for (const [cx, cy, r, a0, a1] of d.arcs) { ctx.beginPath(); ctx.arc(cx, cy, r, a0, a1); ctx.stroke(); }
  for (const t of d.textes) {
    ctx.save(); ctx.translate(t.x, t.y); if (t.angle) ctx.rotate(t.angle);
    ctx.font = `${t.taille}px sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(t.contenu, 0, 0);
    ctx.restore();
  }
  ctx.restore();
}

async function pageDxfDeBlob(blob: Blob, nom: string): Promise<PageDxf> {
  const paquet = await chargerPaquetDxf();
  return lirePageDxf(new Uint8Array(await blob.arrayBuffer()), nom, paquet);
}

/** DXF → PNG de ses propres entités (jamais l'aperçu de la reconnaissance), côté long 1568 px. */
export async function rendreDxf(blob: Blob, nom: string): Promise<ImagePlan> {
  const d = dessinDxf(await pageDxfDeBlob(blob, nom), { coteLong: COTE_LONG_PX });
  if (!d) throw new Error('Ce DXF ne contient aucun trait ni texte à dessiner : il ne peut pas être relu.');
  const { canvas, ctx } = canvasBlanc(d.largeurPx, d.hauteurPx);
  executerDessin(ctx, d);
  return { base64: base64Png(canvas), largeur: canvas.width, hauteur: canvas.height, nbPages: 1 };
}

// ── LECTURE-PLANS-16 : tuiles ────────────────────────────────────────────────

export interface TuileRendue { readonly indice: number; readonly x: number; readonly y: number; readonly base64: string }
export interface TuilesPreparees {
  readonly grille: Grille;
  /** Rend les tuiles demandées (un lot à la fois : jamais toute la page en mémoire). */
  rendre(indices: readonly number[]): Promise<TuileRendue[]>;
  fermer(): void;
}
const tuilesDe = (g: Grille, indices: readonly number[]) => indices.map((i) => g.tuiles[i]).filter((t): t is Grille['tuiles'][number] => !!t);

/** PDF : grille au papier (points → mm), 4 px/mm ; chaque tuile est rendue par pdf.js avec un décalage. */
export async function preparerTuilesPdf(octets: Uint8Array, page: number): Promise<TuilesPreparees & { nbPages: number }> {
  const pdfjs = await chargerPdfjs();
  const tache = pdfjs.getDocument({ data: octets });
  const pdf = await tache.promise;
  const p = await pdf.getPage(Math.min(Math.max(1, Math.floor(page)), pdf.numPages));
  const base = p.getViewport({ scale: 1 });
  const grille = grillePapier(base.width * MM_PAR_POINT, base.height * MM_PAR_POINT);
  if (!grille || grille.pxParMm === null) { void tache.destroy(); throw new Error('Cette page est trop grande pour une relecture par tuiles.'); }
  const viewport = p.getViewport({ scale: grille.pxParMm * MM_PAR_POINT });
  return {
    grille, nbPages: pdf.numPages,
    rendre: async (indices) => {
      const out: TuileRendue[] = [];
      for (const t of tuilesDe(grille, indices)) {
        const { canvas, ctx } = canvasBlanc(t.largeur, t.hauteur);
        await p.render({ canvas, canvasContext: ctx, viewport, transform: [1, 0, 0, 1, -t.x, -t.y] }).promise;
        out.push({ indice: t.indice, x: t.x, y: t.y, base64: base64Png(canvas) });
      }
      return out;
    },
    fermer: () => { void tache.destroy(); },
  };
}

/** Image : tuiles dans ses pixels (jamais agrandie ; réduite si le budget de tuiles l'exige). */
export async function preparerTuilesImage(blob: Blob): Promise<TuilesPreparees> {
  const bmp = await createImageBitmap(blob);
  const { echelle, grille } = grillePixels(bmp.width, bmp.height);
  return {
    grille,
    rendre: async (indices) => tuilesDe(grille, indices).map((t) => {
      const { canvas, ctx } = canvasBlanc(t.largeur, t.hauteur);
      ctx.drawImage(bmp, t.x / echelle, t.y / echelle, t.largeur / echelle, t.hauteur / echelle, 0, 0, t.largeur, t.hauteur);
      return { indice: t.indice, x: t.x, y: t.y, base64: base64Png(canvas) };
    }),
    fermer: () => bmp.close(),
  };
}

/** DXF : échelle choisie pour que les petits textes fassent ~10 px (relecturePlanDxf), réduite si le budget l'exige. */
export async function preparerTuilesDxf(blob: Blob, nom: string): Promise<TuilesPreparees> {
  const page = await pageDxfDeBlob(blob, nom);
  const k = pxParUniteLisible(page);
  const d0 = dessinDxf(page, k ? { pxParUnite: k } : { coteLong: COTE_LONG_PX });
  if (!d0) throw new Error('Ce DXF ne contient aucun trait ni texte à dessiner : il ne peut pas être relu.');
  const { echelle } = grillePixels(d0.largeurPx, d0.hauteurPx);
  const d = echelle < 1 ? dessinDxf(page, { pxParUnite: d0.pxParUnite * echelle })! : d0;
  const { grille } = grillePixels(d.largeurPx, d.hauteurPx);
  return {
    grille,
    rendre: async (indices) => tuilesDe(grille, indices).map((t) => {
      const { canvas, ctx } = canvasBlanc(t.largeur, t.hauteur);
      executerDessin(ctx, d, t.x, t.y);
      return { indice: t.indice, x: t.x, y: t.y, base64: base64Png(canvas) };
    }),
    fermer: () => undefined,
  };
}
