// supabase/functions/_shared/rendu/executeurs.ts
// =============================================================================
// IMAGES-1 — EXÉCUTANTS DE RENDU derrière une interface unique `ExecuteurRendu`.
// -----------------------------------------------------------------------------
//   · `ExecuteurPcAlbe` : l'existant. Le travail entre dans la file `studio_jobs` (type « image ») ; la machine de
//     rendu du PC d'Albé (worker du Studio, Unreal) le prend, le calcule et dépose les images dans le bucket privé
//     `studio-rendus`. Rien ne change pour le worker.
//   · `ExecuteurRunPod` : PRÊT MAIS INACTIF. Sans RUNPOD_API_KEY et RUNPOD_ENDPOINT_ID il se déclare indisponible et
//     n'émet AUCUN appel. Contrat de l'endpoint (à construire côté Studio le jour du lancement, journal § 7) :
//       POST {base}/{endpoint}/run    { input: { commande_id, source_travail_id, user_id, options } } → { id, status }
//       GET  {base}/{endpoint}/status/{id} → { status, executionTime?, delayTime?, output?: { images: [{ vue, chemin }],
//                                               vues_non_produites?: string[] }, error? }
//       POST {base}/{endpoint}/cancel/{id}
//     Le gestionnaire RunPod lit la fiche du travail de départ et dépose les images avec SES propres secrets (jamais
//     transmis dans la requête) sous studio-rendus/<user_id>/<commande_id>/…
//     Tests : `fetch` SIMULÉ (executeurs.test.ts) ; aucun appel réel n'a jamais été fait.
// Module PUR (fetch et ports injectés) : testable sous Node.
// =============================================================================
import type { AmbianceImage, NomExecuteur } from './commandeImage.ts';
import type { PreparerRenouvellement } from './renouvellementDepot.ts';

type Obj = Record<string, unknown>;

export type StatutExecution = 'en_file' | 'en_cours' | 'termine' | 'echec' | 'annule';

export interface EtatExecution {
  statut: StatutExecution;
  progression: number | null;
  etape: string | null;
  /** Images livrées (chemins dans studio-rendus). */
  images: { vue: string; chemin: string }[];
  vuesNonProduites: string[];
  erreur: string | null;
  /** Coût fournisseur réel (euros) quand l'exécutant le connaît ; null sinon (PC d'Albé : estimation seulement). */
  coutReelEur: number | null;
  /** MISSION-IMAGES-1 — résultat BRUT du travail terminé (PC d'Albé ; film : video_path, qualite_rendu…). Absent : inconnu. */
  resultat?: Obj | null;
}

export interface TravailRendu {
  commandeId: string;
  userId: string;
  conversationId: string | null;
  sourceTravailId: string;
  fiche: Obj;
  options: Obj;
}

export type Disponibilite = { ok: true } | { ok: false; raison: string };

export interface ExecuteurRendu {
  readonly nom: NomExecuteur;
  disponibilite(): Disponibilite;
  soumettre(t: TravailRendu): Promise<{ ref: string }>;
  etat(ref: string, userId: string): Promise<EtatExecution>;
  annuler(ref: string, userId: string): Promise<void>;
}

/** Un chemin livré n'est accepté que s'il est dans le dossier du client (jamais d'URL signée sur le fichier d'autrui). */
export function cheminDuClient(chemin: unknown, userId: string): chemin is string {
  return typeof chemin === 'string' && chemin.startsWith(`${userId}/`) && !chemin.includes('..') && chemin.length <= 400;
}

function imagesDepuis(liste: unknown, userId: string): { vue: string; chemin: string }[] {
  if (!Array.isArray(liste)) return [];
  const out: { vue: string; chemin: string }[] = [];
  for (const i of liste as Obj[]) {
    const chemin = i?.['jpeg_path'] ?? i?.['chemin'];
    if (typeof i?.['vue'] === 'string' && cheminDuClient(chemin, userId)) out.push({ vue: i['vue'] as string, chemin });
  }
  return out;
}

const chaines = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []);

