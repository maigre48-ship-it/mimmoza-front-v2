// supabase/functions/_shared/projet/depot.ts
// =============================================================================
// Project Core — accès aux tables projects / projet_versions / projet_jalons (T1.3, équipe A)
// -----------------------------------------------------------------------------
// Toutes les lectures et écritures passent par le client de l'UTILISATEUR (JWT transmis) : la RLS
// « propriétaire » des migrations M1/M3 s'applique. Ce module n'accepte jamais de client de service.
// Le type `ClientDb` est le sous-ensemble de supabase-js réellement utilisé ; un faux client le
// réalise dans les tests.
// =============================================================================
import type { Obj } from './graphe.ts';

export interface ErreurDb {
  readonly code?: string;
  readonly message: string;
  readonly hint?: string;
  readonly details?: string;
}
export interface ReponseDb<T> {
  readonly data: T | null;
  readonly error: ErreurDb | null;
}
export interface Requete extends PromiseLike<ReponseDb<Obj[]>> {
  eq(colonne: string, valeur: unknown): Requete;
  order(colonne: string, options?: { ascending?: boolean }): Requete;
  limit(n: number): Requete;
  maybeSingle(): PromiseLike<ReponseDb<Obj>>;
}
export interface Insertion {
  select(colonnes: string): { single(): PromiseLike<ReponseDb<Obj>> };
}
export interface Table {
  select(colonnes: string): Requete;
  insert(ligne: Obj): Insertion;
}
export interface Stockage {
  from(bucket: string): {
    upload(chemin: string, contenu: Blob, options: { contentType: string; upsert: boolean }): PromiseLike<{ error: ErreurDb | null }>;
    download(chemin: string): PromiseLike<{ data: Blob | null; error: ErreurDb | null }>;
  };
}
export interface ClientDb {
  from(table: string): Table;
  readonly storage: Stockage;
}

export const BUCKET_PROJET = 'projet-core';

/** Erreur métier transportant le code SQLSTATE et l'indice posés par les triggers. */
export class ErreurDepot extends Error {
  readonly code: string;
  readonly hint: string | undefined;
  constructor(e: ErreurDb) {
    super(e.message);
    this.name = 'ErreurDepot';
    this.code = e.code ?? '';
    this.hint = e.hint;
  }
}

function exiger<T>(r: ReponseDb<T>): T | null {
  if (r.error) throw new ErreurDepot(r.error);
  return r.data;
}

export const COLONNES_PROJET =
  'id, name, statut, commune_insee, commune_nom, parcelles_idu, latitude, longitude, maitre_ouvrage, version_courante_id, created_at, maj_le';
export const COLONNES_VERSION_RESUME =
  'id, projet_id, n, revision, parent_id, branche, libelle, origine, schema_version, empreinte, empreinte_contenu, taille_octets, restaure_depuis_id, modele_ref, cree_par, cree_le';
export const COLONNES_VERSION = `${COLONNES_VERSION_RESUME}, graphe, graphe_ref, note`;
export const COLONNES_JALON = 'id, projet_id, version_id, type, libelle, note, cree_par, cree_le';

export async function insererProjet(db: ClientDb, ligne: Obj): Promise<Obj> {
  const r = await db.from('projects').insert(ligne).select(COLONNES_PROJET).single();
  const d = exiger(r);
  if (!d) throw new ErreurDepot({ code: 'P0002', message: 'Projet non créé.' });
  return d;
}

export async function lireProjet(db: ClientDb, id: string): Promise<Obj | null> {
  return exiger(await db.from('projects').select(COLONNES_PROJET).eq('id', id).maybeSingle());
}

export async function listerVersions(db: ClientDb, projetId: string): Promise<Obj[]> {
  return exiger(await db.from('projet_versions').select(COLONNES_VERSION_RESUME).eq('projet_id', projetId).order('n', { ascending: true })) ?? [];
}

export async function lireVersionParN(db: ClientDb, projetId: string, n: number): Promise<Obj | null> {
  return exiger(await db.from('projet_versions').select(COLONNES_VERSION).eq('projet_id', projetId).eq('n', n).maybeSingle());
}

export async function lireVersionParId(db: ClientDb, id: string): Promise<Obj | null> {
  return exiger(await db.from('projet_versions').select(COLONNES_VERSION).eq('id', id).maybeSingle());
}

export async function teteBranche(db: ClientDb, projetId: string, branche: string): Promise<Obj | null> {
  return exiger(await db.from('projet_versions').select(COLONNES_VERSION)
    .eq('projet_id', projetId).eq('branche', branche).order('n', { ascending: false }).limit(1).maybeSingle());
}

export async function insererVersion(db: ClientDb, ligne: Obj): Promise<Obj> {
  const d = exiger(await db.from('projet_versions').insert(ligne).select(COLONNES_VERSION_RESUME).single());
  if (!d) throw new ErreurDepot({ code: 'P0002', message: 'Version non créée.' });
  return d;
}

export async function insererJalon(db: ClientDb, ligne: Obj): Promise<Obj> {
  const d = exiger(await db.from('projet_jalons').insert(ligne).select(COLONNES_JALON).single());
  if (!d) throw new ErreurDepot({ code: 'P0002', message: 'Jalon non créé.' });
  return d;
}

export async function listerJalons(db: ClientDb, projetId: string): Promise<Obj[]> {
  return exiger(await db.from('projet_jalons').select(COLONNES_JALON).eq('projet_id', projetId).order('cree_le', { ascending: true })) ?? [];
}

/** Dépose un document trop gros pour la base. Le chemin est contrôlé aussi par la politique de stockage. */
export async function deposerGraphe(db: ClientDb, chemin: string, texte: string): Promise<void> {
  const r = await db.storage.from(BUCKET_PROJET).upload(chemin, new Blob([texte], { type: 'application/json' }),
    { contentType: 'application/json', upsert: false });
  if (r.error) throw new ErreurDepot({ code: r.error.code ?? 'STOCKAGE', message: r.error.message });
}

export async function lireGrapheStocke(db: ClientDb, chemin: string): Promise<Obj> {
  const r = await db.storage.from(BUCKET_PROJET).download(chemin);
  if (r.error || !r.data) throw new ErreurDepot({ code: r.error?.code ?? 'STOCKAGE', message: r.error?.message ?? 'Document introuvable dans le stockage.' });
  return JSON.parse(await r.data.text()) as Obj;
}

/** Document d'une version, qu'il soit en base ou dans le stockage. */
export async function grapheDeVersion(db: ClientDb, v: Obj): Promise<Obj> {
  if (v['graphe'] && typeof v['graphe'] === 'object') return v['graphe'] as Obj;
  if (typeof v['graphe_ref'] === 'string') return lireGrapheStocke(db, v['graphe_ref']);
  throw new ErreurDepot({ code: 'P0002', message: 'Version sans document.' });
}
