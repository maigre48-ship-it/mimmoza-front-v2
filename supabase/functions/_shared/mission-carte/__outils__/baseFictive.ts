// supabase/functions/_shared/mission-carte/__outils__/baseFictive.ts
// MISSION-CARTE-2 — FAUX client Supabase pour les tests du port réel (aucun réseau, aucune base). Reproduit, en mémoire,
// les effets des RPC de la migration MC-0 utilisés par PortFacturationSupabase (devis enregistré, réservation sur
// credit_accounts, démarrage, « visible », règlement d'un module avec cascade, clôture et reste rendu) et les gardes
// utiles aux tests (une seule mission active, solde insuffisant, fonctions absentes). Outil de TEST : jamais importé
// par le code déployé. Les vraies règles SQL sont testées par supabase/scripts/mc0_scenarios.sql (base jetable).
type Ligne = Record<string, unknown>;
type Resultat = { data: unknown; error: { message: string } | null };

export interface OptionsBaseFictive {
  soldes?: Record<string, number>;
  /** RPC qui répondent « function does not exist » (migration non appliquée). */
  absentes?: string[];
  maintenant?: () => number;
}

export class BaseFictive {
  missions: Ligne[] = [];
  modules: Ligne[] = [];
  comptes = new Map<string, number>();
  appels: string[] = [];
  private n = 0;
  private o: OptionsBaseFictive;
  constructor(o: OptionsBaseFictive = {}) {
    this.o = o;
    for (const [u, s] of Object.entries(o.soldes ?? {})) this.comptes.set(u, s);
  }
  private uuid(): string { this.n++; return `00000000-0000-4000-8000-${String(this.n).padStart(12, '0')}`; }
  private iso(): string { return new Date((this.o.maintenant ?? Date.now)()).toISOString(); }
  private table(nom: string): Ligne[] {
    if (nom === 'agent_missions') return this.missions;
    if (nom === 'agent_mission_modules') return this.modules;
    if (nom === 'credit_accounts') return [...this.comptes].map(([user_id, current_credits]) => ({ user_id, current_credits }));
    throw new Error(`table inconnue ${nom}`);
  }

  from(nom: string) {
    const base = this;
    const filtres: [string, unknown][] = [];
    let mode: 'select' | 'insert' | 'update' = 'select';
    let valeurs: Ligne = {};
    let unique: 'single' | 'maybe' | null = null;
    let limite = Infinity;
    let tri: string | null = null;
    const lire = (l: Ligne, col: string) => {
      const m = /^(\w+)->>(\w+)$/.exec(col);
      return m ? String((l[m[1]] as Ligne | undefined)?.[m[2]] ?? '') : l[col];
    };
    const executer = (): Resultat => {
      base.appels.push(`${nom}.${mode}`);
      if (mode === 'insert') {
        const l: Ligne = { id: base.uuid(), statut: 'devis', jetons_reserves: 0, jetons_consommes: 0, jetons_perte_absorbee: 0, reservation_id: null, regle_le: null, bail_jusqu_a: null, ...valeurs };
        base.missions.push(l);
        return { data: unique ? { id: l.id } : [{ id: l.id }], error: null };
      }
      let lignes = base.table(nom).filter((l) => filtres.every(([c, v]) => lire(l, c) === v));
      if (mode === 'update') {
        if (nom === 'agent_missions' && valeurs.statut === 'en_attente') {
          for (const l of lignes) {
            const somme = base.modules.filter((x) => x.mission_id === l.id).reduce((s, x) => s + Number(x.prix_jetons), 0);
            if (somme !== Number((l.devis as Ligne | undefined)?.jetons_max)) return { data: null, error: { message: 'Devis de mission à la carte non enregistré ou incohérent.' } };
            const actives = base.missions.filter((m) => m.user_id === l.user_id && m.type === 'mission_carte' && m.id !== l.id && ['en_attente', 'en_cours', 'attente_utilisateur'].includes(String(m.statut)));
            if (actives.length) return { data: null, error: { message: 'duplicate key value violates unique constraint "agent_missions_carte_active_uidx"' } };
          }
        }
        for (const l of lignes) Object.assign(l, valeurs);
        return { data: lignes.map((l) => ({ id: l.id })), error: null };
      }
      if (tri) lignes = [...lignes].sort((a, b) => Number(a[tri!]) - Number(b[tri!]));
      lignes = lignes.slice(0, limite);
      if (unique === 'single') return lignes.length === 1 ? { data: lignes[0], error: null } : { data: null, error: { message: 'ligne introuvable' } };
      if (unique === 'maybe') return { data: lignes[0] ?? null, error: null };
      return { data: lignes, error: null };
    };
    const q = {
      select() { return q; },
      insert(v: Ligne) { mode = 'insert'; valeurs = v; return q; },
      update(v: Ligne) { mode = 'update'; valeurs = v; return q; },
      eq(c: string, v: unknown) { filtres.push([c, v]); return q; },
      order(c: string) { tri = c; return q; },
      limit(n: number) { limite = n; return q; },
      single() { unique = 'single'; return q; },
      maybeSingle() { unique = 'maybe'; return q; },
      then<T>(ok: (r: Resultat) => T, ko?: (e: unknown) => T) { try { return Promise.resolve(executer()).then(ok, ko); } catch (e) { return Promise.reject(e).then(ok, ko); } },
    };
    return q;
  }

