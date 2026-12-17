// src/spaces/copilot/rendu/export/bilanTresorerieExcel.ts
// =============================================================================
// BANQUE-TABLEUR-1 — Classeur Excel « Dossier banque — bilan et trésorerie », pour la banque qui retravaille les chiffres.
// Même bibliothèque que l'export Excel du rapport (exceljs, agent/rapport/bilanExcel.ts). Généré dans le navigateur
// (exporterBilanTresorerie.ts) ; ce module est PUR (aucun réseau, aucune horloge, aucun DOM ; testé par node --test).
// Onglets : Synthèse → Bilan → Trésorerie mensuelle → Trimestres → Hypothèses et sources.
// Règles : tous les montants viennent du bilan transmis et de la trésorerie rejouée et contrôlée à l'euro
// (dossierBanqueFinancement.ts) ; aucune valeur estimée. Montants = NOMBRES au format monétaire ; totaux = FORMULES
// Excel, chacune avec sa valeur en cache (égale au total du moteur, vérifié par les tests) ; Excel recalcule à
// l'ouverture. Trésorerie indisponible : l'onglet le dit, sans aucun chiffre. Seuils : « seuil de vigilance Mimmoza ».
// BANQUE-MOTEUR-FRONT-1 : trésorerie transmise par l'outil (BANQUE-MOTEUR-1) → indicateurs transmis, mois et natures
// transmis (affichage.tresorerie_mensuelle) et contrôle VEFA du moteur ; sans ces champs, classeur inchangé.
// =============================================================================
import ExcelJS from 'exceljs';
import type { BilanProjet, DonneesProjet } from './donneesProjet.ts';
import { dateFr } from './etudeMarcheDocument.ts';
import { apostrophes, libelleRecours, nomFichierSur, NON_RENSEIGNE, sansSigma, SOURCE_CALCUL_MIMMOZA, sourceLisible } from './documentExport.ts';
import { libProvenance, valeurHyp } from './dossierBanque.ts';
/** BANQUE-RECETTE-1 : libellés et formules du moteur, écrits comme dans le dossier PDF / Word (« d’acquisition », « somme des lignes »). */
// BANQUE-DECISIONS-1 : « Durée de purge des recours » → « Durée des délais de recours » (libelleRecours, au rendu).
const lib = (t: string): string => apostrophes(sansSigma(libelleRecours(t)));
import {
  LIB_SEUIL_MIMMOZA, NATURES_DECAISSEMENT, vigilanceVefaOutil, type IndicateursTresorerie, PLAFONDS_VEFA_R261_14, REFERENCE_R261_14, SEUILS_COMITE, periodeCourte, planFinancement, ratioPct,
  calculPrecommercialisation, montantPrecommercialisationRetenu, tauxPrecommercialisation, tresorerieMensuelle, type OptionsFinancement, type TresorerieMensuelleTableur,
  LIB_VENTES_SUPPOSEES, libSeuilRythmeVentes, hypotheseBilanDuMoteur,
} from './dossierBanqueFinancement.ts';

export const TITRE_CLASSEUR = 'Dossier banque — bilan et trésorerie';
export const ONGLETS = {
  synthese: 'Synthèse', bilan: 'Bilan', tresorerie: 'Trésorerie mensuelle', trimestres: 'Trimestres', hypotheses: 'Hypothèses et sources',
} as const;
/** Format monétaire français (séparateur de milliers selon la langue d'Excel ; symbole € après le nombre). */
export const FORMAT_EUR = '#,##0" €";-#,##0" €";0" €"';
export const FORMAT_PCT = '0.0%';
export const FORMAT_MOIS = 'mmmm yyyy';
export const TEXTE_TRESORERIE_INDISPONIBLE = 'Trésorerie mensuelle : non renseignée — bilan incomplet ou écart de contrôle';
export const TEXTE_BILAN_INDISPONIBLE = 'Bilan : non renseigné (bilan détaillé non calculé)';

const VIOLET = 'FF6D5DFC', TITRE = 'FF233451', GRIS = 'FF5B5F78', FOND_TITRE = 'FFF1EFFF', FOND_TOTAL = 'FFF3F4F6';
const POLICE = 'Aptos';
const police = (o: Partial<ExcelJS.Font> = {}): Partial<ExcelJS.Font> => ({ name: POLICE, size: 10, color: { argb: 'FF172238' }, ...o });
const SRC = SOURCE_CALCUL_MIMMOZA;
const SRC_T = 'calcul de trésorerie mensuel Mimmoza';

/** Colonne Excel (1 → A, 27 → AA). */
export function lettre(n: number): string {
  let s = '';
  for (let x = n; x > 0; x = Math.floor((x - 1) / 26)) s = String.fromCharCode(65 + ((x - 1) % 26)) + s;
  return s;
}
const ref = (feuille: string, adr: string) => `'${feuille}'!${adr}`;

/** Adresses des cellules clés (pour les tests et le journal). */
export interface PlanClasseur {
  readonly bilan: { readonly caHt: string | null; readonly coutTotal: string | null; readonly resultat: string | null; readonly marge: string | null; readonly natures: Readonly<Record<string, string>> };
  readonly tresorerie: {
    readonly premiereLigne: number; readonly derniereLigne: number; readonly ligneTotal: number;
    /** Colonne de chaque flux / stock (lettre). */
    readonly colonnes: Readonly<Record<string, string>>;
    readonly besoinMax: string | null;
  } | null;
  readonly trimestres: { readonly premiereLigne: number; readonly derniereLigne: number; readonly ligneTotal: number; readonly colonnes: Readonly<Record<string, string>> } | null;
}

