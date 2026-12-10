// src/spaces/promoteur/bilan-promoteur/etudesBilanBase.ts
// =============================================================================
// BILAN-BASE-1 (09/12/2026) — études de la page « Bilan promoteur » en base Supabase (PROTOTYPE, interrupteur ÉTEINT).
//
// Aujourd'hui les hypothèses d'une étude (prix, base_prix HT/TTC et sa confirmation, tva_lots…) vivent SEULEMENT
// dans le navigateur, clé `mimmoza.bilan.assumptions.<étude>` (userStorage), et le champ « Fonds propres » sous
// `mimmoza.bilan.fonds_propres_eur.<étude>`. Ce module prépare leur copie dans la table
// public.promoteur_bilan_etudes (migration À DÉCIDER :
// supabase/migrations_a_decider/20261209210000_bilanbase1_promoteur_bilan_etudes.sql).
//
// Interrupteur VITE_BILAN_ETUDES_EN_BASE : « 1 » seulement l'allume ; absent ou autre valeur → éteint, et alors
// RIEN n'est lu ni écrit en plus (demarrerEtudesBilanSiActif rend null).
//
// Règles quand il est allumé :
//   · lecture : la base d'abord ; base sans l'étude ou injoignable → repli sur le navigateur (comme aujourd'hui) ;
//   · écriture : le navigateur TOUJOURS (code de la page inchangé), puis la base (même contenu, relu du navigateur) ;
//   · reprise douce : les études trouvées seulement dans le navigateur sont PROPOSÉES à l'envoi (INSERT … ON CONFLICT
//     DO NOTHING) ; rien n'est jamais effacé du navigateur ; tant qu'Albé n'a pas dit « Envoyer », une étude ancienne
//     n'est pas écrite en base ;
//   · l'objet des hypothèses part tel quel (jsonb) : base_prix, base_prix_a_confirmer, base_prix_confirmee_le et
//     tva_lots sont conservés à l'identique ;
//   · deux appareils : concurrence optimiste sur `revision` (UPDATE … WHERE revision = n). Si l'étude a changé des
//     deux côtés : état « conflit », rien n'est écrasé, Albé choisit ; la version écartée du navigateur est gardée
//     sous `mimmoza.bilan.etudes_base.sauvegarde.<étude>`.
//
// BILAN-BASE-2 (10/12/2026) — prix du foncier : la clé à part du navigateur `mimmoza.bilan.land_price_eur.<étude>`
// (secours relu par la page quand `landPriceEur` des hypothèses est vide) voyage dans la colonne `hypotheses` sous la
// clé dédiée CLE_HYPOTHESES_PRIX_FONCIER (nombre > 0), ajoutée à l'envoi et retirée avant la recopie dans le navigateur.
// Sans prix du foncier valide dans le navigateur, la ligne envoyée et les empreintes sont celles de BILAN-BASE-1 à
// l'identique. Même interrupteur, pas de nouvelle migration.
//
// Aucun import du client Supabase ni du navigateur : client et stockage sont injectés (faciles à simuler).
// Aucun montant inventé : on ne fait que recopier ce qui est saisi.
// =============================================================================

export const TABLE_ETUDES_BILAN = 'promoteur_bilan_etudes';
/** Format de la colonne `hypotheses` : 1 = objet `ass` de BilanPromoteurPage (BILAN-BASCULE-3 compris). */
export const VERSION_SCHEMA_ETUDES_BILAN = 1;
export const TAILLE_LOT_REPRISE_ETUDES = 20;
/** Délai entre la dernière saisie et l'écriture en base (le navigateur, lui, est écrit tout de suite). */
export const DELAI_ENVOI_BASE_MS = 1500;
export const COLONNES_ETUDE = 'id,user_id,client_etude_id,hypotheses,fonds_propres_eur,version_schema,revision,maj_le,maj_client_le';

