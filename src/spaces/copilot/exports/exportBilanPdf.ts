// src/spaces/copilot/exports/exportBilanPdf.ts
// EXPORT-PDF-BILAN-1 — PDF « bilan promoteur » d'une réponse du chat, lisible par une banque ou un associé.
//
// Constat (CHIFFRAGE-2) : le PDF de la réponse (utils/exportCopilotPdf.ts, fenêtre d'impression) ne reprenait aucun
// tableau du bilan, alors que Word, Excel et PowerPoint les ont (exports/responseExportModel.ts).
// Ici : MÊMES DONNÉES que le Word (buildResponseReport, sans aucun recalcul), mises en page avec jsPDF + jspdf-autotable
// (déjà présents ; même police standard et même typographie que le dossier banque : textePdfRecette).
//   · A4 portrait, marges 16 mm, aucune police sous 9 pt, pied de page « Page i / n » sur chaque page ;
//   · un tableau court n'est jamais coupé (mesuré sur un brouillon, il passe entier à la page suivante) ; un tableau
//     long commence avec au moins son titre, son en-tête et deux lignes, son en-tête est répété, une ligne n'est jamais
//     coupée entre deux pages ;
//   · ordre : chiffres clés, résultats, dépenses par poste, rentabilité (TRI, seulement si le moteur l'a calculé),
//     sensibilités, leviers, encart « Contrôle du coût des travaux » (seulement s'il est dans le modèle, donc
//     VITE_CHIFFRAGE_CONTROLE allumé ET data.controle_cout présent), hypothèses de coût et leur provenance, calendrier,
//     hypothèses et réserves, commentaire de l'analyse, autres résultats, mentions et sources.
// Interrupteur du SITE : VITE_EXPORT_PDF_BILAN=actif (seule cette valeur allume). Éteint, ou réponse sans bilan calculé :
// exportCopilotResponseToPdf ne passe pas par ici (fenêtre d'impression d'avant, inchangée).
import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import type { ChatMessage } from '../types/copilot.types';
import { buildResponseReport, cellText, chartTable, type ExportCell, type ReportSection, type ReportTable, type ResponseReport } from './responseExportModel.ts';
import { alignerLargeurInsecable, textePdfRecette } from '../rendu/export/documentExportPdf.ts';
import { LIBELLE_VERDICT, TITRE_CONTROLE_COUT } from '../rendu/controleCoutBilan.ts';

export const INTERRUPTEUR_EXPORT_PDF_BILAN = 'VITE_EXPORT_PDF_BILAN';
/** Seule la valeur exacte « actif » allume (hors Vite, ex. tests Node : éteint). */
export function exportPdfBilanSiteActif(env: Record<string, unknown> | undefined | null): boolean {
  return !!env && env[INTERRUPTEUR_EXPORT_PDF_BILAN] === 'actif';
}

/** Mentions fixes du document (le moteur en ajoute d'autres, reprises telles quelles). */
export const MENTION_BILAN_PDF = 'Document indicatif : bilan prévisionnel estimé par le moteur Bilan Mimmoza à partir des hypothèses indiquées. Il ne vaut ni expertise, ni étude de faisabilité, ni offre de financement. Les montants sont ceux du moteur, sans recalcul. À valider par un professionnel (économiste de la construction pour les coûts de travaux).';
export const TITRE_DOCUMENT_BILAN = 'Bilan promoteur prévisionnel';

type Appel = { name: string; status?: string; output?: unknown };
const rec = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' && !Array.isArray(v) ? v as Record<string, unknown> : {});
const nombre = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);

/** Données du bilan calculé (calculer_bilan_financier, statut ok, bilan de vente) ; sinon null. */
export function donneesBilan(response: { toolCalls?: ReadonlyArray<Appel> }): Record<string, unknown> | null {
  for (const c of response.toolCalls ?? []) {
    if (c.name !== 'calculer_bilan_financier') continue;
    const out = rec(c.output), d = rec(out.data);
    if (out.status === 'ok' && d.kind === 'chat_bilan_vente_v1') return d;
  }
  return null;
}

