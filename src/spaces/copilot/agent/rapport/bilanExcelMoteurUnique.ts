// src/spaces/copilot/agent/rapport/bilanExcelMoteurUnique.ts
// =============================================================================
// BILAN-BASCULE-1 — le rapport Excel du bilan et le moteur de bilan unique.
// Même interrupteur que les pages (VITE_BILAN_MOTEUR_UNIQUE) :
//   · non posé       → classeur IDENTIQUE à aujourd'hui (aucun onglet ajouté) ;
//   · « parallele »  → onglet « Moteur unique — écarts » : charge foncière de l'onglet « Bilan »
//                      contre moteur unique, étape par étape (postes de la page, puis intérêts sur l'encours) ;
//   · « unique »     → même onglet, plus le détail du bilan du moteur unique au prix de la charge foncière
//                      maximale (montant, formule, provenance ; « [H] » = valeur par défaut du moteur).
// L'onglet « Bilan » garde ses FORMULES (modifiables dans Excel) : le moteur unique (échéancier mensuel,
// intérêts sur l'encours) ne s'écrit pas en formules simples ; ses valeurs sont posées en VALEURS.
// BILAN-BASCULE-2 (décision d'Albé du 09/12, q. 5) : en mode « unique », l'onglet « Bilan » lui-même
// passe en VALEURS du moteur unique (montant, mode de calcul en texte, provenance) et l'onglet
// « Sensibilité » aussi ; plus aucune formule à l'ancienne règle dans ces deux onglets. « parallele » : inchangé.
// Le moteur unique est lu sans modification (ombre.ts, inversion.ts, moteur.ts).
// =============================================================================
import type ExcelJS from 'exceljs';
import { hypothesesTerrain, prixAcquisitionDuTerrain, type ModeleRapport, type Nombre, type TerrainModele } from './rapportModele.ts';
import { calculerBilan, entreesDepuisJeu, type EntreesBilan } from './bilanCalcul.ts';
import { entreesDepuisRebours, ombreRebours, type EntreeJournalOmbre, type HypothesesRebours } from '../../../../../supabase/functions/_shared/finance/bilan/ombre.ts';
import { chargeFonciereMaximale, type ResultatInversion } from '../../../../../supabase/functions/_shared/finance/bilan/inversion.ts';
import { calculerBilanUnique } from '../../../../../supabase/functions/_shared/finance/bilan/moteur.ts';
import type { ResultatBilanUnique } from '../../../../../supabase/functions/_shared/finance/bilan/types.ts';
import type { ModeBilanMoteurUnique } from '../../../promoteur/bilan-promoteur/interrupteurBilanUnique.ts';

export const FEUILLE_MOTEUR_UNIQUE = 'Moteur unique — écarts';
export const FEUILLE_BILAN_UNIQUE = 'Bilan moteur unique';

/** Hypothèses du rapport (FRACTIONS) → hypothèses à rebours du moteur unique (POURCENTS) ; même conversion que bilanCalcul.ts. */
export function hypothesesReboursDepuisSite(e: EntreesBilan): HypothesesRebours {
  const p = (v: Nombre) => (v == null ? null : v * 100);
  return {
    shab_m2: e.shab_m2, sdp_m2: e.sdp_m2, prix_vente_libre_eur_m2_shab: e.prix_vente_libre_eur_m2_shab, part_lls_pct: p(e.part_lls_pct) ?? 0,
    prix_cession_lls_eur_m2_shab: e.prix_cession_lls_eur_m2_shab, cout_travaux_eur_m2_sdp: e.cout_travaux_eur_m2_sdp,
    honoraires_pct_travaux: p(e.honoraires_pct_travaux), aleas_pct_travaux: p(e.aleas_pct_travaux), commercialisation_pct_ca: p(e.commercialisation_pct_ca),
    frais_financiers_pct_ca: p(e.frais_financiers_pct_ca), frais_acquisition_pct_foncier: p(e.frais_acquisition_pct_foncier),
    taxes_urbanisme_eur: e.taxes_urbanisme_eur, vrd_eur: e.vrd_eur, demolition_eur: e.demolition_eur, marge_cible_pct_ca: p(e.marge_cible_pct_ca),
    surface_terrain_m2: e.surface_terrain_m2,
  };
}