// Clés du navigateur (clés de BASE, que userStorage préfixe par « u:<userId>: »).
export const PREFIXE_HYPOTHESES = 'mimmoza.bilan.assumptions.';
export const PREFIXE_FONDS_PROPRES = 'mimmoza.bilan.fonds_propres_eur.';
export const PREFIXE_REPERE = 'mimmoza.bilan.etudes_base.repere.';
export const PREFIXE_SAUVEGARDE = 'mimmoza.bilan.etudes_base.sauvegarde.';
/** BILAN-BASE-2 — clé à part du prix du foncier (même chaîne que bilanLandPriceKey de BilanPromoteurPage.tsx). */
export const PREFIXE_PRIX_FONCIER = 'mimmoza.bilan.land_price_eur.';
/** BILAN-BASE-2 — clé dédiée, dans la colonne `hypotheses` (jsonb), qui porte la clé à part du prix du foncier. */
export const CLE_HYPOTHESES_PRIX_FONCIER = 'prix_foncier_eur_navigateur';
/** Mêmes chaînes que BilanPromoteurPage.tsx (bilanAssumptionsKey) et saisiesPageBilanUnique.ts (cleFondsPropres). */
export const cleHypotheses = (etude: string): string => `${PREFIXE_HYPOTHESES}${etude}`;
export const cleFondsPropresEtude = (etude: string): string => `${PREFIXE_FONDS_PROPRES}${etude}`;
export const cleRepere = (etude: string): string => `${PREFIXE_REPERE}${etude}`;
export const cleSauvegarde = (etude: string): string => `${PREFIXE_SAUVEGARDE}${etude}`;
export const clePrixFoncierEtude = (etude: string): string => `${PREFIXE_PRIX_FONCIER}${etude}`;

// ── Interrupteur ─────────────────────────────────────────────────────────────

let forcageInterrupteur: boolean | null = null;
/** Réservé aux tests (Node n'a pas import.meta.env). null = pas de forçage. */
export function forcerEtudesBilanEnBasePourTests(valeur: boolean | null): void {
  forcageInterrupteur = valeur;
}

/** « 1 » seulement l'allume. Absent, vide ou autre valeur → éteint. Hors Vite → éteint. */
export function etudesBilanEnBaseActif(env?: Record<string, unknown> | null): boolean {
  if (!env && forcageInterrupteur !== null) return forcageInterrupteur;
  try {
    const e = env ?? ((import.meta as unknown as { env?: Record<string, unknown> }).env ?? null);
    return !!e && e.VITE_BILAN_ETUDES_EN_BASE === '1';
  } catch {
    return false;
  }
}

// ── Types ────────────────────────────────────────────────────────────────────

export type LigneEtudeAEcrire = {
  user_id: string;
  client_etude_id: string;
  hypotheses: Record<string, unknown>;
  fonds_propres_eur: number | null;
  version_schema: number;
  maj_client_le: string | null;
};

export type LigneEtudeLue = LigneEtudeAEcrire & {
  id: string;
  revision: number;
  maj_le: string;
};

export type ErreurBase = { message: string; code?: string } | null;
export type ReponseBase<T> = { data: T | null; error: ErreurBase };

export interface RequeteLecture extends PromiseLike<ReponseBase<LigneEtudeLue[]>> {
  eq(colonne: string, valeur: unknown): RequeteLecture;
}
export interface RequeteMaj {
  eq(colonne: string, valeur: unknown): RequeteMaj;
  select(colonnes: string): PromiseLike<ReponseBase<LigneEtudeLue[]>>;
}
/** Ce dont la couche a besoin du client Supabase (sous-ensemble de supabase-js, injecté). */
export type ClientEtudesBilan = {
  from(table: string): {
    select(colonnes: string): RequeteLecture;
    upsert(lignes: LigneEtudeAEcrire[], options: { onConflict: string; ignoreDuplicates: boolean }): {
      select(colonnes: string): PromiseLike<ReponseBase<LigneEtudeLue[]>>;
    };
    update(patch: Omit<LigneEtudeAEcrire, 'user_id' | 'client_etude_id'>): RequeteMaj;
  };
};

