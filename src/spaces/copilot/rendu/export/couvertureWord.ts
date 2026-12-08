// src/spaces/copilot/rendu/export/couvertureWord.ts
// COUVERTURE-1 — Page de couverture du dossier de financement dans le Word (docx) : section à part (sans pied de page),
// image centrée (visuel du projet ou illustration générique) suivie de sa mention en italique, puis les textes.
// Sans image résolue : textes seuls, sans mention d'image.
// BANQUE-FORME-1 : porteur de projet (raison sociale) sous le nom du projet quand il est fourni.
import { AlignmentType, Paragraph, ImageRun, TextRun, type ISectionOptions } from 'docx';
import type { ImageResolue } from './documentExport.ts';
import { PRESENTE_PAR, type CouvertureDocument } from './couverture.ts';

const NUIT = '233451', ACCENT = '24577D', GRIS = '5B5F78', ENCRE = '172238';
const run = (text: string, o: { taille?: number; couleur?: string; gras?: boolean; italique?: boolean } = {}) =>
  new TextRun({ text, size: o.taille ?? 22, color: o.couleur ?? ENCRE, bold: o.gras, italics: o.italique });

export function sectionCouvertureWord(c: CouvertureDocument, img: ImageResolue | undefined): ISectionOptions {
  const enfants: Paragraph[] = [new Paragraph({ spacing: { after: 160 }, children: [run('MIMMOZA', { taille: 18, couleur: ACCENT, gras: true })] })];
  if (img?.octets) {
    let l = 600, h = Math.round((l * img.hauteur) / Math.max(1, img.largeur));
    if (h > 640) { h = 640; l = Math.round((h * img.largeur) / Math.max(1, img.hauteur)); }
    enfants.push(
      new Paragraph({ alignment: AlignmentType.CENTER, spacing: { after: 40 }, children: [new ImageRun({ type: img.format === 'PNG' ? 'png' : 'jpg', data: img.octets, transformation: { width: l, height: h } })] }),
      new Paragraph({ alignment: AlignmentType.CENTER, spacing: { after: 280 }, children: [run(c.image.legende, { taille: 17, couleur: GRIS, italique: true })] }),
    );
  } else enfants.push(new Paragraph({ spacing: { before: 2400 }, children: [] }));
  enfants.push(
    new Paragraph({ spacing: { after: 80 }, children: [run(c.titre.toUpperCase(), { taille: 24, couleur: ACCENT, gras: true })] }),
    new Paragraph({ spacing: { after: 200 }, children: [run(c.nomProjet, { taille: 44, couleur: NUIT, gras: true })] }),
    ...(c.porteur ? [new Paragraph({ spacing: { after: 160 }, children: [run(`${PRESENTE_PAR} ${c.porteur}`, { taille: 24, couleur: GRIS })] })] : []),
    ...c.lignes.map((l) => new Paragraph({ spacing: { after: 40 }, children: [run(`${l.libelle} : `, { taille: 20, couleur: GRIS, gras: true }), run(l.valeur, { taille: 20 })] })),
    new Paragraph({ spacing: { before: 240, after: 40 }, children: [run(c.date, { taille: 18, couleur: GRIS })] }),
    new Paragraph({ children: [run(c.etabliAvec, { taille: 18, couleur: GRIS })] }),
  );
  return { properties: { page: { margin: { top: 720, bottom: 720, left: 1000, right: 1000 } } }, children: enfants };
}
