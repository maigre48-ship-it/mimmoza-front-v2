// supabase/functions/_shared/mission-file/pontAtelier.ts
// =============================================================================
// PONT-M07-ATELIER-1 (décision D-FPA-4, validée par Albé le 11/12) — la maquette produite par le moteur pour M07 devient
// une VERSION ENREGISTRÉE de l'Atelier 3D (filmable par M15, imageable par M14), sans action du client, sans migration.
// -----------------------------------------------------------------------------
// INTERRUPTEUR : COPILOT_M07_VERSION_ATELIER=actif (ÉTEINT par défaut ; seule la valeur exacte « actif » l'allume).
// Éteint : rien n'est lu ni écrit, la mission est identique à l'octet près.
//
// Source : `donnees.dossierProjet.studio` du résultat du travail moteur `dossier-projet` (contrat de résultat
// `mimmoza.moteur.dossier-projet` version 2, Studio branche pont-m07-atelier-studio-1) : texte `.mstudio.json` produit
// par le sérialiseur du Studio (`buildPersistablePayload`), métriques et conformité calculées par le Studio
// (`lireConception`, comme « Enregistrer cette version »). Lu SANS confiance : empreinte SHA-256 revérifiée, métriques
// et contrôles relus par les lecteurs du contrat de conception (`lireMetriques`, `lireControles`).
//
// Écriture : la MÊME que l'Atelier (`conceptionApi.enregistrerVersion`) — fichier `modele-v<n>-<8 hex>.mstudio.json`
// dans le seau `agent-conception` (dossier du propriétaire), puis ligne `agent_conception_versions` (n = version
// courante + 1, relue ; 23505 → relire et réessayer, 3 fois au plus), au nom de l'IdentiteMission, origine
// `generation` (valeur admise par la contrainte SQL existante : AUCUNE migration). `bilan` : null (colonne facultative ;
// le bilan de la mission reste celui de M13 / du second bilan, jamais recopié ici).
// Une seule fois par mission : les 8 hex du nom sont ceux de l'empreinte du projet (déterministes) ; une version de la
// conception déjà rattachée à ce projet (même suffixe) est REPRISE, jamais doublée — même après une coupure entre
// l'insertion et l'écriture du pont. Conception : la conception FILLE de la mission (`assurerConceptionFille`).
// =============================================================================

import { valeurInterrupteur } from '../config/interrupteurs.ts';
import { lireControles, lireMetriques, type ControleRegle, type MetriquesModele } from '../../../../src/spaces/promoteur/shared/echangeStudio/conception.ts';
import { estUuid, type ClientMissionCarte } from '../mission-carte/port-supabase.ts';
import type { SortiesMission } from '../projet/pontMission.ts';
import type { IdentiteMission } from './identite.ts';
import { assurerConceptionFille, ecrirePont, lirePont } from './pontProjet.ts';

export const INTERRUPTEUR_M07_VERSION_ATELIER = 'COPILOT_M07_VERSION_ATELIER';
export const m07VersionAtelierActive = (lire: (k: string) => string | undefined): boolean => valeurInterrupteur(lire, INTERRUPTEUR_M07_VERSION_ATELIER) === 'actif';

/** Seau et chemin du modèle : mêmes que l'Atelier (src/spaces/copilot/agent/conception/conceptionLogique.ts). */
export const BUCKET_CONCEPTION = 'agent-conception';
export const cheminModeleAtelier = (uid: string, conceptionId: string, n: number, suffixe: string): string =>
  `${uid}/${conceptionId}/modele-v${n}-${suffixe}.mstudio.json`;
/** Taille maximale d'un modèle (même valeur que TAILLE_MAX_MODELE du contrat de conception : 25 Mo). */
export const TAILLE_MAX_MODELE_ATELIER = 25_000_000;
export const ORIGINE_VERSION_M07 = 'generation' as const;

/** Projet Studio relu dans le résultat du moteur. */
export interface ProjetStudioMoteur {
  readonly texte: string;
  readonly sha256: string;
  readonly octets: number;
  readonly metriques: MetriquesModele;
  readonly conformite: ControleRegle[];
  readonly resume: string;
}

type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj => (v && typeof v === 'object' && !Array.isArray(v) ? v as Obj : {});

async function sha256Hex(texte: string): Promise<string> {
  const h = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(texte));
  return Array.from(new Uint8Array(h), (o) => o.toString(16).padStart(2, '0')).join('');
}

/**
 * Projet Studio du résultat d'un travail `dossier-projet`, ou { absent } avec la raison (contrat v1, champ manquant,
 * empreinte fausse, métriques illisibles…). Rien n'est complété ni deviné.
 */
