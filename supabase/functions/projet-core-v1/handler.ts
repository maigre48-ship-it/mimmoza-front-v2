// supabase/functions/projet-core-v1/handler.ts
// =============================================================================
// projet-core-v1 — Project State Manager + Version Manager (T1.3, équipe A)
// -----------------------------------------------------------------------------
// Logique pure, sans Deno ni réseau : `traiterRequete` reçoit le client de l'UTILISATEUR (JWT déjà
// vérifié par index.ts) et son identifiant. Aucune clé de service : la RLS des migrations M1/M3 décide
// de ce que l'utilisateur voit et écrit. Un projet d'autrui répond 404, comme un projet inexistant.
//
// ROUTES (chemin après /functions/v1/projet-core-v1) :
//   POST /projets                          créer un projet (+ version 1)
//   GET  /projets/:id                      lire un projet et sa version courante
//   GET  /projets/:id/versions             lister les versions (sans les documents) et les jalons
//   GET  /projets/:id/versions/:n          lire une version (avec son document)
//   POST /projets/:id/versions             créer une version   { parentN, graphe, libelle?, origine?, modeleRef?, note? }
//   POST /projets/:id/variantes            créer une variante  { depuisN, branche, graphe?, libelle? }
//   POST /projets/:id/restaurer            restaurer           { n, branche?, libelle? } → NOUVELLE version, rien d'écrasé
//   POST /versions/:versionId/jalon        poser un jalon      { libelle, type?, note? }
//
// RÉPONSES : JSON { ok: true, … } ou { ok: false, code, message, details? }.
//   400 requête invalide · 401 non authentifié · 404 introuvable · 409 conflit (la branche a avancé,
//   variante déjà existante) · 422 document refusé (motifs listés) · 500 erreur interne.
// =============================================================================
import {
  type Obj, type OptionsValidation, type ResultatValidation, TAILLE_MAX_ABSOLUE, TAILLE_MAX_EN_BASE,
  empreinteContenu, empreinteGraphe, estObjet, estUuid, grapheInitial, jsonCanonique, rebaserGraphe, validerGraphe,
} from '../_shared/projet/graphe.ts';
import {
  type ClientDb, ErreurDepot, deposerGraphe, grapheDeVersion, insererJalon, insererProjet, insererVersion,
  lireProjet, lireVersionParId, lireVersionParN, listerJalons, listerVersions, teteBranche,
} from '../_shared/projet/depot.ts';

export interface Dependances {
  readonly db: ClientDb;
  readonly userId: string;
  readonly maintenant?: () => Date;
  readonly nouvelUuid?: () => string;
  readonly validation?: OptionsValidation;
}

export const CORS: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
};

const ORIGINES = ['chat', 'mission', 'studio', 'moteur', 'utilisateur', 'import'];
const TYPES_JALON = ['jalon', 'validation', 'presentation', 'depot'];
const RE_BRANCHE = /^[a-z0-9][a-z0-9_-]{0,62}$/;
const RE_INSEE = /^[0-9][0-9AB][0-9]{3}$/;

class ErreurHttp extends Error {
  readonly statut: number;
  readonly code: string;
  readonly details: unknown;
  constructor(statut: number, code: string, message: string, details?: unknown) {
    super(message);
    this.statut = statut;
    this.code = code;
    this.details = details;
  }
}

function json(corps: unknown, statut = 200): Response {
  return new Response(JSON.stringify(corps), { status: statut, headers: { ...CORS, 'Content-Type': 'application/json; charset=utf-8' } });
}

function texte(v: unknown, champ: string, min: number, max: number, requis: boolean): string | null {
  if (v === undefined || v === null) {
    if (requis) throw new ErreurHttp(400, 'requete_invalide', `${champ} : obligatoire`);
    return null;
  }
  if (typeof v !== 'string') throw new ErreurHttp(400, 'requete_invalide', `${champ} : texte attendu`);
  const t = v.trim();
  if (t.length < min || t.length > max) throw new ErreurHttp(400, 'requete_invalide', `${champ} : ${min} à ${max} caractères`);
  return t;
}

function entierPositif(v: unknown, champ: string): number {
  if (typeof v !== 'number' || !Number.isInteger(v) || v < 1) throw new ErreurHttp(400, 'requete_invalide', `${champ} : entier ≥ 1 attendu`);
  return v;
}

function refusValidation(v: ResultatValidation): ErreurHttp {
  return new ErreurHttp(422, 'graphe_refuse', 'Document ProjectGraph refusé.', v.erreurs);
}

