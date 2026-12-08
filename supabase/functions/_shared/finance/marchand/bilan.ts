// supabase/functions/_shared/finance/marchand/bilan.ts
// =============================================================================
// MARCHAND-BILAN-1 — Bilan d'une opération de MARCHAND DE BIENS (achat, travaux,
// division éventuelle, revente). Module PUR et DÉTERMINISTE (aucun réseau, aucune
// horloge, aucun aléa) : lu par le site (adaptateurs des écrans Marchand et
// Investisseur), par le serveur (outil du tchat, voir chat.ts) et par l'export.
//
// Conventions :
//   · montants en euros ; prix d'achat = prix payé au vendeur ; prix de revente =
//     prix payé par l'acquéreur (TVA comprise le cas échéant) ;
//   · travaux, honoraires et frais de division saisis HT ; comptés HT si la
//     revente est taxée (TVA récupérable), TTC sinon (REGLES_MARCHAND.deductionTva) ;
//   · marge en % du COÛT DE REVIENT (convention marchand) ET en % du CA HT
//     (convention promoteur), les deux affichées, jamais confondues ;
//   · une donnée absente n'est jamais transformée en zéro : elle part dans
//     `manques` ; un poste facultatif absent vaut 0 € et est signalé ;
//   · tous les montants de sortie sont arrondis au centime (arrondi2), une fois.
// =============================================================================
import { arrondi2, fmt } from '../bilan/moteur.ts';
import { annualiser, triMensuel } from '../bilan/tri.ts';
import { computeTravauxSimulation } from './travaux/simulateur.ts';
import type { ComputedTravaux, TravauxSimulationV1 } from './travaux/types.ts';
import {
  REGLES_MARCHAND, regimeTvaRevente, tvaIncluse, tvaSurMarge,
  type CleRegle, type NatureBien, type RegimeTvaRevente,
} from './regles.ts';

export type RegimeAcquisition = 'marchand' | 'droit_commun';
export type Provenance = 'saisi' | 'defaut' | 'calcule';

export interface LotRevente {
  readonly libelle?: string;
  /** Prix payé par l'acquéreur (TVA comprise si la vente est taxée)… */
  readonly prixEur?: number;
  /** …ou surface × prix au m². */
  readonly surfaceM2?: number;
  readonly prixEurM2?: number;
}

export interface DevisTravaux { readonly libelle: string; readonly montantHT: number }

export interface TravauxMarchand {
  /** Simulation du simulateur de travaux du site (même barème, même calcul : travaux/simulateur.ts). */
  readonly simulation?: TravauxSimulationV1;
  /** Devis d'entreprises (HT) — s'ajoutent au barème : ne pas chiffrer deux fois le même lot. */
  readonly devis?: readonly DevisTravaux[];
  /** Montant global saisi (HT). */
  readonly montantHT?: number;
  /** Taux de TVA des travaux et honoraires (défaut [H] 20 %). */
  readonly tvaPct?: number;
}

export type FinancementMarchand =
  /** Crédit marchand in fine (REGLES_MARCHAND.quotiteCredit). */
  | { readonly mode: 'credit'; readonly quotitePct: number; readonly tauxAnnuelPct: number; readonly fraisDossierEur?: number }
  /** Frais financiers déjà chiffrés (écrans existants) ; fonds propres facultatifs pour le TRI fonds propres approché. */
  | { readonly mode: 'forfait'; readonly fraisFinanciersEur: number; readonly fondsPropresEur?: number }
  | { readonly mode: 'aucun' };