export async function projetStudioDuResultat(resultat: unknown): Promise<{ projet: ProjetStudioMoteur } | { absent: string }> {
  const dp = obj(obj(obj(resultat).donnees).dossierProjet);
  if (typeof dp.version !== 'number' || dp.version < 2) return { absent: 'résultat du moteur sans projet Studio (contrat de résultat version 1)' };
  const s = obj(dp.studio);
  if (!Object.keys(s).length) return { absent: 'résultat du moteur sans projet Studio' };
  if (s.format !== 'mimmozia-studio' || s.extension !== '.mstudio.json') return { absent: 'projet Studio : format inattendu' };
  if (typeof s.texte !== 'string' || !s.texte) return { absent: 'projet Studio : texte absent' };
  const octets = new TextEncoder().encode(s.texte).byteLength;
  if (octets > TAILLE_MAX_MODELE_ATELIER) return { absent: 'projet Studio trop volumineux (25 Mo au plus)' };
  if (typeof s.sha256 !== 'string' || !/^[a-f0-9]{64}$/.test(s.sha256) || s.sha256 !== await sha256Hex(s.texte)) return { absent: 'projet Studio : empreinte SHA-256 fausse' };
  if (s.octets !== octets) return { absent: 'projet Studio : taille annoncée fausse' };
  let racine: unknown;
  try { racine = JSON.parse(s.texte); } catch { return { absent: 'projet Studio : JSON illisible' }; }
  if (obj(racine).app !== 'mimmozia-studio') return { absent: 'projet Studio : ce n’est pas un projet Mimmoza Studio' };
  const metriques = lireMetriques(s.metriques);
  if (!metriques) return { absent: 'projet Studio : métriques illisibles' };
  const conformite = lireControles(s.conformite);
  const resume = typeof s.resume === 'string' && s.resume.trim() ? s.resume.trim().slice(0, 1000) : 'Maquette produite par le moteur (M07)';
  return { projet: { texte: s.texte, sha256: s.sha256, octets, metriques, conformite, resume } };
}

/** Client : celui de la mission (service_role) + le stockage de supabase-js. */
export interface ClientAtelier extends ClientMissionCarte {
  readonly storage?: { from(seau: string): { upload(chemin: string, corps: Blob, o: { contentType: string; upsert: boolean }): PromiseLike<{ error: { message?: string; statusCode?: string | number } | null }> } };
}

/** Version de l'Atelier écrite (ou reprise) pour la maquette de M07. */
export interface VersionAtelierM07 { readonly conceptionId: string; readonly n: number; readonly modeleRef: string; readonly sha256: string; readonly reprise: boolean }

const dejaDepose = (e: { message?: string; statusCode?: string | number }) => String(e.statusCode ?? '') === '409' || /already exists|duplicate/i.test(e.message ?? '');

/**
 * Écrit (une fois) la version de conception de la maquette de M07. Ne lève jamais : { ok: false, raison } sinon
 * (M07 reste livré ; la raison est notée dans les données de M07 et dans le pont).
 */
