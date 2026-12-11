// supabase/functions/import-plans-v1/handler.ts
// =============================================================================
// import-plans-v1 — lecture d'un PLAN joint au chat (intégration MPP 2 ; journal IMPORT-PLANS § 7, Studio).
// -----------------------------------------------------------------------------
// Logique sans Deno ni réseau : `traiterImportPlans` reçoit le client Supabase de l'UTILISATEUR (JWT vérifié par
// index.ts) et le module pur du Studio (`executerAnalyserPlan`, paquet _shared/importPlans/importPlans.mjs) INJECTÉS.
//
//   POST { pieces_jointes: string[], adresse?, reponses?, enregistrer?, conversation_id? }
//   → 200 { ok: true, resultat: { status, source, message, data }, mimmoza_plan, enregistrement }
//
// Règles :
//   · JWT de l'utilisateur obligatoire ; la clé service_role n'est JAMAIS lue : fichiers (bucket copilot-pieces-jointes)
//     et projet lus/écrits sous la RLS « propriétaire » ;
//   · chaque chemin doit être dans le dossier de l'utilisateur (validerCheminPieceJointe, même règle que le chat) ;
//   · PDF (LECTURE-PLANS-22, coût CPU MESURÉ : dossierPdf.ts) : au plus 4 pages LUES par appel. Un dossier de 5 à 20
//     pages est accepté : sans `pages`, il reçoit un SOMMAIRE (titres relevés page par page, pages proposées, rien n'est
//     lu) ; avec `pages` (4 au plus), seules ces pages sont lues et la réponse dit les pages lues et ignorées. Au-delà de
//     20 pages, ou de 4 pages réparties sur plusieurs fichiers : refus 422 `trop_de_pages`, raison dite ;
//   · formats : seuls PDF vectoriel, DXF (lus), DWG et images (diagnostic) passent ; le conseil « IFC » du paquet pour
//     un DWG est retiré (l'IFC n'est pas lu ; décision d'Albé du 09/12 : le DWG n'est pas lu, export DXF ou PDF) ;
//   · planche lourde avec `moteurEnService === false` (index.ts : service moteur non déclaré en service) : refus 422
//     `planche_lourde` explicite, rien n'est mis dans une file que personne ne traite ;
//   · enregistrement : seulement si la conversation est rattachée à un projet, par le code de projet-core-v1
//     (même validation) ; un document ProjectGraph v2 n'y est accepté qu'avec PROJET_CORE_ACCEPTER_V2=1 (non posé ici) :
//     sans lui, le plan est rendu et la raison du non-enregistrement est dite, rien n'est inventé.
//   · Intégration MPP 3 (LECTURE-PLANS-2 § 7) : une planche LOURDE (PDF de plus de 10 Mo, ou plus de 512 Ko de dessin
//     hors images : `orientationAnalyse` du paquet) n'est PAS analysée ici (2 s CPU, 256 Mo) : un travail
//     « analyser-plan » est mis dans la file du service moteur (RPC moteur_job_demander, JWT de l'utilisateur ; projet
//     rattaché requis). La réponse dit honnêtement l'état (en file / en cours / terminé / échec) ; une fois le travail
//     terminé, le même appel relit son résultat et l'enregistre comme une lecture faite ici.
//   · RELECTURE-PLANS-2 : `corrections` (validées pièce par pièce par l'utilisateur après la relecture visuelle du plan)
//     ne sont lues QUE si la requête porte l'en-tête `x-mimmoza-relecture: validee`, posé par le site (le chat, qui
//     relaie l'entrée du modèle, ne pose pas d'en-tête : une correction venue du modèle est ignorée et ce n'est pas
//     caché). Le plan est relu (mêmes fichiers, mêmes réponses), les corrections y sont appliquées par le module du
//     Studio (appliquerCorrections), puis une NOUVELLE version est enregistrée (origine « utilisateur », les
//     précédentes restent) avec la provenance « corrigé par l'utilisateur après relecture Sonnet ».
//   · LECTURE-PLANS-22B (décision d'Albé du 09/12) : planche LOURDE + corrections + plan déjà lu dans le navigateur →
//     les corrections sont appliquées à ce plan (appliquerCorrections du paquet), sans le service moteur ; sans lecture
//     navigateur recevable, le refus 422 reste (`planche_lourde` si le service moteur n'est pas en service).
// =============================================================================
import { validerCheminPieceJointe } from '../_shared/documents/piecesJointes.ts';
import { type ClientDb, grapheDeVersion, lireProjet, lireVersionParId } from '../_shared/projet/depot.ts';
import { traiterRequete as traiterProjetCore } from '../projet-core-v1/handler.ts';
import { canonique, cleIdempotenceMoteur, OPERATION_ANALYSER_PLAN, PHRASE_DEPEND_DU_PC, type PortMoteur, suiviTravail, type TravailMoteurLu } from '../_shared/moteur/fileMoteur.ts';
import { appliquerAdresse, type LectureNavigateur } from '../_shared/plansNavigateur/contrat.ts';
import { executerDepuisPlanReconnu, type ModuleSuitePlan } from './suitePlanReconnu.ts';
import { lectureNavigateurRecevable } from './lectureNavigateur.ts';
import {
  comptePages, corrigerConseilsFormat, dessinAuProrata, MAX_PAGES_DOSSIER, MAX_PAGES_LUES_PAR_APPEL, messageFormatNonLu,
  messagePlancheLourdeSansService, pdfjsRestreint, SEUIL_DESSIN_EDGE, sommaireDossier,
} from './dossierPdf.ts';

