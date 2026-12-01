// supabase/functions/projet-core-v1/tests/faux-client.ts
// Faux client Supabase EN MÉMOIRE pour les tests de projet-core-v1 (données synthétiques).
// Reproduit le sous-ensemble de supabase-js utilisé par _shared/projet/depot.ts et, côté « base »,
// ce que font la RLS et les triggers des migrations M1/M3 : propriétaire forcé, visibilité limitée au
// propriétaire, numérotation n, révision de lignée, verrou optimiste (40001), version courante,
// jalon sur une version du même projet (23503). Chaque opération rend la main (await) pour que deux
// requêtes concurrentes s'entrelacent vraiment.
import type { ClientDb, ErreurDb, ReponseDb, Requete } from '../../_shared/projet/depot.ts';
import type { Obj } from '../../_shared/projet/graphe.ts';

export interface BaseFactice {
  projects: Obj[];
  projet_versions: Obj[];
  projet_jalons: Obj[];
  stockage: Map<string, string>;
  compteur: number;
}

export function nouvelleBase(): BaseFactice {
  return { projects: [], projet_versions: [], projet_jalons: [], stockage: new Map(), compteur: 0 };
}

const pause = () => new Promise<void>((r) => setTimeout(r, 0));
const err = (code: string, message: string, hint?: string): ErreurDb => ({ code, message, hint });

function uuidFactice(base: BaseFactice): string {
  base.compteur += 1;
  return `00000000-0000-4000-8000-${base.compteur.toString(16).padStart(12, '0')}`;
}

function projeter(ligne: Obj, colonnes: string): Obj {
  const cols = colonnes.split(',').map((c) => c.trim()).filter(Boolean);
  const o: Obj = {};
  for (const c of cols) o[c] = ligne[c] ?? null;
  return o;
}

/** Applique ce que font les triggers + la RLS d'insertion. Renvoie la ligne insérée ou une erreur. */
function inserer(base: BaseFactice, userId: string, table: string, entree: Obj): { ligne?: Obj; erreur?: ErreurDb } {
  const maintenant = new Date().toISOString();
  if (table === 'projects') {
    const ligne: Obj = { statut: 'brouillon', parcelles_idu: [], ...entree, id: entree['id'] ?? uuidFactice(base),
      user_id: userId, created_by: userId, version_courante_id: null, created_at: maintenant, maj_le: maintenant };
    if (base.projects.some((p) => p['id'] === ligne['id'])) return { erreur: err('23505', 'duplicate key value violates unique constraint "projects_pkey"') };
    base.projects.push(ligne);
    return { ligne };
  }
  if (table === 'projet_versions') {
    const projet = base.projects.find((p) => p['id'] === entree['projet_id']);
    if (!projet || projet['user_id'] !== userId) return { erreur: err('42501', 'Projet introuvable.') };
    const versions = base.projet_versions.filter((v) => v['projet_id'] === entree['projet_id']);
    const n = versions.reduce((m, v) => Math.max(m, Number(v['n'])), 0) + 1;
    const branche = String(entree['branche'] ?? 'principale');
    let revParent: number | null = null;
    if (versions.length === 0) {
      if (entree['parent_id'] || branche !== 'principale') return { erreur: err('22023', 'première version', 'projet_version_premiere') };
    } else {
      if (!entree['parent_id']) return { erreur: err('22023', 'parent requis', 'projet_version_parent_requis') };
      const tete = versions.filter((v) => v['branche'] === branche).sort((x, y) => Number(y['n']) - Number(x['n']))[0];
      if (tete && tete['id'] !== entree['parent_id']) {
        return { erreur: err('40001', `La branche « ${branche} » a avancé depuis la version lue : relisez-la avant de proposer.`, 'projet_version_conflit') };
      }
      const parent = versions.find((v) => v['id'] === entree['parent_id']);
      if (!parent) return { erreur: err('22023', 'Version parente introuvable dans ce projet.') };
      revParent = Number(parent['revision']);
    }
    const revision = (revParent ?? 0) + 1;
    if (entree['revision'] != null && entree['revision'] !== revision) return { erreur: err('22023', 'révision', 'projet_graphe_revision') };
    const g = entree['graphe'] as Obj | null;
    if (g) {
      if ((g['project'] as Obj)['id'] !== entree['projet_id']) return { erreur: err('22023', 'autre projet', 'projet_graphe_identite') };
      if ((g['revision'] as Obj)['number'] !== revision) return { erreur: err('22023', 'revision.number', 'projet_graphe_revision') };
    }
    const ligne: Obj = { ...entree, id: uuidFactice(base), n, revision, branche, user_id: userId, cree_par: userId, cree_le: maintenant,
      taille_octets: g ? JSON.stringify(g).length : null };
    base.projet_versions.push(ligne);
    if (branche === 'principale') projet['version_courante_id'] = ligne['id'];
    projet['maj_le'] = maintenant;
    return { ligne };
  }
  if (table === 'projet_jalons') {
    const projet = base.projects.find((p) => p['id'] === entree['projet_id']);
    if (!projet || projet['user_id'] !== userId) return { erreur: err('42501', 'Projet introuvable.') };
    const v = base.projet_versions.find((x) => x['id'] === entree['version_id'] && x['projet_id'] === entree['projet_id']);
    if (!v) return { erreur: err('23503', 'insert or update on table "projet_jalons" violates foreign key constraint') };
    const ligne: Obj = { ...entree, id: uuidFactice(base), user_id: userId, cree_par: userId, cree_le: maintenant };
    base.projet_jalons.push(ligne);
    return { ligne };
  }
  return { erreur: err('42P01', `table ${table} inconnue du faux client`) };
}

