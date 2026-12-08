// supabase/functions/_shared/finance/marchand/chat.ts
// =============================================================================
// MARCHAND-BILAN-1 — Outil de tchat « calculer_bilan_marchand » PRÊT À BRANCHER.
// Ce fichier ne touche pas copilot-chat (branchement décrit dans le journal
// docs/mon-petit-promoteur/MARCHAND-BILAN-1-journal.md, § Branchement du tchat).
// Le LLM transmet les montants de l'utilisateur ; le moteur calcule TOUT ; le
// LLM cite `a_citer` sans recalculer. Aucun montant absent n'est mis à zéro.
// =============================================================================
import { fmt } from '../bilan/moteur.ts';
import { calculerBilanMarchand, prixAchatCible, type EntreesMarchand, type FinancementMarchand, type LotRevente } from './bilan.ts';
import type { NatureBien, RegimeTvaRevente } from './regles.ts';
import type { TravauxSimulationV1, TriChoice } from './travaux/types.ts';

const money = { type: 'number', minimum: 0, maximum: 1e10 };
const pct = (description: string) => ({ type: 'number', minimum: 0, maximum: 100, description });
const tri3 = { type: 'string', enum: ['none', 'partial', 'full'] };
const OPTIONS = ['cuisineRefaire', 'sdbRefaire', 'electricite', 'plomberie', 'menuiseries', 'isolationThermique', 'isolationPhonique', 'demolition', 'gravats'] as const;

export const CHAT_BILAN_MARCHAND_SCHEMA = {
  type: 'object' as const,
  properties: {
    titre: { type: 'string' },
    prix_achat_eur: { ...money, description: 'Prix d’achat payé au vendeur. Absent : seul le prix d’achat cible est calculé.' },
    frais_agence_achat_eur: money,
    regime_acquisition: { type: 'string', enum: ['marchand', 'droit_commun'], description: 'marchand (défaut : assujetti TVA, engagement de revendre sous 5 ans, CGI art. 1115) ou droit_commun.' },
    frais_acquisition_eur: { ...money, description: 'Décompte du notaire s’il est connu (remplace le calcul des droits et émoluments).' },
    travaux_bareme: {
      type: 'object',
      description: 'Travaux chiffrés par le barème du simulateur de travaux du site (mode simple). Un poste non indiqué n’est pas chiffré.',
      properties: {
        surface_m2: { type: 'number', exclusiveMinimum: 0, maximum: 10000 },
        gamme: { type: 'string', enum: ['eco', 'standard', 'premium'] },
        niveau: { type: 'string', enum: ['refresh', 'standard', 'heavy', 'full'] },
        complexite: { type: 'integer', minimum: 0, maximum: 4 },
        ...Object.fromEntries(OPTIONS.map((o) => [o, tri3])),
        humidite: { type: 'boolean' }, moe: { type: 'boolean' },
        code_commune: { type: 'string', description: 'Code commune INSEE du bien (5 caractères) : coefficient régional Paris / Île-de-France / province. Absent : tarif province (zone inconnue).' },
      },
      required: ['surface_m2', 'gamme', 'niveau'],
    },
    travaux_devis: { type: 'array', items: { type: 'object', properties: { libelle: { type: 'string' }, montant_ht_eur: money }, required: ['libelle', 'montant_ht_eur'] }, description: 'Devis HT, ajoutés au barème : ne pas chiffrer deux fois un même lot.' },
    travaux_ht_eur: { ...money, description: 'Montant global HT des travaux donné par l’utilisateur.' },
    tva_travaux_pct: pct('Taux de TVA des travaux s’il est connu (défaut [H] 20 %).'),
    honoraires_ht_eur: money,
    frais_division_ht_eur: { ...money, description: 'Division : frais de géomètre-expert, état descriptif, compteurs (HT).' },
    portage_mensuel_eur: money,
    lots: { type: 'array', items: { type: 'object', properties: { libelle: { type: 'string' }, prix_eur: money, surface_m2: { type: 'number', exclusiveMinimum: 0 }, prix_eur_m2: money } }, description: 'Revente : un lot sans division, plusieurs en cas de division. Prix payé par l’acquéreur.' },
    frais_vente_pct: pct('Honoraires d’agence à la revente, en % du prix.'),
    nature_bien: { type: 'string', enum: ['immeuble_plus_5_ans', 'immeuble_5_ans_au_plus', 'terrain_a_batir'] },
    option_tva: { type: 'boolean', description: 'Option pour la TVA à la revente d’un immeuble de plus de 5 ans.' },
    achat_avec_droit_deduction: { type: 'boolean', description: 'L’achat a-t-il ouvert droit à déduction de TVA (vendeur assujetti, TVA facturée) ?' },
    regime_tva_revente: { type: 'string', enum: ['exoneree', 'marge', 'prix_total'], description: 'Seulement si l’utilisateur l’impose.' },
    duree_travaux_mois: { type: 'number', minimum: 0, maximum: 120 },
    duree_commercialisation_mois: { type: 'number', minimum: 0, maximum: 120 },
    credit_quotite_pct: pct('Crédit marchand : part financée de l’achat et des travaux.'),
    credit_taux_annuel_pct: pct('Crédit marchand : taux annuel.'),
    credit_frais_dossier_eur: money,
    marge_cible_pct_cout: { type: 'number', minimum: 0, maximum: 200, description: 'Marge visée en % du coût de revient, pour le prix d’achat cible (défaut [H] 15 %).' },
  },
};