function titreFeuille(s: ExcelJS.Worksheet, titre: string, sousTitre: string, largeur: number) {
  s.mergeCells(1, 1, 1, Math.max(2, largeur));
  const t = s.getCell(1, 1); t.value = titre; t.font = police({ bold: true, size: 14, color: { argb: TITRE } });
  t.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: FOND_TITRE } };
  s.mergeCells(2, 1, 2, Math.max(2, largeur));
  const st = s.getCell(2, 1); st.value = sousTitre; st.font = police({ italic: true, color: { argb: GRIS } }); st.alignment = { wrapText: true, vertical: 'top' };
  s.getRow(2).height = 30;
}
function entete(s: ExcelJS.Worksheet, ligne: number, tete: readonly string[]) {
  tete.forEach((h, i) => {
    const c = s.getCell(ligne, i + 1); c.value = h; c.font = police({ bold: true, color: { argb: 'FFFFFFFF' } });
    c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: VIOLET } }; c.alignment = { wrapText: true, vertical: 'middle' };
  });
  s.getRow(ligne).height = 30;
}
function texte(s: ExcelJS.Worksheet, ligne: number, col: number, v: string, o: Partial<ExcelJS.Font> = {}) {
  const c = s.getCell(ligne, col); c.value = v; c.font = police(o); c.alignment = { wrapText: true, vertical: 'top' }; return c;
}
function montant(s: ExcelJS.Worksheet, ligne: number, col: number, v: number, gras = false) {
  const c = s.getCell(ligne, col); c.value = v; c.numFmt = FORMAT_EUR; c.font = police({ bold: gras }); return c;
}
function formule(s: ExcelJS.Worksheet, ligne: number, col: number, f: string, resultat: number, fmt = FORMAT_EUR, gras = true) {
  const c = s.getCell(ligne, col); c.value = { formula: f, result: resultat }; c.numFmt = fmt; c.font = police({ bold: gras }); return c;
}
function ligneTotal(s: ExcelJS.Worksheet, ligne: number, n: number) {
  for (let k = 1; k <= n; k++) { const c = s.getCell(ligne, k); c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: FOND_TOTAL } }; c.border = { top: { style: 'thin', color: { argb: GRIS } } }; }
}
const pctTexte = (v: number | null) => (v === null ? NON_RENSEIGNE : `${String(v).replace('.', ',')} %`);

/* ───────────────────────── Onglet Bilan ───────────────────────── */

function ongletBilan(wb: ExcelJS.Workbook, b: BilanProjet | null, t: TresorerieMensuelleTableur, titreProjet: string): PlanClasseur['bilan'] {
  const s = wb.addWorksheet(ONGLETS.bilan, { views: [{ state: 'frozen', ySplit: 4 }] });
  s.columns = [{ width: 44 }, { width: 22 }, { width: 52 }, { width: 18 }, { width: 34 }];
  const vide = { caHt: null, coutTotal: null, resultat: null, marge: null, natures: {} };
  if (!b || b.etat !== 'complet' || b.caHt === null || b.coutTotal === null || b.resultat === null) {
    titreFeuille(s, `Bilan promoteur — ${titreProjet}`, 'Montants HT.', 5);
    texte(s, 4, 1, TEXTE_BILAN_INDISPONIBLE, { bold: true });
    return vide;
  }
  const src = `${SRC}${b.calculeLe ? `, calcul du ${dateFr(b.calculeLe)}` : ''}`;
  titreFeuille(s, `Bilan promoteur — ${titreProjet}`, `Montants HT en euros. Source : ${src}. Chaque poste porte sa formule de calcul ; les totaux sont des formules Excel.`, 5);
  entete(s, 4, ['Poste', 'Nature', 'Formule (calcul du poste)', 'Montant HT', 'Source']);
  let l = 5;
  // ── Chiffre d'affaires ──
  texte(s, l++, 1, 'Chiffre d’affaires', { bold: true, color: { argb: TITRE } });
  const debCa = l;
  for (const r of b.recettes) {
    texte(s, l, 1, lib(r.libelle)); texte(s, l, 2, 'Recette'); texte(s, l, 3, lib(r.formule || '—')); montant(s, l, 4, r.montant_ht_eur); texte(s, l, 5, src); l++;
  }
  let caAdr: string;
  if (b.recettes.length) {
    texte(s, l, 1, 'Chiffre d’affaires HT', { bold: true }); texte(s, l, 3, 'somme des recettes');
    formule(s, l, 4, `SUM(D${debCa}:D${l - 1})`, b.caHt); ligneTotal(s, l, 5); caAdr = `D${l}`; l++;
  } else {
    texte(s, l, 1, 'Chiffre d’affaires HT', { bold: true }); texte(s, l, 3, 'total transmis par le bilan (détail des recettes non transmis)');
    montant(s, l, 4, b.caHt, true); texte(s, l, 5, src); ligneTotal(s, l, 5); caAdr = `D${l}`; l++;
  }
  l++;
  // ── Coûts, par nature ──
  texte(s, l++, 1, 'Coûts (prix de revient)', { bold: true, color: { argb: TITRE } });
  const sectionDe = (p: BilanProjet['postes'][number]): string | null => {
    const brut = (p as { section?: unknown }).section;
    if (typeof brut === 'string') return brut;
    const c = t.etat === 'ok' && t.resultat ? t.resultat.couts.find((x) => x.libelle === p.label) : undefined;
    return c ? c.section : null;
  };
  const libNature: Record<string, string> = { ...Object.fromEntries(NATURES_DECAISSEMENT.map((n) => [n.cle, n.libelle])), financier: 'Frais financiers' };
  const ordre = [...NATURES_DECAISSEMENT.map((n) => n.cle), 'financier'];
  const sections = b.postes.map(sectionDe);
  const natures: Record<string, string> = {};
  let coutAdr: string;
  if (b.postes.length && sections.every((x) => x !== null && ordre.includes(x))) {
    const sousTotaux: string[] = [];
    for (const k of ordre) {
      const postes = b.postes.filter((_, i) => sections[i] === k);
      if (!postes.length) continue;
      const deb = l;
      for (const p of postes) { texte(s, l, 1, lib(p.label)); texte(s, l, 2, libNature[k]); texte(s, l, 3, lib(p.formule || '—')); montant(s, l, 4, p.montant_eur); texte(s, l, 5, src); l++; }
      texte(s, l, 1, `Total ${libNature[k].toLowerCase()}`, { bold: true }); texte(s, l, 2, libNature[k]); texte(s, l, 3, 'somme des postes de la nature');
      formule(s, l, 4, `SUM(D${deb}:D${l - 1})`, postes.reduce((x, p) => x + p.montant_eur, 0)); ligneTotal(s, l, 5);
      natures[k] = `D${l}`; sousTotaux.push(`D${l}`); l++;
    }
    texte(s, l, 1, 'Coût total HT (prix de revient)', { bold: true }); texte(s, l, 3, 'somme des totaux par nature');
    formule(s, l, 4, sousTotaux.join('+'), b.coutTotal); ligneTotal(s, l, 5); coutAdr = `D${l}`; l++;
  } else if (b.postes.length) {
    const deb = l;
    for (const p of b.postes) { texte(s, l, 1, lib(p.label)); texte(s, l, 2, '—'); texte(s, l, 3, lib(p.formule || '—')); montant(s, l, 4, p.montant_eur); texte(s, l, 5, src); l++; }
    texte(s, l, 1, 'Coût total HT (prix de revient)', { bold: true }); texte(s, l, 3, 'somme des postes');
    formule(s, l, 4, `SUM(D${deb}:D${l - 1})`, b.postes.reduce((x, p) => x + p.montant_eur, 0)); ligneTotal(s, l, 5); coutAdr = `D${l}`; l++;
  } else {
    texte(s, l, 1, 'Coût total HT (prix de revient)', { bold: true }); texte(s, l, 3, 'total transmis par le bilan (détail des postes non transmis)');
    montant(s, l, 4, b.coutTotal, true); texte(s, l, 5, src); ligneTotal(s, l, 5); coutAdr = `D${l}`; l++;
  }
  l++;
  texte(s, l, 1, 'Résultat (marge avant impôt)', { bold: true }); texte(s, l, 3, 'chiffre d’affaires HT − coût total HT');
  formule(s, l, 4, `${caAdr}-${coutAdr}`, b.resultat); ligneTotal(s, l, 5); const resAdr = `D${l}`; l++;
  let margeAdr: string | null = null;
  if (b.caHt > 0) {
    texte(s, l, 1, 'Marge / chiffre d’affaires HT', { bold: true }); texte(s, l, 3, 'résultat ÷ chiffre d’affaires HT');
    formule(s, l, 4, `${resAdr}/${caAdr}`, b.resultat / b.caHt, FORMAT_PCT); margeAdr = `D${l}`; l++;
  }
  if (b.caTtc !== null) { texte(s, l, 1, 'Chiffre d’affaires TTC'); texte(s, l, 3, 'transmis par le bilan'); montant(s, l, 4, b.caTtc); texte(s, l, 5, src); l++; }
  if (b.tvaCollectee !== null) { texte(s, l, 1, 'TVA collectée'); texte(s, l, 3, 'transmise par le bilan'); montant(s, l, 4, b.tvaCollectee); texte(s, l, 5, src); l++; }
  l++;
  texte(s, l, 1, 'Résultat avant impôt sur les sociétés ; TVA et son préfinancement non modélisés dans la trésorerie.', { italic: true, color: { argb: GRIS } });
  return { caHt: caAdr, coutTotal: coutAdr, resultat: resAdr, marge: margeAdr, natures };
}