// ── PC d'Albé : file studio_jobs (existant) ─────────────────────────────────

export interface LigneStudioJob {
  id: string;
  user_id: string;
  statut: 'en_attente' | 'en_cours' | 'termine' | 'echec' | 'annule';
  progression: number | null;
  etape: string | null;
  resultat: Obj | null;
  erreur: string | null;
}

export interface PortFileStudio {
  /** Insère un travail « image » (client de l'UTILISATEUR : RLS, déclencheur de protection, plafond de 2 actifs). */
  inserer(l: { user_id: string; conversation_id: string | null; type: 'image' | 'film'; fiche: Obj; options: Obj }): Promise<string>;
  lire(id: string, userId: string): Promise<LigneStudioJob | null>;
  /** Annulation par le propriétaire (seule transition permise au client). */
  annuler(id: string, userId: string): Promise<void>;
}

export class ExecuteurPcAlbe implements ExecuteurRendu {
  readonly nom = 'pc_albe' as const;
  constructor(private readonly file: PortFileStudio) {}
  disponibilite(): Disponibilite { return { ok: true }; }

  async soumettre(t: TravailRendu): Promise<{ ref: string }> {
    // La fiche porte la commande : le worker l'ignore, le suivi (et un humain) la retrouvent.
    // MAQUETTE-EXPORT : commande depuis la maquette (fiche.maquette_architecte) → aucun travail de départ à citer.
    const fiche = { ...t.fiche, commande_rendu_id: t.commandeId, ...(t.fiche['maquette_architecte'] ? {} : { source_travail_id: t.sourceTravailId }) };
    // MISSION-IMAGES-1 : une commande de FILM (options.livrable = 'film') entre dans la file comme un travail « film » ;
    // `livrable` et `bon_mission` sont des clés de la COMMANDE (rendu_commandes), pas du worker : jamais envoyées à
    // studio_jobs (la base refuse toute clé inconnue, _studio_job_options_valides). Commande d'avant : options intactes.
    const film = t.options['livrable'] === 'film';
    const { livrable: _l, bon_mission: _b, ...optionsTravail } = t.options;
    const propres = film || 'bon_mission' in t.options ? optionsTravail : t.options;
    const id = await this.file.inserer({ user_id: t.userId, conversation_id: t.conversationId, type: film ? 'film' : 'image', fiche, options: propres });
    return { ref: id };
  }

  async etat(ref: string, userId: string): Promise<EtatExecution> {
    const l = await this.file.lire(ref, userId);
    if (!l) return { statut: 'echec', progression: null, etape: null, images: [], vuesNonProduites: [], erreur: 'Travail de rendu introuvable.', coutReelEur: null };
    const statut: StatutExecution = l.statut === 'en_attente' ? 'en_file' : l.statut;
    return {
      statut, progression: l.progression, etape: l.etape,
      images: statut === 'termine' ? imagesDepuis(l.resultat?.['images'], userId) : [],
      vuesNonProduites: chaines(l.resultat?.['vues_non_produites']),
      erreur: l.erreur, coutReelEur: null,
      ...(statut === 'termine' ? { resultat: l.resultat ?? null } : {}),
    };
  }

  async annuler(ref: string, userId: string): Promise<void> { await this.file.annuler(ref, userId); }
}

// ── RunPod (prêt, inactif sans clé) ─────────────────────────────────────────

export interface ConfigRunPod {
  apiKey: string | null;
  endpointId: string | null;
  baseUrl?: string;
  /** Prix du GPU choisi, en dollars par seconde (hypothèse : 4090 PRO à 1,34 $/h ≈ 0,000372 $/s). */
  usdParSeconde: number;
  usdVersEur: number;
}

/** Lit la configuration dans l'environnement (noms seulement : aucune valeur n'est écrite dans le code). */
export function configRunPodDepuis(env: (k: string) => string | undefined): ConfigRunPod {
  const prix = Number(env('RUNPOD_USD_PAR_SECONDE'));
  return {
    apiKey: env('RUNPOD_API_KEY') || null,
    endpointId: env('RUNPOD_ENDPOINT_ID') || null,
    baseUrl: env('RUNPOD_BASE_URL') || undefined,
    usdParSeconde: Number.isFinite(prix) && prix > 0 ? prix : 1.34 / 3600,
    usdVersEur: 0.95,
  };
}

