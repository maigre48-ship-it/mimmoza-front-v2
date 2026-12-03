// src/spaces/copilot/rendu/rendrePagePlan.ts
// =============================================================================
// RELECTURE-PLANS-1 — rendu de la page d'un plan en PNG DANS LE NAVIGATEUR (pdf.js → canvas → PNG), côté long 1568 px.
// Aucun serveur de rendu : l'image part ensuite à relire-plan-v1. Les calculs de taille sont purs (`dimensionsCible`,
// testés, dans relecturePlan.ts) ; le reste a besoin du DOM (canvas) et n'est appelé que par le composant de relecture.
// =============================================================================
import { supabase } from '@/lib/supabaseClient';
import { BUCKET_PIECES_JOINTES } from '../pieces-jointes/piecesJointesLogique';
import { COTE_LONG_PX, dimensionsCible } from './relecturePlan';

export interface ImagePlan { readonly base64: string; readonly largeur: number; readonly hauteur: number; readonly nbPages: number }

let pdfjsPromesse: Promise<typeof import('pdfjs-dist')> | null = null;
/** pdf.js chargé à la demande, avec son worker (même schéma que pieces-jointes/televersement.ts). */
function chargerPdfjs(): Promise<typeof import('pdfjs-dist')> {
  pdfjsPromesse ??= (async () => {
    const pdfjs = await import('pdfjs-dist');
    if (!pdfjs.GlobalWorkerOptions.workerPort && !pdfjs.GlobalWorkerOptions.workerSrc) {
      // @ts-ignore - import worker Vite (?worker), comme FoncierPluPage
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