/* ───────────────────────── Onglet Trésorerie mensuelle ───────────────────────── */

const fluxNet = (m: { encaissements: number; decaissements: number; fraisHorsInterets: number; interets: number }) => m.encaissements - m.decaissements - m.fraisHorsInterets - m.interets;

function ongletTresorerie(wb: ExcelJS.Workbook, t: TresorerieMensuelleTableur, titreProjet: string): PlanClasseur['tresorerie'] {
  const s = wb.addWorksheet(ONGLETS.tresorerie, { views: [{ state: 'frozen', xSplit: 2, ySplit: 4 }] });
  if (t.etat !== 'ok') {
    titreFeuille(s, `Trésorerie mensuelle — ${titreProjet}`, 'Montants HT en euros.', 6);
    texte(s, 4, 1, `${TEXTE_TRESORERIE_INDISPONIBLE} (${t.motif}).`, { bold: true });
    s.getColumn(1).width = 110;
    return null;
  }
  const sous = t.debutOperation !== null && t.origineDate === 'dates_declarees'
    ? `Mois réels placés à partir des dates déclarées du foncier et du permis (annexe A du dossier), date prévue de démarrage des travaux non déclarée : affichage seulement (mêmes durées du calcul, mois translatés, montants inchangés). Montants HT en euros. Source : ${SRC_T}.`
    : t.debutOperation !== null
    ? `Mois réels : premier mois des travaux = date prévue de démarrage des travaux ${t.origineDate === 'declaree' ? 'déclarée par l’utilisateur (annexe A du dossier)' : 'fournie'} ; phases antérieures remontées avec les durées du calcul. Montants HT en euros. Source : ${SRC_T}.`
    : `Mois relatifs (mois 1 = premier mois de l’opération) : date prévue de démarrage des travaux non renseignée. Montants HT en euros. Source : ${SRC_T}.`;
  type Col = { cle: string; titre: string; largeur: number };
  const cols: Col[] = [{ cle: 'rang', titre: 'N° du mois', largeur: 8 }, { cle: 'mois', titre: 'Mois', largeur: 16 }, { cle: 'encaissements', titre: 'Encaissements (ventes HT)', largeur: 16 }];
  for (const n of t.natures ?? []) cols.push({ cle: `nature:${n.cle}`, titre: `Décaissements — ${n.libelle.toLowerCase()}`, largeur: 16 });
  cols.push(
    { cle: 'decaissements', titre: t.natures ? 'Total des décaissements de l’opération' : 'Décaissements de l’opération (toutes natures)', largeur: 17 },
    { cle: 'fraisHorsInterets', titre: 'Frais financiers hors intérêts', largeur: 15 }, { cle: 'interets', titre: 'Intérêts du crédit', largeur: 14 },
    { cle: 'flux', titre: 'Flux net du mois (avant apports et crédit)', largeur: 17 }, { cle: 'cumul', titre: 'Cumul des flux nets', largeur: 17 },
    { cle: 'apports', titre: 'Apports de fonds propres', largeur: 15 }, { cle: 'tirages', titre: 'Tirages du crédit', largeur: 15 },
    { cle: 'remboursements', titre: 'Remboursements du crédit', largeur: 15 }, { cle: 'distributions', titre: 'Restitution des fonds propres', largeur: 15 },
    { cle: 'encoursFin', titre: 'Encours du crédit fin de mois', largeur: 15 }, { cle: 'tresorerieFin', titre: 'Trésorerie disponible fin de mois', largeur: 15 },
    { cle: 'avancement', titre: 'Avancement des travaux', largeur: 12 }, { cle: 'ventes', titre: 'Ventes cumulées', largeur: 12 },
  );
  const C: Record<string, string> = Object.fromEntries(cols.map((c, i) => [c.cle, lettre(i + 1)]));
  const idx = (cle: string) => cols.findIndex((c) => c.cle === cle) + 1;
  s.columns = cols.map((c) => ({ width: c.largeur }));
  titreFeuille(s, `Trésorerie mensuelle — ${titreProjet}`, sous, cols.length);
  entete(s, 4, cols.map((c) => c.titre));
  const L0 = 5;
  const nat = t.natures ?? [];
  let cumul = 0, plusBas = 0;
  t.mois.forEach((m, i) => {
    const l = L0 + i;
    s.getCell(l, 1).value = m.rang; s.getCell(l, 1).font = police();
    const cm = s.getCell(l, 2);
    if (m.date) { cm.value = new Date(Date.UTC(Number(m.date.slice(0, 4)), Number(m.date.slice(5, 7)) - 1, 1)); cm.numFmt = FORMAT_MOIS; } else cm.value = m.libelle;
    cm.font = police();
    montant(s, l, idx('encaissements'), m.encaissements);
    nat.forEach((n, k) => montant(s, l, idx(`nature:${n.cle}`), m.natures[k]));
    if (nat.length) formule(s, l, idx('decaissements'), `SUM(${C[`nature:${nat[0].cle}`]}${l}:${C[`nature:${nat[nat.length - 1].cle}`]}${l})`, m.decaissements, FORMAT_EUR, false);
    else montant(s, l, idx('decaissements'), m.decaissements);
    montant(s, l, idx('fraisHorsInterets'), m.fraisHorsInterets); montant(s, l, idx('interets'), m.interets);
    const flux = fluxNet(m);
    cumul += flux; plusBas = Math.min(plusBas, cumul);
    formule(s, l, idx('flux'), `${C.encaissements}${l}-${C.decaissements}${l}-${C.fraisHorsInterets}${l}-${C.interets}${l}`, flux, FORMAT_EUR, false);
    formule(s, l, idx('cumul'), i === 0 ? `${C.flux}${l}` : `${C.cumul}${l - 1}+${C.flux}${l}`, cumul, FORMAT_EUR, false);
    montant(s, l, idx('apports'), m.apports); montant(s, l, idx('tirages'), m.tirages); montant(s, l, idx('remboursements'), m.remboursements);
    montant(s, l, idx('distributions'), m.distributions); montant(s, l, idx('encoursFin'), m.encoursFin); montant(s, l, idx('tresorerieFin'), m.tresorerieFin);
    const av = s.getCell(l, idx('avancement')); av.value = m.avancementTravauxPct / 100; av.numFmt = FORMAT_PCT; av.font = police();
    const ve = s.getCell(l, idx('ventes')); ve.value = m.ventesCumuleesPct / 100; ve.numFmt = FORMAT_PCT; ve.font = police();
  });
  const L1 = L0 + t.mois.length - 1, LT = L1 + 1;
  texte(s, LT, 1, 'Total', { bold: true }); s.mergeCells(LT, 1, LT, 2);
  const sommes: [string, number][] = [
    ['encaissements', t.cibles.encaissements], ['decaissements', t.cibles.decaissements], ['fraisHorsInterets', t.cibles.fraisHorsInterets], ['interets', t.cibles.interets],
    ['apports', t.cibles.apports], ['tirages', t.cibles.tirages], ['remboursements', t.cibles.remboursements], ['distributions', t.cibles.distributions],
    ...nat.map((n): [string, number] => [`nature:${n.cle}`, n.total]),
  ];
  for (const [cle, v] of sommes) formule(s, LT, idx(cle), `SUM(${C[cle]}${L0}:${C[cle]}${L1})`, v);
  formule(s, LT, idx('flux'), `SUM(${C.flux}${L0}:${C.flux}${L1})`, cumul);
  ligneTotal(s, LT, cols.length);
  const LB = LT + 2;
  texte(s, LB, 1, 'Besoin maximal de trésorerie (plus bas du cumul des flux nets)', { bold: true }); s.mergeCells(LB, 1, LB, 3);
  formule(s, LB, 4, `-MIN(0,MIN(${C.cumul}${L0}:${C.cumul}${L1}))`, -plusBas);
  const besoinMoteur = Math.round(t.indicateurs.besoinMax);
  texte(s, LB, 5, `calcul de trésorerie : ${String(besoinMoteur).replace(/\B(?=(\d{3})+(?!\d))/g, ' ')} € (écart éventuel : arrondis mensuels à l’euro)`, { italic: true, color: { argb: GRIS } });
  s.mergeCells(LB, 5, LB, Math.min(cols.length, 10));
  const notes = [
    `Contrôle : chaque colonne de flux totalise le montant du bilan ou du calcul (${t.controle.ok ? 'sommes de contrôle retrouvées à l’euro' : 'ÉCART aux sommes de contrôle — à faire vérifier'} ; détail dans l’onglet « ${ONGLETS.hypotheses} »).`,
    t.natures && t.origineNatures === 'outil' ? 'Décaissements par nature : séries mensuelles transmises par le calcul avec le bilan, arrondies à l’euro vers les totaux par nature du bilan.'
      : t.natures ? 'Décaissements par nature : répartition retrouvée avec les règles de placement du calcul (acte, avancement des travaux, ventes) et contrôlée mois par mois contre le total du calcul.' : `Décaissements par nature : non renseignés (${t.motifSansNatures ?? 'répartition non transmise'}) — total du mois seulement.`,
    'Lecture : le flux net du mois est financé par la trésorerie disponible, puis les fonds propres, puis le crédit ; les encaissements remboursent le crédit puis constituent la trésorerie disponible, restituée en fin d’opération.',
    'Trésorerie calculée hors TVA (TVA et son préfinancement non modélisés), résultat avant impôt sur les sociétés. Arrondis à l’euro répartis pour que les totaux égalent ceux du bilan.',
  ];
  notes.forEach((n, k) => { texte(s, LB + 2 + k, 1, n, { italic: true, color: { argb: GRIS } }); s.mergeCells(LB + 2 + k, 1, LB + 2 + k, Math.min(cols.length, 14)); });
  return { premiereLigne: L0, derniereLigne: L1, ligneTotal: LT, colonnes: C, besoinMax: `D${LB}` };
}

