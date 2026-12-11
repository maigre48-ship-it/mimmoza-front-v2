// src/spaces/copilot/rendu/export/brochurePdf.ts
// BROCHURE-2 — Rendu PDF (A4 portrait) d'une brochure commerciale de promoteur, généré DANS LE NAVIGATEUR avec jsPDF
// (déjà utilisé par l'étude de marché et le dossier banque ; aucune nouvelle dépendance). Mise en page : couverture
// (rendu du projet en grand, sinon couverture typographique aux couleurs de Mimmoza, sans image), pages intérieures
// aérées (sur-titre, titre, filet violet), chiffres clés en encadrés, typologies en cartes, situation, prestations,
// galerie légendée (nature de chaque image), contact et mentions légales. Une rubrique sans donnée n'est pas imprimée.
// Police standard du PDF : textes passés par textePdf (aucun caractère hors police, espaces insécables conservés).
import { GState, jsPDF } from 'jspdf';
import { textePdf } from '../../agent/rapport/rapportTexte.ts';
import type { ImageResolue } from './documentExport.ts';
import type { ModeleBrochure, VisuelBrochure } from './brochure.ts';

type RGB = [number, number, number];
// Charte du site (CopilotMessage.css, MimmozIA*) : violet #6d5dfc, #5b4bd6, indigo #4338ca, encre #0f172a.
const VIOLET: RGB = [109, 93, 252], VIOLET_FONCE: RGB = [91, 75, 214], INDIGO: RGB = [67, 56, 202], NUIT: RGB = [30, 27, 75];
const ENCRE: RGB = [15, 23, 42], GRIS: RGB = [91, 95, 120], TRAIT: RGB = [226, 232, 240], FOND: RGB = [244, 242, 255], LAVANDE: RGB = [199, 192, 255];
const BLANC: RGB = [255, 255, 255];
const PW = 210, PH = 297, M = 18, CW = PW - 2 * M, HAUT = 26, BAS = PH - 20;

/** Texte pour la police standard : textePdf, en GARDANT les espaces insécables (U+00A0, jeu WinAnsi). */
// eslint-disable-next-line no-control-regex -- sentinelle U+0007 volontaire, remplacée juste après
export const textePdfBrochure = (s: string): string => textePdf(s.replace(/[\u00a0\u202f]/g, '\u0007')).replace(/\u0007/g, '\u00a0');
const T = textePdfBrochure;

