// src/spaces/copilot/rendu/export/etudeMarchePdf.ts
// MARCHE-1 — Étude de marché en PDF (jsPDF + jspdf-autotable, déjà utilisés par le rapport de mission), générée dans le
// navigateur depuis le bloc du chat. Carte : tracé vectoriel (ventes positionnées autour du centre, cercle du rayon,
// échelle) — aucune tuile ni image tierce. Le texte passe par textePdf (police standard).
import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import { textePdf as T } from '../../agent/rapport/rapportTexte.ts';
import { grouper, type DocumentEtudeMarche } from './etudeMarcheDocument.ts';

type RGB = [number, number, number];
const NUIT: RGB = [35, 52, 81], ENCRE: RGB = [23, 34, 56], GRIS: RGB = [91, 95, 120], TRAIT: RGB = [226, 232, 240];
const ACCENT: RGB = [36, 87, 125], NEUF: RGB = [180, 83, 9], ORANGE_FOND: RGB = [255, 251, 235];
const PW = 210, PH = 297, ML = 16, CW = PW - 2 * ML, HAUT = 22, BAS = PH - 16;

export function construirePdfEtudeMarche(d: DocumentEtudeMarche): jsPDF {
  const doc = new jsPDF({ unit: 'mm', format: 'a4', compress: true });
  doc.setProperties({ title: T(d.titre), creator: 'Mimmoza', subject: 'Étude de marché' });
  let y = HAUT;
  const police = (t: number, s: 'normal' | 'bold' | 'italic' = 'normal', c: RGB = ENCRE) => { doc.setFont('helvetica', s); doc.setFontSize(t); doc.setTextColor(...c); };
  const nouvellePage = () => { doc.addPage(); y = HAUT; };
  const place = (h: number) => { if (y + h > BAS) nouvellePage(); };
  const section = (titre: string) => { place(14); y += 3; doc.setFillColor(...ACCENT); doc.rect(ML, y - 4.2, 1.4, 6, 'F'); police(12.5, 'bold', NUIT); doc.text(T(titre), ML + 4, y); y += 6; };
  const paragraphe = (t: string, taille = 9.5, c: RGB = ENCRE, s: 'normal' | 'italic' = 'normal') => {
    police(taille, s, c);
    for (const l of doc.splitTextToSize(T(t), CW) as string[]) { place(taille * 0.42); doc.text(l, ML, y); y += taille * 0.42; }
    y += 2;
  };
  const puces = (items: readonly string[], c: RGB = ENCRE) => {
    for (const it of items) {
      police(9, 'normal', c);
      const lignes = doc.splitTextToSize(T(it), CW - 5) as string[];
      place(3.8 * Math.min(lignes.length, 2));
      doc.setFillColor(...ACCENT); doc.circle(ML + 1.2, y - 1.1, 0.7, 'F');
      for (const l of lignes) { place(3.8); doc.text(l, ML + 4, y); y += 3.8; }
      y += 0.8;
    }
    y += 1.5;
  };
  const tableau = (tete: readonly string[], corps: readonly (readonly string[])[], taille = 8.3) => {
    autoTable(doc, {
      startY: y, head: [tete.map(T)], body: corps.map((l) => l.map(T)),
      margin: { left: ML, right: ML, top: HAUT, bottom: PH - BAS },
      styles: { font: 'helvetica', fontSize: taille, cellPadding: 1.8, textColor: ENCRE, lineColor: TRAIT, lineWidth: 0.15, overflow: 'linebreak', valign: 'top' },
      headStyles: { fillColor: NUIT, textColor: [255, 255, 255], fontStyle: 'bold' },
      alternateRowStyles: { fillColor: [246, 245, 255] },
    });
    y = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 5;
  };

  // En-tête
  police(8, 'bold', ACCENT); doc.text('MIMMOZA', ML, 12);
  police(19, 'bold', NUIT);
  for (const l of doc.splitTextToSize(T(d.titre), CW) as string[]) { doc.text(l, ML, y + 2); y += 8; }
  police(9.5, 'normal', GRIS); doc.text(T(d.sousTitre), ML, y); y += 5;
  if (d.perimetre) { doc.text(T(`Périmètre : ${d.perimetre}`), ML, y); y += 5; }
  // MARCHE-UI-1 : type comparé au projet et périmètre utilisé par segment (absent : rien).
  for (const l of (d.selection ?? []).flatMap((s) => doc.splitTextToSize(T(s), CW) as string[])) { doc.text(l, ML, y); y += 4.6; }
  doc.text(T(d.confiance), ML, y); y += 7;

  if (d.avertissements.length) {
    const lignes = d.avertissements.flatMap((a) => doc.splitTextToSize(T(a), CW - 8) as string[]);
    const h = lignes.length * 3.9 + 5;
    place(h);
    doc.setFillColor(...ORANGE_FOND); doc.setDrawColor(...NEUF); doc.setLineWidth(0.3); doc.roundedRect(ML, y - 3, CW, h, 1.5, 1.5, 'FD');
    police(9, 'normal', NEUF);
    let yy = y + 1.2;
    for (const l of lignes) { doc.text(l, ML + 4, yy); yy += 3.9; }
    y += h + 3;
  }
  if (d.synthese) { section('Synthèse'); paragraphe(d.synthese, 10); }
  section('Indicateurs clés');
  tableau(['Indicateur', 'Valeur', 'Source et date'], d.indicateurs.map((i) => [i.libelle, i.valeur, i.source]));
  section('Neuf et ancien');
  tableau(d.segments.tete, d.segments.lignes, 8);
  if (d.typologies) { section('Répartition des typologies'); tableau(d.typologies.tete, d.typologies.lignes); }
  if (d.serie) { section('Évolution annuelle de l’ancien'); tableau(d.serie.tete, d.serie.lignes); }

  if (d.carte) {
    section('Carte des ventes');
    const taille = Math.min(CW, 120);
    place(taille + 10);
    const x0 = ML + (CW - taille) / 2, y0 = y, cx = x0 + taille / 2, cy = y0 + taille / 2;
    const k = (taille / 2) / d.carte.etendueM;
    doc.setDrawColor(...TRAIT); doc.setLineWidth(0.2); doc.rect(x0, y0, taille, taille);
    if (d.carte.rayonM) { doc.setDrawColor(...ACCENT); doc.setLineDashPattern([1.2, 1.2], 0); doc.circle(cx, cy, d.carte.rayonM * k, 'S'); doc.setLineDashPattern([], 0); }
    for (const p of d.carte.points) {
      doc.setFillColor(...(p.segment === 'neuf' ? NEUF : ACCENT));
      doc.circle(cx + p.x * k, cy - p.y * k, 0.9, 'F');
    }
    doc.setDrawColor(...ENCRE); doc.setLineWidth(0.4); doc.line(cx - 2, cy, cx + 2, cy); doc.line(cx, cy - 2, cx, cy + 2);
    // Échelle : un segment rond (100 m, 200 m, 500 m, 1 km…) d'au plus un quart de la largeur.
    const pas = [50, 100, 200, 500, 1000, 2000, 5000, 10000, 20000].filter((m) => m * k <= taille / 4).pop() ?? 50;
    doc.setLineWidth(0.6); doc.line(x0 + 4, y0 + taille - 4, x0 + 4 + pas * k, y0 + taille - 4);
    police(7.5, 'normal', GRIS); doc.text(pas >= 1000 ? `${pas / 1000} km` : `${pas} m`, x0 + 4, y0 + taille - 6);
    doc.text('N ^', x0 + taille - 8, y0 + 5);
    y = y0 + taille + 4;
    police(8, 'normal', GRIS);
    doc.setFillColor(...ACCENT); doc.circle(ML + 1, y - 1, 0.9, 'F'); doc.text('Ancien', ML + 3, y);
    doc.setFillColor(...NEUF); doc.circle(ML + 21, y - 1, 0.9, 'F'); doc.text('Neuf (VEFA)', ML + 23, y);
    doc.text(T(`+ centre de l’analyse${d.carte.rayonM ? ` · cercle : rayon de ${grouper(d.carte.rayonM)} m` : ''} · ${d.carte.points.length} vente(s) géolocalisée(s)`), ML + 48, y);
    y += 7;
  }
  if (d.comparables) { section('Ventes comparables'); tableau(d.comparables.tete, d.comparables.lignes, 7.6); }
  if (d.manques.length) { section('Données manquantes'); puces(d.manques); }
  section('Sources'); puces(d.sources);
  section('Méthode'); puces(d.methode, GRIS);
  paragraphe(d.mention, 8.5, GRIS, 'italic');

  const total = doc.getNumberOfPages();
  for (let p = 1; p <= total; p++) {
    doc.setPage(p);
    police(7.5, 'normal', GRIS);
    doc.text(T(d.titre).slice(0, 90), ML, PH - 8);
    doc.text(`${p} / ${total}`, PW - ML, PH - 8, { align: 'right' });
  }
  return doc;
}
