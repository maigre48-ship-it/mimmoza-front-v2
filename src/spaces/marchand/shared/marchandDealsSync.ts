/* src/spaces/marchand/shared/marchandDealsSync.ts — DEALS-BASE-2 (derrière VITE_DEALS_EN_BASE, ÉTEINT par défaut)
 *
 * Moteur de synchronisation des deals marchand entre le cache local (snapshot « mimmoza.marchand.snapshot.v1 ») et la
 * table public.marchand_deals. Plan : docs/mon-petit-promoteur/DEALS-BASE-1-etude.md § 3, journal DEALS-BASE-2.
 *
 * Principes :
 *  - le localStorage reste le CACHE de lecture (les 30 lecteurs synchrones ne changent pas), la base est la référence ;
 *  - chaque écriture locale est comparée à la précédente, par deal et par SECTION (deal, rentabilite, execution,
 *    sortie, due_diligence, marche_risques) ; les sections changées sont marquées dans une file d'attente persistante
 *    (u:<id>:mimmoza.marchand.deals.file.v1). La file ne garde que des MARQUES : le contenu est relu dans le cache
 *    au moment de l'envoi (pas de double stockage) ;
 *  - envoi : INSERT … ON CONFLICT DO NOTHING pour un deal inconnu de la base, sinon UPDATE des seules colonnes
 *    changées « where id = … and revision = n » (concurrence optimiste) ;
 *  - conflit (0 ligne) : fusion section par section avec l'état de base connu (empreintes) : modifiée d'un seul côté →
 *    on la prend ; des deux côtés → la plus récente gagne (D3), l'autre version est gardée dans
 *    u:<id>:mimmoza.marchand.deals.conflits.v1 et un avis s'affiche ;
 *  - rien n'est jamais effacé du navigateur sans copie : un deal supprimé en base (ailleurs) quitte le cache mais sa
 *    version locale est copiée dans u:<id>:mimmoza.marchand.deals.retires.v1 ; la file et le snapshot sont protégés
 *    de toute purge tant que la file n'est pas vide ;
 *  - aucune dépendance au client Supabase, au navigateur ou au store : tout est injecté (tests avec un faux client).
 *
 * DEALS-BASE-3 :
 *  - lectures de la base PAR PAGES (PostgREST renvoie 1 000 lignes au plus par réponse) : lireParPages() ;
 *  - D5 : proposition d'import de l'ancienne clé NUE « mimmoza.marchand.snapshot.v1 » (écrite sans compte), jamais
 *    automatique ; la clé nue n'est retirée qu'après confirmation par la base ET copie dans
 *    u:<id>:mimmoza.marchand.snapshot.v1.nu-importe ; un import fait (ou refusé) ne se repropose pas.
 */

import type { MarchandDeal, MarchandSnapshotV1 } from "./marchandSnapshot.store";
import {
  dealVersLigne,
  envoyerReprise,
  planReprise,
  TABLE_MARCHAND_DEALS,
  type LigneDealAEcrire,
  type LigneDealLue,
} from "./marchandDealsBase";

// ─────────────────────────────────────────────────────────────────────────────
// Clés (toutes préfixées « u:<userId>: », comme userScopedStorage) et événements
// ─────────────────────────────────────────────────────────────────────────────

export const CLE_SNAPSHOT = "mimmoza.marchand.snapshot.v1";
export const CLE_FILE = "mimmoza.marchand.deals.file.v1";
export const CLE_ETAT = "mimmoza.marchand.deals.etat.v1";
export const CLE_CONFLITS = "mimmoza.marchand.deals.conflits.v1";
export const CLE_RETIRES = "mimmoza.marchand.deals.retires.v1";
export const CLE_REPRISE = "mimmoza.marchand.deals.reprise.v1";
export const CLE_SAUVEGARDE = "mimmoza.marchand.snapshot.v1.avant-deals1";
/** DEALS-BASE-3 (D5) : repère, PAR COMPTE, de l'import de l'ancienne clé nue ({ etat, ids, empreinte, le }). */
export const CLE_IMPORT_NU = "mimmoza.marchand.deals.import-nu.v1";
/** DEALS-BASE-3 (D5) : copie, PAR COMPTE, du texte brut de la clé nue, écrite AVANT de retirer la clé nue. */
export const CLE_COPIE_NU = "mimmoza.marchand.snapshot.v1.nu-importe";
/** DEALS-BASE-3 (D5) : repère NU (sans préfixe) : quel compte a pris en charge la clé nue (pas de double import). */
export const CLE_IMPORT_NU_NAVIGATEUR = "mimmoza.marchand.snapshot.v1.import-nu";
export const EVENEMENT_SYNCHRO = "mimmoza:marchand:deals-synchro";

/** Colonnes lues (sous-ensemble utile au front). */
export const COLONNES_LUES =
  "id,user_id,organisation_id,client_deal_id,deal,rentabilite,execution,sortie,due_diligence,marche_risques,version_schema,revision,maj_le,maj_client_le,supprime_le";

export const DELAI_REGROUPEMENT_MS = 1500;
export const DELAI_ESSAI_BASE_MS = 30_000;
export const DELAI_ESSAI_MAX_MS = 10 * 60_000;
export const GARDE_SAUVEGARDE_JOURS = 90;
/**
 * DEALS-BASE-3 : taille d'une page de lecture. Doit rester ≤ au plafond « Max rows » de l'API Supabase (1 000 par
 * défaut) : une page plus courte que demandé signifie « fin ». 500 laisse de la marge si le plafond est abaissé, et
 * limite le poids d'une réponse (les sections jsonb peuvent peser plusieurs dizaines de Ko par deal).
 */
export const TAILLE_PAGE_LECTURE = 500;
/** DEALS-BASE-3 : garde-fou contre une boucle sans fin (200 pages = 200 000 lignes). */
const MAX_PAGES_LECTURE = 200;
const MAX_CONFLITS = 50;
const MAX_RETIRES = 50;

/** Codes PostgreSQL / PostgREST qui ne se règlent pas en réessayant (droits, contraintes, colonnes inconnues). */
const CODES_DEFINITIFS = new Set(["42501", "23514", "23502", "22P02", "23503", "PGRST204"]);

export const SECTIONS = ["deal", "rentabilite", "execution", "sortie", "due_diligence", "marche_risques"] as const;
export type Section = (typeof SECTIONS)[number];
type SectionCarte = Exclude<Section, "deal">;
const CARTE: Record<SectionCarte, keyof MarchandSnapshotV1> = {
  rentabilite: "rentabiliteByDeal",
  execution: "executionByDeal",
  sortie: "sortieByDeal",
  due_diligence: "dueDiligenceByDeal",
  marche_risques: "marcheRisquesByDeal",
};

// ─────────────────────────────────────────────────────────────────────────────
// Types
// ─────────────────────────────────────────────────────────────────────────────

export type EntreeFile = {
  sections: Section[];
  /** Le deal a été supprimé dans ce navigateur : suppression LOGIQUE à envoyer (supprime_le). */
  suppression?: boolean;
  /** Horloge du navigateur, dernière modification locale (sert à départager un conflit, D3). */
  modifie_le: string;
  essais: number;
  prochain_essai?: number;
  erreur?: string;
  /** Refus non réessayable (droits, contrainte) : affiché, pas de boucle. Réessayé une fois à la session suivante. */
  definitive?: boolean;
};
export type FileDeals = Record<string, EntreeFile>;

