// src/spaces/copilot/rendu/export/documentExportPdf.ts
// DOSSIER-BANQUE-1 — Rendu PDF d'un DocumentExport (dossier banque, brochure), généré DANS LE NAVIGATEUR avec la
// mécanique et la charte de l'étude de marché (etudeMarchePdf.ts : jsPDF + jspdf-autotable, police standard via
// textePdf, en-tête « MIMMOZA », sections à filet, pied de page paginé). Visuels : image résolue par l'exporteur, sinon
// cadre pointillé « emplacement prévu » (jamais d'image inventée).
// BANQUE-FORME-1 : tout texte passe par T = Σ écrit en toutes lettres (sansSigma, AVANT le nettoyage de police), puis
// textePdf, puis typographie française (typoRendu : espaces insécables U+00A0 avant % et €, entre chiffres groupés et
// unité) ; largeur de l'espace insécable alignée sur celle de l'espace (métrique Helvetica) ; largeur minimale des
// colonnes « Valeur / Montant » ; légende facultative en tête du document.
import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import { textePdf } from '../../agent/rapport/rapportTexte.ts';
import { sansSigma, typoRendu, type DocumentExport, type Feu, type ImageResolue, type LegendeDocument, type SectionDocument } from './documentExport.ts';
import { ID_IMAGE_COUVERTURE } from './couverture.ts';
import { dessinerCouverturePdf } from './couverturePdf.ts';

type RGB = [number, number, number];
const NUIT: RGB = [35, 52, 81], ENCRE: RGB = [23, 34, 56], GRIS: RGB = [91, 95, 120], TRAIT: RGB = [226, 232, 240];
const ACCENT: RGB = [36, 87, 125], ORANGE: RGB = [180, 83, 9], ORANGE_FOND: RGB = [255, 251, 235], BLEU_FOND: RGB = [239, 246, 255];
// BANQUE-FICHE-1 : couleurs des feux de la fiche comité (favorable, vigilance, neutre).
const VERT: RGB = [21, 128, 61];
export const COULEUR_FEU: Readonly<Record<Feu, RGB>> = { favorable: VERT, vigilance: ORANGE, neutre: GRIS };
/** BANQUE-FICHE-1 : texte du titre de la fiche (repère de page pour les tests de rendu). */
export const MARQUE_FICHE = 'MIMMOZA — FICHE COMITÉ';
const PW = 210, PH = 297, ML = 16, CW = PW - 2 * ML, HAUT = 22, BAS = PH - 16;

/**
 * BANQUE-DECISIONS-1 : la police standard (WinAnsi) n'a pas de signe moins U+2212 ; `textePdf` le ramenait au trait
 * d'union (« Ventes -5 % », « CA HT - coût total »). Il est dessiné par le tiret demi-cadratin (WinAnsi 0x96), seul
 * glyphe de la police standard à la longueur d'un signe moins. Le Word et le classeur gardent le vrai « − ».
 * BANQUE-REPRISE-1 : appliqué au dossier banque seulement (textePdfRecette) ; les autres PDF restent comme sur main.
 */
export const MOINS_PDF = '–';
/** Texte PDF : Σ en toutes lettres AVANT le nettoyage de police (sinon « ( lignes ci-dessus) »), puis typographie. */
export const textePdfDocument = (s: string): string => typoRendu(textePdf(sansSigma(s)));
/** BANQUE-REPRISE-1 : variante « recette » (dossier banque : pluriels accordés, apostrophes typographiques, signe moins). */
export const textePdfRecette = (s: string): string => typoRendu(textePdf(sansSigma(s).replace(/−/g, MOINS_PDF)), true);

/** Colonnes de valeurs (montants, surfaces, taux) : jamais plus étroites que leur plus long nombre + unité. */
export const RE_COLONNE_VALEUR = /^(?:valeur|montant|ca\b|co[uû]t|r[ée]sultat|marge|dur[ée]e|tva|part\b)/i;
export const LARGEUR_MIN_VALEUR = 22;
/** BANQUE-RACCORD-1 : place minimale (mm) sous un titre de section, environ 3 lignes de texte ; sinon saut de page. */
export const LIGNES_MIN_APRES_TITRE = 12;

/**
 * La métrique Helvetica de jsPDF ne connaît pas U+00A0 (largeur par défaut 0,53 em, presque deux espaces) : elle reçoit
 * la largeur de l'espace (0,278 em), ce que dessine la police standard (WinAnsi 0xA0 = espace). Idempotent.
 */