/** Traduit une erreur de la base (triggers, RLS) en réponse HTTP sans divulguer de détail interne. */
function traduireErreurDepot(e: ErreurDepot): ErreurHttp {
  if (e.code === '40001') return new ErreurHttp(409, 'conflit_version', e.message);
  if (e.code === '42501' || e.code === 'PGRST116') return new ErreurHttp(404, 'introuvable', 'Projet introuvable.');
  if (e.code === '23503') return new ErreurHttp(404, 'introuvable', 'Version introuvable dans ce projet.');
  if (e.code === '22023' || e.code === '23514') return new ErreurHttp(422, e.hint ?? 'donnee_refusee', e.message);
  if (e.code === '23505') return new ErreurHttp(409, 'doublon', e.message);
  return new ErreurHttp(500, 'erreur_interne', 'Erreur de la base de données.');
}

function verifierModeleRef(ref: unknown, userId: string, projetId: string): string | null {
  if (ref === undefined || ref === null) return null;
  if (typeof ref !== 'string' || ref.length > 500 || ref.includes('..') || !ref.startsWith(`${userId}/${projetId}/modeles/`)) {
    throw new ErreurHttp(400, 'requete_invalide', `modeleRef : chemin attendu sous ${userId}/${projetId}/modeles/`);
  }
  return ref;
}

async function projetOu404(d: Dependances, id: string): Promise<Obj> {
  if (!estUuid(id)) throw new ErreurHttp(404, 'introuvable', 'Projet introuvable.');
  const p = await lireProjet(d.db, id);
  if (!p) throw new ErreurHttp(404, 'introuvable', 'Projet introuvable.');
  return p;
}

/**
 * Valide puis enregistre une version. `parent` = null pour la première version.
 * Le contrôle d'identité (projet, numérotation de la lignée) est fait ici ET par le trigger SQL.
 */
async function enregistrerVersion(d: Dependances, projetId: string, graphe: unknown, parent: Obj | null, extra: {
  branche: string; libelle: string | null; origine: string; note: string | null; modeleRef: string | null; restaureDepuis?: string;
}): Promise<Obj> {
  const v = validerGraphe(graphe, d.validation);
  if (!v.ok) throw refusValidation(v);
  const doc = graphe as Obj;
  const proj = doc['project'] as Obj;
  const rev = doc['revision'] as Obj;
  const revParent = parent ? Number(parent['revision']) : null;
  const erreurs: { regle: string; message: string }[] = [];
  if (proj['id'] !== projetId) erreurs.push({ regle: 'IDENTITÉ', message: 'project.id différent du projet visé' });
  if (rev['number'] !== (revParent ?? 0) + 1) {
    erreurs.push({ regle: 'IDENTITÉ', message: `revision.number attendu : ${(revParent ?? 0) + 1} (révision du parent + 1)` });
  }
  if (rev['previousNumber'] !== revParent) erreurs.push({ regle: 'IDENTITÉ', message: `revision.previousNumber attendu : ${revParent}` });
  if (erreurs.length) throw new ErreurHttp(422, 'graphe_refuse', 'Document ProjectGraph refusé.', erreurs);

  const canon = jsonCanonique(doc);
  if (canon.length > TAILLE_MAX_ABSOLUE) throw new ErreurHttp(422, 'graphe_trop_gros', 'Document trop volumineux.');
  const empreinte = await empreinteGraphe(doc);
  const ligne: Obj = {
    projet_id: projetId,
    parent_id: parent ? parent['id'] : null,
    revision: (revParent ?? 0) + 1,
    branche: extra.branche,
    libelle: extra.libelle,
    origine: extra.origine,
    schema_version: v.schemaVersion,
    empreinte,
    empreinte_contenu: await empreinteContenu(doc),
    modele_ref: extra.modeleRef,
    note: extra.note,
    restaure_depuis_id: extra.restaureDepuis ?? null,
  };
  if (new TextEncoder().encode(canon).length > TAILLE_MAX_EN_BASE) {
    const chemin = `${d.userId}/${projetId}/graphes/v${(revParent ?? 0) + 1}-${empreinte.slice(0, 8)}.json`;
    await deposerGraphe(d.db, chemin, canon);
    ligne['graphe_ref'] = chemin;
    ligne['graphe'] = null;
  } else {
    ligne['graphe'] = doc;
  }
  const cree = await insererVersion(d.db, ligne);
  return { ...cree, invariants: v.invariants };
}

