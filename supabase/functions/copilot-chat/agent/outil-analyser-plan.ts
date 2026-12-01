// supabase/functions/copilot-chat/agent/outil-analyser-plan.ts
// =============================================================================
// Intégration MPP 2 — outil du chat `analyser_plan` (import de plans du Studio, journal IMPORT-PLANS § 7).
//
// · Définition vue par le modèle : COPIE de OUTIL_ANALYSER_PLAN (mimmozia-studio/src/core/importPlans/outilChat.ts),
//   vérifiée contre le paquet copié (_shared/importPlans/importPlans.mjs) par outil-analyser-plan.test.ts. copilot-chat
//   n'importe PAS le paquet (2,8 Mo) : la lecture se fait dans l'Edge dédiée import-plans-v1.
// · Famille BIM-17 : outil du nouveau Mimmo, éteint tant que COPILOT_MIMMO_BIM17 n'est pas « actif » (NOMS_OUTILS_BIM17).
// · Appel : import-plans-v1 sous le JWT de l'UTILISATEUR (jamais la clé de service), clé publique en `apikey`.
// · Sortie : `mimmoza_plan` (carte avec SVG) va à l'interface ; le modèle reçoit la même sortie SANS la carte ni la
//   maquette complète (sortiePourModele) — il n'a ni à recopier un bloc, ni à lire du SVG.
// Module pur (fetch injecté) : testé sous Node par l'adaptateur Deno.
// Intégration MPP 3 : une planche lourde est confiée par import-plans-v1 au service moteur (file moteur_jobs) ; la
// sortie porte alors `data.service_moteur` (état honnête) et aucune carte ; la consigne n° 16 dit comment en parler.
// =============================================================================
import type { OutilDef, ResultatOutil } from './types.ts';

export const OUTIL_ANALYSER_PLAN = 'analyser_plan';
export const FONCTION_IMPORT_PLANS = 'import-plans-v1';

export const OUTIL_ANALYSER_PLAN_DEF: OutilDef = {
  name: OUTIL_ANALYSER_PLAN,
  description:
    'Lit un PLAN joint au chat (DXF, ou PDF issu d’un logiciel de dessin ; un DWG ou un scan reçoit un diagnostic et la question utile) ' +
    'et en tire un plan reconnu : niveaux, murs, ouvertures, pièces et surfaces, chaque valeur avec sa nature (mesurée, lue, déduite, hypothèse), ' +
    'les incertitudes et les questions à poser (hauteur sous plafond, nombre de niveaux, épaisseur des planchers…). Enregistre le résultat comme ' +
    'nouvelle version du projet (maquette ModeleBatiment + ProjectGraph v2) dont découlent quantitatif, chiffrage, IFC, plans et bilan. ' +
    'À appeler dès qu’un plan est joint. Ne complète jamais une dimension manquante : pose les questions rendues, puis rappelle l’outil avec les réponses.',
  input_schema: {
    type: 'object',
    additionalProperties: false,
    required: ['pieces_jointes'],
    properties: {
      pieces_jointes: {
        type: 'array', minItems: 1, maxItems: 12,
        description: 'Chemins Storage (bucket copilot-pieces-jointes) des fichiers du même bâtiment : un plan par niveau, ou un PDF de plusieurs pages.',
        items: { type: 'string', minLength: 3, maxLength: 300 },
      },
      adresse: { type: 'string', maxLength: 300, description: 'Adresse ou parcelle du projet, si l’utilisateur l’a donnée.' },
      reponses: {
        type: 'object', additionalProperties: false, description: 'Réponses de l’utilisateur aux questions d’un appel précédent.',
        properties: {
          hauteurSousPlafondM: { type: 'number', minimum: 1.8, maximum: 8 },
          epaisseurDalleM: { type: 'number', minimum: 0.1, maximum: 0.6 },
          nombreNiveaux: { type: 'integer', minimum: 1, maximum: 30 },
          indexNiveauPlan: { type: 'integer', minimum: -3, maximum: 30 },
          denominateurEchelle: { type: 'integer', enum: [20, 25, 50, 75, 100, 125, 150, 200, 250, 500] },
          formeToit: { type: 'string', enum: ['plat', 'terrasse', 'deux_pans', 'quatre_pans'] },
        },
      },
      enregistrer: { type: 'boolean', description: 'Enregistrer la version du projet (défaut : oui quand le plan est exploitable ou partiel).' },
    },
  } as OutilDef['input_schema'],
  available_in_modes: ['quick', 'advanced', 'report'],
};

/** Consigne du prompt (règle 16 de la consigne d'agent BIM-17). */
export const CONSIGNE_ANALYSER_PLAN =
  '16. PLAN JOINT : quand le message signale un plan joint (DXF, DWG, PDF de plan, image de plan) avec son chemin, appelle analyser_plan '
  + '(pieces_jointes = ces chemins) AVANT de répondre. La carte du plan (aperçu, incertitudes, questions) s’affiche seule : ne recopie ni '
  + 'le plan ni ses chiffres en tableau ; résume en deux phrases ce qui est lu et ce qui est supposé. Pose d’abord les questions BLOQUANTES '
  + 'rendues par l’outil ; ne complète jamais une dimension manquante ; rappelle analyser_plan avec `reponses` quand l’utilisateur répond. '
  + 'Dis si le plan est enregistré comme version du projet, sinon pourquoi (rubrique enregistrement). '
  + 'PLANCHE LOURDE (rubrique service_moteur) : la lecture est confiée au service moteur et dépend du PC moteur ; dis l’état tel quel '
  + '(« en file », « en cours », « échec » avec sa raison), sans délai promis et sans décrire un plan non lu ; rappelle analyser_plan '
  + 'avec les mêmes chemins quand l’utilisateur demande où en est la lecture.';

