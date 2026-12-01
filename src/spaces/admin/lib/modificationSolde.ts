// src/spaces/admin/lib/modificationSolde.ts
// =============================================================================
// MC-0b (01/12/2026) — modification d'un solde de jetons par l'administrateur.
// Module PUR (aucun import Supabase) : prépare l'appel d'une des trois RPC
// journalisées et traduit leurs erreurs. Le solde unique est
// credit_accounts.current_credits ; le navigateur ne l'écrit JAMAIS directement
// (migration 20261201140000_mc0b_solde_unique.sql).
// =============================================================================

export type ModeModificationSolde = "attribuer" | "retirer" | "corriger";

export const MOTIF_MIN = 3;
export const MOTIF_MAX = 500;
export const MONTANT_MAX = 100_000;
export const SOLDE_MAX = 1_000_000;

export type RpcSoldeAdmin = "admin_attribuer_jetons" | "admin_retirer_jetons" | "admin_corriger_solde";

export type DemandeModificationSolde = {
  mode: ModeModificationSolde;
  /** Solde lu à l'ouverture de la fenêtre (credit_accounts.current_credits). */
  soldeActuel: number;
  /** Montant (attribuer, retirer) ou nouveau solde (corriger), tel que saisi. */
  valeur: string;
  motif: string;
};

export type ModificationSoldePreparee = {
  rpc: RpcSoldeAdmin;
  params: Record<string, string | number>;
  /** Solde attendu après l'appel (affichage ; la RPC renvoie le solde réel). */
  soldeApres: number;
};

export type ResultatPreparation =
  | { ok: true; modification: ModificationSoldePreparee }
  | { ok: false; erreur: string };

function entier(valeur: string): number | null {
  const t = valeur.trim();
  if (!/^\d+$/.test(t)) return null;
  const n = Number(t);
  return Number.isSafeInteger(n) ? n : null;
}

/** Vérifie la saisie et prépare l'appel de RPC. Les mêmes règles sont revérifiées en base. */
export function preparerModificationSolde(userId: string, d: DemandeModificationSolde): ResultatPreparation {
  if (!userId) return { ok: false, erreur: "Utilisateur inconnu." };
  const motif = d.motif.trim();
  if (motif.length < MOTIF_MIN) return { ok: false, erreur: `Motif obligatoire (${MOTIF_MIN} caractères au moins).` };
  if (motif.length > MOTIF_MAX) return { ok: false, erreur: `Motif trop long (${MOTIF_MAX} caractères au plus).` };
  const n = entier(d.valeur);

  if (d.mode === "attribuer" || d.mode === "retirer") {
    if (n === null || n <= 0 || n > MONTANT_MAX) {
      return { ok: false, erreur: `Montant invalide (entier de 1 à ${MONTANT_MAX.toLocaleString("fr-FR")}).` };
    }
    if (d.mode === "attribuer") {
      return {
        ok: true,
        modification: {
          rpc: "admin_attribuer_jetons",
          params: { p_user_id: userId, p_amount: n, p_description: motif },
          soldeApres: d.soldeActuel + n,
        },
      };
    }
    if (n > d.soldeActuel) return { ok: false, erreur: `Retrait impossible : le solde n'est que de ${d.soldeActuel} jetons.` };
    return {
      ok: true,
      modification: {
        rpc: "admin_retirer_jetons",
        params: { p_user_id: userId, p_amount: n, p_motif: motif },
        soldeApres: d.soldeActuel - n,
      },
    };
  }

  if (n === null || n < 0 || n > SOLDE_MAX) {
    return { ok: false, erreur: `Nouveau solde invalide (entier de 0 à ${SOLDE_MAX.toLocaleString("fr-FR")}).` };
  }
  if (n === d.soldeActuel) return { ok: false, erreur: "Le nouveau solde est égal au solde actuel." };
  return {
    ok: true,
    modification: {
      rpc: "admin_corriger_solde",
      params: { p_user_id: userId, p_ancien_solde: d.soldeActuel, p_nouveau_solde: n, p_motif: motif },
      soldeApres: n,
    },
  };
}

/** Traduit les codes d'erreur des RPC (migration MC-0b) en message lisible. */
export function messageErreurSolde(message: string): string {
  if (/FORBIDDEN_ADMIN_ONLY|permission denied/i.test(message)) return "Action réservée aux administrateurs.";
  if (/MOTIF_OBLIGATOIRE/.test(message)) return "Motif obligatoire.";
  if (/MOTIF_TROP_LONG/.test(message)) return "Motif trop long.";
  if (/SOLDE_INSUFFISANT/.test(message)) return "Solde insuffisant pour ce retrait : le solde a peut-être changé, rechargez la liste.";
  if (/SOLDE_MODIFIE/.test(message)) return "Le solde a changé depuis l'ouverture de la fenêtre : rechargez la liste puis recommencez.";
  if (/SOLDE_INCHANGE/.test(message)) return "Le nouveau solde est égal au solde actuel.";
  if (/NO_ACCOUNT/.test(message)) return "Ce compte n'a pas encore de solde de jetons.";
  if (/INVALID_AMOUNT|INVALID_BALANCE/.test(message)) return "Montant invalide.";
  return message;
}