/** Vrai si la réponse porte un bilan calculé (seul cas où le PDF de bilan remplace la fenêtre d'impression). */
export const reponseAvecBilan = (response: { toolCalls?: ReadonlyArray<Appel> }): boolean => donneesBilan(response) !== null;

/**
 * Rentabilité : TRI de l'opération et des fonds propres, SEULEMENT si le moteur a joint sa trésorerie (`data.tresorerie`,
 * mode programme, interrupteur serveur de trésorerie). Valeurs du moteur telles quelles ; « non calculable » avec son motif.
 */
export function tableauRentabilite(d: Record<string, unknown> | null): ReportTable | null {
  const t = rec(d?.tresorerie);
  if (!Object.keys(t).length) return null;
  const tri = (v: unknown): ExportCell => { const x = rec(v); const p = nombre(x.valeur_pct); return p !== null ? p : `Non calculable${typeof x.motif === 'string' && x.motif ? ` (${x.motif})` : ''}`; };
  const rows: ExportCell[][] = [];
  if ('tri_operation' in t) rows.push(['TRI de l’opération', tri(t.tri_operation), '%']);
  if ('tri_fonds_propres' in t) rows.push(['TRI des fonds propres', tri(t.tri_fonds_propres), '%']);
  if (nombre(t.besoin_max_tresorerie_eur) !== null) rows.push(['Besoin maximal de trésorerie', nombre(t.besoin_max_tresorerie_eur), '€']);
  if (nombre(t.fonds_propres_apportes_eur) !== null) rows.push(['Fonds propres apportés', nombre(t.fonds_propres_apportes_eur), '€']);
  if (nombre(t.credit_max_encours_eur) !== null) rows.push(['Encours maximal du crédit', nombre(t.credit_max_encours_eur), '€']);
  if (nombre(t.duree_operation_mois) !== null) rows.push(['Durée de l’opération', nombre(t.duree_operation_mois), 'mois']);
  if (!rows.length) return null;
  return { title: 'Rentabilité et trésorerie', columns: ['Indicateur', 'Valeur', 'Unité'], rows };
}

// ── Mise en page ─────────────────────────────────────────────────────────────
type RGB = [number, number, number];
const NUIT: RGB = [35, 52, 81], ENCRE: RGB = [23, 34, 56], GRIS: RGB = [91, 95, 120], TRAIT: RGB = [226, 232, 240];
const ACCENT: RGB = [36, 87, 125], ORANGE: RGB = [180, 83, 9], ORANGE_FOND: RGB = [255, 251, 235], BLEU_FOND: RGB = [239, 246, 255];
const PW = 210, PH = 297, ML = 16, CW = PW - 2 * ML, HAUT = 20, BAS = PH - 18;
/** Plus petite police du document (pt). */
export const POLICE_MIN_PT = 9;
const T = textePdfRecette;
const NUMERIQUE = /^[\d\s\u00a0\u202f.,%€+\-−–]+$/;

/** Tableau : petit (≤ 45 % de la page utile) → jamais coupé ; grand → au moins titre + en-tête + 2 lignes ensemble. */
const PART_TABLEAU_ENTIER = 0.45;

/** Sections du modèle issues de calculer_bilan_financier (statuts propres à ce bloc, responseExportModel.ts). */
const STATUTS_BILAN = new Set(['Résultats calculés', 'Bilan à compléter', 'Calcul indisponible']);
export const estSectionBilan = (s: ReportSection): boolean => !s.annexe && STATUTS_BILAN.has(s.status);

type OptionsPdf = { generatedAt?: string };

