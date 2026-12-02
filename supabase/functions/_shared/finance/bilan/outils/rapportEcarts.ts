// supabase/functions/_shared/finance/bilan/outils/rapportEcarts.ts
// =============================================================================
// OUTIL DE DÉVELOPPEMENT (jamais importé par le code de production) : produit le
// tableau d'écarts du mode ombre sur les cas d'essai A à C et les cas SYNTH-n.
//   node supabase/functions/_shared/finance/bilan/outils/rapportEcarts.ts > ecarts.md
// Les chiffres du rapport docs/mon-petit-promoteur/T3.5-ecarts-bilans.md en sont tirés ;
// ombre.test.ts vérifie les principaux.
// =============================================================================
import { computeFoncierMaxAdmissible, computeProForma, type Assumptions } from '../../proForma.ts';
import { calculateChatBilan } from '../../chatBilan.ts';
import { calculerChargeFonciere, hypothesesVides, type Hypotheses } from '../../../../copilot-chat/agent/rapport.ts';
import { calculerBilan, type EntreesBilan as EntreesSite } from '../../../../../../src/spaces/copilot/agent/rapport/bilanCalcul.ts';
import { entreesDepuisRebours, ombreBilanSaisi, ombrePage, ombreRebours, ombreTchat, type EntreeJournalOmbre, type EntreePage, type HypothesesRebours, type MontantsTchat } from '../ombre.ts';
import { calculerBilanUnique } from '../moteur.ts';
import { fmt } from '../moteur.ts';
import { CAS_A, CAS_B, CAS_C, H, hypothesesPageParDefaut, hypothesesProFormaTauxEgaux, hypothesesRebours, shabDe, type Cas } from '../__fixtures__/casEssai.ts';

export function hypothesesServeur(c: Cas): Hypotheses {
  const r = hypothesesRebours(c);
  return {
    ...hypothesesVides(),
    programme: { nb_logements: null, shab_m2: r.shab_m2, sdp_m2: r.sdp_m2, gabarit: null },
    prix_vente_libre_eur_m2_shab: r.prix_vente_libre_eur_m2_shab, part_lls_pct: r.part_lls_pct, prix_cession_lls_eur_m2_shab: r.prix_cession_lls_eur_m2_shab,
    cout_travaux_eur_m2_sdp: r.cout_travaux_eur_m2_sdp, honoraires_pct_travaux: r.honoraires_pct_travaux, aleas_pct_travaux: r.aleas_pct_travaux,
    commercialisation_pct_ca: r.commercialisation_pct_ca, frais_financiers_pct_ca: r.frais_financiers_pct_ca, frais_acquisition_pct_foncier: r.frais_acquisition_pct_foncier,
    taxes_urbanisme_eur: r.taxes_urbanisme_eur, vrd_eur: r.vrd_eur, demolition_eur: r.demolition_eur, marge_cible_pct_ca: r.marge_cible_pct_ca,
  };
}
export function entreesSite(c: Cas): EntreesSite {
  const r = hypothesesRebours(c);
  const f = (v: number | null) => (v === null ? null : v / 100);
  return {
    nb_logements: null, shab_m2: r.shab_m2, sdp_m2: r.sdp_m2, prix_vente_libre_eur_m2_shab: r.prix_vente_libre_eur_m2_shab,
    part_lls_pct: f(r.part_lls_pct), prix_cession_lls_eur_m2_shab: r.prix_cession_lls_eur_m2_shab, cout_travaux_eur_m2_sdp: r.cout_travaux_eur_m2_sdp,
    honoraires_pct_travaux: f(r.honoraires_pct_travaux), aleas_pct_travaux: f(r.aleas_pct_travaux), demolition_eur: r.demolition_eur, vrd_eur: r.vrd_eur,
    taxes_urbanisme_eur: r.taxes_urbanisme_eur, commercialisation_pct_ca: f(r.commercialisation_pct_ca), frais_financiers_pct_ca: f(r.frais_financiers_pct_ca),
    frais_acquisition_pct_foncier: f(r.frais_acquisition_pct_foncier), marge_cible_pct_ca: f(r.marge_cible_pct_ca),
    surface_terrain_m2: r.surface_terrain_m2, prix_negocie_eur: null,
  };
}

