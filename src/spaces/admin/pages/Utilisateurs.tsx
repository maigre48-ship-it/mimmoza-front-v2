// src/spaces/admin/pages/Utilisateurs.tsx
// ─── changelog ────────────────────────────────────────────────────────────────
// • MC-0b (01/12/2026) : un solde ne se modifie QUE par les trois RPC journalisées
//   (admin_attribuer_jetons, admin_retirer_jetons, admin_corriger_solde), avec un
//   motif saisi. Plus d'écriture directe dans credit_accounts, plus de solde de
//   secours dans le navigateur : le solde affiché est credit_accounts.current_credits.
// ─────────────────────────────────────────────────────────────────────────────

import { Ban, CheckCircle, Coins, History, Loader2, RefreshCw, Search, X } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { supabase } from "../../../lib/supabase";
import { StatusBadge } from "../components/StatusBadge";
import { UserHistoryModal } from "../components/UserHistoryModal";
import {
  messageErreurSolde,
  preparerModificationSolde,
  type ModeModificationSolde,
  type ModificationSoldePreparee,
} from "../lib/modificationSolde";

type LiveAdminUserRow = {
  userId: string;
  email: string;
  createdAt: string | null;
  isAdmin: boolean;
  adminIsActive: boolean;
  organisationNames: string | null;
  organisationSlugs: string | null;
  planCodes: string | null;
  memberRoles: string | null;
  currentCredits: number;
};

type LoadState = "loading" | "ready" | "error";

// ── Helpers ──────────────────────────────────────────────────────────────────