export type EtatConnu = {
  id: string;
  revision: number;
  user_id?: string;
  /** Empreinte de chaque section telle que la base l'a confirmée la dernière fois (ancêtre commun de la fusion). */
  empreintes: Partial<Record<Section, string>>;
};
export type EtatsConnus = Record<string, EtatConnu>;

export type Conflit = {
  deal_id: string;
  titre: string;
  section: Section | "suppression";
  gardee: "locale" | "distante";
  valeur_ecartee: unknown;
  le: string;
  vu?: boolean;
};

export type Retire = { deal_id: string; titre: string; le: string; raison: string; local: unknown };

export type EtatSynchro = "sans_compte" | "a_jour" | "en_cours" | "en_attente" | "hors_ligne" | "erreur";
export type StatutSynchro = {
  etat: EtatSynchro;
  enAttente: number;
  erreurs: number;
  conflitsNonVus: number;
  derniereErreur: string | null;
  /** DEALS-BASE-3 (D5) : nombre de deals de l'ancienne clé nue proposés à l'import (absent ou 0 : rien à proposer). */
  importNu?: number;
};

/** DEALS-BASE-3 (D5) : repère d'import de la clé nue, par compte. */
export type RepereImportNu = {
  etat: "en_cours" | "fait" | "refuse";
  /** Empreinte du texte brut de la clé nue au moment de la décision (contenu différent → nouvelle proposition). */
  empreinte: string;
  ids: string[];
  le: string;
};
export type ResultatImportNu = {
  /** Deals ajoutés au cache de ce compte. */
  importes: number;
  /** Deals de la clé nue écartés (invalides, ou id déjà présent chez ce compte). */
  ignores: number;
  /** Vrai quand la base a confirmé TOUS les deals importés : la clé nue a alors été copiée puis retirée. */
  confirme: boolean;
  erreur?: string;
};

export type ErreurBase = { message: string; code?: string } | null;
export type ReponseBase<T> = PromiseLike<{ data: T | null; error: ErreurBase }>;
export interface RequeteLecture extends ReponseBase<LigneDealLue[]> {
  eq(colonne: string, valeur: unknown): RequeteLecture;
  /** DEALS-BASE-3 : tri et page (supabase-js les a toujours ; facultatifs ici pour les faux clients sans pagination). */
  order?(colonne: string, options?: { ascending?: boolean }): RequeteLecture;
  range?(debut: number, fin: number): RequeteLecture;
}
export interface RequeteMaj {
  eq(colonne: string, valeur: unknown): RequeteMaj;
  select(colonnes: string): ReponseBase<Array<{ id: string; revision: number }>>;
}
/** Ce que la synchronisation utilise du client Supabase (sous-ensemble de supabase-js, injecté). */
export type ClientDealsSync = {
  from(table: string): {
    select(colonnes: string): RequeteLecture;
    upsert(
      lignes: LigneDealAEcrire[],
      options: { onConflict: string; ignoreDuplicates: boolean },
    ): ReponseBase<unknown> & { select(colonnes: string): ReponseBase<LigneDealLue[]> };
    update(patch: Record<string, unknown>): RequeteMaj;
  };
};

export type StockageMinimal = {
  getItem(cle: string): string | null;
  setItem(cle: string, valeur: string): void;
  removeItem(cle: string): void;
};

export type DependancesSynchro = {
  client: ClientDealsSync;
  /** localStorage (ou faux) : les clés de la synchro y sont écrites avec le préfixe u:<id>: explicite. */
  stockage: StockageMinimal;
  /** Lecture du cache (readMarchandSnapshot), pour l'utilisateur COURANT. */
  lireCache(): MarchandSnapshotV1;
  /** Écriture du cache SANS repasser par la file (appliquerSnapshotMarchandDepuisBase). */
  appliquerCache(s: MarchandSnapshotV1): void;
  /** Id du compte courant (getCurrentUserId) : le cache n'est touché que s'il est celui de la session. */
  utilisateurCourant(): string | null;
  maintenant?: () => Date;
  enLigne?: () => boolean;
  programmer?: (fn: () => void, ms: number) => unknown;
  annulerProgramme?: (poignee: unknown) => void;
  notifier?: (s: StatutSynchro) => void;
  delaiRegroupementMs?: number;
};

export type RapportSession = {
  reprise: { aInserer: number; envoyes: number; dejaEnBase: number; plusRecentsIci: number; supprimesEnBase: number; erreurs: string[] } | null;
  lecture: { lignes: number; ajoutes: number; retires: number; conflits: number } | null;
  restant: number;
};

// ─────────────────────────────────────────────────────────────────────────────
// Fonctions pures
// ─────────────────────────────────────────────────────────────────────────────

/** JSON à clés triées : jsonb réordonne les clés, il faut une forme stable pour comparer local et base. */
export function jsonCanonique(v: unknown): string {
  if (v === undefined) return "null";
  if (v === null || typeof v !== "object") return JSON.stringify(v) ?? "null";
  if (Array.isArray(v)) return "[" + v.map((x) => (x === undefined ? "null" : jsonCanonique(x))).join(",") + "]";
  const o = v as Record<string, unknown>;
  const cles = Object.keys(o).filter((k) => o[k] !== undefined).sort();
  return "{" + cles.map((k) => JSON.stringify(k) + ":" + jsonCanonique(o[k])).join(",") + "}";
}

/** Empreinte courte (FNV-1a 32 bits + longueur) de la forme canonique. */
export function empreinte(v: unknown): string {
  const s = jsonCanonique(v);
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(36) + "." + s.length.toString(36);
}

/** Valeur de chaque section telle qu'elle part en base (marché / risques RÉSUMÉ, D7). */
export function valeursPourBase(snap: MarchandSnapshotV1, deal: MarchandDeal, userId: string): Record<Section, unknown> {
  const l = dealVersLigne(snap, deal, userId);
  return {
    deal: l.deal,
    rentabilite: l.rentabilite,
    execution: l.execution,
    sortie: l.sortie,
    due_diligence: l.due_diligence,
    marche_risques: l.marche_risques,
  };
}

function valeurLocaleComplete(snap: MarchandSnapshotV1, dealId: string, s: Section): unknown {
  if (s === "deal") return snap.deals.find((d) => d.id === dealId) ?? null;
  return (snap[CARTE[s]] as Record<string, unknown>)[dealId] ?? null;
}

function valeurLigne(l: LigneDealLue, s: Section): unknown {
  return (l as unknown as Record<string, unknown>)[s] ?? null;
}

function empreintesLigne(l: LigneDealLue): Partial<Record<Section, string>> {
  const e: Partial<Record<Section, string>> = {};
  for (const s of SECTIONS) e[s] = empreinte(valeurLigne(l, s));
  return e;
}

function cloner<T>(v: T): T {
  return JSON.parse(JSON.stringify(v)) as T;
}

/** Remplace, dans une COPIE déjà faite, la section d'un deal par la valeur venue de la base. */
function poserSection(snap: MarchandSnapshotV1, dealId: string, s: Section, valeur: unknown): void {
  if (s === "deal") {
    const d = { ...(valeur as MarchandDeal), id: dealId };
    const i = snap.deals.findIndex((x) => x.id === dealId);
    if (i === -1) snap.deals.push(d);
    else snap.deals[i] = d;
    return;
  }
  const carte = snap[CARTE[s]] as Record<string, unknown>;
  if (valeur === null || valeur === undefined) delete carte[dealId];
  else carte[dealId] = cloner(valeur);
}

