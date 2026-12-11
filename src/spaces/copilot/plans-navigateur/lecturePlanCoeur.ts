// src/spaces/copilot/plans-navigateur/lecturePlanCoeur.ts
// =============================================================================
// CALCULS-NAVIGATEUR-1 — CŒUR de la lecture d'un plan sur l'appareil du client. Exécuté dans le Web Worker
// (lecturePlan.worker.ts) et, pour les tests, sous Node : paquet importPlans et pdf.js sont INJECTÉS.
//
// Même appel que le serveur : `analyserPlan([{ nom, octets, mime: null }], { adresse: null, pdfjs, reponses, lectureRaster: false })`, où
// `nom` est celui que le serveur donne au paquet (chemin de stockage sans horodatage, `nomDuChemin`). L'adresse n'est
// pas connue ici : le serveur l'applique ensuite (`appliquerAdresse`, prouvé identique). Résultat : une
// `LectureNavigateur` (contrat partagé), contrôlée par le même validateur que le serveur avant d'être rendue.
// Progression : étapes réelles (essai, ouverture, pages lues par pdf.js, reconnaissance) ; la part de la
// reconnaissance, sans point d'accroche dans le paquet, est estimée par le temps (dite « estimée » à l'écran).
// =============================================================================
import {
  erreursPlanReconnu, FORMAT_LECTURE_NAVIGATEUR, nomDuChemin, type LectureNavigateur,
} from '../../../../supabase/functions/_shared/plansNavigateur/contrat.ts';
import { choisirVoie, essaiCalcul, type Appareil, type Voie } from './capaciteAppareil.ts';

type Obj = Record<string, unknown>;

/** Ce que le cœur utilise du paquet importPlans (exports de importPlans.mjs). */
export interface PaquetLecture {
  analyserPlan(fichiers: readonly { nom: string; octets: Uint8Array; mime?: string | null }[], o: Obj): Promise<Obj>;
  poidsImagesPdf(o: Uint8Array): { images: number; octetsImages: number };
}

/** Ce que le paquet utilise de pdf.js (BibliothequePdfLecture du Studio), plus la version. */
export interface PdfjsLecture {
  getDocument(src: Obj): { promise: Promise<unknown>; destroy(): Promise<void> };
  readonly version?: string;
}

export type EtapeLecture = 'essai' | 'ouverture' | 'dessin' | 'reconnaissance' | 'fin';
export interface Progression { readonly etape: EtapeLecture; readonly part: number; readonly texte: string }

export interface EntreeCoeur {
  readonly chemin: string;
  readonly octets: Uint8Array;
  readonly reponses?: Obj;
  readonly appareil: Appareil;
  /** Rejouer le choix de voie avec l'essai et le poids du dessin (défaut : oui). */
  readonly verifierCapacite?: boolean;
}

export type IssueCoeur =
  | { readonly ok: true; readonly lecture: LectureNavigateur; readonly voie: Voie; readonly essaiMs: number }
  | { readonly ok: false; readonly voie: Voie; readonly essaiMs: number };

/** Enveloppe pdf.js : signale l'ouverture et chaque page lue (liste d'opérateurs puis textes). */
function pdfjsSuivi(pdfjs: PdfjsLecture, surPage: (lues: number, total: number) => void, surOuvert: (total: number) => void): PdfjsLecture {
  const enrober = <T extends object>(o: T, get: (cible: T, cle: string | symbol) => unknown): T => new Proxy(o, { get: (c, k) => get(c, k) });
  const lie = (o: object, k: string | symbol) => { const v = (o as Record<string | symbol, unknown>)[k]; return typeof v === 'function' ? (v as (...a: unknown[]) => unknown).bind(o) : v; };
  return {
    // Toute la bibliothèque (le paquet lit aussi `OPS`, `Util`…), seule `getDocument` est enrobée.
    ...(pdfjs as object),
    getDocument(src: Obj) {
      const tache = pdfjs.getDocument(src);
      const promise = tache.promise.then((doc) => {
        const d = doc as { numPages?: number };
        const total = typeof d.numPages === 'number' ? d.numPages : 1;
        surOuvert(total);
        let lues = 0;
        return enrober(doc as object, (c, k) => (k !== 'getPage' ? lie(c, k) : async (n: number) => {
          const page = await (c as { getPage(n: number): Promise<object> }).getPage(n);
          return enrober(page, (p, kk) => (kk !== 'getTextContent' ? lie(p, kk) : async (...a: unknown[]) => {
            const r = await (p as { getTextContent(...a: unknown[]): Promise<unknown> }).getTextContent(...a);
            lues += 1; surPage(Math.min(lues, Math.min(total, 20)), Math.min(total, 20));
            return r;
          }));
        }));
      });
      return { promise, destroy: () => tache.destroy() };
    },
  };
}

