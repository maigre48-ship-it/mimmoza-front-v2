// src/spaces/promoteur/bilan-promoteur/bilanMoteurUnique.ts
// =============================================================================
// BILAN-BASCULE-1 — ADAPTATEUR PUR entre les pages de bilan du site et le moteur
// de bilan unique (`supabase/functions/_shared/finance/bilan`, lu sans modification).
//
//   entrées de la page (les mêmes que le mode ombre T3.5 : `EntreePage`)
//     → entrées du moteur unique (`entreesDepuisPage`, règles D-5 : intérêts sur
//       l'encours mensuel, parking compté dans le coût total)
//     → sortie du moteur unique
//     → ce que la page affiche : MÊMES champs (`computed`), MÊMES libellés de lignes,
//       hypothèses par défaut du moteur marquées « [H] ».
//
// Aucun montant n'est inventé : chaque valeur affichée sort du moteur unique ou,
// pour le détail des travaux (métré, réhabilitation, chiffrage du modèle), reste
// la quantité saisie que le moteur reçoit telle quelle en « montant ».
// Utilisé seulement si VITE_BILAN_MOTEUR_UNIQUE vaut « parallele » ou « unique ».
// =============================================================================
import { entreesDepuisPage, ombreBilanSaisi, type EntreeBilanSaisi, type EntreePage } from '../../../../supabase/functions/_shared/finance/bilan/ombre.ts';
import { arrondi2, calculerBilanUnique } from '../../../../supabase/functions/_shared/finance/bilan/moteur.ts';
import { chargeFonciereMaximale } from '../../../../supabase/functions/_shared/finance/bilan/inversion.ts';
import type { EntreesBilan, Provenance, ResultatBilanUnique } from '../../../../supabase/functions/_shared/finance/bilan/types.ts';
import { DEFAUTS } from '../../../../supabase/functions/_shared/finance/bilan/defauts.ts';
import { baseDeclaree, tvaDeclaree, type BasePrix } from './basePrixEtude.ts';

/** Part du coût total prise comme fonds propres pour le TRI (même convention que la page, ÉV.5). */
export const PART_FONDS_PROPRES_TRI = 0.3;

// ── BILAN-BASCULE-2 — décisions d'Albé du 09/12 (q. 3 et q. 4), modes « parallele » et « unique » seulement ──

/** TVA des ventes appliquée par le moteur unique quand le prix est saisi TTC (taux normal, `DEFAUTS.tvaRecettePct`). */
export const TVA_VENTE_PCT_MOTEUR: number = DEFAUTS.tvaRecettePct.valeur;

export interface OptionsPageUnique {
  /** true = le prix de vente saisi sur la page est TTC (décision q. 3) : le moteur le reçoit « TTC » et calcule le HT. */
  readonly prixVenteTtc?: boolean;
  /** Fonds propres saisis sur la page (€) ; null / absent = hypothèse 30 % du coût total [H] pour le TRI seulement (décision q. 4). */
  readonly fondsPropresSaisisEur?: number | null;
  /**
   * BILAN-BASCULE-3 — base réelle du prix saisi. Priorité : cette option, puis `base_prix` enregistré avec l'étude
   * (porté par `x.ass`), puis `prixVenteTtc`. Une étude ancienne est ainsi lue HT même si la page demande TTC.
   */
  readonly basePrix?: BasePrix;
  /** BILAN-BASCULE-3 — TVA du lot « Logements » (%) ; à défaut celle enregistrée avec l'étude, puis 20 %. */
  readonly tvaVentePct?: number;
}

/** Base et TVA effectivement transmises au moteur unique (null = TVA non fixée : règle du moteur). */
export function regleTvaPage(x: Pick<EntreePage, 'ass'>, o: OptionsPageUnique): { base: BasePrix; tva: number | null } {
  const base = o.basePrix ?? baseDeclaree(x.ass) ?? (o.prixVenteTtc ? 'TTC' : 'HT');
  const tvaFixee = typeof o.tvaVentePct === 'number' && Number.isFinite(o.tvaVentePct) ? o.tvaVentePct : tvaDeclaree(x.ass);
  return { base, tva: base === 'TTC' ? (tvaFixee ?? TVA_VENTE_PCT_MOTEUR) : tvaFixee };
}

