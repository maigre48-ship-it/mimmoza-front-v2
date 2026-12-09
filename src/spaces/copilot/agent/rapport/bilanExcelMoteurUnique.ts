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
// Le moteur unique est lu sans modification (ombre.ts, inversion.ts, moteur.ts).
// =============================================================================
import type ExcelJS from 'exceljs';
import { hypothesesTerrain, type ModeleRapport, type Nombre, type TerrainModele } from './rapportModele.ts';
import { calculerBilan, entreesDepuisJeu, type EntreesBilan } from './bilanCalcul.ts';
import { entreesDepuisRebours, ombreRebours, type EntreeJournalOmbre, type HypothesesRebours } from '../../../../../supabase/functions/_shared/finance/bilan/ombre.ts';
import { chargeFonciereMaximale } from '../../../../../supabase/functions/_shared/finance/bilan/inversion.ts';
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
}

/** Calcul pur, par terrain : sert à l'onglet et aux tests. */
export function bilanReboursUnique(e: EntreesBilan): BilanReboursUnique {
  const ancien = calculerBilan(e);
  const h = hypothesesReboursDepuisSite(e);
  const ecarts = ombreRebours('bilanCalcul', h, { ca: ancien.ca, coutsHorsFoncier: ancien.coutsHorsFoncier, chargeFonciere: ancien.chargeFonciere });
  if (ancien.chargeFonciere == null) return { ecarts, chargeFonciereUnique: null, bilan: null };
  const entrees = entreesDepuisRebours(h, { postesPage: true, encours: true });
  const cf = chargeFonciereMaximale(entrees).chargeFonciereMax;
  const bilan = cf == null ? null : calculerBilanUnique({ ...entrees, foncier: { ...entrees.foncier, prixEur: cf } });
  return { ecarts, chargeFonciereUnique: cf, bilan };
}

const TERRAIN_VIDE = { rang: 1, idu: 'Terrain', adresse: null, surface_m2: null, hypothesesSpecifiques: {}, charge_fonciere: null, sources: [] } as unknown as TerrainModele;
const POLICE = 'Aptos';
const police = (o: Partial<ExcelJS.Font> = {}): Partial<ExcelJS.Font> => ({ name: POLICE, size: 10.5, color: { argb: 'FF172238' }, ...o });
const FMT_EUR = '#,##0" €"';

/** Ajoute le ou les onglets du moteur unique. Mode « eteint » : ne fait RIEN. */
export function ajouterOngletsMoteurUnique(wb: ExcelJS.Workbook, m: ModeleRapport, mode: ModeBilanMoteurUnique): void {
  if (mode === 'eteint') return;
  const terrains = m.terrains.length ? m.terrains : [TERRAIN_VIDE];
  const calculs = terrains.map((t) => bilanReboursUnique(entreesDepuisJeu(hypothesesTerrain(m, t), t.surface_m2)));

  const w = wb.addWorksheet(FEUILLE_MOTEUR_UNIQUE, { views: [{ showGridLines: false }] });
  w.columns = [{ width: 52 }, { width: 18 }, { width: 18 }, { width: 16 }, { width: 80 }];
  w.getCell(1, 1).value = mode === 'unique'
    ? 'Charge foncière : calcul du rapport contre moteur de bilan unique (le moteur unique fait foi : onglet « Bilan moteur unique »)'
    : 'Charge foncière : calcul du rapport contre moteur de bilan unique (comparaison ; l’onglet « Bilan » reste le calcul retenu)';
  w.getCell(1, 1).font = police({ bold: true, size: 13 });
  w.getCell(2, 1).value = 'Étapes : (1) même règle que l’onglet « Bilan » ; (2) postes de la page Bilan promoteur comptés par défaut (BET, DO, géomètre, étude de sol, SPS/CT/OPC, extérieurs, divers, taxe d’aménagement, frais de dossier) ; (3) frais financiers : intérêts sur l’encours mensuel au lieu d’un % du CA. Valeurs, pas des formules.';
  w.getCell(2, 1).font = police({ italic: true, size: 9.5 }); w.getCell(2, 1).alignment = { wrapText: true }; w.mergeCells(2, 1, 2, 5); w.getRow(2).height = 42;
  let r = 4;
  terrains.forEach((t, k) => {
    w.getCell(r, 1).value = `Terrain n°${t.rang} — ${t.idu}`; w.getCell(r, 1).font = police({ bold: true, size: 11.5 }); r++;
    ['Indicateur', 'Rapport (onglet Bilan)', 'Moteur unique', 'Écart', 'Pourquoi'].forEach((x, j) => { const c = w.getCell(r, j + 1); c.value = x; c.font = police({ bold: true }); });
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