function retirerDeal(snap: MarchandSnapshotV1, dealId: string): void {
  snap.deals = snap.deals.filter((d) => d.id !== dealId);
  for (const s of Object.keys(CARTE) as SectionCarte[]) delete (snap[CARTE[s]] as Record<string, unknown>)[dealId];
  if (snap.activeDealId === dealId) snap.activeDealId = snap.deals[0]?.id ?? null;
}

function copieLocaleDuDeal(snap: MarchandSnapshotV1, dealId: string): Record<string, unknown> {
  const o: Record<string, unknown> = {};
  for (const s of SECTIONS) o[s] = valeurLocaleComplete(snap, dealId, s);
  return cloner(o);
}

/** Différences entre deux snapshots : sections changées par deal, deals disparus. */
export function differences(
  avant: MarchandSnapshotV1,
  apres: MarchandSnapshotV1,
): { modifies: Record<string, Section[]>; supprimes: string[] } {
  const modifies: Record<string, Section[]> = {};
  const idsAvant = new Set(avant.deals.map((d) => d.id));
  const idsApres = new Set(apres.deals.map((d) => d.id));
  for (const d of apres.deals) {
    if (!idsAvant.has(d.id)) {
      modifies[d.id] = [...SECTIONS];
      continue;
    }
    const changees = SECTIONS.filter(
      (s) => JSON.stringify(valeurLocaleComplete(avant, d.id, s)) !== JSON.stringify(valeurLocaleComplete(apres, d.id, s)),
    );
    if (changees.length) modifies[d.id] = changees;
  }
  return { modifies, supprimes: [...idsAvant].filter((id) => !idsApres.has(id)) };
}

export type ResultatFusion = { aPousser: Section[]; conflits: Conflit[]; cacheModifie: boolean };

/**
 * Fusion section par section d'un deal local (dans `snap`, MODIFIÉ en place) avec sa ligne en base.
 * Ancêtre = empreintes confirmées (`etat`) ; sans ancêtre, toute différence compte comme « modifiée des deux côtés ».
 * D3 : modifiée des deux côtés → la plus récente gagne (heure locale de la modification contre maj_le de la base),
 * l'autre version est rendue dans `conflits` (rien n'est perdu).
 */
export function fusionnerDeal(
  snap: MarchandSnapshotV1,
  dealId: string,
  distante: LigneDealLue,
  etat: EtatConnu | undefined,
  modifieLocalLe: string | undefined,
  userId: string,
  maintenantIso: string,
): ResultatFusion {
  const res: ResultatFusion = { aPousser: [], conflits: [], cacheModifie: false };
  const deal = snap.deals.find((d) => d.id === dealId);
  if (!deal) return res;
  const locales = valeursPourBase(snap, deal, userId);
  const tLocal = Date.parse(modifieLocalLe ?? deal.updatedAt ?? "");
  const tDistant = Date.parse(distante.maj_le ?? "");
  const titre = deal.title;
  for (const s of SECTIONS) {
    const hL = empreinte(locales[s]);
    const hR = empreinte(valeurLigne(distante, s));
    if (hL === hR) continue;
    const hA = etat?.empreintes?.[s];
    const changeIci = hL !== hA;
    const changeLaBas = hR !== hA;
    if (changeIci && !changeLaBas) {
      res.aPousser.push(s);
    } else if (changeLaBas && !changeIci) {
      poserSection(snap, dealId, s, valeurLigne(distante, s));
      res.cacheModifie = true;
    } else {
      const localGagne = Number.isFinite(tLocal) && (!Number.isFinite(tDistant) || tLocal > tDistant);
      if (localGagne) {
        res.aPousser.push(s);
        res.conflits.push({ deal_id: dealId, titre, section: s, gardee: "locale", valeur_ecartee: cloner(valeurLigne(distante, s)), le: maintenantIso });
      } else {
        res.conflits.push({ deal_id: dealId, titre, section: s, gardee: "distante", valeur_ecartee: cloner(valeurLocaleComplete(snap, dealId, s)), le: maintenantIso });
        poserSection(snap, dealId, s, valeurLigne(distante, s));
        res.cacheModifie = true;
      }
    }
  }
  return res;
}

function estDefinitive(e: ErreurBase): boolean {
  return !!e && !!e.code && CODES_DEFINITIFS.has(e.code);
}

/**
 * DEALS-BASE-3 : lit TOUTES les lignes d'une requête, page par page (PostgREST plafonne chaque réponse à 1 000 lignes :
 * sans pagination, le 1 001e deal était silencieusement ignoré). `construire` refait la requête filtrée à chaque page ;
 * tri stable par id (clé primaire), page suivante à partir du nombre de lignes réellement reçues ; arrêt sur une page
 * incomplète. Une erreur sur n'importe quelle page = erreur de toute la lecture (jamais de résultat partiel).
 * Client sans order/range (anciens faux clients de test) : une seule lecture, comme avant.
 */
export async function lireParPages(
  construire: () => RequeteLecture,
  taille: number = TAILLE_PAGE_LECTURE,
): Promise<{ data: LigneDealLue[]; error: ErreurBase; pages: number }> {
  const premiere = construire();
  if (typeof premiere.order !== "function" || typeof premiere.range !== "function") {
    const { data, error } = await premiere;
    return { data: error ? [] : (data ?? []), error, pages: 1 };
  }
  const toutes: LigneDealLue[] = [];
  let debut = 0;
  for (let page = 0; page < MAX_PAGES_LECTURE; page++) {
    const q = page === 0 ? premiere : construire();
    const { data, error } = await q.order!("id", { ascending: true }).range!(debut, debut + taille - 1);
    if (error) return { data: [], error, pages: page + 1 };
    const lot = data ?? [];
    for (const l of lot) toutes.push(l);
    debut += lot.length;
    if (lot.length < taille) return { data: toutes, error: null, pages: page + 1 };
  }
  return { data: [], error: { message: `lecture interrompue après ${MAX_PAGES_LECTURE} pages` }, pages: MAX_PAGES_LECTURE };
}

/** DEALS-BASE-3 (D5) : deals exploitables de l'ancienne clé nue (id, titre et statut présents). */
function dealsValides(snap: MarchandSnapshotV1): MarchandDeal[] {
  return (Array.isArray(snap.deals) ? snap.deals : []).filter(
    (d) =>
      !!d && typeof d === "object" &&
      typeof d.id === "string" && d.id.trim() !== "" &&
      typeof d.title === "string" && d.title.trim() !== "" &&
      typeof d.status === "string",
  );
}

