// src/spaces/copilot/agent/rapport/travauxLotsExcel.ts — BIM-04 (29/11/2026)
// =============================================================================
// Onglet « Travaux par lot » du bilan Excel du chat : chiffrage du modèle 3D par corps d'état et, au niveau DPGF, ses
// lignes (quantité × prix unitaire, en FORMULES, prix unitaires en cellules jaunes modifiables). Le total HT et le taux
// d'aléas de cet onglet ALIMENTENT l'onglet « Hypothèses » (coût €/m² SDP = total HT ÷ SDP du modèle ; aléas) : modifier
// un prix unitaire met tout le bilan à jour à l'ouverture (fullCalcOnLoad).
// =============================================================================
import type ExcelJS from 'exceljs';
import type { CoutTravauxModele } from '../../../../lib/bim/chiffrageVersBilan.ts';

export const FEUILLE_TRAVAUX = 'Travaux par lot';
const VIOLET = 'FF6D5DFC', TITRE = 'FF233451', GRIS = 'FF5B5F78', FOND_TITRE = 'FFF1EFFF', ENCRE = 'FF172238', SAISIE_FOND = 'FFFFF9DB', SAISIE_POLICE = 'FF1D4ED8';
const police = (o: Partial<ExcelJS.Font> = {}): Partial<ExcelJS.Font> => ({ name: 'Aptos', size: 10.5, color: { argb: ENCRE }, ...o });
const remplir = (argb: string): ExcelJS.Fill => ({ type: 'pattern', pattern: 'solid', fgColor: { argb } });
const formule = (f: string, r: number | string): ExcelJS.CellFormulaValue => ({ formula: f, result: r } as ExcelJS.CellFormulaValue);
const EUR = '#,##0" €"', PCT = '0.0%';
const proche = (a: number, b: number) => Math.abs(a - b) <= Math.max(0.05, Math.abs(b) * 0.001);

export interface ReferencesTravaux {
  /** Références absolues (avec le nom de l'onglet) des cellules qui alimentent l'onglet « Hypothèses ». */
  totalHT: string; tauxAleas: string; sdpModele: string | null;
  lignes: { lots: Record<string, number>; total: number; taux: number; sdp: number | null; premiereLigneDetail: number | null };
}