const n = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : undefined);
const s = (v: unknown) => (typeof v === 'string' && v.trim() ? v.trim() : undefined);

/**
 * Convertit l'entrée du tchat en entrées du moteur (aucun défaut chiffré ajouté ici).
 * BILAN-INDICES-3 : `travaux_bareme.code_commune` (transmis par le modèle, ou complété par copilot-chat depuis le
 * contexte du bien) fixe le coefficient régional ; absent → tarif province (« zone inconnue : tarif province »).
 */
export function entreesDepuisTchat(input: Record<string, unknown>): EntreesMarchand {
  const tb = input.travaux_bareme as Record<string, unknown> | undefined;
  let simulation: TravauxSimulationV1 | undefined;
  if (tb && n(tb.surface_m2)) {
    const opt = (k: string): TriChoice => (tb[k] === 'partial' || tb[k] === 'full' ? tb[k] as TriChoice : 'none');
    simulation = {
      version: 1, mode: 'simple', range: (['eco', 'standard', 'premium'].includes(String(tb.gamme)) ? tb.gamme : 'standard') as TravauxSimulationV1['range'],
      renovationLevel: (['refresh', 'standard', 'heavy', 'full'].includes(String(tb.niveau)) ? tb.niveau : 'standard') as TravauxSimulationV1['renovationLevel'],
      surfaceTotalM2: n(tb.surface_m2)!, codeCommune: s(tb.code_commune), complexity: Math.max(0, Math.min(4, Math.round(n(tb.complexite) ?? 0))) as TravauxSimulationV1['complexity'],
      options: {
        cuisineRefaire: opt('cuisineRefaire'), sdbRefaire: opt('sdbRefaire'), electricite: opt('electricite'), plomberie: opt('plomberie'),
        menuiseries: opt('menuiseries'), isolationThermique: opt('isolationThermique'), isolationPhonique: opt('isolationPhonique'),
        demolition: opt('demolition'), gravats: opt('gravats'), humiditeTraitement: tb.humidite === true ? 'yes' : 'none', moe: tb.moe === true ? 'yes' : 'none',
      },
      pieces: [], updatedAt: '1970-01-01T00:00:00.000Z',
    };
  }
  const devis = Array.isArray(input.travaux_devis)
    ? (input.travaux_devis as Record<string, unknown>[]).filter((d) => n(d?.montant_ht_eur) !== undefined).map((d) => ({ libelle: s(d.libelle) ?? 'devis', montantHT: n(d.montant_ht_eur)! }))
    : [];
  const lots: LotRevente[] = Array.isArray(input.lots)
    ? (input.lots as Record<string, unknown>[]).map((l) => ({ libelle: s(l?.libelle), prixEur: n(l?.prix_eur), surfaceM2: n(l?.surface_m2), prixEurM2: n(l?.prix_eur_m2) }))
    : [];
  const q = n(input.credit_quotite_pct), t = n(input.credit_taux_annuel_pct);
  const financement: FinancementMarchand = q !== undefined && t !== undefined
    ? { mode: 'credit', quotitePct: q, tauxAnnuelPct: t, fraisDossierEur: n(input.credit_frais_dossier_eur) }
    : { mode: 'aucun' };
  return {
    titre: s(input.titre),
    prixAchatEur: n(input.prix_achat_eur) ?? null,
    fraisAgenceAchatEur: n(input.frais_agence_achat_eur),
    regimeAcquisition: input.regime_acquisition === 'droit_commun' ? 'droit_commun' : input.regime_acquisition === 'marchand' ? 'marchand' : undefined,
    fraisAcquisitionEur: n(input.frais_acquisition_eur),
    travaux: { simulation, devis, montantHT: n(input.travaux_ht_eur), tvaPct: n(input.tva_travaux_pct) },
    honorairesEur: n(input.honoraires_ht_eur),
    division: n(input.frais_division_ht_eur) !== undefined ? { fraisEur: n(input.frais_division_ht_eur)! } : undefined,
    portageMensuelEur: n(input.portage_mensuel_eur),
    ventes: lots,
    fraisVentePct: n(input.frais_vente_pct),
    natureBien: (['immeuble_plus_5_ans', 'immeuble_5_ans_au_plus', 'terrain_a_batir'] as const).find((x) => x === input.nature_bien) as NatureBien | undefined,
    optionTva: input.option_tva === true,
    acquisitionOuvreDroitDeduction: input.achat_avec_droit_deduction === true,
    regimeTvaRevente: (['exoneree', 'marge', 'prix_total'] as const).find((x) => x === input.regime_tva_revente) as RegimeTvaRevente | undefined,
    dureeTravauxMois: n(input.duree_travaux_mois),
    dureeCommercialisationMois: n(input.duree_commercialisation_mois),
    financement,
    margeCiblePctCout: n(input.marge_cible_pct_cout),
  };
}