/** Stockage du navigateur vu par clés de BASE (userStorage + liste des clés de l'utilisateur courant). */
export type StockageEtudes = {
  getItem(cle: string): string | null;
  setItem(cle: string, valeur: string): void;
  removeItem(cle: string): void;
  /** Clés de base de l'utilisateur courant (sans le préfixe « u:<id>: »). */
  cles(): string[];
};

/** Ce que le navigateur contient pour une étude (chaînes brutes, telles qu'écrites par la page). */
export type EtudeLocale = {
  hypotheses: string | null;
  fondsPropres: string | null;
  /** BILAN-BASE-2 — clé à part du prix du foncier (présente seulement si le navigateur l'a). */
  prixFoncier?: string | null;
};

/** Repère de la dernière synchronisation réussie, gardé dans le navigateur. */
export type Repere = { revision: number; empreinte: string; le: string };

export type EtatEtudeBilan =
  | { statut: 'chargement' }
  /** revision null : étude nouvelle, pas encore en base (créée au premier envoi). */
  | { statut: 'synchro'; revision: number | null; echecEnvoi?: string }
  /** Enregistrée seulement dans ce navigateur : en attente de la reprise (proposée, jamais forcée). */
  | { statut: 'locale' }
  | { statut: 'conflit'; distante: LigneEtudeLue }
  /** Base injoignable (ou table absente) au chargement : repli sur le navigateur, rien n'est écrit en base. */
  | { statut: 'erreur'; message: string };

export type ResultatChargement = { etat: EtatEtudeBilan; appliquee: boolean };
export type ResultatReprise = { envoyees: string[]; dejaEnBase: string[]; illisibles: string[]; erreurs: string[] };

// ── Fonctions pures ──────────────────────────────────────────────────────────

/** JSON à clés triées : jsonb ne garde pas l'ordre des clés, la comparaison doit l'ignorer. */
export function jsonStable(v: unknown): string {
  if (v === null || v === undefined || typeof v !== 'object') return JSON.stringify(v ?? null) ?? 'null';
  if (Array.isArray(v)) return `[${v.map((x) => jsonStable(x)).join(',')}]`;
  const o = v as Record<string, unknown>;
  const cles = Object.keys(o).filter((k) => o[k] !== undefined).sort();
  return `{${cles.map((k) => `${JSON.stringify(k)}:${jsonStable(o[k])}`).join(',')}}`;
}