function resumeVersion(v: Obj): Obj {
  return {
    id: v['id'], n: v['n'], revision: v['revision'], branche: v['branche'], parentId: v['parent_id'] ?? null,
    libelle: v['libelle'] ?? null, origine: v['origine'], schemaVersion: v['schema_version'],
    empreinte: v['empreinte'], empreinteContenu: v['empreinte_contenu'] ?? null,
    restaureDepuisId: v['restaure_depuis_id'] ?? null, modeleRef: v['modele_ref'] ?? null, creeLe: v['cree_le'],
    ...(v['invariants'] ? { invariants: v['invariants'] } : {}),
  };
}

// ── Opérations ──────────────────────────────────────────────────────────────

async function creerProjet(d: Dependances, corps: Obj): Promise<Response> {
  const nom = texte(corps['nom'], 'nom', 1, 200, true) as string;
  const graphe = corps['graphe'];
  const idFourni = corps['id'] ?? (estObjet(graphe) && estObjet(graphe['project']) ? graphe['project']['id'] : undefined);
  if (idFourni !== undefined && !estUuid(idFourni)) throw new ErreurHttp(400, 'requete_invalide', 'id : uuid attendu');
  const id = (idFourni as string | undefined) ?? (d.nouvelUuid ?? (() => crypto.randomUUID()))();
  const insee = texte(corps['communeInsee'], 'communeInsee', 5, 5, false);
  if (insee && !RE_INSEE.test(insee)) throw new ErreurHttp(400, 'requete_invalide', 'communeInsee : code INSEE attendu');
  const parcelles = corps['parcellesIdu'] ?? [];
  if (!Array.isArray(parcelles) || parcelles.length > 200 || parcelles.some((x) => typeof x !== 'string' || x.length > 20)) {
    throw new ErreurHttp(400, 'requete_invalide', 'parcellesIdu : liste d\'identifiants cadastraux attendue');
  }
  const lat = corps['latitude'] ?? null;
  const lon = corps['longitude'] ?? null;
  if ((lat === null) !== (lon === null) || (lat !== null && (typeof lat !== 'number' || typeof lon !== 'number'
      || Math.abs(lat) > 90 || Math.abs(lon as number) > 180))) {
    throw new ErreurHttp(400, 'requete_invalide', 'latitude / longitude : deux nombres WGS84 attendus');
  }
  const mo = corps['maitreOuvrage'] ?? null;
  if (mo !== null && !estObjet(mo)) throw new ErreurHttp(400, 'requete_invalide', 'maitreOuvrage : objet attendu');
  const origine = typeof corps['origine'] === 'string' && ORIGINES.includes(corps['origine']) ? corps['origine'] : 'utilisateur';

  // Document initial : fourni (révision 1) ou minimal. Validé AVANT toute écriture.
  const horodatage = (d.maintenant ?? (() => new Date()))().toISOString();
  const doc = graphe === undefined ? grapheInitial(id, nom, horodatage) : graphe;
  const v = validerGraphe(doc, d.validation);
  if (!v.ok) throw refusValidation(v);

  const projet = await insererProjet(d.db, {
    id, name: nom, user_id: d.userId, statut: 'brouillon', commune_insee: insee, commune_nom: texte(corps['communeNom'], 'communeNom', 1, 120, false),
    parcelles_idu: parcelles, latitude: lat, longitude: lon, maitre_ouvrage: mo,
  });
  const version = await enregistrerVersion(d, id, doc, null, {
    branche: 'principale', libelle: texte(corps['libelle'], 'libelle', 1, 200, false) ?? 'Création', origine, note: null, modeleRef: null,
  });
  return json({ ok: true, projet: { ...projet, version_courante_id: version['id'] }, version: resumeVersion(version) }, 201);
}

async function lireUnProjet(d: Dependances, id: string): Promise<Response> {
  const projet = await projetOu404(d, id);
  let courante: Obj | null = null;
  if (typeof projet['version_courante_id'] === 'string') {
    const v = await lireVersionParId(d.db, projet['version_courante_id']);
    if (v) courante = { ...resumeVersion(v), graphe: await grapheDeVersion(d.db, v) };
  }
  return json({ ok: true, projet, versionCourante: courante });
}

async function listerLesVersions(d: Dependances, id: string): Promise<Response> {
  await projetOu404(d, id);
  const [versions, jalons] = await Promise.all([listerVersions(d.db, id), listerJalons(d.db, id)]);
  return json({ ok: true, versions: versions.map(resumeVersion), jalons });
}