export interface BilanReboursUnique {
  /** Cascade ancien → moteur unique (mêmes étapes que le mode ombre). */
  readonly ecarts: EntreeJournalOmbre;
  /** Charge foncière maximale du moteur unique (règles D-5), null si incomplet. */
  readonly chargeFonciereUnique: number | null;
  /** Bilan du moteur unique au prix de la charge foncière maximale (null si incomplet). */
  readonly bilan: ResultatBilanUnique | null;
  /** BILAN-BASCULE-2 : détail de l'inversion (charge foncière au m², formule), null si incomplet. */
  readonly inversion: ResultatInversion | null;
  /** BILAN-BASCULE-2 : bilan du moteur unique au prix négocié saisi (marge réelle), null sans prix négocié. */
  readonly bilanNegocie: ResultatBilanUnique | null;
  /** BILAN-BASCULE-2 : données manquantes signalées par le moteur unique quand le bilan est incomplet. */
  readonly manques: readonly string[];
}

/** Calcul pur, par terrain : sert à l'onglet et aux tests. */
export function bilanReboursUnique(e: EntreesBilan): BilanReboursUnique {
  const ancien = calculerBilan(e);
  const h = hypothesesReboursDepuisSite(e);
  const ecarts = ombreRebours('bilanCalcul', h, { ca: ancien.ca, coutsHorsFoncier: ancien.coutsHorsFoncier, chargeFonciere: ancien.chargeFonciere });
  const entrees = entreesDepuisRebours(h, { postesPage: true, encours: true });
  if (ancien.chargeFonciere == null) {
    let manques: readonly string[] = [];
    try { manques = calculerBilanUnique({ ...entrees, foncier: { ...entrees.foncier, prixEur: 0 } }).manques; } catch { manques = []; }
    return { ecarts, chargeFonciereUnique: null, bilan: null, inversion: null, bilanNegocie: null, manques };
  }
  const inversion = chargeFonciereMaximale(entrees);
  const cf = inversion.chargeFonciereMax;
  const bilan = cf == null ? null : calculerBilanUnique({ ...entrees, foncier: { ...entrees.foncier, prixEur: cf } });
  const negocie = e.prix_negocie_eur;
  const bilanNegocie = negocie != null && Number.isFinite(negocie) && negocie > 0
    ? calculerBilanUnique({ ...entrees, foncier: { ...entrees.foncier, prixEur: negocie } }) : null;
  return { ecarts, chargeFonciereUnique: cf, bilan, inversion: cf == null ? null : inversion, bilanNegocie, manques: bilan ? bilan.manques : [] };
}

/** Charge foncière du moteur unique avec le prix de vente libre et le coût des travaux variés (onglet « Sensibilité », mode unique). */
export function chargeFonciereSensibiliteUnique(e: EntreesBilan, variationPrix: number, variationCout: number): number | null {
  if (calculerBilan(e).chargeFonciere == null) return null; // mêmes hypothèses indispensables que l'onglet d'origine
  return chargeFonciereMaximale(entreesDepuisRebours(hypothesesReboursDepuisSite({
    ...e,
    prix_vente_libre_eur_m2_shab: e.prix_vente_libre_eur_m2_shab! * (1 + variationPrix),
    cout_travaux_eur_m2_sdp: e.cout_travaux_eur_m2_sdp! * (1 + variationCout),
  }), { postesPage: true, encours: true })).chargeFonciereMax;
}

const TERRAIN_VIDE = { rang: 1, idu: 'Terrain', adresse: null, surface_m2: null, hypothesesSpecifiques: {}, charge_fonciere: null, sources: [] } as unknown as TerrainModele;
const POLICE = 'Aptos';
const police = (o: Partial<ExcelJS.Font> = {}): Partial<ExcelJS.Font> => ({ name: POLICE, size: 10.5, color: { argb: 'FF172238' }, ...o });
const FMT_EUR = '#,##0" €"';