/* ───────────────────────── Onglet Trimestres ───────────────────────── */

function ongletTrimestres(wb: ExcelJS.Workbook, t: TresorerieMensuelleTableur, pt: PlanClasseur['tresorerie'], titreProjet: string): PlanClasseur['trimestres'] {
  const s = wb.addWorksheet(ONGLETS.trimestres, { views: [{ state: 'frozen', xSplit: 1, ySplit: 4 }] });
  if (t.etat !== 'ok' || !pt) {
    titreFeuille(s, `Trésorerie par trimestre — ${titreProjet}`, 'Montants HT en euros.', 6);
    texte(s, 4, 1, `${TEXTE_TRESORERIE_INDISPONIBLE}${t.etat === 'indisponible' ? ` (${t.motif})` : ''}.`, { bold: true });
    s.getColumn(1).width = 110;
    return null;
  }
  const cles = ['encaissements', 'decaissements', 'fraisHorsInterets', 'interets', 'apports', 'tirages', 'remboursements', 'distributions'] as const;
  const titres = ['Encaissements (ventes HT)', 'Décaissements de l’opération', 'Frais financiers hors intérêts', 'Intérêts du crédit', 'Apports de fonds propres', 'Tirages du crédit', 'Remboursements du crédit', 'Restitution des fonds propres', 'Encours du crédit fin de trimestre'];
  s.columns = [{ width: 30 }, ...titres.map(() => ({ width: 17 }))];
  titreFeuille(s, `Trésorerie par trimestre — ${titreProjet}`, `Chaque trimestre est la SOMME des mois de l’onglet « ${ONGLETS.tresorerie} » (formules). Montants HT en euros. Source : ${SRC_T}.`, titres.length + 1);
  entete(s, 4, ['Trimestre', ...titres]);
  const F = ONGLETS.tresorerie;
  const L0 = 5;
  const nbT = Math.ceil(t.mois.length / 3);
  const C: Record<string, string> = Object.fromEntries([...cles, 'encoursFin'].map((k, i) => [k, lettre(i + 2)]));
  for (let q = 0; q < nbT; q++) {
    const l = L0 + q, de = q * 3, a = Math.min(t.mois.length - 1, q * 3 + 2);
    texte(s, l, 1, `T${q + 1} (${periodeCourte(de, a, t.debutOperation)})`);
    cles.forEach((k, i) => {
      const c = pt.colonnes[k];
      formule(s, l, i + 2, `SUM(${ref(F, `${c}${pt.premiereLigne + de}`)}:${c}${pt.premiereLigne + a})`, t.mois.slice(de, a + 1).reduce((x, m) => x + m[k], 0), FORMAT_EUR, false);
    });
    formule(s, l, cles.length + 2, ref(F, `${pt.colonnes.encoursFin}${pt.premiereLigne + a}`), t.mois[a].encoursFin, FORMAT_EUR, false);
  }
  const L1 = L0 + nbT - 1, LT = L1 + 1;
  texte(s, LT, 1, 'Total', { bold: true });
  cles.forEach((k, i) => formule(s, LT, i + 2, `SUM(${lettre(i + 2)}${L0}:${lettre(i + 2)}${L1})`, t.cibles[k]));
  ligneTotal(s, LT, titres.length + 1);
  texte(s, LT + 2, 1, 'Les trimestres du dossier PDF / Word sont arrondis trimestre par trimestre ; ici ils sont la somme des mois arrondis : un trimestre peut différer de quelques euros, les totaux sont identiques.', { italic: true, color: { argb: GRIS } });
  s.mergeCells(LT + 2, 1, LT + 2, titres.length + 1);
  return { premiereLigne: L0, derniereLigne: L1, ligneTotal: LT, colonnes: C };
}

