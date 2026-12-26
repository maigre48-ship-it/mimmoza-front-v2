// supabase/functions/_shared/mission-carte/port-supabase.ts
// =============================================================================
// MISSION-CARTE-2 — Port de facturation RÉEL de la mission à la carte : un appel = une RPC de la migration MC-0
// (20261201120000_mc0_catalogue_facturation.sql) ou de l'agent autonome (20261030_agent_autonome.sql).
//
//   reserver        → (idempotence) agent_missions lue par la clé du configurateur ;
//                     INSERT agent_missions (type mission_carte, statut devis) ;
//                     mission_carte_enregistrer_devis (le SERVEUR SQL revérifie chaque prix contre billing_catalogue) ;
//                     UPDATE statut devis → en_attente + bail (déclencheur : lignes = devis ; une seule mission active) ;
//                     agent_mission_reserver (copilot_reserve_credits sur credit_accounts, le seul solde qui fait foi).
//   demarrer        → mission_module_demarrer
//   marquerVisible  → mission_module_marquer_visible (resultat_visible_le, ineffaçable : plus de remboursement)
//   terminer        → mission_module_terminer (débit au livrable, règle d'Albé, cascade des dépendants)
//   cloturer        → mission_carte_cloturer (modules restants réglés, agent_mission_regler : reste rendu)
//
// Le client est le client service_role de la fonction (getAdmin()), typé structurellement : aucun import npm, les tests
// tournent hors réseau avec un faux client (port-supabase.test.ts). AUCUN montant n'est calculé ici : le forfait de
// chaque module est celui que la base a enregistré au devis ; les totaux de la clôture sont relus en base.
// =============================================================================

import type { CodeModule } from '../billing/catalogue.ts';
import type { DevisMission, StatutModule } from '../billing/mission.ts';
import type { BilanCloture, DemandeSaisie, EtatLigne, PortFacturationMission } from './execution.ts';

// deno-lint-ignore no-explicit-any
type Requete = any; // eslint-disable-line @typescript-eslint/no-explicit-any -- client Supabase non typé (aucun type généré de la base)
/** Sous-ensemble structurel de SupabaseClient (client service_role). */
export interface ClientMissionCarte {
  from(table: string): Requete;
  rpc(fn: string, args?: Record<string, unknown>): Requete;
}

const RE_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const estUuid = (v: unknown): v is string => typeof v === 'string' && RE_UUID.test(v);

/** Phase 2 : clé des données de reprise dans agent_missions.etat (mission en attente d'une réponse). */
export const CLE_REPRISE = 'mission_carte_reprise';

/** Bail posé à la création : le tick des missions longues ne prend pas une mission que le chat exécute. */
export const BAIL_MISSION_CARTE_MS = 15 * 60_000;
export const TRAVAILLEUR_MISSION_CARTE = 'mission-carte:chat';

/** Erreur lisible (français, sans nom de table ni de fonction) à partir d'une erreur PostgREST. */
export function raisonLisible(message: string | null | undefined): string {
  const m = message ?? '';
  if (/agent_missions_carte_active_uidx/.test(m)) return 'Une mission à la carte est déjà en cours sur votre compte : attendez sa fin avant d’en lancer une autre.';
  if (/solde_insuffisant|INSUFFICIENT_CREDITS|Solde insuffisant/i.test(m)) return 'Solde de jetons insuffisant pour réserver ce devis : rien n’est réservé ni débité. Rechargez votre compte puis validez à nouveau.';
  if (/CATALOGUE_DESYNCHRONISE/.test(m)) return 'La grille de prix du serveur a changé : un nouveau devis est nécessaire. Rien n’est débité.';
  if (/DEVIS_EXPIRE/.test(m)) return 'Devis expiré : un nouveau devis est nécessaire. Rien n’est débité.';
  if (/PRIX_INCORRECT|TOTAL_INCORRECT|DEPENDANCE_|PACK_|MODULE_INDISPONIBLE|MODULE_INCONNU|QUANTITE_INVALIDE|DEVIS_INVALIDE/.test(m)) return 'Le devis n’a pas passé la vérification du serveur : rien n’est réservé ni débité.';
  if (/mission_carte_plafond|agent_missions_plafond|plafond|3 missions en cours/i.test(m)) return 'Nombre maximal de missions en cours atteint : rien n’est réservé ni débité.';
  if (/does not exist|relation .* not exist|function .* not exist|PGRST20[0-9]|schema cache/i.test(m)) return 'La mission à la carte n’est pas encore ouverte sur ce serveur : rien n’est réservé ni débité.';
  return 'Le lancement de la mission a échoué côté serveur : rien n’est réservé ni débité.';
}

