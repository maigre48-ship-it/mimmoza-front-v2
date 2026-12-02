// supabase/functions/_shared/dispositifs/situation-fiscale.ts
// =============================================================
// ORCH-3 (02/12/2026) — ce qui compte dans la situation fiscale de l'investisseur, selon la MÉCANIQUE du dispositif.
//   · AMORTISSEMENT (Jeanbrun) : il réduit le revenu foncier imposable → le gain dépend de la TMI : la demander.
//   · RÉDUCTION D'IMPÔT (Denormandie, Loc'Avantages) : elle s'impute sur l'impôt dû, son montant ne dépend PAS de la TMI ;
//     ce qui compte est un impôt annuel AU MOINS égal à la réduction annuelle (la fraction non imputée est perdue : ni
//     report, ni restitution — BOI-IR-RICI-365-30 § 160 pour le Denormandie).
// Avant : get_dispositif_fiscal demandait la TMI pour tous les dispositifs, et Mimmo la réclamait tout en disant qu'elle
// n'influençait rien (question Denormandie). Module PUR.
// =============================================================
import type { MecaniqueFiscale } from './types.ts';

export interface SituationFiscaleSortie {
  tmi_utile: boolean;
  avertissement_tmi: string | null;
  impot_a_absorber: null | {
    reduction_annuelle_eur: number;
    regle: string;
    impot_annuel_fourni_eur: number | null;
    absorbee_eur: number | null;
    perdue_eur: number | null;
    verdict: 'absorbee' | 'partiellement_perdue' | 'non_verifie';
    question_utile: string | null;
  };
}

const eur = (v: number) => `${Math.round(v).toLocaleString('fr-FR').replace(/\u202f|\u00a0/g, ' ')} €`;

export function situationFiscale(p: { mecanique: MecaniqueFiscale; tmiFournie: boolean; reductionAnnuelleEur: number; impotAnnuelEur?: number | null }): SituationFiscaleSortie {
  if (p.mecanique === 'amortissement') {
    return {
      tmi_utile: true,
      avertissement_tmi: p.tmiFournie ? null
        : "TMI non fournie : 30 % retenu par défaut. Sur un amortissement, le gain varie " +
          "du simple au double entre 11 % et 45 % — demande-la avant de présenter le chiffre " +
          "comme celui de l'utilisateur.",
      impot_a_absorber: null,
    };
  }
  const r = Math.max(0, Math.round(p.reductionAnnuelleEur ?? 0));
  const impot = typeof p.impotAnnuelEur === 'number' && Number.isFinite(p.impotAnnuelEur) && p.impotAnnuelEur >= 0 ? Math.round(p.impotAnnuelEur) : null;
  const absorbee = impot === null ? null : Math.min(impot, r);
  const perdue = impot === null ? null : Math.max(0, r - impot);
  return {
    tmi_utile: false,
    avertissement_tmi: p.tmiFournie ? null
      : "TMI non fournie : 30 % retenu par défaut, SANS EFFET sur le montant d'une réduction d'impôt. Ne demande PAS la TMI " +
        "et ne dis pas qu'elle compte : la seule condition utile est un impôt annuel suffisant (impot_a_absorber).",
    impot_a_absorber: {
      reduction_annuelle_eur: r,
      regle: `Réduction d'impôt : l'impôt sur le revenu annuel du foyer (avant réduction) doit être d'au moins ${eur(r)} pour l'absorber en entier ; ` +
        "la fraction non imputée une année est perdue (ni report, ni restitution). La TMI n'entre pas dans le calcul.",
      impot_annuel_fourni_eur: impot,
      absorbee_eur: absorbee,
      perdue_eur: perdue,
      verdict: impot === null ? 'non_verifie' : perdue! > 0 ? 'partiellement_perdue' : 'absorbee',
      question_utile: impot === null ? `Votre impôt sur le revenu annuel (avant réduction) atteint-il ${eur(r)} ?` : null,
    },
  };
}