/* ───────────────────────── Onglet Synthèse ───────────────────────── */

function ongletSynthese(wb: ExcelJS.Workbook, d: DonneesProjet, t: TresorerieMensuelleTableur, pb: PlanClasseur['bilan'], pt: PlanClasseur['tresorerie'], editeLe: string, options: OptionsFinancement, titreProjet: string) {
  const s = wb.getWorksheet(ONGLETS.synthese)!;
  s.columns = [{ width: 46 }, { width: 20 }, { width: 46 }, { width: 36 }, { width: 30 }];
  const b = d.bilan;
  titreFeuille(s, `${TITRE_CLASSEUR} — ${titreProjet}`, `Édité le ${dateFr(editeLe)}. Chiffres issus du bilan promoteur et du calcul de trésorerie Mimmoza ; les valeurs liées aux autres onglets sont des formules.`, 5);
  let l = 4;
  // M17-RESERVE-1 : programme déclaré, non vérifié — dit en tête du classeur (absent : onglet d'avant).
  if (d.programmeNonVerifie) { texte(s, l, 1, `RÉSERVE — ${d.programmeNonVerifie.reserve}.`, { bold: true }); s.mergeCells(l, 1, l, 5); l += 2; }
  const B = ONGLETS.bilan;
  if (!b || b.etat !== 'complet' || b.caHt === null || b.coutTotal === null || b.resultat === null || !pb.caHt || !pb.coutTotal || !pb.resultat) {
    texte(s, l++, 1, TEXTE_BILAN_INDISPONIBLE, { bold: true });
    texte(s, l++, 1, `${TEXTE_TRESORERIE_INDISPONIBLE}.`, { bold: true });
    const manques = b?.manques ?? [];
    if (manques.length) { l++; texte(s, l++, 1, 'Données manquantes du bilan', { bold: true, color: { argb: TITRE } }); for (const m of manques) { texte(s, l, 1, `• ${m}`); s.mergeCells(l, 1, l, 5); l++; } }
    return;
  }
  const fin = planFinancement(b, SRC, options);
  entete(s, l++, ['Chiffre clé', 'Valeur', 'Calcul', 'Source', '']);
  const cle = (lib: string, f: string | null, v: number | string, calc: string, src: string, fmt = FORMAT_EUR) => {
    texte(s, l, 1, lib);
    if (typeof v === 'string') texte(s, l, 2, v);
    else if (f) formule(s, l, 2, f, v, fmt, false);
    else { const c = s.getCell(l, 2); c.value = v; c.numFmt = fmt; c.font = police(); }
    texte(s, l, 3, calc); texte(s, l, 4, src); l++;
  };
  cle('Chiffre d’affaires HT', ref(B, pb.caHt), b.caHt, 'onglet Bilan', SRC);
  cle('Coût total HT (prix de revient)', ref(B, pb.coutTotal), b.coutTotal, 'onglet Bilan', SRC);
  cle('Résultat (marge avant impôt)', ref(B, pb.resultat), b.resultat, 'onglet Bilan', SRC);
  if (pb.marge && b.caHt > 0) cle('Marge / chiffre d’affaires HT', ref(B, pb.marge), b.resultat / b.caHt, 'résultat ÷ CA HT', SRC, FORMAT_PCT);
  let fpConnu = false, fp = 0;
  // BANQUE-MOTEUR-FRONT-1 : indicateurs transmis par l'outil (ou rejoués), même sans détail mensuel transmis.
  const ti: IndicateursTresorerie | null = t.etat === 'ok' ? t.indicateurs : t.indicateurs ?? null;
  if (ti) {
    fp = Math.round(ti.fondsPropres);
    fpConnu = ti.apportSaisi || fp > 0;
    cle('Fonds propres apportés', null, fpConnu ? fp : fin.apportDeclareUtilise ? 'apport déclaré par l’utilisateur (annexe A du dossier)' : 'non renseignés (aucun apport saisi)',
      fpConnu ? 'apports du calcul de trésorerie' : 'le calcul porte tout le besoin par le crédit [H]', SRC_T);
    cle('Besoin maximal de trésorerie', null, Math.round(ti.besoinMax), 'pic du besoin cumulé', SRC_T);
    cle('Crédit d’accompagnement — encours maximal', null, Math.round(ti.creditMax), 'encours le plus élevé en fin de mois', SRC_T);
    if (pt && t.etat === 'ok') cle('Tirages de crédit cumulés', ref(ONGLETS.tresorerie, `${pt.colonnes.tirages}${pt.ligneTotal}`), t.cibles.tirages, 'onglet Trésorerie mensuelle', SRC_T);
    else if (t.etat !== 'ok') cle('Tirages de crédit cumulés', null, ti.tirages, 'somme des tirages mensuels', SRC_T);
    const tri = (x: { valeurPct: number | null; motif: string | null }) => (x.valeurPct === null ? `non calculé${x.motif ? ` (${x.motif})` : ''}` : Math.round(x.valeurPct * 10) / 1000);
    cle('TRI de l’opération (annualisé)', null, tri(ti.triProjet), 'flux mensuels hors financement', SRC_T, FORMAT_PCT);
    cle('TRI des fonds propres (annualisé)', null, tri(ti.triFondsPropres), 'apports et restitution', SRC_T, FORMAT_PCT);
    cle('Durée de l’opération', null, `${ti.dureeMois} mois`, 'du premier décaissement au dernier encaissement', SRC_T);
    if (t.etat !== 'ok') texte(s, l++, 1, `${TEXTE_TRESORERIE_INDISPONIBLE} (${t.motif}).`, { bold: true });
  } else {
    texte(s, l++, 1, `${TEXTE_TRESORERIE_INDISPONIBLE} (${t.etat === 'indisponible' ? t.motif : ''}).`, { bold: true });
  }
  // ── Indicateurs et seuils de vigilance Mimmoza ──
  l++;
  texte(s, l++, 1, 'Indicateurs du comité de crédit', { bold: true, color: { argb: TITRE } });
  entete(s, l++, ['Indicateur', 'Valeur', 'Calcul', 'Seuil de lecture', 'Lecture']);
  const S = SEUILS_COMITE;
  const lecture = (v: number | null, seuil: number | null, sens: 'min' | 'max') => (v === null || seuil === null ? '—' : (sens === 'min' ? v >= seuil : v <= seuil) ? 'au-delà du seuil de vigilance' : 'sous le seuil de vigilance');
  const ind = (lib: string, f: string | null, v: number | null, calc: string, seuil: number | null, sens: 'min' | 'max', vTexte = NON_RENSEIGNE) => {
    texte(s, l, 1, lib);
    if (v === null) texte(s, l, 2, vTexte);
    else if (f) formule(s, l, 2, f, v / 100, FORMAT_PCT, false);
    else { const c = s.getCell(l, 2); c.value = v / 100; c.numFmt = FORMAT_PCT; c.font = police(); }
    texte(s, l, 3, calc);
    texte(s, l, 4, seuil === null ? 'seuil non défini — présenté sans jugement' : `${LIB_SEUIL_MIMMOZA} : ${sens === 'min' ? 'alerte en dessous de' : 'alerte au-dessus de'} ${pctTexte(seuil)}`);
    texte(s, l, 5, lecture(v, seuil, sens)); l++;
  };
  ind('Marge / chiffre d’affaires HT', null, b.margePct, 'résultat ÷ CA HT (bilan)', S.margeSurCaHtMinPct, 'min', 'non renseignée');
  if (ti) {
    ind('Fonds propres / prix de revient', null, fpConnu ? ratioPct(fp, b.coutTotal) : null, 'fonds propres apportés ÷ coût total HT', S.fondsPropresSurPrixRevientMinPct, 'min',
      fin.apportDeclareUtilise ? 'apport déclaré : ratio au dossier (annexe A)' : 'non renseignés');
    ind('Besoin maximal de trésorerie / coût total', null, ratioPct(Math.round(ti.besoinMax), b.coutTotal), 'besoin maximal ÷ coût total HT', S.besoinMaxSurCoutTotalMaxPct, 'max');
    ind('Crédit maximal / coût total', null, ratioPct(Math.round(ti.creditMax), b.coutTotal), 'encours maximal du crédit ÷ coût total HT', S.creditMaxSurCoutTotalMaxPct, 'max');
  }
  ind('Résultat / coût total', null, ratioPct(b.resultat, b.coutTotal), 'résultat ÷ coût total HT', S.resultatSurCoutTotalMinPct, 'min');
  // BANQUE-INTEGRATION-3 : même montant retenu que la section 7 du dossier (grille de prix déclarée, sinon montant global).
  const retenu = montantPrecommercialisationRetenu(options.pieces);
  const preco = tauxPrecommercialisation(retenu.montant, b.caTtc);
  ind('Pré-commercialisation / CA TTC', null, preco, preco === null ? 'non modélisée par le calcul ; montant des réservations déclarées non renseigné' : calculPrecommercialisation(retenu.origine), S.preCommercialisationSurCaTtcMinPct, 'min', 'non renseignée');
  // BANQUE-COHERENCE-1 : même ligne que la section 7 — hypothèse de rythme de ventes du calcul, distincte du constaté.
  const lr = fin.elementsBilan.flatMap((e) => (e.type === 'tableau' && e.titre === 'Indicateurs du comité de crédit' ? e.lignes : [])).find((x) => x[0] === LIB_VENTES_SUPPOSEES);
  const ry = fin.rythmeVentes;
  if (lr && ry && ry.hypothesePct !== null) {
    texte(s, l, 1, LIB_VENTES_SUPPOSEES);
    const c = s.getCell(l, 2); c.value = ry.hypothesePct / 100; c.numFmt = FORMAT_PCT; c.font = police();
    texte(s, l, 3, lr[2]);
    texte(s, l, 4, libSeuilRythmeVentes());
    texte(s, l, 5, lr[4]); l++;
  }
  texte(s, l, 1, 'Ratios à une décimale, mêmes valeurs que le dossier PDF / Word. Les seuils indiqués sont des seuils de vigilance Mimmoza, pas des exigences de la banque : chaque établissement fixe les siennes.', { italic: true, color: { argb: GRIS } });
  s.mergeCells(l, 1, l, 5); l++;
  // ── Points de vigilance (mêmes textes que le dossier) ──
  l++;
  texte(s, l++, 1, 'Points de vigilance', { bold: true, color: { argb: TITRE } });
  if (!fin.vigilance.length) texte(s, l++, 1, 'Aucun point de vigilance relevé sur le financement.');
  for (const v of fin.vigilance) { texte(s, l, 1, `• ${v}`); s.mergeCells(l, 1, l, 5); s.getRow(l).height = 32; l++; }
}