type Obj = Record<string, unknown>;

export interface DependancesAppel {
  readonly url: string;
  /** Clé PUBLIQUE du projet (apikey), jamais la clé de service. */
  readonly apikey: string;
  /** En-tête Authorization de l'utilisateur (Bearer <JWT>). */
  readonly authHeader: string;
  readonly conversationId: string | null;
  readonly fetch?: typeof fetch;
  readonly timeoutMs?: number;
}

/** Appelle import-plans-v1 et rend une sortie d'outil (`mimmoza_plan` = carte pour l'interface). Ne lève pas. */
export async function executerAnalyserPlanDistant(input: Obj, d: DependancesAppel): Promise<ResultatOutil & { mimmoza_plan?: unknown }> {
  const source = 'import-plans';
  if (!d.authHeader || !/^Bearer\s+\S+/.test(d.authHeader)) return { status: 'error', source, message: 'Session requise pour lire un plan joint.' };
  const f = d.fetch ?? fetch;
  const corps = { ...input, ...(d.conversationId ? { conversation_id: d.conversationId } : {}) };
  let r: Response;
  try {
    r = await f(`${d.url.replace(/\/+$/, '')}/functions/v1/${FONCTION_IMPORT_PLANS}`, {
      method: 'POST',
      headers: { Authorization: d.authHeader, apikey: d.apikey, 'Content-Type': 'application/json' },
      body: JSON.stringify(corps),
      signal: AbortSignal.timeout(d.timeoutMs ?? 45_000),
    });
  } catch (e) {
    return { status: 'error', source, message: `Lecture du plan impossible (${e instanceof Error && e.name === 'TimeoutError' ? 'délai dépassé' : 'service injoignable'}).` };
  }
  const j = await r.json().catch(() => null) as Obj | null;
  if (!r.ok || !j || j['ok'] !== true) {
    const msg = typeof j?.['message'] === 'string' ? j['message'] as string : `HTTP ${r.status}`;
    return { status: r.status === 404 ? 'not_found' : 'error', source, message: `Plan non lu : ${msg}` };
  }
  const res = (j['resultat'] ?? {}) as Obj;
  const statut = ['ok', 'partial', 'not_found', 'error'].includes(String(res['status'])) ? res['status'] as ResultatOutil['status'] : 'error';
  return {
    status: statut, source,
    message: typeof res['message'] === 'string' ? res['message'] as string : 'Plan analysé.',
    data: (res['data'] ?? {}) as Obj,
    ...(j['mimmoza_plan'] ? { mimmoza_plan: j['mimmoza_plan'] } : {}),
  };
}

/** Ce que lit le MODÈLE : sans la carte (SVG) ni la maquette complète, remplacée par un résumé. */
export function sortiePourModele(output: unknown): unknown {
  if (!output || typeof output !== 'object') return output;
  const o = { ...(output as Obj) };
  const carte = o['mimmoza_plan'];
  delete o['mimmoza_plan'];
  const data = o['data'] && typeof o['data'] === 'object' ? { ...(o['data'] as Obj) } : null;
  if (data && data['modele'] && typeof data['modele'] === 'object') {
    const m = data['modele'] as Obj;
    data['modele'] = { resume: 'maquette ModeleBatiment construite (détail dans la version du projet)', niveaux: Array.isArray(m['niveaux']) ? m['niveaux'].length : m['niveaux'] ?? null };
  }
  if (data) o['data'] = data;
  if (carte) o['carte'] = 'carte du plan affichée à l’utilisateur (aperçu, incertitudes, questions) : ne la recopie pas';
  return o;
}

/** Pièce jointe par stockage, telle que reçue par copilot-chat. */
export interface RefPlan { readonly storagePath: string; readonly mediaType: string; readonly name?: string }

/**
 * Note ajoutée au message de l'utilisateur pour les plans joints (DXF, DWG, et PDF quand l'outil est disponible) :
 * le modèle a besoin du CHEMIN pour appeler analyser_plan. Sans l'outil (interrupteur éteint), la note le dit.
 */
export function notePlansJoints(refs: readonly RefPlan[], outilDisponible: boolean): string {
  const cao = refs.filter((r) => r.mediaType === 'image/vnd.dxf' || r.mediaType === 'image/vnd.dwg');
  const pdf = outilDisponible ? refs.filter((r) => r.mediaType === 'application/pdf') : [];
  if (!cao.length && !pdf.length) return '';
  const nom = (r: RefPlan) => (r.name?.trim() || r.storagePath.split('/').pop() || 'plan').replace(/[[\]]/g, '');
  const type = (r: RefPlan) => r.mediaType === 'image/vnd.dxf' ? 'DXF' : r.mediaType === 'image/vnd.dwg' ? 'DWG' : 'PDF';
  if (!outilDisponible) {
    return `\n\n[PLAN JOINT : ${cao.map((r) => `${nom(r)} (${type(r)})`).join(', ')}. La lecture des plans par Mimmo n’est pas activée sur ce service : `
      + 'le fichier n’est pas lu ici. Dis-le simplement ; ne décris pas un plan que tu n’as pas lu.]';
  }
  const lignes = [...cao, ...pdf].map((r) => `${nom(r)} (${type(r)}) : ${r.storagePath}`);
  return `\n\n[PLAN(S) JOINT(S) — chemins pour analyser_plan${pdf.length ? ' (un PDF n’est un plan que s’il en montre un)' : ''} : ${lignes.join(' ; ')}]`;
}
