// src/spaces/admin/lib/tableauBordMissions.ts
// =============================================================================
// MISSION-CHAT-1 (manque 3) — TABLEAU DE BORD DES MISSIONS À LA CARTE RÉELLES (lot M-6 d'AUDIT-MODULES-1 § 2.4).
//
// Constat (AUDIT-MODULES-1 § 2.3 écart 5, bloc M10 « usage réel prouvé » = 0) : aucune mesure du taux de réussite, de
// la durée ni des remboursements réels des missions à la carte. Les faits sont dans `agent_missions` (type
// 'mission_carte') et `agent_mission_modules`, lus par la RPC administrateur `admin_missions_carte_tableau_bord`
// (migration À DÉCIDER : supabase/migrations_a_decider/20261212120000_admin_missions_carte_tableau_bord.sql).
//
// Module PUR : il compte, il n'estime rien. Une mission « lancée » est une mission sortie du devis (au moins un module
// hors 'devis', ou statut de mission hors 'devis'). « Réussie » = terminée avec au moins un module livré ; « complète »
// = terminée sans aucun module non livré. Les durées ne portent que sur les missions qui ont une date de fin.
// =============================================================================

// MISSION-CHAT-3 : `compte` = numéro opaque du compte (rang rendu par la RPC, sans identifiant d'utilisateur) ; il ne sert
// qu'à compter les comptes distincts. `user_id` reste lu pour compatibilité (anciennes réponses, tests).
export interface MissionBrute {
  readonly id: string; readonly statut: string; readonly cree_le: string | null; readonly termine_le: string | null;
  readonly compte?: number | string | null; readonly user_id?: string | null;
}
export interface ModuleBrut {
  readonly mission_id: string; readonly module_code: string; readonly statut: string;
  readonly prix_jetons?: number | null; readonly jetons_debites?: number | null; readonly jetons_rembourses?: number | null;
  readonly raison?: string | null;
}

export interface LigneModuleTableau {
  readonly code: string;
  readonly commandes: number;
  readonly livres: number;
  readonly nonLivres: number;
  readonly enCours: number;
  /** livrés / (livrés + non livrés) ; null sans module terminé. */
  readonly tauxLivraison: number | null;
  readonly jetonsDebites: number;
  readonly jetonsRembourses: number;
}

export interface TableauBordMissions {
  readonly missions: number;
  readonly lancees: number;
  readonly parStatut: Readonly<Record<string, number>>;
  readonly reussies: number;
  readonly completes: number;
  /** réussies / (missions lancées et finies) ; null si aucune n'est finie. */
  readonly tauxReussite: number | null;
  readonly dureeMedianeS: number | null;
  readonly dureeMaxS: number | null;
  readonly jetonsDebites: number;
  readonly jetonsRembourses: number;
  readonly modules: readonly LigneModuleTableau[];
  /** Raisons de non-livraison les plus fréquentes (texte du serveur), 5 au plus. */
  readonly raisons: readonly { readonly raison: string; readonly nombre: number }[];
  readonly utilisateurs: number;
}

const FINIS = new Set(['terminee', 'budget_atteint', 'echec', 'annulee']);
const NON_LIVRES = new Set(['echec', 'rembourse', 'retire']);
const EN_COURS = new Set(['en_attente', 'en_cours', 'attente_utilisateur']);
const n = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? Math.round(v) : 0);
const ms = (s: string | null) => { const t = s ? Date.parse(s) : NaN; return Number.isFinite(t) ? t : null; };

function mediane(v: number[]): number | null {
  if (!v.length) return null;
  const t = [...v].sort((a, b) => a - b);
  const m = Math.floor(t.length / 2);
  return t.length % 2 ? t[m] : Math.round((t[m - 1] + t[m]) / 2);
}