export interface EntreesMarchand {
  readonly titre?: string;
  /** Prix d'achat payé au vendeur. null = inconnu (seul le prix d'achat cible reste calculable). */
  readonly prixAchatEur: number | null;
  readonly fraisAgenceAchatEur?: number;
  /** Défaut « marchand » : assujetti TVA prenant l'engagement de revendre (CGI art. 1115). */
  readonly regimeAcquisition?: RegimeAcquisition;
  /** Décompte du notaire (droits + émoluments + débours) : remplace le calcul. */
  readonly fraisAcquisitionEur?: number;
  /** Frais d'acquisition en % du prix, tout compris (écrans existants) : remplace le calcul. */
  readonly fraisAcquisitionPct?: number;
  readonly fraisNotairePct?: number;
  readonly droitsDroitCommunPct?: number;
  readonly travaux?: TravauxMarchand;
  /** Honoraires HT (architecte, diagnostics, avocat…) hors maîtrise d'œuvre en %. */
  readonly honorairesEur?: number;
  readonly moePctTravaux?: number;
  /** Division : présence + frais HT (géomètre-expert, état descriptif, compteurs…). */
  readonly division?: { readonly fraisEur: number };
  readonly portageMensuelEur?: number;
  /** Autres coûts (forfait, comptés tels quels, sans TVA). */
  readonly autresCoutsEur?: number;
  readonly ventes: readonly LotRevente[];
  readonly fraisVentePct?: number;
  readonly natureBien?: NatureBien;
  readonly optionTva?: boolean;
  readonly acquisitionOuvreDroitDeduction?: boolean;
  /** Forçage du régime de TVA de la revente (sinon déduit de natureBien / option / déduction). */
  readonly regimeTvaRevente?: RegimeTvaRevente;
  readonly tvaVentePct?: number;
  readonly dureeTravauxMois?: number;
  readonly dureeCommercialisationMois?: number;
  readonly financement?: FinancementMarchand;
  /** Marge visée pour le prix d'achat cible, en % du coût de revient. */
  readonly margeCiblePctCout?: number;
}

export interface Poste {
  readonly cle: string;
  readonly libelle: string;
  readonly valeur: number;
  readonly formule: string;
  readonly source: Provenance;
  readonly origine?: string;
}

export interface HypotheseMarchand {
  readonly cle: string;
  readonly libelle: string;
  readonly valeur: number | string;
  readonly unite: string;
  readonly provenance: Provenance;
  /** Source ; « [H] » = hypothèse Mimmoza, pas une règle officielle. */
  readonly source: string;
}

export interface Tri { readonly annuelPct: number | null; readonly mensuelPct: number | null; readonly motif?: string; readonly methode: string }

export interface ResultatMarchand {
  readonly version: 'mimmoza-bilan-marchand/1';
  readonly titre: string;
  readonly complet: boolean;
  readonly manques: readonly string[];
  readonly postes: readonly Poste[];
  readonly hypotheses: readonly HypotheseMarchand[];
  readonly regles: readonly { readonly cle: string; readonly libelle: string; readonly valeur: number | string; readonly source: string; readonly url?: string; readonly h: boolean }[];
  readonly avertissements: readonly string[];
  readonly regimeTva: RegimeTvaRevente;
  readonly division: boolean;
  readonly travaux: { readonly simulation: ComputedTravaux | null; readonly totalHT: number; readonly tvaRecuperable: boolean };
  readonly indicateurs: {
    readonly prixAchat: number | null;
    readonly fraisAcquisition: number;
    readonly coutAcquisition: number;
    readonly travauxRetenus: number;
    readonly fraisFinanciers: number;
    readonly coutRevient: number;
    readonly prixVenteTotal: number;
    readonly tvaDue: number;
    readonly fraisVente: number;
    readonly caHT: number;
    readonly recettesNettes: number;
    readonly margeNette: number;
    readonly margePctCout: number | null;
    readonly margePctCa: number | null;
    readonly fondsPropresMax: number | null;
    readonly dureeMois: number | null;
  };
  readonly tri: { readonly projet: Tri; readonly fondsPropres: Tri };
  /** Flux mensuels (mois 0 à la vente) : projet hors financement, fonds propres. */
  readonly flux: { readonly projet: readonly number[]; readonly fondsPropres: readonly number[] } | null;
}

const fini = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const pos = (v: number | undefined) => (fini(v) && v > 0 ? v : 0);

function prixLot(l: LotRevente): number | null {
  if (fini(l.prixEur)) return l.prixEur;
  if (fini(l.surfaceM2) && fini(l.prixEurM2)) return l.surfaceM2 * l.prixEurM2;
  return null;
}

function regle(cle: CleRegle) {
  const r = REGLES_MARCHAND[cle];
  return { cle: r.cle, libelle: r.libelle, valeur: r.valeur, source: r.source, h: r.h, ...('url' in r ? { url: r.url } : {}) };
}