async function lireUneVersion(d: Dependances, id: string, nTexte: string): Promise<Response> {
  await projetOu404(d, id);
  const n = Number(nTexte);
  if (!Number.isInteger(n) || n < 1) throw new ErreurHttp(400, 'requete_invalide', 'numéro de version invalide');
  const v = await lireVersionParN(d.db, id, n);
  if (!v) throw new ErreurHttp(404, 'introuvable', `Version ${n} introuvable.`);
  return json({ ok: true, version: { ...resumeVersion(v), note: v['note'] ?? null, graphe: await grapheDeVersion(d.db, v) } });
}

async function creerVersion(d: Dependances, id: string, corps: Obj): Promise<Response> {
  const projet = await projetOu404(d, id);
  let parent: Obj | null = null;
  if (corps['parentN'] === null || corps['parentN'] === undefined) {
    if (projet['version_courante_id']) throw new ErreurHttp(400, 'requete_invalide', 'parentN : obligatoire (le projet a déjà des versions)');
  } else {
    parent = await lireVersionParN(d.db, id, entierPositif(corps['parentN'], 'parentN'));
    if (!parent) throw new ErreurHttp(404, 'introuvable', 'Version parente introuvable.');
    // Verrou optimiste, vérifié ici pour une réponse claire, puis par le trigger (course réelle).
    const tete = await teteBranche(d.db, id, String(parent['branche']));
    if (tete && tete['id'] !== parent['id']) {
      throw new ErreurHttp(409, 'conflit_version', `La branche « ${parent['branche']} » a avancé : la dernière version est la ${tete['n']}. Relisez-la avant de proposer.`,
        { teteN: tete['n'] });
    }
  }
  const origine = typeof corps['origine'] === 'string' && ORIGINES.includes(corps['origine']) ? corps['origine'] : 'utilisateur';
  const v = await enregistrerVersion(d, id, corps['graphe'], parent, {
    branche: parent ? String(parent['branche']) : 'principale',
    libelle: texte(corps['libelle'], 'libelle', 1, 200, false),
    origine,
    note: texte(corps['note'], 'note', 1, 2000, false),
    modeleRef: verifierModeleRef(corps['modeleRef'], d.userId, id),
  });
  return json({ ok: true, version: resumeVersion(v) }, 201);
}

async function creerVariante(d: Dependances, id: string, corps: Obj): Promise<Response> {
  await projetOu404(d, id);
  const branche = texte(corps['branche'], 'branche', 1, 63, true) as string;
  if (!RE_BRANCHE.test(branche) || branche === 'principale') {
    throw new ErreurHttp(400, 'requete_invalide', 'branche : minuscules, chiffres, « - » ou « _ », et différente de « principale »');
  }
  if (await teteBranche(d.db, id, branche)) throw new ErreurHttp(409, 'variante_existante', `La variante « ${branche} » existe déjà.`);
  const depuis = await lireVersionParN(d.db, id, entierPositif(corps['depuisN'], 'depuisN'));
  if (!depuis) throw new ErreurHttp(404, 'introuvable', 'Version de départ introuvable.');
  const libelle = texte(corps['libelle'], 'libelle', 1, 200, false) ?? `Variante ${branche}`;
  const horodatage = (d.maintenant ?? (() => new Date()))().toISOString();
  const graphe = corps['graphe'] !== undefined ? corps['graphe']
    : rebaserGraphe(await grapheDeVersion(d.db, depuis), null, Number(depuis['revision']), horodatage,
                    `Variante « ${branche} » créée depuis la version ${depuis['n']}`);
  const v = await enregistrerVersion(d, id, graphe, depuis, {
    branche, libelle, origine: 'utilisateur', note: null, modeleRef: verifierModeleRef(corps['modeleRef'], d.userId, id),
  });
  return json({ ok: true, version: resumeVersion(v) }, 201);
}

