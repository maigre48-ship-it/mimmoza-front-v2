// supabase/functions/_shared/projet/graphe.ts
// =============================================================================
// Project Core — contrôle du format ProjectGraph côté serveur (T1.3, équipe A)
// -----------------------------------------------------------------------------
// CONTRAT : ProjectGraph v1, dont la source est dans le Studio
// (mimmozia-studio/src/core/projectGraph : schema/project-graph.v1.schema.json, validate.ts,
// invariants.ts, hash.ts). Aucun fichier du Studio n'est recopié ici : les copies entre dépôts ne se
// modifient que depuis le Studio (règle § 0.1 de la feuille de route). Ce module contrôle ce que le
// serveur peut contrôler sans le schéma complet :
//   • l'ENVELOPPE : format, schemaVersion, clés de premier niveau admises, project, revision
//     (y compris R6 : previousNumber = number − 1), types des collections ;
//   • l'IDENTITÉ : project.id = projet, revision.number = révision du parent + 1.
// La validation COMPLÈTE (schéma JSON + invariants R1…R17b) s'y branche par `validateurComplet`
// quand le paquet esbuild du Studio sera importable par Deno (T1.2). Tant qu'il ne l'est pas, la
// réponse le dit : `invariants: 'non_verifies'` — jamais passé sous silence.
//
// VERSIONS : `schemaVersion` porte la majeure. v1 (« 1.0 ») est acceptée. v2 est PRÉPARÉE de façon
// additive (mêmes clés que v1 + levels, units, rooms, planning, authorizations, decisions, cf.
// ARCHITECTURE_CIBLE § 3.2) mais refusée tant que l'option `accepterV2` n'est pas activée : le schéma
// v2 est en cours d'écriture dans le Studio (branche mpp-projectgraph).
//
// EMPREINTE : SHA-256 du JSON canonique (clés triées, `undefined` omis), même définition que
// graphSha256 du Studio (vecteur de contrôle dans graphe.test.ts).
// =============================================================================

export type Obj = Record<string, unknown>;

export const FORMAT_PROJECT_GRAPH = 'mimmozia.project-graph';
export const TAILLE_MAX_EN_BASE = 1_000_000;       // au-delà : document rangé dans le stockage
export const TAILLE_MAX_ABSOLUE = 50_000_000;

export interface Probleme {
  readonly regle: string;
  readonly message: string;
}

export type EtatInvariants = 'ok' | 'non_verifies';

export interface ResultatValidation {
  readonly ok: boolean;
  readonly majeure: number | null;
  readonly schemaVersion: string | null;
  readonly erreurs: readonly Probleme[];
  readonly invariants: EtatInvariants;
}

/** Validation complète fournie plus tard par le paquet du Studio (T1.2). */
export type ValidateurComplet = (doc: Obj, majeure: number) => readonly Probleme[];

export interface OptionsValidation {
  readonly accepterV2?: boolean;
  readonly validateurComplet?: ValidateurComplet;
}

const CLES_V1: readonly string[] = [
  'format', 'schemaVersion', 'project', 'revision', 'spatialReferences', 'sources', 'assumptions',
  'externalRefs', 'parcels', 'planDocuments', 'buildings', 'regulation', 'economicModels', 'scenarios',
  'derived', 'extensions',
];
const CLES_V2_AJOUTEES: readonly string[] = ['levels', 'units', 'rooms', 'planning', 'authorizations', 'decisions'];
const CLES_OBJET: readonly string[] = ['regulation', 'extensions'];

/** Clés de premier niveau admises par majeure. Une majeure absente de cette table est refusée. */
export const CLES_PAR_MAJEURE: Readonly<Record<number, readonly string[]>> = {
  1: CLES_V1,
  2: [...CLES_V1, ...CLES_V2_AJOUTEES],
};
/** Plus haute mineure acceptée en écriture par majeure (règle du Studio : une mineure supérieure ne s'écrit jamais). */
const MINEURE_MAX: Readonly<Record<number, number>> = { 1: 0, 2: 0 };

const RE_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const RE_HORODATAGE = /^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}(\.[0-9]+)?(Z|[+-][0-9]{2}:[0-9]{2})$/;
const RE_ID_ENTITE = /^[a-z]{2,4}_[A-Za-z0-9_-]{1,64}$/;

