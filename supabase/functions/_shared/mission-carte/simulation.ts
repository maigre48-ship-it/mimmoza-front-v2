// supabase/functions/_shared/mission-carte/simulation.ts
// =============================================================================
// CONFIG-1 — Exécutants FICTIFS du pack Faisabilité (M01, M03, M04, M05, M06, M13). DONNÉES FICTIVES, nommées comme
// telles dans CHAQUE bloc produit : adresse, parcelle, zonage, prix, programme et bilan n'existent pas.
// Servent à la démonstration du parcours de bout en bout (interrupteur allumé) et aux tests. Jamais branchés sur un
// vrai débit : la simulation passe par PortFacturationMemoire (aucune écriture en base).
// Le bilan n'est PAS écrit à la main : il est calculé par le moteur existant `calculateChatBilan`
// (_shared/finance/chatBilan.ts) à partir d'entrées fictives ; le programme par une arithmétique explicite (formules).
// =============================================================================

import { MENTION_PROFESSIONNEL, type CodeModule } from '../billing/catalogue.ts';
import { calculateChatBilan } from '../finance/chatBilan.ts';
import type { Bloc, BlocEtudeMarche, BlocSyntheseFinanciere, Chiffre } from '../conversation/blocs.ts';
import { PanneModule, type ContexteExecution, type Executeurs, type ResultatModule } from './execution.ts';

export const MARQUE_FICTIF = 'DONNÉES FICTIVES';
export const ADRESSE_FICTIVE = '12 rue de l’Exemple, 00000 Villefictive (adresse FICTIVE)';
const REF = 'fictif:config-1';
const ENTETE = `**[${MARQUE_FICTIF}]** Simulation du configurateur de mission (CONFIG-1) : aucune donnée réelle, aucun jeton réellement débité.`;

/** Hypothèses fictives, toutes au même endroit (lisibles dans les tests et le journal). */
export const HYPOTHESES_FICTIVES = Object.freeze({
  parcelle: { idu: 'FICTIF-00000-ZZ-0001', surfaceM2: 1250 },
  plu: { zone: 'UF (zone fictive)', emprisePct: 50, niveaux: 4 },
  marche: { prixM2: 4200, transactions: 24, q1: 3900, q3: 4550 },
  programme: { ratioShabSurSdp: 0.85, surfaceMoyenneLogementM2: 62 },
  bilan: {
    foncier: 1_100_000, fraisAcquisition: 80_000, coutTravauxM2Sdp: 1650,
    honorairesPctTravaux: 10, assurancesPctTravaux: 1, taxesPctTravaux: 2, commercialisationPctCa: 3,
    financementPctCa: 2, aleasPctTravaux: 3,
  },
});

const texte = (markdown: string, resume: string): Bloc => ({ type: 'texte', markdown, resume });
const chiffre = (valeur: number, unite: Chiffre['unite'], cle: string): Chiffre => ({ valeur, unite, source: 'defaut', ref: `${REF}#${cle}` });
const fr = (n: number) => String(Math.round(n));
const artefact = (code: CodeModule) => [`${REF}:${code}`];

function parcelle(): ResultatModule {
  const p = HYPOTHESES_FICTIVES.parcelle;
  return {
    blocs: [texte(`${ENTETE}\n\n### Identification foncière (FICTIVE)\n\n- Adresse : ${ADRESSE_FICTIVE}\n- Parcelle : \`${p.idu}\` (référence FICTIVE)\n- Surface : ${fr(p.surfaceM2)} m² (valeur FICTIVE)`,
      'Parcelle fictive identifiée (démonstration).')],
    artefacts: artefact('M01'), donnees: { surfaceM2: p.surfaceM2 },
  };
}

function urbanisme(): ResultatModule {
  const u = HYPOTHESES_FICTIVES.plu;
  return {
    blocs: [texte(`${ENTETE}\n\n### Urbanisme et PLU (FICTIF)\n\n- Zone : ${u.zone}\n- Emprise au sol maximale : ${u.emprisePct} % (règle FICTIVE)\n- Hauteur : ${u.niveaux} niveaux (R+${u.niveaux - 1}, règle FICTIVE)\n\n_${MENTION_PROFESSIONNEL}_`,
      'Synthèse d’urbanisme fictive (démonstration).')],
    artefacts: artefact('M03'), donnees: { ...u },
  };
}

