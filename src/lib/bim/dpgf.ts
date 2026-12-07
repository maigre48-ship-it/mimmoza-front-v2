// src/lib/bim/dpgf.ts — C2-BIM-CHIFFRAGE-1 (03/12/2026)
// ─────────────────────────────────────────────────────────────────────────────
// DPGF COMPLÈTE (Décomposition du Prix Global et Forfaitaire) tirée du chiffrage de la maquette (contrat
// `mimmoza-chiffrage` v1, contratChiffrage.ts) — module PUR, déterministe, testé par node --test.
//
//   construireDpgf(chiffrage, options) → Dpgf : par corps d'état, une ligne par ouvrage
//     n° / lot / ouvrage / désignation / unité / quantité (+ origine) / prix unitaire HT (+ origine ET source) / montant HT.
//
// RÈGLE « JAMAIS DE PRIX INVENTÉ » :
//   · une ligne chiffrée garde le prix du chiffrage du Studio, avec sa SOURCE dite (grille de référence Mimmoza datée,
//     ratio du lot, ou prix de l'utilisateur) ;
//   · un ouvrage que le Studio n'a pas pu chiffrer (`nonChiffre`, ou ligne du quantitatif sans prix) devient une ligne
//     « prix à renseigner » (quantité connue) ou « quantité et prix à renseigner » : prix et montant restent VIDES (null),
//     jamais 0, jamais un prix « au hasard » ; le total est alors dit PARTIEL ;
//   · seule une SAISIE de l'utilisateur (clé = identifiant de ligne) remplit une ligne à renseigner : provenance
//     « utilisateur », source « saisi par l'utilisateur le … ». Un prix déjà chiffré ne se change pas ici (une seule
//     voie de calcul) : c'est « Mes prix » du Studio, qui rechiffre — la saisie est ignorée et c'est dit.
// Calculs en centimes : sous-totaux et total = sommes exactes des lignes ; aléas au taux du chiffrage ; TVA du chiffrage.
// chiffragePourMaquette : montants par lot de la DPGF (saisies comprises) au format du contrat, pour la surbrillance des
// lots dans la visionneuse (selectionLots.tableauLots) sans la modifier.
// ─────────────────────────────────────────────────────────────────────────────

import {
  LOTS,
  type Chiffrage, type CodeLot, type LigneChiffree, type LigneQuantitatif, type NiveauChiffrage, type ProvenancePrix,
  type Quantitatif, type SourceQuantite, type TotalLot, type Unite,
} from './contratChiffrage.ts';

export const DPGF_FORMAT = 'mimmoza-dpgf' as const;
export const DPGF_VERSION = 1 as const;
export const MENTION_DPGF = 'Estimation — document non contractuel, à confronter aux offres de vos entreprises';
export const UNITES_DPGF: readonly Unite[] = ['U', 'ml', 'm2', 'm3', 'kg', 'ens', 'forfait'];
/** Bornes de saisie (au-delà : saisie refusée, dite). */
export const PRIX_SAISI_MAX = 10_000_000;
export const QUANTITE_SAISIE_MAX = 10_000_000;

export type StatutLigneDpgf = 'chiffree' | 'prix-a-renseigner' | 'quantite-et-prix-a-renseigner';

export const LIBELLES_STATUT: Readonly<Record<StatutLigneDpgf, string>> = {
  chiffree: 'chiffrée',
  'prix-a-renseigner': 'prix à renseigner',
  'quantite-et-prix-a-renseigner': 'quantité et prix à renseigner',
};
export const LIBELLES_SOURCE_QUANTITE: Readonly<Record<SourceQuantite, string>> = {
  mesure: 'mesurée sur la maquette',
  estime: 'estimée (règle dite)',
  saisi: 'saisie par l’utilisateur',
};
export const LIBELLES_PROVENANCE_PRIX: Readonly<Record<ProvenancePrix, string>> = {
  'grille-mimmoza': 'grille de référence Mimmoza',
  utilisateur: 'prix de l’utilisateur',
  'ratio-lot': 'ratio du lot (€ HT/m² SDP)',
};