class RequeteFactice implements Requete {
  private filtres: [string, unknown][] = [];
  private tri: { col: string; asc: boolean } | null = null;
  private max: number | null = null;
  private readonly base: BaseFactice;
  private readonly userId: string;
  private readonly table: string;
  private readonly colonnes: string;
  constructor(base: BaseFactice, userId: string, table: string, colonnes: string) {
    this.base = base; this.userId = userId; this.table = table; this.colonnes = colonnes;
  }
  eq(c: string, v: unknown): Requete { this.filtres.push([c, v]); return this; }
  order(c: string, o?: { ascending?: boolean }): Requete { this.tri = { col: c, asc: o?.ascending !== false }; return this; }
  limit(n: number): Requete { this.max = n; return this; }
  private async executer(): Promise<Obj[]> {
    await pause();
    const lignes = (this.base[this.table as 'projects'] ?? []) as Obj[];
    // RLS : le propriétaire seulement.
    let r = lignes.filter((l) => l['user_id'] === this.userId && this.filtres.every(([c, v]) => l[c] === v));
    if (this.tri) {
      const { col, asc } = this.tri;
      r = [...r].sort((a, b) => (a[col] as number) < (b[col] as number) ? (asc ? -1 : 1) : (a[col] as number) > (b[col] as number) ? (asc ? 1 : -1) : 0);
    }
    if (this.max !== null) r = r.slice(0, this.max);
    return r.map((l) => projeter(l, this.colonnes));
  }
  then<A = ReponseDb<Obj[]>, B = never>(ok?: ((v: ReponseDb<Obj[]>) => A | PromiseLike<A>) | null, ko?: ((e: unknown) => B | PromiseLike<B>) | null): PromiseLike<A | B> {
    return this.executer().then((data) => ({ data, error: null }) as ReponseDb<Obj[]>).then(ok, ko);
  }
  maybeSingle(): PromiseLike<ReponseDb<Obj>> {
    return this.executer().then((r) => r.length > 1
      ? { data: null, error: err('PGRST116', 'plusieurs lignes') }
      : { data: r[0] ?? null, error: null });
  }
}

export interface Journal { appels: string[] }

export function fauxClient(base: BaseFactice, userId: string, journal: Journal = { appels: [] }): ClientDb {
  return {
    from(table: string) {
      return {
        select(colonnes: string) { journal.appels.push(`select ${table}`); return new RequeteFactice(base, userId, table, colonnes); },
        insert(ligne: Obj) {
          journal.appels.push(`insert ${table}`);
          return {
            select(colonnes: string) {
              return {
                async single(): Promise<ReponseDb<Obj>> {
                  await pause();
                  const r = inserer(base, userId, table, structuredClone(ligne));
                  return r.erreur ? { data: null, error: r.erreur } : { data: projeter(r.ligne as Obj, colonnes), error: null };
                },
              };
            },
          };
        },
      };
    },
    storage: {
      from(bucket: string) {
        return {
          async upload(chemin: string, contenu: Blob) {
            journal.appels.push(`upload ${bucket}/${chemin}`);
            if (!chemin.startsWith(`${userId}/`)) return { error: err('42501', 'new row violates row-level security policy') };
            if (base.stockage.has(chemin)) return { error: err('409', 'The resource already exists') };
            base.stockage.set(chemin, await contenu.text());
            return { error: null };
          },
          async download(chemin: string) {
            journal.appels.push(`download ${bucket}/${chemin}`);
            const t = chemin.startsWith(`${userId}/`) ? base.stockage.get(chemin) : undefined;
            return t === undefined ? { data: null, error: err('404', 'Object not found') } : { data: new Blob([t]), error: null };
          },
        };
      },
    },
  };
}
