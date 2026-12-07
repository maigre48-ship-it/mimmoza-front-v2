// src/lib/studio/chaineRendus/optionsChaine.ts
// =============================================================================
// SITE-CHAINE-1 (03/12/2026) — CE QUE LE SITE ENVOIE À LA MACHINE DE RENDU POUR LA CHAÎNE « plans → rendus ».
//
// La machine de rendu (Studio, lot RENDUS-1, `worker/src/versionRendu.ts`) lit dans `options` d'un travail :
//   · `version_plans`    : version « pd1-… » écrite sur le dossier de plans d'architecte (film, visite, images) ;
//   · `version_maquette` : version « pd1-… » de la maquette que le site croit faire rendre (facultative : la machine la
//                          recalcule sur la maquette publiée et la préfère) ;
//   · `sequence_film`    : contenu du fichier de séquence « mimmoza.sequence-film » v1 (FILM seulement).
// Attention (vérifié dans les migrations) : la base refuse aujourd'hui toute clé d'options inconnue
// (`_studio_job_options_valides`, dernière version 20261128200000_vis82_rendu_soleil_image.sql) et la lecture des
// options d'IMAGE de la machine refuse toute clé hors liste (elle accepte `version_plans` / `version_maquette`, PAS
// `sequence_film`). D'où : interrupteur `CHAINE_RENDUS_OPTIONS_ACTIVES` (éteint tant que la migration n'est pas
// appliquée) et aucune séquence jointe à une image ou à une visite.
// Pur : aucun réseau, aucune horloge ; messages en français sans nom d'outil interne.
// =============================================================================
import type { TypeTravail } from '../travauxLogique.ts';
import { FORMAT_SEQUENCE, VERSION_SEQUENCE, verifierSequence, type SequenceFilm } from '../film/sequenceUnreal.ts';
import { verdictVersionRendu, versionLue, type RenduChaine, type VerdictVersionRendu } from './versionRendus.ts';
// SITE-CHAINE-2 — plan de visite validé du Studio (« mimmozia.plan-visite-valide » v1), visite 360° seulement.
import { planVisitePourTravail } from './planVisiteTravail.ts';

/**
 * Interrupteur : les options de la chaîne partent-elles avec les travaux créés par le site ?
 * ÉTEINT (false) : la base refuserait le travail (« Options du travail invalides ») tant que la migration qui ajoute
 * `version_plans`, `version_maquette` (film, visite, image) et `sequence_film` (film) à la liste des clés permises
 * n'est pas appliquée. À passer à true par Albé APRÈS l'application de cette migration (journal SITE-CHAINE-1, § 6).
 */
export const CHAINE_RENDUS_OPTIONS_ACTIVES = false;

/** Variables lues pour l'allumage d'essai (forme de `import.meta.env` de Vite ; champs lus seulement). */
export interface EnvEssaiChaine {
  readonly DEV?: unknown;
  readonly PROD?: unknown;
  readonly VITE_CHAINE_RENDUS_ESSAI_LOCAL?: unknown;
}

/** `import.meta.env` de Vite ; undefined hors Vite (tests `node --test`, Deno) : rien n'est allumé. */
function envVite(): EnvEssaiChaine | undefined {
  try {
    return (import.meta as unknown as { env?: EnvEssaiChaine }).env;
  } catch {
    return undefined;
  }
}

/**
 * FILM-VISITE-2 (07/12/2026) — ALLUMAGE D'ESSAI, en développement LOCAL seulement, pour l'essai de la chaîne par Albé
 * (`npm run dev` avec `VITE_CHAINE_RENDUS_ESSAI_LOCAL=1` dans `.env.development.local`). Jamais en production : il faut
 * À LA FOIS le serveur de développement de Vite (`DEV === true`, `PROD !== true` : faux dans tout `vite build`, donc sur
 * Vercel, quelle que soit la variable) ET la valeur exacte « 1 ». La constante `CHAINE_RENDUS_OPTIONS_ACTIVES` du code
 * reste `false` : elle seule décide pour la production (D3).
 */
export function essaiLocalChaineActif(env: EnvEssaiChaine | undefined = envVite()): boolean {
  return !!env && env.DEV === true && env.PROD !== true && env.VITE_CHAINE_RENDUS_ESSAI_LOCAL === '1';
}