const eur = (v: number | null) => (v === null ? '—' : `${fmt(v, 0)} €`);
// 2 décimales : les pourcentages du moteur sont déjà arrondis au centième (un second arrondi à 1 décimale donnerait 13,95 → 14).
const pc = (v: number | null) => (v === null ? '—' : `${fmt(v, 2)} %`);

/** Exécute l'outil : bilan + prix d'achat cible + phrases à citer telles quelles. Pure. */
export function executerBilanMarchandTchat(input: Record<string, unknown>) {
  const e = entreesDepuisTchat(input);
  const bilan = calculerBilanMarchand(e);
  const cible = prixAchatCible(e);
  const i = bilan.indicateurs;
  const a_citer: Record<string, string> = {
    cout_revient: eur(i.coutRevient), tva_due: eur(i.tvaDue), marge_nette: eur(i.margeNette),
    marge_pct_cout: pc(i.margePctCout), marge_pct_ca: pc(i.margePctCa),
    tri_projet: bilan.tri.projet.annuelPct === null ? `non calculé (${bilan.tri.projet.motif})` : pc(bilan.tri.projet.annuelPct),
    tri_fonds_propres: bilan.tri.fondsPropres.annuelPct === null ? `non calculé (${bilan.tri.fondsPropres.motif})` : pc(bilan.tri.fondsPropres.annuelPct),
    prix_achat_cible: cible.prixAchatMax === null ? `non calculé (${cible.motif})` : `${eur(cible.prixAchatMax)} pour ${pc(cible.margeCiblePctCout)} du coût de revient`,
  };
  const pasDePrix = e.prixAchatEur === null;
  return {
    status: bilan.complet ? 'ok' as const : pasDePrix && cible.prixAchatMax !== null ? 'cible_seule' as const : 'incomplet' as const,
    message: bilan.complet
      ? 'Bilan marchand calculé par le moteur Mimmoza : cite a_citer sans recalculer ; signale les hypothèses [H].'
      : `Données manquantes : ${bilan.manques.join(' ; ')}. Ne les remplace pas par zéro : demande-les.`,
    data: { bilan: pasDePrix ? null : bilan, prix_achat_cible: cible, hypotheses: bilan.hypotheses, regles: bilan.regles, avertissements: bilan.avertissements },
    a_citer,
  };
}