/** Calcul brut (sans arrondi) réutilisé par le bilan et par la recherche du prix d'achat cible. */
function calculer(e: EntreesMarchand, prixAchat: number) {
  const hyps: HypotheseMarchand[] = [];
  const regles = new Set<CleRegle>(['calendrier']);
  const avert: string[] = [];
  const postes: Poste[] = [];
  const hyp = (cle: string, libelle: string, valeur: number | string, unite: string, provenance: Provenance, source: string) =>
    hyps.push({ cle, libelle, valeur, unite, provenance, source });
  const poste = (cle: string, libelle: string, valeur: number, formule: string, source: Provenance = 'calcule', origine?: string) =>
    postes.push({ cle, libelle, valeur, formule, source, ...(origine ? { origine } : {}) });

  // ── TVA de la revente ──
  const nature = e.natureBien ?? 'immeuble_plus_5_ans';
  const option = e.optionTva === true;
  const deduction = e.acquisitionOuvreDroitDeduction === true;
  if (!e.natureBien) hyp('natureBien', 'Nature du bien', nature, '', 'defaut', '[H] bien existant achevé depuis plus de 5 ans (cas courant du marchand) — à confirmer');
  const regime: RegimeTvaRevente = e.regimeTvaRevente ?? regimeTvaRevente(nature, option, deduction);
  regles.add(nature === 'immeuble_5_ans_au_plus' ? 'tvaImmeubleNeuf' : nature === 'terrain_a_batir' ? 'tvaTerrainABatir' : 'tvaImmeubleAncien');
  if (regime === 'marge') regles.add('baseMarge');
  regles.add('deductionTva');
  const tvaVente = fini(e.tvaVentePct) ? e.tvaVentePct : REGLES_MARCHAND.tvaVentePct.valeur;
  if (regime !== 'exoneree') {
    regles.add('tvaVentePct');
    hyp('tvaVentePct', 'TVA de la revente', tvaVente, '%', fini(e.tvaVentePct) ? 'saisi' : 'defaut', REGLES_MARCHAND.tvaVentePct.source);
  }
  hyp('regimeTvaRevente', 'Régime de TVA de la revente', regime, '', e.regimeTvaRevente ? 'saisi' : 'calcule',
    e.regimeTvaRevente ? 'forcé par l\'utilisateur' : `${nature}${option ? ', option TVA' : ''}${deduction ? ', achat avec droit à déduction' : ', achat sans droit à déduction'}`);
  const recup = regime !== 'exoneree';
  const tvaTrav = fini(e.travaux?.tvaPct) ? e.travaux!.tvaPct! : REGLES_MARCHAND.tvaTravauxPct.valeur;
  const coefTva = recup ? 1 : 1 + tvaTrav / 100;
  const libTva = recup ? 'HT (TVA récupérable : revente taxée)' : `TTC (× ${fmt(coefTva, 4)} : revente exonérée, TVA non récupérable)`;
  if (!recup) {
    regles.add('tvaTravauxPct');
    hyp('tvaTravauxPct', 'TVA sur travaux et honoraires', tvaTrav, '%', fini(e.travaux?.tvaPct) ? 'saisi' : 'defaut', REGLES_MARCHAND.tvaTravauxPct.source);
  }

  // ── Acquisition ──
  const regimeAcq: RegimeAcquisition = e.regimeAcquisition ?? 'marchand';
  let droits = 0;
  let fraisAcq: number;
  let droitsConnus = true;
  if (fini(e.fraisAcquisitionEur)) {
    fraisAcq = e.fraisAcquisitionEur;
    droitsConnus = false;
    poste('foncier.frais', 'Frais d\'acquisition (décompte saisi)', fraisAcq, 'montant saisi', 'saisi');
  } else if (fini(e.fraisAcquisitionPct)) {
    fraisAcq = prixAchat * e.fraisAcquisitionPct / 100;
    droitsConnus = false;
    poste('foncier.frais', 'Frais d\'acquisition', fraisAcq, `${fmt(prixAchat)} × ${fmt(e.fraisAcquisitionPct)} %`, 'calcule', 'taux tout compris saisi');
  } else {
    const notairePct = fini(e.fraisNotairePct) ? e.fraisNotairePct : REGLES_MARCHAND.fraisNotairePct.valeur;
    regles.add('fraisNotairePct');
    hyp('fraisNotairePct', REGLES_MARCHAND.fraisNotairePct.libelle, notairePct, '% du prix', fini(e.fraisNotairePct) ? 'saisi' : 'defaut', `[H] ${REGLES_MARCHAND.fraisNotairePct.source}`);
    if (regimeAcq === 'marchand') {
      regles.add('tpfMarchandPct'); regles.add('delaiReventeMois'); regles.add('decheance');
      droits = prixAchat * REGLES_MARCHAND.tpfMarchandPct.valeur / 100;
      poste('foncier.droits', 'Taxe de publicité foncière (engagement de revendre)', droits, `${fmt(prixAchat)} × 0,715 %`, 'calcule', 'CGI art. 1115 et 1020 ; BOI-ENR-DMTOI-10-50');
      if (!e.regimeAcquisition) hyp('regimeAcquisition', 'Régime d\'acquisition', 'marchand (engagement de revendre)', '', 'defaut', '[H] acquéreur assujetti à la TVA prenant l\'engagement de revendre dans l\'acte (CGI art. 1115) — sinon choisir « droit_commun »');
    } else {
      const pct = fini(e.droitsDroitCommunPct) ? e.droitsDroitCommunPct : REGLES_MARCHAND.droitsDroitCommunPct.valeur;
      regles.add('droitsDroitCommunPct');
      hyp('droitsDroitCommunPct', REGLES_MARCHAND.droitsDroitCommunPct.libelle, pct, '% du prix', fini(e.droitsDroitCommunPct) ? 'saisi' : 'defaut', `[H] ${REGLES_MARCHAND.droitsDroitCommunPct.source}`);
      droits = prixAchat * pct / 100;
      poste('foncier.droits', 'Droits de mutation (droit commun)', droits, `${fmt(prixAchat)} × ${fmt(pct)} %`);
    }
    const emol = prixAchat * notairePct / 100;
    poste('foncier.notaire', 'Émoluments, CSI et débours', emol, `${fmt(prixAchat)} × ${fmt(notairePct)} %`);
    fraisAcq = droits + emol;
  }
  const agence = pos(e.fraisAgenceAchatEur);
  poste('foncier.prix', 'Prix d\'achat', prixAchat, 'saisi', 'saisi');
  if (agence) poste('foncier.agence', 'Honoraires d\'agence à l\'achat', agence, 'montant saisi', 'saisi');
  const coutAcq = prixAchat + fraisAcq + agence;

  // ── Travaux ──
  let simu: ComputedTravaux | null = null;
  let travauxHT = 0;
  if (e.travaux?.simulation) {
    simu = computeTravauxSimulation(e.travaux.simulation);
    travauxHT += simu.totalWithBuffer;
    poste('travaux.bareme', 'Travaux — barème du simulateur (aléas compris)', simu.totalWithBuffer,
      `${fmt(simu.total)} HT × (1 + ${fmt(simu.bufferPct * 100)} % aléas), coef. complexité ${fmt(simu.complexityCoef)} inclus ; ${simu.mentionZone ?? 'zone inconnue : tarif province'} ; IPEA × ${fmt(simu.actualisationIpea?.coef ?? 1, 4)}`, 'calcule',
      'travaux/simulateur.ts (même calcul que la page Simulation travaux) ; barème = hypothèse interne Mimmoza');
  }
  for (const [i, d] of (e.travaux?.devis ?? []).entries()) {
    if (!fini(d.montantHT)) continue;
    travauxHT += d.montantHT;
    poste(`travaux.devis.${i}`, `Travaux — devis : ${d.libelle}`, d.montantHT, 'devis saisi (HT)', 'saisi');
  }
  if (fini(e.travaux?.montantHT)) {
    travauxHT += e.travaux!.montantHT!;
    poste('travaux.montant', 'Travaux — montant saisi', e.travaux!.montantHT!, 'montant saisi (HT)', 'saisi');
  }
  const travaux = travauxHT * coefTva;
  if (travauxHT > 0 && !recup) poste('travaux.tva', 'TVA non récupérable sur travaux', travaux - travauxHT, `${fmt(travauxHT)} × ${fmt(tvaTrav)} %`);

  // ── Honoraires, division, portage, autres ──
  const moe = fini(e.moePctTravaux) ? travauxHT * e.moePctTravaux / 100 : 0;
  const honorairesHT = pos(e.honorairesEur) + moe;
  const honoraires = honorairesHT * coefTva;
  if (moe) poste('honoraires.moe', 'Maîtrise d\'œuvre', moe * coefTva, `${fmt(travauxHT)} × ${fmt(e.moePctTravaux!)} % ${libTva}`);
  if (pos(e.honorairesEur)) poste('honoraires.autres', 'Honoraires (architecte, diagnostics…)', pos(e.honorairesEur) * coefTva, `${fmt(pos(e.honorairesEur))} ${libTva}`);
  const division = !!e.division || e.ventes.length > 1;
  const fraisDivision = pos(e.division?.fraisEur) * coefTva;
  if (division && fraisDivision) poste('division.frais', 'Frais de division (géomètre, état descriptif, compteurs…)', fraisDivision, `${fmt(pos(e.division?.fraisEur))} ${libTva}`);
  if (division && !e.division) avert.push('Division : plusieurs lots revendus mais aucun frais de division saisi (géomètre-expert, état descriptif de division, compteurs) — 0 € retenu.');
  const autres = pos(e.autresCoutsEur);
  if (autres) poste('autres', 'Autres coûts', autres, 'montant saisi', 'saisi');

  // ── Revente ──
  const prixLots = e.ventes.map(prixLot);
  const prixVente = prixLots.reduce<number>((s, p) => s + (p ?? 0), 0);
  prixLots.forEach((p, i) => { if (p !== null) poste(`vente.${i}`, `Revente — ${e.ventes[i].libelle ?? (e.ventes.length > 1 ? `lot ${i + 1}` : 'bien')}`, p, fini(e.ventes[i].prixEur) ? 'prix saisi' : `${fmt(e.ventes[i].surfaceM2!)} m² × ${fmt(e.ventes[i].prixEurM2!)} €/m²`, fini(e.ventes[i].prixEur) ? 'saisi' : 'calcule'); });
  let tvaDue = 0;
  if (regime === 'prix_total') {
    tvaDue = tvaIncluse(prixVente, tvaVente);
    poste('vente.tva', 'TVA sur le prix total', tvaDue, `${fmt(prixVente)} × ${fmt(tvaVente)} / ${fmt(100 + tvaVente)}`);
  } else if (regime === 'marge') {
    const baseAchat = prixAchat + droits;
    if (!droitsConnus) avert.push('TVA sur marge : décompte des frais d\'acquisition saisi en bloc, droits de mutation non isolés — seul le prix d\'achat est déduit de la marge (prudent).');
    if (prixLots.length > 1) { regles.add('repartitionAchatLots'); hyp('repartitionAchatLots', REGLES_MARCHAND.repartitionAchatLots.libelle, REGLES_MARCHAND.repartitionAchatLots.valeur, '', 'defaut', `[H] ${REGLES_MARCHAND.repartitionAchatLots.source}`); }
    for (const p of prixLots) if (p !== null && prixVente > 0) tvaDue += tvaSurMarge(p, baseAchat * p / prixVente, tvaVente);
    poste('vente.tva', 'TVA sur marge', tvaDue, `max(0 ; ${fmt(prixVente)} − (${fmt(prixAchat)}${droitsConnus && droits ? ` + ${fmt(droits)} droits` : ''})) × ${fmt(tvaVente)} / ${fmt(100 + tvaVente)}${prixLots.length > 1 ? ', lot par lot' : ''}`, 'calcule', 'CGI art. 268 ; BOI-TVA-IMM-10-20-10 § 240-270');
  }
  const fraisVentePct = pos(e.fraisVentePct);
  const fraisVente = prixVente * fraisVentePct / 100;
  if (fraisVente) poste('vente.frais', 'Frais de vente (agence)', fraisVente, `${fmt(prixVente)} × ${fmt(fraisVentePct)} %`);
  const caHT = prixVente - tvaDue;
  const recettesNettes = prixVente - tvaDue - fraisVente;

  // ── Calendrier ──
  const T = fini(e.dureeTravauxMois) ? Math.max(0, Math.round(e.dureeTravauxMois)) : null;
  const C = fini(e.dureeCommercialisationMois) ? Math.max(0, Math.round(e.dureeCommercialisationMois)) : null;
  const S = T !== null && C !== null ? T + C : null;
  const portageM = pos(e.portageMensuelEur);
  const portage = S !== null ? portageM * S : 0;
  if (portage) poste('portage', 'Frais de portage (charges, taxe foncière, assurance)', portage, `${fmt(portageM)} € × ${S} mois`);
  if (portageM && S === null) avert.push('Frais de portage mensuels saisis mais durée inconnue : non comptés.');
  if (S !== null) {
    if (regimeAcq === 'marchand' && S > REGLES_MARCHAND.delaiReventeMois.valeur) avert.push(`Revente au mois ${S} : au-delà des 5 ans de l'engagement de revendre — déchéance (droits de droit commun + intérêt de retard, CGI art. 1840 G ter).`);
    else if (regimeAcq === 'marchand' && division && S > REGLES_MARCHAND.delaiReventeLotsPreemptionMois.valeur) { regles.add('delaiReventeLotsPreemptionMois'); avert.push(`Vente par lots au mois ${S} : si elle ouvre un droit de préemption aux locataires, le délai de revente est ramené à 2 ans (BOI-ENR-DMTOI-10-50).`); }
  }

  // ── Flux mensuels hors financement ──
  const n = S !== null ? S + 1 : 0;
  const projet = new Array<number>(n).fill(0);
  if (S !== null) {
    projet[0] -= coutAcq + honoraires + fraisDivision + autres;
    if (T! > 0) for (let m = 1; m <= T!; m++) projet[m] -= travaux / T!;
    else projet[0] -= travaux;
    for (let m = 1; m <= S; m++) projet[m] -= portageM;
    projet[S] += recettesNettes;
  }

  // ── Financement ──
  const fin: FinancementMarchand = e.financement ?? { mode: 'aucun' };
  let fraisFin = 0;
  let fp: number[] | null = null;
  let fondsPropresMax: number | null = null;
  let triFpMethode = 'flux mensuels des fonds propres, dichotomie (bilan/tri.ts), annualisé (1 + r)^12 − 1';
  if (fin.mode === 'credit') {
    regles.add('quotiteCredit');
    const q = Math.min(100, Math.max(0, fin.quotitePct)) / 100;
    const taux = Math.max(0, fin.tauxAnnuelPct) / 100 / 12;
    const dossier = pos(fin.fraisDossierEur);
    if (S === null) {
      fraisFin = dossier;
      avert.push('Crédit : durée de l\'opération inconnue, intérêts non calculables (seuls les frais de dossier sont comptés).');
    } else {
      const tirages = new Array<number>(n).fill(0);
      tirages[0] = q * coutAcq;
      if (T! > 0) for (let m = 1; m <= T!; m++) tirages[m] += q * travaux / T!; else tirages[0] += q * travaux;
      const flux = projet.map((x, m) => x + tirages[m]);
      let encours = 0;
      let interets = 0;
      for (let m = 0; m <= S; m++) {
        if (m > 0) { const i = encours * taux; interets += i; flux[m] -= i; }
        encours += tirages[m];
      }
      flux[0] -= dossier;
      flux[S] -= encours;
      fraisFin = interets + dossier;
      fp = flux;
      poste('financement.interets', 'Intérêts du crédit marchand', interets, `encours (quotité ${fmt(q * 100)} % de l'achat et des travaux) × ${fmt(fin.tauxAnnuelPct)} %/an, mois par mois, ${S} mois`);
    }
    if (dossier) poste('financement.dossier', 'Frais de dossier / garantie', dossier, 'montant saisi', 'saisi');
  } else if (fin.mode === 'forfait') {
    fraisFin = pos(fin.fraisFinanciersEur);
    if (fraisFin) poste('financement.forfait', 'Frais financiers (forfait)', fraisFin, 'montant saisi', 'saisi');
    triFpMethode = 'approché : apport au mois 0, apport + marge à la vente (convention de triAnnualisePct)';
  }
  const coutRevient = coutAcq + travaux + honoraires + fraisDivision + portage + autres + fraisFin;
  const margeNette = recettesNettes - coutRevient;
  if (fin.mode === 'forfait' && S !== null && fini(fin.fondsPropresEur) && fin.fondsPropresEur > 0) {
    fp = new Array<number>(n).fill(0); fp[0] = -fin.fondsPropresEur; fp[S] += fin.fondsPropresEur + margeNette;
  } else if (fin.mode === 'aucun' && S !== null) {
    fp = projet.slice();
  }
  if (fp) { let cumul = 0, min = 0; for (const x of fp) { cumul += x; min = Math.min(min, cumul); } fondsPropresMax = -min; }

  return { hyps, regles, avert, postes, regime, division, simu, travauxHT, recup, prixAchat, fraisAcq, coutAcq, travaux, fraisFin, coutRevient, prixVente, tvaDue, fraisVente, caHT, recettesNettes, margeNette, S, projet, fp, fondsPropresMax, triFpMethode, prixLots };
}

