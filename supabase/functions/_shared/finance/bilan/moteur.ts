// supabase/functions/_shared/finance/bilan/moteur.ts
// =============================================================================
// T3.5 / T3.6 — MOTEUR DE BILAN UNIQUE (à l'endroit : foncier connu → marge),
// avec trésorerie mensuelle, frais financiers sur l'encours et TRI sur flux.
// Module pur et déterministe : mêmes entrées → mêmes sorties, au centime.
// L'inversion (à rebours : marge cible → charge foncière) est dans inversion.ts,
// la sensibilité dans sensibilite.ts. Règles D-5 :
//   · frais financiers = intérêts sur l'encours réel du crédit, mois par mois ;
//   · postes de la page Bilan promoteur comptés par défaut, chacun modifiable ;
//   · prix multiples par type de lot ;
//   · TRI calculé sur les flux ; un TRI saisi reste possible, marqué « saisi ».
// Formules détaillées : docs/mon-petit-promoteur/T3.5-bilan-journal.md.
// =============================================================================

import { DEFAUTS, type CleDefaut } from './defauts.ts';
import { annualiser, triMensuel } from './tri.ts';
import type {
  Ajustements, EntreesBilan, HypotheseResolue, LigneCout, LigneRecette, Montant, MoisTresorerie, Provenance,
  RecetteLot, ResultatBilanUnique, ResultatTri, TypeLot,
} from './types.ts';

// ── Utilitaires ─────────────────────────────────────────────────────────────

/** Arrondi au centime, demi-centime éloigné de zéro (même règle que chatBilan.ts). */
export function arrondi2(v: number): number {
  return Math.sign(v) * Math.round((Math.abs(v) + Number.EPSILON) * 100) / 100;
}

/** Nombre lisible et déterministe (indépendant de la locale) : 1234567.5 → « 1 234 567,5 ». */
export function fmt(v: number, decimales = 2): string {
  if (!Number.isFinite(v)) return String(v);
  const r = Math.round(v * 10 ** decimales) / 10 ** decimales;
  const [ent, dec] = Math.abs(r).toFixed(decimales).split('.');
  const groupes = ent.replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
  const decPropre = (dec ?? '').replace(/0+$/, '');
  return `${r < 0 ? '−' : ''}${groupes}${decPropre ? `,${decPropre}` : ''}`;
}

const fini = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

/** Mois écoulés entre deux dates AAAA-MM (null si l'une est illisible). */
export function moisEntre(debut: string, date: string): number | null {
  const a = /^(\d{4})-(\d{2})$/.exec(debut);
  const b = /^(\d{4})-(\d{2})$/.exec(date);
  if (!a || !b) return null;
  return (Number(b[1]) - Number(a[1])) * 12 + (Number(b[2]) - Number(a[2]));
}

/** Libellé AAAA-MM du mois t à partir de `debut` (null sans début). */
export function dateDuMois(debut: string | undefined, t: number): string | null {
  const a = debut ? /^(\d{4})-(\d{2})$/.exec(debut) : null;
  if (!a) return null;
  const total = Number(a[1]) * 12 + (Number(a[2]) - 1) + t;
  return `${Math.floor(total / 12)}-${String((total % 12) + 1).padStart(2, '0')}`;
}

const montant = (valeur: number, formule: string, source: Provenance = 'calcule', origine?: string): Montant =>
  ({ valeur: arrondi2(valeur), formule, source, ...(origine ? { origine } : {}) });

const LIBELLES_TYPE: Readonly<Record<TypeLot, string>> = {
  libre: 'Logements libres', social: 'Logements sociaux', commerce: 'Commerces', parking: 'Parkings', annexe: 'Annexes', autre: 'Autres recettes',
};

// ── Moteur ──────────────────────────────────────────────────────────────────

/**
 * BANQUE-MOTEUR-1 : options de sortie, ADDITIVES. Absentes (défaut) : sortie strictement identique à avant.
 * `detailDecaissements` : ajoute `decaissementsParSection` (décaissements mensuels hors financement, par nature).
 */
export interface OptionsCalculBilan { readonly detailDecaissements?: boolean }

/** Natures de décaissement de l'échéancier (sections du bilan hors frais financiers). */
export const SECTIONS_DECAISSEMENT = ['foncier', 'travaux', 'honoraires', 'taxes', 'commercial', 'structure'] as const;