class ErreurEnvoi extends Error {
  definitive: boolean;
  constructor(message: string, definitive: boolean) {
    super(message);
    this.definitive = definitive;
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// Moteur
// ─────────────────────────────────────────────────────────────────────────────

export type SynchroDeals = ReturnType<typeof creerSynchroDeals>;

export function creerSynchroDeals(deps: DependancesSynchro) {
  const maintenant = deps.maintenant ?? (() => new Date());
  const enLigne = deps.enLigne ?? (() => true);
  const programmer = deps.programmer ?? ((fn: () => void, ms: number) => setTimeout(fn, ms));
  const annuler = deps.annulerProgramme ?? ((p: unknown) => clearTimeout(p as ReturnType<typeof setTimeout>));
  const delaiRegroupement = deps.delaiRegroupementMs ?? DELAI_REGROUPEMENT_MS;

  let uid: string | null = null;
  let enCours: Promise<void> | null = null;
  let minuteur: unknown = null;
  let derniereErreur: string | null = null;
  let envoiEnCours = false;
  /** DEALS-BASE-3 (D5) : proposition d'import de la clé nue, calculée à l'ouverture de session (pas à chaque statut). */
  let propositionNu: { n: number; empreinte: string } | null = null;
  let propositionNuMasquee = false;

  const cle = (u: string, base: string) => `u:${u}:${base}`;
  function lire<T>(u: string, base: string, defaut: T): T {
    try {
      const brut = deps.stockage.getItem(cle(u, base));
      return brut ? (JSON.parse(brut) as T) : defaut;
    } catch {
      return defaut;
    }
  }
  function ecrire(u: string, base: string, v: unknown): boolean {
    try {
      deps.stockage.setItem(cle(u, base), JSON.stringify(v));
      return true;
    } catch {
      return false;
    }
  }
  const lireFile = (u: string) => lire<FileDeals>(u, CLE_FILE, {});
  const ecrireFile = (u: string, f: FileDeals) => {
    // Une file vide est ÉCRITE vide (jamais supprimée) : rien ne disparaît sans trace.
    ecrire(u, CLE_FILE, f);
  };
  const lireEtats = (u: string) => lire<EtatsConnus>(u, CLE_ETAT, {});
  const ecrireEtats = (u: string, e: EtatsConnus) => ecrire(u, CLE_ETAT, e);
  const nowIso = () => maintenant().toISOString();

  function ajouterConflits(u: string, cs: Conflit[]): void {
    if (!cs.length) return;
    const liste = lire<Conflit[]>(u, CLE_CONFLITS, []);
    ecrire(u, CLE_CONFLITS, [...liste, ...cs].slice(-MAX_CONFLITS));
  }
  function ajouterRetire(u: string, r: Retire): void {
    const liste = lire<Retire[]>(u, CLE_RETIRES, []);
    ecrire(u, CLE_RETIRES, [...liste, r].slice(-MAX_RETIRES));
  }

  function cacheDe(u: string): MarchandSnapshotV1 | null {
    return deps.utilisateurCourant() === u ? deps.lireCache() : null;
  }

  function statut(): StatutSynchro {
    if (!uid) return { etat: "sans_compte", enAttente: 0, erreurs: 0, conflitsNonVus: 0, derniereErreur: null };
    const f = lireFile(uid);
    const entrees = Object.values(f);
    const erreurs = entrees.filter((e) => e.definitive).length;
    const enAttente = entrees.length - erreurs;
    const conflitsNonVus = lire<Conflit[]>(uid, CLE_CONFLITS, []).filter((c) => !c.vu).length;
    let etat: EtatSynchro = "a_jour";
    if (!enLigne()) etat = "hors_ligne";
    else if (envoiEnCours && enAttente > 0) etat = "en_cours";
    else if (enAttente > 0) etat = "en_attente";
    else if (erreurs > 0) etat = "erreur";
    const importNu = propositionNu && !propositionNuMasquee ? propositionNu.n : 0;
    return { etat, enAttente, erreurs, conflitsNonVus, derniereErreur, ...(importNu > 0 ? { importNu } : {}) };
  }
  const notifier = () => deps.notifier?.(statut());

  function planifierEnvoi(ms: number): void {
    if (minuteur !== null) annuler(minuteur);
    minuteur = programmer(() => {
      minuteur = null;
      void vider();
    }, ms);
  }

  /** Appelée après CHAQUE écriture locale du snapshot (observateur du store). Synchrone et sans réseau. */
  function noterEcriture(avant: MarchandSnapshotV1, apres: MarchandSnapshotV1): void {
    const u = deps.utilisateurCourant();
    if (!u) return;
    const { modifies, supprimes } = differences(avant, apres);
    if (!Object.keys(modifies).length && !supprimes.length) return;
    const f = lireFile(u);
    const t = nowIso();
    for (const [id, sections] of Object.entries(modifies)) {
      const e = f[id];
      if (!e || e.suppression) f[id] = { sections: e?.suppression ? [...SECTIONS] : sections, modifie_le: t, essais: 0 };
      else f[id] = { ...e, sections: SECTIONS.filter((s) => e.sections.includes(s) || sections.includes(s)), modifie_le: t, essais: 0, definitive: false, prochain_essai: undefined };
    }
    for (const id of supprimes) f[id] = { sections: [], suppression: true, modifie_le: t, essais: 0 };
    ecrireFile(u, f);
    notifier();
    if (u === uid) planifierEnvoi(delaiRegroupement);
  }

  function echec(u: string, id: string, message: string, definitive: boolean): void {
    const f = lireFile(u);
    const e = f[id];
    if (!e) return;
    const essais = e.essais + 1;
    f[id] = {
      ...e,
      essais,
      erreur: message,
      definitive,
      prochain_essai: definitive ? undefined : maintenant().getTime() + Math.min(DELAI_ESSAI_BASE_MS * 2 ** (essais - 1), DELAI_ESSAI_MAX_MS),
    };
    ecrireFile(u, f);
    derniereErreur = message;
  }

  /** Après un envoi réussi : retire de l'entrée les sections envoyées qui n'ont pas changé depuis. */
  function finaliser(u: string, id: string, envoyees: Partial<Record<Section, string>>): void {
    const f = lireFile(u);
    const e = f[id];
    if (!e || e.suppression) return;
    const snap = cacheDe(u);
    const deal = snap?.deals.find((d) => d.id === id);
    const vals = snap && deal ? valeursPourBase(snap, deal, u) : null;
    const restantes = e.sections.filter((s) => !(s in envoyees) || !vals || empreinte(vals[s]) !== envoyees[s]);
    if (!restantes.length) delete f[id];
    else f[id] = { ...e, sections: restantes, essais: 0, erreur: undefined, prochain_essai: undefined };
    ecrireFile(u, f);
  }

  async function lireLigne(filtres: Array<[string, unknown]>): Promise<LigneDealLue | null> {
    let q = deps.client.from(TABLE_MARCHAND_DEALS).select(COLONNES_LUES);
    for (const [c, v] of filtres) q = q.eq(c, v);
    const { data, error } = await q;
    if (error) throw new ErreurEnvoi(error.message, estDefinitive(error));
    return data?.[0] ?? null;
  }

  /** Le deal a été supprimé en base (ailleurs) : il quitte le cache, sa version locale est COPIÉE dans « retires ». */
  function appliquerSuppressionDistante(u: string, id: string, raison: string): void {
    const snap = cacheDe(u);
    if (snap && snap.deals.some((d) => d.id === id)) {
      const copie = cloner(snap);
      ajouterRetire(u, { deal_id: id, titre: snap.deals.find((d) => d.id === id)?.title ?? id, le: nowIso(), raison, local: copieLocaleDuDeal(snap, id) });
      retirerDeal(copie, id);
      deps.appliquerCache(copie);
    }
    const f = lireFile(u);
    delete f[id];
    ecrireFile(u, f);
    const etats = lireEtats(u);
    delete etats[id];
    ecrireEtats(u, etats);
  }

  /** Fusionne la ligne distante dans le cache et met à jour l'état connu et la file. */
  function integrerLigne(u: string, id: string, distante: LigneDealLue): ResultatFusion | null {
    const snap0 = cacheDe(u);
    if (!snap0) return null;
    const snap = cloner(snap0);
    const f = lireFile(u);
    const etats = lireEtats(u);
    const e = f[id];
    const r = fusionnerDeal(snap, id, distante, etats[id], e?.modifie_le, u, nowIso());
    if (r.cacheModifie) deps.appliquerCache(snap);
    ajouterConflits(u, r.conflits);
    etats[id] = { id: distante.id, revision: distante.revision, user_id: distante.user_id, empreintes: empreintesLigne(distante) };
    ecrireEtats(u, etats);
    if (r.aPousser.length) f[id] = { ...(e ?? { essais: 0 }), sections: r.aPousser, suppression: undefined, modifie_le: e?.modifie_le ?? nowIso(), essais: e?.essais ?? 0 };
    else delete f[id];
    ecrireFile(u, f);
    return r;
  }

  async function envoyerSuppression(u: string, id: string): Promise<void> {
    for (let tour = 0; tour < 3; tour++) {
      const etats = lireEtats(u);
      let cible = etats[id];
      if (!cible) {
        const l = await lireLigne([["user_id", u], ["client_deal_id", id]]);
        if (!l || l.supprime_le) return retirerEntree(u, id);
        cible = { id: l.id, revision: l.revision, user_id: l.user_id, empreintes: empreintesLigne(l) };
      }
      const { data, error } = await deps.client
        .from(TABLE_MARCHAND_DEALS)
        .update({ supprime_le: nowIso() })
        .eq("id", cible.id)
        .eq("revision", cible.revision)
        .select("id,revision");
      if (error) throw new ErreurEnvoi(error.message, estDefinitive(error));
      if (data && data.length === 1) {
        const et = lireEtats(u);
        delete et[id];
        ecrireEtats(u, et);
        return retirerEntree(u, id);
      }
      const l = await lireLigne([["id", cible.id]]);
      if (!l || l.supprime_le) {
        const et = lireEtats(u);
        delete et[id];
        ecrireEtats(u, et);
        return retirerEntree(u, id);
      }
      if (l.revision === cible.revision) throw new ErreurEnvoi("suppression refusée par la base (droits : lecture seule ?)", true);
      // Modifiée ailleurs entre-temps : la suppression d'ici est appliquée (suppression LOGIQUE, restaurable),
      // la version distante est gardée dans « conflits ».
      ajouterConflits(u, [{ deal_id: id, titre: (l.deal as MarchandDeal)?.title ?? id, section: "suppression", gardee: "locale", valeur_ecartee: cloner(l), le: nowIso() }]);
      etats[id] = { id: l.id, revision: l.revision, user_id: l.user_id, empreintes: empreintesLigne(l) };
      ecrireEtats(u, etats);
    }
    throw new ErreurEnvoi("suppression : révision changée trois fois de suite", false);
  }

  function retirerEntree(u: string, id: string): void {
    const f = lireFile(u);
    delete f[id];
    ecrireFile(u, f);
  }

  async function envoyerModifications(u: string, id: string): Promise<void> {
    for (let tour = 0; tour < 3; tour++) {
      const snap = cacheDe(u);
      if (!snap) throw new ErreurEnvoi("session changée pendant l'envoi", false);
      const deal = snap.deals.find((d) => d.id === id);
      const e = lireFile(u)[id];
      if (!e) return;
      if (!deal) return retirerEntree(u, id);
      const etat = lireEtats(u)[id];
      const ligne = dealVersLigne(snap, deal, u);
      const vals = valeursPourBase(snap, deal, u);

      if (!etat) {
        // Deal inconnu de la base : INSERT … ON CONFLICT DO NOTHING (jamais de doublon, n'écrase rien).
        const { data, error } = await deps.client
          .from(TABLE_MARCHAND_DEALS)
          .upsert([ligne], { onConflict: "user_id,client_deal_id", ignoreDuplicates: true })
          .select(COLONNES_LUES);
        if (error) throw new ErreurEnvoi(error.message, estDefinitive(error));
        const inseree = data?.[0];
        if (inseree) {
          const etats = lireEtats(u);
          etats[id] = { id: inseree.id, revision: inseree.revision, user_id: inseree.user_id, empreintes: empreintesLigne(inseree) };
          ecrireEtats(u, etats);
          const envoyees: Partial<Record<Section, string>> = {};
          for (const s of SECTIONS) envoyees[s] = empreinte(vals[s]);
          return finaliser(u, id, envoyees);
        }
        // Déjà en base (réponse perdue, autre onglet…) : on relit et on fusionne.
        const l = await lireLigne([["user_id", u], ["client_deal_id", id]]);
        if (!l) throw new ErreurEnvoi("insertion sans effet et ligne introuvable", false);
        if (l.supprime_le) return appliquerSuppressionDistante(u, id, "supprimé en base (autre poste)");
        const r = integrerLigne(u, id, l);
        if (!r || !r.aPousser.length) return;
        continue;
      }

      const sections = e.sections;
      if (!sections.length) return retirerEntree(u, id);
      const patch: Record<string, unknown> = {};
      const envoyees: Partial<Record<Section, string>> = {};
      for (const s of sections) {
        patch[s] = (ligne as unknown as Record<string, unknown>)[s];
        envoyees[s] = empreinte(vals[s]);
      }
      if (sections.includes("deal")) patch.maj_client_le = ligne.maj_client_le;
      const { data, error } = await deps.client
        .from(TABLE_MARCHAND_DEALS)
        .update(patch)
        .eq("id", etat.id)
        .eq("revision", etat.revision)
        .select("id,revision");
      if (error) throw new ErreurEnvoi(error.message, estDefinitive(error));
      if (data && data.length === 1) {
        const etats = lireEtats(u);
        const et = etats[id] ?? etat;
        etats[id] = { ...et, revision: data[0].revision, empreintes: { ...et.empreintes, ...envoyees } };
        ecrireEtats(u, etats);
        return finaliser(u, id, envoyees);
      }
      // 0 ligne : révision changée, droits insuffisants, ou ligne disparue.
      const l = await lireLigne([["id", etat.id]]);
      if (!l) {
        if (etat.user_id && etat.user_id !== u) throw new ErreurEnvoi("deal partagé plus accessible", true);
        const etats = lireEtats(u);
        delete etats[id];
        ecrireEtats(u, etats);
        const f = lireFile(u);
        if (f[id]) f[id] = { ...f[id], sections: [...SECTIONS] };
        ecrireFile(u, f);
        continue; // ré-insertion (table recréée)
      }
      if (l.supprime_le) return appliquerSuppressionDistante(u, id, "supprimé en base (autre poste)");
      if (l.revision === etat.revision) throw new ErreurEnvoi("modification refusée par la base (lecture seule pour ce compte)", true);
      const r = integrerLigne(u, id, l);
      if (!r || !r.aPousser.length) return;
    }
    throw new ErreurEnvoi("révision changée trois fois de suite", false);
  }

  /** Vide la file (un seul envoi à la fois). `force` ignore le recul entre essais (déconnexion). */
  function vider(options: { force?: boolean } = {}): Promise<void> {
    if (enCours) return enCours.then(() => (options.force ? viderMaintenant(true) : undefined));
    return viderMaintenant(!!options.force);
  }
  function viderMaintenant(force: boolean): Promise<void> {
    let p: Promise<void> | null = null;
    p = (async () => {
      await null; // corps toujours asynchrone : « enCours » est posé avant le « finally » qui le remet à null
      try {
        await passeEnvoi(force);
      } finally {
        envoiEnCours = false;
        if (enCours === p) enCours = null;
        notifier();
      }
    })();
    enCours = p;
    return p;
  }

  async function passeEnvoi(force: boolean): Promise<void> {
    const u = uid;
    if (!u || !enLigne()) return;
    envoiEnCours = true;
    notifier();
    const ids = Object.keys(lireFile(u));
    for (const id of ids) {
      if (uid !== u) return;
      const e = lireFile(u)[id];
      if (!e || e.definitive) continue;
      if (!force && e.prochain_essai && e.prochain_essai > maintenant().getTime()) continue;
      try {
        if (e.suppression) await envoyerSuppression(u, id);
        else await envoyerModifications(u, id);
      } catch (ex) {
        const definitive = ex instanceof ErreurEnvoi ? ex.definitive : false;
        echec(u, id, ex instanceof Error ? ex.message : String(ex), definitive);
      }
    }
    const reste = Object.values(lireFile(u)).filter((x) => !x.definitive);
    if (!reste.length) derniereErreur = null;
    else if (uid === u) {
      const prochain = Math.min(...reste.map((x) => x.prochain_essai ?? 0));
      planifierEnvoi(Math.max(delaiRegroupement, prochain - maintenant().getTime()));
    }
  }

  /** Lecture de la base et fusion dans le cache (ouverture de session, retour en ligne, focus). */
  async function rafraichir(): Promise<RapportSession["lecture"]> {
    const u = uid;
    if (!u || !enLigne()) return null;
    // DEALS-BASE-3 : par pages (au-delà de 1 000 lignes, PostgREST tronquerait la réponse).
    const { data, error } = await lireParPages(() => deps.client.from(TABLE_MARCHAND_DEALS).select(COLONNES_LUES));
    if (error) {
      derniereErreur = error.message;
      notifier();
      return null;
    }
    if (uid !== u) return null;
    const snap0 = cacheDe(u);
    if (!snap0) return null;
    // Une ligne par client_deal_id ; en cas d'homonymie (deal d'un membre de l'organisation), la sienne d'abord.
    const parId = new Map<string, LigneDealLue>();
    for (const l of data ?? []) {
      const deja = parId.get(l.client_deal_id);
      if (!deja || (deja.user_id !== u && l.user_id === u)) parId.set(l.client_deal_id, l);
    }
    const rapport = { lignes: (data ?? []).length, ajoutes: 0, retires: 0, conflits: 0 };
    // DEALS-BASE-3 : traitement EN MÉMOIRE, une seule lecture et une seule écriture du cache, de la file et de l'état
    // connu pour toute la lecture (avant : relus et réécrits à chaque ligne, coût quadratique — plus d'une minute pour
    // 2 500 deals). Même logique ligne par ligne qu'avant ; aucune attente dans la boucle, donc aucun entrelacement.
    const snap = cloner(snap0);
    const f = lireFile(u);
    const etats = lireEtats(u);
    const conflitsLus: Conflit[] = [];
    const retiresLus: Retire[] = [];
    let cacheChange = false;
    let fileChange = false;
    let etatsChange = false;
    const t = nowIso();
    for (const [id, l] of parId) {
      const local = snap.deals.some((d) => d.id === id);
      if (l.supprime_le) {
        if (local || f[id] || etats[id]) {
          if (local) {
            rapport.retires += 1;
            retiresLus.push({ deal_id: id, titre: snap.deals.find((d) => d.id === id)?.title ?? id, le: t, raison: "supprimé en base (autre poste)", local: copieLocaleDuDeal(snap, id) });
            retirerDeal(snap, id);
            cacheChange = true;
          }
          if (f[id]) { delete f[id]; fileChange = true; }
          if (etats[id]) { delete etats[id]; etatsChange = true; }
        }
        continue;
      }
      if (!local) {
        if (f[id]?.suppression) continue; // suppression d'ici pas encore envoyée
        for (const s of SECTIONS) {
          const v = valeurLigne(l, s);
          if (s === "deal" || v !== null) poserSection(snap, id, s, v);
        }
        cacheChange = true;
        etats[id] = { id: l.id, revision: l.revision, user_id: l.user_id, empreintes: empreintesLigne(l) };
        etatsChange = true;
        rapport.ajoutes += 1;
        continue;
      }
      // Rien de neuf : même révision qu'à la dernière confirmation, rien en attente, et le cache est bien celui que la
      // base a confirmé (une écriture faite sans observateur serait vue ici) → pas de fusion à faire.
      const connu = etats[id];
      if (connu && connu.revision === l.revision && connu.id === l.id && !f[id]) {
        const d = snap.deals.find((x) => x.id === id);
        const vals = d ? valeursPourBase(snap, d, u) : null;
        if (vals && SECTIONS.every((sec) => empreinte(vals[sec]) === connu.empreintes[sec])) continue;
      }
      // Fusion (comme integrerLigne, en mémoire).
      const e = f[id];
      const r = fusionnerDeal(snap, id, l, etats[id], e?.modifie_le, u, t);
      if (r.cacheModifie) cacheChange = true;
      for (const c of r.conflits) conflitsLus.push(c);
      rapport.conflits += r.conflits.length;
      etats[id] = { id: l.id, revision: l.revision, user_id: l.user_id, empreintes: empreintesLigne(l) };
      etatsChange = true;
      if (r.aPousser.length) f[id] = { ...(e ?? { essais: 0 }), sections: r.aPousser, suppression: undefined, modifie_le: e?.modifie_le ?? t, essais: e?.essais ?? 0 };
      else delete f[id];
      fileChange = true;
    }
    // Ordre d'avant : copies (« retires ») avant de retirer du cache ; cache ; état connu ; file ; conflits.
    for (const r of retiresLus) ajouterRetire(u, r);
    if (cacheChange) deps.appliquerCache(snap);
    if (etatsChange) ecrireEtats(u, etats);
    if (fileChange) ecrireFile(u, f);
    ajouterConflits(u, conflitsLus);
    // Deals locaux jamais vus en base : à envoyer (la reprise les a normalement déjà insérés).
    const cacheApres = cacheDe(u);
    if (cacheApres) {
      const f = lireFile(u);
      const etats = lireEtats(u);
      let change = false;
      for (const d of cacheApres.deals) {
        if (!parId.has(d.id) && !etats[d.id] && !f[d.id]) {
          f[d.id] = { sections: [...SECTIONS], modifie_le: d.updatedAt || nowIso(), essais: 0 };
          change = true;
        }
      }
      if (change) ecrireFile(u, f);
    }
    notifier();
    return rapport;
  }

  /** Reprise : envoie les deals du navigateur absents de la base (INSERT … DO NOTHING, par lots). Ne touche pas au cache. */
  async function reprise(u: string): Promise<RapportSession["reprise"]> {
    if (!enLigne()) return null;
    // DEALS-BASE-3 : par pages (au-delà de 1 000 lignes, la reprise aurait cru absents — donc réinséré en DO NOTHING —
    // les deals au-delà de la 1 000e ligne, et n'aurait pas vu leur suppression en base).
    const { data, error } = await lireParPages(() =>
      deps.client.from(TABLE_MARCHAND_DEALS).select("client_deal_id,maj_client_le,supprime_le").eq("user_id", u),
    );
    if (error) return { aInserer: 0, envoyes: 0, dejaEnBase: 0, plusRecentsIci: 0, supprimesEnBase: 0, erreurs: [error.message] };
    const cache = cacheDe(u);
    if (!cache) return null;
    // Les deals d'autrui partagés par une organisation (déjà vus en base sous un autre propriétaire) ne sont jamais
    // repris au nom de ce compte : ce serait une copie, donc un doublon.
    const etats = lireEtats(u);
    const local = { ...cache, deals: cache.deals.filter((d) => !etats[d.id]?.user_id || etats[d.id].user_id === u) };
    const plan = planReprise(local, data ?? [], u);
    const res = await envoyerReprise(deps.client, plan.aInserer);
    const rapport = {
      aInserer: plan.aInserer.length,
      envoyes: res.lignesEnvoyees,
      dejaEnBase: plan.dejaEnBase.length,
      plusRecentsIci: plan.plusRecentsIci.length,
      supprimesEnBase: plan.supprimesEnBase.length,
      erreurs: res.erreurs,
    };
    if (!res.erreurs.length) ecrire(u, CLE_REPRISE, { faite_le: nowIso(), n: res.lignesEnvoyees, ...rapport });
    return rapport;
  }

  /** Copie de sécurité du snapshot avant la toute première reprise (gardée 90 jours après une reprise réussie). */
  function sauvegarde(u: string): void {
    const s = lire<{ copie_le?: string } | null>(u, CLE_SAUVEGARDE, null);
    if (s?.copie_le) {
      const age = maintenant().getTime() - Date.parse(s.copie_le);
      const repriseFaite = lire<{ faite_le?: string } | null>(u, CLE_REPRISE, null)?.faite_le;
      if (repriseFaite && age > GARDE_SAUVEGARDE_JOURS * 86_400_000 && !Object.keys(lireFile(u)).length) {
        try { deps.stockage.removeItem(cle(u, CLE_SAUVEGARDE)); } catch { /* rien */ }
      }
      return;
    }
    const brut = deps.stockage.getItem(cle(u, CLE_SNAPSHOT));
    if (brut) ecrire(u, CLE_SAUVEGARDE, { copie_le: nowIso(), snapshot: brut });
  }

  /** Ouverture de session (connexion, rechargement) : sauvegarde, reprise, lecture, envoi de la file. */
  async function demarrerSession(u: string): Promise<RapportSession> {
    uid = u;
    // Les refus « définitifs » d'une session précédente sont retentés une fois.
    const f = lireFile(u);
    let change = false;
    for (const e of Object.values(f)) if (e.definitive || e.prochain_essai) { e.definitive = false; e.prochain_essai = undefined; e.essais = 0; change = true; }
    if (change) ecrireFile(u, f);
    notifier();
    const rapport: RapportSession = { reprise: null, lecture: null, restant: 0 };
    try {
      sauvegarde(u);
      rapport.reprise = await reprise(u);
      if (uid !== u) return rapport;
      rapport.lecture = await rafraichir();
      await vider();
      // DEALS-BASE-3 (D5) : import de la clé nue resté à confirmer, puis proposition (jamais d'import automatique).
      if (uid === u && lire<RepereImportNu | null>(u, CLE_IMPORT_NU, null)?.etat === "en_cours") await finaliserImportNu(u);
    } catch (ex) {
      derniereErreur = ex instanceof Error ? ex.message : String(ex);
    }
    if (uid === u) {
      propositionNuMasquee = false;
      propositionNu = calculerPropositionNu(u);
    }
    rapport.restant = Object.keys(lireFile(u)).length;
    notifier();
    return rapport;
  }

  /** Avant signOut() : envoie la file (délai maximum), renvoie le nombre d'entrées encore en attente. */
  async function viderAvantDeconnexion(delaiMs = 5000): Promise<{ restant: number }> {
    const u = uid;
    if (!u) return { restant: 0 };
    let poignee: unknown = null;
    const delai = new Promise<void>((r) => { poignee = programmer(r, delaiMs); });
    await Promise.race([vider({ force: true }), delai]);
    if (poignee !== null) annuler(poignee);
    return { restant: Object.keys(lireFile(u)).length };
  }

  /** Déconnexion : arrête les envois. La file et le cache RESTENT dans le navigateur (repris à la connexion). */
  function arreter(): void {
    uid = null;
    propositionNu = null;
    if (minuteur !== null) annuler(minuteur);
    minuteur = null;
    notifier();
  }

  /** Protection contre une purge du localStorage (purgeCurrentUserStorage) : clé de base → à épargner ? */
  function cleProtegee(base: string, u: string | null = deps.utilisateurCourant()): boolean {
    if (!u) return false;
    if (base === CLE_CONFLITS || base === CLE_RETIRES || base === CLE_SAUVEGARDE || base === CLE_COPIE_NU) return true;
    if (base === CLE_SNAPSHOT || base === CLE_FILE) return Object.keys(lireFile(u)).length > 0;
    return false;
  }

  // ───────────────────────────────────────────────────────────────────────────
  // DEALS-BASE-3 (D5) : ancienne clé NUE « mimmoza.marchand.snapshot.v1 » (écrite sans compte)
  // ───────────────────────────────────────────────────────────────────────────

  function lireNu(): { brut: string; empreinte: string; snap: MarchandSnapshotV1 } | null {
    let brut: string | null = null;
    try {
      brut = deps.stockage.getItem(CLE_SNAPSHOT);
    } catch {
      return null;
    }
    if (!brut) return null;
    try {
      const o = JSON.parse(brut) as Partial<MarchandSnapshotV1> | null;
      if (!o || typeof o !== "object" || !Array.isArray(o.deals)) return null;
      const carte = (v: unknown) => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, never>) : {});
      const snap: MarchandSnapshotV1 = {
        version: 1,
        updatedAt: typeof o.updatedAt === "string" ? o.updatedAt : "",
        activeDealId: null,
        deals: o.deals as MarchandDeal[],
        rentabiliteByDeal: carte(o.rentabiliteByDeal),
        executionByDeal: carte(o.executionByDeal),
        sortieByDeal: carte(o.sortieByDeal),
        dueDiligenceByDeal: carte(o.dueDiligenceByDeal),
        marcheRisquesByDeal: carte(o.marcheRisquesByDeal),
      };
      return { brut, empreinte: empreinte(brut), snap };
    } catch {
      return null; // illisible : rien à proposer, rien n'est touché
    }
  }

