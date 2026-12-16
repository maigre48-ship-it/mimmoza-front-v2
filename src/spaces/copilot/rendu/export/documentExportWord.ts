// src/spaces/copilot/rendu/export/documentExportWord.ts
// DOSSIER-BANQUE-1 — Rendu Word (docx) d'un DocumentExport, avec la mise en page de l'étude de marché
// (etudeMarcheWord.ts : titres, tableaux à en-tête nuit, puces, pied de page paginé). Visuels : image résolue (octets),
// sinon paragraphe « emplacement prévu » (jamais d'image inventée).
// BANQUE-FORME-1 : tout texte du corps passe par texteRendu (Σ en toutes lettres, espaces insécables avant % et €,
// entre chiffres groupés et unité) ; légende facultative en tête du document.
import {
  AlignmentType, BorderStyle, Document, Footer, Header, HeadingLevel, ImageRun, PageNumber, Paragraph, ShadingType, Table, TableCell,
  TableLayoutType, TableRow, TextRun, WidthType,
} from 'docx';
import { texteRendu, type DocumentExport, type ElementDocument, type Feu, type ImageResolue } from './documentExport.ts';
import { ID_IMAGE_COUVERTURE } from './couverture.ts';
import { sectionCouvertureWord } from './couvertureWord.ts';

// BANQUE-FICHE-1 : couleurs des feux (favorable, vigilance, neutre).
/** BANQUE-REPRISE-1 : typographie BANQUE-RECETTE-1 pendant la construction d'un document `typographieRecette` (dossier
 *  banque) ; sinon rendu de main. construireWordDocument est synchrone : l'état est posé puis remis à faux. */
let recetteEnCours = false;
const R = (t: string): string => texteRendu(t, recetteEnCours);
const COULEUR_FEU_WORD: Readonly<Record<Feu, string>> = { favorable: '15803D', vigilance: 'B45309', neutre: '5B5F78' };
const LARGEUR = 9360, NUIT = '233451', GRIS = '5B5F78', ORANGE = 'B45309', ENCRE = '172238';
const titre = (t: string) => new Paragraph({ text: R(t), heading: HeadingLevel.HEADING_2, keepNext: true, spacing: { before: 240, after: 120 } });
const para = (t: string, o: { couleur?: string; italique?: boolean; gras?: boolean; taille?: number } = {}) =>
  new Paragraph({ spacing: { after: 120, line: 290 }, children: [new TextRun({ text: R(t), size: o.taille ?? 21, color: o.couleur ?? ENCRE, italics: o.italique, bold: o.gras })] });
const puce = (t: string, couleur?: string) => new Paragraph({ bullet: { level: 0 }, spacing: { after: 60 }, children: [new TextRun({ text: R(t), size: 20, color: couleur })] });

function table(teteBrute: readonly string[], lignesBrutes: readonly (readonly string[])[], total = false, feux?: readonly (Feu | null)[], colonneFeu?: number): Table {
  const tete = teteBrute.map(R), lignes = lignesBrutes.map((l) => l.map(R));
  const p = tete.map((c, i) => Math.max(8, Math.min(40, Math.max(c.length, ...lignes.map((l) => (l[i] ?? '').length)))));
  const somme = p.reduce((a, b) => a + b, 0);
  const largeurs = p.map((x) => Math.round((LARGEUR * x) / somme));
  const bord = { style: BorderStyle.SINGLE, size: 4, color: 'DDDDE8' };
  const n = lignes.length;
  return new Table({
    width: { size: LARGEUR, type: WidthType.DXA }, columnWidths: largeurs, layout: TableLayoutType.FIXED,
    borders: { top: bord, bottom: bord, left: bord, right: bord, insideHorizontal: bord, insideVertical: bord },
    rows: [tete, ...lignes].map((ligne, r) => {
      const estTotal = total && r === n;
      return new TableRow({
        tableHeader: r === 0, cantSplit: true,
        children: ligne.map((t, c) => new TableCell({
          width: { size: largeurs[c], type: WidthType.DXA }, margins: { top: 60, bottom: 60, left: 100, right: 100 },
          shading: { type: ShadingType.CLEAR, color: 'auto', fill: r === 0 ? NUIT : estTotal ? 'E8EEF6' : r % 2 ? 'FFFFFF' : 'F6F5FF' },
          children: [new Paragraph({
            alignment: r > 0 && /^[\d\s.,%€/m²+−-]+$/.test(t) && /\d/.test(t) ? AlignmentType.RIGHT : AlignmentType.LEFT,
            spacing: { after: 0, line: 250 }, children: [((f: Feu | null | undefined) => (f
              ? new TextRun({ text: `● ${t}`, size: 17, bold: true, color: COULEUR_FEU_WORD[f] })
              : new TextRun({ text: t, size: 17, bold: r === 0 || estTotal, color: r === 0 ? 'FFFFFF' : ENCRE })))(r > 0 && c === colonneFeu ? feux?.[r - 1] : null)],
          })],
        })),
      });
    }),
  });
}

export function construireWordDocument(d: DocumentExport, images: ReadonlyMap<string, ImageResolue> = new Map()): Document {
  const avant = recetteEnCours;
  recetteEnCours = d.typographieRecette === true;
  try { return construireWordDocumentInterne(d, images); } finally { recetteEnCours = avant; }
}