export function construirePdfBrochure(m: ModeleBrochure, images: ReadonlyMap<string, ImageResolue> = new Map()): jsPDF {
  const doc = new jsPDF({ unit: 'mm', format: 'a4', compress: true });
  doc.setProperties({ title: T(m.nom), creator: 'Mimmoza', subject: 'Brochure commerciale' });
  let y = HAUT;
  const police = (t: number, s: 'normal' | 'bold' | 'italic' | 'bolditalic' = 'normal', c: RGB = ENCRE, famille: 'helvetica' | 'times' = 'helvetica') => { doc.setFont(famille, s); doc.setFontSize(t); doc.setTextColor(...c); };
  const lignes = (t: string, l: number): string[] => doc.splitTextToSize(T(t), l) as string[];
  const nouvellePage = () => { doc.addPage(); y = HAUT; };
  const place = (h: number) => { if (y + h > BAS) nouvellePage(); };
  const opacite = (o: number) => doc.setGState(new GState({ opacity: o }));

  const image = (v: VisuelBrochure, x: number, yy: number, w: number, h: number): boolean => {
    const img = images.get(v.id);
    if (!img) return false;
    const r = img.largeur / Math.max(1, img.hauteur), rb = w / h;
    const iw = r > rb ? h * r : w, ih = r > rb ? h : w / r;
    try {
      doc.saveGraphicsState();
      doc.rect(x, yy, w, h, null); doc.clip(); doc.discardPath();
      doc.addImage(img.dataUrl, img.format, x + (w - iw) / 2, yy + (h - ih) / 2, iw, ih, `img-${v.id}`);
      doc.restoreGraphicsState();
      return true;
    } catch { doc.restoreGraphicsState(); return false; }
  };

  const entete = (surTitre: string, titre: string) => {
    place(34);
    police(8, 'bold', VIOLET); doc.text(T(surTitre.toUpperCase()), M, y, { charSpace: 0.9 }); y += 8.5;
    police(21, 'bold', NUIT);
    for (const l of lignes(titre, CW)) { doc.text(l, M, y); y += 8.6; }
    doc.setFillColor(...VIOLET); doc.rect(M, y - 3.4, 16, 1.1, 'F'); y += 7;
  };
  const paragraphe = (t: string, o: { taille?: number; c?: RGB; style?: 'normal' | 'italic' | 'bold'; largeur?: number; x?: number; interligne?: number } = {}) => {
    const taille = o.taille ?? 10.5, il = o.interligne ?? taille * 0.5;
    police(taille, o.style ?? 'normal', o.c ?? ENCRE);
    for (const l of lignes(t, o.largeur ?? CW)) { place(il); doc.text(l, o.x ?? M, y); y += il; }
    y += 2.6;
  };

  // ── Couverture ──────────────────────────────────────────────────────────────────────────────────────────────────
  const cov = m.couverture && images.has(m.couverture.id) ? m.couverture : null;
  if (cov) {
    const HI = 190;
    image(cov, 0, 0, PW, HI);
    doc.setFillColor(...NUIT); doc.rect(0, HI, PW, PH - HI, 'F');
    doc.setFillColor(...VIOLET); doc.rect(0, HI, PW, 1.6, 'F');
    let yc = HI + 17;
    police(8.5, 'bold', LAVANDE); doc.text(T(m.surTitre.toUpperCase()), M, yc, { charSpace: 1 }); yc += 13;
    police(m.nom.length > 34 ? 24 : 30, 'bold', BLANC);
    for (const l of lignes(m.nom, CW)) { doc.text(l, M, yc); yc += m.nom.length > 34 ? 10 : 12; }
    yc += 1;
    police(14, 'italic', [226, 224, 255], 'times');
    for (const l of lignes(m.accroche, CW)) { doc.text(l, M, yc); yc += 6.4; }
    police(7.5, 'normal', LAVANDE);
    doc.text(T(`Visuel de couverture : ${cov.legende.replace(/\.$/, '')} — rendu du projet. Document non contractuel.`), M, PH - 10);
  } else {
    // Couverture typographique : dégradé violet de la charte, motif géométrique abstrait (aucune image).
    const n = 60;
    for (let i = 0; i < n; i++) {
      const k = i / (n - 1);
      doc.setFillColor(Math.round(INDIGO[0] + (NUIT[0] - INDIGO[0]) * k), Math.round(INDIGO[1] + (NUIT[1] - INDIGO[1]) * k), Math.round(INDIGO[2] + (NUIT[2] - INDIGO[2]) * k));
      doc.rect(0, (PH / n) * i, PW, PH / n + 0.4, 'F');
    }
    doc.saveGraphicsState(); opacite(0.18);
    doc.setDrawColor(...LAVANDE); doc.setLineWidth(0.35);
    for (let r = 30; r <= 150; r += 15) doc.circle(PW + 10, -10, r, 'S');
    opacite(0.1); doc.setFillColor(...VIOLET); doc.circle(PW - 30, 70, 46, 'F');
    doc.restoreGraphicsState();
    let yc = 150;
    doc.setFillColor(...VIOLET); doc.rect(M, yc - 14, 22, 1.4, 'F');
    police(9, 'bold', LAVANDE); doc.text(T(m.surTitre.toUpperCase()), M, yc, { charSpace: 1 }); yc += 16;
    police(m.nom.length > 34 ? 28 : 36, 'bold', BLANC);
    for (const l of lignes(m.nom, CW)) { doc.text(l, M, yc); yc += m.nom.length > 34 ? 11.5 : 14; }
    yc += 2;
    police(15, 'italic', [226, 224, 255], 'times');
    for (const l of lignes(m.accroche, CW - 20)) { doc.text(l, M, yc); yc += 7; }
    police(7.5, 'normal', LAVANDE); doc.text(T('Document non contractuel.'), M, PH - 12);
  }

  // ── Le programme ───────────────────────────────────────────────────────────────────────────────────────────────
  nouvellePage();
  entete('Le programme', m.nom);
  if (m.chiffresCles.length) {
    const n = m.chiffresCles.length, g = 4, w = (CW - (n - 1) * g) / n, h = 30;
    m.chiffresCles.forEach((c, i) => {
      const x = M + i * (w + g);
      doc.setFillColor(...FOND); doc.roundedRect(x, y, w, h, 2, 2, 'F');
      doc.setFillColor(...VIOLET); doc.rect(x, y + 6, 1.1, h - 12, 'F');
      let t = 18; police(t, 'bold', VIOLET_FONCE);
      while (t > 10 && doc.getTextWidth(T(c.valeur)) > w - 9) { t -= 1; doc.setFontSize(t); }
      doc.text(T(c.valeur), x + 5, y + 12.5);
      police(8.2, 'normal', GRIS);
      let yl = y + 19;
      for (const l of lignes(c.libelle, w - 9).slice(0, 2)) { doc.text(l, x + 5, yl); yl += 3.7; }
    });
    y += h + 10;
  }
  for (const p of m.programme) paragraphe(p);

  // ── Typologies (cartes) et prix ──
  if (m.typologies.length || m.prixMoyen) {
    y += 4;
    entete('Typologies', 'Les logements');
    if (m.typologies.length) {
      const col = Math.min(3, m.typologies.length) === 1 ? 2 : 3, g = 5, w = (CW - (col - 1) * g) / col;
      const hauteurCarte = (t: (typeof m.typologies)[number]) => 15 + t.lignes.length * 5 + (t.prix ? 8 : 0) + 4;
      for (let i = 0; i < m.typologies.length; i += col) {
        const rangee = m.typologies.slice(i, i + col);
        const h = Math.max(...rangee.map(hauteurCarte));
        place(h + 6);
        rangee.forEach((t, j) => {
          const x = M + j * (w + g);
          doc.setDrawColor(...TRAIT); doc.setLineWidth(0.3); doc.setFillColor(...BLANC); doc.roundedRect(x, y, w, h, 2, 2, 'FD');
          doc.setFillColor(...VIOLET_FONCE); doc.roundedRect(x, y, w, 12, 2, 2, 'F'); doc.rect(x, y + 6, w, 6, 'F');
          police(15, 'bold', BLANC); doc.text(T(t.code), x + 5, y + 8.6);
          let yy = y + 19;
          police(9.5, 'normal', ENCRE);
          for (const l of t.lignes) { doc.text(lignes(l, w - 10)[0] ?? '', x + 5, yy); yy += 5; }
          if (t.prix) { yy += 1.5; police(10.5, 'bold', VIOLET_FONCE); doc.text(lignes(t.prix, w - 10)[0] ?? '', x + 5, yy); }
        });
        y += h + 6;
      }
    }
    if (m.prixMoyen) {
      const ls = (police(10, 'normal', ENCRE), lignes(m.prixMoyen, CW - 10));
      const h = ls.length * 5 + 6;
      place(h + 4);
      doc.setFillColor(...FOND); doc.rect(M, y, CW, h, 'F'); doc.setFillColor(...VIOLET); doc.rect(M, y, 1.2, h, 'F');
      police(10, 'normal', ENCRE);
      let yy = y + 6.3;
      for (const l of ls) { doc.text(l, M + 6, yy); yy += 5; }
      y += h + 6;
    }
  }

  // ── Situation ──
  if (m.situation.length || m.equipements.length) {
    y += 4;
    const hSituation = 34 + m.situation.length * 8 + (m.equipements.length ? 16 + Math.ceil(m.equipements.length / 2) * 14 + 12 : 0);
    if (y + Math.min(hSituation, BAS - HAUT) > BAS) nouvellePage();
    entete('Situation', m.commune ? `Vivre à ${m.commune}` : 'Situation');
    for (const l of m.situation) {
      place(8);
      police(8, 'bold', VIOLET); doc.text(T(l.libelle.toUpperCase()), M, y, { charSpace: 0.6 });
      police(10.5, 'normal', ENCRE);
      let yy = y;
      for (const v of lignes(l.valeur, CW - 34)) { doc.text(v, M + 34, yy); yy += 5; }
      y = Math.max(y + 7, yy + 2);
    }
    if (m.equipements.length) {
      y += 3; place(20);
      police(11.5, 'bold', NUIT); doc.text(T('À proximité'), M, y); y += 7;
      const w = (CW - 8) / 2;
      for (let i = 0; i < m.equipements.length; i += 2) {
        const paire = m.equipements.slice(i, i + 2);
        const hs = paire.map((e) => { police(9.2, 'normal', ENCRE); return lignes(e.valeur, w - 6).length; });
        const h = 5 + Math.max(...hs) * 4.4 + 4;
        place(h);
        if (i > 0) { doc.setDrawColor(...TRAIT); doc.setLineWidth(0.2); doc.line(M, y - 5.5, M + CW, y - 5.5); }
        paire.forEach((e, j) => {
          const x = M + j * (w + 8);
          doc.setFillColor(...VIOLET); doc.rect(x, y - 3, 2, 2, 'F');
          police(9.2, 'bold', NUIT); doc.text(lignes(e.libelle, w - 6)[0] ?? '', x + 5, y - 1);
          police(9.2, 'normal', GRIS);
          let yy = y + 3.8;
          for (const l of lignes(e.valeur, w - 6)) { doc.text(l, x + 5, yy); yy += 4.4; }
        });
        y += h;
      }
      if (m.sourceEquipements) { y += 1; paragraphe(m.sourceEquipements, { taille: 7.8, c: GRIS, style: 'italic' }); }
    }
  }

  // ── Prestations ──
  if (m.prestations.length) {
    y += 4;
    place(40);
    entete('Prestations', 'Les prestations');
    const w = (CW - 10) / 2;
    const moitie = Math.ceil(m.prestations.length / 2);
    const y0 = y;
    let yMax = y;
    [m.prestations.slice(0, moitie), m.prestations.slice(moitie)].forEach((col, j) => {
      y = y0;
      for (const p of col) {
        police(10, 'normal', ENCRE);
        const ls = lignes(p, w - 7);
        place(ls.length * 4.8 + 2);
        doc.setFillColor(...VIOLET); doc.rect(M + j * (w + 10), y - 2.6, 2.2, 2.2, 'F');
        for (const l of ls) { doc.text(l, M + j * (w + 10) + 6, y); y += 4.8; }
        y += 2.4;
      }
      yMax = Math.max(yMax, y);
    });
    y = yMax + 2;
  }

  // ── Galerie ──
  const galerie = m.galerie.filter((v) => images.has(v.id));
  if (galerie.length) {
    nouvellePage();
    entete('Galerie', galerie.every((v) => v.nature === 'inspiration_ia') ? 'Ambiances' : 'Visuels');
    const legende = (v: VisuelBrochure, x: number, w: number) => {
      police(8.6, 'bold', NUIT); doc.text(lignes(v.legende, w)[0] ?? '', x, y);
      police(7.6, 'italic', v.nature === 'rendu_fidele' ? VIOLET_FONCE : GRIS); doc.text(T(v.mention), x, y + 4);
    };
    const [premier, ...autres] = galerie;
    const hg = autres.length ? 98 : 150;
    place(hg + 12);
    image(premier, M, y, CW, hg); y += hg + 5; legende(premier, M, CW); y += 12;
    const w = (CW - 6) / 2, h = 62;
    for (let i = 0; i < autres.length; i += 2) {
      if (i === autres.length - 1) {
        // Image restante seule : pleine largeur.
        const hs = 80;
        place(hs + 12); image(autres[i], M, y, CW, hs); y += hs + 5; legende(autres[i], M, CW); y += 12;
        break;
      }
      place(h + 12);
      autres.slice(i, i + 2).forEach((v, j) => image(v, M + j * (w + 6), y, w, h));
      y += h + 5;
      autres.slice(i, i + 2).forEach((v, j) => legende(v, M + j * (w + 6), w));
      y += 12;
    }
  }

  // ── Contact et mentions légales ──
  police(7.6, 'normal', GRIS);
  const lm = m.mentions.map((t) => lignes(t, CW - 5));
  const hMentions = 30 + lm.reduce((a, l) => a + l.length * 3.5 + 1.6, 0) + (m.contact.length ? 40 + m.contact.length * 6 : 0);
  if (y + hMentions > BAS) nouvellePage(); else y += 8;
  if (m.contact.length) {
    entete('Contact', 'Information et vente');
    const h = m.contact.length * 6.2 + 10;
    doc.setFillColor(...NUIT); doc.roundedRect(M, y - 2, CW, h, 2, 2, 'F');
    doc.setFillColor(...VIOLET); doc.rect(M, y - 2, 1.4, h, 'F');
    let yy = y + 5.5;
    m.contact.forEach((c, i) => { police(i === 0 ? 12 : 10.5, i === 0 ? 'bold' : 'normal', BLANC); doc.text(lignes(c, CW - 14)[0] ?? '', M + 8, yy); yy += 6.2; });
    y += h + 10;
  }
  police(8, 'bold', VIOLET); doc.text(T('MENTIONS LÉGALES'), M, y, { charSpace: 0.9 }); y += 6;
  for (const l of lm) {
    police(7.6, 'normal', GRIS);
    place(l.length * 3.5 + 2);
    doc.setFillColor(...LAVANDE); doc.rect(M, y - 2, 1.4, 1.4, 'F');
    for (const s of l) { doc.text(s, M + 4, y); y += 3.5; }
    y += 1.6;
  }
  y += 3;
  police(7.6, 'italic', GRIS); place(5); doc.text(T(m.colophon), M, y);

  // ── En-têtes et pieds de page (pas sur la couverture) ──
  const total = doc.getNumberOfPages();
  for (let p = 2; p <= total; p++) {
    doc.setPage(p);
    police(7.5, 'bold', VIOLET); doc.text(T(m.nom.toUpperCase()).slice(0, 70), M, 13, { charSpace: 0.7 });
    doc.setDrawColor(...TRAIT); doc.setLineWidth(0.25); doc.line(M, 16, PW - M, 16);
    police(7.2, 'normal', GRIS);
    doc.text(T(m.piedDePage).slice(0, 110), M, PH - 9);
    doc.text(`${p} / ${total}`, PW - M, PH - 9, { align: 'right' });
  }
  return doc;
}
