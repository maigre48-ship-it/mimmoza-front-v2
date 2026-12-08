// src/spaces/copilot/rendu/export/couverturePdf.ts
// COUVERTURE-1 — Page de couverture du dossier de financement dans le PDF (jsPDF, page 1). Image en pleine largeur
// (visuel du projet ou illustration générique), bandeau bleu nuit avec les textes ; la mention de l'image (« Illustration
// — ne représente pas le projet » ou « Rendu du projet — non contractuel ») est posée dans une étiquette blanche,
// lisible sur toute image. Sans image résolue : couverture typographique, sans mention d'image.
// BANQUE-FORME-1 : porteur de projet (raison sociale) sous le nom du projet quand il est fourni.
import { GState, type jsPDF } from 'jspdf';
import { textePdf as T } from '../../agent/rapport/rapportTexte.ts';
import type { ImageResolue } from './documentExport.ts';
import { PRESENTE_PAR, type CouvertureDocument } from './couverture.ts';

type RGB = [number, number, number];
const NUIT: RGB = [35, 52, 81], ACCENT: RGB = [36, 87, 125], CLAIR: RGB = [200, 214, 232], BLANC: RGB = [255, 255, 255];
const PW = 210, PH = 297, M = 18, BANDEAU = 182;

/** Dessine la couverture sur la page COURANTE (la première) ; le corps du document commence page suivante. */
export function dessinerCouverturePdf(doc: jsPDF, c: CouvertureDocument, img: ImageResolue | undefined): void {
  const police = (t: number, s: 'normal' | 'bold' | 'italic' = 'normal', col: RGB = NUIT) => { doc.setFont('helvetica', s); doc.setFontSize(t); doc.setTextColor(...col); };
  doc.setFillColor(...NUIT); doc.rect(0, 0, PW, PH, 'F');
  let imageOk = false;
  // Hauteur de la zone image : 182 mm ; une image plus large (paysage, rendu du projet) est montrée ENTIÈRE sur toute
  // la largeur et le bandeau remonte d'autant (aucun recadrage des côtés).
  const ratio = img ? img.largeur / Math.max(1, img.hauteur) : 0;
  const zone = img && ratio > PW / BANDEAU ? Math.max(110, PW / ratio) : BANDEAU;
  if (img) {
    // Remplissage de la zone image (0, 0, PW, zone) sans déformation : image centrée, débord masqué.
    let w = PW, h = PW / ratio;
    if (h < zone) { h = zone; w = zone * ratio; }
    const x = (PW - w) / 2, y = Math.min(0, (zone - h) * 0.35);
    try {
      doc.saveGraphicsState();
      doc.rect(0, 0, PW, zone, null); doc.clip(); doc.discardPath();
      doc.addImage(img.dataUrl, img.format, x, y, w, h);
      doc.restoreGraphicsState();
      imageOk = true;
    } catch { doc.restoreGraphicsState(); }
  }
  // Filet d'accent entre l'image et le bandeau.
  doc.setFillColor(...ACCENT); doc.rect(0, zone, PW, 1.4, 'F');
  if (imageOk) {
    // Mention de l'image : étiquette blanche, en bas à droite de l'image.
    police(8, 'italic', NUIT);
    const texte = T(c.image.legende), lt = doc.getTextWidth(texte) + 6;
    doc.saveGraphicsState(); doc.setGState(new GState({ opacity: 0.9 }));
    doc.setFillColor(...BLANC); doc.roundedRect(PW - M - lt, zone - 11, lt, 6.4, 1.2, 1.2, 'F');
    doc.restoreGraphicsState();
    police(8, 'italic', NUIT); doc.text(texte, PW - M - 3, zone - 6.7, { align: 'right' });
  }
  police(8.5, 'bold', CLAIR); doc.text('MIMMOZA', M, imageOk ? zone + 11 : 40, { charSpace: 1.2 });
  let y = imageOk ? zone + 21 : 120;
  police(11, 'bold', CLAIR); doc.text(T(c.titre.toUpperCase()), M, y, { charSpace: 1 }); y += 11;
  const grand = c.nomProjet.length > 38;
  police(grand ? 20 : 26, 'bold', BLANC);
  for (const l of (doc.splitTextToSize(T(c.nomProjet), PW - 2 * M) as string[]).slice(0, 3)) { doc.text(l, M, y); y += grand ? 8.5 : 10.5; }
  if (c.porteur) {
    police(11, 'normal', CLAIR);
    for (const l of (doc.splitTextToSize(T(`${PRESENTE_PAR} ${c.porteur}`), PW - 2 * M) as string[]).slice(0, 2)) { doc.text(l, M, y); y += 5.2; }
  }
  y += 3;
  for (const l of c.lignes) {
    police(10, 'bold', CLAIR); doc.text(T(`${l.libelle} :`), M, y);
    police(10, 'normal', BLANC); doc.text(T(l.valeur), M + 42, y); y += 5.6;
  }
  police(8.5, 'normal', CLAIR);
  doc.text(T(c.date), M, PH - 12);
  doc.text(T(c.etabliAvec), PW - M, PH - 12, { align: 'right' });
}