  /** Deals de la clé nue absents du cache de ce compte (ceux qu'un import ajouterait). */
  function candidatsNu(u: string, nu: { snap: MarchandSnapshotV1 }): MarchandDeal[] | null {
    const cache = cacheDe(u);
    if (!cache) return null;
    const presents = new Set(cache.deals.map((d) => d.id));
    const vus = new Set<string>();
    return dealsValides(nu.snap).filter((d) => !presents.has(d.id) && !vus.has(d.id) && (vus.add(d.id), true));
  }

  function calculerPropositionNu(u: string): { n: number; empreinte: string } | null {
    const nu = lireNu();
    if (!nu) return null;
    const repere = lire<RepereImportNu | null>(u, CLE_IMPORT_NU, null);
    // Déjà importé, en cours de confirmation, ou refusé (« ne plus proposer ») pour CE contenu : pas de proposition.
    if (repere && (repere.etat === "en_cours" || repere.empreinte === nu.empreinte)) return null;
    // Pris en charge par un AUTRE compte de ce navigateur (import en cours) : pas de double import.
    const pris = lireRepereNavigateur();
    if (pris && pris.par !== u && pris.empreinte === nu.empreinte) return null;
    const c = candidatsNu(u, nu);
    return c && c.length ? { n: c.length, empreinte: nu.empreinte } : null;
  }