function risques(): ResultatModule {
  return {
    blocs: [texte(`${ENTETE}\n\n### Risques (FICTIFS)\n\n- Retrait-gonflement des argiles : aléa moyen (FICTIF)\n- Inondation : hors zone (FICTIF)\n- Sismicité : zone 1, très faible (FICTIF)`,
      'Fiche risques fictive (démonstration).')],
    artefacts: artefact('M04'),
  };
}

function marche(): ResultatModule {
  const m = HYPOTHESES_FICTIVES.marche;
  const bloc: BlocEtudeMarche = {
    type: 'etude_marche',
    titre: `Étude de marché — ${MARQUE_FICTIF}`,
    zone: 'Villefictive (commune FICTIVE)',
    synthese: 'Prix et volumes FICTIFS, pour la démonstration du parcours : aucune vente réelle.',
    prixM2: { statistique: 'median', chiffre: chiffre(m.prixM2, 'EUR_M2', 'M05.prix_m2') },
    transactions: m.transactions,
    fourchette: { nature: 'q1_q3', bas: chiffre(m.q1, 'EUR_M2', 'M05.q1'), haut: chiffre(m.q3, 'EUR_M2', 'M05.q3') },
    sources: [{ nom: `${MARQUE_FICTIF} — démonstration CONFIG-1 (aucune source réelle)`, date: null, ref: `${REF}#M05` }],
    confiance: 'faible',
    resume: 'Étude de marché fictive (démonstration).',
  };
  return { blocs: [bloc], artefacts: artefact('M05'), donnees: { prixM2: m.prixM2 } };
}

/** Programme : arithmétique explicite sur les hypothèses fictives (pas de LLM). */
export function programmeFictif(surfaceM2: number) {
  const u = HYPOTHESES_FICTIVES.plu;
  const p = HYPOTHESES_FICTIVES.programme;
  const emprise = (surfaceM2 * u.emprisePct) / 100;
  const sdp = emprise * u.niveaux;
  const shab = Math.round(sdp * p.ratioShabSurSdp);
  const logements = Math.floor(shab / p.surfaceMoyenneLogementM2);
  return { emprise, sdp, shab, logements };
}

function programme(c: ContexteExecution): ResultatModule {
  const surface = Number(c.livres.get('M01')?.donnees?.surfaceM2 ?? HYPOTHESES_FICTIVES.parcelle.surfaceM2);
  const g = programmeFictif(surface);
  const p = HYPOTHESES_FICTIVES.programme;
  return {
    blocs: [texte(`${ENTETE}\n\n### Programme et faisabilité (FICTIF, un programme)\n\n| Indicateur | Valeur | Formule |\n|---|---|---|\n| Emprise | ${fr(g.emprise)} m² | surface × emprise max |\n| Surface de plancher | ${fr(g.sdp)} m² | emprise × niveaux |\n| Surface habitable | ${fr(g.shab)} m² | SDP × ${p.ratioShabSurSdp} |\n| Logements | ${g.logements} | SHAB ÷ ${p.surfaceMoyenneLogementM2} m² |\n\n_${MENTION_PROFESSIONNEL}_`,
      'Programme fictif (démonstration).')],
    artefacts: artefact('M06'), donnees: { ...g },
  };
}

/** Bilan : calculé par le moteur existant `calculateChatBilan` (aucun chiffre écrit à la main). */
export function bilanFictif(sdp: number, shab: number, prixM2: number) {
  const b = HYPOTHESES_FICTIVES.bilan;
  const travaux = sdp * b.coutTravauxM2Sdp;
  const ca = shab * prixM2;
  return calculateChatBilan({
    titre: `Bilan — ${MARQUE_FICTIF}`, base_montants: 'HT', base_prix_vente: 'HT', surface_vendable_m2: shab, prix_vente_m2_eur: prixM2,
    foncier_eur: b.foncier, frais_acquisition_eur: b.fraisAcquisition, travaux_eur: travaux,
    honoraires_eur: Math.round((travaux * b.honorairesPctTravaux) / 100), assurances_eur: Math.round((travaux * b.assurancesPctTravaux) / 100),
    taxes_eur: Math.round((travaux * b.taxesPctTravaux) / 100), commercialisation_eur: Math.round((ca * b.commercialisationPctCa) / 100),
    financement_eur: Math.round((ca * b.financementPctCa) / 100), aleas_eur: Math.round((travaux * b.aleasPctTravaux) / 100), autres_couts_eur: 0,
    hypotheses: [`${MARQUE_FICTIF} : coût des travaux AU RATIO (${b.coutTravauxM2Sdp} €/m² SDP, fictif), prix de vente de l’étude de marché fictive.`],
  });
}