export async function enregistrerVersionM07(a: {
  readonly db: ClientAtelier; readonly identite: IdentiteMission; readonly sorties: SortiesMission; readonly projet: ProjetStudioMoteur;
}): Promise<{ ok: true; version: VersionAtelierM07 } | { ok: false; raison: string }> {
  try {
    const uid = a.identite.userId;
    if (a.identite.origine !== 'base' || !estUuid(uid)) return { ok: false, raison: 'identité de mission invalide' };
    const suffixe = a.projet.sha256.slice(0, 8);
    // Déjà écrite pour CE projet (pont noté, ou coupure après l'insertion) : reprise, jamais doublée.
    const pont0 = await lirePont(a.db, a.identite);
    const deja = pont0.versionAtelier;
    if (deja && deja.sha256 === a.projet.sha256 && estUuid(deja.conceptionId)) return { ok: true, version: { ...deja, reprise: true } };
    const c = await assurerConceptionFille({ db: a.db, identite: a.identite, sorties: a.sorties });
    if (!c.ok) return { ok: false, raison: `conception de la mission absente : ${c.raison}` };
    const lues = await a.db.from('agent_conception_versions').select('n, modele_ref').eq('user_id', uid).eq('conception_id', c.conceptionId).limit(1000);
    if (lues.error) return { ok: false, raison: `lecture des versions : ${String(lues.error.message ?? 'erreur').slice(0, 200)}` };
    const existante = (Array.isArray(lues.data) ? lues.data as { n?: unknown; modele_ref?: unknown }[] : [])
      .find((l) => typeof l.modele_ref === 'string' && l.modele_ref.startsWith(`${uid}/${c.conceptionId}/`) && l.modele_ref.endsWith(`-${suffixe}.mstudio.json`));
    const noter = async (v: VersionAtelierM07) => {
      await ecrirePont(a.db, a.identite, { ...(await lirePont(a.db, a.identite)), versionAtelier: { conceptionId: v.conceptionId, n: v.n, modeleRef: v.modeleRef, sha256: v.sha256 }, versionAtelierRefus: null });
      return { ok: true as const, version: v };
    };
    if (existante) return await noter({ conceptionId: c.conceptionId, n: Number(existante.n), modeleRef: existante.modele_ref as string, sha256: a.projet.sha256, reprise: true });
    const stockage = a.db.storage;
    if (!stockage) return { ok: false, raison: 'stockage indisponible sur ce client' };
    for (let essai = 0; essai < 3; essai++) {
      const cv = await a.db.from('agent_conceptions').select('version_courante').eq('id', c.conceptionId).eq('user_id', uid).maybeSingle();
      if (cv.error || !cv.data) return { ok: false, raison: 'conception de la mission introuvable chez son propriétaire' };
      const n = Math.max(0, Number((cv.data as { version_courante?: unknown }).version_courante ?? 0) || 0) + 1;
      const chemin = cheminModeleAtelier(uid, c.conceptionId, n, suffixe);
      const dep = await stockage.from(BUCKET_CONCEPTION).upload(chemin, new Blob([a.projet.texte], { type: 'application/json' }), { contentType: 'application/json', upsert: false });
      // Même nom = même n et même projet (empreinte) : un dépôt déjà fait (reprise) est gardé tel quel.
      if (dep.error && !dejaDepose(dep.error)) return { ok: false, raison: `dépôt du modèle : ${String(dep.error.message ?? 'erreur').slice(0, 200)}` };
      const ins = await a.db.from('agent_conception_versions').insert({
        conception_id: c.conceptionId, user_id: uid, n, origine: ORIGINE_VERSION_M07, resume: a.projet.resume,
        metriques: a.projet.metriques, conformite: a.projet.conformite, bilan: null, modele_ref: chemin,
      }).select('n, modele_ref').single();
      if (ins.error?.code === '23505') continue;
      if (ins.error || !ins.data) return { ok: false, raison: `version non enregistrée : ${String(ins.error?.message ?? 'erreur').slice(0, 200)}` };
      return await noter({ conceptionId: c.conceptionId, n, modeleRef: chemin, sha256: a.projet.sha256, reprise: false });
    }
    return { ok: false, raison: 'd’autres versions sont enregistrées en même temps (3 essais)' };
  } catch (e) {
    return { ok: false, raison: `écriture de la version : ${e instanceof Error ? e.message.slice(0, 200) : 'erreur'}` };
  }
}

/**
 * Appel de la finalisation de M07 (interrupteur allumé) : données à AJOUTER au résultat de M07.
 * Résultat sans projet Studio (contrat v1) : {} — rien n'est écrit, rien ne change. Projet présent : version écrite
 * (ou reprise) → `version_atelier` ; échec → `version_atelier_refus` (raison) et pont noté, M07 reste livré.
 */
export async function versionAtelierDeM07(a: {
  readonly db: ClientAtelier; readonly identite: IdentiteMission; readonly sorties: SortiesMission; readonly resultat: unknown;
}): Promise<Record<string, unknown>> {
  const dp = obj(obj(obj(a.resultat).donnees).dossierProjet);
  if (typeof dp.version !== 'number' || dp.version < 2 || !Object.keys(obj(dp.studio)).length) return {};
  const lu = await projetStudioDuResultat(a.resultat);
  const r = 'projet' in lu ? await enregistrerVersionM07({ db: a.db, identite: a.identite, sorties: a.sorties, projet: lu.projet }) : { ok: false as const, raison: lu.absent };
  if (r.ok) {
    return { version_atelier: { conception_id: r.version.conceptionId, n: r.version.n, modele_ref: r.version.modeleRef, origine: ORIGINE_VERSION_M07, sha256: r.version.sha256 } };
  }
  try { await ecrirePont(a.db, a.identite, { ...(await lirePont(a.db, a.identite)), versionAtelierRefus: r.raison }); } catch { /* raison gardée dans les données de M07 */ }
  return { version_atelier_refus: r.raison };
}