/* ───────────────────────── Onglet Hypothèses et sources ───────────────────────── */

function ongletHypotheses(wb: ExcelJS.Workbook, d: DonneesProjet, t: TresorerieMensuelleTableur, titreProjet: string) {
  const s = wb.addWorksheet(ONGLETS.hypotheses);
  s.columns = [{ width: 50 }, { width: 24 }, { width: 30 }, { width: 70 }];
  titreFeuille(s, `Hypothèses et sources — ${titreProjet}`, 'Valeurs écrites en texte (non recalculées) ; [H] = hypothèse par défaut à confirmer.', 4);
  let l = 4;
  const bloc = (titre: string) => { l++; texte(s, l++, 1, titre, { bold: true, color: { argb: TITRE } }); };
  const b = d.bilan;
  // BANQUE-RECETTE-1 : même écriture que la section 10 du dossier (« 1 200 m² », « 900 000 € », « 0,85 × »).
  const val = (v: number | string | null, u: string) => valeurHyp({ valeur: v, unite: u });
  bloc('Date de démarrage');
  texte(s, l, 1, 'Date prévue de démarrage des travaux');
  const dem = t.etat === 'ok' ? t.demarrageTravaux : null;
  texte(s, l, 2, dem ? `${dem.slice(5, 7)}/${dem.slice(0, 4)}` : 'non renseignée');
  texte(s, l, 4, t.etat === 'ok' && t.debutOperation ? (t.origineDate === 'declaree' ? 'déclarée par l’utilisateur (« Compléter le dossier banque »)'
    : t.origineDate === 'dates_declarees' ? 'non déclarée : mois placés à partir des dates déclarées du foncier et du permis (affichage seulement)' : 'fournie à l’export') : 'mois relatifs dans la trésorerie'); l++;
  if (b && b.hypotheses.length) {
    bloc('Hypothèses du bilan');
    entete(s, l++, ['Hypothèse', 'Valeur', 'Provenance', 'Source']);
    for (const h of b.hypotheses) { texte(s, l, 1, lib(h.libelle)); texte(s, l, 2, val(h.valeur, h.unite)); texte(s, l, 3, libProvenance(h.provenance, h.source)); texte(s, l, 4, sourceLisible(h.source)); l++; }
  }
  if (b && b.defautsMoteur.length) {
    bloc('Hypothèses par défaut du calcul (à confirmer)');
    entete(s, l++, ['Hypothèse', 'Valeur', 'Provenance', 'Source']);
    for (const h of b.defautsMoteur) { texte(s, l, 1, lib(h.libelle)); texte(s, l, 2, val(h.valeur, h.unite)); texte(s, l, 3, libProvenance('defaut', h.source)); texte(s, l, 4, sourceLisible(h.source)); l++; }
  }
  /** Appels de fonds VEFA : plafonds légaux, puis contrôle du moteur s'il est transmis (BANQUE-MOTEUR-FRONT-1). */
  function blocVefa() {
    bloc(`Appels de fonds VEFA (${REFERENCE_R261_14})`);
    for (const p of PLAFONDS_VEFA_R261_14) { texte(s, l, 1, `Plafond cumulé — ${p.jalon}`); texte(s, l, 2, `${p.cumulMaxPct} % du prix`); texte(s, l, 4, REFERENCE_R261_14); l++; }
    texte(s, l, 1, 'Solde du prix'); texte(s, l, 2, 'à la mise à disposition'); texte(s, l, 4, REFERENCE_R261_14); l++;
    const v = b?.appelsFondsVefa;
    if (!v) return;
    // Même texte que la section 11 et la fiche.
    const LIB_J: Record<string, string> = { fondations: 'achèvement des fondations', hors_eau: 'mise hors d’eau', achevement: 'achèvement de l’immeuble' };
    texte(s, l, 1, 'Modélisation du calcul'); texte(s, l, 2, v.mode === 'jalons' ? 'jalons du chantier' : 'avancement des travaux, sans jalons');
    texte(s, l, 4, vigilanceVefaOutil(v)); l++;
    for (const c of v.controles) {
      texte(s, l, 1, `Contrôle — plafond de ${c.plafond_pct} % (${LIB_J[c.jalon] ?? c.jalon})`);
      texte(s, l, 2, c.part_max_pct === null ? 'non vérifiable' : `${String(c.part_max_pct).replace('.', ',')} % au plus`);
      texte(s, l, 3, c.tenu === true ? 'respecté' : c.tenu === false ? 'dépassé' : 'non vérifiable (jalons non fixés)'); texte(s, l, 4, SRC_T); l++;
    }
  }
  if (t.etat === 'ok') {
    if (t.resultat) {
      bloc('Hypothèses du calcul de trésorerie');
      entete(s, l++, ['Hypothèse', 'Valeur', 'Provenance', 'Source']);
      for (const h of t.resultat.hypotheses.filter((x) => /^(duree|taux|plafond|frais|garantie|commission)/.test(x.cle))) {
        // BANQUE-COHERENCE-1 : une hypothèse du calcul qui reprend une hypothèse du bilan en garde la provenance (AVANT : les
        // frais de notaire à 1 % [H] du bilan sortaient « donnée du porteur de projet », car transmis au moteur comme saisis).
        const hb = hypotheseBilanDuMoteur(h, b);
        texte(s, l, 1, lib(h.libelle)); texte(s, l, 2, val(h.valeur, h.unite));
        if (hb) { texte(s, l, 3, libProvenance(hb.provenance, hb.source)); texte(s, l, 4, sourceLisible(hb.source)); l++; continue; }
        texte(s, l, 3, h.source === 'defaut' ? '[H] hypothèse par défaut' : h.source === 'saisi' ? 'donnée du porteur de projet' : 'calcul'); texte(s, l, 4, h.source === 'defaut' ? sourceLisible(`[H] défaut du moteur (${h.origine})`) : h.source === 'saisi' ? 'donnée du porteur de projet' : SRC_T); l++;
      }
    }
    blocVefa();
    if (!t.vefaOutil) {
      texte(s, l, 1, 'Modélisation du calcul'); texte(s, l, 2, 'avancement des travaux, sans jalons');
      texte(s, l, 4, `${t.vefa ? `${t.vefa.detail}. ` : ''}Échéancier des appels de fonds VEFA non modélisé par jalons — à vérifier.`); l++;
    }
    bloc('Contrôles (somme des mois = total)');
    entete(s, l++, ['Contrôle', 'Somme des mois', 'Total attendu', 'Résultat']);
    for (const x of t.controle.detail) { texte(s, l, 1, x.libelle); montant(s, l, 2, x.somme); montant(s, l, 3, x.cible); texte(s, l, 4, x.somme === x.cible ? 'retrouvé à l’euro' : 'écart — à faire vérifier'); l++; }
  } else {
    bloc('Calcul de trésorerie');
    texte(s, l++, 1, `${TEXTE_TRESORERIE_INDISPONIBLE} (${t.motif}).`);
    // BANQUE-MOTEUR-FRONT-1 : le contrôle VEFA du moteur ne dépend pas du détail mensuel ; il est repris quand il est transmis.
    if (b?.appelsFondsVefa) blocVefa();
  }
  const manques = [...(b?.manques ?? []), ...(b?.reserves ?? [])];
  if (manques.length) { bloc('Données manquantes et réserves du bilan'); for (const m of manques) { texte(s, l, 1, `• ${m}`); s.mergeCells(l, 1, l, 4); l++; } }
  bloc('Limites');
  for (const x of [
    'Montants HT ; TVA et son préfinancement non modélisés dans la trésorerie ; résultat avant impôt sur les sociétés.',
    'Préventes exigées pour la mise en place du crédit : non modélisées (condition à fixer avec la banque).',
    'Les seuils indiqués sont des seuils de vigilance Mimmoza, pas des exigences de la banque.',
  ]) { texte(s, l, 1, `• ${x}`); s.mergeCells(l, 1, l, 4); l++; }
}