function tri(flux: readonly number[] | null, methode: string, absent: string): Tri {
  if (!flux) return { annuelPct: null, mensuelPct: null, motif: absent, methode };
  if (flux.length < 2) return { annuelPct: null, mensuelPct: null, motif: 'durée nulle : TRI non défini', methode };
  const r = triMensuel(flux);
  if (r.mensuel === null) return { annuelPct: null, mensuelPct: null, motif: r.motif, methode };
  return { annuelPct: arrondi2(annualiser(r.mensuel) * 100), mensuelPct: arrondi2(r.mensuel * 100), methode };
}

/** Bilan marchand de biens complet (déterministe). */
export function calculerBilanMarchand(e: EntreesMarchand): ResultatMarchand {
  const manques: string[] = [];
  if (!fini(e.prixAchatEur) || e.prixAchatEur < 0) manques.push('Prix d\'achat');
  if (!e.ventes.length) manques.push('Prix de revente (au moins un lot)');
  e.ventes.forEach((l, i) => { if (prixLot(l) === null) manques.push(`Prix de revente du lot ${i + 1} (prix, ou surface × prix au m²)`); });
  if (!fini(e.dureeTravauxMois) || !fini(e.dureeCommercialisationMois)) manques.push('Durées des travaux et de la commercialisation (pour le TRI et les intérêts)');
  const r = calculer(e, fini(e.prixAchatEur) ? e.prixAchatEur : 0);
  const fin = e.financement ?? { mode: 'aucun' as const };
  const absentFp = fin.mode === 'forfait' && !fini(fin.fondsPropresEur) ? 'fonds propres non saisis' : 'durées inconnues';
  const regles = [...r.regles].map(regle);
  const cout = r.coutRevient;
  return {
    version: 'mimmoza-bilan-marchand/1',
    titre: e.titre ?? 'Opération marchand de biens',
    complet: manques.length === 0,
    manques,
    postes: r.postes.map((p) => ({ ...p, valeur: arrondi2(p.valeur) })),
    hypotheses: r.hyps,
    regles,
    avertissements: [
      ...r.avert,
      ...(r.margeNette < 0 && manques.length === 0 ? ['Marge négative : la revente ne couvre pas le coût de revient.'] : []),
      ...(r.simu || r.travauxHT > 0 ? [] : ['Aucun travaux saisi : 0 € retenu.']),
    ],
    regimeTva: r.regime,
    division: r.division,
    travaux: { simulation: r.simu, totalHT: arrondi2(r.travauxHT), tvaRecuperable: r.recup },
    indicateurs: {
      prixAchat: fini(e.prixAchatEur) ? arrondi2(e.prixAchatEur) : null,
      fraisAcquisition: arrondi2(r.fraisAcq),
      coutAcquisition: arrondi2(r.coutAcq),
      travauxRetenus: arrondi2(r.travaux),
      fraisFinanciers: arrondi2(r.fraisFin),
      coutRevient: arrondi2(cout),
      prixVenteTotal: arrondi2(r.prixVente),
      tvaDue: arrondi2(r.tvaDue),
      fraisVente: arrondi2(r.fraisVente),
      caHT: arrondi2(r.caHT),
      recettesNettes: arrondi2(r.recettesNettes),
      margeNette: arrondi2(r.margeNette),
      margePctCout: cout > 0 ? arrondi2(r.margeNette / cout * 100) : null,
      margePctCa: r.caHT > 0 ? arrondi2(r.margeNette / r.caHT * 100) : null,
      fondsPropresMax: r.fondsPropresMax === null ? null : arrondi2(r.fondsPropresMax),
      dureeMois: r.S,
    },
    tri: {
      projet: tri(r.S !== null ? r.projet : null, 'flux mensuels hors financement, dichotomie (bilan/tri.ts), annualisé (1 + r)^12 − 1', 'durées inconnues'),
      fondsPropres: tri(r.fp, r.triFpMethode, absentFp),
    },
    flux: r.S !== null ? { projet: r.projet.map(arrondi2), fondsPropres: (r.fp ?? []).map(arrondi2) } : null,
  };
}