export function calculerBilanUnique(e: EntreesBilan, aj: Ajustements = {}, options: OptionsCalculBilan = {}): ResultatBilanUnique {
  const manques: string[] = [];
  const avertissements: string[] = [];
  const hypotheses: HypotheseResolue[] = [];

  /** Résout une hypothèse : valeur saisie si fournie (même 0), sinon défaut documenté. */
  const hyp = (cle: CleDefaut, saisie: number | undefined | null, libelle?: string): number => {
    const d = DEFAUTS[cle];
    if (fini(saisie)) {
      hypotheses.push({ cle, libelle: libelle ?? d.libelle, valeur: saisie, unite: d.unite, source: 'saisi', origine: 'saisie' });
      return saisie;
    }
    hypotheses.push({ cle, libelle: libelle ?? d.libelle, valeur: d.valeur, unite: d.unite, source: 'defaut', origine: d.origine });
    return d.valeur;
  };
  const sourceDe = (cle: string): Provenance => hypotheses.find((h) => h.cle === cle)?.source ?? 'calcule';
  const origineDe = (cle: string): string | undefined => hypotheses.find((h) => h.cle === cle)?.origine;

  const fCouts = aj.couts ?? 1;
  const fPrix = aj.prix ?? 1;
  const fFoncier = aj.foncier ?? 1;
  const fTaux = aj.taux ?? 1;
  const fVitesse = aj.vitesse ?? 1;
  const fDuree = aj.duree ?? 1;

  // ── Surfaces ──
  const sdp = fini(e.surfaces.sdpM2) && e.surfaces.sdpM2 > 0 ? e.surfaces.sdpM2 : null;

  // ── Planning ──
  const p = e.planning ?? {};
  const dAcq = hyp('dureeAcquisitionMois', p.dureeAcquisitionMois);
  const dPermis = hyp('dureePermisMois', p.dureePermisMois);
  const dPurge = hyp('dureePurgeMois', p.dureePurgeMois);
  const dTravauxBase = hyp('dureeTravauxMois', p.dureeTravauxMois);
  const dCom = hyp('dureeCommercialisationMois', p.dureeCommercialisationMois);
  const dTravaux = Math.max(1, Math.round(dTravauxBase * fDuree));
  const depuisDate = (date: string | undefined, mois: number | undefined, defaut: number, libelle: string): number => {
    if (date) {
      const m = p.debut ? moisEntre(p.debut, date) : null;
      if (m === null || m < 0) avertissements.push(`${libelle} : date ${date} illisible ou antérieure au début (${p.debut ?? 'début non renseigné'}) — valeur par défaut retenue`);
      else return m;
    }
    return fini(mois) && mois >= 0 ? Math.round(mois) : defaut;
  };
  const moisActe = depuisDate(p.dateActe, p.moisActe, Math.round(dAcq + dPermis + dPurge), 'Acte d\'acquisition');
  const moisTravaux = depuisDate(p.dateDebutTravaux, p.moisDebutTravaux, moisActe, 'Début des travaux');
  const moisCom = depuisDate(p.dateDebutCommercialisation, p.moisDebutCommercialisation, 0, 'Début de commercialisation');
  const livraison = moisTravaux + dTravaux;

  // ── Recettes par type de lot (HT et TTC) ──
  const modeTva = e.fiscalite?.modeTva ?? 'totale';
  interface RecetteCalc { lot: RecetteLot; libelle: string; brut: number; formule: string; tva: number | null; ht: number; ttc: number | null }
  const recettesCalc: RecetteCalc[] = [];
  if (!e.recettes.length) manques.push('Recettes : au moins un type de lot avec surface et prix, nombre et prix unitaire, ou montant');
  for (const lot of e.recettes) {
    const libelle = lot.libelle ?? LIBELLES_TYPE[lot.type];
    let brut: number | null = null;
    let formule = '';
    if (fini(lot.montantEur)) { brut = lot.montantEur * fPrix; formule = `montant saisi ${fmt(lot.montantEur)} €`; }
    else if (fini(lot.surfaceM2) && fini(lot.prixEurM2)) { brut = lot.surfaceM2 * lot.prixEurM2 * fPrix; formule = `${fmt(lot.surfaceM2)} m² × ${fmt(lot.prixEurM2)} €/m²`; }
    else if (fini(lot.nombre) && fini(lot.prixUnitaireEur)) { brut = lot.nombre * lot.prixUnitaireEur * fPrix; formule = `${fmt(lot.nombre)} u × ${fmt(lot.prixUnitaireEur)} €`; }
    if (brut === null) { manques.push(`${libelle} : surface × prix, nombre × prix unitaire ou montant`); continue; }
    if (fPrix !== 1) formule += ` × ${fmt(fPrix, 4)} (sensibilité prix)`;
    let tva: number | null;
    if (fini(lot.tvaPct)) tva = lot.tvaPct;
    else if (lot.type === 'social') tva = null;
    else tva = DEFAUTS.tvaRecettePct.valeur;
    recettesCalc.push({ lot, libelle, brut, formule, tva, ht: brut, ttc: null });
  }
  const foncierPrix = fini(e.foncier.prixEur) ? e.foncier.prixEur * fFoncier : null;
  if (foncierPrix === null) manques.push('Prix d\'acquisition du foncier (ou inversion « à rebours »)');

  if (modeTva === 'totale') {
    for (const r of recettesCalc) {
      if ((r.lot.basePrix ?? 'HT') === 'TTC') {
        if (r.tva === null) { manques.push(`${r.libelle} : taux de TVA (prix saisi TTC)`); r.ht = 0; r.ttc = r.brut; r.formule += ' (TTC, taux de TVA manquant)'; }
        else { r.ttc = r.brut; r.ht = r.brut / (1 + r.tva / 100); r.formule += ` TTC ÷ (1 + ${fmt(r.tva)} %)`; }
      } else {
        r.ht = r.brut;
        r.ttc = r.tva === null ? null : r.brut * (1 + r.tva / 100);
      }
    }
  } else if (modeTva === 'marge') {
    const bases = new Set(recettesCalc.map((r) => r.lot.basePrix ?? 'HT'));
    const taux = DEFAUTS.tvaRecettePct.valeur;
    if (bases.size > 1) manques.push('TVA sur marge : tous les prix doivent être saisis dans la même base (HT ou TTC)');
    const total = recettesCalc.reduce((s, r) => s + r.brut, 0);
    const assiette = Math.max(0, total - (foncierPrix ?? 0));
    const ttcBase = bases.has('TTC');
    const tvaTotale = ttcBase ? assiette * taux / (1 + taux / 100) / 100 : assiette * taux / 100;
    for (const r of recettesCalc) {
      const part = total > 0 ? r.brut / total : 0;
      r.tva = taux;
      if (ttcBase) { r.ttc = r.brut; r.ht = r.brut - tvaTotale * part; }
      else { r.ht = r.brut; r.ttc = r.brut + tvaTotale * part; }
      r.formule += ` ; TVA sur marge ${fmt(taux)} % de (Σ prix − prix du foncier), répartie au prorata`;
    }
  } else {
    for (const r of recettesCalc) { r.ht = r.brut; r.ttc = r.brut; r.tva = 0; }
  }
  const caHT = recettesCalc.reduce((s, r) => s + r.ht, 0);
  const caTTCconnu = recettesCalc.every((r) => r.ttc !== null);
  const caTTC = recettesCalc.reduce((s, r) => s + (r.ttc ?? r.ht), 0);
  if (!caTTCconnu) avertissements.push('CA TTC partiel : taux de TVA des logements sociaux non saisi (5,5 % ou 10 % selon le cas) — ligne comptée HT');
  const tvaCollectee = caTTC - caHT;

  // ── Coûts ──
  const couts: LigneCout[] = [];
  const ajoute = (cle: string, section: LigneCout['section'], libelle: string, valeur: number, formule: string, tvaPct: number, source: Provenance = 'calcule', origine?: string) => {
    couts.push({ cle, section, libelle, montantHT: montant(valeur, formule, source, origine), tvaPct });
  };
  const exact = new Map<string, number>();
  const poste = (cle: string, section: LigneCout['section'], libelle: string, valeur: number, formule: string, tvaPct: number, source: Provenance = 'calcule', origine?: string) => {
    exact.set(cle, valeur);
    ajoute(cle, section, libelle, valeur, formule, tvaPct, source, origine);
  };

  // Foncier
  const f = e.foncier;
  const tvaFoncier = hyp('tvaFoncierPct', f.tvaPct);
  const fa = hyp('fraisAcquisitionPct', f.fraisAcquisitionPct);
  const droits = hyp('droitsPct', f.droitsPct);
  const prixF = foncierPrix ?? 0;
  poste('foncier.prix', 'foncier', 'Prix d\'acquisition', prixF, foncierPrix === null ? 'inconnu (compté 0)' : `${fmt(e.foncier.prixEur ?? 0)} €${fFoncier !== 1 ? ` × ${fmt(fFoncier, 4)} (sensibilité)` : ''}`, tvaFoncier, foncierPrix === null ? 'calcule' : 'saisi');
  poste('foncier.frais', 'foncier', 'Frais d\'acquisition (notaire)', prixF * fa / 100, `${fmt(fa)} % × prix d'acquisition`, 0, 'calcule', origineDe('fraisAcquisitionPct'));
  poste('foncier.droits', 'foncier', 'Droits et taxes d\'acquisition', prixF * droits / 100, `${fmt(droits)} % × prix d'acquisition`, 0, 'calcule', origineDe('droitsPct'));
  // BILAN-2 : droit fixe (engagement de construire) — ligne seulement si fourni (aucun changement pour l'existant).
  if (fini(f.droitFixeEur)) poste('foncier.droitFixe', 'foncier', 'Droit fixe d\'enregistrement', f.droitFixeEur, `droit fixe ${fmt(f.droitFixeEur)} €`, 0, 'saisi');
  for (const [cle, k, lib] of [
    ['foncier.honoraires', 'honorairesNegociationEur', 'Honoraires de négociation'],
    ['foncier.demolition', 'demolitionEur', 'Démolition'],
    ['foncier.depollution', 'depollutionEur', 'Dépollution'],
    ['foncier.liberation', 'liberationEur', 'Libération du terrain'],
  ] as const) {
    const v = hyp(k, f[k]);
    poste(cle, 'foncier', lib, v * fCouts, `forfait ${fmt(v)} €${fCouts !== 1 ? ` × ${fmt(fCouts, 4)}` : ''}`, DEFAUTS.tvaTravauxPct.valeur, sourceDe(k), origineDe(k));
  }

  // Construction : base par lot
  const c = e.construction;
  const tvaTravaux = c.base.mode === 'chiffrage' ? c.base.chiffrage.tauxTVA * 100 : hyp('tvaTravauxPct', c.tvaPct);
  const lotsCouverts = new Set<string>();
  let base = 0;
  const lignesBase: { cle: string; libelle: string; valeur: number; formule: string; origine?: string; source: Provenance }[] = [];
  let aleasDefautChiffrage: number | null = null;
  switch (c.base.mode) {
    case 'ratio': {
      const cout = hyp('coutTravauxEurM2Sdp', c.base.coutEurM2Sdp);
      const coef = hyp('coefficientRegional', c.base.coefficientRegional);
      if (sdp === null) manques.push('SDP (m²) : nécessaire au coût des travaux au ratio');
      const v = (sdp ?? 0) * cout * coef * fCouts;
      lignesBase.push({ cle: 'travaux.base', libelle: 'Travaux (ratio)', valeur: v, formule: `${fmt(sdp ?? 0)} m² SDP × ${fmt(cout)} €/m² × coef. régional ${fmt(coef, 4)}${fCouts !== 1 ? ` × ${fmt(fCouts, 4)}` : ''}`, source: 'calcule', origine: origineDe('coutTravauxEurM2Sdp') });
      break;
    }
    case 'lots':
      if (!c.base.lots.length) manques.push('Travaux : au moins un lot');
      c.base.lots.forEach((l, i) => {
        lignesBase.push({ cle: `travaux.lot.${l.code ?? i}`, libelle: l.code ? `Lot ${l.code} — ${l.libelle}` : l.libelle, valeur: l.montantHT * fCouts, formule: `saisi ${fmt(l.montantHT)} €${fCouts !== 1 ? ` × ${fmt(fCouts, 4)}` : ''}`, source: 'saisi', origine: l.origine });
        if (l.code && l.montantHT > 0) lotsCouverts.add(l.code);
      });
      break;
    case 'montant':
      lignesBase.push({ cle: 'travaux.base', libelle: c.base.libelle ?? 'Travaux (montant)', valeur: c.base.montantHT * fCouts, formule: `saisi ${fmt(c.base.montantHT)} €${fCouts !== 1 ? ` × ${fmt(fCouts, 4)}` : ''}`, source: 'saisi' });
      break;
    case 'chiffrage': {
      const ch = c.base.chiffrage;
      if (ch.format !== 'mimmoza-chiffrage' || ch.version !== 1) manques.push('Chiffrage BIM : format mimmoza-chiffrage v1 attendu');
      const origine = `chiffrage BIM ${ch.niveau} (empreinte ${ch.empreinte}, modèle ${ch.empreinteModele}, valeur ${ch.dateValeur})`;
      for (const l of [...ch.lots].sort((a, b) => a.lot.localeCompare(b.lot))) {
        lignesBase.push({ cle: `travaux.lot.${l.lot}`, libelle: `Lot ${l.lot} — ${l.libelle}`, valeur: l.montantHT * fCouts, formule: `chiffrage BIM ${fmt(l.montantHT)} € (${Math.round(l.partMesuree * 100)} % mesuré)${fCouts !== 1 ? ` × ${fmt(fCouts, 4)}` : ''}`, source: 'saisi', origine });
        if (l.montantHT > 0) lotsCouverts.add(l.lot);
      }
      aleasDefautChiffrage = ch.aleas.taux * 100;
      break;
    }
  }
  for (const l of lignesBase) { base += l.valeur; poste(l.cle, 'travaux', l.libelle, l.valeur, l.formule, tvaTravaux, l.source, l.origine); }
  const baseFormule = 'base travaux (Σ lignes ci-dessus)';

  // Postes en % de la base, neutralisés si le chiffrage couvre leur lot (règle de chiffrageVersBilan.ts).
  const neutre = (lotCode: string, saisie: number | undefined, libelle: string): boolean => {
    if (!lotsCouverts.has(lotCode)) return false;
    if (fini(saisie) && saisie > 0) { avertissements.push(`${libelle} saisi alors que le lot ${lotCode} est chiffré : risque de double compte`); return false; }
    return true;
  };
  const pctPoste = (cle: string, k: 'vrdPct' | 'exterieursPct', lotCode: string, libelle: string) => {
    const saisie = c[k];
    if (neutre(lotCode, saisie, libelle)) {
      hypotheses.push({ cle: k, libelle, valeur: 0, unite: '% travaux', source: 'calcule', origine: `neutralisé : lot ${lotCode} chiffré (chiffrageVersBilan.ts)` });
      poste(cle, 'travaux', libelle, 0, `neutralisé : lot ${lotCode} couvert par la base`, tvaTravaux);
      return;
    }
    const t = hyp(k, saisie, libelle);
    poste(cle, 'travaux', libelle, base * t / 100, `${fmt(t)} % × ${baseFormule}`, tvaTravaux, 'calcule', origineDe(k));
  };
  if (fini(c.vrdEur)) {
    poste('travaux.vrd', 'travaux', 'VRD / raccordements', c.vrdEur * fCouts, `forfait saisi ${fmt(c.vrdEur)} €`, tvaTravaux, 'saisi');
    if (fini(c.vrdPct) && c.vrdPct > 0) avertissements.push('VRD saisis en € et en % : seul le forfait en € est compté');
  } else pctPoste('travaux.vrd', 'vrdPct', '01', 'VRD / raccordements');
  pctPoste('travaux.exterieurs', 'exterieursPct', '18', 'Aménagements extérieurs');
  const aleasPct = fini(c.aleasPct) ? hyp('aleasPct', c.aleasPct) : aleasDefautChiffrage !== null
    ? (hypotheses.push({ cle: 'aleasPct', libelle: DEFAUTS.aleasPct.libelle, valeur: aleasDefautChiffrage, unite: '% travaux', source: 'saisi', origine: 'aléas du chiffrage BIM' }), aleasDefautChiffrage)
    : hyp('aleasPct', undefined);
  poste('travaux.aleas', 'travaux', 'Aléas travaux', base * aleasPct / 100, `${fmt(aleasPct)} % × ${baseFormule}`, tvaTravaux, 'calcule', origineDe('aleasPct'));
  const direct = (cle: string, v: number | undefined, libelle: string, lotCode?: string) => {
    if (!fini(v)) return;
    if (lotCode && neutre(lotCode, undefined, libelle) && v > 0) {
      poste(cle, 'travaux', libelle, 0, `neutralisé : lot ${lotCode} couvert par la base`, tvaTravaux);
      return;
    }
    poste(cle, 'travaux', libelle, v * fCouts, `forfait saisi ${fmt(v)} €${fCouts !== 1 ? ` × ${fmt(fCouts, 4)}` : ''}`, tvaTravaux, 'saisi');
  };
  direct('travaux.terrassement', c.terrassementEur, 'Terrassement', '01');
  direct('travaux.stationnements', c.stationnementsEur, 'Stationnements');
  direct('travaux.ascenseurs', c.ascenseursEur, 'Ascenseurs', '17');
  direct('travaux.sousSol', c.sousSolEur, 'Sous-sol');
  direct('travaux.amenagements', c.amenagementsEur, 'Aménagements');

  // Honoraires et études (assis sur la base travaux, comme proForma.ts)
  const h = e.honoraires ?? {};
  const tvaHon = hyp('tvaHonorairesPct', h.tvaPct);
  for (const [cle, k, lib] of [['honoraires.moe', 'moePct', 'MOE / architecte'], ['honoraires.bet', 'betPct', 'BET']] as const) {
    const t = hyp(k, h[k]);
    poste(cle, 'honoraires', lib, base * t / 100, `${fmt(t)} % × ${baseFormule}`, tvaHon, 'calcule', origineDe(k));
  }
  const tDo = hyp('assuranceDoPct', h.assuranceDoPct);
  poste('honoraires.do', 'honoraires', 'Assurance dommages-ouvrage', base * tDo / 100, `${fmt(tDo)} % × ${baseFormule}`, 0, 'calcule', origineDe('assuranceDoPct'));
  for (const [cle, k, lib] of [
    ['honoraires.geometre', 'geometreEur', 'Géomètre'], ['honoraires.etudeSol', 'etudeSolEur', 'Étude de sol'],
    ['honoraires.spsCtOpc', 'spsCtOpcEur', 'SPS / CT / OPC'], ['honoraires.divers', 'diversEur', 'Divers montage'],
  ] as const) {
    const v = hyp(k, h[k]);
    poste(cle, 'honoraires', lib, v, `forfait ${fmt(v)} €`, tvaHon, sourceDe(k), origineDe(k));
  }

  // Taxes, commercial, structure
  const m = e.commercial ?? {};
  const tvaCom = hyp('tvaCommercialPct', m.tvaPct);
  const tad = m.taxeAmenagement;
  if (tad) {
    // BILAN-2 : calcul réglementaire (assiette × taux communal + départemental) et RAP, au lieu du forfait €/m² SDP.
    const abattue = Math.min(tad.surfaceTaxableM2, Math.max(0, tad.surfaceAbattueM2 ?? 0));
    const assiette = (tad.surfaceTaxableM2 - 0.5 * abattue) * tad.valeurForfaitaireEurM2;
    const assietteTxt = `(${fmt(tad.surfaceTaxableM2)} m²${abattue > 0 ? ` − 50 % × ${fmt(abattue)} m²` : ''}) × ${fmt(tad.valeurForfaitaireEurM2)} €/m²`;
    poste('taxes.amenagement', 'taxes', 'Taxe d\'aménagement', assiette * (tad.tauxCommunalPct + tad.tauxDepartementalPct) / 100,
      `${assietteTxt} × (${fmt(tad.tauxCommunalPct)} % communal + ${fmt(tad.tauxDepartementalPct)} % départemental)`, 0, 'calcule');
    poste('taxes.rap', 'taxes', 'Redevance d\'archéologie préventive', assiette * tad.tauxRapPct / 100, `${assietteTxt} × ${fmt(tad.tauxRapPct)} %`, 0, 'calcule');
  } else {
    const ta = hyp('taxeAmenagementEurM2Sdp', m.taxeAmenagementEurM2Sdp);
    if (sdp === null && ta > 0) avertissements.push('Taxe d\'aménagement non calculée : SDP inconnue');
    poste('taxes.amenagement', 'taxes', 'Taxe d\'aménagement', (sdp ?? 0) * ta, `${fmt(sdp ?? 0)} m² SDP × ${fmt(ta)} €/m²`, 0, 'calcule', origineDe('taxeAmenagementEurM2Sdp'));
  }
  const taxesAutres = hyp('taxesAutresEur', m.taxesAutresEur);
  poste('taxes.autres', 'taxes', 'Autres taxes', taxesAutres, `forfait ${fmt(taxesAutres)} €`, 0, sourceDe('taxesAutresEur'), origineDe('taxesAutresEur'));
  const tCom = hyp('commercialisationPctCa', m.commercialisationPctCa);
  poste('commercial.pct', 'commercial', 'Commercialisation (% CA)', caHT * tCom / 100, `${fmt(tCom)} % × CA HT`, tvaCom, 'calcule', origineDe('commercialisationPctCa'));
  const comFixe = hyp('commercialisationFixeEur', m.commercialisationFixeEur);
  poste('commercial.fixe', 'commercial', 'Commercialisation (forfait)', comFixe, `forfait ${fmt(comFixe)} €`, tvaCom, sourceDe('commercialisationFixeEur'), origineDe('commercialisationFixeEur'));
  const comm = hyp('communicationEur', m.communicationEur);
  poste('commercial.communication', 'commercial', 'Communication', comm, `forfait ${fmt(comm)} €`, tvaCom, sourceDe('communicationEur'), origineDe('communicationEur'));
  if (fini(m.autresEur)) poste('commercial.autres', 'commercial', 'Autres coûts', m.autresEur, `forfait saisi ${fmt(m.autresEur)} €`, tvaCom, 'saisi');
  const structEur = hyp('fraisStructureEur', m.fraisStructureEur);
  const structPct = hyp('fraisStructurePctCa', m.fraisStructurePctCa);
  poste('structure', 'structure', 'Frais de structure', structEur + caHT * structPct / 100, `${fmt(structEur)} € + ${fmt(structPct)} % × CA HT`, tvaCom, 'calcule');

  // Financement (hors intérêts sur l'encours, calculés par la trésorerie)
  const fi = e.financement ?? {};
  const modeFin = fi.mode ?? 'encours';
  const taux = hyp('tauxCreditPct', fi.tauxCreditPct) * fTaux;
  const fraisDossier = hyp('fraisDossierEur', fi.fraisDossierEur);
  const commPct = hyp('commissionEngagementPct', fi.commissionEngagementPct);
  // BANQUE-GFA-CHAT-1 : montant forfaitaire saisi → il remplace le % du CA HT (résolu seulement sans montant : sortie
  // identique à avant quand `garantieEur` est absent).
  const garEurSaisi = fini(fi.garantieEur);
  if (garEurSaisi && fini(fi.garantiePct)) avertissements.push('Garantie financière d\'achèvement saisie en € et en % du CA HT : seul le montant en € est retenu');
  const garPct = garEurSaisi ? 0 : hyp('garantiePct', fi.garantiePct);
  const garEur = garEurSaisi ? hyp('garantieEur', fi.garantieEur) : 0;
  const fraisBanc = hyp('fraisBancairesEur', fi.fraisBancairesEur);
  const plafond = fini(fi.plafondCreditEur) ? fi.plafondCreditEur : null;
  const commission = plafond !== null ? plafond * commPct / 100 : 0;
  if (plafond === null && commPct > 0) avertissements.push('Commission d\'engagement non calculée : plafond du crédit non saisi');
  const garantie = garEurSaisi ? garEur : caHT * garPct / 100;

  const sumSection = (s: LigneCout['section']) => couts.filter((x) => x.section === s).reduce((t, x) => t + (exact.get(x.cle) ?? 0), 0);
  const totalTravaux = sumSection('travaux');

  // Montant forfaitaire de frais financiers des modes de compatibilité
  let forfaitFin = 0;
  let forfaitFormule = '';
  if (modeFin === 'pctCa') {
    const pc = fini(fi.pctCa) ? fi.pctCa : 0;
    forfaitFin = caHT * pc / 100;
    forfaitFormule = `${fmt(pc)} % × CA HT (règle du bilan à rebours)`;
  } else if (modeFin === 'proforma') {
    const assiette = (prixF * (1 + fa / 100 + droits / 100)) + 0.5 * totalTravaux;
    forfaitFin = assiette * taux / 100;
    forfaitFormule = `${fmt(taux)} % × (foncier acte en main + 0,5 × total travaux) (règle de proForma.ts)`;
  } else if (modeFin === 'montant') {
    forfaitFin = fini(fi.montantEur) ? fi.montantEur : 0;
    forfaitFormule = 'montant déclaré';
  }

  // ── Échéancier mensuel ──
  const venteDe = (lot: RecetteLot) => {
    const debut = fini(lot.debutVenteMois) ? Math.max(0, Math.round(lot.debutVenteMois)) : moisCom;
    const duree = Math.max(1e-9, (fini(lot.dureeVenteMois) ? lot.dureeVenteMois : dCom) / fVitesse);
    return { debut, duree };
  };
  let N = livraison;
  for (const r of recettesCalc) { const v = venteDe(r.lot); N = Math.max(N, v.debut + Math.ceil(v.duree - 1e-9) - 1); }
  N = Math.max(N, moisActe);
  const T = N + 1;
  const avancement = (t: number): number => {
    const x = Math.min(1, Math.max(0, (t - moisTravaux + 1) / dTravaux));
    return c.courbe === 's' ? x * x * (3 - 2 * x) : x;
  };
  const af = e.appelsFonds ?? { mode: 'avancement' as const };
  const plafondVefa = af.mode === 'avancement' ? hyp('plafondAvantLivraisonPct', af.plafondAvantLivraisonPct) / 100 : 1;
  /** Part du prix appelée à la fin du mois t (VEFA) : avancement plafonné, ou jalons ; 100 % à la livraison. */
  const appel = (t: number): number => {
    if (t >= livraison) return 1;
    const a = avancement(t);
    if (af.mode === 'jalons') {
      let cum = 0;
      for (const j of af.jalons) if (a + 1e-12 >= j.avancement) cum = Math.max(cum, j.cumulPct / 100);
      return Math.min(1, cum);
    }
    return Math.min(plafondVefa, a);
  };
  const vendu = (lot: RecetteLot, t: number): number => {
    const v = venteDe(lot);
    return Math.min(1, Math.max(0, (t - v.debut + 1) / v.duree));
  };
  const encaisseCumul = (r: RecetteCalc, t: number): number => {
    if (t < 0) return 0;
    const mode = r.lot.encaissement ?? 'vefa';
    const s = vendu(r.lot, t);
    if (mode === 'vente') return s;
    if (mode === 'livraison') return t >= livraison ? s : 0;
    return s * appel(t);
  };
  const enc = new Float64Array(T);
  const comPct = new Float64Array(T);
  for (const r of recettesCalc) {
    for (let t = 0; t < T; t++) {
      enc[t] += r.ht * (encaisseCumul(r, t) - encaisseCumul(r, t - 1));
      comPct[t] += r.ht * (vendu(r.lot, t) - (t > 0 ? vendu(r.lot, t - 1) : 0)) * tCom / 100;
    }
  }
  // garde-fou : ce qui n'est pas encaissé à N (ne devrait pas arriver) l'est à N
  const encTotal = enc.reduce((s, x) => s + x, 0);
  if (Math.abs(encTotal - caHT) > 1e-6) enc[N] += caHT - encTotal;

  const dec = new Float64Array(T);
  const decSection: Record<string, Float64Array> = {};
  const placer = (cle: string, montantTotal: number, repartition: (t: number) => number) => {
    if (montantTotal === 0) return;
    const a = (decSection[cle] ??= new Float64Array(T));
    let somme = 0;
    const poids: number[] = [];
    for (let t = 0; t < T; t++) { const w = repartition(t); poids.push(w); somme += w; }
    if (somme <= 0) { a[Math.min(N, moisActe)] += montantTotal; dec[Math.min(N, moisActe)] += montantTotal; return; }
    for (let t = 0; t < T; t++) { const v = montantTotal * poids[t] / somme; a[t] += v; dec[t] += v; }
  };
  const ponctuel = (mois: number) => (t: number) => (t === Math.min(N, mois) ? 1 : 0);
  const lineaire = (de: number, a: number) => (t: number) => (t >= de && t <= a ? 1 : 0);
  const selonTravaux = (t: number) => avancement(t) - avancement(t - 1);
  for (const l of couts) {
    const v = exact.get(l.cle) ?? 0;
    if (l.cle === 'commercial.pct') continue;
    if (l.cle === 'honoraires.geometre' || l.cle === 'honoraires.etudeSol' || l.cle === 'honoraires.divers') placer(l.cle, v, ponctuel(0));
    else if (l.section === 'foncier' || l.section === 'taxes') placer(l.cle, v, ponctuel(moisActe));
    else if (l.cle === 'honoraires.do') placer(l.cle, v, ponctuel(moisTravaux));
    else if (l.section === 'travaux' || l.cle === 'honoraires.spsCtOpc') placer(l.cle, v, selonTravaux);
    else if (l.cle === 'honoraires.moe' || l.cle === 'honoraires.bet' || l.section === 'structure') placer(l.cle, v, lineaire(0, livraison - 1));
    else if (l.section === 'commercial') placer(l.cle, v, ponctuel(moisCom));
  }
  for (let t = 0; t < T; t++) dec[t] += comPct[t];
  decSection['commercial.pct'] = comPct;

  // Frais financiers hors intérêts
  const fin = new Float64Array(T);
  const ajouteFin = (v: number, rep: (t: number) => number) => {
    if (!v) return;
    let s = 0; const w: number[] = [];
    for (let t = 0; t < T; t++) { w.push(rep(t)); s += w[t]; }
    for (let t = 0; t < T; t++) fin[t] += s > 0 ? v * w[t] / s : (t === moisActe ? v : 0);
  };
  if (modeFin === 'encours') {
    ajouteFin(fraisDossier + commission + fraisBanc, ponctuel(moisActe));
    ajouteFin(garantie, ponctuel(moisTravaux));
  } else if (modeFin === 'proforma') {
    ajouteFin(forfaitFin, selonTravaux);
    ajouteFin(fraisDossier, ponctuel(moisActe));
  } else {
    ajouteFin(forfaitFin, (t) => (enc[t] > 0 ? enc[t] : 0));
    ajouteFin(fraisDossier, ponctuel(moisActe));
  }

  // Boucle de financement : fonds propres d'abord, puis crédit (plafonné), puis complément de fonds propres.
  const r = modeFin === 'encours' ? taux / 100 / 12 : 0;
  const apportPrevu = fini(fi.fondsPropresEur) ? Math.max(0, fi.fondsPropresEur) : 0;
  if (!fini(fi.fondsPropresEur)) avertissements.push('Aucun apport en fonds propres saisi : l\'encours est porté par le crédit ; TRI sur fonds propres non calculé');
  let credit = 0, tresorerie = 0, apportRestant = apportPrevu, cumulOp = 0, cumulTotal = 0, besoinMax = 0, creditMax = 0, interetsTotal = 0, complement = 0;
  const fluxFP: number[] = [];
  const fluxProjet: number[] = [];
  const mois: MoisTresorerie[] = [];
  for (let t = 0; t < T; t++) {
    const interet = credit * r;
    interetsTotal += interet;
    const fluxOp = enc[t] - dec[t];
    cumulOp += fluxOp;
    fluxProjet.push(fluxOp);
    const net = fluxOp - fin[t] - interet;
    cumulTotal += net;
    besoinMax = Math.max(besoinMax, -cumulTotal);
    let apport = 0, tirage = 0, remb = 0, distribution = 0;
    if (net >= 0) {
      remb = Math.min(credit, net);
      credit -= remb;
      tresorerie += net - remb;
    } else {
      let besoin = -net;
      const deTreso = Math.min(tresorerie, besoin); tresorerie -= deTreso; besoin -= deTreso;
      const deFP = Math.min(apportRestant, besoin); apportRestant -= deFP; apport += deFP; besoin -= deFP;
      const dispo = plafond === null ? besoin : Math.max(0, Math.min(besoin, plafond - credit));
      tirage = dispo; credit += dispo; besoin -= dispo;
      if (besoin > 1e-9) { apport += besoin; complement += besoin; besoin = 0; }
    }
    if (t === N) {
      if (credit > 1e-9) { apport += credit; complement += credit; remb += credit; credit = 0; }
      distribution = tresorerie; tresorerie = 0;
    }
    creditMax = Math.max(creditMax, credit);
    fluxFP.push(distribution - apport);
    mois.push({
      mois: t, date: dateDuMois(p.debut, t),
      encaissements: arrondi2(enc[t]), decaissementsOperation: arrondi2(dec[t]), fluxOperation: arrondi2(fluxOp), cumulOperation: arrondi2(cumulOp),
      fraisFinanciers: arrondi2(fin[t] + interet), interets: arrondi2(interet),
      apportFondsPropres: arrondi2(apport), tirageCredit: arrondi2(tirage), remboursementCredit: arrondi2(remb), encoursCredit: arrondi2(credit),
      distributionFondsPropres: arrondi2(distribution), tresorerieFinDeMois: arrondi2(tresorerie),
      ventesCumuleesPct: arrondi2(caHT > 0 ? 100 * recettesCalc.reduce((s, rc) => s + rc.ht * vendu(rc.lot, t), 0) / caHT : 0),
      avancementTravauxPct: arrondi2(100 * avancement(t)),
    });
  }
  if (complement > 1e-6) avertissements.push(`Complément de fonds propres de ${fmt(complement)} € (apport saisi ou plafond du crédit insuffisant)`);

  // Lignes financières
  if (modeFin === 'encours') {
    poste('financier.interets', 'financier', 'Intérêts sur l\'encours', interetsTotal, `Σ encours de crédit en début de mois × ${fmt(taux)} % / 12`, 0, 'calcule', origineDe('tauxCreditPct'));
    poste('financier.dossier', 'financier', 'Frais de dossier / garanties', fraisDossier, `forfait ${fmt(fraisDossier)} €`, 0, sourceDe('fraisDossierEur'), origineDe('fraisDossierEur'));
    poste('financier.commission', 'financier', 'Commission d\'engagement', commission, plafond !== null ? `${fmt(commPct)} % × plafond ${fmt(plafond)} €` : 'plafond non saisi', 0);
    if (garEurSaisi) poste('financier.garantie', 'financier', 'Garantie financière d\'achèvement', garantie, `forfait ${fmt(garantie)} €`, 0, sourceDe('garantieEur'), origineDe('garantieEur'));
    else poste('financier.garantie', 'financier', 'Garantie financière d\'achèvement', garantie, `${fmt(garPct)} % × CA HT`, 0, 'calcule', origineDe('garantiePct'));
    poste('financier.bancaires', 'financier', 'Frais bancaires', fraisBanc, `forfait ${fmt(fraisBanc)} €`, 0, sourceDe('fraisBancairesEur'), origineDe('fraisBancairesEur'));
  } else {
    poste('financier.forfait', 'financier', 'Frais financiers (règle de compatibilité)', forfaitFin, forfaitFormule, 0);
    poste('financier.dossier', 'financier', 'Frais de dossier / garanties', fraisDossier, `forfait ${fmt(fraisDossier)} €`, 0, sourceDe('fraisDossierEur'), origineDe('fraisDossierEur'));
  }

  // ── Indicateurs ──
  const tot = (s: LigneCout['section']) => sumSection(s);
  const tFoncier = tot('foncier'), tTravaux = tot('travaux'), tHon = tot('honoraires'), tTaxes = tot('taxes');
  const tCommercial = tot('commercial'), tFin = tot('financier'), tStruct = tot('structure');
  const prixRevient = tFoncier + tTravaux + tHon + tTaxes + tCommercial + tFin;
  const margeBrute = caHT - prixRevient;
  const margeNette = margeBrute - tStruct;
  const tvaDeductible = couts.reduce((s, l) => s + (exact.get(l.cle) ?? 0) * l.tvaPct / 100, 0);
  const propCa = (tCom + structPct + (modeFin === 'encours' ? garPct : 0) + (modeFin === 'pctCa' ? (fini(fi.pctCa) ? fi.pctCa : 0) : 0)) / 100;
  const coutTotal = prixRevient + tStruct;
  const fixes = coutTotal - propCa * caHT;
  const seuil = propCa < 1 ? fixes / (1 - propCa) : Number.POSITIVE_INFINITY;
  const apportTotal = fluxFP.reduce((s, x) => s + (x < 0 ? -x : 0), 0);

  const triDe = (fl: number[], quoi: string): ResultatTri => {
    const b = triMensuel(fl);
    if (b.mensuel === null) return { valeurPct: null, mensuelPct: null, source: 'calcule', formule: `TRI des flux ${quoi}`, motif: b.motif };
    return {
      valeurPct: arrondi2(annualiser(b.mensuel) * 100), mensuelPct: Math.round(b.mensuel * 1e8) / 1e6,
      source: 'calcule', formule: `(1 + r)^12 − 1, r = taux mensuel annulant Σ flux ${quoi}[t] / (1 + r)^t`,
    };
  };
  const triProjet = triDe(fluxProjet, 'de l\'opération (encaissements − décaissements, hors financement)');
  const triFP = apportTotal > 0 ? triDe(fluxFP, 'des fonds propres (− apports + distribution finale)')
    : { valeurPct: null, mensuelPct: null, source: 'calcule' as const, formule: 'TRI des flux de fonds propres', motif: 'aucun apport en fonds propres' };
  const triSaisi: ResultatTri | null = fini(e.triSaisiPct)
    ? { valeurPct: e.triSaisiPct, mensuelPct: null, source: 'saisi', formule: 'TRI saisi à la main (pages/Bilan.tsx), non recalculé' }
    : null;

  const recettes: LigneRecette[] = recettesCalc.map((rc) => ({
    type: rc.lot.type, libelle: rc.libelle,
    montantHT: montant(rc.ht, rc.formule, 'calcule'),
    tvaPct: rc.tva,
    montantTTC: rc.ttc === null ? null : montant(rc.ttc, `HT + TVA ${rc.tva === null ? '?' : fmt(rc.tva)} %`, 'calcule'),
  }));

  return {
    moteur: 'bilan-unique', version: 1,
    statut: manques.length ? 'incomplet' : 'complet',
    manques, avertissements, hypotheses, recettes, couts,
    indicateurs: {
      caHT: montant(caHT, 'Σ recettes HT par type de lot'),
      caTTC: montant(caTTC, 'Σ recettes TTC'),
      tvaCollectee: montant(tvaCollectee, modeTva === 'marge' ? 'TVA sur marge : taux × (Σ prix − prix du foncier)' : modeTva === 'aucune' ? 'sans TVA' : 'Σ recette HT × taux du lot'),
      tvaDeductible: montant(tvaDeductible, 'Σ coût HT × taux de TVA du poste'),
      tvaNette: montant(tvaCollectee - tvaDeductible, 'TVA collectée − TVA déductible'),
      totalFoncier: montant(tFoncier, 'Σ section foncier'),
      totalTravaux: montant(tTravaux, 'Σ section travaux'),
      totalHonoraires: montant(tHon, 'Σ section honoraires'),
      totalTaxes: montant(tTaxes, 'Σ section taxes'),
      totalCommercial: montant(tCommercial, 'Σ section commercial'),
      totalFinancier: montant(tFin, modeFin === 'encours' ? 'intérêts sur l\'encours + frais de dossier + commission + garantie + frais bancaires' : forfaitFormule),
      totalStructure: montant(tStruct, 'Σ frais de structure'),
      prixRevientHT: montant(prixRevient, 'foncier + travaux + honoraires + taxes + commercial + financier'),
      prixRevientTTC: montant(prixRevient + tvaDeductible, 'prix de revient HT + TVA déductible'),
      margeBrute: montant(margeBrute, 'CA HT − prix de revient HT (périmètre opération, frais financiers compris)'),
      margeNette: montant(margeNette, 'marge brute − frais de structure (avant impôt sur les sociétés)'),
      margeSurCaPct: montant(caHT > 0 ? 100 * margeNette / caHT : 0, 'marge nette / CA HT × 100'),
      margeSurCoutsPct: montant(coutTotal > 0 ? 100 * margeNette / coutTotal : 0, 'marge nette / (prix de revient + structure) × 100'),
      seuilRentabiliteCA: montant(seuil, `coûts fixes / (1 − part des coûts proportionnels au CA ${fmt(propCa * 100)} %), à frais financiers constants`),
      seuilRentabilitePctCA: montant(caHT > 0 ? 100 * seuil / caHT : 0, 'seuil de rentabilité / CA HT × 100'),
      besoinMaxTresorerie: montant(besoinMax, 'max sur les mois de −Σ (flux de l\'opération − frais financiers)'),
      fondsPropres: montant(apportTotal, fini(fi.fondsPropresEur) ? 'apports de fonds propres (saisis, et complément éventuel)' : 'complément de fonds propres seulement (aucun apport saisi)', fini(fi.fondsPropresEur) && complement < 1e-6 ? 'saisi' : 'calcule'),
      creditMaxEncours: montant(creditMax, 'max de l\'encours de crédit en fin de mois'),
      interets: montant(interetsTotal, `Σ encours × ${fmt(taux)} % / 12`),
      dureeOperationMois: N,
    },
    tri: { projet: triProjet, fondsPropres: triFP, saisi: triSaisi },
    tresorerie: mois,
    // BANQUE-MOTEUR-1 : seulement sur demande (aucune clé ajoutée par défaut). Σ sections du mois = decaissementsOperation.
    ...(options.detailDecaissements ? { decaissementsParSection: detailParSection() } : {}),
  };

  function detailParSection(): Record<(typeof SECTIONS_DECAISSEMENT)[number], number[]> {
    const sectionDe = new Map(couts.map((l) => [l.cle, l.section] as const));
    const out = Object.fromEntries(SECTIONS_DECAISSEMENT.map((s) => [s, new Array<number>(T).fill(0)])) as Record<(typeof SECTIONS_DECAISSEMENT)[number], number[]>;
    const brut = Object.fromEntries(SECTIONS_DECAISSEMENT.map((s) => [s, new Float64Array(T)])) as Record<string, Float64Array>;
    for (const [cle, serie] of Object.entries(decSection)) {
      const s = sectionDe.get(cle);
      if (!s || !brut[s]) continue;
      for (let t = 0; t < T; t++) brut[s][t] += serie[t];
    }
    for (const s of SECTIONS_DECAISSEMENT) for (let t = 0; t < T; t++) out[s][t] = arrondi2(brut[s][t]);
    return out;
  }
}