/** Objet des hypothèses relu d'une chaîne du navigateur (null si absent ou pas un objet). */
export function hypothesesDepuisTexte(texte: string | null): Record<string, unknown> | null {
  if (texte === null) return null;
  try {
    const v: unknown = JSON.parse(texte);
    return v !== null && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

/** Fonds propres : même règle que lireFondsPropresStockes (vide, illisible ou ≤ 0 → null). */
export function fondsPropresDepuisTexte(texte: string | null): number | null {
  if (texte === null || texte.trim() === '') return null;
  const x = Number(texte);
  return Number.isFinite(x) && x > 0 ? x : null;
}

const nombreOuNull = (v: unknown): number | null => {
  if (v === null || v === undefined || v === '') return null;
  const x = Number(v);
  return Number.isFinite(x) ? x : null;
};

/** BILAN-BASE-2 — prix du foncier du navigateur : même règle que l'hydratation de la page (absent, illisible ou ≤ 0 → null). */
export function prixFoncierDepuisTexte(texte: string | null | undefined): number | null {
  if (!texte) return null;
  const x = Number(texte);
  return Number.isFinite(x) && x > 0 ? x : null;
}

/**
 * BILAN-BASE-2 — sépare la clé dédiée du reste des hypothèses. Sans la clé, l'objet est rendu TEL QUEL (même référence).
 * Valeur non numérique ou ≤ 0 → ignorée (null), jamais inventée.
 */
export function separerPrixFoncier(h: Record<string, unknown> | null): { hypotheses: Record<string, unknown> | null; prixFoncier: number | null } {
  if (!h || !Object.prototype.hasOwnProperty.call(h, CLE_HYPOTHESES_PRIX_FONCIER)) return { hypotheses: h, prixFoncier: null };
  const reste: Record<string, unknown> = { ...h };
  delete reste[CLE_HYPOTHESES_PRIX_FONCIER];
  const pf = nombreOuNull(h[CLE_HYPOTHESES_PRIX_FONCIER]);
  return { hypotheses: reste, prixFoncier: pf !== null && pf > 0 ? pf : null };
}

/** Empreinte commune ; `pf` n'y figure que s'il existe (empreintes BILAN-BASE-1 inchangées sans prix du foncier). */
const empreinte = (h: Record<string, unknown> | null, fp: number | null, pf: number | null): string =>
  jsonStable(pf === null ? { h, fp } : { h, fp, pf });

export function empreinteLocale(l: EtudeLocale): string {
  return empreinte(separerPrixFoncier(hypothesesDepuisTexte(l.hypotheses)).hypotheses, fondsPropresDepuisTexte(l.fondsPropres), prixFoncierDepuisTexte(l.prixFoncier));
}

export function empreinteDistante(r: Pick<LigneEtudeLue, 'hypotheses' | 'fonds_propres_eur'>): string {
  const { hypotheses, prixFoncier } = separerPrixFoncier(r.hypotheses ?? null);
  return empreinte(hypotheses, nombreOuNull(r.fonds_propres_eur), prixFoncier);
}

export function lireEtudeLocale(stockage: StockageEtudes, etude: string): EtudeLocale {
  const l: EtudeLocale = { hypotheses: stockage.getItem(cleHypotheses(etude)), fondsPropres: stockage.getItem(cleFondsPropresEtude(etude)) };
  const pf = stockage.getItem(clePrixFoncierEtude(etude));
  if (pf !== null) l.prixFoncier = pf;
  return l;
}

/** Ligne à écrire à partir du navigateur (null si les hypothèses sont absentes ou illisibles : rien n'est inventé). */
export function ligneDepuisLocal(etude: string, l: EtudeLocale, userId: string, maintenant: string): LigneEtudeAEcrire | null {
  const lu = hypothesesDepuisTexte(l.hypotheses);
  if (!lu) return null;
  const h = separerPrixFoncier(lu).hypotheses!;
  const pf = prixFoncierDepuisTexte(l.prixFoncier);
  return {
    user_id: userId,
    client_etude_id: etude,
    hypotheses: pf === null ? h : { ...h, [CLE_HYPOTHESES_PRIX_FONCIER]: pf },
    fonds_propres_eur: fondsPropresDepuisTexte(l.fondsPropres),
    version_schema: VERSION_SCHEMA_ETUDES_BILAN,
    maj_client_le: maintenant,
  };
}

/** Identifiants des études enregistrées dans le navigateur (clés `mimmoza.bilan.assumptions.<étude>`). */
export function etudesDuNavigateur(cles: string[]): string[] {
  return cles
    .filter((k) => k.startsWith(PREFIXE_HYPOTHESES) && k.length > PREFIXE_HYPOTHESES.length)
    .map((k) => k.slice(PREFIXE_HYPOTHESES.length))
    .sort();
}

export function lireRepere(stockage: StockageEtudes, etude: string): Repere | null {
  try {
    const v = JSON.parse(stockage.getItem(cleRepere(etude)) ?? 'null') as Partial<Repere> | null;
    return v && typeof v.revision === 'number' && typeof v.empreinte === 'string' ? { revision: v.revision, empreinte: v.empreinte, le: String(v.le ?? '') } : null;
  } catch {
    return null;
  }
}

// ── Synchronisation (client et stockage injectés) ────────────────────────────

export type DependancesEtudesBilan = {
  client: ClientEtudesBilan;
  stockage: StockageEtudes;
  userId: string;
  maintenant?: () => string;
};

export type SynchroEtudesBilan = ReturnType<typeof creerSynchroEtudesBilan>;

/**
 * Point d'entrée : null si l'interrupteur est éteint ou sans compte connecté (aucune lecture, aucune écriture).
 * `env` sert aux tests ; dans l'application il est lu dans import.meta.env.
 */
export function demarrerEtudesBilanSiActif(deps: DependancesEtudesBilan | null, env?: Record<string, unknown> | null): SynchroEtudesBilan | null {
  if (!etudesBilanEnBaseActif(env) || !deps || !deps.userId) return null;
  return creerSynchroEtudesBilan(deps);
}

export function creerSynchroEtudesBilan(deps: DependancesEtudesBilan) {
  const { client, stockage, userId } = deps;
  const maintenant = deps.maintenant ?? (() => new Date().toISOString());

  const ecrireRepere = (etude: string, revision: number, empreinte: string) =>
    stockage.setItem(cleRepere(etude), JSON.stringify({ revision, empreinte, le: maintenant() }));

  /** Garde la version du navigateur avant qu'une version de la base ne la remplace (jamais de perte). */
  function sauvegarder(etude: string, l: EtudeLocale): void {
    const prixFoncier = l.prixFoncier ?? null;
    if (l.hypotheses === null && l.fondsPropres === null && prixFoncier === null) return;
    const sauvegarde: Record<string, unknown> = { le: maintenant(), hypotheses: l.hypotheses, fonds_propres: l.fondsPropres };
    if (prixFoncier !== null) sauvegarde.prix_foncier = prixFoncier;
    stockage.setItem(cleSauvegarde(etude), JSON.stringify(sauvegarde));
  }

  /** Recopie une ligne de la base dans le navigateur, sous les clés que la page relit déjà. */
  function appliquer(etude: string, r: LigneEtudeLue, avant: EtudeLocale): void {
    sauvegarder(etude, avant);
    const { hypotheses, prixFoncier } = separerPrixFoncier(r.hypotheses);
    stockage.setItem(cleHypotheses(etude), JSON.stringify(hypotheses));
    const fp = nombreOuNull(r.fonds_propres_eur);
    if (fp !== null && fp > 0) stockage.setItem(cleFondsPropresEtude(etude), String(fp));
    else if (avant.fondsPropres !== null) stockage.removeItem(cleFondsPropresEtude(etude));
    // BILAN-BASE-2 — même règle que les fonds propres : la base fait foi, l'ancienne valeur reste dans la sauvegarde.
    if (prixFoncier !== null) stockage.setItem(clePrixFoncierEtude(etude), String(prixFoncier));
    else if ((avant.prixFoncier ?? null) !== null) stockage.removeItem(clePrixFoncierEtude(etude));
    ecrireRepere(etude, r.revision, empreinteDistante(r));
  }

  async function lireDistante(etude: string): Promise<ReponseBase<LigneEtudeLue | null>> {
    const { data, error } = await client.from(TABLE_ETUDES_BILAN).select(COLONNES_ETUDE).eq('user_id', userId).eq('client_etude_id', etude);
    if (error) return { data: null, error };
    return { data: (data ?? [])[0] ?? null, error: null };
  }

  /** Après un envoi refusé (ligne créée ou modifiée ailleurs entre-temps) : relit et décide. */
  async function apresRefus(etude: string, empreinte: string): Promise<EtatEtudeBilan> {
    const { data: r, error } = await lireDistante(etude);
    if (error) return { statut: 'erreur', message: error.message };
    if (!r) return { statut: 'locale' };
    if (empreinteDistante(r) === empreinte) {
      ecrireRepere(etude, r.revision, empreinte);
      return { statut: 'synchro', revision: r.revision };
    }
    return { statut: 'conflit', distante: r };
  }

  /** Envoie la version du navigateur. revision null → création ; sinon UPDATE … WHERE revision = n. */
  async function envoyerLocal(etude: string, revision: number | null): Promise<EtatEtudeBilan> {
    const l = lireEtudeLocale(stockage, etude);
    const ligne = ligneDepuisLocal(etude, l, userId, maintenant());
    if (!ligne) return { statut: 'synchro', revision };
    const empreinte = empreinteLocale(l);
    try {
      if (revision === null) {
        const { data, error } = await client.from(TABLE_ETUDES_BILAN)
          .upsert([ligne], { onConflict: 'user_id,client_etude_id', ignoreDuplicates: true }).select(COLONNES_ETUDE);
        if (error) return { statut: 'synchro', revision, echecEnvoi: error.message };
        const creee = (data ?? [])[0];
        if (creee) { ecrireRepere(etude, creee.revision, empreinte); return { statut: 'synchro', revision: creee.revision }; }
        return apresRefus(etude, empreinte);
      }
      const patch = { hypotheses: ligne.hypotheses, fonds_propres_eur: ligne.fonds_propres_eur, version_schema: ligne.version_schema, maj_client_le: ligne.maj_client_le };
      const { data, error } = await client.from(TABLE_ETUDES_BILAN).update(patch)
        .eq('user_id', userId).eq('client_etude_id', etude).eq('revision', revision).select(COLONNES_ETUDE);
      if (error) return { statut: 'synchro', revision, echecEnvoi: error.message };
      const maj = (data ?? [])[0];
      if (maj) { ecrireRepere(etude, maj.revision, empreinte); return { statut: 'synchro', revision: maj.revision }; }
      return apresRefus(etude, empreinte);
    } catch (e) {
      return { statut: 'synchro', revision, echecEnvoi: e instanceof Error ? e.message : String(e) };
    }
  }

  return {
    /**
     * Chargement d'une étude. `avant` = contenu du navigateur relu AVANT toute écriture de la page.
     * `appliquee` = la version de la base a été recopiée dans le navigateur : la page doit se réhydrater.
     */
    async charger(etude: string, avant: EtudeLocale): Promise<ResultatChargement> {
      let lu: ReponseBase<LigneEtudeLue | null>;
      try { lu = await lireDistante(etude); } catch (e) { lu = { data: null, error: { message: e instanceof Error ? e.message : String(e) } }; }
      if (lu.error) return { etat: { statut: 'erreur', message: lu.error.message }, appliquee: false };
      const r = lu.data;
      const existeIci = avant.hypotheses !== null;
      if (!r) return { etat: existeIci ? { statut: 'locale' } : { statut: 'synchro', revision: null }, appliquee: false };
      const eIci = empreinteLocale(avant);
      const eLa = empreinteDistante(r);
      if (!existeIci) { appliquer(etude, r, avant); return { etat: { statut: 'synchro', revision: r.revision }, appliquee: true }; }
      if (eIci === eLa) { ecrireRepere(etude, r.revision, eLa); return { etat: { statut: 'synchro', revision: r.revision }, appliquee: false }; }
      const repere = lireRepere(stockage, etude);
      // Le navigateur n'a pas bougé depuis la dernière synchro : la base a été modifiée ailleurs → on la prend.
      if (repere && repere.empreinte === eIci) { appliquer(etude, r, avant); return { etat: { statut: 'synchro', revision: r.revision }, appliquee: true }; }
      // La base n'a pas bougé depuis la dernière synchro : ce navigateur a été modifié (hors ligne) → on l'envoie.
      if (repere && repere.revision === r.revision) return { etat: await envoyerLocal(etude, r.revision), appliquee: false };
      return { etat: { statut: 'conflit', distante: r }, appliquee: false };
    },

    /** Après une saisie (la page a déjà écrit le navigateur) : envoie si le contenu a changé depuis le dernier repère. */
    async envoyer(etude: string, etat: EtatEtudeBilan): Promise<EtatEtudeBilan> {
      if (etat.statut !== 'synchro') return etat;
      const l = lireEtudeLocale(stockage, etude);
      if (l.hypotheses === null) return etat;
      const repere = lireRepere(stockage, etude);
      if (etat.revision !== null && repere && repere.revision === etat.revision && repere.empreinte === empreinteLocale(l)) {
        return etat.echecEnvoi ? { statut: 'synchro', revision: etat.revision } : etat;
      }
      return envoyerLocal(etude, etat.revision);
    },

    /** Conflit — « Garder la version en base » : la version du navigateur est sauvegardée, puis remplacée. */
    async garderBase(etude: string, distante: LigneEtudeLue): Promise<ResultatChargement> {
      appliquer(etude, distante, lireEtudeLocale(stockage, etude));
      return { etat: { statut: 'synchro', revision: distante.revision }, appliquee: true };
    },

    /** Conflit — « Garder celle de ce navigateur » : envoyée sur la révision lue (refusée si la base a encore bougé). */
    async garderNavigateur(etude: string, distante: LigneEtudeLue): Promise<EtatEtudeBilan> {
      return envoyerLocal(etude, distante.revision);
    },

    /** Reprise douce : études du navigateur absentes de la base (rien n'est envoyé ici). */
    async propositionReprise(): Promise<string[]> {
      const ici = etudesDuNavigateur(stockage.cles()).filter((e) => hypothesesDepuisTexte(stockage.getItem(cleHypotheses(e))) !== null);
      if (ici.length === 0) return [];
      const { data, error } = await client.from(TABLE_ETUDES_BILAN).select('client_etude_id').eq('user_id', userId);
      if (error) return [];
      const enBase = new Set((data ?? []).map((l) => l.client_etude_id));
      return ici.filter((e) => !enBase.has(e));
    },

    /**
     * « Envoyer en base » : INSERT … ON CONFLICT (user_id, client_etude_id) DO NOTHING, par lots. Rejouable sans
     * doublon, ne remplace jamais une ligne existante, ne touche pas aux hypothèses du navigateur (repères seulement).
     */
    async envoyerReprise(etudes: string[]): Promise<ResultatReprise> {
      const res: ResultatReprise = { envoyees: [], dejaEnBase: [], illisibles: [], erreurs: [] };
      const lignes: { ligne: LigneEtudeAEcrire; empreinte: string }[] = [];
      for (const e of etudes) {
        const l = lireEtudeLocale(stockage, e);
        const ligne = ligneDepuisLocal(e, l, userId, maintenant());
        if (ligne) lignes.push({ ligne, empreinte: empreinteLocale(l) }); else res.illisibles.push(e);
      }
      for (let i = 0; i < lignes.length; i += TAILLE_LOT_REPRISE_ETUDES) {
        const lot = lignes.slice(i, i + TAILLE_LOT_REPRISE_ETUDES);
        try {
          const { data, error } = await client.from(TABLE_ETUDES_BILAN)
            .upsert(lot.map((x) => x.ligne), { onConflict: 'user_id,client_etude_id', ignoreDuplicates: true }).select(COLONNES_ETUDE);
          if (error) { res.erreurs.push(error.message); continue; }
          const inserees = new Map((data ?? []).map((r) => [r.client_etude_id, r]));
          for (const x of lot) {
            const r = inserees.get(x.ligne.client_etude_id);
            if (r) { ecrireRepere(x.ligne.client_etude_id, r.revision, x.empreinte); res.envoyees.push(x.ligne.client_etude_id); }
            else res.dejaEnBase.push(x.ligne.client_etude_id);
          }
        } catch (e) {
          res.erreurs.push(e instanceof Error ? e.message : String(e));
        }
      }
      return res;
    },
  };
}