/** Prix HT calculé à partir d'un prix TTC, avec la TVA du moteur unique (non arrondi : sert au calcul). */
export function prixHtDepuisTtc(prixTtc: number, tvaPct: number = TVA_VENTE_PCT_MOTEUR): number {
  return Number.isFinite(prixTtc) ? prixTtc / (1 + tvaPct / 100) : 0;
}

/** Fonds propres saisis exploitables (nombre fini > 0), sinon null. */
export function fondsPropresValides(v: number | null | undefined): number | null {
  return typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : null;
}

/** Entrées du moteur unique pour la page, avec le prix lu TTC si demandé (le moteur garde sa règle de TVA). */
function entreesPage(x: EntreePage, o: OptionsPageUnique, extra: { fondsPropresEur?: number } = {}): EntreesBilan {
  const e = entreesDepuisPage(x, { encours: true, parkingDansCout: true, ...extra });
  const { base, tva } = regleTvaPage(x, o);
  if (base === 'TTC') return { ...e, recettes: e.recettes.map((l) => ({ ...l, basePrix: 'TTC' as const, tvaPct: tva as number })) };
  if (tva === null) return e;
  // Base HT avec un taux choisi : le HT ne change pas, seul le CA TTC suit le taux.
  return { ...e, recettes: e.recettes.map((l) => ({ ...l, tvaPct: tva })) };
}

export interface PosteUnique {
  readonly valeur: number;
  readonly formule: string;
  readonly source: Provenance;
}

export interface ScenarioUnique { readonly marge: number; readonly margePct: number }

export interface BilanPageUnique {
  readonly resultat: ResultatBilanUnique;
  /** Postes du moteur unique, par libellé de ligne de la page. */
  readonly postes: Readonly<Record<string, PosteUnique>>;
  readonly caTotal: number;
  readonly foncier: number; readonly fraisNotaire: number; readonly taxesAcq: number; readonly totalFoncier: number;
  readonly surveyor: number; readonly geotech: number; readonly moe: number; readonly bet: number;
  readonly spsCtOpc: number; readonly insuranceDo: number; readonly misc: number; readonly totalEtudes: number;
  readonly vrd: number; readonly ext: number; readonly aleas: number; readonly totalTravaux: number;
  readonly taxeAmenagement: number; readonly totalTaxes: number;
  readonly marketingPct: number; readonly marketingFixed: number; readonly totalCom: number;
  readonly intercalaires: number; readonly fraisFin: number; readonly totalFin: number;
  readonly structure: number;
  readonly coutTotal: number; readonly marge: number; readonly margePct: number;
  readonly tauxCreditPct: number;
  /** Charge foncière maximale pour la marge cible (inversion du moteur unique). */
  readonly foncierMax: number | null;
  /** TRI des flux mensuels de fonds propres, fonds propres = 30 % du coût total (convention de la page). */
  readonly triFondsPropresPct: number | null;
  readonly triProjetPct: number | null;
  readonly fondsPropresTriEur: number;
  /** « saisi » : champ « Fonds propres (€) » de la page ; « hypothese30 » : 30 % du coût total [H]. */
  readonly fondsPropresSource: 'saisi' | 'hypothese30';
  /** Base du prix de vente lue par le moteur, et TVA appliquée quand elle est TTC. */
  readonly prixVenteBase: 'HT' | 'TTC';
  readonly tvaVentePct: number | null;
  readonly caTTC: number;
  readonly sensibilite: { readonly travauxPlus5: ScenarioUnique; readonly prixMoins5: ScenarioUnique };
}

const somme = (r: ResultatBilanUnique, ...cles: string[]) =>
  arrondi2(r.couts.filter((c) => cles.includes(c.cle)).reduce((s, c) => s + c.montantHT.valeur, 0));