export { MAX_PAGES_LUES_PAR_APPEL };
/** LECTURE-PLANS-22 : pages de PDF acceptées par appel (dossier) ; au plus MAX_PAGES_LUES_PAR_APPEL y sont LUES. */
export const MAX_PAGES_PDF_PAR_APPEL = MAX_PAGES_DOSSIER;
export const MAX_FICHIERS = 12;
/** Plafond par fichier (= TAILLE_MAX_PLAN du module importPlans). */
export const TAILLE_MAX_FICHIER = 25 * 1024 * 1024;
/** Au-delà, un PDF part au service moteur sans être téléchargé ici (= SEUIL_SERVICE_MOTEUR_PDF_OCTETS du paquet). */
export const SEUIL_MOTEUR_PDF = 10 * 1024 * 1024;
const RE_EXTENSION = /\.(dxf|dwg|pdf|png|jpe?g)$/i;
const RE_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const CORS: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-mimmoza-relecture',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

type Obj = Record<string, unknown>;

/** Sortie de executerAnalyserPlan (module du Studio). */
export interface ResultatAnalyse { status: 'ok' | 'partial' | 'not_found' | 'error'; source: string; message: string; data?: Obj }
export interface DependancesAnalyse {
  lireFichier(chemin: string): Promise<{ nom: string; octets: Uint8Array; mime: string | null } | null>;
  readonly pdfjs?: unknown;
  maintenant(): string;
  readonly projet?: { readonly nom: string; readonly id?: string } | null;
  readonly precedent?: Obj | null;
  /** LECTURE-SITE-2 (paquet LECTURE-PLANS-24) : false ici — un scan (PDF scanné, PNG, JPEG) n'est pas lu en ligne (limite de
   *  2 s) ; le paquet rend alors MOTIF_PLAN_SCANNE_HORS_LIGNE. Le Studio et le service moteur passent true. */
  readonly lectureRaster?: boolean;
}
export interface ModuleImportPlans {
  executerAnalyserPlan(entree: { pieces_jointes: readonly string[]; adresse?: string; reponses?: Obj; enregistrer?: boolean; corrections?: readonly unknown[]; relecture?: Obj }, d: DependancesAnalyse): Promise<ResultatAnalyse>;
  donneesCarte?(plan: unknown, o?: Obj): Obj;
  /** LECTURE-PLANS-2 : edge ou service moteur (PDF > 10 Mo ou dessin > 512 Ko). Absent : tout est lu ici. */
  orientationAnalyse?(fichiers: readonly { nom: string; octets: Uint8Array }[]): { cible: 'edge' | 'service-moteur'; raison: string };
  /** Poids des images d'un PDF (paquet) : sert au prorata du dessin des pages demandées (LECTURE-PLANS-22). */
  poidsImagesPdf?(octets: Uint8Array): { images: number; octetsImages: number };
  /** LECTURE-PLANS-22B : corrections de la relecture appliquées à un plan déjà lu (paquet) ; absent : pas de reprise. */
  appliquerCorrections?(plan: unknown, corrections: readonly unknown[], origine?: Obj): { plan: Obj; appliquees: unknown[]; refusees: { raison?: string }[] };
  /** LECTURE-SITE-2 : motif d'un scan non lu en ligne (paquet LECTURE-PLANS-24) ; absent : MOTIF_PLAN_SCANNE_DEFAUT. */
  readonly MOTIF_PLAN_SCANNE_HORS_LIGNE?: string;
}

/**
 * LECTURE-SITE-2 : le paquet a-t-il rendu un scan NON LU en ligne ? Motif dans le message ; avec des corrections, le message
 * est « Aucune correction n'a pu être appliquée… » et le motif est dans le résumé du plan (data.plan.resume).
 */
export function scanNonLuEnLigne(r: ResultatAnalyse, motif: string): boolean {
  if (r.message.includes(motif)) return true;
  const plan = r.data && typeof r.data['plan'] === 'object' && r.data['plan'] ? r.data['plan'] as Obj : null;
  return typeof plan?.['resume'] === 'string' && plan['resume'].includes(motif);
}

/** LECTURE-SITE-2 : raison d'orientation d'un scan confié au service moteur (voie A de MOTEUR-SCANS-1). */
export const RAISON_PLAN_SCANNE = 'plan scanné';

/** Texte de MOTIF_PLAN_SCANNE_HORS_LIGNE du paquet lecture-plans-24 (repli si le module ne l'exporte pas). */
export const MOTIF_PLAN_SCANNE_DEFAUT = 'Plan scanné : lecture complète dans le Studio ou par le service moteur.';

