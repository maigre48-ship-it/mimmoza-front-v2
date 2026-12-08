// src/spaces/marchand/shared/fauxSupabaseDeals.testutil.ts — DEALS-BASE-2 (tests seulement, jamais importé par l'appli)
// Faux client Supabase pour public.marchand_deals : table en mémoire qui imite la migration
// 20261208180000_deals1_marchand_deals.sql — unique (user_id, client_deal_id), INSERT … ON CONFLICT DO NOTHING,
// révision +1 à chaque UPDATE, maj_le serveur, supprime_par rempli, RLS (propriétaire ; organisation : membres en
// lecture, owner/admin en écriture ; UPDATE refusé par RLS = 0 ligne, sans erreur), jsonb qui RÉORDONNE les clés.
// Pannes simulées : réseau (« Failed to fetch »), table absente (migration non appliquée), requête suspendue.
import type { LigneDealAEcrire, LigneDealLue } from "./marchandDealsBase";
import type { ClientDealsSync } from "./marchandDealsSync";

export type LigneFaux = LigneDealLue & { cree_le: string; supprime_par: string | null };

/** jsonb : clés triées par longueur puis ordre binaire (comme PostgreSQL) — différent de l'ordre d'écriture. */
function jsonb<T>(v: T): T {
  if (v === null || typeof v !== "object") return v;
  if (Array.isArray(v)) return v.map((x) => jsonb(x)) as unknown as T;
  const o = v as Record<string, unknown>;
  const cles = Object.keys(o).filter((k) => o[k] !== undefined).sort((a, b) => a.length - b.length || (a < b ? -1 : a > b ? 1 : 0));
  const r: Record<string, unknown> = {};
  for (const k of cles) r[k] = jsonb(o[k]);
  return r as T;
}
const cloner = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;

export function fauxSupabase(horloge: () => Date) {
  const table: LigneFaux[] = [];
  const base = {
    panne: false as false | "reseau" | "table_absente" | "suspendue",
    appels: [] as string[],
    patchs: [] as string[][],
    /** `${org}|${uid}` → rôle */
    roles: new Map<string, string>(),
  };
  let n = 0;

  function client(uid: string): ClientDealsSync {
    const role = (org: string | null) => (org ? base.roles.get(`${org}|${uid}`) : undefined);
    const visible = (r: LigneFaux) => r.user_id === uid || (!!r.organisation_id && !r.supprime_le && !!role(r.organisation_id));
    const modifiable = (r: LigneFaux) =>
      r.user_id === uid || (!!r.organisation_id && !r.supprime_le && ["owner", "admin"].includes(role(r.organisation_id) ?? ""));
    const projeter = (r: LigneFaux, cols: string) => {
      const o: Record<string, unknown> = {};
      for (const c of cols.split(",")) o[c.trim()] = (r as unknown as Record<string, unknown>)[c.trim()];
      return cloner(o) as unknown as LigneDealLue;
    };
    function rep<T>(f: () => { data: T | null; error: { message: string; code?: string } | null }) {
      return {
        then<A, B>(ok?: ((v: { data: T | null; error: { message: string; code?: string } | null }) => A) | null, ko?: ((e: unknown) => B) | null) {
          if (base.panne === "suspendue") return new Promise<never>(() => {}) as unknown as Promise<A>;
          return Promise.resolve()
            .then(() => {
              if (base.panne === "reseau") return { data: null, error: { message: "TypeError: Failed to fetch" } };
              if (base.panne === "table_absente")
                return { data: null, error: { message: "Could not find the table 'public.marchand_deals' in the schema cache", code: "PGRST205" } };
              return f();
            })
            .then(ok, ko);
        },
      };
    }
    return {
      from(t: string) {
        if (t !== "marchand_deals") throw new Error("table inattendue " + t);
        return {
          select(cols: string) {
            const filtres: Array<[string, unknown]> = [];
            const q = {
              eq(c: string, v: unknown) {
                filtres.push([c, v]);
                return q;
              },
              then<A, B>(ok?: ((v: never) => A) | null, ko?: ((e: unknown) => B) | null) {
                return rep(() => {
                  base.appels.push("select");
                  const data = table
                    .filter(visible)
                    .filter((r) => filtres.every(([c, v]) => (r as unknown as Record<string, unknown>)[c] === v))
                    .map((r) => projeter(r, cols));
                  return { data, error: null };
                }).then(ok as never, ko);
              },
            };
            return q as never;
          },
          upsert(lignes: LigneDealAEcrire[], _o: { onConflict: string; ignoreDuplicates: boolean }) {
            let fait: { data: LigneDealLue[] | null; error: { message: string; code?: string } | null } | null = null;
            const exec = () => {
              if (fait) return fait;
              base.appels.push("upsert");
              const inserees: LigneDealLue[] = [];
              for (const l of lignes) {
                if (l.user_id !== uid) return (fait = { data: null, error: { message: "new row violates row-level security policy", code: "42501" } });
                if (table.some((r) => r.user_id === l.user_id && r.client_deal_id === l.client_deal_id)) continue;
                const now = horloge().toISOString();
                const r: LigneFaux = {
                  ...jsonb(cloner(l)),
                  id: `uuid-${++n}`,
                  organisation_id: null,
                  revision: 1,
                  cree_le: now,
                  maj_le: now,
                  supprime_le: null,
                  supprime_par: null,
                };
                table.push(r);
                inserees.push(cloner(r));
              }
              return (fait = { data: inserees, error: null });
            };
            return {
              then<A, B>(ok?: ((v: never) => A) | null, ko?: ((e: unknown) => B) | null) {
                return rep(() => ({ data: null, error: exec().error })).then(ok as never, ko);
              },
              select(_c: string) {
                return rep(exec) as never;
              },
            } as never;
          },
          update(patch: Record<string, unknown>) {
            const filtres: Array<[string, unknown]> = [];
            const q = {
              eq(c: string, v: unknown) {
                filtres.push([c, v]);
                return q;
              },
              select(_c: string) {
                return rep(() => {
                  base.appels.push("update");
                  base.patchs.push(Object.keys(patch).sort());
                  const cibles = table
                    .filter(visible)
                    .filter(modifiable)
                    .filter((r) => filtres.every(([c, v]) => (r as unknown as Record<string, unknown>)[c] === v));
                  for (const r of cibles) {
                    Object.assign(r, jsonb(cloner(patch)));
                    r.revision += 1;
                    r.maj_le = horloge().toISOString();
                    if (patch.supprime_le) r.supprime_par = uid;
                  }
                  return { data: cibles.map((r) => ({ id: r.id, revision: r.revision })), error: null };
                }) as never;
              },
            };
            return q as never;
          },
        };
      },
    } as ClientDealsSync;
  }

  return { table, base, client };
}