/** Options de la chaîne actives : constante du code (production, D3) OU essai local en développement (ci-dessus). */
export function chaineRendusOptionsActives(env: EnvEssaiChaine | undefined = envVite()): boolean {
  return CHAINE_RENDUS_OPTIONS_ACTIVES || essaiLocalChaineActif(env);
}

export const CLES_CHAINE = ['version_plans', 'version_maquette', 'sequence_film', 'plan_visite'] as const;
export type CleChaine = typeof CLES_CHAINE[number];

/** Type de travail du site → rendu de la règle de version (même correspondance que la machine de rendu). */
export function renduDuType(type: TypeTravail | string): RenduChaine | null {
  return type === 'film' ? 'film' : type === 'visite360' ? 'visite' : type === 'image' ? 'images' : null;
}

/* ─── Version des plans connue du site ─── */

const MOTIF_VERSION_TEXTE = /Version des plans\s*:\s*(pd1-[0-9a-f]{12})(?![0-9a-f])/g;

/**
 * Version des plans écrite dans un texte du Studio (« … Version des plans : pd1-0123456789ab. », compte rendu de la
 * commande « plans d'architecte »). La DERNIÈRE mention l'emporte ; null : aucune version lisible.
 */
export function versionPlansDuTexte(texte: string | null | undefined): string | null {
  if (!texte) return null;
  let derniere: string | null = null;
  for (const m of texte.matchAll(MOTIF_VERSION_TEXTE)) derniere = versionLue(m[1]);
  return derniere;
}

/** Trace rangée dans la conversation (copilot_action_runs) — champs lus seulement. */
export interface TraceLue { readonly message?: string | null; readonly params?: Record<string, unknown> | null; readonly createdAt?: string | null }
/** Suivi d'une commande du Studio dans la session (carte du chat, écran Plans) — champs lus seulement. */
export interface SuiviLu { readonly etat?: string; readonly message?: string | null }

const DEBUT_DOSSIER_PLANS = /^Dossier de plans prêt\b/;

/** Une trace est-elle le compte rendu RÉUSSI d'un dossier de plans d'architecte ? */
export function estTraceDossierPlans(t: TraceLue): boolean {
  const p = t.params ?? {};
  return p['origine'] === 'studio' && p['type'] === 'compte-rendu' && p['commande'] === 'plans-architecte' && p['statut'] === 'fait';
}

/** Un suivi de session est-il un dossier de plans produit ? (pas d'identifiant de commande dans le suivi : texte du Studio) */
export function estSuiviDossierPlans(s: SuiviLu): boolean {
  const m = (s.message ?? '').trim();
  return s.etat === 'fait' && (DEBUT_DOSSIER_PLANS.test(m) || versionPlansDuTexte(m) !== null);
}

export interface VersionPlansConnue {
  /** Version « pd1-… » du DERNIER dossier de plans produit ; null : aucun, ou dernier dossier sans version. */
  readonly version: string | null;
  /** Un dossier de plans a-t-il été produit dans cette conversation ? */
  readonly dossierProduit: boolean;
  readonly source: 'session' | 'conversation' | null;
}

/**
 * Version des plans que le site connaît pour une conversation : le DERNIER dossier de plans produit décide (un dossier
 * plus récent sans version — projet du moteur d'architecture — efface la version d'un dossier plus ancien : rien n'est
 * supposé). Suivis de la session (ordre d'arrivée) plus récents que les traces relues de la conversation (triées par date).
 */
export function versionPlansConnue(e: { readonly traces?: readonly TraceLue[]; readonly suivis?: readonly SuiviLu[] }): VersionPlansConnue {
  const suivis = (e.suivis ?? []).filter(estSuiviDossierPlans);
  if (suivis.length) return { version: versionPlansDuTexte(suivis[suivis.length - 1].message), dossierProduit: true, source: 'session' };
  const traces = (e.traces ?? []).filter(estTraceDossierPlans)
    .map((t, i) => ({ t, i, q: Date.parse(t.createdAt ?? '') }))
    .sort((a, b) => (Number.isFinite(a.q) && Number.isFinite(b.q) && a.q !== b.q ? a.q - b.q : a.i - b.i));
  if (traces.length) return { version: versionPlansDuTexte(traces[traces.length - 1].t.message), dossierProduit: true, source: 'conversation' };
  return { version: null, dossierProduit: false, source: null };
}

/* ─── Fichier de séquence du film ─── */

