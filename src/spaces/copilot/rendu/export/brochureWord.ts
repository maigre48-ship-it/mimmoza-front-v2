// src/spaces/copilot/rendu/export/brochureWord.ts
// BROCHURE-2 — Rendu Word (docx, déjà utilisé par l'étude de marché et le dossier banque) de la brochure commerciale :
// même modèle et même ordre que le PDF (brochurePdf.ts). Couverture (rendu du projet, sinon bloc typographique violet,
// sans image), chiffres clés en encadrés, typologies en cartes, situation, prestations, galerie légendée, contact,
// mentions légales. Une rubrique sans donnée n'est pas écrite.
import {
  AlignmentType, BorderStyle, Document, Footer, Header, ImageRun, PageNumber, Paragraph, ShadingType, Table, TableCell,
  TableLayoutType, TableRow, TextRun, VerticalAlign, WidthType, type IBorderOptions,
} from 'docx';
import type { ImageResolue } from './documentExport.ts';
import type { ModeleBrochure, VisuelBrochure } from './brochure.ts';

const LARGEUR = 9638; // 17 cm en twips (A4, marges de 2 cm)
const VIOLET = '6D5DFC', VIOLET_FONCE = '5B4BD6', NUIT = '1E1B4B', ENCRE = '0F172A', GRIS = '5B5F78', TRAIT = 'E2E8F0', FOND = 'F4F2FF', LAVANDE = 'C7C0FF', BLANC = 'FFFFFF';
const AUCUN: IBorderOptions = { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' };
const SANS_BORDS = { top: AUCUN, bottom: AUCUN, left: AUCUN, right: AUCUN, insideHorizontal: AUCUN, insideVertical: AUCUN };

const run = (text: string, o: { taille?: number; couleur?: string; gras?: boolean; italique?: boolean; espacement?: number; police?: string } = {}) =>
  new TextRun({ text, size: o.taille ?? 21, color: o.couleur ?? ENCRE, bold: o.gras, italics: o.italique, characterSpacing: o.espacement, font: o.police });
const para = (enfants: TextRun[], o: { apres?: number; avant?: number; alignement?: (typeof AlignmentType)[keyof typeof AlignmentType]; garde?: boolean; saut?: boolean } = {}) =>
  new Paragraph({ children: enfants, spacing: { before: o.avant ?? 0, after: o.apres ?? 120, line: 300 }, alignment: o.alignement, keepNext: o.garde, pageBreakBefore: o.saut });

function entete(surTitre: string, titre: string, saut = false): Paragraph[] {
  return [
    para([run(surTitre.toUpperCase(), { taille: 16, couleur: VIOLET, gras: true, espacement: 40 })], { avant: saut ? 0 : 240, apres: 60, garde: true, saut }),
    para([run(titre, { taille: 40, couleur: NUIT, gras: true })], { apres: 60, garde: true }),
    new Paragraph({ keepNext: true, spacing: { after: 240 }, indent: { right: LARGEUR - 900 }, border: { bottom: { style: BorderStyle.SINGLE, size: 18, color: VIOLET, space: 1 } }, children: [] }),
  ];
}

const cellule = (enfants: Paragraph[], o: { fond?: string; largeur: number; bords?: Partial<Record<'top' | 'bottom' | 'left' | 'right', IBorderOptions>>; marges?: number }) => new TableCell({
  width: { size: o.largeur, type: WidthType.DXA }, children: enfants, verticalAlign: VerticalAlign.TOP,
  shading: o.fond ? { type: ShadingType.CLEAR, color: 'auto', fill: o.fond } : undefined,
  margins: { top: o.marges ?? 120, bottom: o.marges ?? 120, left: 160, right: 160 },
  borders: { top: AUCUN, bottom: AUCUN, left: AUCUN, right: AUCUN, ...(o.bords ?? {}) },
});
const tableau = (rangees: TableRow[], colonnes: number[]) => new Table({ width: { size: LARGEUR, type: WidthType.DXA }, columnWidths: colonnes, layout: TableLayoutType.FIXED, borders: SANS_BORDS, rows: rangees });

function imageRun(img: ImageResolue | undefined, largeurPx: number, hauteurMaxPx: number): ImageRun | null {
  if (!img?.octets) return null;
  let l = largeurPx, h = Math.round((largeurPx * img.hauteur) / Math.max(1, img.largeur));
  if (h > hauteurMaxPx) { h = hauteurMaxPx; l = Math.round((h * img.largeur) / Math.max(1, img.hauteur)); }
  return new ImageRun({ type: img.format === 'PNG' ? 'png' : 'jpg', data: img.octets, transformation: { width: l, height: h } });
}
const legende = (v: VisuelBrochure) => [
  para([run(v.legende, { taille: 17, couleur: NUIT, gras: true })], { avant: 60, apres: 0 }),
  para([run(v.mention, { taille: 15, couleur: v.nature === 'rendu_fidele' ? VIOLET_FONCE : GRIS, italique: true })], { apres: 200 }),
];

export function construireWordBrochure(m: ModeleBrochure, images: ReadonlyMap<string, ImageResolue> = new Map()): Document {
  // ── Couverture ──
  const couverture: (Paragraph | Table)[] = [];
  const imgCouv = m.couverture ? imageRun(images.get(m.couverture.id), 643, 620) : null;
  if (imgCouv) couverture.push(new Paragraph({ alignment: AlignmentType.CENTER, spacing: { after: 0 }, children: [imgCouv] }));
  const blocTitre = [
    para([run(m.surTitre.toUpperCase(), { taille: 17, couleur: LAVANDE, gras: true, espacement: 40 })], { avant: imgCouv ? 200 : 2600, apres: 200 }),
    para([run(m.nom, { taille: imgCouv ? 56 : 68, couleur: BLANC, gras: true })], { apres: 160 }),
    para([run(m.accroche, { taille: 28, couleur: 'E2E0FF', italique: true, police: 'Georgia' })], { apres: imgCouv ? 240 : 2400 }),
    para([run(imgCouv && m.couverture ? `Visuel de couverture : ${m.couverture.legende.replace(/\.$/, '')} — rendu du projet. Document non contractuel.` : 'Document non contractuel.', { taille: 14, couleur: LAVANDE })], { apres: 80 }),
  ];
  couverture.push(tableau([new TableRow({ children: [cellule(blocTitre, { fond: imgCouv ? NUIT : VIOLET_FONCE, largeur: LARGEUR, marges: 300, bords: { top: { style: BorderStyle.SINGLE, size: 24, color: VIOLET } } })] })], [LARGEUR]));

  // ── Pages intérieures ──
  const c: (Paragraph | Table)[] = [];
  c.push(...entete('Le programme', m.nom));
  if (m.chiffresCles.length) {
    const n = m.chiffresCles.length, w = Math.floor(LARGEUR / n);
    c.push(tableau([new TableRow({ children: m.chiffresCles.map((k) => cellule([
      para([run(k.valeur, { taille: k.valeur.length > 10 ? 24 : 34, couleur: VIOLET_FONCE, gras: true })], { apres: 40 }),
      para([run(k.libelle, { taille: 16, couleur: GRIS })], { apres: 0 }),
    ], { fond: FOND, largeur: w, bords: { left: { style: BorderStyle.SINGLE, size: 18, color: VIOLET }, right: { style: BorderStyle.SINGLE, size: 36, color: BLANC } } })) })], m.chiffresCles.map(() => w)));
    c.push(para([], { apres: 160 }));
  }
  for (const p of m.programme) c.push(para([run(p, { taille: 22 })], { apres: 140 }));

  if (m.typologies.length || m.prixMoyen) {
    c.push(...entete('Typologies', 'Les logements'));
    const col = 3, w = Math.floor(LARGEUR / col), blanc = { style: BorderStyle.SINGLE, size: 48, color: BLANC };
    for (let i = 0; i < m.typologies.length; i += col) {
      const r = m.typologies.slice(i, i + col);
      const vide = Array.from({ length: col - r.length }, () => null);
      c.push(tableau([
        new TableRow({ cantSplit: true, children: [...r, ...vide].map((t) => cellule(t ? [para([run(t.code, { taille: 30, couleur: BLANC, gras: true })], { apres: 0 })] : [para([])], { fond: t ? VIOLET_FONCE : undefined, largeur: w, bords: { left: blanc, right: blanc } })) }),
        new TableRow({ cantSplit: true, children: [...r, ...vide].map((t) => cellule(t ? [
          ...t.lignes.map((l) => para([run(l, { taille: 19 })], { apres: 40 })),
          ...(t.prix ? [para([run(t.prix, { taille: 21, couleur: VIOLET_FONCE, gras: true })], { avant: 60, apres: 0 })] : []),
        ] : [para([])], { fond: t ? FOND : undefined, largeur: w, bords: { left: blanc, right: blanc, bottom: blanc } })) }),
      ], Array.from({ length: col }, () => w)));
    }
    if (m.prixMoyen) {
      c.push(para([], { apres: 80 }));
      c.push(tableau([new TableRow({ children: [cellule([para([run(m.prixMoyen, { taille: 20 })], { apres: 0 })], { fond: FOND, largeur: LARGEUR, bords: { left: { style: BorderStyle.SINGLE, size: 18, color: VIOLET } } })] })], [LARGEUR]));
    }
  }

  if (m.situation.length || m.equipements.length) {
    c.push(...entete('Situation', m.commune ? `Vivre à ${m.commune}` : 'Situation'));
    if (m.situation.length) c.push(tableau(m.situation.map((l) => new TableRow({ children: [
      cellule([para([run(l.libelle.toUpperCase(), { taille: 15, couleur: VIOLET, gras: true, espacement: 30 })], { apres: 0 })], { largeur: 2000, marges: 60 }),
      cellule([para([run(l.valeur, { taille: 21 })], { apres: 0 })], { largeur: LARGEUR - 2000, marges: 60 }),
    ] })), [2000, LARGEUR - 2000]));
    if (m.equipements.length) {
      c.push(para([run('À proximité', { taille: 24, couleur: NUIT, gras: true })], { avant: 240, apres: 100, garde: true }));
      const w = Math.floor(LARGEUR / 2), trait = { style: BorderStyle.SINGLE, size: 4, color: TRAIT };
      const rangees: TableRow[] = [];
      for (let i = 0; i < m.equipements.length; i += 2) {
        const p = m.equipements.slice(i, i + 2);
        rangees.push(new TableRow({ cantSplit: true, children: [0, 1].map((j) => cellule(p[j] ? [
          para([run(p[j].libelle, { taille: 19, couleur: NUIT, gras: true })], { apres: 20 }),
          para([run(p[j].valeur, { taille: 19, couleur: GRIS })], { apres: 0 }),
        ] : [para([])], { largeur: w, marges: 80, bords: { bottom: trait } })) }));
      }
      c.push(tableau(rangees, [w, w]));
      if (m.sourceEquipements) c.push(para([run(m.sourceEquipements, { taille: 15, couleur: GRIS, italique: true })], { avant: 80 }));
    }
  }

  if (m.prestations.length) {
    c.push(...entete('Prestations', 'Les prestations'));
    for (const p of m.prestations) c.push(new Paragraph({ bullet: { level: 0 }, spacing: { after: 80 }, children: [run(p, { taille: 21 })] }));
  }

  const galerie = m.galerie.filter((v) => images.get(v.id)?.octets);
  if (galerie.length) {
    c.push(...entete('Galerie', galerie.every((v) => v.nature === 'inspiration_ia') ? 'Ambiances' : 'Visuels', true));
    const [premier, ...autres] = galerie;
    c.push(new Paragraph({ alignment: AlignmentType.CENTER, spacing: { after: 0 }, children: [imageRun(images.get(premier.id), 643, 420)!] }), ...legende(premier));
    for (let i = 0; i < autres.length; i += 2) {
      const p = autres.slice(i, i + 2);
      if (p.length === 1) { c.push(new Paragraph({ alignment: AlignmentType.CENTER, spacing: { after: 0 }, children: [imageRun(images.get(p[0].id), 643, 360)!] }), ...legende(p[0])); break; }
      const w = Math.floor(LARGEUR / 2);
      c.push(tableau([new TableRow({ cantSplit: true, children: p.map((v) => cellule([new Paragraph({ children: [imageRun(images.get(v.id), 305, 230)!] }), ...legende(v)], { largeur: w, marges: 40 })) })], [w, w]));
    }
  }

  if (m.contact.length) {
    c.push(...entete('Contact', 'Information et vente', true));
    c.push(tableau([new TableRow({ children: [cellule(m.contact.map((l, i) => para([run(l, { taille: i === 0 ? 26 : 21, couleur: BLANC, gras: i === 0 })], { apres: 60 })), { fond: NUIT, largeur: LARGEUR, marges: 240, bords: { left: { style: BorderStyle.SINGLE, size: 24, color: VIOLET } } })] })], [LARGEUR]));
  }
  c.push(para([run('MENTIONS LÉGALES', { taille: 16, couleur: VIOLET, gras: true, espacement: 40 })], { avant: m.contact.length ? 480 : 0, apres: 120, saut: !m.contact.length }));
  for (const l of m.mentions) c.push(new Paragraph({ bullet: { level: 0 }, spacing: { after: 60 }, children: [run(l, { taille: 16, couleur: GRIS })] }));
  c.push(para([run(m.colophon, { taille: 16, couleur: GRIS, italique: true })], { avant: 200 }));

  const marges = { top: 1134, bottom: 1134, left: 1134, right: 1134 };
  return new Document({
    creator: 'Mimmoza', title: m.nom, description: 'Brochure commerciale',
    styles: { default: { document: { run: { font: 'Aptos' } } } },
    sections: [
      { properties: { page: { margin: marges } }, children: couverture },
      {
        properties: { page: { margin: marges } },
        headers: { default: new Header({ children: [para([run(m.nom.toUpperCase(), { taille: 14, couleur: VIOLET, gras: true, espacement: 30 })], { apres: 0 })] }) },
        footers: { default: new Footer({ children: [new Paragraph({ children: [run(`${m.piedDePage} — page `, { taille: 14, couleur: GRIS }), new TextRun({ children: [PageNumber.CURRENT], size: 14, color: GRIS })] })] }) },
        children: c,
      },
    ],
  });
}