/** Ajoute le ou les onglets du moteur unique. Mode « eteint » : ne fait RIEN. */
export function ajouterOngletsMoteurUnique(wb: ExcelJS.Workbook, m: ModeleRapport, mode: ModeBilanMoteurUnique): void {
  if (mode === 'eteint') return;
  const terrains = m.terrains.length ? m.terrains : [TERRAIN_VIDE];
  const calculs = terrains.map((t) => bilanReboursUnique(entreesDepuisJeu(hypothesesTerrain(m, t), t.surface_m2, prixAcquisitionDuTerrain(m, t))));

  const w = wb.addWorksheet(FEUILLE_MOTEUR_UNIQUE, { views: [{ showGridLines: false }] });
  w.columns = [{ width: 52 }, { width: 18 }, { width: 18 }, { width: 16 }, { width: 80 }];
  w.getCell(1, 1).value = mode === 'unique'
    ? 'Charge foncière : calcul du rapport contre moteur de bilan unique (le moteur unique fait foi : onglet « Bilan moteur unique »)'
    : 'Charge foncière : calcul du rapport contre moteur de bilan unique (comparaison ; l’onglet « Bilan » reste le calcul retenu)';
  w.getCell(1, 1).font = police({ bold: true, size: 13 });
  w.getCell(2, 1).value = 'Étapes : (1) même règle que l’onglet « Bilan » ; (2) postes par défaut du bilan promoteur comptés (BET, DO, géomètre, étude de sol, SPS/CT/OPC, extérieurs, divers, taxe d’aménagement, frais de dossier) ; (3) frais financiers : intérêts sur l’encours mensuel au lieu d’un % du CA. Valeurs, pas des formules.';
  w.getCell(2, 1).font = police({ italic: true, size: 9.5 }); w.getCell(2, 1).alignment = { wrapText: true }; w.mergeCells(2, 1, 2, 5); w.getRow(2).height = 42;
  let r = 4;
  terrains.forEach((t, k) => {
    w.getCell(r, 1).value = `Terrain n°${t.rang} — ${t.idu}`; w.getCell(r, 1).font = police({ bold: true, size: 11.5 }); r++;
    ['Indicateur', 'Rapport (onglet « Bilan »)', 'Moteur unique', 'Écart', 'Pourquoi'].forEach((x, j) => { const c = w.getCell(r, j + 1); c.value = x; c.font = police({ bold: true }); });
    r++;
    for (const e of calculs[k].ecarts.ecarts) {
      w.getCell(r, 1).value = e.indicateur;
      ([e.actuel, e.unique, e.ecart] as const).forEach((v, j) => { const c = w.getCell(r, j + 2); if (v !== null) c.value = v; c.numFmt = FMT_EUR; c.font = police(); });
      w.getCell(r, 5).value = e.explication; w.getCell(r, 5).font = police({ size: 9.5 }); w.getCell(r, 5).alignment = { wrapText: true };
      w.getCell(r, 1).font = police();
      r++;
    }
    r++;
  });

  if (mode !== 'unique') return;
  const b = wb.addWorksheet(FEUILLE_BILAN_UNIQUE, { views: [{ showGridLines: false }] });
  b.columns = [{ width: 46 }, { width: 18 }, { width: 70 }, { width: 14 }];
  b.getCell(1, 1).value = 'Bilan promoteur — moteur de bilan unique, au prix de la charge foncière maximale'; b.getCell(1, 1).font = police({ bold: true, size: 13 });
  b.getCell(2, 1).value = '« [H] » : valeur par défaut du moteur (hypothèse à confirmer), sinon saisie ou calculée. Montants HT.'; b.getCell(2, 1).font = police({ italic: true, size: 9.5 });
  let l = 4;
  terrains.forEach((t, k) => {
    const c = calculs[k];
    b.getCell(l, 1).value = `Terrain n°${t.rang} — ${t.idu}`; b.getCell(l, 1).font = police({ bold: true, size: 11.5 }); l++;
    if (!c.bilan) { b.getCell(l, 1).value = 'Bilan incomplet : hypothèses indispensables à renseigner (voir l’onglet « Bilan »).'; b.getCell(l, 1).font = police({ italic: true }); l += 2; return; }
    ['Poste', 'Montant HT', 'Mode de calcul', 'Provenance'].forEach((x, j) => { const cc = b.getCell(l, j + 1); cc.value = x; cc.font = police({ bold: true }); });
    l++;
    const ligne = (libelle: string, valeur: number, formule: string, source: string, gras = false) => {
      b.getCell(l, 1).value = libelle; b.getCell(l, 1).font = police({ bold: gras });
      b.getCell(l, 2).value = valeur; b.getCell(l, 2).numFmt = FMT_EUR; b.getCell(l, 2).font = police({ bold: gras });
      b.getCell(l, 3).value = formule; b.getCell(l, 3).font = police({ size: 9.5 });
      b.getCell(l, 4).value = source === 'defaut' ? '[H] défaut' : source; b.getCell(l, 4).font = police({ size: 9.5 });
      l++;
    };
    for (const x of c.bilan.recettes) ligne(x.libelle, x.montantHT.valeur, x.montantHT.formule, x.montantHT.source);
    for (const x of c.bilan.couts) if (x.montantHT.valeur !== 0) ligne(x.libelle, x.montantHT.valeur, x.montantHT.formule, x.montantHT.source);
    const i = c.bilan.indicateurs;
    ligne('Chiffre d’affaires HT', i.caHT.valeur, i.caHT.formule, 'calcule', true);
    ligne('Prix de revient HT', i.prixRevientHT.valeur, i.prixRevientHT.formule, 'calcule', true);
    ligne('Marge nette', i.margeNette.valeur, i.margeNette.formule, 'calcule', true);
    ligne('Charge foncière admissible (moteur unique)', c.chargeFonciereUnique ?? 0, 'inversion : marge nette = marge cible × CA HT', 'calcule', true);
    l++;
  });
}