const estObjet = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const estNombre = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

/**
 * Lecture SANS confiance d'un fichier de séquence (« mimmoza.sequence-film » v1) avant de le joindre à un film :
 * forme minimale vérifiée ici, puis la vérification de FILM-1 (`verifierSequence` : vent coupé, 30 s à 2 min, images
 * contiguës, roulis nul, poses présentes).
 */
export function lireSequencePourTravail(brut: unknown): { ok: true; sequence: SequenceFilm } | { ok: false; erreurs: string[] } {
  if (!estObjet(brut)) return { ok: false, erreurs: ['fichier de séquence illisible'] };
  if (brut['format'] !== FORMAT_SEQUENCE || brut['version'] !== VERSION_SEQUENCE) return { ok: false, erreurs: ['format de séquence inconnu'] };
  const erreurs: string[] = [];
  if (!estNombre(brut['duree_s']) || !estNombre(brut['images_total'])) erreurs.push('durée ou nombre d’images illisible');
  if (!estObjet(brut['vegetation'])) erreurs.push('consigne de végétation absente');
  const plans = brut['plans'];
  if (!Array.isArray(plans) || plans.length === 0) erreurs.push('aucun plan');
  else plans.forEach((p, i) => {
    if (!estObjet(p) || !estNombre(p['image_debut']) || !estNombre(p['image_fin']) || !estNombre(p['rang']) || !Array.isArray(p['cles'])) { erreurs.push(`plan ${i + 1} illisible`); return; }
    for (const c of p['cles'] as unknown[]) {
      if (!estObjet(c) || !estNombre(c['image']) || !estObjet(c['rotation_deg']) || !estNombre((c['rotation_deg'] as Record<string, unknown>)['roll'])) { erreurs.push(`plan ${i + 1} : pose de caméra illisible`); return; }
    }
  });
  if (typeof brut['empreinte'] !== 'string') erreurs.push('empreinte de la séquence absente');
  if (erreurs.length) return { ok: false, erreurs };
  const q = brut as unknown as SequenceFilm;
  const defauts = verifierSequence(q);
  return defauts.length ? { ok: false, erreurs: defauts } : { ok: true, sequence: q };
}

/* ─── Options d'un travail ─── */

export interface EntreeOptionsChaine {
  readonly type: TypeTravail | string;
  /** Version écrite sur le dossier de plans (« pd1-… ») ; absente : aucun dossier de plans versionné connu. */
  readonly versionPlans?: string | null;
  /** Version « pd1-… » de la maquette à rendre, si le site la connaît (aujourd'hui : jamais calculée par le site). */
  readonly versionMaquette?: string | null;
  /** Fichier de séquence du film (FILM-1), si le chat en a préparé un pour CE film. */
  readonly sequence?: unknown;
  /** SITE-CHAINE-2 — plan de visite validé dans le Studio (visite 360° seulement), s'il est connu. */
  readonly planVisite?: unknown;
}

export type IssueOptionsChaine =
  | { readonly ok: true; readonly cles: Partial<Record<CleChaine, unknown>>; readonly verdict: VerdictVersionRendu | null; readonly notes: readonly string[] }
  | { readonly ok: false; readonly verdict: VerdictVersionRendu | null; readonly message: string };

/**
 * Options de la chaîne pour UN travail. Refus (ok: false, rien n'est créé) dans les deux cas où la machine de rendu
 * refuserait de toute façon AVANT tout calcul : maquette déclarée ≠ plans ; séquence écrite pour une autre version
 * « pd1 » que celle des plans. Une valeur illisible n'est jamais envoyée (et c'est dit dans `notes`).
 */