  function lireRepereNavigateur(): { par: string; empreinte: string; le: string } | null {
    try {
      const brut = deps.stockage.getItem(CLE_IMPORT_NU_NAVIGATEUR);
      return brut ? (JSON.parse(brut) as { par: string; empreinte: string; le: string }) : null;
    } catch {
      return null;
    }
  }

  /** Proposition courante (null : rien à proposer). */
  function propositionImportNu(): { n: number } | null {
    return propositionNu && !propositionNuMasquee ? { n: propositionNu.n } : null;
  }

  /** « Plus tard » : masque la proposition pour cette session seulement (elle revient à la prochaine connexion). */
  function masquerImportNu(): void {
    propositionNuMasquee = true;
    notifier();
  }

  /** « Ne plus proposer » : repère « refuse » pour CE contenu de la clé nue. La clé nue n'est pas touchée. */
  function refuserImportNu(): void {
    const u = uid;
    const nu = lireNu();
    if (!u || !nu) return;
    ecrire(u, CLE_IMPORT_NU, { etat: "refuse", empreinte: nu.empreinte, ids: [], le: nowIso() } satisfies RepereImportNu);
    propositionNu = null;
    notifier();
  }

  /**
   * Import, DEMANDÉ par l'utilisateur, des deals de la clé nue dans le cache de ce compte, puis en base
   * (INSERT … ON CONFLICT DO NOTHING). La clé nue n'est retirée qu'après confirmation de la base (finaliserImportNu).
   */
  async function importerNu(): Promise<ResultatImportNu> {
    const u = uid;
    const res: ResultatImportNu = { importes: 0, ignores: 0, confirme: false };
    if (!u) return { ...res, erreur: "aucun compte connecté" };
    if (!enLigne()) return { ...res, erreur: "hors ligne : réessayez une fois la connexion revenue" };
    const repere = lire<RepereImportNu | null>(u, CLE_IMPORT_NU, null);
    if (repere?.etat === "en_cours") {
      const confirme = await finaliserImportNu(u);
      return { ...res, confirme, erreur: confirme ? undefined : "import précédent pas encore confirmé par la base" };
    }
    const nu = lireNu();
    const cache = cacheDe(u);
    if (!nu || !cache) return { ...res, erreur: "aucun deal à importer" };
    if (repere?.etat === "fait" && repere.empreinte === nu.empreinte) return { ...res, confirme: true };
    const candidats = candidatsNu(u, nu) ?? [];
    res.ignores = nu.snap.deals.length - candidats.length;
    if (!candidats.length) return { ...res, erreur: "aucun deal à importer" };

    // 1. Repères AVANT toute écriture : un nouvel essai (rechargement, autre onglet) ne refera pas l'import.
    const ids = candidats.map((d) => d.id);
    ecrire(u, CLE_IMPORT_NU, { etat: "en_cours", empreinte: nu.empreinte, ids, le: nowIso() } satisfies RepereImportNu);
    try {
      deps.stockage.setItem(CLE_IMPORT_NU_NAVIGATEUR, JSON.stringify({ par: u, empreinte: nu.empreinte, le: nowIso() }));
    } catch {
      /* quota : sans effet sur l'import */
    }
    // 2. Cache : deals et sections COMPLETS (le marché / risques complet reste dans ce navigateur, D7).
    const copie = cloner(cache);
    for (const d of candidats) {
      poserSection(copie, d.id, "deal", d);
      for (const s of Object.keys(CARTE) as SectionCarte[]) {
        const v = (nu.snap[CARTE[s]] as Record<string, unknown>)[d.id];
        if (v && typeof v === "object") poserSection(copie, d.id, s, v);
      }
    }
    deps.appliquerCache(copie);
    const apres = cacheDe(u);
    const ajoutes = apres ? candidats.filter((d) => apres.deals.some((x) => x.id === d.id)) : [];
    res.importes = ajoutes.length;
    res.ignores += candidats.length - ajoutes.length;
    if (ajoutes.length !== candidats.length) {
      ecrire(u, CLE_IMPORT_NU, { etat: "en_cours", empreinte: nu.empreinte, ids: ajoutes.map((d) => d.id), le: nowIso() } satisfies RepereImportNu);
    }
    propositionNu = null;
    notifier();
    // 3. Base : INSERT … ON CONFLICT DO NOTHING (rejouable, n'écrase rien). En cas d'échec, rafraichir() les mettra en
    //    file (deals locaux jamais vus en base) et la confirmation sera retentée à la prochaine ouverture de session.
    if (apres && ajoutes.length) {
      const envoi = await envoyerReprise(deps.client, ajoutes.map((d) => dealVersLigne(apres, apres.deals.find((x) => x.id === d.id)!, u)));
      if (envoi.erreurs.length) res.erreur = envoi.erreurs[0];
    }
    try {
      await rafraichir();
      res.confirme = await finaliserImportNu(u);
    } catch (ex) {
      res.erreur = res.erreur ?? (ex instanceof Error ? ex.message : String(ex));
    }
    notifier();
    return res;
  }