export interface LigneDpgf {
  /** Numéro d'article : « <lot>.<rang sur 2 chiffres> » (ex. « 03.02 »), stable pour une même entrée. */
  readonly numero: string;
  /** Identifiant de la ligne du quantitatif / du chiffrage (clé des saisies). */
  readonly id: string;
  readonly lot: CodeLot;
  readonly ouvrage: string;
  readonly designation: string;
  readonly unite: Unite | null;
  readonly quantite: number | null;
  readonly sourceQuantite: SourceQuantite | null;
  readonly regle: string | null;
  readonly prixUnitaireHT: number | null;
  readonly provenancePrix: ProvenancePrix | null;
  /** Source TRAÇABLE du prix (toujours renseignée ; « aucun prix … » pour une ligne à renseigner). */
  readonly sourcePrix: string;
  readonly montantHT: number | null;
  readonly statut: StatutLigneDpgf;
  /** Pourquoi le Studio n'a pas chiffré la ligne (raison du `nonChiffre`), si c'est le cas. */
  readonly motif: string | null;
  /** Éléments de la maquette (et de l'IFC) à l'origine de la quantité. */
  readonly elements: readonly string[];
}

export interface LotDpgf {
  readonly code: CodeLot;
  readonly libelle: string;
  readonly lignes: readonly LigneDpgf[];
  /** Somme exacte des lignes chiffrées du lot. */
  readonly sousTotalHT: number;
  readonly lignesARenseigner: number;
  /** Part du sous-total dont la quantité est mesurée sur la maquette (0-1). */
  readonly partMesuree: number;
}

export interface Dpgf {
  readonly format: typeof DPGF_FORMAT;
  readonly version: typeof DPGF_VERSION;
  readonly niveau: NiveauChiffrage;
  readonly empreinteChiffrage: string;
  readonly empreinteModele: string;
  readonly dateValeur: string;
  readonly departement: string | null;
  readonly coefficientRegional: number;
  readonly lots: readonly LotDpgf[];
  readonly lignesChiffrees: number;
  readonly lignesARenseigner: number;
  /** Vrai quand aucune ligne n'est à renseigner. Faux : total PARTIEL (sous-estimé). */
  readonly complet: boolean;
  readonly totalHT: number;
  readonly aleas: { readonly taux: number; readonly montantHT: number };
  readonly totalAvecAleasHT: number;
  readonly tauxTVA: number;
  readonly montantTVA: number;
  readonly totalTTC: number;
  /** Montant HT par provenance des prix (grille, utilisateur, ratio du lot). */
  readonly parProvenance: Readonly<Record<ProvenancePrix, number>>;
  readonly saisiesAppliquees: number;
  readonly mention: string;
  /** Saisies refusées, incohérences relevées, total partiel : tout est DIT. */
  readonly avertissements: readonly string[];
  readonly hypotheses: readonly string[];
}

export interface SaisieDpgf {
  readonly prixUnitaireHT?: number;
  readonly quantite?: number;
  readonly unite?: Unite;
  /** C2-BIM-CHIFFRAGE-2 : date de CETTE saisie (AAAA-MM-JJ) ; prime sur `saisiesLe`. */
  readonly le?: string;
}

/** Prix de la grille publiée par le Studio (prixUtilisateurBim.lireGrillePubliee) : sert à citer la source. */
export interface PrixGrilleSource {
  readonly ouvrage: string;
  readonly unite: string;
  readonly source: string | null;
}

export interface OptionsDpgf {
  /** Quantitatif de la maquette (s'il est disponible) : donne quantité et unité aux lignes sans prix. */
  readonly quantitatif?: Quantitatif | null;
  /** Grille publiée : la source documentée de chaque prix de grille est citée ligne par ligne. */
  readonly grille?: readonly PrixGrilleSource[] | null;
  /** Saisies de l'utilisateur, par identifiant de ligne. */
  readonly saisies?: Readonly<Record<string, SaisieDpgf>> | null;
  /** Date des saisies (AAAA-MM-JJ), fournie : la fonction reste pure. */
  readonly saisiesLe?: string | null;
}