async function restaurer(d: Dependances, id: string, corps: Obj): Promise<Response> {
  await projetOu404(d, id);
  const source = await lireVersionParN(d.db, id, entierPositif(corps['n'], 'n'));
  if (!source) throw new ErreurHttp(404, 'introuvable', 'Version à restaurer introuvable.');
  // Par défaut, la restauration se fait sur la branche de la version restaurée ; `branche` permet de
  // ramener l'état d'une variante sur la principale (« reprends la variante présentée à la banque »).
  const branche = corps['branche'] === undefined ? String(source['branche']) : texte(corps['branche'], 'branche', 1, 63, true) as string;
  const tete = await teteBranche(d.db, id, branche);
  if (!tete) throw new ErreurHttp(404, 'introuvable', 'Branche introuvable.');
  const horodatage = (d.maintenant ?? (() => new Date()))().toISOString();
  const grapheTete = await grapheDeVersion(d.db, tete);
  const doc = rebaserGraphe(await grapheDeVersion(d.db, source), grapheTete, Number(tete['revision']), horodatage,
                            `Restauration de la version ${source['n']}`);
  const v = await enregistrerVersion(d, id, doc, tete, {
    branche, libelle: texte(corps['libelle'], 'libelle', 1, 200, false) ?? `Retour à la version ${source['n']}`,
    origine: 'restauration', note: null, modeleRef: (source['modele_ref'] as string | null) ?? null, restaureDepuis: String(source['id']),
  });
  return json({
    ok: true, version: resumeVersion(v), restaureDepuisN: source['n'],
    contenuIdentique: v['empreinte_contenu'] === source['empreinte_contenu'],
  }, 201);
}

async function poserJalon(d: Dependances, versionId: string, corps: Obj): Promise<Response> {
  if (!estUuid(versionId)) throw new ErreurHttp(404, 'introuvable', 'Version introuvable.');
  const v = await lireVersionParId(d.db, versionId);
  if (!v) throw new ErreurHttp(404, 'introuvable', 'Version introuvable.');
  const type = corps['type'] === undefined ? 'jalon' : corps['type'];
  if (typeof type !== 'string' || !TYPES_JALON.includes(type)) throw new ErreurHttp(400, 'requete_invalide', `type : ${TYPES_JALON.join(', ')}`);
  const jalon = await insererJalon(d.db, {
    projet_id: v['projet_id'], version_id: versionId, user_id: d.userId, type,
    libelle: texte(corps['libelle'], 'libelle', 1, 200, true), note: texte(corps['note'], 'note', 1, 2000, false),
  });
  return json({ ok: true, jalon }, 201);
}

// ── Routage ─────────────────────────────────────────────────────────────────

/** Segments du chemin après le nom de la fonction (fonctionne en local et derrière /functions/v1/). */
export function segments(url: string): string[] {
  const parts = new URL(url).pathname.split('/').filter(Boolean);
  const i = parts.indexOf('projet-core-v1');
  return i >= 0 ? parts.slice(i + 1) : parts;
}

export async function traiterRequete(req: Request, d: Dependances): Promise<Response> {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  try {
    const s = segments(req.url);
    let corps: Obj = {};
    if (req.method === 'POST') {
      const brut = await req.text();
      if (brut.length > TAILLE_MAX_ABSOLUE) throw new ErreurHttp(413, 'requete_trop_grosse', 'Requête trop volumineuse.');
      try { corps = brut ? JSON.parse(brut) : {}; } catch { throw new ErreurHttp(400, 'requete_invalide', 'JSON invalide'); }
      if (!estObjet(corps)) throw new ErreurHttp(400, 'requete_invalide', 'objet JSON attendu');
    }
    const [a, b, c, e] = s;
    if (req.method === 'POST' && a === 'projets' && s.length === 1) return await creerProjet(d, corps);
    if (req.method === 'GET' && a === 'projets' && s.length === 2) return await lireUnProjet(d, b);
    if (req.method === 'GET' && a === 'projets' && c === 'versions' && s.length === 3) return await listerLesVersions(d, b);
    if (req.method === 'GET' && a === 'projets' && c === 'versions' && s.length === 4) return await lireUneVersion(d, b, e);
    if (req.method === 'POST' && a === 'projets' && c === 'versions' && s.length === 3) return await creerVersion(d, b, corps);
    if (req.method === 'POST' && a === 'projets' && c === 'variantes' && s.length === 3) return await creerVariante(d, b, corps);
    if (req.method === 'POST' && a === 'projets' && c === 'restaurer' && s.length === 3) return await restaurer(d, b, corps);
    if (req.method === 'POST' && a === 'versions' && c === 'jalon' && s.length === 3) return await poserJalon(d, b, corps);
    throw new ErreurHttp(404, 'route_inconnue', `${req.method} /${s.join('/')} : route inconnue`);
  } catch (err) {
    const h = err instanceof ErreurHttp ? err
      : err instanceof ErreurDepot ? traduireErreurDepot(err)
      : new ErreurHttp(500, 'erreur_interne', 'Erreur interne.');
    if (h.statut >= 500) console.error('[projet-core-v1]', err instanceof Error ? err.message : err);
    return json({ ok: false, code: h.code, message: h.message, ...(h.details !== undefined ? { details: h.details } : {}) }, h.statut);
  }
}