export function construirePdfBilan(report: ResponseReport, extras: { rentabilite?: ReportTable | null } = {}, options: OptionsPdf = {}): jsPDF {
  const doc = new jsPDF({ unit: 'mm', format: 'a4', compress: true });
  doc.setProperties({ title: T(report.title), creator: 'Mimmoza', subject: T(TITRE_DOCUMENT_BILAN) });
  alignerLargeurInsecable(doc);
  const generatedAt = options.generatedAt ?? new Date().toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' });
  let y = HAUT;
  const police = (t: number, s: 'normal' | 'bold' | 'italic' = 'normal', c: RGB = ENCRE) => { doc.setFont('helvetica', s); doc.setFontSize(Math.max(POLICE_MIN_PT, t)); doc.setTextColor(...c); };
  const saut = () => { doc.addPage(); y = HAUT; };
  const place = (h: number) => { if (y + h > BAS) saut(); };
  const lignes = (t: string, largeur: number) => doc.splitTextToSize(T(t), largeur) as string[];

  const titreSection = (titre: string, suite = 14, couleur: RGB = ACCENT) => {
    place(10 + suite); y += 3;
    doc.setFillColor(...couleur); doc.rect(ML, y - 4.4, 1.4, 6, 'F');
    police(12.5, 'bold', NUIT); doc.text(T(titre), ML + 4, y); y += 6;
  };
  const paragraphe = (t: string, taille = 9.5, c: RGB = ENCRE, s: 'normal' | 'italic' | 'bold' = 'normal') => {
    police(taille, s, c);
    const pas = taille * 0.45;
    for (const l of lignes(t, CW)) { place(pas); doc.text(l, ML, y); y += pas; }
    y += 1.6;
  };
  const puces = (items: readonly string[]) => {
    for (const it of items) {
      police(9.5, 'normal', ENCRE);
      const ls = lignes(it, CW - 5);
      place(4.2 * Math.min(ls.length, 2));
      doc.setFillColor(...ACCENT); doc.circle(ML + 1.2, y - 1.2, 0.7, 'F');
      for (const l of ls) { place(4.2); doc.text(l, ML + 4, y); y += 4.2; }
      y += 0.6;
    }
    y += 1.5;
  };
  const encadre = (titre: string | null, texte: readonly string[], ton: 'alerte' | 'info') => {
    police(9.5, 'normal');
    const ls = texte.flatMap((t) => lignes(t, CW - 8));
    const h = ls.length * 4.2 + (titre ? 6 : 0) + 5;
    place(Math.min(h, BAS - HAUT));
    doc.setFillColor(...(ton === 'alerte' ? ORANGE_FOND : BLEU_FOND)); doc.setDrawColor(...(ton === 'alerte' ? ORANGE : ACCENT)); doc.setLineWidth(0.3);
    doc.roundedRect(ML, y - 3, CW, h, 1.5, 1.5, 'FD');
    let yy = y + 1.5;
    if (titre) { police(10, 'bold', ton === 'alerte' ? ORANGE : NUIT); doc.text(T(titre), ML + 4, yy); yy += 6; }
    police(9.5, 'normal', ton === 'alerte' ? ORANGE : NUIT);
    for (const l of ls) { doc.text(l, ML + 4, yy); yy += 4.2; }
    y += h + 2;
  };

  const optionsTableau = (table: ReportTable, corps: string[][]) => {
    const n = table.columns.length;
    const taille = n >= 5 ? 9 : 9.5;
    const numeriques = table.columns.map((_, i) => corps.length > 0 && corps.every((l) => !l[i] || NUMERIQUE.test(l[i])));
    const columnStyles: Record<number, Record<string, unknown>> = {};
    numeriques.forEach((num, i) => { if (num && i > 0) columnStyles[i] = { halign: 'right' }; });
    // « Élément / Valeur / Unité / Précision » (contrôle du coût, hypothèses de coût) : l'unité (« €/m² SDP HT ») tient sur une ligne.
    const largeurs = table.widths?.length === n ? table.widths : n === 4 && table.columns[2] === 'Unité' ? [30, 30, 15, 25] : null;
    if (largeurs) { const s = largeurs.reduce((a, b) => a + b, 0); largeurs.forEach((w, i) => { columnStyles[i] = { ...(columnStyles[i] ?? {}), cellWidth: CW * w / s, ...(i === 0 ? { fontStyle: 'bold' } : {}) }; }); }
    else if (n >= 3) columnStyles[0] = { ...(columnStyles[0] ?? {}), cellWidth: CW * (n >= 5 ? 0.26 : 0.36), fontStyle: 'bold' };
    else columnStyles[0] = { ...(columnStyles[0] ?? {}), fontStyle: 'bold' };
    return {
      margin: { left: ML, right: ML, top: HAUT, bottom: PH - BAS },
      rowPageBreak: 'avoid' as const, showHead: 'everyPage' as const,
      columnStyles,
      styles: { font: 'helvetica' as const, fontSize: taille, cellPadding: 1.6, textColor: ENCRE, lineColor: TRAIT, lineWidth: 0.15, overflow: 'linebreak' as const, valign: 'top' as const },
      headStyles: { fillColor: NUIT, textColor: [255, 255, 255] as RGB, fontStyle: 'bold' as const, fontSize: taille },
      alternateRowStyles: { fillColor: [246, 247, 250] as RGB },
    };
  };
  const hauteur = (tete: string[][], corps: string[][], opts: Record<string, unknown>): number => {
    const brouillon = new jsPDF({ unit: 'mm', format: 'a4' });
    alignerLargeurInsecable(brouillon);
    autoTable(brouillon, { startY: HAUT, head: tete, body: corps, ...opts });
    const pages = brouillon.getNumberOfPages();
    const fin = (brouillon as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY;
    return pages > 1 ? (BAS - HAUT) * pages : fin - HAUT;
  };
  const preparer = (table: ReportTable) => {
    const tete = [table.columns.map(T)];
    const corps = table.rows.map((r) => table.columns.map((_, i) => T(cellText((r[i] ?? null) as ExportCell))));
    const opts = optionsTableau(table, corps);
    return { tete, corps, opts, h: hauteur(tete, corps, opts) };
  };
  /**
   * Place à réserver avant un tableau (en plus de `avant`, ex. titre et encadré) : un tableau court est gardé entier ;
   * un tableau qui tient sur une page n'est coupé que si au moins la moitié de sa hauteur tient sur la page en cours ;
   * sinon au moins son en-tête et deux lignes. Saut de page si besoin.
   */
  const reserver = (p: ReturnType<typeof preparer>, avant = 0) => {
    const utile = BAS - HAUT, reste = BAS - y - avant;
    const entier = p.h <= utile * PART_TABLEAU_ENTIER || (p.h <= utile - avant && reste < p.h * 0.5);
    const besoin = entier ? p.h : hauteur(p.tete, p.corps.slice(0, Math.min(2, p.corps.length)), p.opts);
    if (y + avant + besoin > BAS) saut();
  };
  const tableau = (table: ReportTable, avecTitre = true, ligneForte?: (ligne: string[]) => boolean, dejaReserve = false) => {
    if (!table.rows.length) return;
    const p = preparer(table);
    const { tete, corps, opts } = p;
    if (!dejaReserve) reserver(p, avecTitre ? 6 : 0);
    if (avecTitre) { police(10, 'bold', NUIT); doc.text(T(table.title), ML, y); y += 2.5; }
    autoTable(doc, {
      startY: y, head: tete, body: corps, ...opts,
      didParseCell: (c: { section: string; row: { raw: unknown }; cell: { styles: { fontStyle: string; fillColor: unknown } } }) => {
        if (ligneForte && c.section === 'body' && ligneForte(c.row.raw as string[])) { c.cell.styles.fontStyle = 'bold'; c.cell.styles.fillColor = [232, 238, 246]; }
      },
    } as never);
    y = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 6;
  };

  // Chiffres clés (tuiles) : les valeurs du tableau « Résultats » du modèle, telles quelles.
  const tuiles = (resultats: ReportTable | undefined) => {
    if (!resultats) return;
    const cles = ['Recettes', 'Coût total', 'Résultat avant fiscalité', 'Marge sur recettes'];
    const t = cles.map((k) => resultats.rows.find((r) => r[0] === k)).filter((r): r is ExportCell[] => !!r);
    if (!t.length) return;
    const gap = 3, w = (CW - gap * (t.length - 1)) / t.length, h = 17;
    place(h + 4);
    t.forEach((r, i) => {
      const x = ML + i * (w + gap);
      const valeur = `${cellText(r[1] ?? null)}${r[2] ? ` ${r[2]}` : ''}`;
      const negatif = typeof r[1] === 'number' && r[1] < 0 && (r[0] === 'Résultat avant fiscalité' || r[0] === 'Marge sur recettes');
      doc.setFillColor(...(negatif ? ORANGE_FOND : BLEU_FOND)); doc.setDrawColor(...(negatif ? ORANGE : TRAIT)); doc.setLineWidth(0.25);
      doc.roundedRect(x, y, w, h, 1.5, 1.5, 'FD');
      police(9, 'normal', GRIS); doc.text(lignes(String(r[0]), w - 5)[0] ?? '', x + 2.5, y + 5.5);
      police(11.5, 'bold', negatif ? ORANGE : NUIT); doc.text(lignes(valeur, w - 5)[0] ?? '', x + 2.5, y + 12.5);
    });
    y += h + 6;
  };

  // ── En-tête ──
  police(14, 'bold', ACCENT); doc.text('MIMMOZA', ML, y);
  police(9, 'normal', GRIS); doc.text(T(`${TITRE_DOCUMENT_BILAN} · établi le ${generatedAt}`), PW - ML, y, { align: 'right' });
  y += 3; doc.setDrawColor(...ACCENT); doc.setLineWidth(0.6); doc.line(ML, y, PW - ML, y); y += 9;
  const bilans = report.sections.filter(estSectionBilan);
  const principal: ReportSection | undefined = bilans[0];
  police(18, 'bold', NUIT);
  for (const l of lignes(principal?.title || report.title, CW)) { doc.text(l, ML, y); y += 7.5; }
  const paragraph = (t: string) => paragraphe(t, 9.5, GRIS);
  paragraph(principal ? `${principal.scope} · ${principal.status} · source : ${principal.source}` : report.notice);
  if (report.question) encadre('Demande', [report.question], 'info');

  // ── Bilan(s) ──
  const titresBilan = new Set(['Résultats', 'Dépenses par poste', 'Sensibilités', 'Leviers de marge cible']);
  for (const s of bilans) {
    if (s !== principal) titreSection(s.title);
    const parTitre = (t: string) => s.tables.find((x) => x.title === t);
    tuiles(parTitre('Résultats'));
    const res = parTitre('Résultats');
    if (res) { titreSection('Résultats du bilan'); tableau(res, false, (l) => l[0] === 'Résultat avant fiscalité'); }
    const postes = parTitre('Dépenses par poste');
    if (postes) {
      titreSection('Dépenses par poste');
      const total = res?.rows.find((r) => r[0] === 'Coût total');
      const avecTotal: ReportTable = total ? { ...postes, rows: [...postes.rows, ['Coût total', total[1] ?? null]] } : postes;
      tableau(avecTotal, false, (l) => l[0] === 'Coût total');
    }
    if (s === principal && extras.rentabilite) { titreSection('Rentabilité'); tableau(extras.rentabilite, false); }
    const sens = parTitre('Sensibilités');
    if (sens) { titreSection('Sensibilités'); tableau(sens, false); }
    const lev = parTitre('Leviers de marge cible');
    if (lev) { titreSection('Leviers pour atteindre la marge cible'); tableau(lev, false); }
    // Encart « Contrôle du coût des travaux » (présent dans le modèle seulement interrupteur allumé et contrôle reçu).
    const controle = s.tables.filter((t) => t.title.startsWith(TITRE_CONTROLE_COUT));
    if (controle.length) {
      const verdict = controle[0].rows.find((r) => r[0] === 'Verdict')?.[1];
      const alerte = verdict === LIBELLE_VERDICT.sous_fourchette;
      // Titre, verdict et premier tableau restent ensemble.
      police(9.5, 'normal');
      const hVerdict = typeof verdict === 'string' ? lignes(`Verdict : ${verdict}.`, CW - 8).length * 4.2 + 7 : 0;
      reserver(preparer(controle[0]), 9 + 3 + hVerdict);
      titreSection(TITRE_CONTROLE_COUT, 0, alerte ? ORANGE : ACCENT);
      if (typeof verdict === 'string') encadre(null, [`Verdict : ${verdict}.`], alerte ? 'alerte' : 'info');
      controle.forEach((t, i) => tableau(t, i > 0, undefined, i === 0));
    }
    const autres = s.tables.filter((t) => !titresBilan.has(t.title) && !t.title.startsWith(TITRE_CONTROLE_COUT));
    if (autres.length) {
      titreSection('Hypothèses de coût, provenance et calendrier', 30);
      for (const t of autres) tableau(t);
    }
    if (s.notes.length) { titreSection('Hypothèses, provenance et réserves', 12); puces(s.notes); }
  }

  // ── Commentaire de l'analyse (texte de la réponse, mêmes blocs que le Word) ──
  if (report.narrative.length) {
    titreSection('Commentaire de l’analyse');
    for (const b of report.narrative) {
      if (b.kind === 'heading') { place(12); police(10.5, 'bold', NUIT); doc.text(lignes(b.text, CW)[0] ?? '', ML, y); y += 5.5; }
      else if (b.kind === 'paragraph') { if (b.text.startsWith('• ')) puces([b.text.slice(2)]); else paragraphe(b.text); }
      else if (b.kind === 'table') tableau(b.table, false);
      else tableau(chartTable(b.chart));
    }
  }

  // ── Autres résultats de la réponse (sources de données consultées) ──
  for (const s of report.sections.filter((x) => !bilans.includes(x))) {
    titreSection(s.title, 20);
    paragraph([s.status, `Source : ${s.source}`, s.scope, s.date].filter(Boolean).join(' · '));
    if (s.url) paragraph(s.url);
    if (s.summary) paragraphe(s.summary);
    for (const t of s.tables) tableau(t);
    for (const c of s.charts) tableau(chartTable(c));
    if (s.notes.length) puces(s.notes);
  }

  // ── Mentions et sources ──
  const sources = [...new Set(report.sections.map((s) => s.source).filter((x) => x && x !== 'Source non précisée'))];
  titreSection('Mentions', 30);
  encadre('Estimation', [MENTION_BILAN_PDF, report.notice], 'alerte');
  if (sources.length) { police(10, 'bold', NUIT); place(10); doc.text('Sources', ML, y); y += 5; puces(sources); }

  // ── Pied de page paginé ──
  const n = doc.getNumberOfPages();
  for (let p = 1; p <= n; p++) {
    doc.setPage(p);
    doc.setDrawColor(...TRAIT); doc.setLineWidth(0.2); doc.line(ML, PH - 12, PW - ML, PH - 12);
    police(9, 'normal', GRIS);
    const gauche = lignes(`Mimmoza · ${principal?.title || report.title} · estimation à valider`, CW - 30)[0] ?? '';
    doc.text(gauche, ML, PH - 7);
    doc.text(`Page ${p} / ${n}`, PW - ML, PH - 7, { align: 'right' });
  }
  return doc;
}

/** Nom du fichier téléchargé. */
export function nomFichierBilan(report: ResponseReport): string {
  return `Mimmoza-bilan-${report.exportDate.slice(0, 10)}.pdf`;
}

/** PDF de bilan d'une réponse : modèle de l'export Word (buildResponseReport) + rentabilité du moteur. */
export function pdfBilanDeReponse(params: { response: ChatMessage; question?: string | null; controleCout?: boolean }, exportedAt?: string, options: OptionsPdf = {}): { doc: jsPDF; report: ResponseReport } {
  const report = buildResponseReport(params, exportedAt);
  return { doc: construirePdfBilan(report, { rentabilite: tableauRentabilite(donneesBilan(params.response)) }, options), report };
}

/** Télécharge le PDF de bilan (navigateur). */
export function telechargerPdfBilan(params: { response: ChatMessage; question?: string | null }): void {
  const { doc, report } = pdfBilanDeReponse(params);
  doc.save(nomFichierBilan(report));
}