// ── BILAN-BASCULE-2 — onglets « Bilan » et « Sensibilité » en VALEURS du moteur unique (mode « unique ») ──

const FMT_PCT = '0.0" %"';
const provenance = (source: string) => (source === 'defaut' ? '[H] défaut du moteur' : source === 'saisi' ? 'saisi' : 'calculé');
export const NOTE_VALEURS_UNIQUE = 'Valeurs calculées par le moteur de bilan unique au moment de l’export (intérêts sur l’encours mensuel, postes par défaut du bilan promoteur). '
  + 'Ce ne sont pas des formules : modifier l’onglet « Hypothèses » ne les recalcule pas (réexporter depuis Mimmoza). « [H] » = valeur par défaut du moteur, à confirmer.';

/** Onglet « Bilan » en mode « unique » : par terrain, poste, montant HT, mode de calcul (texte) et provenance. */
export function ajouterFeuilleBilanValeursUnique(wb: ExcelJS.Workbook, m: ModeleRapport, nomFeuille: string, pageSetup: Partial<ExcelJS.PageSetup>, pied: string): void {
  const terrains = m.terrains.length ? m.terrains : [TERRAIN_VIDE];
  const b = wb.addWorksheet(nomFeuille, { views: [{ showGridLines: false }], pageSetup });
  b.headerFooter.oddFooter = pied;
  b.columns = [{ width: 46 }, { width: 18 }, { width: 72 }, { width: 22 }];
  b.getCell(1, 1).value = 'Bilan promoteur — moteur de bilan unique (charge foncière admissible)'; b.getCell(1, 1).font = police({ bold: true, size: 13 });
  b.getCell(2, 1).value = NOTE_VALEURS_UNIQUE + (m.noteBilanIdentique ? ` ${m.noteBilanIdentique}` : '');
  b.getCell(2, 1).font = police({ italic: true, size: 9.5 }); b.getCell(2, 1).alignment = { wrapText: true }; b.mergeCells(2, 1, 2, 4); b.getRow(2).height = 44;
  let l = 4;
  const ligne = (libelle: string, valeur: number | null, formule: string, source: string, o: { gras?: boolean; fmt?: string } = {}) => {
    b.getCell(l, 1).value = libelle; b.getCell(l, 1).font = police({ bold: o.gras });
    if (valeur !== null) { b.getCell(l, 2).value = valeur; b.getCell(l, 2).numFmt = o.fmt ?? FMT_EUR; }
    b.getCell(l, 2).font = police({ bold: o.gras }); b.getCell(l, 2).alignment = { horizontal: 'right' };
    b.getCell(l, 3).value = formule; b.getCell(l, 3).font = police({ size: 9.5 }); b.getCell(l, 3).alignment = { wrapText: true };
    b.getCell(l, 4).value = source; b.getCell(l, 4).font = police({ size: 9.5 });
    l++;
  };
  const sousTitre = (t: string) => { b.getCell(l, 1).value = t; b.getCell(l, 1).font = police({ bold: true, size: 11 }); l++; };
  terrains.forEach((t) => {
    const e = entreesDepuisJeu(hypothesesTerrain(m, t), t.surface_m2, prixAcquisitionDuTerrain(m, t));
    const c = bilanReboursUnique(e);
    b.getCell(l, 1).value = `Terrain n°${t.rang} — ${t.assiette ? `assiette ${t.assiette.idus.join(' + ')}` : t.idu}${t.adresse ? ` (${t.adresse.split(',')[0]})` : ''}`; b.getCell(l, 1).font = police({ bold: true, size: 11.5 }); l++;
    if (!c.bilan || !c.inversion) {
      b.getCell(l, 1).value = 'Bilan incomplet : hypothèses indispensables à renseigner (onglet « Hypothèses »). Pas de charge foncière.';
      b.getCell(l, 1).font = police({ italic: true, color: { argb: 'FFB91C1C' } }); l++;
      for (const q of c.manques) { b.getCell(l, 1).value = `· ${q}`; b.getCell(l, 1).font = police({ size: 9.5 }); l++; }
      l++; return;
    }
    ['Poste', 'Montant HT', 'Mode de calcul', 'Provenance'].forEach((x, j) => { const cc = b.getCell(l, j + 1); cc.value = x; cc.font = police({ bold: true }); });
    l++;
    const r = c.bilan, i = r.indicateurs;
    sousTitre('Chiffre d’affaires');
    for (const x of r.recettes) ligne(x.libelle, x.montantHT.valeur, x.montantHT.formule, provenance(x.montantHT.source));
    ligne('Chiffre d’affaires HT', i.caHT.valeur, i.caHT.formule, 'calculé', { gras: true });
    ligne('Chiffre d’affaires TTC', i.caTTC.valeur, i.caTTC.formule, 'calculé');
    sousTitre('Coûts (au prix de la charge foncière admissible)');
    for (const x of r.couts) if (x.montantHT.valeur !== 0) ligne(x.libelle, x.montantHT.valeur, x.montantHT.formule, provenance(x.montantHT.source));
    ligne('Prix de revient HT', i.prixRevientHT.valeur, i.prixRevientHT.formule, 'calculé', { gras: true });
    sousTitre('Résultat');
    ligne('Marge nette', i.margeNette.valeur, i.margeNette.formule, 'calculé', { gras: true });
    ligne('Marge nette en % du CA', i.margeSurCaPct.valeur, i.margeSurCaPct.formule, 'calculé', { fmt: FMT_PCT });
    ligne('Charge foncière admissible', c.chargeFonciereUnique, c.inversion.formule, `calculé (marge cible ${c.inversion.margeCiblePctCa} % du CA${c.inversion.margeCibleSource === 'defaut' ? ' [H]' : ''})`, { gras: true });
    ligne('Charge foncière par m² de terrain', c.inversion.parM2Terrain, 'charge foncière ÷ surface du terrain', c.inversion.parM2Terrain === null ? 'surface du terrain inconnue' : 'calculé');
    ligne('Charge foncière par m² de SDP', c.inversion.parM2Sdp, 'charge foncière ÷ SDP', c.inversion.parM2Sdp === null ? 'SDP inconnue' : 'calculé');
    if (t.charge_fonciere != null) ligne('Charge foncière annoncée dans le rapport (référence)', t.charge_fonciere, 'valeur du rapport de mission, non recalculée', 'rapport');
    if (c.bilanNegocie) {
      const n = c.bilanNegocie.indicateurs;
      sousTitre('Au prix d’acquisition négocié');
      ligne('Prix d’acquisition négocié', e.prix_negocie_eur, 'repris des hypothèses', 'saisi');
      ligne('Marge réelle', n.margeNette.valeur, n.margeNette.formule, 'calculé', { gras: true });
      ligne('Marge réelle en % du CA', n.margeSurCaPct.valeur, n.margeSurCaPct.formule, 'calculé', { fmt: FMT_PCT });
    }
    if (r.avertissements.length) {
      sousTitre('À savoir (moteur unique)');
      for (const a of r.avertissements) { b.getCell(l, 1).value = `· ${a}`; b.getCell(l, 1).font = police({ size: 9.5 }); b.mergeCells(l, 1, l, 4); b.getCell(l, 1).alignment = { wrapText: true }; l++; }
    }
    l++;
  });
}