const poste = (r: ResultatBilanUnique, cle: string): PosteUnique => {
  const c = r.couts.find((x) => x.cle === cle);
  return c ? { valeur: c.montantHT.valeur, formule: c.montantHT.formule, source: c.montantHT.source } : { valeur: 0, formule: 'poste absent', source: 'calcule' };
};
const ind = (valeur: number, formule: string): PosteUnique => ({ valeur, formule, source: 'calcule' });

function margeDe(r: ResultatBilanUnique): ScenarioUnique {
  return { marge: r.indicateurs.margeNette.valeur, margePct: r.indicateurs.margeSurCaPct.valeur };
}

/** Bilan de la page « Bilan promoteur » par le moteur unique (règles D-5). */
export function calculerBilanPageUnique(x: EntreePage, o: OptionsPageUnique = {}): BilanPageUnique {
  // Sans options : exactement le calcul de BILAN-BASCULE-1 (prix lu HT, fonds propres 30 % pour le TRI seulement).
  const fpSaisi = fondsPropresValides(o.fondsPropresSaisisEur);
  const base = fpSaisi !== null ? { fondsPropresEur: fpSaisi } : {};
  const r = calculerBilanUnique(entreesPage(x, o, base));
  const i = r.indicateurs;
  const coutTotal = arrondi2(i.caHT.valeur - i.margeNette.valeur); // prix de revient + frais de structure
  const fp = fpSaisi ?? PART_FONDS_PROPRES_TRI * coutTotal;
  const avecFp = fpSaisi !== null ? r : calculerBilanUnique(entreesPage(x, o, { fondsPropresEur: fp }));
  const inv = chargeFonciereMaximale(entreesPage(x, o, base));
  const travaux5: EntreePage = { ...x, pf: { ...x.pf, travauxBase: x.pf.travauxBase * 1.05, ascenseursCost: x.pf.ascenseursCost * 1.05, sousSolCost: x.pf.sousSolCost * 1.05 } };
  const prix5: EntreePage = { ...x, ass: { ...x.ass, salePriceEurM2Hab: x.ass.salePriceEurM2Hab * 0.95 } };
  const postes: Record<string, PosteUnique> = {
    'CA logements': ind(i.caHT.valeur, i.caHT.formule),
    'CA TOTAL': ind(i.caHT.valeur, i.caHT.formule),
    'Prix foncier': poste(r, 'foncier.prix'),
    'Frais notaire': poste(r, 'foncier.frais'),
    'Droits / taxes acquisition': poste(r, 'foncier.droits'),
    'Total foncier': ind(i.totalFoncier.valeur, i.totalFoncier.formule),
    'Géomètre': poste(r, 'honoraires.geometre'),
    'Géotechnique': poste(r, 'honoraires.etudeSol'),
    'MOE / Architecte': poste(r, 'honoraires.moe'),
    'BET': poste(r, 'honoraires.bet'),
    'SPS / CT / OPC': poste(r, 'honoraires.spsCtOpc'),
    'Assurance DO': poste(r, 'honoraires.do'),
    'Divers montage': poste(r, 'honoraires.divers'),
    'Total études & montage': ind(i.totalHonoraires.valeur, i.totalHonoraires.formule),
    'VRD / raccordements': poste(r, 'travaux.vrd'),
    'Terrassement / nivellement': poste(r, 'travaux.terrassement'),
    'Parking': poste(r, 'travaux.stationnements'),
    'Ascenseurs': poste(r, 'travaux.ascenseurs'),
    'Sous-sol': poste(r, 'travaux.sousSol'),
    'Aménagements extérieurs': poste(r, 'travaux.exterieurs'),
    'Aléas travaux': poste(r, 'travaux.aleas'),
    'Total travaux': ind(i.totalTravaux.valeur, i.totalTravaux.formule),
    "Taxe d'aménagement": poste(r, 'taxes.amenagement'),
    'Total taxes': ind(i.totalTaxes.valeur, i.totalTaxes.formule),
    'Commercialisation (% CA)': poste(r, 'commercial.pct'),
    'Commercialisation (forfait)': ind(somme(r, 'commercial.fixe', 'commercial.communication'), 'forfait + communication'),
    'Total commercialisation': ind(i.totalCommercial.valeur, i.totalCommercial.formule),
    'Intérêts intercalaires': poste(r, 'financier.interets'),
    'Frais dossier / garanties': ind(somme(r, 'financier.dossier', 'financier.commission', 'financier.garantie', 'financier.bancaires'), 'frais de dossier + commission + garantie + frais bancaires'),
    'Total financement': ind(i.totalFinancier.valeur, i.totalFinancier.formule),
    'COÛT TOTAL OPÉRATION': ind(coutTotal, 'prix de revient HT + frais de structure'),
    'MARGE BRUTE': ind(i.margeNette.valeur, i.margeNette.formule),
  };
  if (x.sdpM2 > 0) postes['↳ Prix moyen travaux'] = ind(Math.round(i.totalTravaux.valeur / x.sdpM2), 'total travaux / SDP');
  const v = (k: string) => postes[k].valeur;
  const tauxHyp = r.hypotheses.find((h) => h.cle === 'tauxCreditPct');
  return {
    resultat: r, postes,
    caTotal: i.caHT.valeur,
    foncier: v('Prix foncier'), fraisNotaire: v('Frais notaire'), taxesAcq: v('Droits / taxes acquisition'), totalFoncier: i.totalFoncier.valeur,
    surveyor: v('Géomètre'), geotech: v('Géotechnique'), moe: v('MOE / Architecte'), bet: v('BET'), spsCtOpc: v('SPS / CT / OPC'),
    insuranceDo: v('Assurance DO'), misc: v('Divers montage'), totalEtudes: i.totalHonoraires.valeur,
    vrd: v('VRD / raccordements'), ext: v('Aménagements extérieurs'), aleas: v('Aléas travaux'), totalTravaux: i.totalTravaux.valeur,
    taxeAmenagement: v("Taxe d'aménagement"), totalTaxes: i.totalTaxes.valeur,
    marketingPct: v('Commercialisation (% CA)'), marketingFixed: v('Commercialisation (forfait)'), totalCom: i.totalCommercial.valeur,
    intercalaires: v('Intérêts intercalaires'), fraisFin: v('Frais dossier / garanties'), totalFin: i.totalFinancier.valeur,
    structure: i.totalStructure.valeur,
    coutTotal, marge: i.margeNette.valeur, margePct: i.margeSurCaPct.valeur,
    tauxCreditPct: typeof tauxHyp?.valeur === 'number' ? tauxHyp.valeur : Number(x.ass.financingRatePct) || 0,
    foncierMax: inv.chargeFonciereMax,
    triFondsPropresPct: avecFp.tri.fondsPropres.valeurPct,
    triProjetPct: r.tri.projet.valeurPct,
    fondsPropresTriEur: arrondi2(fp),
    fondsPropresSource: fpSaisi !== null ? 'saisi' : 'hypothese30',
    prixVenteBase: regleTvaPage(x, o).base,
    tvaVentePct: regleTvaPage(x, o).tva,
    caTTC: i.caTTC.valeur,
    sensibilite: {
      travauxPlus5: margeDe(calculerBilanUnique(entreesPage(travaux5, o, base))),
      prixMoins5: margeDe(calculerBilanUnique(entreesPage(prix5, o, base))),
    },
  };
}