  rpc(fn: string, a: Record<string, unknown> = {}): Promise<Resultat> {
    this.appels.push(`rpc:${fn}`);
    if (this.o.absentes?.includes(fn)) return Promise.resolve({ data: null, error: { message: `function public.${fn} does not exist` } });
    try { return Promise.resolve({ data: this.rpcSync(fn, a), error: null }); } catch (e) { return Promise.resolve({ data: null, error: { message: e instanceof Error ? e.message : String(e) } }); }
  }

  private mission(id: unknown): Ligne { const m = this.missions.find((x) => x.id === id); if (!m) throw new Error('MISSION_INTROUVABLE'); return m; }
  private module(id: unknown): Ligne { const r = this.modules.find((x) => x.id === id); if (!r) throw new Error('MODULE_INTROUVABLE'); return r; }

  private rpcSync(fn: string, a: Record<string, unknown>): unknown {
    switch (fn) {
      case 'mission_carte_enregistrer_devis': {
        const m = this.mission(a.p_mission_id);
        if (m.type !== 'mission_carte') throw new Error('MISSION_PAS_A_LA_CARTE');
        if (m.statut !== 'devis') throw new Error('MISSION_DEJA_LANCEE');
        const d = a.p_devis as { lignes: Ligne[]; total_jetons: number; jetons_max: number; expire_le: string };
        const total = d.lignes.reduce((s, l) => s + Number(l.prix_jetons), 0);
        if (total !== d.total_jetons || total !== d.jetons_max) throw new Error('TOTAL_INCORRECT');
        if (Date.parse(d.expire_le) <= (this.o.maintenant ?? Date.now)()) throw new Error('DEVIS_EXPIRE_OU_INVALIDE');
        for (const l of d.lignes) {
          this.modules.push({ id: this.uuid(), mission_id: m.id, module_code: l.code, ordre: l.ordre, depend_de: l.depend_de, statut: 'devis', prix_jetons: l.prix_jetons, jetons_debites: 0, jetons_rembourses: 0, resultat_visible_le: null, raison: null, regle_le: null, artefact_ids: [] });
        }
        m.devis = { ...d, jetons_max: total };
        return { ok: true, total_jetons: total };
      }
      case 'agent_mission_reserver': {
        const m = this.mission(a.p_id);
        if (m.statut !== 'en_attente') return { ok: false, raison: 'statut' };
        const max = Number((m.devis as Ligne).jetons_max);
        const solde = this.comptes.get(String(m.user_id)) ?? 0;
        if (solde < max) { m.statut = 'echec'; return { ok: false, raison: 'solde_insuffisant' }; }
        this.comptes.set(String(m.user_id), solde - max);
        Object.assign(m, { statut: 'en_cours', reservation_id: this.uuid(), jetons_reserves: max });
        return { ok: true, jetons_reserves: max };
      }
      case 'mission_module_demarrer': {
        const r = this.module(a.p_module_id);
        const m = this.mission(r.mission_id);
        if (m.statut !== 'en_cours' || !m.reservation_id) throw new Error('MISSION_NON_RESERVEE');
        if (!['devis', 'en_attente', 'en_cours'].includes(String(r.statut))) throw new Error(`MODULE_DEJA_TERMINE ${r.module_code}`);
        const amont = this.modules.find((x) => x.mission_id === r.mission_id && (r.depend_de as string[]).includes(String(x.module_code)) && x.statut !== 'livre');
        if (amont) throw new Error(`AMONT_NON_LIVRE ${r.module_code}`);
        r.statut = 'en_cours';
        return r;
      }
      case 'mission_module_marquer_visible': {
        const r = this.module(a.p_module_id);
        if (r.resultat_visible_le) return r.resultat_visible_le;
        if (Number(r.jetons_rembourses) > 0 || ['rembourse', 'retire'].includes(String(r.statut))) throw new Error(`MODULE_DEJA_REMBOURSE ${r.module_code}`);
        if (['devis', 'en_attente'].includes(String(r.statut))) throw new Error(`MODULE_NON_DEMARRE ${r.module_code}`);
        r.resultat_visible_le = this.iso();
        return r.resultat_visible_le;
      }
      case 'mission_module_terminer': return this.terminer(a.p_module_id, String(a.p_issue), (a.p_artefact_ids as string[]) ?? [], (a.p_raison as string | null) ?? null);
      case 'mission_carte_cloturer': {
        const m = this.mission(a.p_mission_id);
        for (const r of this.modules.filter((x) => x.mission_id === m.id && !x.regle_le)) this.terminer(r.id, 'annule', [], 'Mission close avant la fin de ce module');
        if (!['terminee', 'echec', 'annulee'].includes(String(m.statut))) {
          m.statut = m.statut === 'devis' ? 'annulee' : this.modules.some((x) => x.mission_id === m.id && x.statut === 'livre') ? 'terminee' : 'echec';
        }
        if (m.reservation_id && !m.regle_le) {
          const rendu = Number(m.jetons_reserves) - Number(m.jetons_consommes);
          this.comptes.set(String(m.user_id), (this.comptes.get(String(m.user_id)) ?? 0) + rendu);
          m.regle_le = this.iso();
        }
        m.bail_jusqu_a = null;
        return { ok: true };
      }
      default: throw new Error(`function public.${fn} does not exist`);
    }
  }