/* ───────────────────────── Assemblage ───────────────────────── */

/**
 * Classeur « Dossier banque — bilan et trésorerie » d'un projet. `editeLe` : AAAA-MM-JJ (passé par l'appelant, aucune
 * horloge ici). `options` : date de démarrage des travaux et pièces déclarées, comme le dossier PDF / Word. Pure.
 */
export function construireClasseurBilanTresorerie(d: DonneesProjet, editeLe: string, options: OptionsFinancement = {}): { readonly classeur: ExcelJS.Workbook; readonly plan: PlanClasseur; readonly tresorerie: TresorerieMensuelleTableur } {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'Mimmoza'; wb.title = TITRE_CLASSEUR;
  wb.calcProperties.fullCalcOnLoad = true;
  const titreProjet = d.titre ?? d.bilan?.titre ?? (d.parcelle?.commune ? `Opération à ${d.parcelle.commune}` : 'Opération immobilière');
  const t = tresorerieMensuelle(d.bilan, options);
  wb.addWorksheet(ONGLETS.synthese); // premier onglet, rempli en dernier (formules vers les autres onglets)
  const pb = ongletBilan(wb, d.bilan, t, titreProjet);
  const pt = ongletTresorerie(wb, t, titreProjet);
  const pq = ongletTrimestres(wb, t, pt, titreProjet);
  ongletHypotheses(wb, d, t, titreProjet);
  ongletSynthese(wb, d, t, pb, pt, editeLe, options, titreProjet);
  return { classeur: wb, plan: { bilan: pb, tresorerie: pt, trimestres: pq }, tresorerie: t };
}

/**
 * Nom du fichier : « dossier-banque-bilan-tresorerie-<projet>-<AAAA-MM-JJ>.xlsx ». BANQUE-DECISIONS-1 : <projet> est écrit
 * comme dans le nom du dossier PDF/Word (même titre, même repli « Opération à … » / « Opération immobilière », même
 * nomFichierSur) ; avant, le classeur d'un pré-dossier s'appelait « …-projet-… » et le PDF « …-Operation-immobiliere-… ».
 */
export function nomFichierBilanTresorerie(d: DonneesProjet, editeLe: string): string {
  const titre = d.titre ?? d.bilan?.titre ?? (d.parcelle?.commune ? `Opération à ${d.parcelle.commune}` : 'Opération immobilière');
  return `dossier-banque-bilan-tresorerie-${nomFichierSur(titre)}-${editeLe}.xlsx`;
}