/** Version qui ne lève jamais : null si le moteur unique échoue (la page garde alors l'ancien calcul). */
export function calculerBilanPageUniqueSur(x: EntreePage, o: OptionsPageUnique = {}): BilanPageUnique | null {
  try { return calculerBilanPageUnique(x, o); } catch { return null; }
}

// ── Lignes affichées ─────────────────────────────────────────────────────────

export interface LigneAffichee {
  readonly section: string;
  readonly label: string;
  readonly valueEur: number;
  readonly hint?: string;
  readonly kind?: string;
}

const fr1 = (v: number) => v.toLocaleString('fr-FR', { minimumFractionDigits: 1, maximumFractionDigits: 2 });

/**
 * Les lignes de la page, mêmes sections, mêmes libellés, même ordre, avec les montants du moteur unique.
 * Lignes sans équivalent (détail des travaux : métré, réhabilitation, chiffrage du modèle) : inchangées,
 * car le moteur reçoit leur total tel quel. Une valeur par défaut du moteur porte « [H] » dans l'indication.
 */
export function lignesAvecMoteurUnique<L extends LigneAffichee>(lignes: readonly L[], u: BilanPageUnique): L[] {
  return lignes.map((l) => {
    const p = u.postes[l.label];
    if (!p) return l;
    let hint = l.hint;
    if (l.label === 'Intérêts intercalaires') hint = `${fr1(u.tauxCreditPct)} % / an sur l'encours mensuel (moteur unique)`;
    if (p.source === 'defaut') hint = `${hint ? `${hint} ` : ''}[H]`;
    return { ...l, valueEur: p.valeur, ...(hint !== undefined ? { hint } : {}) };
  });
}