export interface ResultatPrixCible {
  /** Prix d'achat maximal (centime inférieur) pour atteindre la marge visée ; null si inatteignable. */
  readonly prixAchatMax: number | null;
  readonly margeCiblePctCout: number;
  readonly source: Provenance;
  readonly margeObtenuePctCout: number | null;
  readonly motif?: string;
  readonly formule: string;
}

/**
 * Prix d'achat cible : P tel que marge nette(P) / coût de revient(P) = marge visée.
 * Même calcul à l'endroit et à rebours (dichotomie au centime sur `calculer`) :
 * la marge en % du coût décroît avec le prix d'achat (frais, intérêts ; la TVA sur
 * marge baisse moins vite que le coût ne monte).
 */
export function prixAchatCible(e: EntreesMarchand): ResultatPrixCible {
  const saisi = fini(e.margeCiblePctCout);
  const cible = saisi ? e.margeCiblePctCout! : REGLES_MARCHAND.margeCiblePctCout.valeur;
  const source: Provenance = saisi ? 'saisi' : 'defaut';
  const formule = `P tel que marge nette(P) = ${fmt(cible)} % × coût de revient(P), dichotomie au centime sur le moteur marchand${saisi ? '' : ' ([H] cible par défaut 15 %)'}`;
  if (!e.ventes.length || e.ventes.some((l) => prixLot(l) === null)) return { prixAchatMax: null, margeCiblePctCout: cible, source, margeObtenuePctCout: null, motif: 'prix de revente manquant', formule };
  const ecart = (p: number) => { const r = calculer(e, p); return r.margeNette - cible / 100 * r.coutRevient; };
  if (ecart(0) < 0) return { prixAchatMax: null, margeCiblePctCout: cible, source, margeObtenuePctCout: null, motif: 'marge visée inatteignable même avec un prix d\'achat nul', formule };
  let lo = 0, hi = Math.max(1, calculer(e, 0).prixVente);
  let i = 0;
  while (ecart(hi) > 0 && i < 60) { lo = hi; hi *= 2; i++; }
  for (; i < 200 && hi - lo > 0.001; i++) { const mid = (lo + hi) / 2; if (ecart(mid) >= 0) lo = mid; else hi = mid; }
  const p = Math.floor(lo * 100) / 100;
  const r = calculer(e, p);
  return { prixAchatMax: p, margeCiblePctCout: cible, source, margeObtenuePctCout: r.coutRevient > 0 ? arrondi2(r.margeNette / r.coutRevient * 100) : null, formule };
}

