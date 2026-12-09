// supabase/functions/_shared/mission-file/__outils__/tablesFictives.ts
// PARCOURS-INTEGRATION-1 — faux client Supabase EN MÉMOIRE (tests seulement ; aucune base, aucun réseau).
// Sous-ensemble de supabase-js : select (alias `a->b`, count/head), eq (chemins jsonb `a->>b`, `a->b->>c`), not(… in …),
// in, order, limit, single, maybeSingle, insert, update. Contraintes reproduites pour les tests : index unique de
// moteur_jobs (user_id, cle_idempotence) hors échec/annulé (23505) ; agent_conceptions.mission_id = mission « conception »
// du même utilisateur (trigger de la migration 20261031) ; agent_missions créée en « devis » ou « en_attente ».
type Obj = Record<string, unknown>;
export type Tables = Record<string, Obj[]>;

const lireChemin = (l: Obj, c: string): unknown => {
  const m = /^(\w+)((?:->\w+)*)->>(\w+)$/.exec(c);
  if (!m) return l[c];
  let v: unknown = l[m[1]];
  for (const k of m[2].split('->').filter(Boolean)) v = v && typeof v === 'object' ? (v as Obj)[k] : undefined;
  const f = v && typeof v === 'object' ? (v as Obj)[m[3]] : undefined;
  return f === undefined || f === null ? null : String(f);
};

export interface Journal { appels: string[] }

export function clientFictif(t: Tables, journal: Journal = { appels: [] }, nouvelId: () => string = (() => { let n = 0; return () => `00000000-0000-4000-8000-${(++n).toString(16).padStart(12, '0')}`; })()) {
  return {
    rpc() { throw new Error('rpc non prévue dans ce faux client'); },
    from(table: string) {
      const filtres: Array<(l: Obj) => boolean> = [];
      let mode: 'select' | 'insert' | 'update' = 'select';
      let valeurs: Obj | Obj[] | null = null;
      let colonnes = '*';
      let head = false, compte = false, unique: 'single' | 'maybe' | null = null, limite: number | null = null;
      const q: Record<string, unknown> = {
        select: (c = '*', o?: { count?: string; head?: boolean }) => { colonnes = c; if (o?.head) head = true; if (o?.count) compte = true; return q; },
        eq: (c: string, v: unknown) => { filtres.push((l) => { const x = lireChemin(l, c); return x === v || (x !== null && x !== undefined && String(x) === String(v) && typeof v !== 'object'); }); return q; },
        is: (c: string, v: unknown) => { filtres.push((l) => (l[c] ?? null) === v); return q; },
        in: (c: string, v: unknown[]) => { filtres.push((l) => v.includes(l[c])); return q; },
        not: (c: string, op: string, v: string) => { const liste = v.replace(/[()]/g, '').split(','); if (op === 'in') filtres.push((l) => !liste.includes(String(l[c]))); return q; },
        order: () => q,
        limit: (n: number) => { limite = n; return q; },
        single: () => { unique = 'single'; return q; },
        maybeSingle: () => { unique = 'maybe'; return q; },
        insert: (v: Obj | Obj[]) => { mode = 'insert'; valeurs = v; return q; },
        update: (v: Obj) => { mode = 'update'; valeurs = v; return q; },
        then: (ok: (r: unknown) => unknown, ko?: (e: unknown) => unknown) => Promise.resolve().then(() => executer()).then(ok, ko),
      };
      const projeter = (l: Obj): Obj => {
        if (colonnes === '*' ) return { ...l };
        const o: Obj = {};
        for (const brut of colonnes.split(',').map((x) => x.trim()).filter(Boolean)) {
          const m = /^(\w+)->(\w+)$/.exec(brut);
          if (m) o[m[2]] = l[m[1]] && typeof l[m[1]] === 'object' ? (l[m[1]] as Obj)[m[2]] ?? null : null;
          else o[brut] = l[brut] ?? null;
        }
        return o;
      };
      const executer = (): { data: unknown; error: { code?: string; message: string } | null; count?: number } => {
        t[table] ??= [];
        const lignes = t[table];
        journal.appels.push(`${table}.${mode}`);
        if (mode === 'insert') {
          const entrees = (Array.isArray(valeurs) ? valeurs : [valeurs]) as Obj[];
          const crees: Obj[] = [];
          for (const e of entrees) {
            const l: Obj = { id: nouvelId(), ...e };
            if (table === 'moteur_jobs') {
              l.statut ??= 'en_attente';
              if (lignes.some((x) => x.user_id === l.user_id && x.cle_idempotence === l.cle_idempotence && !['echec', 'annule'].includes(String(x.statut)))) return { data: null, error: { code: '23505', message: 'duplicate key moteur_jobs_idempotence_uidx' } };
            }
            if (table === 'agent_missions' && !['devis', 'en_attente'].includes(String(l.statut))) return { data: null, error: { code: '22023', message: 'Une mission se crée en devis (ou en attente pour la veille proactive).' } };
            if (table === 'agent_conceptions') {
              const m = (t.agent_missions ?? []).find((x) => x.id === l.mission_id);
              if (!m || m.user_id !== l.user_id || m.type !== 'conception') return { data: null, error: { code: '42501', message: 'mission de conception requise' } };
            }
            lignes.push(l); crees.push(l);
          }
          const d = crees.map(projeter);
          return { data: unique ? d[0] ?? null : d, error: null };
        }
        let sel = lignes.filter((l) => filtres.every((f) => f(l)));
        if (mode === 'update') {
          for (const l of sel) Object.assign(l, valeurs);
          const d = sel.map(projeter);
          return { data: unique ? d[0] ?? null : d, error: null };
        }
        if (limite !== null) sel = sel.slice(0, limite);
        if (head) return { data: null, error: null, count: sel.length };
        const d = sel.map(projeter);
        if (unique === 'single') return d.length === 1 ? { data: d[0], error: null } : { data: null, error: { code: 'PGRST116', message: 'aucune ligne' } };
        if (unique === 'maybe') return { data: d[0] ?? null, error: null, ...(compte ? { count: d.length } : {}) };
        return { data: d, error: null, ...(compte ? { count: d.length } : {}) };
      };
      return q;
    },
  };
}
