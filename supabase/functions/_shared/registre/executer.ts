// supabase/functions/_shared/registre/executer.ts
// T1.4 — EXÉCUTION PAR LE REGISTRE : `registre.executer(id, entree, ctx, implementation)` applique, dans l'ordre :
//   1. validation de l'entrée (schéma de l'outil) — `signalee` : journal seulement ; `bloquante` : refus motivé ;
//   2. confirmation du registre (§ 25) — seulement pour `confirmation: 'registre'` : sans `confirmer: true`, rien n'est
//      exécuté, statut `confirmation_requise` (les outils existants gardent LEUR protocole, le registre ne double pas) ;
//   3. idempotence — portée = la requête ; une lecture identique dans le même tour est servie depuis la mémoire ;
//      toute exécution d'un outil non `lecture` vide la portée ;
//   4. retry — selon la politique (codes transitoires seulement) ;
//   5. journalisation — une ligne structurée par exécution ; entrées masquées si `sans-entrees-sensibles`.
// Un outil absent du registre est exécuté tel quel et signalé (jamais bloqué : perdre un outil serait un incident).
import type { CodeErreur, DefinitionOutil, ResultatOutil, Risque } from './contrat.ts';
import { validerEntree } from './validation.ts';

export interface ContexteExecution {
  /** Objet propre à la requête entrante (le `ctx` de copilot-chat) : porte la mémoire d'idempotence. */
  portee: object;
  userId?: string | null;
  conversationId?: string | null;
}

export interface LigneJournal {
  registre: 1;
  id: string;
  version: string | null;
  effet: string | null;
  risque: Risque | null;
  statut: string;
  code: CodeErreur | null;
  tentatives: number;
  dureeMs: number;
  idempotence: 'servie' | 'executee' | 'non-idempotent' | 'hors-registre';
  validation: 'ok' | 'signalee' | 'refusee';
  erreursValidation?: string[];
  entree?: unknown;
}

export interface OptionsRegistre {
  journal?: (l: LigneJournal) => void;
  dormir?: (ms: number) => Promise<void>;
  maintenant?: () => number;
  /** Force le mode de validation de tous les outils (secret COPILOT_REGISTRE_VALIDATION). */
  modeValidation?: 'signalee' | 'bloquante' | null;
}

const MOTIF_DELAI = /timeout|timed out|d[ée]lai|aborted|AbortError/i;
const MOTIF_BUDGET = /rate limit exceeded for trace|budget d.appels/i;
const MOTIF_INDISPONIBLE = /\b(429|500|502|503|504)\b|fetch failed|ECONNRESET|ECONNREFUSED|network|socket hang up|temporairement indisponible|service unavailable|bad gateway/i;

function classerMessage(m: string): CodeErreur {
  if (MOTIF_BUDGET.test(m)) return 'budget-trace';
  if (MOTIF_DELAI.test(m)) return 'delai';
  if (MOTIF_INDISPONIBLE.test(m)) return 'indisponible';
  return 'metier';
}

/** Classement d'un résultat : `null` = aboutissement (ok, aperçu à confirmer, partiel). */
export function classerResultat(r: ResultatOutil): CodeErreur | null {
  if (r.status === 'ok' || r.status === 'confirmation_requise' || r.status === 'partial') return null;
  if (r.status === 'error') return classerMessage(String(r.message ?? ''));
  return 'metier';
}

export function classerException(e: unknown): CodeErreur {
  const m = e instanceof Error ? `${e.name} ${e.message}` : String(e);
  const c = classerMessage(m);
  return c === 'metier' ? 'exception' : c;
}

/** JSON à clés triées, sans les champs posés par le serveur (`__…`) : clé d'idempotence stable. */
export function jsonStable(v: unknown): string {
  if (v === null || typeof v !== 'object') return JSON.stringify(v) ?? 'null';
  if (Array.isArray(v)) return `[${v.map(jsonStable).join(',')}]`;
  const o = v as Record<string, unknown>;
  return `{${Object.keys(o).filter((k) => !k.startsWith('__') && o[k] !== undefined).sort().map((k) => `${JSON.stringify(k)}:${jsonStable(o[k])}`).join(',')}}`;
}

export const cleIdempotence = (id: string, entree: unknown, userId: string | null | undefined): string =>
  `${userId ?? 'anonyme'}|${id}|${jsonStable(entree)}`;

const copie = <T>(v: T): T => JSON.parse(JSON.stringify(v));

export class Registre {
  readonly version: string;
  private readonly parId = new Map<string, DefinitionOutil>();
  private readonly memoire = new WeakMap<object, Map<string, { expire: number; resultat: ResultatOutil }>>();
  private readonly o: Required<Omit<OptionsRegistre, 'modeValidation'>> & { modeValidation: OptionsRegistre['modeValidation'] };

  constructor(definitions: readonly DefinitionOutil[], version: string, options: OptionsRegistre = {}) {
    this.version = version;
    for (const d of definitions) {
      if (this.parId.has(d.id)) throw new Error(`registre : identifiant en double « ${d.id} »`);
      this.parId.set(d.id, d);
    }
    this.o = {
      journal: options.journal ?? ((l) => console.log('[registre]', JSON.stringify(l))),
      dormir: options.dormir ?? ((ms) => new Promise((r) => setTimeout(r, ms))),
      maintenant: options.maintenant ?? (() => Date.now()),
      modeValidation: options.modeValidation ?? null,
    };
  }