/** Lignes prêtes pour un export tableur (Excel) ou le Studio : libellé, montant, formule, provenance. */
export function lignesExportMarchand(b: ResultatMarchand): readonly (readonly [string, number | string, string, string])[] {
  const i = b.indicateurs;
  return [
    ['Poste', 'Montant (€)', 'Formule', 'Provenance'],
    ...b.postes.map((p) => [p.libelle, p.valeur, p.formule, p.origine ? `${p.source} — ${p.origine}` : p.source] as const),
    ['Coût de revient', i.coutRevient, 'somme des coûts', 'calcule'],
    ['Recettes nettes', i.recettesNettes, 'prix de vente − TVA − frais de vente', 'calcule'],
    ['Marge nette (avant impôt)', i.margeNette, 'recettes nettes − coût de revient', 'calcule'],
    ['Marge / coût de revient (%)', i.margePctCout ?? '—', 'convention marchand', 'calcule'],
    ['Marge / CA HT (%)', i.margePctCa ?? '—', 'convention promoteur', 'calcule'],
    ['TRI projet (%/an)', b.tri.projet.annuelPct ?? '—', b.tri.projet.methode, 'calcule'],
    ['TRI fonds propres (%/an)', b.tri.fondsPropres.annuelPct ?? '—', b.tri.fondsPropres.methode, 'calcule'],
  ];
}