function bilan(c: ContexteExecution): ResultatModule {
  const g = c.livres.get('M06')?.donnees as { sdp?: number; shab?: number } | undefined;
  const prix = Number(c.livres.get('M05')?.donnees?.prixM2 ?? HYPOTHESES_FICTIVES.marche.prixM2);
  if (!g?.sdp || !g?.shab) throw new PanneModule('programme absent');
  const r = bilanFictif(g.sdp, g.shab, prix);
  if (r.status !== 'ok') throw new PanneModule(`bilan incomplet : ${r.message}`);
  const d = r.data as { recettes_eur: number; cout_total_eur: number; resultat_eur: number; marge_sur_ca_pct: number; postes: { label: string; montant_eur: number }[] };
  const c2 = (v: number, cle: string, u: 'EUR' | 'PCT' = 'EUR'): Chiffre => ({ valeur: v, unite: u, source: 'calcule', ref: `${REF}#M13.${cle}` });
  const bloc: BlocSyntheseFinanciere = {
    type: 'synthese_financiere',
    titre: `Bilan promoteur — ${MARQUE_FICTIF}`,
    base: 'HT',
    ca: c2(d.recettes_eur, 'recettes_eur'), prixRevient: c2(d.cout_total_eur, 'cout_total_eur'),
    marge: c2(d.resultat_eur, 'resultat_eur'), tauxMarge: c2(d.marge_sur_ca_pct, 'marge_sur_ca_pct', 'PCT'),
    repartitionCouts: d.postes.slice(0, 30).map((p, n) => ({ cle: `poste-${n + 1}`, libelle: p.label.slice(0, 80), montant: { valeur: p.montant_eur, unite: 'EUR' as const, source: 'defaut' as const, ref: `${REF}#M13.postes[${n}]` } })),
    reference: { moteur: 'chat-bilan-vente', ref: `${REF}#M13`, version: 'chat_bilan_vente_v1' },
    statut: 'brouillon',
    avertissements: [`${MARQUE_FICTIF} : montants calculés par le moteur Mimmoza à partir d’hypothèses inventées pour la démonstration.`, 'Coût des travaux au ratio (substitut gratuit du chiffrage par corps d’état).'],
    resume: 'Bilan fictif calculé par le moteur Mimmoza (démonstration).',
  };
  return { blocs: [bloc], artefacts: artefact('M13'), donnees: { resultat: d.resultat_eur } };
}

export interface OptionsSimulation {
  /** Module à mettre en panne (tests, démonstration d'une panne). */
  readonly panne?: CodeModule;
  /** La panne survient APRÈS qu'une partie du résultat a été montrée (règle d'Albé : le forfait reste dû). */
  readonly panneApresPartiel?: boolean;
}

/** Exécutants fictifs du pack Faisabilité. */
export function executeursFictifs(o: OptionsSimulation = {}): Executeurs {
  const base: Executeurs = {
    M01: () => Promise.resolve(parcelle()), M03: () => Promise.resolve(urbanisme()), M04: () => Promise.resolve(risques()),
    M05: () => Promise.resolve(marche()), M06: (c) => Promise.resolve(programme(c)), M13: (c) => Promise.resolve().then(() => bilan(c)),
  };
  if (!o.panne) return base;
  const code = o.panne;
  const normal = base[code];
  return {
    ...base,
    [code]: async (c: ContexteExecution) => {
      if (o.panneApresPartiel && normal) {
        const r = await normal(c);
        await c.montrerPartiel(r.blocs.slice(0, 1));
      }
      throw new PanneModule(`panne SIMULÉE de ${code} (${MARQUE_FICTIF})`);
    },
  };
}