export interface DependancesImport {
  readonly userId: string;
  /** Client Supabase de l'utilisateur (RLS) : projet-core et dépôt du projet. */
  readonly db: ClientDb;
  /** Octets d'une pièce jointe, lus SOUS LA RLS (client de l'utilisateur) ; null si absente ou refusée. */
  telecharger(chemin: string): Promise<Uint8Array | null>;
  /** Nombre de pages d'un PDF (pdf.js) ; lève si illisible. */
  compterPagesPdf(octets: Uint8Array): Promise<number>;
  /** Bibliothèque pdf.js (unpdf) injectée dans le module. */
  readonly pdfjs?: unknown;
  readonly module: ModuleImportPlans;
  /** Projet rattaché à la conversation (copilot_conversations.projet_id, RLS) ; null sinon. */
  projetDeConversation(conversationId: string): Promise<string | null>;
  /** PROJET_CORE_ACCEPTER_V2=1 (lu par index.ts ; jamais posé par ce code). */
  readonly accepterV2: boolean;
  readonly maintenant?: () => Date;
  /** Intégration MPP 3 : taille d'une pièce jointe (métadonnées du stockage, RLS) ; null si inconnue. */
  taille?(chemin: string): Promise<number | null>;
  /** Intégration MPP 3 : file du service moteur sous le JWT de l'utilisateur (RLS) ; absente : pas de lecture lourde. */
  readonly moteur?: PortMoteur | null;
  /**
   * CALCULS-NAVIGATEUR-1 : octets de `<chemin>.lecture-plan.json` (plan lu dans le navigateur du client), lus SOUS LA RLS ;
   * null si absent. Absente : la voie « navigateur » est fermée (comportement d'avant).
   */
  lireLectureNavigateur?(chemin: string): Promise<Uint8Array | null>;
  /** LECTURE-PLANS-22 : lignes de texte de chaque page d'un PDF (titres du sommaire d'un dossier) ; absente : sommaire sans titres. */
  textesPagesPdf?(octets: Uint8Array, maxPages: number): Promise<string[][]>;
  /**
   * LECTURE-PLANS-22 : le service moteur est-il en service ? `false` : une planche lourde est refusée clairement au lieu
   * d'être mise dans une file que personne ne traite. Absent (undefined) : comportement d'avant (mise en file).
   */
  readonly moteurEnService?: boolean;
  /**
   * LECTURE-SITE-2, voie A de MOTEUR-SCANS-1 (interrupteur IMPORT_PLANS_SCANS_VERS_MOTEUR=actif, ÉTEINT par défaut) : un
   * scan non lu en ligne (motif MOTIF_PLAN_SCANNE_HORS_LIGNE) est confié au service moteur, comme une planche lourde.
   * Absent ou false : le motif « Plan scanné : … » est rendu tel quel (comportement de LECTURE-PLANS-24).
   */
  readonly scansVersMoteur?: boolean;
}

function json(corps: unknown, statut = 200): Response {
  return new Response(JSON.stringify(corps), { status: statut, headers: { ...CORS, 'Content-Type': 'application/json; charset=utf-8' } });
}
const refus = (statut: number, code: string, message: string) => json({ ok: false, code, message }, statut);

export interface EntreeImport {
  pieces_jointes: string[]; adresse?: string; reponses?: Obj; enregistrer?: boolean; conversation_id?: string;
  /** RELECTURE-PLANS-2 : corrections validées par l'utilisateur (lues seulement avec l'en-tête de la relecture). */
  corrections?: unknown[];
  /** Origine des corrections : { modele?, date?, relectureId? } (pour la provenance). */
  relecture?: Obj;
  /** LECTURE-PLANS-22 : pages (numérotées à partir de 1) d'un PDF unique à lire, 4 au plus. */
  pages?: number[];
}
/** En-tête posé par le site quand l'utilisateur envoie des corrections validées après relecture. */
export const ENTETE_RELECTURE = 'x-mimmoza-relecture';
export const MAX_CORRECTIONS = 200;
const RE_DATE_ISO = /^\d{4}-\d{2}-\d{2}T[\d:.]+(Z|[+-]\d{2}:\d{2})$/;

/** Validation de l'entrée (mêmes bornes que le schéma de l'outil analyser_plan). */
export function lireEntree(corps: unknown, userId: string, o: { correctionsAutorisees?: boolean } = {}): { ok: true; entree: EntreeImport; correctionsIgnorees?: boolean } | { ok: false; message: string } {
  const c = (corps && typeof corps === 'object' && !Array.isArray(corps) ? corps : null) as Obj | null;
  if (!c) return { ok: false, message: 'corps JSON attendu' };
  const pj = c['pieces_jointes'];
  if (!Array.isArray(pj) || pj.length < 1 || pj.length > MAX_FICHIERS) return { ok: false, message: `pieces_jointes : 1 à ${MAX_FICHIERS} chemins` };
  const chemins: string[] = [];
  for (const x of pj) {
    const v = validerCheminPieceJointe(x, userId);
    if (!v.ok) return { ok: false, message: v.erreur };
    if (!RE_EXTENSION.test(v.chemin)) return { ok: false, message: messageFormatNonLu(v.nom) };
    chemins.push(v.chemin);
  }
  const entree: EntreeImport = { pieces_jointes: chemins };
  if (c['adresse'] !== undefined) {
    if (typeof c['adresse'] !== 'string' || c['adresse'].length > 300) return { ok: false, message: 'adresse : texte de 300 caractères au plus' };
    entree.adresse = c['adresse'];
  }
  if (c['reponses'] !== undefined) {
    if (!c['reponses'] || typeof c['reponses'] !== 'object' || Array.isArray(c['reponses'])) return { ok: false, message: 'reponses : objet attendu' };
    entree.reponses = c['reponses'] as Obj;
  }
  if (c['enregistrer'] !== undefined) {
    if (typeof c['enregistrer'] !== 'boolean') return { ok: false, message: 'enregistrer : booléen attendu' };
    entree.enregistrer = c['enregistrer'];
  }
  if (c['conversation_id'] !== undefined && c['conversation_id'] !== null) {
    if (typeof c['conversation_id'] !== 'string' || !RE_UUID.test(c['conversation_id'])) return { ok: false, message: 'conversation_id : uuid attendu' };
    entree.conversation_id = c['conversation_id'];
  }
  // LECTURE-PLANS-22 : pages d'un dossier PDF (un seul fichier, PDF).
  if (c['pages'] !== undefined && c['pages'] !== null) {
    const pg = c['pages'];
    if (!Array.isArray(pg) || pg.length < 1 || pg.length > MAX_PAGES_LUES_PAR_APPEL || pg.some((n) => !Number.isInteger(n) || (n as number) < 1 || (n as number) > MAX_PAGES_DOSSIER) || new Set(pg).size !== pg.length) {
      return { ok: false, message: `pages : 1 à ${MAX_PAGES_LUES_PAR_APPEL} numéros de page distincts, de 1 à ${MAX_PAGES_DOSSIER}` };
    }
    if (chemins.length !== 1 || !/\.pdf$/i.test(chemins[0]!)) return { ok: false, message: 'pages : seulement pour un PDF joint seul' };
    entree.pages = pg as number[];
  }
  // RELECTURE-PLANS-2 : corrections validées par l'utilisateur (contenu vérifié par le module du Studio).
  if (c['corrections'] !== undefined && c['corrections'] !== null) {
    if (!o.correctionsAutorisees) return { ok: true, entree, correctionsIgnorees: true };
    if (!Array.isArray(c['corrections']) || c['corrections'].length < 1 || c['corrections'].length > MAX_CORRECTIONS) return { ok: false, message: `corrections : 1 à ${MAX_CORRECTIONS} corrections` };
    if (c['corrections'].some((x) => !x || typeof x !== 'object' || Array.isArray(x))) return { ok: false, message: 'corrections : objets attendus' };
    entree.corrections = c['corrections'] as unknown[];
    const r = c['relecture'];
    if (r !== undefined && r !== null) {
      if (typeof r !== 'object' || Array.isArray(r)) return { ok: false, message: 'relecture : objet attendu' };
      const ro = r as Obj;
      const t = (v: unknown, max: number) => (typeof v === 'string' && v.length <= max ? v : null);
      entree.relecture = {
        modele: t(ro['modele'], 80),
        date: typeof ro['date'] === 'string' && RE_DATE_ISO.test(ro['date']) ? ro['date'] : null,
        relectureId: typeof ro['relectureId'] === 'string' && RE_UUID.test(ro['relectureId']) ? ro['relectureId'] : null,
      };
    }
  }
  return { ok: true, entree };
}