export function alignerLargeurInsecable(doc: jsPDF): void {
  const avant = doc.getFont();
  for (const style of ['normal', 'bold', 'italic', 'bolditalic']) {
    doc.setFont('helvetica', style);
    const w = (doc.internal as unknown as { getFont: () => { metadata?: { Unicode?: { widths?: Record<number, number> } } } }).getFont().metadata?.Unicode?.widths;
    if (w && typeof w[0x20] === 'number') w[0xa0] = w[0x20];
  }
  doc.setFont(avant.fontName, avant.fontStyle);
}

/** BANQUE-RECETTE-1 : hauteur (mm) d'un tableau rendu avec les mêmes réglages sur un brouillon, en haut de page. */
function hauteurTableau(tete: string[][], corps: string[][], options: Record<string, unknown>): number {
  const brouillon = new jsPDF({ unit: 'mm', format: 'a4' });
  alignerLargeurInsecable(brouillon);
  autoTable(brouillon, { startY: HAUT, head: tete, body: corps, ...options, rowPageBreak: 'auto' });
  const pages = brouillon.getNumberOfPages();
  const fin = (brouillon as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY;
  return pages > 1 ? (BAS - HAUT) * pages : fin - HAUT;
}

export function construirePdfDocument(d: DocumentExport, images: ReadonlyMap<string, ImageResolue> = new Map()): jsPDF {
  // BANQUE-REPRISE-1 : rendu BANQUE-RECETTE-1 (typographie, pagination des tableaux, encadrés) pour le dossier banque
  // seulement (`typographieRecette`) ; tout autre document garde le rendu de main.
  const recette = d.typographieRecette === true;
  const T = recette ? textePdfRecette : textePdfDocument;
  const doc = new jsPDF({ unit: 'mm', format: 'a4', compress: true });
  doc.setProperties({ title: T(d.titre), creator: 'Mimmoza', subject: T(d.sujet) });
  alignerLargeurInsecable(doc);
  let y = HAUT;
  // BANQUE-FICHE-1 : rendu compact (fiche de synthèse sur une page) : tableaux, paragraphes et puces plus serrés.
  let compact = false;
  const police = (t: number, s: 'normal' | 'bold' | 'italic' = 'normal', c: RGB = ENCRE) => { doc.setFont('helvetica', s); doc.setFontSize(t); doc.setTextColor(...c); };
  const place = (h: number) => { if (y + h > BAS) { doc.addPage(); y = HAUT; } };
  // BANQUE-RACCORD-1 : un titre de section n'est jamais seul en bas de page. `suite` = hauteur du début du premier élément
  // (au moins ~3 lignes de texte) ; s'il ne tient pas sous le titre, le titre passe avec lui à la page suivante.
  const section = (titre: string, suite = 0) => { place(Math.max(16, 9 + Math.min(Math.max(LIGNES_MIN_APRES_TITRE, suite), BAS - HAUT - 9))); y += 3; doc.setFillColor(...ACCENT); doc.rect(ML, y - 4.2, 1.4, 6, 'F'); police(12.5, 'bold', NUIT); doc.text(T(titre), ML + 4, y); y += 6; };
  const paragraphe = (t: string, taille = 9.5, c: RGB = ENCRE, s: 'normal' | 'italic' | 'bold' = 'normal') => {
    police(taille, s, c);
    for (const l of doc.splitTextToSize(T(t), CW) as string[]) { place(taille * 0.42); doc.text(l, ML, y); y += taille * 0.42; }
    y += compact ? 1.2 : 2;
  };
  const puces = (items: readonly string[], c: RGB = ENCRE) => {
    const taille = compact ? 8.2 : 9, pas = compact ? 3.45 : 3.8;
    for (const it of items) {
      police(taille, 'normal', c);
      const lignes = doc.splitTextToSize(T(it), CW - 5) as string[];
      place(pas * Math.min(lignes.length, 2));
      doc.setFillColor(...ACCENT); doc.circle(ML + 1.2, y - 1.1, 0.7, 'F');
      for (const l of lignes) { place(pas); doc.text(l, ML + 4, y); y += pas; }
      y += compact ? 0.5 : 0.8;
    }
    y += compact ? 0.8 : 1.5;
  };
  const encadre = (lignesBrutes: readonly string[], ton: 'alerte' | 'info') => {
    // BANQUE-RECETTE-1 : la police du texte (9 pt) est posée AVANT le découpage ; sinon les lignes étaient coupées à la
    // taille du texte précédent (titre de 12,5 à 19 pt) et n'occupaient que la moitié du cadre. (Dossier banque seulement.)
    if (recette) police(9, 'normal', ton === 'alerte' ? ORANGE : NUIT);
    const lignes = lignesBrutes.flatMap((a) => doc.splitTextToSize(T(a), CW - 8) as string[]);
    const h = lignes.length * 3.9 + 5;
    place(Math.min(h, BAS - HAUT));
    doc.setFillColor(...(ton === 'alerte' ? ORANGE_FOND : BLEU_FOND)); doc.setDrawColor(...(ton === 'alerte' ? ORANGE : ACCENT)); doc.setLineWidth(0.3);
    doc.roundedRect(ML, y - 3, CW, h, 1.5, 1.5, 'FD');
    police(9, 'normal', ton === 'alerte' ? ORANGE : NUIT);
    let yy = y + 1.2;
    for (const l of lignes) { doc.text(l, ML + 4, yy); yy += 3.9; }
    y += h + 3;
  };
  /** Réglages autotable d'un tableau (mêmes pour le rendu et pour la mesure de sa hauteur). */
  const preparerTableau = (tete: readonly string[], corps: readonly (readonly string[])[], total = false,
    feux?: readonly (Feu | null)[], colonneFeu?: number) => {
    const n = corps.length;
    const taille = compact ? 7.6 : tete.length >= 5 ? 7.6 : 8.3, marge = compact ? 0.8 : 1.8;
    // Colonnes « Valeur / Montant… » : largeur minimale = plus long mot insécable (nombre + unité), bornée.
    const columnStyles: Record<number, { minCellWidth: number }> = {};
    tete.forEach((h, i) => {
      if (!RE_COLONNE_VALEUR.test(h.trim())) return;
      police(taille, 'bold');
      const mots = [h, ...corps.map((l) => l[i] ?? '')].flatMap((t) => T(t).split(/[^\S\u00a0]+/));
      const plusLong = Math.max(0, ...mots.map((m) => doc.getTextWidth(m)));
      columnStyles[i] = { minCellWidth: Math.min(CW * 0.32, Math.max(LARGEUR_MIN_VALEUR, plusLong + 2 * marge + 0.6)) };
    });
    // BANQUE-FICHE-1 : colonne des feux — pastille de couleur à gauche du texte (place réservée) et texte de la couleur du feu.
    const avecFeux = !!feux && typeof colonneFeu === 'number' && colonneFeu >= 0 && colonneFeu < tete.length;
    const styleFeu = avecFeux ? { cellPadding: { top: marge, bottom: marge, right: marge, left: marge + 3 } } : {};
    if (avecFeux) columnStyles[colonneFeu!] = { ...(columnStyles[colonneFeu!] ?? { minCellWidth: 0 }), ...styleFeu } as { minCellWidth: number };
    const tete2 = [tete.map(T)], corps2 = corps.map((l) => l.map(T));
    const options = {
      margin: { left: ML, right: ML, top: HAUT, bottom: PH - BAS },
      columnStyles,
      // BANQUE-RECETTE-1 : une ligne n'est jamais coupée entre deux pages (« Conditions / suspensives » coupée en deux).
      ...(recette ? { rowPageBreak: 'avoid' as const } : {}),
      styles: { font: 'helvetica' as const, fontSize: taille, cellPadding: marge, textColor: ENCRE, lineColor: TRAIT, lineWidth: 0.15, overflow: 'linebreak' as const, valign: 'top' as const },
      headStyles: { fillColor: NUIT, textColor: [255, 255, 255] as RGB, fontStyle: 'bold' as const },
      alternateRowStyles: { fillColor: [246, 245, 255] as RGB },
      didParseCell: (c: { section: string; row: { index: number }; column: { index: number }; cell: { styles: { fontStyle: string; fillColor: unknown; textColor: unknown } } }) => {
        if (total && c.section === 'body' && c.row.index === n - 1) { c.cell.styles.fontStyle = 'bold'; c.cell.styles.fillColor = [232, 238, 246]; }
        const f = avecFeux && c.section === 'body' && c.column.index === colonneFeu ? feux![c.row.index] : null;
        if (f) { c.cell.styles.textColor = COULEUR_FEU[f]; c.cell.styles.fontStyle = 'bold'; }
      },
    };
    return { tete2, corps2, options, avecFeux, taille, marge };
  };
  /**
   * BANQUE-RECETTE-1 : place à réserver avant un tableau, mesurée sur un brouillon (mêmes réglages). Un petit tableau
   * (≤ 40 % de la page) est gardé entier : il ne commence jamais en bas de page pour finir à la suivante ; un grand
   * tableau commence avec au moins son titre, son en-tête et sa première ligne (jamais d'en-tête seul en bas de page).
   */
  const placeTableau = (titre: string | undefined, prep: ReturnType<typeof preparerTableau>): number => {
    const hTitre = titre ? 5 : 0;
    const h = hauteurTableau(prep.tete2, prep.corps2, prep.options);
    if (h <= (BAS - HAUT) * 0.4) return hTitre + h;
    return hTitre + (prep.corps2.length > 1 ? hauteurTableau(prep.tete2, prep.corps2.slice(0, 1), prep.options) : h);
  };
  const tableau = (titre: string | undefined, tete: readonly string[], corps: readonly (readonly string[])[], total = false,
    feux?: readonly (Feu | null)[], colonneFeu?: number) => {
    const prep = preparerTableau(tete, corps, total, feux, colonneFeu);
    const { tete2, corps2, options, avecFeux, taille, marge } = prep;
    if (recette && !compact) { const besoin = placeTableau(titre, prep); if (y + besoin > BAS) place(BAS - HAUT); }
    if (titre) { place(compact ? 11 : 12); if (compact) y += 1.8; police(compact ? 9 : 10, 'bold', NUIT); doc.text(T(titre), ML, y); y += compact ? 3.2 : 4; }
    autoTable(doc, {
      startY: y, head: tete2, body: corps2,
      ...(options as Record<string, unknown>),
      didDrawCell: (c) => {
        const f = avecFeux && c.section === 'body' && c.column.index === colonneFeu ? feux![c.row.index] : null;
        if (f) { doc.setFillColor(...COULEUR_FEU[f]); doc.circle(c.cell.x + marge + 1.3, c.cell.y + marge + taille * 0.18, 1.1, 'F'); }
      },
    });
    y = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + (compact ? 3.2 : 5);
  };
  const visuel = (id: string, legende: string) => {
    const img = images.get(id);
    const largeur = CW;
    const hauteur = img ? Math.min(150, (largeur * img.hauteur) / Math.max(1, img.largeur)) : 70;
    const l = img && hauteur === 150 ? (150 * img.largeur) / Math.max(1, img.hauteur) : largeur;
    place(hauteur + 9);
    if (img) {
      try { doc.addImage(img.dataUrl, img.format, ML + (CW - l) / 2, y, l, hauteur); }
      catch { doc.setDrawColor(...GRIS); doc.rect(ML, y, CW, hauteur); }
    } else {
      doc.setDrawColor(...GRIS); doc.setLineWidth(0.3); doc.setLineDashPattern([1.5, 1.5], 0); doc.rect(ML, y, CW, hauteur); doc.setLineDashPattern([], 0);
      police(10, 'italic', GRIS); doc.text(T('Emplacement prévu pour un visuel du projet'), ML + CW / 2, y + hauteur / 2, { align: 'center' });
    }
    y += hauteur + 4;
    police(8.5, 'italic', GRIS);
    for (const li of doc.splitTextToSize(T(legende), CW) as string[]) { doc.text(li, ML, y); y += 3.6; }
    y += 3;
  };

  // BANQUE-FORME-1 : légende de lecture (marques et sources courtes), en tête, avant la première section.
  function legende(l: LegendeDocument) {
    police(8.5, 'bold', NUIT);
    place(5 + 3.6 * l.lignes.length);
    doc.text(T(l.titre), ML, y); y += 4;
    police(8.5, 'normal', GRIS);
    for (const li of l.lignes) for (const x of doc.splitTextToSize(T(li), CW) as string[]) { place(3.6); doc.text(x, ML, y); y += 3.6; }
    y += 3;
  }

  /** Éléments d'une section, rendus avec les mêmes règles (fiche comprise). */
  const elements = (s: SectionDocument) => {
    for (const e of s.elements) {
      if (e.type === 'paragraphe') paragraphe(e.texte, e.ton === 'discret' ? (compact ? 7.6 : 8.5) : (compact ? 8.6 : 9.5), e.ton === 'discret' || e.ton === 'italique' ? GRIS : ENCRE, e.ton === 'italique' ? 'italic' : e.ton === 'fort' ? 'bold' : 'normal');
      else if (e.type === 'puces') puces(e.items, e.discret ? GRIS : ENCRE);
      else if (e.type === 'tableau') tableau(e.titre, e.tete, e.lignes, e.derniereLigneTotal, e.feux, e.colonneFeu);
      else if (e.type === 'encadre') encadre(e.lignes, e.ton);
      else visuel(e.id, e.legende);
    }
  };

  // COUVERTURE-1 : page de couverture (dossier de financement), puis le corps commence page 2.
  if (d.couverture) { dessinerCouverturePdf(doc, d.couverture, images.get(ID_IMAGE_COUVERTURE)); doc.addPage(); }

  // BANQUE-FICHE-1 : fiche de synthèse du comité, seule sur sa page (après la couverture, avant le titre et la section 1).
  if (d.fiche) {
    police(8, 'bold', ACCENT); doc.text(T(MARQUE_FICHE), ML, 12);
    police(15, 'bold', NUIT);
    for (const l of doc.splitTextToSize(T(d.fiche.titre), CW) as string[]) { doc.text(l, ML, y); y += 6.5; }
    compact = true;
    elements(d.fiche);
    compact = false;
    doc.addPage(); y = HAUT;
  }

  // En-tête (FICHE-DOCUMENT-1 : remplacé par le bandeau `entetePied`, dessiné sur chaque page à la fin).
  police(8, 'bold', ACCENT); if (!d.entetePied) doc.text('MIMMOZA', ML, 12);
  police(19, 'bold', NUIT);
  for (const l of doc.splitTextToSize(T(d.titre), CW) as string[]) { doc.text(l, ML, y + 2); y += 8; }
  police(9.5, 'normal', GRIS);
  for (const l of doc.splitTextToSize(T(d.sousTitre), CW) as string[]) { doc.text(l, ML, y); y += 4.5; }
  y += 3;
  if (d.bandeau.length) encadre(d.bandeau, 'info');
  if (d.legende) legende(d.legende);
  // BANQUE-FICHE-1 : sommaire court (titres, sans numéro de page : le rendu ne les connaît pas avant la fin).
  if (d.sommaire?.length) {
    police(8.5, 'bold', NUIT);
    place(5 + 3.6 * Math.min(4, d.sommaire.length));
    doc.text(T('Sommaire'), ML, y); y += 4;
    police(8.5, 'normal', GRIS);
    for (const t of d.sommaire) for (const x of doc.splitTextToSize(T(t), CW - 4) as string[]) { place(3.6); doc.text(x, ML + 2, y); y += 3.6; }
    y += 3;
  }

  /** Hauteur (mm) du début d'un élément, telle que ses propres règles de saut de page la demandent. */
  const debutElement = (e: DocumentExport['sections'][number]['elements'][number] | undefined): number => {
    if (!e) return 0;
    if (e.type === 'paragraphe') { const t = e.ton === 'discret' ? 8.5 : 9.5; police(t); return Math.min(3, (doc.splitTextToSize(T(e.texte), CW) as string[]).length) * t * 0.42; }
    if (e.type === 'puces') { police(9); return e.items.length ? 3.8 * Math.min(2, (doc.splitTextToSize(T(e.items[0]), CW - 5) as string[]).length) : 0; }
    if (e.type === 'encadre') { police(9); return e.lignes.flatMap((a) => doc.splitTextToSize(T(a), CW - 8) as string[]).length * 3.9 + 5; }
    // BANQUE-RECETTE-1 : même mesure que le rendu du tableau (petit tableau entier, sinon titre + en-tête + 1re ligne).
    if (e.type === 'tableau') return recette ? placeTableau(e.titre, preparerTableau(e.tete, e.lignes, e.derniereLigneTotal, e.feux, e.colonneFeu)) + 6 : (e.titre ? 12 : 0) + 16;
    return 0; // visuel : il gère sa propre place
  };
  for (const s of d.sections) {
    section(s.titre, debutElement(s.elements[0]));
    elements(s);
  }
  paragraphe(d.mention, 8.5, GRIS, 'italic');

  const total = doc.getNumberOfPages();
  for (let p = d.couverture ? 2 : 1; p <= total; p++) {
    doc.setPage(p);
    if (d.entetePied) { police(8, 'bold', ACCENT); doc.text(T(d.entetePied).slice(0, 110), ML, 12); }
    police(7.5, 'normal', GRIS);
    doc.text(T(d.entetePied ?? d.titre).slice(0, 90), ML, PH - 8);
    doc.text(`${p} / ${total}`, PW - ML, PH - 8, { align: 'right' });
  }
  return doc;
}