/**
 * IMAGES-2 — contrat de la machine louée (Studio : cloud-render-worker/commande_rendu.py). L'entrée ne porte que des
 * DONNÉES (fiche de l'aperçu, options) et une URL signée de TÉLÉVERSEMENT par vue : la machine n'a aucun secret
 * Supabase ; elle dépose `image-<vue>.jpg` sous `<user_id>/<commande_id>/` et répond
 * `{ images: [{ vue, chemin }], vues_non_produites: [vue], raisons }`.
 */
export const CONTRAT_COMMANDE_RUNPOD = 'mimmoza-rendu-commande-v1';
export interface DepotVue { vue: string; chemin: string; url: string }
/** Prépare les URL signées de dépôt (stockage studio-rendus). Absent : aucune URL ; la machine refuse alors la commande. */
export type PreparerDepots = (t: TravailRendu, vues: readonly string[]) => Promise<DepotVue[]>;
export const cheminImageCommande = (userId: string, commandeId: string, vue: string): string => `${userId}/${commandeId}/image-${vue}.jpg`;

const ETATS_RUNPOD: Record<string, StatutExecution> = {
  IN_QUEUE: 'en_file', IN_PROGRESS: 'en_cours', COMPLETED: 'termine', FAILED: 'echec', TIMED_OUT: 'echec', CANCELLED: 'annule',
};

export class ExecuteurRunPod implements ExecuteurRendu {
  readonly nom = 'runpod' as const;
  constructor(
    private readonly config: ConfigRunPod,
    private readonly fetchImpl: typeof fetch,
    private readonly preparerDepots?: PreparerDepots,
    /** IMAGES-3 — capacité de renouvellement des URL de dépôt (2 h chez Supabase ; voir renouvellementDepot.ts). */
    private readonly preparerRenouvellement?: PreparerRenouvellement,
  ) {}

  disponibilite(): Disponibilite {
    if (!this.config.apiKey || !this.config.endpointId) return { ok: false, raison: 'Rendu sur GPU loué non configuré (clé ou endpoint absent).' };
    if (!/^[A-Za-z0-9_-]{4,80}$/.test(this.config.endpointId)) return { ok: false, raison: 'Identifiant d’endpoint de rendu invalide.' };
    return { ok: true };
  }

  private url(chemin: string): string {
    return `${(this.config.baseUrl ?? 'https://api.runpod.ai/v2').replace(/\/+$/, '')}/${this.config.endpointId}/${chemin}`;
  }

  private async appel(methode: 'GET' | 'POST', chemin: string, corps?: Obj): Promise<Obj> {
    const d = this.disponibilite();
    if (!d.ok) throw new Error(d.raison);
    const r = await this.fetchImpl(this.url(chemin), {
      method: methode,
      headers: { Authorization: `Bearer ${this.config.apiKey}`, 'Content-Type': 'application/json' },
      body: corps ? JSON.stringify(corps) : undefined,
    });
    const texte = await r.text();
    if (!r.ok) throw new Error(`Service de rendu : réponse ${r.status}`);
    try { return JSON.parse(texte) as Obj; } catch { throw new Error('Service de rendu : réponse illisible'); }
  }

  async soumettre(t: TravailRendu): Promise<{ ref: string }> {
    const d = this.disponibilite();
    if (!d.ok) throw new Error(d.raison);
    // IMAGES-2 : contrat de la machine louée (données + URL signées de dépôt ; voir CONTRAT_COMMANDE_RUNPOD).
    const vues = chaines(t.options['vues']);
    const depots = this.preparerDepots ? await this.preparerDepots(t, vues) : [];
    const renouvellement = this.preparerRenouvellement ? await this.preparerRenouvellement(t, vues) : null;
    const r = await this.appel('POST', 'run', {
      input: {
        contrat: CONTRAT_COMMANDE_RUNPOD, commande_id: t.commandeId, source_travail_id: t.sourceTravailId, user_id: t.userId,
        options: t.options, fiche: t.fiche, depots, ...(renouvellement ? { renouvellement } : {}),
      },
    });
    const id = r['id'];
    if (typeof id !== 'string' || !/^[A-Za-z0-9_-]{1,200}$/.test(id)) throw new Error('Service de rendu : identifiant de travail absent');
    return { ref: id };
  }