const LIBELLE_LOT: ReadonlyMap<string, string> = new Map(LOTS.map((l) => [l.code, l.libelle]));
const cents = (v: number): number => Math.round(v * 100 + (v >= 0 ? 1e-7 : -1e-7));
const r2 = (v: number): number => cents(v) / 100;
const fini = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const fr = (v: number): string => String(v).replace('.', ',');
/** Identifiant de ligne cité dans la raison d'un `nonChiffre` du Studio (« … — ligne 03.voile.b1 : prix à saisir »). */
const ID_DANS_RAISON = /ligne ([A-Za-z0-9][A-Za-z0-9._+-]*[A-Za-z0-9])/;

function sourcePrixChiffre(l: LigneChiffree, c: Chiffrage, grille: ReadonlyMap<string, string | null>): string {
  const reg = c.coefficientRegional !== 1 ? `, coefficient régional ×${fr(c.coefficientRegional)}${c.departement ? ` (département ${c.departement})` : ''}` : '';
  switch (l.provenancePrix) {
    case 'grille-mimmoza': {
      const doc = grille.get(`${l.ouvrage}|${l.unite}`);
      return `Grille de référence Mimmoza (bibliothèque d’ouvrages du Studio), valeur ${c.dateValeur}${reg}${doc ? ` — ${doc}` : ''}`;
    }
    case 'ratio-lot':
      return `Ratio € HT/m² SDP du lot (référentiel Mimmoza du Studio), valeur ${c.dateValeur}${reg}`;
    case 'utilisateur':
      return 'Prix saisi par l’utilisateur dans « Mes prix » (Espace 3D), appliqué par le chiffrage du modèle';
  }
}

interface Brouillon {
  id: string; lot: CodeLot; ouvrage: string; designation: string; unite: Unite | null; quantite: number | null;
  sourceQuantite: SourceQuantite | null; regle: string | null; elements: readonly string[]; motif: string | null;
}