/** Lit le plan. Ne lève que sur une erreur imprévue du paquet (le contrôleur la traduit). */
export async function lirePlanCoeur(e: EntreeCoeur, d: { paquet: PaquetLecture; pdfjs: PdfjsLecture; signaler?(p: Progression): void; maintenant?(): number }): Promise<IssueCoeur> {
  const ms = d.maintenant ?? (() => (typeof performance !== 'undefined' ? performance.now() : Date.now()));
  const signaler = d.signaler ?? (() => undefined);
  const t0 = ms();
  const format: 'pdf' | 'dxf' = /\.dxf$/i.test(e.chemin) ? 'dxf' : 'pdf';
  signaler({ etape: 'essai', part: 0.01, texte: 'Mesure de la vitesse de cet appareil…' });
  const essaiMs = Math.round(essaiCalcul(ms));
  const octetsDessin = format === 'pdf' ? e.octets.length - d.paquet.poidsImagesPdf(e.octets).octetsImages : e.octets.length;
  const voie = choisirVoie({ format, octets: e.octets.length, octetsDessin, appareil: e.appareil, essaiMs });
  if (e.verifierCapacite !== false && voie.voie !== 'navigateur') return { ok: false, voie, essaiMs };
  signaler({ etape: 'ouverture', part: 0.03, texte: 'Ouverture du plan…' });
  const pdfjs = pdfjsSuivi(d.pdfjs,
    (lues, total) => signaler({ etape: 'dessin', part: 0.05 + 0.5 * (lues / Math.max(1, total)), texte: `Lecture du dessin : page ${lues} / ${total}` }),
    (total) => signaler({ etape: 'dessin', part: 0.05, texte: `Lecture du dessin (${Math.min(total, 20)} page(s))…` }));
  const nom = nomDuChemin(e.chemin);
  const reponses = e.reponses ?? {};
  // Fin de la lecture des pages → reconnaissance (sans point d'accroche dans le paquet).
  // LECTURE-SITE-2 : `lectureRaster: false`, comme import-plans-v1 — le site n'a ni décodeur d'image ni OCR (lecture des scans
  // du Studio, LECTURE-PLANS-24) : un PDF scanné reçoit le motif « Plan scanné : … » au lieu d'une géométrie raster sans noms.
  const plan = await d.paquet.analyserPlan([{ nom, octets: e.octets, mime: null }], { adresse: null, pdfjs, reponses, lectureRaster: false });
  const erreurs = erreursPlanReconnu(plan);
  if (erreurs.length) throw new Error(`résultat de lecture hors contrat (${erreurs.slice(0, 2).join(' ; ')})`);
  signaler({ etape: 'fin', part: 1, texte: 'Plan lu sur cet appareil.' });
  const lecture: LectureNavigateur = {
    format: FORMAT_LECTURE_NAVIGATEUR, chemin: e.chemin, options: { reponses }, plan,
    lecteur: { pdfjs: typeof d.pdfjs.version === 'string' ? d.pdfjs.version : null, dureeMs: Math.round(ms() - t0), memoireGo: e.appareil.memoireGo, coeurs: e.appareil.coeurs },
  };
  return { ok: true, lecture, voie, essaiMs };
}

/* ───────────── Messages Worker ↔ page ───────────── */

export type MessageVersLecteurPlan = { readonly type: 'lire'; readonly chemin: string; readonly octets: Uint8Array; readonly reponses?: Obj; readonly appareil: Appareil };
export type MessageDuLecteurPlan =
  | { readonly type: 'progression'; readonly progression: Progression }
  | { readonly type: 'ok'; readonly lecture: LectureNavigateur; readonly essaiMs: number; readonly voie: Voie }
  | { readonly type: 'autre-voie'; readonly voie: Voie; readonly essaiMs: number }
  | { readonly type: 'erreur'; readonly message: string };

/** Message reçu du Worker, contrôlé (rien n'est supposé). */
export function lireMessageDuLecteurPlan(m: unknown): MessageDuLecteurPlan | null {
  if (!m || typeof m !== 'object') return null;
  const x = m as Obj;
  if (x['type'] === 'progression' && x['progression'] && typeof x['progression'] === 'object') return x as unknown as MessageDuLecteurPlan;
  if (x['type'] === 'ok' && x['lecture'] && typeof x['lecture'] === 'object') return x as unknown as MessageDuLecteurPlan;
  if (x['type'] === 'autre-voie' && x['voie'] && typeof x['voie'] === 'object') return x as unknown as MessageDuLecteurPlan;
  if (x['type'] === 'erreur' && typeof x['message'] === 'string') return x as unknown as MessageDuLecteurPlan;
  return null;
}

/** Traite un message « lire » (corps du Worker, testable sous Node). */
export async function traiterMessageLecteur(m: MessageVersLecteurPlan, d: { paquet: PaquetLecture; pdfjs: PdfjsLecture; poster(m: MessageDuLecteurPlan): void }): Promise<void> {
  try {
    const r = await lirePlanCoeur({ chemin: m.chemin, octets: m.octets, ...(m.reponses ? { reponses: m.reponses } : {}), appareil: m.appareil },
      { paquet: d.paquet, pdfjs: d.pdfjs, signaler: (progression) => d.poster({ type: 'progression', progression }) });
    d.poster(r.ok ? { type: 'ok', lecture: r.lecture, essaiMs: r.essaiMs, voie: r.voie } : { type: 'autre-voie', voie: r.voie, essaiMs: r.essaiMs });
  } catch (err) {
    d.poster({ type: 'erreur', message: (err instanceof Error ? err.message : String(err)).slice(0, 300) });
  }
}