  obtenir(id: string): DefinitionOutil | null { return this.parId.get(id) ?? null; }
  liste(): DefinitionOutil[] { return [...this.parId.values()]; }
  get taille(): number { return this.parId.size; }

  /** Vide la mémoire d'idempotence d'une requête (appelé après toute écriture). */
  oublier(portee: object): void { this.memoire.delete(portee); }

  async executer(
    id: string,
    entree: Record<string, unknown>,
    ctx: ContexteExecution,
    implementation: () => Promise<ResultatOutil>,
  ): Promise<ResultatOutil> {
    const t0 = this.o.maintenant();
    const def = this.obtenir(id);
    if (!def) {
      const r = await implementation();
      this.o.journal({ registre: 1, id, version: null, effet: null, risque: null, statut: String(r.status), code: classerResultat(r), tentatives: 1,
        dureeMs: this.o.maintenant() - t0, idempotence: 'hors-registre', validation: 'ok' });
      return r;
    }
    const risque = def.risqueDe ? def.risqueDe(entree) : def.risque;
    const ligne = (p: Partial<LigneJournal>): LigneJournal => ({
      registre: 1, id, version: def.version, effet: def.effet, risque, statut: 'error', code: null, tentatives: 0,
      dureeMs: this.o.maintenant() - t0, idempotence: def.idempotence === 'non-idempotent' ? 'non-idempotent' : 'executee', validation: 'ok',
      entree: def.journalisation === 'complete' ? tronquer(entree) : '[masquée]', ...p,
    });

    // 1. Validation de l'entrée.
    const v = validerEntree(def.schemaEntree, entree);
    const mode = this.o.modeValidation ?? def.validationEntree;
    let validation: LigneJournal['validation'] = 'ok';
    if (!v.ok) {
      if (mode === 'bloquante') {
        const r: ResultatOutil = { status: 'error', source: 'registre', message: `Entrée refusée pour ${id} : ${v.erreurs.slice(0, 5).join(' ; ')}` };
        this.o.journal(ligne({ statut: r.status, code: 'entree-invalide', validation: 'refusee', erreursValidation: v.erreurs }));
        return r;
      }
      validation = 'signalee';
    }

    // 2. Confirmation du registre (§ 25).
    if (def.confirmation === 'registre' && entree.confirmer !== true) {
      const r: ResultatOutil = {
        status: 'confirmation_requise', source: 'registre',
        message: `Action à risque ${risque} : rien n'a été exécuté. Décris l'action à l'utilisateur, obtiens son accord explicite, puis rappelle ${id} avec confirmer: true.`,
      };
      this.o.journal(ligne({ statut: r.status, code: 'confirmation-requise', validation, erreursValidation: v.ok ? undefined : v.erreurs }));
      return r;
    }

    // 3. Idempotence (portée : la requête).
    if (def.effet !== 'lecture') this.oublier(ctx.portee);
    const cle = def.idempotence === 'non-idempotent' ? null : cleIdempotence(id, entree, ctx.userId);
    if (cle && def.idempotence !== 'non-idempotent') {
      const deja = this.memoire.get(ctx.portee)?.get(cle);
      if (deja && deja.expire > this.o.maintenant()) {
        this.o.journal(ligne({ statut: String(deja.resultat.status), tentatives: 0, idempotence: 'servie', validation }));
        return copie(deja.resultat);
      }
    }

    // 4. Exécution et retry.
    let tentative = 0;
    let resultat: ResultatOutil | null = null;
    let code: CodeErreur | null = null;
    for (;;) {
      tentative += 1;
      try {
        resultat = await implementation();
        code = classerResultat(resultat);
      } catch (e) {
        code = classerException(e);
        if (!(tentative < def.retry.tentatives && def.retry.surCodes.includes(code))) {
          this.o.journal(ligne({ statut: 'exception', code, tentatives: tentative, validation, erreursValidation: v.ok ? undefined : v.erreurs }));
          throw e;
        }
        await this.o.dormir(def.retry.backoffMs * tentative);
        continue;
      }
      if (code && tentative < def.retry.tentatives && def.retry.surCodes.includes(code)) {
        await this.o.dormir(def.retry.backoffMs * tentative);
        continue;
      }
      break;
    }
    if (def.effet !== 'lecture') this.oublier(ctx.portee);
    if (cle && def.idempotence !== 'non-idempotent' && resultat.status === 'ok') {
      let m = this.memoire.get(ctx.portee);
      if (!m) { m = new Map(); this.memoire.set(ctx.portee, m); }
      m.set(cle, { expire: this.o.maintenant() + def.idempotence.dureeS * 1000, resultat: copie(resultat) });
    }
    // 5. Journal.
    this.o.journal(ligne({ statut: String(resultat.status), code, tentatives: tentative, validation, erreursValidation: v.ok ? undefined : v.erreurs }));
    return resultat;
  }
}

function tronquer(v: unknown): unknown {
  const s = JSON.stringify(v) ?? '';
  return s.length <= 600 ? v : `${s.slice(0, 600)}…`;
}