/** Réplique EXACTE du calcul de la page (BilanPromoteurPage.tsx : synthèse l.528-540, ÉV.1 l.673, ÉV.4-ÉV.5 l.711-727). */
export function entreePage(ass: Assumptions, c: Cas, parkingCost = 0, levels = 6): EntreePage {
  const shab = shabDe(c);
  const pf = computeProForma(ass, c.sdp, shab, null, 1, 1, levels);
  const terr = Number.isFinite(ass.terrassementEur) ? ass.terrassementEur : 0;
  const coutTotal = pf.coutTotal + terr;
  const marge = pf.caTotal - coutTotal;
  const foncierMax = computeFoncierMaxAdmissible({ ass, sdpEstimatedM2: c.sdp, surfaceVendableM2: shab, massing: null, regionFactor: 1, levelsCount: levels, terrassementEur: terr, parkingCost, targetMarginPct: ass.targetMarginPct });
  const duree = Math.round(Math.max(ass.dureeAcquisitionMois + ass.dureePermisMois + ass.dureePurgeMois + ass.dureeTravauxMois, ass.dureeCommercialisationMois));
  const fp = 0.3 * coutTotal;
  const tri = fp > 0 ? (fp + marge <= 0 ? -100 : (Math.pow((fp + marge) / fp, 1 / (duree / 12)) - 1) * 100) : 0;
  return { ass, sdpM2: c.sdp, surfaceVendableM2: shab, pf, terrassementEur: terr, parkingCost, coutTotalAffiche: coutTotal, margeAffichee: marge, foncierMaxAffiche: foncierMax, triAffichePct: tri, dureeOperationMois: duree };
}

export interface LigneRapport { readonly id: string; readonly titre: string; readonly entree: EntreeJournalOmbre }

export function casDuRapport(): LigneRapport[] {
  const out: LigneRapport[] = [];
  const cf = (c: Cas) => calculerChargeFonciere(hypothesesServeur(c), {}, c.terrain).charge_fonciere_admissible_ht!;
  for (const c of [CAS_A, CAS_B, CAS_C]) {
    const s = calculerChargeFonciere(hypothesesServeur(c), {}, c.terrain);
    out.push({ id: `R-${c.nom[0]}`, titre: `À rebours (serveur, calculerChargeFonciere) — cas ${c.nom}`, entree: ombreRebours('calculerChargeFonciere', hypothesesRebours(c), { ca: s.ca_ht, coutsHorsFoncier: s.couts_hors_foncier_ht, chargeFonciere: s.charge_fonciere_admissible_ht }) });
    const site = calculerBilan(entreesSite(c));
    out.push({ id: `S-${c.nom[0]}`, titre: `À rebours (site, bilanCalcul.ts) — cas ${c.nom}`, entree: ombreRebours('bilanCalcul', hypothesesRebours(c), { ca: site.ca, coutsHorsFoncier: site.coutsHorsFoncier, chargeFonciere: site.chargeFonciere }) });
  }
  for (const c of [CAS_A, CAS_B, CAS_C]) {
    out.push({ id: `P-${c.nom[0]}`, titre: `Page Bilan promoteur, taux égaux au bilan à rebours, foncier = charge foncière à rebours — cas ${c.nom}`, entree: ombrePage(entreePage(hypothesesProFormaTauxEgaux(c, cf(c)), c)) });
  }
  out.push({ id: 'P-A-defauts', titre: 'Page Bilan promoteur, postes par défaut de la page — cas A, foncier 862 333 €', entree: ombrePage(entreePage(hypothesesPageParDefaut(CAS_A, cf(CAS_A)), CAS_A)) });
  out.push({ id: 'SYNTH-1', titre: 'SYNTHÉTIQUE — page, postes par défaut, cas A + 20 places de parking à 3 000 € (60 000 €)', entree: ombrePage(entreePage(hypothesesPageParDefaut(CAS_A, cf(CAS_A)), CAS_A, 60_000)) });
  out.push({ id: 'SYNTH-2', titre: 'SYNTHÉTIQUE — page, postes par défaut, cas A, travaux 36 mois et commercialisation 48 mois', entree: ombrePage(entreePage(hypothesesPageParDefaut(CAS_A, cf(CAS_A), { dureeTravauxMois: 36, dureeCommercialisationMois: 48 }), CAS_A)) });
  const r = calculerBilan(entreesSite(CAS_A));
  const tchat: MontantsTchat = {
    recettes: shabDe(CAS_A) * H.prix, foncier_eur: r.chargeFonciere!, frais_acquisition_eur: r.chargeFonciere! * H.fa / 100,
    travaux_eur: r.travaux! + H.vrd + H.demo, honoraires_eur: r.honoraires!, assurances_eur: 0, taxes_eur: H.taxes,
    commercialisation_eur: r.commercialisation!, financement_eur: r.fraisFinanciers!, aleas_eur: r.aleas!, autres_couts_eur: 0,
  };
  const b = calculateChatBilan({ base_montants: 'HT', base_prix_vente: 'HT', surface_vendable_m2: shabDe(CAS_A), prix_vente_m2_eur: H.prix, ...tchat, recettes: undefined, marge_cible_pct: H.marge }) as unknown as { data: { recettes_eur: number; cout_total_eur: number; resultat_eur: number; marge_sur_ca_pct: number } };
  out.push({ id: 'SYNTH-3', titre: 'SYNTHÉTIQUE — tchat (calculateChatBilan), postes du cas A déclarés en montants', entree: ombreTchat(tchat, b.data) });
  const saisi = { prixFoncier: 900_000, coutTotal: 3_900_000, ca: 4_650_000, marge: 750_000, fondsPropres: 500_000, creditPromotion: 2_000_000, tauxCreditPct: 4, dureeMois: 24, triSaisiPct: 15 };
  out.push({ id: 'SYNTH-4', titre: 'SYNTHÉTIQUE — bilan saisi (pages/Bilan.tsx) : crédit 2 M€ à 4 % sur 24 mois, FP 500 k€, TRI saisi 15 %', entree: ombreBilanSaisi({ ...saisi, interetsAffiches: 2_000_000 * 0.04 * 24 / 12, roiAffichePct: 750_000 / 500_000 * 100 }) });
  return out;
}