function construireWordDocumentInterne(d: DocumentExport, images: ReadonlyMap<string, ImageResolue>): Document {
  const c: (Paragraph | Table)[] = [];
  const elements = (els: readonly ElementDocument[]) => {
    for (const e of els) {
      if (e.type === 'paragraphe') c.push(para(e.texte, { couleur: e.ton === 'discret' || e.ton === 'italique' ? GRIS : ENCRE, italique: e.ton === 'italique', gras: e.ton === 'fort', taille: e.ton === 'discret' ? 18 : 21 }));
      else if (e.type === 'puces') c.push(...e.items.map((i) => puce(i, e.discret ? GRIS : undefined)));
      else if (e.type === 'tableau') {
        if (e.titre) c.push(new Paragraph({ keepNext: true, spacing: { before: 120, after: 60 }, children: [new TextRun({ text: R(e.titre), bold: true, size: 20, color: NUIT })] }));
        c.push(table(e.tete, e.lignes, e.derniereLigneTotal, e.feux, e.colonneFeu));
        c.push(new Paragraph({ spacing: { after: 80 }, children: [] }));
      } else if (e.type === 'encadre') c.push(...e.lignes.map((l) => puce(l, e.ton === 'alerte' ? ORANGE : NUIT)));
      else {
        const img = images.get(e.id);
        if (img?.octets) {
          const l = 600, h = Math.round((l * img.hauteur) / Math.max(1, img.largeur));
          c.push(new Paragraph({ alignment: AlignmentType.CENTER, children: [new ImageRun({ type: img.format === 'PNG' ? 'png' : 'jpg', data: img.octets, transformation: { width: l, height: Math.min(h, 800) } })] }));
        } else c.push(para('[Emplacement prévu pour un visuel du projet]', { couleur: GRIS, italique: true }));
        c.push(para(e.legende, { couleur: GRIS, italique: true, taille: 18 }));
      }
    }
  };
  // BANQUE-FICHE-1 : fiche de synthèse du comité en tête (après la couverture), puis saut de page avant le titre du document.
  if (d.fiche) {
    c.push(new Paragraph({ children: [new TextRun({ text: 'MIMMOZA — FICHE COMITÉ', bold: true, size: 18, color: '24577D' })] }));
    c.push(new Paragraph({ text: R(d.fiche.titre), heading: HeadingLevel.HEADING_1, spacing: { after: 120 } }));
    elements(d.fiche.elements);
  }
  c.push(
    // FICHE-DOCUMENT-1 : avec `entetePied`, la marque est dans l'en-tête de chaque page (pas de « MIMMOZA » dans le corps).
    ...(d.entetePied ? [] : [new Paragraph({ pageBreakBefore: !!d.fiche, children: [new TextRun({ text: 'MIMMOZA', bold: true, size: 18, color: '24577D' })] })]),
    new Paragraph({ text: R(d.titre), heading: HeadingLevel.TITLE, spacing: { after: 120 } }),
    para(d.sousTitre, { couleur: GRIS }),
    ...d.bandeau.map((b) => puce(b, NUIT)),
  );
  // BANQUE-FORME-1 : légende de lecture en tête (avant la première section), si fournie.
  if (d.legende) {
    c.push(new Paragraph({ keepNext: true, spacing: { before: 120, after: 40 }, children: [new TextRun({ text: R(d.legende.titre), bold: true, size: 18, color: NUIT })] }));
    c.push(...d.legende.lignes.map((l) => para(l, { couleur: GRIS, taille: 18 })));
  }
  // BANQUE-FICHE-1 : sommaire court (titres, sans numéro de page).
  if (d.sommaire?.length) {
    c.push(new Paragraph({ keepNext: true, spacing: { before: 120, after: 40 }, children: [new TextRun({ text: 'Sommaire', bold: true, size: 18, color: NUIT })] }));
    c.push(...d.sommaire.map((t) => new Paragraph({ spacing: { after: 20 }, indent: { left: 200 }, children: [new TextRun({ text: R(t), size: 18, color: GRIS })] })));
  }
  for (const s of d.sections) {
    c.push(titre(s.titre));
    elements(s.elements);
  }
  c.push(para(d.mention, { couleur: GRIS, italique: true, taille: 18 }));
  return new Document({
    creator: 'Mimmoza', title: d.titre, description: d.sujet,
    styles: { default: { document: { run: { font: 'Aptos' } } } },
    sections: [...(d.couverture ? [sectionCouvertureWord(d.couverture, images.get(ID_IMAGE_COUVERTURE))] : []), {
      properties: { page: { margin: { top: 1100, bottom: 1100, left: 1250, right: 1250 } } },
      ...(d.entetePied ? { headers: { default: new Header({ children: [new Paragraph({ children: [new TextRun({ text: R(d.entetePied), bold: true, size: 16, color: '24577D' })] })] }) } } : {}),
      footers: { default: new Footer({ children: [new Paragraph({ alignment: AlignmentType.RIGHT, children: [new TextRun({ text: `${d.entetePied ?? d.titre} — page `, size: 16, color: GRIS }), new TextRun({ children: [PageNumber.CURRENT], size: 16, color: GRIS })] })] }) },
      children: c,
    }],
  });
}