/** UUID stable d'un artefact (la colonne artefact_ids est uuid[]) : SHA-256 de « mission:module:référence », forme v5. */
export async function uuidArtefact(missionId: string, code: string, ref: string): Promise<string> {
  const h = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`${missionId}:${code}:${ref}`))).slice(0, 16);
  h[6] = (h[6] & 0x0f) | 0x50;
  h[8] = (h[8] & 0x3f) | 0x80;
  const x = [...h].map((b) => b.toString(16).padStart(2, '0')).join('');
  return `${x.slice(0, 8)}-${x.slice(8, 12)}-${x.slice(12, 16)}-${x.slice(16, 20)}-${x.slice(20)}`;
}

/** Solde disponible lu dans credit_accounts (le SEUL solde qui fait foi, MC-0b). null si illisible. */
export async function lireSoldeJetons(db: ClientMissionCarte, userId: string): Promise<number | null> {
  try {
    const { data, error } = await db.from('credit_accounts').select('current_credits').eq('user_id', userId).maybeSingle();
    if (error) return null;
    const n = Number((data as { current_credits?: unknown } | null)?.current_credits ?? 0);
    return Number.isFinite(n) ? Math.max(0, Math.floor(n)) : null;
  } catch {
    return null;
  }
}

export interface OptionsPortSupabase {
  readonly userId: string;
  /** Identifiant du configurateur validé (clé d'idempotence : une validation rejouée ne relance rien). */
  readonly cleMission: string;
  readonly objectif: string;
  readonly adresse?: string | null;
  readonly projetId?: string | null;
  readonly conversationId?: string | null;
  readonly horloge?: () => number;
}

interface LigneBase {
  id: string; module_code: string; statut: StatutModule; prix_jetons: number; jetons_debites: number; jetons_rembourses: number;
  resultat_visible_le: string | null; raison: string | null; regle_le: string | null;
}

export class PortFacturationSupabase implements PortFacturationMission {
  /** Identifiant de la mission en base (agent_missions.id), connu après la réservation. */
  missionId: string | null = null;
  /** Journal des appels (tests, journal de la mission). */
  readonly appels: string[] = [];
  private lignes = new Map<CodeModule, { id: string; e: EtatLigne }>();
  private db: ClientMissionCarte;
  private o: OptionsPortSupabase;
  constructor(db: ClientMissionCarte, o: OptionsPortSupabase) { this.db = db; this.o = o; }

  private async rpc(fn: string, args: Record<string, unknown>): Promise<unknown> {
    this.appels.push(fn);
    const { data, error } = await this.db.rpc(fn, args);
    if (error) throw new Error(`${fn} : ${error.message ?? 'erreur'}`);
    return data;
  }