// ── Écarts poste par poste (mode « parallele ») ──────────────────────────────

export interface EcartPoste {
  readonly section: string;
  readonly label: string;
  readonly ancien: number;
  readonly unique: number;
  readonly ecart: number;
  readonly explication: string;
}

const EXPLICATIONS: Readonly<Record<string, string>> = {
  'Intérêts intercalaires': "règle différente : taux × (foncier acte en main + 0,5 × travaux), sans durée → intérêts sur l'encours mensuel de l'échéancier",
  'Total financement': 'suit les intérêts (règle de l\'encours)',
  'COÛT TOTAL OPÉRATION': "intérêts sur l'encours ; parking désormais compté dans le coût total (défaut de l'ancien calcul)",
  'MARGE BRUTE': 'conséquence de l\'écart de coût total',
  'CA logements': 'recettes reconstruites différemment',
  'CA TOTAL': 'recettes reconstruites différemment',
};

/** Écarts (unique − ancien) des lignes de même libellé ; seuil 0,50 € (arrondis du moteur unique au centime). */
export function ecartsPostes(ancien: readonly LigneAffichee[], unique: readonly LigneAffichee[], seuilEur = 0.5): EcartPoste[] {
  const out: EcartPoste[] = [];
  ancien.forEach((a, k) => {
    const u = unique[k];
    if (!u || u.label !== a.label) return;
    const e = arrondi2(u.valueEur - a.valueEur);
    if (Math.abs(e) < seuilEur) return;
    out.push({ section: a.section, label: a.label, ancien: arrondi2(a.valueEur), unique: arrondi2(u.valueEur), ecart: e, explication: EXPLICATIONS[a.label] ?? 'à analyser' });
  });
  return out;
}

export interface EcartIndicateur { readonly libelle: string; readonly ancien: number | null; readonly unique: number | null; readonly ecart: number | null; readonly unite: '€' | '%' | 'pts'; readonly explication: string }