/** Ajoute l'onglet et rend les références de ses cellules clés. */
export function ajouterOngletTravaux(wb: ExcelJS.Workbook, c: CoutTravauxModele): ReferencesTravaux {
  const ws = wb.addWorksheet(FEUILLE_TRAVAUX, { views: [{ state: 'frozen', ySplit: 4, showGridLines: false }] });
  ws.columns = [{ width: 22 }, { width: 46 }, { width: 10 }, { width: 14 }, { width: 12 }, { width: 16 }, { width: 18 }, { width: 18 }];
  ws.mergeCells(1, 1, 1, 8);
  const t = ws.getCell(1, 1);
  t.value = `Coût des travaux du modèle 3D — ${c.libelleNiveau}`; t.font = police({ size: 15, bold: true, color: { argb: TITRE } }); t.fill = remplir(FOND_TITRE);
  ws.getRow(1).height = 30;
  ws.mergeCells(2, 1, 2, 8);
  const st = ws.getCell(2, 1);
  st.value = `${c.mention}. Précision ${c.precisionTexte} · ${Math.round(c.partMesuree * 100)} % des montants mesurés sur la maquette · prix valeur ${c.provenance.dateValeur}`
    + `${c.provenance.departement ? ` · département ${c.provenance.departement} (coefficient ${c.provenance.coefficientRegional.toFixed(2)})` : ''} · empreinte ${c.provenance.empreinte}. `
    + 'Cellules jaunes modifiables : le total HT et les aléas alimentent l’onglet « Hypothèses » du bilan.';
  st.font = police({ size: 9.5, italic: true, color: { argb: GRIS } }); st.alignment = { wrapText: true, vertical: 'top' };
  ws.getRow(2).height = 44;
  const entete = (ligne: number, valeurs: string[]) => {
    const r = ws.getRow(ligne);
    valeurs.forEach((v, i) => { const x = r.getCell(i + 1); x.value = v; x.font = police({ bold: true, color: { argb: 'FFFFFFFF' } }); x.fill = remplir(VIOLET); x.alignment = { wrapText: true, vertical: 'middle' }; });
    r.height = 30;
  };
  const saisie = (x: ExcelJS.Cell) => { x.fill = remplir(SAISIE_FOND); x.font = police({ color: { argb: SAISIE_POLICE } }); };

  // ── Synthèse par lot ──
  entete(4, ['Lot', 'Corps d’état', 'Lignes', 'Part mesurée', 'Part du total', 'Montant HT']);
  const nbLots = c.lots.length;
  const premiereLigneDetail = c.lignes.length ? 5 + nbLots + 12 : null;
  const derniereLigneDetail = premiereLigneDetail ? premiereLigneDetail + c.lignes.length - 1 : null;
  const lignesLots: Record<string, number> = {};
  const ligneTotal = 5 + nbLots;
  c.lots.forEach((l, i) => {
    const r = 5 + i; lignesLots[l.code] = r;
    ws.getCell(r, 1).value = `Lot ${l.code}`; ws.getCell(r, 2).value = l.libelle; ws.getCell(r, 3).value = l.lignes;
    ws.getCell(r, 4).value = l.partMesuree; ws.getCell(r, 4).numFmt = PCT;
    const aDesLignes = premiereLigneDetail !== null && c.lignes.some((x) => x.lot === l.code);
    ws.getCell(r, 6).value = aDesLignes
      ? formule(`SUMIF($B$${premiereLigneDetail}:$B$${derniereLigneDetail},"Lot ${l.code}",$H$${premiereLigneDetail}:$H$${derniereLigneDetail})`, l.montantHT)
      : l.montantHT;
    ws.getCell(r, 6).numFmt = EUR;
    ws.getCell(r, 5).value = formule(`IF($F$${ligneTotal}=0,0,F${r}/$F$${ligneTotal})`, l.part); ws.getCell(r, 5).numFmt = PCT;
    for (let k = 1; k <= 6; k++) if (k !== 6 || !aDesLignes) ws.getCell(r, k).font = police();
  });
  const fin = 4 + nbLots;
  const ligne = (r: number, libelle: string, valeur: ExcelJS.CellValue, fmt: string, fort = false, jaune = false) => {
    ws.getCell(r, 2).value = libelle; ws.getCell(r, 2).font = police({ bold: fort });
    const x = ws.getCell(r, 6); x.value = valeur; x.numFmt = fmt; x.font = police({ bold: fort });
    if (jaune) saisie(x);
  };
  ligne(ligneTotal, 'Total travaux HT', formule(`SUM(F5:F${fin})`, c.totalHT), EUR, true);
  const lTaux = ligneTotal + 1, lAleas = ligneTotal + 2, lHTA = ligneTotal + 3, lTVA = ligneTotal + 4, lTTC = ligneTotal + 5, lSdp = ligneTotal + 6, lM2 = ligneTotal + 7;
  ligne(lTaux, 'Aléas et imprévus (taux)', c.aleas.taux, PCT, false, true);
  ligne(lAleas, 'Aléas et imprévus (montant HT)', formule(`F${ligneTotal}*F${lTaux}`, c.aleas.montantHT), EUR);
  ligne(lHTA, 'Total avec aléas HT', formule(`F${ligneTotal}+F${lAleas}`, c.totalAvecAleasHT), EUR, true);
  ligne(lTVA, 'TVA (taux, pour information)', c.tauxTVA, PCT, false, true);
  ligne(lTTC, 'Total TTC (pour information : le bilan reste HT)', formule(`F${lHTA}*(1+F${lTVA})`, c.totalTTC), EUR);
  const sdp = c.parM2SDP && c.parM2SDP > 0 ? c.totalHT / c.parM2SDP : null;
  if (sdp !== null) {
    ligne(lSdp, 'Surface de plancher du modèle (m²)', Math.round(sdp * 100) / 100, '#,##0" m²"');
    ligne(lM2, 'Coût des travaux € HT / m² SDP', formule(`IF(F${lSdp}=0,"",F${ligneTotal}/F${lSdp})`, c.parM2SDP!), '#,##0" €/m²"', true);
  }

  // ── Détail DPGF ──
  if (premiereLigneDetail !== null) {
    const lCoef = premiereLigneDetail - 3;
    ws.getCell(lCoef, 2).value = 'Coefficient régional appliqué aux prix unitaires'; ws.getCell(lCoef, 2).font = police();
    ws.getCell(lCoef, 8).value = c.provenance.coefficientRegional; ws.getCell(lCoef, 8).numFmt = '0.00';
    entete(premiereLigneDetail - 1, ['Ligne', 'Lot', 'Désignation', 'Unité', 'Quantité', 'Source', 'Prix unitaire HT', 'Montant HT']);
    const coef = c.provenance.coefficientRegional;
    c.lignes.forEach((l, i) => {
      const r = premiereLigneDetail + i;
      const vals: ExcelJS.CellValue[] = [l.id, `Lot ${l.lot}`, l.designation, l.unite, l.quantite, `${l.source}${l.provenancePrix === 'utilisateur' ? ' · vos prix' : l.provenancePrix === 'ratio-lot' ? ' · ratio' : ''}`, l.prixUnitaireHT];
      vals.forEach((v, k) => { const x = ws.getCell(r, k + 1); x.value = v; x.font = police(); });
      ws.getCell(r, 5).numFmt = '#,##0.00'; ws.getCell(r, 7).numFmt = '#,##0.00" €"'; saisie(ws.getCell(r, 7));
      const m = ws.getCell(r, 8);
      // Montant en formule quand il vaut quantité × PU (× coefficient régional) ; sinon valeur du Studio, dite.
      if (proche(l.montantHT, l.quantite * l.prixUnitaireHT)) m.value = formule(`E${r}*G${r}`, l.montantHT);
      else if (proche(l.montantHT, l.quantite * l.prixUnitaireHT * coef)) m.value = formule(`E${r}*G${r}*$H$${lCoef}`, l.montantHT);
      else { m.value = l.montantHT; m.note = 'Montant calculé par le Studio (règle particulière) : il ne suit pas le prix unitaire de cette ligne.'; }
      m.numFmt = EUR;
      if (l.regle) ws.getCell(r, 3).note = `Règle : ${l.regle}${l.hypotheses?.length ? `\nHypothèses : ${l.hypotheses.join(' ; ')}` : ''}`;
    });
  }

  // ── Hypothèses et non chiffré ──
  let r = (derniereLigneDetail ?? lM2) + 2;
  const bloc = (titre: string, lignes: string[]) => {
    if (!lignes.length) return;
    ws.getCell(r, 1).value = titre; ws.getCell(r, 1).font = police({ bold: true, color: { argb: TITRE } }); r++;
    for (const x of lignes) { ws.mergeCells(r, 1, r, 8); ws.getCell(r, 1).value = x; ws.getCell(r, 1).font = police(); ws.getCell(r, 1).alignment = { wrapText: true }; r++; }
    r++;
  };
  bloc('Hypothèses du chiffrage', [...c.hypotheses]);
  bloc('Non chiffré', c.nonChiffre.map((x) => `Lot ${x.lot} — ${x.ouvrage} : ${x.raison}`));

  const ref = (ligneRef: number) => `'${FEUILLE_TRAVAUX}'!$F$${ligneRef}`;
  return {
    totalHT: ref(ligneTotal), tauxAleas: ref(lTaux), sdpModele: sdp !== null ? ref(lSdp) : null,
    lignes: { lots: lignesLots, total: ligneTotal, taux: lTaux, sdp: sdp !== null ? lSdp : null, premiereLigneDetail },
  };
}

/** Relie les hypothèses communes (coût €/m² SDP, aléas) de l'onglet « Hypothèses » à l'onglet « Travaux par lot ». */
export function relierHypothesesTravaux(hyp: ExcelJS.Worksheet, refs: ReferencesTravaux, ligneCout: number, ligneAleas: number, c: CoutTravauxModele): void {
  if (refs.sdpModele && c.parM2SDP) {
    const x = hyp.getCell(ligneCout, 3);
    x.value = formule(`IFERROR(${refs.totalHT}/${refs.sdpModele},"")`, Math.round(c.parM2SDP * 100) / 100);
    x.note = `Relié à l’onglet « ${FEUILLE_TRAVAUX} » (total HT ÷ SDP du modèle). ${c.mention}.`;
  }
  const a = hyp.getCell(ligneAleas, 3);
  a.value = formule(refs.tauxAleas, c.aleas.taux);
  a.note = `Relié à l’onglet « ${FEUILLE_TRAVAUX} » (aléas du chiffrage).`;
}