  /** PARCOURS-ASYNC-1 : public (relecture des lignes par la tranche de fond, `_shared/mission-file`). */
  async recharger(): Promise<void> {
    if (!this.missionId) return;
    const { data, error } = await this.db.from('agent_mission_modules')
      .select('id, module_code, statut, prix_jetons, jetons_debites, jetons_rembourses, resultat_visible_le, raison, regle_le')
      .eq('mission_id', this.missionId).order('ordre', { ascending: true });
    if (error) throw new Error(`lecture des modules : ${error.message ?? 'erreur'}`);
    for (const r of (data ?? []) as LigneBase[]) {
      this.lignes.set(r.module_code as CodeModule, {
        id: r.id,
        e: {
          code: r.module_code as CodeModule, statut: r.statut, prixJetons: Number(r.prix_jetons) || 0,
          jetonsDebites: Number(r.jetons_debites) || 0, jetonsRembourses: Number(r.jetons_rembourses) || 0,
          resultatVisibleLe: r.resultat_visible_le ?? null, raison: r.raison ?? null, regle: r.regle_le != null,
        },
      });
    }
  }

  async reserver(devis: DevisMission): Promise<{ ok: true } | { ok: false; raison: string }> {
    const maintenant = (this.o.horloge ?? Date.now)();
    try {
      // 1. Idempotence : la même validation (même configurateur) ne crée jamais une seconde mission ni un second débit.
      this.appels.push('agent_missions.lecture');
      const deja = await this.db.from('agent_missions').select('id, statut').eq('user_id', this.o.userId)
        .eq('type', 'mission_carte').eq('criteres->>cle_mission', this.o.cleMission).limit(1);
      if (deja.error) return { ok: false, raison: raisonLisible(deja.error.message) };
      if (Array.isArray(deja.data) && deja.data.length) {
        return { ok: false, raison: 'Cette mission a déjà été lancée depuis ce configurateur : rien n’est relancé ni débité une seconde fois.' };
      }
      // 2. Mission en base, statut « devis » (le tick des missions longues ne prend jamais un devis).
      this.appels.push('agent_missions.creation');
      const cree = await this.db.from('agent_missions').insert({
        user_id: this.o.userId,
        ...(estUuid(this.o.projetId) ? { projet_id: this.o.projetId } : {}),
        ...(estUuid(this.o.conversationId) ? { conversation_id: this.o.conversationId } : {}),
        origine: 'chat', type: 'mission_carte', statut: 'devis',
        objectif: (this.o.objectif || 'Mission à la carte').slice(0, 2000),
        criteres: { cle_mission: this.o.cleMission, ...(this.o.adresse ? { adresse: this.o.adresse.slice(0, 200) } : {}) },
      }).select('id').single();
      if (cree.error || !estUuid(cree.data?.id)) return { ok: false, raison: raisonLisible(cree.error?.message) };
      this.missionId = cree.data.id as string;
      // 3. Devis revérifié par la base (prix, packs, dépendances, empreinte de la grille).
      await this.rpc('mission_carte_enregistrer_devis', { p_mission_id: this.missionId, p_devis: devis });
      // 4. Confirmation explicite déjà vérifiée par le serveur : devis → en_attente (déclencheur : lignes = devis).
      //    Le bail est posé ICI (l'INSERT l'efface, _agent_missions_proteger) : le tick ne prend pas la mission.
      this.appels.push('agent_missions.confirmation');
      const conf = await this.db.from('agent_missions').update({
        statut: 'en_attente', bail_jusqu_a: new Date(maintenant + BAIL_MISSION_CARTE_MS).toISOString(), worker: TRAVAILLEUR_MISSION_CARTE,
      }).eq('id', this.missionId).eq('statut', 'devis').select('id');
      if (conf.error || !Array.isArray(conf.data) || conf.data.length !== 1) {
        await this.abandonner();
        return { ok: false, raison: raisonLisible(conf.error?.message ?? 'confirmation') };
      }
      // 5. Réservation du devis sur credit_accounts (en_attente → en_cours).
      const r = (await this.rpc('agent_mission_reserver', { p_id: this.missionId })) as { ok?: boolean; raison?: string } | null;
      if (!r || r.ok !== true) return { ok: false, raison: raisonLisible(r?.raison ?? 'reservation') };
      await this.recharger();
      return { ok: true };
    } catch (e) {
      if (this.missionId) await this.abandonner();
      return { ok: false, raison: raisonLisible(e instanceof Error ? e.message : String(e)) };
    }
  }