/** Question 6 (prix multiples) : CA du pro forma (un seul prix) contre CA du moteur unique (prix par type de lot). */
export function ecartPrixMultiples(c: Cas) {
  const pf = computeProForma(hypothesesProFormaTauxEgaux(c, 0), c.sdp, shabDe(c), null, 1, 1, 6);
  const u = calculerBilanUnique({ ...entreesDepuisRebours(hypothesesRebours(c) as HypothesesRebours, { postesPage: true, encours: true }), foncier: { prixEur: 0 } });
  return { proForma: pf.caTotal, unique: u.indicateurs.caHT.valeur };
}

function markdown(): string {
  const l: string[] = [];
  for (const c of casDuRapport()) {
    l.push(`### ${c.id} — ${c.titre}`, '', '| Indicateur | Moteur actuel | Moteur unique | Écart | Cause | Explication |', '|---|---:|---:|---:|---|---|');
    for (const e of c.entree.ecarts) l.push(`| ${e.indicateur} | ${e.actuel === null ? '—' : fmt(e.actuel)} | ${e.unique === null ? '—' : fmt(e.unique)} | ${e.ecart === null ? '—' : fmt(e.ecart)} | ${e.cause} | ${e.explication} |`);
    l.push('');
  }
  const q6 = ecartPrixMultiples(CAS_C);
  l.push('### Q6 — prix multiples, cas C', '', `CA pro forma (prix unique) ${fmt(q6.proForma)} € ; CA moteur unique (prix par type de lot) ${fmt(q6.unique)} € ; écart ${fmt(q6.unique - q6.proForma)} €.`, '');
  return l.join('\n');
}

const estPrincipal = (() => { try { return import.meta.url === `file://${(globalThis as unknown as { process?: { argv?: string[] } }).process?.argv?.[1] ?? ''}`; } catch { return false; } })();
if (estPrincipal) console.log(markdown());
