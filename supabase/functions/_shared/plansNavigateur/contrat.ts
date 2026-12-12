// supabase/functions/_shared/plansNavigateur/contrat.ts
// =============================================================================
// CALCULS-NAVIGATEUR-1 — CONTRAT de la « lecture de plan faite dans le navigateur » (partagé site ↔ Edge import-plans-v1).
//
// Une planche lourde (PDF de plusieurs dizaines de Mo, ~38 000 traits) est lue SUR L'APPAREIL du client, dans un Web
// Worker, par le MÊME paquet importPlans du Studio que le serveur (`analyserPlan`, mêmes options). Le navigateur dépose
// le seul RÉSULTAT (`PlanReconnu`, ~0,7 Mo pour une planche A0 de 35 Mo) à côté de la pièce jointe :
//     <chemin de la pièce jointe>.lecture-plan.json
// ou le joint au corps de l'appel (`lecture_navigateur`, voie « résultat seul » : le PDF n'est alors pas téléversé).
//
// SÉCURITÉ — le résultat d'un client n'est JAMAIS cru sur parole :
//   · il n'est accepté que pour UNE pièce jointe du dossier de l'utilisateur (même règle que le chat, RLS du bucket) ;
//   · forme revalidée ici (types, énumérations, nombres finis, bornes de taille, profondeur, clés interdites) ;
//   · le nom, le format et la taille du fichier doivent concorder avec le chemin et le stockage ; les options de lecture
//     (réponses de l'utilisateur) doivent être celles de l'appel, sinon le serveur reprend la voie habituelle ;
//   · le serveur RECALCULE lui-même tout ce qui en découle (maquette, ProjectGraph v2, carte et son SVG échappé) avec
//     ses propres données (projet, version précédente, horloge) ; projet-core-v1 revalide la version (schéma, invariants) ;
//   · aucune facturation ni aucun droit ne dépend de ce résultat (la lecture d'un plan ne débite aucun jeton ; le budget
//     de copilot-chat est inchangé). Un résultat forgé ne peut toucher que les projets de son auteur (RLS), comme un
//     plan dessiné faux.
// Module PUR (aucun réseau, aucun Deno) : importé par l'Edge et par le front (src/spaces/copilot/plans-navigateur/).
// =============================================================================

type Obj = Record<string, unknown>;

export const FORMAT_LECTURE_NAVIGATEUR = 'mimmoza.lecture-plan-navigateur/1' as const;
/** Version du contrat `PlanReconnu` du paquet (PLAN_RECONNU_VERSION) acceptée par ce contrat. */
export const VERSION_PLAN_RECONNU = 'mimmoza.plan-reconnu/1' as const;
export const SUFFIXE_LECTURE_NAVIGATEUR = '.lecture-plan.json';
/** Plafond du résultat déposé (JSON) : une planche A0 réelle de 35 Mo donne ~0,7 Mo. */
export const TAILLE_MAX_LECTURE_NAVIGATEUR = 4 * 1024 * 1024;

export const cheminLectureNavigateur = (chemin: string): string => `${chemin}${SUFFIXE_LECTURE_NAVIGATEUR}`;
/** Nom du fichier tel que le serveur le donne au paquet (horodatage du stockage ôté) — import-plans-v1 et service moteur. */
export const nomDuChemin = (chemin: string): string => (chemin.split('/').pop() ?? '').replace(/^\d{8}-\d{6}-/, '');

/** Options de lecture qui changent le résultat du paquet (l'adresse est appliquée ensuite par `appliquerAdresse`). */
export interface OptionsLectureNavigateur {
  readonly reponses: Obj;
}

export interface LectureNavigateur {
  readonly format: typeof FORMAT_LECTURE_NAVIGATEUR;
  /** Chemin Storage de la pièce jointe lue (dossier de l'utilisateur). */
  readonly chemin: string;
  readonly options: OptionsLectureNavigateur;
  /** Sortie de `analyserPlan` du paquet importPlans (forme `PlanReconnu`). */
  readonly plan: Obj;
  /** Informations de lecture (affichage et journal seulement : jamais utilisées pour décider). */
  readonly lecteur: { readonly pdfjs: string | null; readonly dureeMs: number; readonly memoireGo: number | null; readonly coeurs: number | null };
}