export function construireTableauBord(missions: readonly MissionBrute[], modules: readonly ModuleBrut[]): TableauBordMissions {
  const parMission = new Map<string, ModuleBrut[]>();
  for (const m of modules) {
    if (!m || typeof m.mission_id !== 'string') continue;
    const l = parMission.get(m.mission_id) ?? [];
    l.push(m); parMission.set(m.mission_id, l);
  }
  const parStatut: Record<string, number> = {};
  let lancees = 0, reussies = 0, completes = 0, finiesLancees = 0;
  const durees: number[] = [];
  const utilisateurs = new Set<string>();
  for (const mi of missions) {
    parStatut[mi.statut] = (parStatut[mi.statut] ?? 0) + 1;
    const mods = parMission.get(mi.id) ?? [];
    const lancee = mi.statut !== 'devis' && !(mi.statut === 'annulee' && mods.every((x) => x.statut === 'devis' || x.statut === 'annule'));
    if (!lancee) continue;
    lancees += 1;
    const compte = mi.compte ?? mi.user_id;
    if (compte !== null && compte !== undefined && compte !== '') utilisateurs.add(String(compte));
    if (FINIS.has(mi.statut)) {
      finiesLancees += 1;
      const livres = mods.filter((x) => x.statut === 'livre').length;
      if (mi.statut === 'terminee' && livres > 0) {
        reussies += 1;
        if (!mods.some((x) => NON_LIVRES.has(x.statut))) completes += 1;
      }
      const debut = ms(mi.cree_le), fin = ms(mi.termine_le);
      if (debut !== null && fin !== null && fin >= debut) durees.push(Math.round((fin - debut) / 1000));
    }
  }
  const lancesIds = new Set(missions.filter((mi) => mi.statut !== 'devis').map((mi) => mi.id));
  const parCode = new Map<string, { commandes: number; livres: number; nonLivres: number; enCours: number; deb: number; remb: number }>();
  const raisons = new Map<string, number>();
  let jetonsDebites = 0, jetonsRembourses = 0;
  for (const m of modules) {
    if (!m || !lancesIds.has(m.mission_id) || m.statut === 'devis' || m.statut === 'annule') continue;
    const c = parCode.get(m.module_code) ?? { commandes: 0, livres: 0, nonLivres: 0, enCours: 0, deb: 0, remb: 0 };
    c.commandes += 1;
    if (m.statut === 'livre') c.livres += 1;
    else if (NON_LIVRES.has(m.statut)) {
      c.nonLivres += 1;
      const r = typeof m.raison === 'string' ? m.raison.trim().slice(0, 160) : '';
      if (r) raisons.set(`${m.module_code} : ${r}`, (raisons.get(`${m.module_code} : ${r}`) ?? 0) + 1);
    } else if (EN_COURS.has(m.statut)) c.enCours += 1;
    c.deb += n(m.jetons_debites); c.remb += n(m.jetons_rembourses);
    jetonsDebites += n(m.jetons_debites); jetonsRembourses += n(m.jetons_rembourses);
    parCode.set(m.module_code, c);
  }
  const lignes: LigneModuleTableau[] = [...parCode.entries()]
    .sort((a, b) => a[0].localeCompare(b[0], 'fr', { numeric: true }))
    .map(([code, c]) => ({
      code, commandes: c.commandes, livres: c.livres, nonLivres: c.nonLivres, enCours: c.enCours,
      tauxLivraison: c.livres + c.nonLivres > 0 ? c.livres / (c.livres + c.nonLivres) : null,
      jetonsDebites: c.deb, jetonsRembourses: c.remb,
    }));
  return {
    missions: missions.length, lancees, parStatut, reussies, completes,
    tauxReussite: finiesLancees > 0 ? reussies / finiesLancees : null,
    dureeMedianeS: mediane(durees), dureeMaxS: durees.length ? Math.max(...durees) : null,
    jetonsDebites, jetonsRembourses, modules: lignes,
    raisons: [...raisons.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, 5).map(([raison, nombre]) => ({ raison, nombre })),
    utilisateurs: utilisateurs.size,
  };
}

/** Pourcentage lisible (« 67 % ») ; « — » sans valeur. */
export function pourcent(v: number | null): string {
  return v === null ? '—' : `${Math.round(v * 100)} %`;
}
/** Durée lisible (« 1 min 05 s », « 42 s », « 2 h 03 min ») ; « — » sans valeur. */
export function dureeCourte(s: number | null): string {
  if (s === null) return '—';
  if (s >= 3600) return `${Math.floor(s / 3600)} h ${String(Math.floor((s % 3600) / 60)).padStart(2, '0')} min`;
  if (s >= 60) return `${Math.floor(s / 60)} min ${String(s % 60).padStart(2, '0')} s`;
  return `${s} s`;
}

/** MISSION-CHAT-3 — aucune mission sur la période : la page n'affiche ni tuiles ni tableaux, un seul message. */
export function tableauVide(tb: Pick<TableauBordMissions, 'missions'>): boolean {
  return tb.missions === 0;
}
/**
 * MISSION-CHAT-3 — montant en euros HT d'un nombre de jetons. La valeur du jeton est TOUJOURS passée par l'appelant
 * (constante du catalogue JETON_VALEUR_EUR) : aucune valeur par défaut, aucune valeur écrite en dur ici.
 */
export function eurosJetons(jetons: number, valeurJetonEur: number): string {
  return `${(jetons * valeurJetonEur).toLocaleString('fr-FR', { maximumFractionDigits: 2 })} € HT`;
}