const estPdf = (octets: Uint8Array) => octets.length >= 5 && String.fromCharCode(...octets.slice(0, 5)) === '%PDF-';
const majeure = (g: Obj | null): number | null => {
  const sv = g?.['schemaVersion'];
  const m = typeof sv === 'string' ? /^(\d+)\./.exec(sv) : null;
  return m ? Number(m[1]) : typeof sv === 'number' ? sv : null;
};

export type Enregistrement =
  | { enregistre: true; projetId: string; version: Obj; invariants: unknown }
  | { enregistre: false; raison: string; projetId: string | null; details?: unknown };

/** Traite POST /import-plans-v1. Ne lève pas : toute erreur devient une réponse JSON. */
export async function traiterImportPlans(req: Request, d: DependancesImport): Promise<Response> {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method !== 'POST') return refus(405, 'methode', 'POST attendu.');
  let corps: unknown;
  try { corps = await req.json(); } catch { return refus(400, 'requete_invalide', 'corps JSON illisible'); }
  const e = lireEntree(corps, d.userId, { correctionsAutorisees: req.headers.get(ENTETE_RELECTURE) === 'validee' });
  if (!e.ok) return refus(400, 'requete_invalide', e.message);
  const entree = e.entree;
  if (e.correctionsIgnorees) console.warn('[import-plans-v1] corrections reçues sans validation de l’utilisateur : ignorées');
  const corrige = Boolean(entree.corrections?.length);
  // CALCULS-NAVIGATEUR-1 : plan déjà lu sur l'appareil du client (dépôt à côté de la pièce jointe, ou `lecture_navigateur`
  // du corps) — revalidé, jamais cru sur parole ; sinon (absent, refusé, autres réponses) la voie habituelle reprend.
  // INTEGRATION-7 : avec des corrections de la relecture (RELECTURE-PLANS-2), la lecture navigateur est IGNORÉE : seule
  // la voie du module (executerAnalyserPlan) sait appliquer les corrections. LECTURE-PLANS-22B (décision d'Albé du 09/12) :
  // une planche LOURDE avec corrections reprend toutefois cette lecture navigateur (voir 2 bis) au lieu du refus 422.
  // LECTURE-PLANS-22 : avec `pages`, la lecture navigateur (planche entière) n'est pas reprise.
  const lu: LectureNavigateur | null = corrige || entree.pages ? null : await lectureNavigateurRecevable(corps, entree, d);

  // 1. Fichiers (RLS) + plafonds (taille) ; une planche lourde part au service moteur (intégration MPP 3) s'il est en
  //    service ; sinon (LECTURE-PLANS-22, moteurEnService === false) elle est refusée clairement plus bas.
  const fichiers = new Map<string, Uint8Array>();
  let versMoteur: string | null = null;
  const fileMoteur: PortMoteur | null = d.moteurEnService === false ? null : d.moteur ?? null;
  const orienter = Boolean(fileMoteur) || (d.moteurEnService === false && Boolean(d.moteur));
  if (!lu && orienter && d.taille) {
    for (const chemin of entree.pieces_jointes) {
      const t = /\.pdf$/i.test(chemin) ? await d.taille(chemin).catch(() => null) : null;
      if (t !== null && t > SEUIL_MOTEUR_PDF) { versMoteur = `PDF de ${Math.round(t / 1048576)} Mo`; break; }
    }
  }
  if (!lu && !versMoteur) {
    for (const chemin of entree.pieces_jointes) {
      const octets = await d.telecharger(chemin);
      if (!octets) return refus(404, 'introuvable', `Pièce jointe introuvable : ${chemin.split('/').pop()}`);
      if (octets.length > TAILLE_MAX_FICHIER) {
        if (orienter && estPdf(octets)) { versMoteur = `PDF de ${Math.round(octets.length / 1048576)} Mo`; break; }
        return refus(413, 'trop_lourd', `Fichier de plus de ${TAILLE_MAX_FICHIER / 1048576} Mo : envoyez un plan par niveau.`);
      }
      fichiers.set(chemin, octets);
    }
  }

  // 1 bis. LECTURE-PLANS-22 : pages de PDF comptées AVANT l'orientation (dossier de plans lu page par page).
  let selection: { total: number; pages: number[] } | null = null;
  if (!lu && !versMoteur) {
    let pagesPdf = 0;
    let nbPdf = 0;
    for (const [chemin, octets] of fichiers) {
      if (!estPdf(octets)) continue;
      nbPdf += 1;
      const nom = chemin.split('/').pop()!.replace(/^\d{8}-\d{6}-/, '');
      let n: number;
      try { n = await d.compterPagesPdf(octets); } catch { return refus(422, 'pdf_illisible', `PDF illisible : ${chemin.split('/').pop()}`); }
      pagesPdf += n;
      if (n > MAX_PAGES_DOSSIER) {
        return refus(422, 'trop_de_pages', `« ${nom} » compte ${n} pages : au plus ${MAX_PAGES_DOSSIER} pages par dossier de plans (le lecteur de plans ne lit pas au-delà). Joignez un PDF ne contenant que les plans de niveaux.`);
      }
      if (entree.pages) {
        const hors = entree.pages.filter((p) => p > n);
        if (hors.length) return refus(400, 'requete_invalide', `pages : « ${nom} » n’a que ${n} page${n > 1 ? 's' : ''} (page${hors.length > 1 ? 's' : ''} ${hors.join(', ')} demandée${hors.length > 1 ? 's' : ''}).`);
        selection = { total: n, pages: [...entree.pages] };
      } else if (fichiers.size === 1 && n > MAX_PAGES_LUES_PAR_APPEL) {
        // Sommaire : titres relevés page par page (texte seul, ~0,6 à 0,8 s CPU mesuré pour 13 à 17 pages) ; rien n'est lu.
        const textes = d.textesPagesPdf ? await d.textesPagesPdf(octets, n).catch(() => null) : null;
        const s = sommaireDossier(nom, n, textes);
        return json({ ok: true, resultat: { status: 'partial', source: 'import-plans', message: s.message, data: s.data }, mimmoza_plan: null, enregistrement: { enregistre: false, projetId: null, raison: 'dossier de plans : pages à choisir, rien n’est lu' } });
      }
    }
    if (!selection && pagesPdf > MAX_PAGES_LUES_PAR_APPEL) {
      return refus(422, 'trop_de_pages', `Au plus ${MAX_PAGES_LUES_PAR_APPEL} pages de PDF sont lues par analyse (${pagesPdf} pages reçues dans ${nbPdf} fichiers) : joignez un seul PDF (les pages des plans de niveaux vous seront proposées) ou seulement les pages des plans de niveaux.`);
    }
  }

  if (!lu && !versMoteur && orienter && selection) {
    // Pages demandées : le dessin est estimé au prorata des pages (le paquet ne mesure que le fichier entier).
    const octets = [...fichiers.values()][0]!;
    if (octets.length > SEUIL_MOTEUR_PDF) versMoteur = `PDF de ${Math.round(octets.length / 1048576)} Mo`;
    else {
      const im = d.module.poidsImagesPdf ? d.module.poidsImagesPdf(octets) : { octetsImages: 0 };
      const dessin = dessinAuProrata(octets.length, im.octetsImages, selection.total, selection.pages.length);
      if (dessin > SEUIL_DESSIN_EDGE) versMoteur = `dessin vectoriel d’environ ${Math.round(dessin / 1024)} Ko pour ${selection.pages.length} page${selection.pages.length > 1 ? 's' : ''}`;
    }
  } else if (!lu && !versMoteur && orienter && d.module.orientationAnalyse) {
    const o = d.module.orientationAnalyse([...fichiers].map(([c, octets]) => ({ nom: c.split('/').pop()!, octets })));
    if (o.cible === 'service-moteur') versMoteur = o.raison;
  }

  // 2. Projet de la conversation (RLS) et sa version courante (précédent v2 éventuel).
  const projetId = entree.conversation_id ? await d.projetDeConversation(entree.conversation_id).catch(() => null) : null;
  let projet: Obj | null = null;
  let courante: Obj | null = null;
  let grapheCourant: Obj | null = null;
  if (projetId) {
    projet = await lireProjet(d.db, projetId).catch(() => null);
    if (projet && typeof projet['version_courante_id'] === 'string') {
      courante = await lireVersionParId(d.db, projet['version_courante_id']).catch(() => null);
      if (courante) grapheCourant = await grapheDeVersion(d.db, courante).catch(() => null);
    }
  }
  const precedentV2 = majeure(grapheCourant) === 2 ? grapheCourant : null;

  // 2 bis. Planche lourde : file du service moteur (rien n'est analysé ici).
  let r: ResultatAnalyse;
  let viaMoteur: Obj | null = null;
  // LECTURE-PLANS-22B (LECTURE-PLANS-16 § 4, décision d'Albé du 09/12) : planche LOURDE + corrections validées. Le service
  // moteur ne sait pas appliquer les corrections ; si le plan a déjà été lu dans le navigateur (dépôt revalidé, jamais cru
  // sur parole), les corrections sont appliquées à CE plan par le paquet (appliquerCorrections) et une nouvelle version est
  // enregistrée, sans solliciter le service moteur. Sans lecture navigateur recevable (ou avec `pages`), le refus reste :
  // `planche_lourde` (message de LECTURE-PLANS-22) si le service moteur n'est pas en service, `corrections_planche_lourde` sinon.
  let luCorrige: LectureNavigateur | null = null;
  let planNav: Obj | null = lu ? appliquerAdresse(lu.plan, entree.adresse) : null;
  let corrNav: { appliquees: unknown[]; refusees: { raison?: string }[] } | null = null;
  if (versMoteur && corrige) {
    luCorrige = d.module.appliquerCorrections && !entree.pages ? await lectureNavigateurRecevable(corps, entree, d) : null;
    if (!luCorrige) {
      if (!fileMoteur && orienter) return refus(422, 'planche_lourde', messagePlancheLourdeSansService(versMoteur));
      return refus(422, 'corrections_planche_lourde', 'Cette planche est lue par le service moteur : les corrections de la relecture ne peuvent pas encore y être enregistrées. Elles restent visibles dans la relecture ; rien n’est modifié.');
    }
    const c = d.module.appliquerCorrections!(appliquerAdresse(luCorrige.plan, entree.adresse), entree.corrections!, entree.relecture ?? {});
    planNav = c.plan;
    corrNav = { appliquees: c.appliquees, refusees: c.refusees };
  }
  if (!planNav && versMoteur && !fileMoteur && orienter) {
    // LECTURE-PLANS-22 : service moteur non en service → refus explicite (pas de file sans fin, pas d'échec silencieux).
    return refus(422, 'planche_lourde', messagePlancheLourdeSansService(versMoteur));
  }
  if (planNav && corrNav && !corrNav.appliquees.length) {
    // Même réponse que la voie du module : aucune correction applicable → rien n'est enregistré, la raison est dite.
    const ms = d.module as unknown as ModuleSuitePlan;
    const raisons = corrNav.refusees.slice(0, 3).map((x) => String(x.raison ?? '')).filter(Boolean).join(' ; ');
    r = { status: 'partial', source: 'import-plans', message: `Aucune correction n’a pu être appliquée${raisons ? ` : ${raisons}` : ''}. Rien n’est enregistré.`, data: { plan: ms.donneesCarte(luCorrige!.plan, { svg: false }), bloc: ms.blocPlan(luCorrige!.plan), enregistre: false, corrections: { appliquees: [], refusees: corrNav.refusees } } };
  } else if (planNav) {
    // CALCULS-NAVIGATEUR-1 : rien n'est téléchargé ni lu ici ; la suite (maquette, graphe, carte) est calculée PAR LE SERVEUR.
    const maintenant = (d.maintenant ?? (() => new Date()))().toISOString();
    r = await executerDepuisPlanReconnu(planNav, { ...(entree.reponses ? { reponses: entree.reponses } : {}), ...(entree.enregistrer === false ? { enregistrer: false } : {}) }, {
      maintenant: () => maintenant,
      projet: projet ? { nom: String(projet['name'] ?? 'Projet'), id: String(projet['id']) } : null,
      precedent: precedentV2,
    }, d.module as unknown as ModuleSuitePlan);
    if (corrNav) r = { ...r, data: { ...(r.data ?? {}), corrections: corrNav } };
  } else if (versMoteur && fileMoteur) {
    const m = await passerParLeMoteur(fileMoteur, entree, versMoteur, projetId && projet ? projetId : null, courante);
    if (m.reponse) return m.reponse;
    r = m.resultat!;
    viaMoteur = m.suivi!;
  } else {
  // 3. Analyse (pages comptées en 1 bis ; LECTURE-PLANS-22 : seules les pages demandées sont montrées au paquet) par le module pur du Studio.
  const maintenant = (d.maintenant ?? (() => new Date()))().toISOString();
  r = await d.module.executerAnalyserPlan(
    {
      pieces_jointes: entree.pieces_jointes, ...(entree.adresse ? { adresse: entree.adresse } : {}), ...(entree.reponses ? { reponses: entree.reponses } : {}), ...(entree.enregistrer === false ? { enregistrer: false } : {}),
      ...(corrige ? { corrections: entree.corrections, relecture: entree.relecture ?? {} } : {}),
    },
    {
      lireFichier: async (chemin) => {
        const octets = fichiers.get(chemin);
        return octets ? { nom: chemin.split('/').pop()!.replace(/^\d{8}-\d{6}-/, ''), octets, mime: null } : null;
      },
      pdfjs: selection && d.pdfjs ? pdfjsRestreint(d.pdfjs, selection.pages) : d.pdfjs ?? null,
      maintenant: () => maintenant,
      projet: projet ? { nom: String(projet['name'] ?? 'Projet'), id: String(projet['id']) } : null,
      precedent: precedentV2,
      // LECTURE-SITE-2 : explicite (défaut du paquet depuis LECTURE-PLANS-24) — aucun calcul raster dans la fonction en ligne.
      lectureRaster: false,
    },
  );
  // LECTURE-SITE-2 (voie A de MOTEUR-SCANS-1, interrupteur éteint par défaut) : scan non lu en ligne → service moteur, qui le lit
  // comme le banc (décodeur d'image et OCR). Seulement si le service est en service ; projet et version requis (refus 422
  // de passerParLeMoteur) ; corrections de relecture sur un scan : refus 422 (le moteur ne les applique pas).
  if (d.scansVersMoteur === true && fileMoteur && scanNonLuEnLigne(r, d.module.MOTIF_PLAN_SCANNE_HORS_LIGNE ?? MOTIF_PLAN_SCANNE_DEFAUT)) {
    if (corrige) return refus(422, 'corrections_plan_scanne', 'Ce plan scanné est lu par le service moteur : les corrections de la relecture ne peuvent pas encore y être enregistrées. Elles restent visibles dans la relecture ; rien n’est modifié.');
    const m = await passerParLeMoteur(fileMoteur, entree, RAISON_PLAN_SCANNE, projetId && projet ? projetId : null, courante);
    if (m.reponse) return m.reponse;
    r = m.resultat!;
    viaMoteur = m.suivi!;
  }
  }

  // LECTURE-PLANS-22 : conseil « IFC » du paquet retiré (l'IFC n'est pas lu) ; pages lues / ignorées dites.
  r = corrigerConseilsFormat(r);
  const pagesLues = selection ? comptePages(selection.total, selection.pages) : null;
  if (pagesLues) r = { ...r, message: `${pagesLues.phrase} ${r.message}` };

  // 4. Enregistrement de la version (code de projet-core-v1, client de l'utilisateur).
  const data: Obj = { ...(r.data ?? {}) };
  if (pagesLues) data['pages_pdf'] = pagesLues.data;
  const graphe = (data['graphe'] && typeof data['graphe'] === 'object') ? data['graphe'] as Obj : null;
  delete data['graphe'];
  let enregistrement: Enregistrement;
  if (!projetId || !projet) {
    enregistrement = { enregistre: false, projetId: null, raison: entree.conversation_id ? 'conversation non rattachée à un projet : le plan est lu, rien n’est enregistré' : 'aucune conversation indiquée : rien n’est enregistré' };
  } else if (!graphe) {
    const aucuneCorrection = corrige && !((data['corrections'] as Obj | undefined)?.['appliquees'] as unknown[] | undefined)?.length;
    enregistrement = { enregistre: false, projetId, raison: entree.enregistrer === false ? 'enregistrement non demandé' : aucuneCorrection ? 'aucune correction applicable à la lecture actuelle du plan : rien n’est enregistré' : 'plan non exploitable ou maquette non construite : aucune version préparée' };
  } else {
    // Première version v2 d'un projet dont la version courante est v1 : le graphe v2 vient du plan SEUL (rien du v1
    // n'est repris, la version v1 reste dans l'historique) ; il est numéroté à la suite de la version courante.
    const doc: Obj = structuredClone(graphe);
    const revParent = courante ? Number(courante['revision']) : null;
    if (courante && !precedentV2 && doc['revision'] && typeof doc['revision'] === 'object') {
      const rev = doc['revision'] as Obj;
      rev['number'] = (revParent ?? 0) + 1;
      rev['previousNumber'] = revParent;
    }
    const fichier = String(data['plan'] && (data['plan'] as Obj)['fichier'] || 'plan');
    const nbCorr = corrige ? (((data['corrections'] as Obj | undefined)?.['appliquees'] as unknown[] | undefined)?.length ?? 0) : 0;
    const noteV1 = precedentV2 || !courante ? null : 'Première version ProjectGraph v2 du projet, issue du plan importé seul (la version précédente, v1, n’est pas reprise).';
    // RELECTURE-PLANS-2 : une version corrigée est une décision de l'utilisateur (origine « utilisateur ») ; sa note dit
    // la provenance. Les versions précédentes restent (nouvelle version, rien n'est écrasé).
    const corpsVersion = {
      ...(courante ? { parentN: Number(courante['n']) } : {}),
      graphe: doc,
      origine: corrige ? 'utilisateur' : 'import',
      libelle: (corrige ? `Plan corrigé après relecture : ${fichier}` : `Plan importé : ${fichier}`).slice(0, 200),
      note: corrige
        ? `Corrigé par l’utilisateur après relecture Sonnet : ${nbCorr} correction${nbCorr > 1 ? 's' : ''} validée${nbCorr > 1 ? 's' : ''} pièce par pièce.${noteV1 ? ` ${noteV1}` : ''}`.slice(0, 2000)
        : noteV1,
    };
    const rep = await traiterProjetCore(new Request(`https://local/projet-core-v1/projets/${projetId}/versions`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(corpsVersion),
    }), { db: d.db, userId: d.userId, validation: { accepterV2: d.accepterV2 } });
    const j = await rep.json().catch(() => ({})) as Obj;
    if (rep.status === 201 && j['ok'] === true) {
      const v = j['version'] as Obj;
      enregistrement = { enregistre: true, projetId, version: { id: v['id'], n: v['n'], revision: v['revision'], schemaVersion: v['schemaVersion'] }, invariants: v['invariants'] ?? null };
    } else {
      const v2Refusee = !d.accepterV2 && JSON.stringify(j['details'] ?? '').includes('PROJET_CORE_ACCEPTER_V2');
      enregistrement = {
        enregistre: false, projetId, details: j['details'] ?? null,
        raison: v2Refusee
          ? 'les versions ProjectGraph v2 ne sont pas encore acceptées par le cœur de projet (option PROJET_CORE_ACCEPTER_V2 non activée) : plan lu, rien n’est enregistré'
          : `version refusée par le cœur de projet (${String(j['code'] ?? rep.status)}) : ${String(j['message'] ?? '')}`.slice(0, 400),
      };
    }
  }
  data['enregistre'] = enregistrement.enregistre;
  data['enregistrement'] = enregistrement;
  if (viaMoteur) data['service_moteur'] = viaMoteur;
  const luPris = lu ?? luCorrige;
  if (luPris) data['lecture_navigateur'] = { duree_ms: luPris.lecteur.dureeMs, pdfjs: luPris.lecteur.pdfjs };

  // 5. Carte du chat : SVG par niveau (pour l'interface), séparée de ce que lit le modèle.
  const bloc = typeof data['bloc'] === 'string' ? data['bloc'] as string : null;
  delete data['bloc'];
  let carte: unknown = null;
  if (bloc) { try { carte = corrigerConseilsFormat(JSON.parse(bloc.replace(/^```mimmoza-plan\n/, '').replace(/\n```$/, ''))); } catch { carte = null; } }
  // LECTURE-SITE-2 : scan non lu en ligne → le motif « Plan scanné : … » suffit (pas de « Non enregistré : … le plan est lu »,
  // qui le contredirait) ; la raison reste dans `enregistrement`.
  const scanNonLu = !enregistrement.enregistre && r.message.includes(d.module.MOTIF_PLAN_SCANNE_HORS_LIGNE ?? MOTIF_PLAN_SCANNE_DEFAUT);
  const message = `${viaMoteur ? `Plan lu par le service moteur (${viaMoteur['raison_orientation'] === RAISON_PLAN_SCANNE ? 'plan scanné' : 'planche lourde'}). ` : lu ? 'Plan lu sur l’appareil de l’utilisateur (planche lue dans son navigateur, résultat revalidé par le serveur). ' : ''}${r.message.replace(' Version du projet préparée (à enregistrer par projet-core-v1).', '')}${enregistrement.enregistre ? ` Enregistré comme version ${String(enregistrement.version['n'])} du projet.` : scanNonLu ? '' : ` Non enregistré : ${enregistrement.raison}.`}`;
  return json({ ok: true, resultat: { status: r.status, source: r.source, message, data }, mimmoza_plan: carte, enregistrement });
}