  async etat(ref: string, userId: string): Promise<EtatExecution> {
    const r = await this.appel('GET', `status/${encodeURIComponent(ref)}`);
    const statut = ETATS_RUNPOD[String(r['status'])] ?? 'en_cours';
    const sortie = (r['output'] && typeof r['output'] === 'object' ? r['output'] : {}) as Obj;
    // Facturation RunPod : du démarrage du worker à son arrêt, à la seconde. executionTime (ms) en est la part de
    // calcul ; le démarrage à froid n'y est pas : coût réel = ESTIMATION à rapprocher de la facture RunPod.
    const ms = Number(r['executionTime']);
    const coutReelEur = Number.isFinite(ms) && ms >= 0
      ? Math.round(Math.ceil(ms / 1000) * this.config.usdParSeconde * this.config.usdVersEur * 10000) / 10000
      : null;
    return {
      statut, progression: statut === 'termine' ? 100 : null,
      etape: statut === 'en_file' ? 'En attente d’une machine de rendu' : statut === 'en_cours' ? 'Rendu en cours' : null,
      images: statut === 'termine' ? imagesDepuis(sortie['images'], userId) : [],
      vuesNonProduites: chaines(sortie['vues_non_produites']),
      erreur: statut === 'echec' || statut === 'annule' ? 'Le rendu sur la machine louée n’a pas abouti.' : null,
      coutReelEur,
    };
  }

  async annuler(ref: string): Promise<void> { await this.appel('POST', `cancel/${encodeURIComponent(ref)}`); }
}

/**
 * Exécutant des NOUVELLES commandes. RENDU_EXECUTEUR=runpod ET RunPod configuré → RunPod ; sinon PC d'Albé (le
 * repli est dit dans `note`). Le suivi d'une commande passe TOUJOURS par l'exécutant qui l'a reçue.
 */
export function choisirExecuteur(souhait: string | undefined, executeurs: Record<NomExecuteur, ExecuteurRendu>): { executeur: ExecuteurRendu; note: string | null } {
  if (souhait === 'runpod') {
    const d = executeurs.runpod.disponibilite();
    if (d.ok) return { executeur: executeurs.runpod, note: null };
    return { executeur: executeurs.pc_albe, note: `Machine louée indisponible (${d.raison}) : rendu sur la machine de rendu habituelle.` };
  }
  return { executeur: executeurs.pc_albe, note: null };
}

/**
 * INTEGRATION-8 — ce que chaque exécutant sait PRODUIRE en 4K, pour que le site ne propose rien d'autre.
 * `null` : aucune restriction connue au-delà du catalogue (PC d'Albé : comportement d'avant, inchangé).
 * RunPod : compilateur de la maquette du Studio (IMAGES-3, `cloud-render-worker/compilateur/compilationVue.ts`,
 * VUES_COMPILABLES) — face et les deux trois-quarts ; ambiances jour et crépuscule (« fin de journée » refusée).
 * Le worker refuse de toute façon le reste (vue non produite, non débitée) : ceci évite seulement l'attente pour rien.
 */
export interface CapacitesExecuteur { vues: readonly string[]; ambiances: readonly AmbianceImage[] }
export const CAPACITES_RUNPOD: CapacitesExecuteur = {
  vues: ['face', 'trois_quarts_gauche', 'trois_quarts_droite'],
  ambiances: ['jour', 'crepuscule'],
};
export function capacitesExecuteur(nom: NomExecuteur): CapacitesExecuteur | null {
  return nom === 'runpod' ? CAPACITES_RUNPOD : null;
}