/** Onglet « Sensibilité » en mode « unique » : mêmes variations, charges foncières du moteur unique en valeurs. */
export function ajouterFeuilleSensibiliteValeursUnique(wb: ExcelJS.Workbook, m: ModeleRapport, nomFeuille: string, variations: readonly number[], pageSetup: Partial<ExcelJS.PageSetup>, pied: string): void {
  const t1 = m.terrains.length ? m.terrains[0] : TERRAIN_VIDE;
  const e1 = entreesDepuisJeu(hypothesesTerrain(m, t1), t1.surface_m2);
  const s = wb.addWorksheet(nomFeuille, { views: [{ showGridLines: false }], pageSetup });
  s.headerFooter.oddFooter = pied;
  s.columns = [{ width: 3 }, { width: 30 }, ...variations.map(() => ({ width: 18 }))];
  s.getCell(1, 2).value = `Sensibilité — charge foncière admissible du terrain n°${t1.rang} (${t1.idu}), moteur de bilan unique`; s.getCell(1, 2).font = police({ bold: true, size: 13 });
  s.getCell(2, 2).value = 'Lignes : variation du prix de vente libre. Colonnes : variation du coût des travaux. Valeurs calculées à l’export par le moteur unique (pas des formules). '
    + 'La case centrale (0 % / 0 %) est égale à la charge foncière de l’onglet « Bilan ». Vide tant qu’une hypothèse indispensable manque.';
  s.getCell(2, 2).font = police({ italic: true, size: 9.5 }); s.getCell(2, 2).alignment = { wrapText: true }; s.mergeCells(2, 2, 2, 2 + variations.length); s.getRow(2).height = 40;
  const LS = 4;
  s.getCell(LS, 2).value = 'Prix de vente ↓  /  Coût des travaux →'; s.getCell(LS, 2).font = police({ bold: true });
  const fmtVar = '+0%;-0%;0%';
  variations.forEach((dc, j) => { const c = s.getCell(LS, 3 + j); c.value = dc; c.numFmt = fmtVar; c.font = police({ bold: true }); c.alignment = { horizontal: 'center' }; });
  variations.forEach((dp, i) => {
    const ligne = LS + 1 + i;
    const v = s.getCell(ligne, 2); v.value = dp; v.numFmt = fmtVar; v.font = police({ bold: true }); v.alignment = { horizontal: 'center' };
    variations.forEach((dc, j) => {
      const c = s.getCell(ligne, 3 + j);
      const cf = chargeFonciereSensibiliteUnique(e1, dp, dc);
      if (cf !== null) c.value = cf;
      c.numFmt = FMT_EUR; c.alignment = { horizontal: 'right' };
      c.font = police({ bold: dp === 0 && dc === 0, ...(cf !== null && cf < 0 ? { color: { argb: 'FFB91C1C' } } : {}) });
    });
  });
}