  /** Mission créée mais non réservée : close sans débit (rien n'a été réservé). Jamais bloquant. */
  private async abandonner(): Promise<void> {
    if (!this.missionId) return;
    try { await this.rpc('mission_carte_cloturer', { p_mission_id: this.missionId, p_rapport: null }); } catch { /* signalé par l'appelant */ }
  }

  etat(code: CodeModule): EtatLigne | undefined { return this.lignes.get(code)?.e; }

  private idModule(code: CodeModule): string {
    const x = this.lignes.get(code);
    if (!x) throw new Error(`MODULE_INTROUVABLE ${code}`);
    return x.id;
  }

  async demarrer(code: CodeModule): Promise<void> {
    await this.rpc('mission_module_demarrer', { p_module_id: this.idModule(code), p_job_type: 'mission', p_job_id: this.missionId });
    const x = this.lignes.get(code)!;
    x.e = { ...x.e, statut: 'en_cours' };
  }

  /** MISSION-SUITE-1 — migration À DÉCIDER (20261217120000) : non appliquée, l'appel échoue → arrêt d'avant. */
  async demarrerSansAmont(code: CodeModule, amont: CodeModule): Promise<void> {
    await this.rpc('mission_module_demarrer_sans_amont', { p_module_id: this.idModule(code), p_amont: amont, p_job_type: 'mission', p_job_id: this.missionId });
    const x = this.lignes.get(code)!;
    x.e = { ...x.e, statut: 'en_cours' };
  }

  async marquerVisible(code: CodeModule): Promise<void> {
    const le = await this.rpc('mission_module_marquer_visible', { p_module_id: this.idModule(code) });
    const x = this.lignes.get(code)!;
    x.e = { ...x.e, resultatVisibleLe: typeof le === 'string' ? le : new Date((this.o.horloge ?? Date.now)()).toISOString() };
  }

  async terminer(code: CodeModule, issue: 'livre' | 'echec' | 'annule', artefacts: readonly string[], raison?: string): Promise<EtatLigne> {
    const ids = await Promise.all(artefacts.map((a) => uuidArtefact(this.missionId ?? '', code, a)));
    await this.rpc('mission_module_terminer', {
      p_module_id: this.idModule(code), p_issue: issue, p_artefact_ids: ids, p_raison: raison ? raison.slice(0, 1500) : null,
    });
    await this.recharger(); // la cascade des dépendants est faite par la base : on relit toutes les lignes
    return this.lignes.get(code)!.e;
  }

  /**
   * IMAGES-MISSION-1 — module réglé À L'UNITÉ (M14 : vues livrées) : `mission_module_terminer_vues` (migration À DÉCIDER
   * supabase/migrations_a_decider/20261211120100_images_mission_reglement_par_vue.sql, NON appliquée). Tant qu'elle ne
   * l'est pas, l'appel échoue AVANT que rien ne soit visible : la tranche arrête le module en panne → remboursé.
   */
  async terminerPartiel(code: CodeModule, jetons: number, artefacts: readonly string[], raison: string): Promise<EtatLigne> {
    const ids = await Promise.all(artefacts.map((a) => uuidArtefact(this.missionId ?? '', code, a)));
    await this.rpc('mission_module_terminer_vues', {
      p_module_id: this.idModule(code), p_jetons: jetons, p_artefact_ids: ids, p_raison: raison.slice(0, 1500),
    });
    await this.recharger();
    return this.lignes.get(code)!.e;
  }

  /**
   * FACTURE-SOURCE-1 — relance gratuite (7 jours) d'un livrable réglé dégradé : `mission_relance_couverture_ouvrir`
   * (migration À DÉCIDER supabase/migrations_a_decider/20261226120000_facture_source_1_relance_couverture.sql, NON
   * appliquée). Appelée seulement interrupteur COPILOT_RELANCE_COUVERTURE allumé (à n'allumer qu'après la migration).
   */
  async ouvrirRelance(code: CodeModule, cle: string, motif: string): Promise<void> {
    await this.rpc('mission_relance_couverture_ouvrir', { p_module_id: this.idModule(code), p_cle: cle, p_motif: motif.slice(0, 1000) });
  }