export function estObjet(v: unknown): v is Obj {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

export function estUuid(v: unknown): v is string {
  return typeof v === 'string' && RE_UUID.test(v);
}

function horodatageValide(v: unknown): boolean {
  return typeof v === 'string' && RE_HORODATAGE.test(v) && Number.isFinite(Date.parse(v));
}

/** Lit la majeure et la mineure de `schemaVersion` (« 1.0 », « 2.0 » ; « 2 » seul admis pour la v2). */
export function lireSchemaVersion(v: unknown): { majeure: number; mineure: number } | null {
  if (typeof v === 'number' && Number.isInteger(v) && v === 2) return { majeure: 2, mineure: 0 };
  if (typeof v !== 'string') return null;
  const m = /^([1-9][0-9]*)(?:\.(0|[1-9][0-9]*))?$/.exec(v);
  if (!m) return null;
  const majeure = Number(m[1]);
  if (majeure === 1 && m[2] === undefined) return null; // la v1 exige MAJEURE.MINEURE
  return { majeure, mineure: m[2] === undefined ? 0 : Number(m[2]) };
}

/** Contrôle de l'enveloppe ProjectGraph (et validation complète si elle est branchée). */
export function validerGraphe(doc: unknown, options: OptionsValidation = {}): ResultatValidation {
  const erreurs: Probleme[] = [];
  const E = (regle: string, message: string) => { erreurs.push({ regle, message }); };
  const refus = (majeure: number | null, sv: string | null): ResultatValidation =>
    ({ ok: false, majeure, schemaVersion: sv, erreurs, invariants: 'non_verifies' });

  if (!estObjet(doc)) { E('FORMAT', 'document JSON objet attendu'); return refus(null, null); }
  if (doc['format'] !== FORMAT_PROJECT_GRAPH) E('FORMAT', `format ${String(doc['format'])} inconnu (attendu ${FORMAT_PROJECT_GRAPH})`);

  const sv = lireSchemaVersion(doc['schemaVersion']);
  const svTexte = doc['schemaVersion'] === undefined ? null : String(doc['schemaVersion']);
  if (!sv) { E('VERSION', 'schemaVersion absente ou mal formée (attendu « 1.0 »)'); return refus(null, svTexte); }
  const cles = CLES_PAR_MAJEURE[sv.majeure];
  if (!cles) { E('VERSION', `version majeure ${sv.majeure} non prise en charge`); return refus(sv.majeure, svTexte); }
  if (sv.majeure === 2 && !options.accepterV2) {
    E('VERSION', 'ProjectGraph v2 préparé mais pas encore activé côté serveur (schéma v2 en cours de validation dans le Studio)');
    return refus(2, svTexte);
  }
  if (sv.mineure > (MINEURE_MAX[sv.majeure] ?? 0)) {
    E('VERSION', `version ${sv.majeure}.${sv.mineure} supérieure à la version prise en charge ${sv.majeure}.${MINEURE_MAX[sv.majeure] ?? 0} : écriture refusée`);
  }
  if (erreurs.length) return refus(sv.majeure, svTexte);

  for (const k of Object.keys(doc)) {
    if (!cles.includes(k)) E('SCHÉMA', `clé de premier niveau inconnue : ${k}`);
  }
  for (const k of cles) {
    if (k === 'format' || k === 'schemaVersion' || k === 'project' || k === 'revision') continue;
    if (doc[k] === undefined) continue;
    if (CLES_OBJET.includes(k)) { if (!estObjet(doc[k])) E('SCHÉMA', `${k} : objet attendu`); }
    else if (!Array.isArray(doc[k])) E('SCHÉMA', `${k} : tableau attendu`);
  }

  const p = doc['project'];
  if (!estObjet(p)) E('SCHÉMA', 'project : objet attendu');
  else {
    if (!estUuid(p['id'])) E('SCHÉMA', 'project.id : uuid attendu');
    if (typeof p['name'] !== 'string' || p['name'].length < 1 || p['name'].length > 4000) E('SCHÉMA', 'project.name : texte de 1 à 4000 caractères attendu');
    if (!horodatageValide(p['createdAt'])) E('SCHÉMA', 'project.createdAt : horodatage ISO 8601 attendu');
  }

  const r = doc['revision'];
  if (!estObjet(r)) E('SCHÉMA', 'revision : objet attendu');
  else {
    const n = r['number'];
    const prev = r['previousNumber'];
    if (typeof n !== 'number' || !Number.isInteger(n) || n < 1) E('SCHÉMA', 'revision.number : entier ≥ 1 attendu');
    if (!(prev === null || (typeof prev === 'number' && Number.isInteger(prev) && prev >= 1))) E('SCHÉMA', 'revision.previousNumber : null ou entier ≥ 1 attendu');
    if (typeof n === 'number' && n === 1 && prev !== null) E('R6-révision', 'la révision 1 n\'a pas de révision précédente');
    if (typeof n === 'number' && n > 1 && prev !== n - 1) E('R6-révision', 'previousNumber incohérent avec number (attendu number − 1)');
    if (!horodatageValide(r['createdAt'])) E('SCHÉMA', 'revision.createdAt : horodatage ISO 8601 attendu');
    const removed = r['removedIds'];
    if (removed !== undefined) {
      if (!Array.isArray(removed) || removed.some((x) => typeof x !== 'string')) E('SCHÉMA', 'revision.removedIds : tableau de chaînes attendu');
      else if (new Set(removed).size !== removed.length) E('SCHÉMA', 'revision.removedIds : doublons');
    }
    for (const k of Object.keys(r)) {
      if (!['number', 'previousNumber', 'createdAt', 'author', 'note', 'removedIds'].includes(k)) E('SCHÉMA', `revision : clé inconnue ${k}`);
    }
    if (estObjet(p) && horodatageValide(p['createdAt']) && horodatageValide(r['createdAt'])
        && Date.parse(String(r['createdAt'])) < Date.parse(String(p['createdAt']))) {
      E('R13-chronologie', 'révision antérieure à la création du projet');
    }
  }

  if (erreurs.length) return refus(sv.majeure, svTexte);

  if (options.validateurComplet) {
    const complet = options.validateurComplet(doc, sv.majeure);
    if (complet.length) { erreurs.push(...complet); return refus(sv.majeure, svTexte); }
    return { ok: true, majeure: sv.majeure, schemaVersion: svTexte, erreurs: [], invariants: 'ok' };
  }
  return { ok: true, majeure: sv.majeure, schemaVersion: svTexte, erreurs: [], invariants: 'non_verifies' };
}

/** JSON canonique : clés triées (ordre des unités UTF-16, comme Array.prototype.sort), `undefined` omis. */
export function jsonCanonique(v: unknown): string {
  const normaliser = (x: unknown): unknown => {
    if (Array.isArray(x)) return x.map(normaliser);
    if (x !== null && typeof x === 'object') {
      const o: Obj = {};
      for (const k of Object.keys(x as Obj).sort()) {
        const val = (x as Obj)[k];
        if (val !== undefined) o[k] = normaliser(val);
      }
      return o;
    }
    return x;
  };
  return JSON.stringify(normaliser(v));
}

export async function sha256Hex(texte: string): Promise<string> {
  const subtle = globalThis.crypto?.subtle;
  if (!subtle) throw new Error('Web Crypto indisponible');
  const h = await subtle.digest('SHA-256', new TextEncoder().encode(texte));
  return Array.from(new Uint8Array(h), (b) => b.toString(16).padStart(2, '0')).join('');
}

/** Empreinte du document complet (= graphSha256 du Studio). */
export function empreinteGraphe(doc: unknown): Promise<string> {
  return sha256Hex(jsonCanonique(doc));
}

/** Empreinte du CONTENU (sans le bloc `revision`) : deux versions de même contenu ont la même. */
export function empreinteContenu(doc: Obj): Promise<string> {
  const reste: Obj = { ...doc };
  delete reste['revision'];
  return sha256Hex(jsonCanonique(reste));
}

/** Tous les identifiants d'entité (clé `id` à préfixe typé, ex. bld_…, scn_…) présents dans le document. */
export function identifiantsEntites(doc: unknown): Set<string> {
  const ids = new Set<string>();
  const parcourir = (x: unknown) => {
    if (Array.isArray(x)) { for (const e of x) parcourir(e); return; }
    if (!estObjet(x)) return;
    const id = x['id'];
    if (typeof id === 'string' && RE_ID_ENTITE.test(id)) ids.add(id);
    for (const [k, v] of Object.entries(x)) if (k !== 'project' && k !== 'revision') parcourir(v);
  };
  for (const [k, v] of Object.entries(estObjet(doc) ? doc : {})) if (k !== 'project' && k !== 'revision') parcourir(v);
  return ids;
}

/**
 * Nouveau document à partir d'un ancien contenu : on garde tout sauf le bloc `revision`, qui est
 * réécrit (numéro = révision du parent + 1). `removedIds` liste les entités présentes dans le parent
 * et absentes du contenu repris (exigence R11 : toute disparition d'identifiant doit être déclarée).
 */
export function rebaserGraphe(source: Obj, parent: Obj | null, revisionParent: number | null, horodatage: string, note: string): Obj {
  const idsParent = parent ? identifiantsEntites(parent) : new Set<string>();
  const idsSource = identifiantsEntites(source);
  const retires = [...idsParent].filter((id) => !idsSource.has(id)).sort();
  const revision: Obj = {
    number: (revisionParent ?? 0) + 1,
    previousNumber: revisionParent,
    createdAt: horodatage,
    note: note.slice(0, 4000),
  };
  if (retires.length) revision['removedIds'] = retires;
  return { ...source, revision };
}

/** Document initial minimal (révision 1) quand l'appelant n'en fournit pas. Valide au schéma v1. */
export function grapheInitial(projetId: string, nom: string, horodatage: string): Obj {
  return {
    format: FORMAT_PROJECT_GRAPH,
    schemaVersion: '1.0',
    project: { id: projetId, name: nom, createdAt: horodatage },
    revision: { number: 1, previousNumber: null, createdAt: horodatage },
  };
}