export function construireDpgf(c: Chiffrage, o: OptionsDpgf = {}): Dpgf {
  const avertissements: string[] = [];
  const grille = new Map<string, string | null>((o.grille ?? []).map((g) => [`${g.ouvrage}|${g.unite}`, g.source]));
  const saisies = o.saisies ?? {};
  const saisiesUtilisees = new Set<string>();

  // 1) Lignes chiffrées par le Studio.
  const chiffrees: LigneDpgf[] = c.lignes.map((l) => ({
    numero: '', id: l.id, lot: l.lot, ouvrage: l.ouvrage, designation: l.designation, unite: l.unite, quantite: l.quantite,
    sourceQuantite: l.source, regle: l.regle, prixUnitaireHT: l.prixUnitaireHT, provenancePrix: l.provenancePrix,
    sourcePrix: sourcePrixChiffre(l, c, grille), montantHT: l.montantHT, statut: 'chiffree', motif: null, elements: [...(l.elements ?? [])],
  }));
  const idsChiffres = new Set(chiffrees.map((l) => l.id));
  for (const id of Object.keys(saisies)) {
    if (idsChiffres.has(id)) {
      saisiesUtilisees.add(id);
      avertissements.push(`Saisie ignorée pour la ligne ${id} : elle est déjà chiffrée — pour changer ce prix, passez par « Mes prix » (le modèle est alors rechiffré).`);
    }
  }

  // 2) Lignes à renseigner : lignes du quantitatif sans prix, puis ouvrages non chiffrés du Studio.
  const brouillons: Brouillon[] = [];
  const parId = new Map<string, Brouillon>();
  const q = o.quantitatif ?? null;
  if (q && q.empreinteModele !== c.empreinteModele) {
    avertissements.push(`Quantitatif d’un autre état du modèle (empreinte ${q.empreinteModele} ≠ ${c.empreinteModele}) : non utilisé — régénérez le chiffrage.`);
  } else if (q) {
    for (const l of q.lignes as readonly LigneQuantitatif[]) {
      if (idsChiffres.has(l.id) || parId.has(l.id) || !LIBELLE_LOT.has(l.lot)) continue;
      const b: Brouillon = {
        id: l.id, lot: l.lot, ouvrage: l.ouvrage, designation: l.designation, unite: l.unite,
        quantite: fini(l.quantite) && l.quantite >= 0 ? l.quantite : null, sourceQuantite: fini(l.quantite) && l.quantite >= 0 ? l.source : null,
        regle: l.regle, elements: [...(l.elements ?? [])], motif: null,
      };
      brouillons.push(b); parId.set(b.id, b);
    }
  }
  c.nonChiffre.forEach((n, i) => {
    const idCite = ID_DANS_RAISON.exec(n.raison)?.[1];
    const cible = (idCite && parId.get(idCite)) || brouillons.find((b) => b.motif === null && b.lot === n.lot && b.ouvrage === n.ouvrage);
    if (cible) { cible.motif = n.raison; return; }
    if (!LIBELLE_LOT.has(n.lot)) { avertissements.push(`Ouvrage non chiffré « ${n.ouvrage} » sur un lot inconnu (${n.lot}) : non repris dans la DPGF.`); return; }
    const id = idCite && !idsChiffres.has(idCite) ? idCite : `${n.lot}.${n.ouvrage}.a-renseigner-${i + 1}`;
    const b: Brouillon = { id, lot: n.lot, ouvrage: n.ouvrage, designation: n.ouvrage, unite: null, quantite: null, sourceQuantite: null, regle: null, elements: [], motif: n.raison };
    brouillons.push(b); parId.set(b.id, b);
  });

  // 3) Saisies de l'utilisateur sur les lignes à renseigner (jamais d'autre source de prix ici).
  const quandGeneral = o.saisiesLe && /^\d{4}-\d{2}-\d{2}$/.test(o.saisiesLe) ? ` le ${o.saisiesLe}` : '';
  let saisiesAppliquees = 0;
  const aRenseigner: LigneDpgf[] = brouillons.map((b) => {
    const s = saisies[b.id];
    if (s) saisiesUtilisees.add(b.id);
    const quand = s?.le && /^\d{4}-\d{2}-\d{2}$/.test(s.le) ? ` le ${s.le}` : quandGeneral;
    let quantite = b.quantite, sourceQuantite = b.sourceQuantite, unite = b.unite, regle = b.regle;
    let prix: number | null = null;
    if (s) {
      if (s.unite !== undefined) {
        if (!UNITES_DPGF.includes(s.unite)) avertissements.push(`Saisie ignorée pour la ligne ${b.id} : unité « ${String(s.unite)} » inconnue.`);
        else if (unite !== null && unite !== s.unite) avertissements.push(`Saisie ignorée pour la ligne ${b.id} : unité ${s.unite} différente de celle du métré (${unite}).`);
        else unite = s.unite;
      }
      if (s.quantite !== undefined) {
        if (!fini(s.quantite) || s.quantite < 0 || s.quantite > QUANTITE_SAISIE_MAX) avertissements.push(`Quantité saisie refusée pour la ligne ${b.id} (${String(s.quantite)}) : nombre positif attendu.`);
        else if (quantite !== null && sourceQuantite === 'mesure') avertissements.push(`Quantité saisie ignorée pour la ligne ${b.id} : la quantité est mesurée sur la maquette.`);
        else { quantite = s.quantite; sourceQuantite = 'saisi'; regle = `quantité saisie par l’utilisateur${quand}`; }
      }
      if (s.prixUnitaireHT !== undefined) {
        if (!fini(s.prixUnitaireHT) || s.prixUnitaireHT < 0 || s.prixUnitaireHT > PRIX_SAISI_MAX) avertissements.push(`Prix saisi refusé pour la ligne ${b.id} (${String(s.prixUnitaireHT)}) : montant positif attendu.`);
        else prix = r2(s.prixUnitaireHT);
      }
    }
    if (prix !== null && quantite !== null && unite !== null) {
      saisiesAppliquees++;
      return {
        numero: '', id: b.id, lot: b.lot, ouvrage: b.ouvrage, designation: b.designation, unite, quantite, sourceQuantite, regle,
        prixUnitaireHT: prix, provenancePrix: 'utilisateur', sourcePrix: `Prix saisi par l’utilisateur dans la DPGF${quand}`,
        montantHT: r2(quantite * prix), statut: 'chiffree', motif: b.motif, elements: b.elements,
      } satisfies LigneDpgf;
    }
    if (prix !== null) avertissements.push(`Prix saisi pour la ligne ${b.id} en attente : ${unite === null ? 'unité' : 'quantité'} à renseigner aussi.`);
    const statut: StatutLigneDpgf = quantite !== null && unite !== null ? 'prix-a-renseigner' : 'quantite-et-prix-a-renseigner';
    return {
      numero: '', id: b.id, lot: b.lot, ouvrage: b.ouvrage, designation: b.designation, unite, quantite, sourceQuantite, regle,
      prixUnitaireHT: null, provenancePrix: null, sourcePrix: 'Aucun prix connu (ni grille Mimmoza ni prix de l’utilisateur) : prix à renseigner',
      montantHT: null, statut, motif: b.motif, elements: b.elements,
    } satisfies LigneDpgf;
  });
  for (const id of Object.keys(saisies)) {
    if (!saisiesUtilisees.has(id)) avertissements.push(`Saisie ignorée : aucune ligne « ${id} » dans la DPGF.`);
  }

  // 4) Regroupement par lot (ordre du contrat), numérotation, sous-totaux en centimes.
  const toutes = [...chiffrees, ...aRenseigner];
  const lots: LotDpgf[] = [];
  let totalC = 0, renseigner = 0, nbChiffrees = 0;
  const prov: Record<ProvenancePrix, number> = { 'grille-mimmoza': 0, utilisateur: 0, 'ratio-lot': 0 };
  for (const lot of LOTS) {
    const ls = toutes.filter((l) => l.lot === lot.code);
    if (ls.length === 0) continue;
    const numerotees = ls.map((l, i) => ({ ...l, numero: `${lot.code}.${String(i + 1).padStart(2, '0')}` }));
    const ch = numerotees.filter((l) => l.montantHT !== null);
    const sC = ch.reduce((s, l) => s + cents(l.montantHT!), 0);
    const mC = ch.filter((l) => l.sourceQuantite === 'mesure').reduce((s, l) => s + cents(l.montantHT!), 0);
    for (const l of ch) prov[l.provenancePrix!] += cents(l.montantHT!);
    const nR = numerotees.length - ch.length;
    totalC += sC; renseigner += nR; nbChiffrees += ch.length;
    lots.push({ code: lot.code, libelle: lot.libelle, lignes: numerotees, sousTotalHT: sC / 100, lignesARenseigner: nR, partMesuree: sC > 0 ? Math.round((mC / sC) * 10000) / 10000 : 0 });
  }
  for (const k of Object.keys(prov) as ProvenancePrix[]) prov[k] = prov[k] / 100;

  const totalHT = totalC / 100;
  const aleasC = cents(totalHT * c.aleas.taux);
  const totalAvecAleasHT = (totalC + aleasC) / 100;
  const totalTTC = r2(totalAvecAleasHT * (1 + c.tauxTVA));

  // Contrôle : sans ajout, la DPGF retrouve le total du chiffrage (sinon c'est DIT, rien n'est corrigé).
  const ajout = aRenseigner.reduce((s, l) => s + (l.montantHT !== null ? cents(l.montantHT) : 0), 0) / 100;
  if (Math.abs(totalHT - ajout - c.totalHT) > Math.max(5, c.totalHT * 0.005)) {
    avertissements.push(`Incohérence : la somme des lignes chiffrées (${fr(r2(totalHT - ajout))} €) diffère du total du chiffrage (${fr(c.totalHT)} €) — à vérifier avant usage.`);
  }
  if (renseigner > 0) avertissements.push(`${renseigner} ligne(s) à renseigner : total PARTIEL, sous-estimé d’autant.`);

  const hypotheses = [
    `DPGF tirée du chiffrage du modèle (${c.niveau === 'dpgf' ? 'détail par ouvrage' : 'ratios par corps d’état'}), valeur ${c.dateValeur}.`,
    `Aléas et imprévus : ${fr(Math.round(c.aleas.taux * 1000) / 10)} % du total HT, présentés à part ; TVA ${fr(Math.round(c.tauxTVA * 1000) / 10)} %.`,
    ...(saisiesAppliquees > 0 ? [`${saisiesAppliquees} ligne(s) complétée(s) par des prix saisis par l’utilisateur${quandGeneral}.`] : []),
    ...c.hypotheses,
  ];

  return {
    format: DPGF_FORMAT, version: DPGF_VERSION, niveau: c.niveau, empreinteChiffrage: c.empreinte, empreinteModele: c.empreinteModele,
    dateValeur: c.dateValeur, departement: c.departement, coefficientRegional: c.coefficientRegional,
    lots, lignesChiffrees: nbChiffrees, lignesARenseigner: renseigner, complet: renseigner === 0,
    totalHT, aleas: { taux: c.aleas.taux, montantHT: aleasC / 100 }, totalAvecAleasHT, tauxTVA: c.tauxTVA,
    montantTVA: r2(totalTTC - totalAvecAleasHT), totalTTC, parProvenance: prov, saisiesAppliquees,
    mention: MENTION_DPGF, avertissements, hypotheses,
  };
}