  /**
   * Confirmation : chaque deal importé est en base (supprimé compris), ou a été supprimé ici avant d'y arriver.
   * Alors SEULEMENT : copie du texte brut de la clé nue dans u:<id>:…nu-importe, puis retrait de la clé nue (si elle
   * n'a pas changé entre-temps), repère « fait ». Sinon rien n'est retiré.
   */
  async function finaliserImportNu(u: string): Promise<boolean> {
    const repere = lire<RepereImportNu | null>(u, CLE_IMPORT_NU, null);
    if (!repere || repere.etat !== "en_cours" || !enLigne()) return repere?.etat === "fait";
    const { data, error } = await lireParPages(() =>
      deps.client.from(TABLE_MARCHAND_DEALS).select("client_deal_id").eq("user_id", u),
    );
    if (error) return false;
    const enBase = new Set(data.map((l) => l.client_deal_id));
    const cache = cacheDe(u);
    const file = lireFile(u);
    const resolu = (id: string) => enBase.has(id) || (!!cache && !cache.deals.some((d) => d.id === id) && !file[id]);
    if (!repere.ids.every(resolu)) return false;
    const nu = lireNu();
    if (nu && nu.empreinte === repere.empreinte) {
      const copie = { copie_le: nowIso(), snapshot: nu.brut };
      if (!ecrire(u, CLE_COPIE_NU, copie) || deps.stockage.getItem(cle(u, CLE_COPIE_NU)) !== JSON.stringify(copie)) return false;
      try {
        deps.stockage.removeItem(CLE_SNAPSHOT);
      } catch {
        return false;
      }
    }
    try {
      deps.stockage.removeItem(CLE_IMPORT_NU_NAVIGATEUR);
    } catch {
      /* rien */
    }
    ecrire(u, CLE_IMPORT_NU, { ...repere, etat: "fait", le: nowIso() } satisfies RepereImportNu);
    return true;
  }

  function marquerConflitsVus(): void {
    if (!uid) return;
    const liste = lire<Conflit[]>(uid, CLE_CONFLITS, []).map((c) => ({ ...c, vu: true }));
    ecrire(uid, CLE_CONFLITS, liste);
    notifier();
  }

  return {
    noterEcriture,
    demarrerSession,
    rafraichir,
    vider,
    viderAvantDeconnexion,
    arreter,
    statut,
    cleProtegee,
    marquerConflitsVus,
    utilisateur: () => uid,
    propositionImportNu,
    importerNu,
    masquerImportNu,
    refuserImportNu,
  };
}