/**
 * Intégration MPP 3 — planche lourde : travail « analyser-plan » de la file du service moteur. Rend soit une RÉPONSE
 * (en file, en cours, échec, annulé, refus), soit le RÉSULTAT d'un travail terminé (relu, puis enregistré par l'appelant
 * exactement comme une lecture faite ici). Le travail d'une même demande (mêmes chemins, adresse et réponses) est
 * retrouvé dans les travaux récents du projet, quelle que soit la version source : redemander suit le même travail.
 */
async function passerParLeMoteur(
  moteur: PortMoteur, entree: EntreeImport, raison: string, projetId: string | null, courante: Obj | null,
): Promise<{ reponse?: Response; resultat?: ResultatAnalyse; suivi?: Obj }> {
  // LECTURE-SITE-2 : libellé propre au plan scanné (voie A de MOTEUR-SCANS-1) ; planche lourde inchangée.
  const scan = raison === RAISON_PLAN_SCANNE;
  const lourd = scan ? 'Plan scanné (lecture complète par le service moteur)' : `Plan trop lourd pour une lecture immédiate (${raison})`;
  if (!projetId) {
    return { reponse: refus(422, 'projet_requis', `${lourd} : il doit être lu par le service moteur de Mimmoza, qui travaille sur un projet. Rattachez la conversation à un projet, puis redemandez la lecture.`) };
  }
  if (!courante || typeof courante['id'] !== 'string') {
    return { reponse: refus(422, 'version_requise', `${lourd} : le projet n’a pas encore de version, le service moteur ne peut pas y rattacher la lecture.`) };
  }
  const params: Obj = { pieces_jointes: entree.pieces_jointes, ...(entree.adresse ? { adresse: entree.adresse } : {}), ...(entree.reponses ? { reponses: entree.reponses } : {}), ...(entree.pages ? { pages: entree.pages } : {}) };
  let job: TravailMoteurLu | null = null;
  let nouveau = false;
  try {
    const cible = canonique(params);
    job = (await moteur.travauxRecents(projetId, OPERATION_ANALYSER_PLAN)).find((j) => canonique(j.params ?? {}) === cible) ?? null;
    if (!job) {
      const cle = await cleIdempotenceMoteur(String(courante['id']), OPERATION_ANALYSER_PLAN, params);
      const rep = await moteur.demander({ projetId, versionId: String(courante['id']), operation: OPERATION_ANALYSER_PLAN, params, cle, conversationId: entree.conversation_id ?? null });
      job = rep.job; nouveau = !rep.deja;
    }
  } catch (e) {
    return { reponse: refus(503, 'moteur_indisponible', `${lourd} et la file du service moteur est indisponible (${(e instanceof Error ? e.message : String(e)).slice(0, 200)}). Rien n’est lu ; réessayez plus tard ou ${scan ? 'déposez le plan en DXF ou en PDF issu du logiciel' : 'envoyez un plan par niveau plus léger'}.`) };
  }
  const s = suiviTravail(job);
  const suivi: Obj = { job_id: job.id, etat: s.etat, libelle: s.libelle, raison_orientation: raison, ...(typeof job.progression === 'number' ? { progression: job.progression } : {}), ...(job.erreur ? { erreur: job.erreur } : {}) };
  const analyse = (job.resultat && typeof job.resultat === 'object' ? (job.resultat['donnees'] as Obj | undefined)?.['analysePlan'] : null) as ResultatAnalyse | null;
  if (s.etat === 'termine' && analyse && typeof analyse.message === 'string') return { resultat: analyse, suivi };
  const court = job.id.slice(0, 8);
  const message = s.etat === 'en_file'
    ? `${lourd} : lecture ${nouveau ? 'mise' : 'toujours'} EN FILE sur le service moteur (travail ${court}). ${PHRASE_DEPEND_DU_PC} Rien n’est encore lu : redemandez la lecture (mêmes fichiers) pour suivre ou afficher le résultat.`
    : s.etat === 'en_cours'
      ? `Lecture du plan EN COURS sur le service moteur (travail ${court}) : ${s.phrase} Rien n’est encore lu : redemandez la lecture (mêmes fichiers) pour afficher le résultat.`
      : s.etat === 'termine'
        ? `Le service moteur a terminé le travail ${court} sans résultat de lecture exploitable : rien n’est enregistré.`
        : s.etat === 'annule'
          ? `La lecture du plan par le service moteur a été annulée (travail ${court}) : rien n’est lu ni enregistré.`
          : `La lecture du plan par le service moteur a ÉCHOUÉ (travail ${court}). ${s.phrase} Rien n’est enregistré. Pour réessayer, déposez à nouveau le plan (ou un plan par niveau).`;
  const status: ResultatAnalyse['status'] = s.etat === 'en_file' || s.etat === 'en_cours' ? 'partial' : 'error';
  return { reponse: json({ ok: true, resultat: { status, source: 'import-plans', message, data: { enregistre: false, service_moteur: suivi } }, mimmoza_plan: null, service_moteur: suivi }) };
}