  /** FACTURE-SOURCE-1 — livré sans débit si une relance gratuite est ouverte (sinon null : rien n'est écrit). */
  async terminerRelance(code: CodeModule, cle: string, artefacts: readonly string[], raison: string): Promise<EtatLigne | null> {
    const ids = await Promise.all(artefacts.map((a) => uuidArtefact(this.missionId ?? '', code, a)));
    const r = (await this.rpc('mission_module_terminer_relance', {
      p_module_id: this.idModule(code), p_cle: cle, p_artefact_ids: ids, p_raison: raison.slice(0, 1500),
    })) as { eligible?: boolean; deja_regle?: boolean } | null;
    if (!r || (r.eligible !== true && r.deja_regle !== true)) return null;
    await this.recharger();
    return this.lignes.get(code)!.e;
  }

  /**
   * BANQUE-DECLENCHEMENT-1 (phase 2) — mission en attente d'une réponse : MÊME mécanisme que l'agent autonome
   * (agent/depot.ts) : statut `attente_utilisateur`, question_en_attente, bail levé. Le tick ne la reprend qu'après
   * 72 h (agent_mission_prendre), et la clôt alors (mission à la carte : modules non démarrés remboursés). Les données
   * de reprise (devis, résultats livrés, donnée attendue) sont rangées dans `etat.mission_carte_reprise`. Aucun débit,
   * aucun remboursement ici : les modules en attente restent « en_attente » (non démarrés).
   */
  async mettreEnAttente(demande: DemandeSaisie, reprise: Readonly<Record<string, unknown>>): Promise<void> {
    if (!this.missionId) throw new Error('MISSION_NON_RESERVEE');
    this.appels.push('agent_missions.attente');
    const lu = await this.db.from('agent_missions').select('etat').eq('id', this.missionId).single();
    if (lu.error) throw new Error(`lecture de la mission : ${lu.error.message ?? 'erreur'}`);
    const etatAvant = lu.data?.etat && typeof lu.data.etat === 'object' && !Array.isArray(lu.data.etat) ? lu.data.etat as Record<string, unknown> : {};
    const depuis = new Date((this.o.horloge ?? Date.now)()).toISOString();
    const etat = { ...etatAvant, [CLE_REPRISE]: { ...reprise, cle_mission: this.o.cleMission, adresse: this.o.adresse ?? null, depuis } };
    const r = await this.db.from('agent_missions').update({
      statut: 'attente_utilisateur', question_en_attente: demande.question.slice(0, 4000), etat, bail_jusqu_a: null, worker: null,
    }).eq('id', this.missionId).eq('statut', 'en_cours').select('id');
    if (r.error || !Array.isArray(r.data) || r.data.length !== 1) throw new Error(`mise en attente : ${r.error?.message ?? 'mission introuvable ou déjà close'}`);
    // Phase 3 : état « en attente » des MODULES (migration à décider 20261209120000_bd1_mission_module_attendre.sql).
    // Sans la migration (fonction absente) ou en cas d'erreur : rien n'est remonté, les modules restent « en_attente »
    // (comportement de la phase 2, que la reprise sait relancer).
    this.attenteModules = 'posee';
    for (const c of (Array.isArray(reprise.en_attente) ? reprise.en_attente : []) as CodeModule[]) {
      if (!this.lignes.has(c)) continue;
      try {
        await this.rpc('mission_module_attendre', { p_module_id: this.idModule(c), p_question: demande.question.slice(0, 1500) });
      } catch {
        this.attenteModules = 'indisponible';
        break;
      }
    }
    try { await this.recharger(); } catch { /* lecture seule : l'état local reste celui d'avant */ }
  }