function formatDate(value: string | null): string {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return new Intl.DateTimeFormat("fr-FR", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
}

function deriveProfile(user: LiveAdminUserRow): string {
  if (user.isAdmin) return "admin";
  const roles = (user.memberRoles ?? "").toLowerCase();
  const plans = (user.planCodes ?? "").toLowerCase();
  if (roles.includes("finance") || plans.includes("financeur")) return "financeur";
  if (roles.includes("promote") || plans.includes("promoteur")) return "promoteur";
  return "investisseur";
}

function deriveStatus(user: LiveAdminUserRow): string {
  if (user.isAdmin) return user.adminIsActive ? "actif" : "inactif";
  return "actif";
}

function profileTone(profile: string): "sky" | "violet" | "amber" | "slate" {
  if (profile === "investisseur") return "sky";
  if (profile === "promoteur") return "violet";
  if (profile === "financeur") return "amber";
  return "slate";
}

function statusTone(status: string): "emerald" | "amber" | "rose" | "slate" {
  if (status === "actif") return "emerald";
  if (status === "essai") return "amber";
  if (status === "suspendu" || status === "inactif") return "rose";
  return "slate";
}

// ── Services Supabase ─────────────────────────────────────────────────────────

/**
 * MC-0b : modifie un solde de jetons par une RPC SECURITY DEFINER qui vérifie le
 * rôle admin, écrit credit_accounts ET une ligne de credit_transactions (motif,
 * auteur, solde avant / après) dans la même transaction (migration 20261201140000).
 * Renvoie le solde réel après l'opération.
 */
async function modifierSoldeJetons(m: ModificationSoldePreparee): Promise<number> {
  const { data, error } =
    m.rpc === "admin_attribuer_jetons" ? await supabase.rpc("admin_attribuer_jetons", m.params)
    : m.rpc === "admin_retirer_jetons" ? await supabase.rpc("admin_retirer_jetons", m.params)
    : await supabase.rpc("admin_corriger_solde", m.params);
  if (error) throw new Error(messageErreurSolde(error.message));
  return typeof data === "number" ? data : Number(data ?? m.soldeApres);
}

async function toggleUserBlock(userId: string, currentlyActive: boolean): Promise<void> {
  const { error } = await supabase
    .from("admin_users")
    .update({ is_active: !currentlyActive })
    .eq("user_id", userId);
  if (error) throw new Error(error.message);
}

// ── Modal modification du solde (MC-0b) ───────────────────────────────────────

const MODES_SOLDE: { mode: ModeModificationSolde; libelle: string; champ: string; bouton: string }[] = [
  { mode: "attribuer", libelle: "Ajouter",  champ: "Nombre de jetons à ajouter",  bouton: "Ajouter" },
  { mode: "retirer",   libelle: "Retirer",  champ: "Nombre de jetons à retirer",  bouton: "Retirer" },
  { mode: "corriger",  libelle: "Corriger", champ: "Nouveau solde",               bouton: "Corriger le solde" },
];

interface SoldeJetonsModalProps {
  user: LiveAdminUserRow;
  onClose: () => void;
  onSuccess: (userId: string, nouveauSolde: number) => void;
}

function SoldeJetonsModal({ user, onClose, onSuccess }: SoldeJetonsModalProps) {
  const [mode, setMode] = useState<ModeModificationSolde>("attribuer");
  const [valeur, setValeur] = useState("10");
  const [motif, setMotif] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const config = MODES_SOLDE.find((m) => m.mode === mode) ?? MODES_SOLDE[0];
  const preparation = preparerModificationSolde(user.userId, {
    mode,
    soldeActuel: user.currentCredits,
    valeur,
    motif,
  });

  const choisirMode = (m: ModeModificationSolde) => {
    setMode(m);
    setError(null);
    setValeur(m === "corriger" ? String(user.currentCredits) : "10");
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!preparation.ok) { setError(preparation.erreur); return; }
    setLoading(true);
    setError(null);
    try {
      const nouveauSolde = await modifierSoldeJetons(preparation.modification);
      onSuccess(user.userId, nouveauSolde);
      onClose();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center">
      <div className="absolute inset-0 bg-black/30 backdrop-blur-sm" onClick={onClose} />
      <div className="relative w-full max-w-sm rounded-[24px] border border-slate-200 bg-white p-6 shadow-xl">
        <div className="flex items-start justify-between">
          <div>
            <h2 className="text-base font-semibold text-slate-950">
              Modifier le solde de jetons
            </h2>
            <p className="mt-1 text-sm text-slate-500">{user.email}</p>
          </div>
          <button
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 transition-colors"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-4 rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3">
          <div className="text-xs text-slate-400">Solde actuel</div>
          <div className="mt-1 text-2xl font-semibold text-slate-950">
            {user.currentCredits}
            <span className="ml-1 text-sm font-normal text-slate-400">jetons</span>
          </div>
        </div>

        <div className="mt-4 flex gap-2" role="tablist" aria-label="Type de modification">
          {MODES_SOLDE.map((m) => (
            <button
              key={m.mode}
              type="button"
              role="tab"
              aria-selected={mode === m.mode}
              onClick={() => choisirMode(m.mode)}
              className={`flex-1 rounded-xl border py-1.5 text-xs font-medium transition-colors ${
                mode === m.mode
                  ? "border-slate-950 bg-slate-950 text-white"
                  : "border-slate-200 text-slate-600 hover:bg-slate-50"
              }`}
            >
              {m.libelle}
            </button>
          ))}
        </div>

        <form onSubmit={handleSubmit} className="mt-4 space-y-4">
          <div>
            <label htmlFor="solde-valeur" className="mb-1.5 block text-sm font-medium text-slate-600">
              {config.champ}
            </label>
            <input
              id="solde-valeur"
              type="number"
              min={mode === "corriger" ? "0" : "1"}
              step="1"
              value={valeur}
              onChange={(e) => setValeur(e.target.value)}
              className="w-full rounded-2xl border border-slate-200 px-4 py-3 text-sm outline-none focus:border-slate-400 focus:ring-2 focus:ring-slate-100"
              autoFocus
            />
          </div>

          <div>
            <label htmlFor="solde-motif" className="mb-1.5 block text-sm font-medium text-slate-600">
              Motif <span className="text-rose-600">*</span>
            </label>
            <textarea
              id="solde-motif"
              value={motif}
              onChange={(e) => setMotif(e.target.value)}
              rows={2}
              maxLength={500}
              placeholder="Ex. : geste commercial, doublon d'attribution, rapprochement…"
              className="w-full rounded-2xl border border-slate-200 px-4 py-3 text-sm outline-none focus:border-slate-400 focus:ring-2 focus:ring-slate-100"
            />
            <p className="mt-1 text-xs text-slate-400">
              Obligatoire. Inscrit au journal des jetons avec votre identifiant, l'ancien et le nouveau solde.
            </p>
          </div>

          {preparation.ok && (
            <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-sm">
              <span className="text-emerald-700">
                Nouveau solde :{" "}
                <strong>{preparation.modification.soldeApres}</strong>
                {" jetons"}
              </span>
            </div>
          )}

          {error && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-sm text-rose-700">
              {error}
            </div>
          )}

          <div className="flex gap-3 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 rounded-2xl border border-slate-200 py-2.5 text-sm font-medium text-slate-600 hover:bg-slate-50 transition-colors"
            >
              Annuler
            </button>
            <button
              type="submit"
              disabled={loading || !preparation.ok}
              className="flex flex-1 items-center justify-center gap-2 rounded-2xl bg-slate-950 py-2.5 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-60 transition-colors"
            >
              {loading && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              {config.bouton}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

// ── Modal confirmation blocage ────────────────────────────────────────────────

interface ConfirmBlockModalProps {
  user: LiveAdminUserRow;
  isBlocking: boolean;
  onClose: () => void;
  onConfirm: () => Promise<void>;
}

function ConfirmBlockModal({ user, isBlocking, onClose, onConfirm }: ConfirmBlockModalProps) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleConfirm = async () => {
    setLoading(true);
    setError(null);
    try {
      await onConfirm();
      onClose();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center">
      <div className="absolute inset-0 bg-black/30 backdrop-blur-sm" onClick={onClose} />
      <div className="relative w-full max-w-sm rounded-[24px] border border-slate-200 bg-white p-6 shadow-xl">
        <div className="flex items-start justify-between">
          <h2 className="text-base font-semibold text-slate-950">
            {isBlocking ? "Bloquer le compte" : "Débloquer le compte"}
          </h2>
          <button
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 transition-colors"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <p className="mt-3 text-sm leading-6 text-slate-600">
          {isBlocking
            ? `Voulez-vous bloquer le compte de ${user.email} ?`
            : `Voulez-vous débloquer le compte de ${user.email} ?`}
        </p>

        {error && (
          <div className="mt-3 rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-sm text-rose-700">
            {error}
          </div>
        )}

        <div className="mt-5 flex gap-3">
          <button
            type="button"
            onClick={onClose}
            className="flex-1 rounded-2xl border border-slate-200 py-2.5 text-sm font-medium text-slate-600 hover:bg-slate-50 transition-colors"
          >
            Annuler
          </button>
          <button
            type="button"
            onClick={handleConfirm}
            disabled={loading}
            className={`flex flex-1 items-center justify-center gap-2 rounded-2xl py-2.5 text-sm font-medium text-white disabled:opacity-60 transition-colors ${
              isBlocking ? "bg-rose-600 hover:bg-rose-700" : "bg-emerald-600 hover:bg-emerald-700"
            }`}
          >
            {loading && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
            {isBlocking ? "Bloquer" : "Débloquer"}
          </button>
        </div>
      </div>
    </div>
  );
}

// ── Page principale ───────────────────────────────────────────────────────────

export default function AdminUtilisateursPage() {
  const [query, setQuery]             = useState("");
  const [roleFilter, setRoleFilter]   = useState<string>("all");
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [state, setState]             = useState<LoadState>("loading");
  const [users, setUsers]             = useState<LiveAdminUserRow[]>([]);

  const [creditsTarget, setCreditsTarget] = useState<LiveAdminUserRow | null>(null);
  const [blockTarget, setBlockTarget]     = useState<LiveAdminUserRow | null>(null);
  const [historyTarget, setHistoryTarget] = useState<LiveAdminUserRow | null>(null);

  async function loadUsers(): Promise<void> {
    setState("loading");
    try {
      const { data, error } = await supabase.rpc("admin_users_list");
      if (error) throw new Error(error.message);
      const rows = ((data ?? []) as Array<Record<string, unknown>>).map((row) => ({
        userId:             String(row.user_id ?? ""),
        email:              String(row.email ?? "—"),
        createdAt:          typeof row.created_at === "string" ? row.created_at : null,
        isAdmin:            row.is_admin === true,
        adminIsActive:      row.admin_is_active === true,
        organisationNames:  typeof row.organisation_names === "string" ? row.organisation_names : null,
        organisationSlugs:  typeof row.organisation_slugs === "string" ? row.organisation_slugs : null,
        planCodes:          typeof row.plan_codes === "string" ? row.plan_codes : null,
        memberRoles:        typeof row.member_roles === "string" ? row.member_roles : null,
        currentCredits:     typeof row.current_credits === "number"
          ? row.current_credits
          : Number(row.current_credits ?? 0),
      }));
      setUsers(rows);
      setState("ready");
    } catch (error) {
      console.error("[AdminUtilisateursPage] load failed:", error);
      setUsers([]);
      setState("error");
    }
  }

  useEffect(() => { void loadUsers(); }, []);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return users.filter((user) => {
      const profile = deriveProfile(user);
      const status  = deriveStatus(user);
      const haystack = [
        user.email, user.userId,
        user.organisationNames ?? "", user.organisationSlugs ?? "",
        user.planCodes ?? "", user.memberRoles ?? "",
        profile, status,
      ].join(" ").toLowerCase();
      return (
        (!q || haystack.includes(q)) &&
        (roleFilter === "all" || profile === roleFilter) &&
        (statusFilter === "all" || status === statusFilter)
      );
    });
  }, [query, roleFilter, statusFilter, users]);

  // MC-0b : on affiche le solde RENVOYÉ par la RPC (credit_accounts), pas un calcul local.
  const handleCreditsSuccess = (userId: string, nouveauSolde: number) => {
    setUsers((prev) =>
      prev.map((u) =>
        u.userId === userId ? { ...u, currentCredits: nouveauSolde } : u
      )
    );
  };

  const handleBlockConfirm = async (user: LiveAdminUserRow) => {
    await toggleUserBlock(user.userId, user.adminIsActive);
    setUsers((prev) =>
      prev.map((u) =>
        u.userId === user.userId ? { ...u, adminIsActive: !u.adminIsActive } : u
      )
    );
  };

  return (
    <>
      <div className="space-y-6">
        {/* ── Header ── */}
        <div className="rounded-[32px] border border-slate-200 bg-white p-6 shadow-sm">
          <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
            <div>
              <h1 className="text-3xl font-semibold tracking-tight text-slate-950">
                Utilisateurs
              </h1>
              <p className="mt-3 text-sm leading-7 text-slate-600">
                Vue live consolidée des utilisateurs Mimmoza : comptes auth,
                organisations, plans, rôles et crédits.
              </p>
            </div>
            <button
              type="button"
              onClick={() => void loadUsers()}
              className="inline-flex items-center justify-center gap-2 rounded-2xl border border-slate-200 px-4 py-2.5 text-sm font-medium text-slate-700 transition hover:bg-slate-50"
            >
              <RefreshCw className="h-4 w-4" />
              Actualiser
            </button>
          </div>

          <div className="mt-5 grid gap-3 lg:grid-cols-[1fr_180px_180px]">
            <div className="flex items-center gap-3 rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3">
              <Search className="h-4 w-4 text-slate-400" />
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Rechercher un utilisateur"
                className="w-full border-0 bg-transparent p-0 text-sm text-slate-900 outline-none placeholder:text-slate-400"
              />
            </div>
            <select
              value={roleFilter}
              onChange={(e) => setRoleFilter(e.target.value)}
              className="rounded-2xl border border-slate-200 px-4 py-3 text-sm outline-none"
            >
              <option value="all">Tous les profils</option>
              <option value="investisseur">Investisseur</option>
              <option value="promoteur">Promoteur</option>
              <option value="financeur">Financeur</option>
              <option value="admin">Admin</option>
            </select>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="rounded-2xl border border-slate-200 px-4 py-3 text-sm outline-none"
            >
              <option value="all">Tous les statuts</option>
              <option value="actif">Actif</option>
              <option value="inactif">Inactif</option>
            </select>
          </div>
        </div>

        {state === "error" && (
          <div className="rounded-[28px] border border-amber-200 bg-amber-50 p-6 shadow-sm">
            <div className="text-sm font-semibold uppercase tracking-[0.18em] text-amber-700">
              Supabase indisponible
            </div>
            <p className="mt-2 text-sm leading-6 text-slate-600">
              La RPC <code className="rounded bg-amber-100 px-1">admin_users_list</code> est
              inaccessible. Le tableau est vide ; aucun solde ne peut être modifié tant que
              la base ne répond pas.
            </p>
          </div>
        )}

        {/* ── Tableau ── */}
        <div className="overflow-hidden rounded-[32px] border border-slate-200 bg-white shadow-sm">
          <div className="overflow-x-auto">
            <table className="min-w-full text-sm">
              <thead className="bg-slate-50 text-left text-slate-500">
                <tr>
                  <th className="px-5 py-4 font-medium">Utilisateur</th>
                  <th className="px-5 py-4 font-medium">Profil</th>
                  <th className="px-5 py-4 font-medium">Plan</th>
                  <th className="px-5 py-4 font-medium">Jetons</th>
                  <th className="px-5 py-4 font-medium">Statut</th>
                  <th className="px-5 py-4 font-medium">Créé le</th>
                  <th className="px-5 py-4 font-medium">Organisation</th>
                  <th className="px-5 py-4 font-medium">Actions</th>
                </tr>
              </thead>
              <tbody>
                {state === "loading" && (
                  <tr>
                    <td colSpan={8} className="px-5 py-10 text-center text-slate-500">
                      Chargement…
                    </td>
                  </tr>
                )}

                {state !== "loading" &&
                  filtered.map((user) => {
                    const profile   = deriveProfile(user);
                    const status    = deriveStatus(user);
                    const isBlocked = user.isAdmin && !user.adminIsActive;
                    const credits   = user.currentCredits; // credit_accounts.current_credits (MC-0b)

                    return (
                      <tr
                        key={user.userId}
                        className={`border-t border-slate-100 align-middle transition-colors hover:bg-slate-50/60 ${
                          isBlocked ? "opacity-60" : ""
                        }`}
                      >
                        <td className="px-5 py-4">
                          <div className="font-medium text-slate-900">{user.email}</div>
                          <div className="mt-0.5 text-xs text-slate-400">{user.userId}</div>
                        </td>
                        <td className="px-5 py-4">
                          <StatusBadge label={profile} tone={profileTone(profile)} />
                        </td>
                        <td className="px-5 py-4">
                          <div className="text-slate-900">{user.planCodes ?? "—"}</div>
                          {user.memberRoles && (
                            <div className="mt-1 text-xs text-slate-400">{user.memberRoles}</div>
                          )}
                        </td>
                        <td className="px-5 py-4">
                          <div className="font-medium text-slate-900">{credits}</div>
                        </td>
                        <td className="px-5 py-4">
                          <StatusBadge label={status} tone={statusTone(status)} />
                        </td>
                        <td className="px-5 py-4 text-slate-500">
                          {formatDate(user.createdAt)}
                        </td>
                        <td className="px-5 py-4">
                          <div className="text-slate-900">{user.organisationNames ?? "—"}</div>
                          {user.organisationSlugs && (
                            <div className="mt-1 text-xs text-slate-400">
                              {user.organisationSlugs}
                            </div>
                          )}
                        </td>
                        <td className="px-5 py-4">
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => setHistoryTarget(user)}
                              title="Historique, devis et factures"
                              className="flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors"
                            >
                              <History className="h-3.5 w-3.5 text-slate-500" />
                              Historique
                            </button>

                            <button
                              type="button"
                              onClick={() => setCreditsTarget(user)}
                              title="Ajouter, retirer ou corriger des jetons (journalisé)"
                              className="flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors"
                            >
                              <Coins className="h-3.5 w-3.5 text-slate-500" />
                              Jetons
                            </button>

                            {user.isAdmin && (
                              user.adminIsActive ? (
                                <button
                                  type="button"
                                  onClick={() => setBlockTarget(user)}
                                  className="flex items-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-3 py-1.5 text-xs font-medium text-rose-700 hover:bg-rose-100 transition-colors"
                                >
                                  <Ban className="h-3.5 w-3.5" />
                                  Bloquer
                                </button>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => setBlockTarget(user)}
                                  className="flex items-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-medium text-emerald-700 hover:bg-emerald-100 transition-colors"
                                >
                                  <CheckCircle className="h-3.5 w-3.5" />
                                  Débloquer
                                </button>
                              )
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}

                {state !== "loading" && filtered.length === 0 && (
                  <tr>
                    <td colSpan={8} className="px-5 py-10 text-center text-slate-500">
                      Aucun utilisateur trouvé.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {creditsTarget && (
        <SoldeJetonsModal
          user={creditsTarget}
          onClose={() => setCreditsTarget(null)}
          onSuccess={handleCreditsSuccess}
        />
      )}

      {historyTarget && (
        <UserHistoryModal
          user={{
            userId:         historyTarget.userId,
            email:          historyTarget.email,
            planCodes:      historyTarget.planCodes,
            currentCredits: historyTarget.currentCredits,
          }}
          onClose={() => setHistoryTarget(null)}
        />
      )}

      {blockTarget && (
        <ConfirmBlockModal
          user={blockTarget}
          isBlocking={blockTarget.adminIsActive}
          onClose={() => setBlockTarget(null)}
          onConfirm={() => handleBlockConfirm(blockTarget)}
        />
      )}
    </>
  );
}