export function optionsChaineRendu(e: EntreeOptionsChaine): IssueOptionsChaine {
  const rendu = renduDuType(e.type);
  if (!rendu) return { ok: true, cles: {}, verdict: null, notes: [] };
  const notes: string[] = [];
  const lire = (v: string | null | undefined, libelle: string): string | null => {
    if (v === undefined || v === null || v === '') return null;
    const lu = versionLue(v);
    if (!lu) notes.push(`${libelle} illisible (« ${String(v).slice(0, 40)} ») : non transmise.`);
    return lu;
  };
  const versionPlans = lire(e.versionPlans, 'Version des plans');
  const versionMaquette = lire(e.versionMaquette, 'Version de la maquette');
  const verdict = verdictVersionRendu(rendu, versionMaquette, versionPlans);
  if (verdict.bloquant) return { ok: false, verdict, message: verdict.message };
  const cles: Partial<Record<CleChaine, unknown>> = {
    ...(versionPlans ? { version_plans: versionPlans } : {}),
    ...(versionMaquette ? { version_maquette: versionMaquette } : {}),
  };
  if (e.sequence !== undefined && e.sequence !== null) {
    if (rendu !== 'film') notes.push('Fichier de séquence ignoré : il ne sert qu’au film.');
    else {
      const s = lireSequencePourTravail(e.sequence);
      if (!s.ok) notes.push(`Fichier de séquence non transmis : ${s.erreurs.join(' ; ')}.`);
      else {
        const versionSeq = versionLue(s.sequence.projet_empreinte);
        if (versionSeq && versionPlans && versionSeq !== versionPlans) {
          return { ok: false, verdict, message: `Le fichier de séquence a été écrit pour la version ${versionSeq} du projet, les plans sont en ${versionPlans} : périmé, à refaire sur la version des plans.` };
        }
        cles.sequence_film = s.sequence;
      }
    }
  }
  // SITE-CHAINE-2 : plan de visite validé (visite 360° seulement) ; autre version que les plans / la maquette → refus.
  const pv = planVisitePourTravail({ type: e.type, planVisite: e.planVisite, versionPlans, versionMaquette });
  if (!pv.ok) return { ok: false, verdict, message: pv.message };
  notes.push(...pv.notes);
  if (pv.plan) cles.plan_visite = pv.plan;
  return { ok: true, cles, verdict, notes };
}

/** Options d'un travail complétées des clés de la chaîne (les autres options ne sont jamais modifiées). */
export function avecOptionsChaine<T extends object>(options: T, cles: Partial<Record<CleChaine, unknown>>): T {
  return { ...sansOptionsChaine(options), ...cles } as T;
}

/** Options sans aucune clé de la chaîne (repli si la base refuse encore ces clés). */
export function sansOptionsChaine<T extends object>(options: T): T {
  const o: Record<string, unknown> = { ...(options as Record<string, unknown>) };
  for (const k of CLES_CHAINE) delete o[k];
  return o as T;
}

/** Le refus de la base est-il celui des options (clé inconnue) ? Sert au repli SANS les clés de la chaîne. */
export function estRefusOptions(erreur: unknown): boolean {
  const e = estObjet(erreur) ? erreur : {};
  return e['code'] === '22023' || (typeof e['message'] === 'string' && /Options du travail invalides/.test(e['message']));
}

/* ─── Affichage ─── */

/** « Version des plans : pd1-… » ; null sans version lisible. */
export function ligneVersionPlans(version: string | null | undefined): string | null {
  const v = versionLue(version);
  return v ? `Version des plans : ${v}` : null;
}

export interface EtatVersionAvantLancement {
  readonly ligne: string | null;
  readonly message: string;
  readonly statut: 'transmise' | 'non-transmise' | VerdictVersionRendu['statut'];
}

/**
 * Ce que l'écran de lancement dit de la version, AVANT le rendu. Le site ne connaît pas la version de la maquette qui
 * sera rendue (c'est la machine de rendu qui la recalcule) : il ne dit donc jamais « à jour » lui-même.
 *   · aucun dossier de plans versionné : message « Version non vérifiée » de la règle (même texte que le Studio) ;
 *   · version connue et transmise : elle sera comparée à la maquette avant tout calcul ;
 *   · version connue mais pas encore transmise (interrupteur éteint) : « Version non vérifiée », dit.
 */
export function etatVersionAvantLancement(type: TypeTravail | string, versionPlans: string | null | undefined, actif: boolean = chaineRendusOptionsActives()): EtatVersionAvantLancement {
  const rendu = renduDuType(type) ?? 'images';
  const v = versionLue(versionPlans);
  if (!v) { const d = verdictVersionRendu(rendu, null, null); return { ligne: null, message: d.message, statut: d.statut }; }
  const ligne = ligneVersionPlans(v);
  return actif
    ? { ligne, message: 'La maquette rendue sera comparée à cette version avant tout calcul : un rendu sur une autre version est refusé.', statut: 'transmise' }
    : { ligne, message: 'Version non vérifiée : la comparaison de la maquette rendue avec cette version n’est pas encore active.', statut: 'non-transmise' };
}