/** Indicateurs hors lignes : marge %, foncier maximal, TRI. */
export function ecartsIndicateurs(ancien: { margePct: number; foncierMax: number | null; triPct: number | null }, u: BilanPageUnique): EcartIndicateur[] {
  const d = (a: number | null, b: number | null) => (a === null || b === null ? null : arrondi2(b - a));
  return [
    { libelle: 'Marge en % du CA', ancien: arrondi2(ancien.margePct), unique: u.margePct, ecart: d(ancien.margePct, u.margePct), unite: 'pts', explication: 'conséquence des écarts de coût' },
    { libelle: 'Foncier maximal (marge cible)', ancien: ancien.foncierMax, unique: u.foncierMax, ecart: d(ancien.foncierMax, u.foncierMax), unite: '€', explication: "même recherche du prix, sur le moteur unique (intérêts sur l'encours)" },
    { libelle: u.fondsPropresSource === 'saisi' ? `TRI (fonds propres saisis : ${Math.round(u.fondsPropresTriEur).toLocaleString('fr-FR')} €)` : 'TRI (fonds propres = 30 % du coût)', ancien: ancien.triPct === null ? null : arrondi2(ancien.triPct), unique: u.triFondsPropresPct, ecart: d(ancien.triPct === null ? null : arrondi2(ancien.triPct), u.triFondsPropresPct), unite: 'pts', explication: '((FP + marge)/FP)^(1/années) − 1 → TRI des flux mensuels de fonds propres' },
  ];
}

// ── Champs `computed` de la page (mode « unique ») ───────────────────────────

/** Champs du calcul de la page remplacés par ceux du moteur unique (les autres restent). */
export interface ComputedPage<L extends LigneAffichee> {
  lines: readonly L[];
  notes: readonly string[];
}

export const NOTE_MOTEUR_UNIQUE = "Bilan calculé par le moteur de bilan unique : intérêts sur l'encours mensuel, parking compté dans le coût total, TRI sur les flux de fonds propres.";

export function computedAvecMoteurUnique<C extends ComputedPage<LigneAffichee>>(
  c: C, u: BilanPageUnique, ctx: { sdpM2: number; surfaceVendableM2: number; nbLogements: number },
): C {
  const safeNb = ctx.nbLogements > 0 ? ctx.nbLogements : 1;
  return {
    ...c,
    caLogements: u.caTotal, caTotal: u.caTotal,
    foncier: u.foncier, fraisNotaire: u.fraisNotaire, taxesAcq: u.taxesAcq, totalFoncier: u.totalFoncier,
    surveyor: u.surveyor, geotech: u.geotech, moe: u.moe, bet: u.bet, spsCtOpc: u.spsCtOpc, insuranceDo: u.insuranceDo, misc: u.misc, totalEtudes: u.totalEtudes,
    vrd: u.vrd, ext: u.ext, aleas: u.aleas, totalTravaux: u.totalTravaux,
    taxeAmenagement: u.taxeAmenagement, totalTaxes: u.totalTaxes,
    marketingPct: u.marketingPct, marketingFixed: u.marketingFixed, totalCom: u.totalCom,
    intercalaires: u.intercalaires, fraisFin: u.fraisFin, totalFin: u.totalFin,
    coutTotal: u.coutTotal, marge: u.marge, margePct: u.margePct,
    coutRevientEurM2Hab: ctx.surfaceVendableM2 > 0 ? u.coutTotal / ctx.surfaceVendableM2 : 0,
    coutRevientEurM2Sdp: ctx.sdpM2 > 0 ? u.coutTotal / ctx.sdpM2 : 0,
    travauxEurM2Sdp: ctx.sdpM2 > 0 ? u.totalTravaux / ctx.sdpM2 : 0,
    prixParLogement: u.caTotal / safeNb,
    coutParLogement: u.coutTotal / safeNb,
    margeParLogement: u.marge / safeNb,
    lines: lignesAvecMoteurUnique(c.lines, u),
    notes: [...c.notes, NOTE_MOTEUR_UNIQUE],
  } as C;
}

// ── Page « Bilan » (bilan saisi) ─────────────────────────────────────────────

/**
 * Intérêts du crédit par le moteur unique (encours réellement tiré, coût hors foncier réparti sur la durée,
 * CA à la livraison — conventions du mode ombre). null si les données manquent (CA, coût total, foncier, durée).
 */
export function interetsBilanSaisiUnique(x: EntreeBilanSaisi): number | null {
  try {
    const e = ombreBilanSaisi(x).ecarts.find((k) => k.indicateur === 'Intérêts du crédit');
    return e && e.unique !== null ? e.unique : null;
  } catch { return null; }
}