/** Lignes encore à renseigner (pour la question à poser à l'utilisateur). */
export function lignesARenseigner(d: Dpgf): LigneDpgf[] {
  return d.lots.flatMap((l) => l.lignes.filter((x) => x.statut !== 'chiffree'));
}

/**
 * Montants de la DPGF (saisies comprises) au format du contrat, pour la visionneuse : `selectionLots.tableauLots(maquette,
 * lots, chiffragePourMaquette(dpgf, chiffrage))` met chaque lot en surbrillance avec SON montant de DPGF. Les lots dont
 * toutes les lignes sont à renseigner restent absents (« non chiffré » dans la visionneuse), jamais à 0.
 */
export function chiffragePourMaquette(d: Dpgf, c: Chiffrage): Chiffrage {
  const lignes: LigneChiffree[] = d.lots.flatMap((l) => l.lignes.filter((x) => x.montantHT !== null).map((x) => ({
    id: x.id, lot: x.lot, ouvrage: x.ouvrage, designation: x.designation, unite: x.unite!, quantite: x.quantite!, source: x.sourceQuantite!,
    regle: x.regle ?? '', ...(x.elements.length ? { elements: x.elements } : {}),
    prixUnitaireHT: x.prixUnitaireHT!, provenancePrix: x.provenancePrix!, montantHT: x.montantHT!,
  })));
  const lots: TotalLot[] = d.lots.filter((l) => l.sousTotalHT > 0).map((l) => ({
    lot: l.code, libelle: l.libelle, montantHT: l.sousTotalHT, partMesuree: l.partMesuree, lignes: l.lignes.length - l.lignesARenseigner,
  }));
  const sdp = c.ratios.parM2SDP && c.totalHT > 0 ? c.totalHT / c.ratios.parM2SDP : null;
  const shab = c.ratios.parM2SHAB && c.totalHT > 0 ? c.totalHT / c.ratios.parM2SHAB : null;
  const nb = c.ratios.parLogement && c.totalHT > 0 ? c.totalHT / c.ratios.parLogement : null;
  return {
    ...c, lignes, lots, totalHT: d.totalHT, aleas: { ...d.aleas }, totalAvecAleasHT: d.totalAvecAleasHT, totalTTC: d.totalTTC,
    ratios: { parM2SDP: sdp ? r2(d.totalHT / sdp) : null, parM2SHAB: shab ? r2(d.totalHT / shab) : null, parLogement: nb ? r2(d.totalHT / nb) : null },
    nonChiffre: lignesARenseigner(d).map((l) => ({ lot: l.lot, ouvrage: l.ouvrage, raison: l.motif ?? LIBELLES_STATUT[l.statut] })),
  };
}