/** Sérialisation canonique (clés triées) : comparaison des options de lecture. */
export function canoniqueLecture(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map(canoniqueLecture).join(',')}]`;
  if (v && typeof v === 'object') return `{${Object.keys(v as Obj).sort().map((k) => `${JSON.stringify(k)}:${canoniqueLecture((v as Obj)[k])}`).join(',')}}`;
  return JSON.stringify(v ?? null);
}

/* ───────────── Validation de forme (défense en profondeur) ───────────── */

const CLES_INTERDITES = new Set(['__proto__', 'constructor', 'prototype']);
const NATURES = new Set(['mesure', 'lu', 'deduit', 'hypothese']);
const STATUTS = new Set(['exploitable', 'partiel', 'non-exploitable']);
const FORMATS = new Set(['dxf', 'dxf-binaire', 'dwg', 'pdf', 'image', 'inconnu']);
const NATURES_MUR = new Set(['facade', 'refend', 'cloison']);
const TYPES_OUVERTURE = new Set(['fenetre', 'porte-fenetre', 'porte', 'porte-interieure', 'baie']);
const GRAVITES = new Set(['bloquante', 'importante', 'mineure']);
const PRIORITES = new Set(['bloquante', 'importante', 'utile']);
const CLES_QUESTION = new Set(['echelle', 'hauteur-sous-plafond', 'epaisseur-dalle', 'nombre-niveaux', 'niveau-du-plan', 'position-rue', 'forme-toit', 'adresse', 'usage', 'lecture', 'format']);
// LECTURE-SITE-3 (LECTURE-ESCALIERS-1) : formes d'escalier du format mimmoza.plan-reconnu.escalier/1.
// LECTURE-SITE-4 : + 'droite-a-palier' (deux volées liées montant dans le même sens ; escaliersComplements.ts).
const FORMES_ESCALIER = new Set(['droite', 'quart-tournant', 'demi-tournant', 'helicoidale', 'droite-a-palier']);
const NIVEAUX_RELIES = new Set(['superieur', 'inferieur']);
const ROTATIONS_HELICE = new Set(['horaire', 'anti-horaire']);
const PREFIXE_ESCALIER = 'mimmoza.plan-reconnu.escalier/';
const MAX_TEXTE = 20_000;
const MAX_TABLEAU = 100_000;
const MAX_PROFONDEUR = 16;
const MAX_COORD = 1e7;

/** Parcours générique : nombres finis, textes et tableaux bornés, profondeur bornée, aucune clé dangereuse. */
function parcourir(v: unknown, ou: string, prof: number, err: string[]): void {
  if (err.length > 20) return;
  if (prof > MAX_PROFONDEUR) { err.push(`${ou} : imbrication trop profonde`); return; }
  if (v === null || typeof v === 'boolean') return;
  if (typeof v === 'number') { if (!Number.isFinite(v)) err.push(`${ou} : nombre non fini`); return; }
  if (typeof v === 'string') { if (v.length > MAX_TEXTE) err.push(`${ou} : texte trop long`); return; }
  if (Array.isArray(v)) {
    if (v.length > MAX_TABLEAU) { err.push(`${ou} : tableau trop long`); return; }
    v.forEach((x, i) => parcourir(x, `${ou}[${i}]`, prof + 1, err));
    return;
  }
  if (typeof v === 'object') {
    if (Object.getPrototypeOf(v) !== Object.prototype && Object.getPrototypeOf(v) !== null) { err.push(`${ou} : objet non simple`); return; }
    for (const k of Object.keys(v as Obj)) {
      if (CLES_INTERDITES.has(k)) { err.push(`${ou} : clé interdite`); return; }
      parcourir((v as Obj)[k], `${ou}.${k}`, prof + 1, err);
    }
    return;
  }
  err.push(`${ou} : type ${typeof v} refusé`);
}

const estObj = (v: unknown): v is Obj => !!v && typeof v === 'object' && !Array.isArray(v);
const tab = (v: unknown, max: number): v is unknown[] => Array.isArray(v) && v.length <= max;
const txt = (v: unknown, max = MAX_TEXTE): v is string => typeof v === 'string' && v.length <= max;
const num = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const pt = (v: unknown): boolean => estObj(v) && num(v['x']) && num(v['y']) && Math.abs(v['x'] as number) <= MAX_COORD && Math.abs(v['y'] as number) <= MAX_COORD;
const contour = (v: unknown, max = 50_000): boolean => tab(v, max) && v.every(pt);
/** `Valeur<T>` : { valeur, nature, source } ; `type` contrôle la valeur non nulle. */
function valeur(v: unknown, type: 'number' | 'string', enumere?: Set<string>): boolean {
  if (!estObj(v) || !NATURES.has(v['nature'] as string) || !txt(v['source'])) return false;
  const x = v['valeur'];
  if (x === null) return true;
  if (type === 'number') return num(x);
  return txt(x) && (!enumere || enumere.has(x));
}
const valeurOuNull = (v: unknown, type: 'number' | 'string'): boolean => v === null || v === undefined || valeur(v, type);

const textes = (v: unknown, max: number): boolean => tab(v, max) && v.every((x) => txt(x, 2000));
/** LECTURE-SITE-3 — `NiveauReconnu.escaliers` (format mimmoza.plan-reconnu.escalier/1 du paquet importPlans). */
function escaliersRecevables(v: unknown): boolean {
  return tab(v, 500) && v.every((x) => estObj(x) && typeof x['version'] === 'string' && x['version'].startsWith(PREFIXE_ESCALIER)
    && txt(x['id'], 200) && pt(x['depart']) && pt(x['montee'])
    && estObj(x['sens']) && NATURES.has(x['sens']['nature'] as string) && txt(x['sens']['source'])
    && valeur(x['largeur'], 'number') && valeur(x['longueur'], 'number') && valeur(x['marches'], 'number') && valeur(x['giron'], 'number')
    && valeur(x['forme'], 'string', FORMES_ESCALIER)
    && textes(x['voleesLiees'], 500) && textes(x['superposeeA'], 500) && contour(x['emprise'], 64)
    && num(x['confiance']) && (x['confiance'] as number) >= 0 && (x['confiance'] as number) <= 1 && textes(x['preuves'], 50)
    && complementsEscalierRecevables(x));
}
/** LECTURE-SITE-4 — champs FACULTATIFS du format escalier/1 (absents = recevable, comme avant). */
function complementsEscalierRecevables(x: Obj): boolean {
  const p = x['palier'];
  return (x['versNiveau'] === undefined || NIVEAUX_RELIES.has(x['versNiveau'] as string))
    && (x['ordre'] === undefined || (Number.isInteger(x['ordre']) && (x['ordre'] as number) >= 1 && (x['ordre'] as number) <= 500))
    && (p === undefined || (estObj(p) && tab(p['contour'], 64) && (p['contour'] as unknown[]).length >= 3 && contour(p['contour'], 64)
      && (p['nature'] === undefined || NATURES.has(p['nature'] as string)) && (p['source'] === undefined || txt(p['source'], 2000))))
    && (x['centre'] === undefined || pt(x['centre']))
    && (x['rayon'] === undefined || (num(x['rayon']) && (x['rayon'] as number) > 0 && (x['rayon'] as number) <= 1000))
    && (x['rotation'] === undefined || ROTATIONS_HELICE.has(x['rotation'] as string));
}

/** Contrôle de forme d'un `PlanReconnu` (contrat mimmoza.plan-reconnu/1). Liste vide = recevable. */
export function erreursPlanReconnu(plan: unknown): string[] {
  const err: string[] = [];
  parcourir(plan, 'plan', 0, err);
  if (err.length) return err;
  if (!estObj(plan)) return ['plan : objet attendu'];
  const p = plan;
  const e = (c: boolean, m: string) => { if (!c) err.push(m); };
  e(p['version'] === VERSION_PLAN_RECONNU, 'version du plan reconnu inattendue');
  e(STATUTS.has(p['statut'] as string), 'statut inconnu');
  const f = p['fichier'];
  e(estObj(f) && txt(f['nom'], 300) && FORMATS.has(f['format'] as string) && num(f['octets']) && Number.isInteger(f['octets']) && (f['octets'] as number) >= 0
    && (f['sha256'] === null || (typeof f['sha256'] === 'string' && /^[0-9a-f]{64}$/.test(f['sha256']))) && txt(f['description'], 2000), 'fichier : forme inattendue');
  e(p['adresse'] === null || valeur(p['adresse'], 'string'), 'adresse : forme inattendue');
  const ech = p['echelle'];
  e(estObj(ech) && valeur(ech['metresParUnite'], 'number') && (ech['denominateur'] === null || num(ech['denominateur'])) && num(ech['cotesConcordantes']) && num(ech['cotesDiscordantes']), 'echelle : forme inattendue');
  e(valeur(p['nombreNiveaux'], 'number'), 'nombreNiveaux : forme inattendue');
  e(tab(p['niveaux'], 60), 'niveaux : tableau de 60 au plus attendu');
  for (const [i, n] of (Array.isArray(p['niveaux']) ? p['niveaux'] : []).entries()) {
    const o = `niveau ${i + 1}`;
    if (!estObj(n)) { err.push(`${o} : objet attendu`); continue; }
    e(txt(n['id'], 200) && txt(n['libelle'], 300) && num(n['page']), `${o} : identité inattendue`);
    for (const k of ['index', 'altitude', 'hauteurSousPlafond', 'epaisseurDalle', 'hauteurEtage']) e(valeur(n[k], 'number'), `${o} : ${k} inattendu`);
    e(n['contourExterieur'] === null || contour(n['contourExterieur']), `${o} : contour extérieur inattendu`);
    e(tab(n['murs'], 50_000) && (n['murs'] as unknown[]).every((m) => estObj(m) && txt(m['id'], 200) && pt(m['a']) && pt(m['b'])
      && valeur(m['longueur'], 'number') && valeur(m['epaisseur'], 'number') && valeur(m['nature'], 'string', NATURES_MUR) && (m['calque'] === null || txt(m['calque'], 500))), `${o} : murs inattendus`);
    e(tab(n['ouvertures'], 50_000) && (n['ouvertures'] as unknown[]).every((x) => estObj(x) && txt(x['id'], 200) && txt(x['murId'], 200) && pt(x['centre']) && typeof x['enFacade'] === 'boolean'
      && valeur(x['type'], 'string', TYPES_OUVERTURE) && valeur(x['largeur'], 'number') && valeur(x['hauteur'], 'number') && valeur(x['allege'], 'number')), `${o} : ouvertures inattendues`);
    e(tab(n['pieces'], 10_000) && (n['pieces'] as unknown[]).every((x) => estObj(x) && txt(x['id'], 200) && (x['contour'] === null || contour(x['contour']))
      && valeur(x['nom'], 'string') && valeur(x['surface'], 'number') && valeur(x['surfaceRetenue'], 'number')
      && valeurOuNull(x['surfaceEcrite'], 'number') && valeurOuNull(x['hauteurSousPlafond'], 'number')), `${o} : pièces inattendues`);
    const s = n['surfaces'];
    e(estObj(s) && valeur(s['sommePieces'], 'number') && valeurOuNull(s['sommeEcrite'], 'number') && valeurOuNull(s['emprise'], 'number'), `${o} : surfaces inattendues`);
    // LECTURE-SITE-3 (LECTURE-ESCALIERS-1) : volées d'escalier reconnues, champ FACULTATIF (absent sans volée).
    e(n['escaliers'] === undefined || escaliersRecevables(n['escaliers']), `${o} : escaliers inattendus`);
  }
  e(tab(p['incertitudes'], 5000) && (p['incertitudes'] as unknown[]).every((x) => estObj(x) && txt(x['id'], 300) && txt(x['element'], 300) && GRAVITES.has(x['gravite'] as string) && txt(x['message'])), 'incertitudes : forme inattendue');
  e(tab(p['questions'], 2000) && (p['questions'] as unknown[]).every((x) => estObj(x) && txt(x['id'], 300) && CLES_QUESTION.has(x['cle'] as string) && txt(x['question'])
    && tab(x['choix'], 50) && (x['choix'] as unknown[]).every((c) => txt(c, 500)) && (x['proposition'] === null || txt(x['proposition'], 500)) && PRIORITES.has(x['priorite'] as string) && txt(x['effet'])), 'questions : forme inattendue');
  const d = p['diagnostic'];
  e(estObj(d) && tab(d['lignes'], 5000) && (d['lignes'] as unknown[]).every((x) => txt(x)) && tab(d['avertissements'], 5000) && (d['avertissements'] as unknown[]).every((x) => txt(x)), 'diagnostic : forme inattendue');
  e(tab(p['couverture'], 100) && (p['couverture'] as unknown[]).every((x) => num(x) && x >= 0 && x <= 1), 'couverture : forme inattendue');
  e(txt(p['resume']), 'resume : texte attendu');
  const m = p['masse'];
  e(m === undefined || m === null || (estObj(m) && (m['limiteSite'] === null || (estObj(m['limiteSite']) && contour(m['limiteSite']['contour']) && valeur(m['limiteSite']['surface'], 'number')))
    && tab(m['parcelles'], 5000) && (m['parcelles'] as unknown[]).every((x) => estObj(x) && contour(x['contour']) && num(x['surface']))
    && tab(m['emprises'], 5000) && (m['emprises'] as unknown[]).every((x) => estObj(x) && contour(x['contour']) && valeur(x['surface'], 'number')) && txt(m['source'])), 'masse : forme inattendue');
  // LECTURE-INTEGRATION-1 (LECTURE-PLANS-19) : planche d'un plan de masse ; `denominateur` NULL accepté (DXF en vraie
  // grandeur : aucune échelle papier), un nombre sinon.
  const pl = estObj(m) ? m['planche'] : undefined;
  e(pl === undefined || pl === null || (estObj(pl) && pl['type'] === 'plan-de-masse' && num(pl['page']) && (pl['denominateur'] === null || num(pl['denominateur']))
    && tab(pl['indices'], 500) && (pl['indices'] as unknown[]).every((x) => txt(x, 2000))), 'masse : planche inattendue');
  // LECTURE-INTEGRATION-1 (LECTURE-PLANS-13) : hauteurs plancher à plancher lues sur les façades / coupes (facultatif).
  const hn = p['hauteursNiveauxLues'];
  e(hn === undefined || hn === null || (estObj(hn) && tab(hn['valeurs'], 60) && (hn['valeurs'] as unknown[]).every((x) => num(x) && x > 0 && x <= 20) && txt(hn['source'])), 'hauteursNiveauxLues : forme inattendue');
  const el = p['elevations'];
  e(el === undefined || el === null || (estObj(el) && tab(el['niveaux'], 200) && (el['niveaux'] as unknown[]).every((x) => estObj(x) && num(x['index']) && txt(x['libelle'], 300) && num(x['altitude']) && typeof x['ngf'] === 'boolean' && num(x['lectures']))
    && (el['hsp'] === null || num(el['hsp'])) && txt(el['source'])), 'elevations : forme inattendue');
  return err;
}

export interface AttenduLecture {
  /** Chemin de la pièce jointe demandée (déjà validé : dossier de l'utilisateur). */
  readonly chemin: string;
  /** Réponses de l'appel (absentes = {}). */
  readonly reponses?: Obj | null;
  /** Taille de la pièce jointe dans le stockage, si elle y est (null : résultat seul, fichier non téléversé). */
  readonly tailleFichier?: number | null;
  /** Taille du JSON reçu (octets), si connue avant l'analyse. */
  readonly octetsJson?: number | null;
}

export type ExamenLecture = { ok: true; lecture: LectureNavigateur } | { ok: false; raison: string };

/** Revalide une lecture reçue d'un navigateur. Ne lève pas. */
export function examinerLectureNavigateur(brut: unknown, a: AttenduLecture): ExamenLecture {
  const non = (raison: string): ExamenLecture => ({ ok: false, raison });
  if (a.octetsJson != null && a.octetsJson > TAILLE_MAX_LECTURE_NAVIGATEUR) return non('lecture trop volumineuse');
  if (!estObj(brut)) return non('objet attendu');
  if (brut['format'] !== FORMAT_LECTURE_NAVIGATEUR) return non('format de lecture inconnu');
  if (brut['chemin'] !== a.chemin) return non('lecture d’un autre fichier');
  const opt = brut['options'];
  if (!estObj(opt) || !estObj(opt['reponses'])) return non('options de lecture absentes');
  if (canoniqueLecture(opt['reponses']) !== canoniqueLecture(a.reponses ?? {})) return non('lecture faite avec d’autres réponses');
  const err = erreursPlanReconnu(brut['plan']);
  if (err.length) return non(`plan reconnu refusé (${err.slice(0, 3).join(' ; ')})`);
  const plan = brut['plan'] as Obj;
  const f = plan['fichier'] as Obj;
  if (f['nom'] !== nomDuChemin(a.chemin)) return non('nom de fichier différent de la pièce jointe');
  const ext = /\.([a-z0-9]+)$/i.exec(a.chemin)?.[1]?.toLowerCase();
  if (!(ext === 'pdf' && f['format'] === 'pdf') && !(ext === 'dxf' && f['format'] === 'dxf')) return non('format de fichier différent de la pièce jointe');
  if (a.tailleFichier != null && f['octets'] !== a.tailleFichier) return non('taille différente de la pièce jointe déposée');
  const l = brut['lecteur'];
  const lecteur = estObj(l)
    ? { pdfjs: txt(l['pdfjs'], 40) ? l['pdfjs'] as string : null, dureeMs: num(l['dureeMs']) ? Math.max(0, Math.round(l['dureeMs'] as number)) : 0, memoireGo: num(l['memoireGo']) ? l['memoireGo'] as number : null, coeurs: num(l['coeurs']) ? l['coeurs'] as number : null }
    : { pdfjs: null, dureeMs: 0, memoireGo: null, coeurs: null };
  return { ok: true, lecture: { format: FORMAT_LECTURE_NAVIGATEUR, chemin: a.chemin, options: { reponses: opt['reponses'] as Obj }, plan, lecteur } };
}

/**
 * Applique l'ADRESSE de l'appel à un plan lu sans adresse : même résultat que `analyserPlan(…, { adresse })` du paquet
 * (champ `adresse` lu, question « adresse » ôtée, nombre de questions du résumé corrigé). Prouvé par le test d'égalité
 * (supabase/functions/import-plans-v1/tests/lecture-navigateur.test.ts) ; à remplacer par une fonction exportée du
 * paquet (voir docs/mon-petit-promoteur/CALCULS-NAVIGATEUR-1-journal.md, « changement demandé au Studio »).
 */
export function appliquerAdresse(plan: Obj, adresse: string | null | undefined): Obj {
  if (!adresse) return plan;
  const questions = Array.isArray(plan['questions']) ? plan['questions'] as Obj[] : [];
  const restantes = questions.filter((q) => q['id'] !== 'q-adresse');
  let resume = String(plan['resume'] ?? '');
  if (restantes.length !== questions.length) resume = resume.replace(/ ; (\d+) question\(s\)\.$/, ` ; ${restantes.length} question(s).`);
  return { ...plan, adresse: { valeur: adresse, nature: 'lu', source: 'adresse donnée dans le chat' }, questions: restantes, resume };
}
