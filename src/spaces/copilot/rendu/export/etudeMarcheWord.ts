// src/spaces/copilot/rendu/export/etudeMarcheWord.ts
// MARCHE-1 — Étude de marché en Word (docx, déjà utilisé par le rapport de mission), depuis le bloc du chat.
// La carte vectorielle est dans le PDF ; le Word donne le nombre de ventes géolocalisées et renvoie au PDF.
import {
  AlignmentType, BorderStyle, Document, Footer, HeadingLevel, PageNumber, Paragraph, ShadingType, Table, TableCell, TableLayoutType,
  TableRow, TextRun, WidthType,
} from 'docx';
import type { DocumentEtudeMarche } from './etudeMarcheDocument.ts';

const LARGEUR = 9360, NUIT = '233451', GRIS = '5B5F78', ORANGE = 'B45309';
const titre = (t: string) => new Paragraph({ text: t, heading: HeadingLevel.HEADING_2, keepNext: true, spacing: { before: 240, after: 120 } });
const para = (t: string, o: { gris?: boolean; italique?: boolean; couleur?: string; taille?: number } = {}) =>
  new Paragraph({ spacing: { after: 120, line: 290 }, children: [new TextRun({ text: t, size: o.taille ?? 21, color: o.couleur ?? (o.gris ? GRIS : '172238'), italics: o.italique })] });
const puce = (t: string, couleur?: string) => new Paragraph({ bullet: { level: 0 }, spacing: { after: 60 }, children: [new TextRun({ text: t, size: 20, color: couleur })] });

function table(tete: readonly string[], lignes: readonly (readonly string[])[]): Table {
  const p = tete.map((c, i) => Math.max(8, Math.min(40, Math.max(c.length, ...lignes.map((l) => (l[i] ?? '').length)))));
  const total = p.reduce((a, b) => a + b, 0);
  const largeurs = p.map((x) => Math.round((LARGEUR * x) / total));
  const bord = { style: BorderStyle.SINGLE, size: 4, color: 'DDDDE8' };
  return new Table({
    width: { size: LARGEUR, type: WidthType.DXA }, columnWidths: largeurs, layout: TableLayoutType.FIXED,
    borders: { top: bord, bottom: bord, left: bord, right: bord, insideHorizontal: bord, insideVertical: bord },
    rows: [tete, ...lignes].map((ligne, r) => new TableRow({
      tableHeader: r === 0, cantSplit: true,
      children: ligne.map((t, c) => new TableCell({
        width: { size: largeurs[c], type: WidthType.DXA }, margins: { top: 60, bottom: 60, left: 100, right: 100 },
        shading: { type: ShadingType.CLEAR, color: 'auto', fill: r === 0 ? NUIT : r % 2 ? 'FFFFFF' : 'F6F5FF' },
        children: [new Paragraph({
          alignment: r > 0 && /^[\d\s.,%€/m²+−-]+$/.test(t) && /\d/.test(t) ? AlignmentType.RIGHT : AlignmentType.LEFT,
          spacing: { after: 0, line: 250 }, children: [new TextRun({ text: t, size: 17, bold: r === 0, color: r === 0 ? 'FFFFFF' : '172238' })],
        })],
      })),
    })),
  });
}

export function construireWordEtudeMarche(d: DocumentEtudeMarche): Document {
  const c: (Paragraph | Table)[] = [
    new Paragraph({ children: [new TextRun({ text: 'MIMMOZA', bold: true, size: 18, color: '24577D' })] }),
    new Paragraph({ text: d.titre, heading: HeadingLevel.TITLE, spacing: { after: 120 } }),
    para(d.sousTitre, { gris: true }),
    ...(d.perimetre ? [para(`Périmètre : ${d.perimetre}`, { gris: true })] : []),
    ...(d.selection ?? []).map((s) => para(s, { gris: true })),
    para(d.confiance, { gris: true }),
    ...d.avertissements.map((a) => puce(a, ORANGE)),
  ];
  if (d.synthese) c.push(titre('Synthèse'), para(d.synthese));
  c.push(titre('Indicateurs clés'), table(['Indicateur', 'Valeur', 'Source et date'], d.indicateurs.map((i) => [i.libelle, i.valeur, i.source])));
  c.push(titre('Neuf et ancien'), table(d.segments.tete, d.segments.lignes));
  if (d.typologies) c.push(titre('Répartition des typologies'), table(d.typologies.tete, d.typologies.lignes));
  if (d.serie) c.push(titre('Évolution annuelle de l’ancien'), table(d.serie.tete, d.serie.lignes));
  if (d.carte) c.push(titre('Carte des ventes'), para(`${d.carte.points.length} vente(s) géolocalisée(s)${d.carte.rayonM ? ` dans un rayon de ${d.carte.rayonM} m` : ''}. La carte est tracée dans la version PDF et dans le chat.`, { gris: true }));
  if (d.comparables) c.push(titre('Ventes comparables'), table(d.comparables.tete, d.comparables.lignes));
  if (d.manques.length) c.push(titre('Données manquantes'), ...d.manques.map((m) => puce(m)));
  c.push(titre('Sources'), ...d.sources.map((s) => puce(s)));
  c.push(titre('Méthode'), ...d.methode.map((m) => puce(m, GRIS)));
  c.push(para(d.mention, { gris: true, italique: true, taille: 18 }));
  return new Document({
    creator: 'Mimmoza', title: d.titre, description: 'Étude de marché',
    styles: { default: { document: { run: { font: 'Aptos' } } } },
    sections: [{
      properties: { page: { margin: { top: 1100, bottom: 1100, left: 1250, right: 1250 } } },
      footers: { default: new Footer({ children: [new Paragraph({ alignment: AlignmentType.RIGHT, children: [new TextRun({ text: `${d.titre} — page `, size: 16, color: GRIS }), new TextRun({ children: [PageNumber.CURRENT], size: 16, color: GRIS })] })] }) },
      children: c,
    }],
  });
}