  /** Phase 3 : l'état « en attente » des modules a-t-il été posé en base (migration appliquée) ? */
  attenteModules: 'posee' | 'indisponible' | null = null;

  /**
   * Phase 2 — REPRISE : rattache un port à la mission à la carte de cet utilisateur en attente de réponse (la plus
   * récente), la repasse « en_cours » avec un bail (une seule reprise : la mise à jour est conditionnée au statut) et
   * relit ses lignes. null si aucune mission n'attend de réponse.
   */
  static async rattacher(db: ClientMissionCarte, o: { userId: string; horloge?: () => number; champ?: string; cle?: string }): Promise<{ port: PortFacturationSupabase; reprise: Record<string, unknown> } | null> {
    const lu = await db.from('agent_missions').select('id, criteres, etat').eq('user_id', o.userId).eq('type', 'mission_carte')
      .eq('statut', 'attente_utilisateur').order('cree_le', { ascending: false }).limit(1);
    if (lu.error) throw new Error(`lecture de la mission : ${lu.error.message ?? 'erreur'}`);
    const m = Array.isArray(lu.data) ? lu.data[0] as { id?: unknown; criteres?: Record<string, unknown> | null; etat?: Record<string, unknown> | null } | undefined : undefined;
    if (!m || !estUuid(m.id)) return null;
    const reprise = m.etat?.[CLE_REPRISE];
    if (!reprise || typeof reprise !== 'object' || Array.isArray(reprise)) return null;
    // Phase 3 : la réponse doit viser CETTE mission (carte) et la donnée qu'elle attend ; sinon rien n'est repris.
    const attendu = (reprise as { saisie?: { champ?: unknown } }).saisie?.champ;
    if (o.champ !== undefined && attendu !== o.champ) return null;
    if (o.cle !== undefined && m.criteres?.cle_mission !== o.cle) return null;
    const maintenant = (o.horloge ?? Date.now)();
    const port = new PortFacturationSupabase(db, {
      userId: o.userId, cleMission: typeof m.criteres?.cle_mission === 'string' ? m.criteres.cle_mission : '', objectif: '',
      adresse: typeof m.criteres?.adresse === 'string' ? m.criteres.adresse : null, horloge: o.horloge,
    });
    port.missionId = m.id;
    port.appels.push('agent_missions.reprise');
    const r = await db.from('agent_missions').update({
      statut: 'en_cours', question_en_attente: null, bail_jusqu_a: new Date(maintenant + BAIL_MISSION_CARTE_MS).toISOString(), worker: TRAVAILLEUR_MISSION_CARTE,
    }).eq('id', m.id).eq('statut', 'attente_utilisateur').select('id');
    if (r.error || !Array.isArray(r.data) || r.data.length !== 1) return null; // déjà reprise (double envoi) ou close
    await port.recharger();
    return { port, reprise: reprise as Record<string, unknown> };
  }

  async cloturer(): Promise<BilanCloture> {
    if (!this.missionId) throw new Error('MISSION_NON_RESERVEE');
    await this.rpc('mission_carte_cloturer', { p_mission_id: this.missionId, p_rapport: null });
    await this.recharger();
    const { data, error } = await this.db.from('agent_missions')
      .select('jetons_reserves, jetons_consommes, jetons_perte_absorbee').eq('id', this.missionId).single();
    if (error) throw new Error(`lecture de la mission : ${error.message ?? 'erreur'}`);
    const reserve = Number(data?.jetons_reserves) || 0;
    const consomme = Number(data?.jetons_consommes) || 0;
    const lignes = [...this.lignes.values()].map((x) => x.e);
    return {
      lignes,
      totalDebite: consomme,
      totalRembourse: lignes.reduce((s, l) => s + l.jetonsRembourses, 0),
      perteAbsorbee: Number(data?.jetons_perte_absorbee) || 0,
      reserve,
      rendu: Math.max(0, reserve - consomme),
    };
  }
}