  private terminer(id: unknown, issue: string, artefacts: string[], raison: string | null): unknown {
    const r = this.module(id);
    const m = this.mission(r.mission_id);
    if (r.regle_le) return { ok: true, deja_regle: true };
    if (issue === 'livre' && !artefacts.length) throw new Error(`LIVRE_SANS_ARTEFACT ${r.module_code}`);
    if (issue === 'livre' && !artefacts.every((x) => /^[0-9a-f-]{36}$/.test(x))) throw new Error('invalid input syntax for type uuid');
    let statut: string, debit = 0;
    if (issue === 'livre') { statut = 'livre'; debit = Number(r.prix_jetons); }
    else if (r.resultat_visible_le) { statut = issue; debit = Number(r.prix_jetons); }
    else statut = 'rembourse';
    if (debit > 0) {
      const reste = Math.max(Number(m.jetons_reserves) - Number(m.jetons_consommes), 0);
      const d = m.reservation_id && !m.regle_le ? Math.min(debit, reste) : 0;
      m.jetons_perte_absorbee = Number(m.jetons_perte_absorbee) + debit - d;
      m.jetons_consommes = Number(m.jetons_consommes) + d;
      debit = d;
    }
    Object.assign(r, {
      statut, jetons_debites: debit, jetons_rembourses: statut === 'rembourse' && m.reservation_id ? r.prix_jetons : 0, regle_le: this.iso(),
      raison: statut === 'livre' ? (raison ?? 'Livrable livré et vérifié.') : `${raison ? `${raison} — ` : ''}${statut === 'rembourse' ? 'Aucun résultat visible : remboursé.' : 'Une partie du résultat a été montrée : pas de remboursement.'}`,
      artefact_ids: statut === 'livre' ? artefacts : r.artefact_ids,
    });
    if (statut !== 'livre') {
      const file = [String(r.module_code)];
      while (file.length) {
        const c = file.shift()!;
        for (const y of this.modules) {
          if (y.mission_id !== m.id || y.regle_le || !(y.depend_de as string[]).includes(c) || !['devis', 'en_attente'].includes(String(y.statut))) continue;
          Object.assign(y, { statut: 'retire', jetons_rembourses: m.reservation_id ? y.prix_jetons : 0, raison: `Dépend de ${r.module_code}, arrêté : non démarré, remboursé.`, regle_le: this.iso() });
          file.push(String(y.module_code));
        }
      }
    }
    return { ok: true, statut: r.statut, jetons_debites: r.jetons_debites };
  }
}
