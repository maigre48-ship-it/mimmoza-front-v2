// supabase/functions/_shared/mission-file/pontProjet.ts
// =============================================================================
// PARCOURS-INTEGRATION-1 — raccordement du PONT (PARCOURS-PONT-1) au runner de la mission de fond.
// -----------------------------------------------------------------------------
// INTERRUPTEUR : COPILOT_MISSION_PONT_PROJET=actif (ÉTEINT par défaut ; sans lui, rien n'est écrit). Il faut AUSSI le
// secret PROJET_CORE_ACCEPTER_V2=1 (le même que projet-core-v1 : les documents écrits sont des ProjectGraph v2) ; sans
// lui, l'état n'est pas écrit et la raison est notée dans le journal de la mission (jamais d'échec silencieux).
//
//   assurerEtatProjet     état du projet (`etatProjetDepuisMission`) écrit UNE fois par mission, dans un projet
//                         NOUVEAU créé pour la mission (« Mission à la carte — … ») par la logique de projet-core-v1
//                         (`traiterRequete` : mêmes validations, même trigger M3). Un projet existant de l'utilisateur
//                         n'est JAMAIS réécrit (son contenu Studio serait remplacé). Écrit au moment où le moteur en a
//                         besoin (module long) ou quand les modules « edge » de la mission sont tous réglés.
//   assurerConceptionFille  ligne `agent_conceptions` (contrainte : mission de type « conception ») portée par une
//                         mission « conception » FILLE créée au statut « devis » (inerte : le tick ne prend jamais un
//                         devis ; pas de réservation, pas de débit), `criteres.mission_origine_id` = mission à la carte.
//                         Aucune migration (décision d'Albé du 09/12).
// Toutes les écritures sont faites au nom de l'IdentiteMission (propriétaire lu en base) et filtrées par lui.
// État du pont : `agent_missions.etat.mission_pont` (jsonb existant, aucune migration).
// =============================================================================

import { valeurInterrupteur } from '../config/interrupteurs.ts';
import type { CodeModule } from '../billing/catalogue.ts';
import type { ResultatModule } from '../mission-carte/execution.ts';
import { estUuid, type ClientMissionCarte } from '../mission-carte/port-supabase.ts';
import { conceptionDepuisMission, etatProjetDepuisMission, type SortiesMission } from '../projet/pontMission.ts';
import type { ClientDb } from '../projet/depot.ts';
import { traiterRequete } from '../../projet-core-v1/handler.ts';
import type { IdentiteMission } from './identite.ts';

export const INTERRUPTEUR_PONT_PROJET = 'COPILOT_MISSION_PONT_PROJET';
export const SECRET_ACCEPTER_V2 = 'PROJET_CORE_ACCEPTER_V2';
export const CLE_PONT = 'mission_pont';
export const pontProjetActif = (lire: (k: string) => string | undefined): boolean => valeurInterrupteur(lire, INTERRUPTEUR_PONT_PROJET) === 'actif';

/** Modules « edge » qui alimentent l'état du projet. */
export const MODULES_PONT: readonly CodeModule[] = ['M01', 'M03', 'M04', 'M05', 'M06', 'M13'];

export interface BilanRetenu { readonly source: 'dpgf_moteur'; readonly travailId: string | null; readonly le: string }
export interface EtatPont {
  projetId?: string | null;
  versionId?: string | null;
  n?: number | null;
  modules?: string[];
  manques?: string[];
  refus?: string | null;
  missionConceptionId?: string | null;
  conceptionId?: string | null;
  conceptionRefus?: string | null;
  /** Second bilan (DPGF du moteur) : retenu d'un clic par l'utilisateur (jamais automatiquement). */
  bilanRetenu?: BilanRetenu | null;
  /** Dernier second bilan produit (pour le clic « Retenir ce bilan »). */
  secondBilan?: { travailId: string | null; resultatEur: number; chargeFonciereEur: number; le: string } | null;
  /**
   * MISSION-M07-1 (interrupteur COPILOT_MISSION_M07) : en-tête du bloc de contraintes de M03 (document, date de
   * consultation, zone), gardé au dépôt du travail M07 : en tâche de fond, les blocs des modules livrés ne sont pas
   * conservés dans le point de reprise (point.ts, bornerPoint) et le contrôle du gabarit perdait son bloc à la fin.
   */
  enteteM03?: { type: 'contraintes_reglementaires'; document: string; dateConsultation: string; zone: string | null } | null;
  /**
   * PONT-M07-ATELIER-1 (interrupteur COPILOT_M07_VERSION_ATELIER) : version de l'Atelier 3D écrite à la finalisation de
   * M07 depuis le projet Studio du moteur (une seule par mission ; `sha256` = empreinte du projet), ou la raison du refus.
   */
  versionAtelier?: { conceptionId: string; n: number; modeleRef: string; sha256: string } | null;
  versionAtelierRefus?: string | null;
}

/** Sorties de la mission (forme de `SortiesMission`) depuis les modules livrés du contexte d'exécution. */
export function sortiesDepuisLivres(livres: ReadonlyMap<CodeModule, ResultatModule>): SortiesMission {
  const lignes: { code: string; statut: string }[] = [];
  const donnees: Record<string, Record<string, unknown>> = {};
  for (const [code, r] of livres) {
    lignes.push({ code, statut: 'livre' });
    if (r.donnees && typeof r.donnees === 'object') donnees[code] = { ...(r.donnees as Record<string, unknown>) };
  }
  return { lignes, donnees } as unknown as SortiesMission;
}

/** Lecture de l'état du pont (mission du propriétaire seulement). */
export async function lirePont(db: ClientMissionCarte, id: IdentiteMission): Promise<EtatPont> {
  const { data, error } = await db.from('agent_missions').select('etat').eq('id', id.missionId).eq('user_id', id.userId).maybeSingle();
  if (error) throw new Error(`lecture du pont : ${error.message ?? 'erreur'}`);
  const e = data?.etat && typeof data.etat === 'object' ? (data.etat as Record<string, unknown>)[CLE_PONT] : null;
  return e && typeof e === 'object' && !Array.isArray(e) ? { ...(e as EtatPont) } : {};
}

/** Écriture de l'état du pont (lecture-modification-écriture de `etat`, les autres clés gardées). */
export async function ecrirePont(db: ClientMissionCarte, id: IdentiteMission, pont: EtatPont): Promise<void> {
  const lu = await db.from('agent_missions').select('etat').eq('id', id.missionId).eq('user_id', id.userId).maybeSingle();
  if (lu.error || !lu.data) throw new Error(`lecture du pont : ${lu.error?.message ?? 'mission introuvable'}`);
  const avant = lu.data.etat && typeof lu.data.etat === 'object' && !Array.isArray(lu.data.etat) ? lu.data.etat as Record<string, unknown> : {};
  const r = await db.from('agent_missions').update({ etat: { ...avant, [CLE_PONT]: pont } }).eq('id', id.missionId).eq('user_id', id.userId).select('id');
  if (r.error || !Array.isArray(r.data) || r.data.length !== 1) throw new Error(`écriture du pont : ${r.error?.message ?? 'mission introuvable'}`);
}

/**
 * État du projet de la mission, écrit UNE fois (projet créé pour la mission). Rend le projet et la version (sans
 * bâtiment : le document vient de la mission) que le moteur prendra pour source.
 */
export async function assurerEtatProjet(a: {
  readonly db: ClientMissionCarte; readonly identite: IdentiteMission; readonly sorties: SortiesMission;
  readonly lire: (k: string) => string | undefined; readonly horloge: () => number; readonly nom?: string | null;
  readonly nouvelUuid?: () => string;
}): Promise<{ ok: true; pont: EtatPont } | { ok: false; raison: string; pont: EtatPont }> {
  const pont = await lirePont(a.db, a.identite);
  if (estUuid(pont.projetId) && estUuid(pont.versionId)) {
    // Projet déjà écrit : revérifié chez ce propriétaire (jamais le projet d'un autre).
    const p = await a.db.from('projects').select('id').eq('id', pont.projetId).eq('user_id', a.identite.userId).maybeSingle();
    if (p.error || !p.data) return { ok: false, raison: 'projet de la mission introuvable chez son propriétaire', pont };
    return { ok: true, pont };
  }
  if (a.lire(SECRET_ACCEPTER_V2) !== '1') {
    const raison = 'état du projet non enregistré : le cœur de projet n’accepte pas encore les documents ProjectGraph v2 (secret PROJET_CORE_ACCEPTER_V2 non posé)';
    if (pont.refus !== raison) await ecrirePont(a.db, a.identite, { ...pont, refus: raison });
    return { ok: false, raison, pont: { ...pont, refus: raison } };
  }
  const projetId = (a.nouvelUuid ?? (() => crypto.randomUUID()))();
  const horodatage = new Date(a.horloge()).toISOString();
  const m01 = (a.sorties.donnees as Record<string, Record<string, unknown> | undefined>).M01 ?? {};
  const nom = (a.nom ?? `Mission à la carte — ${typeof m01.adresse === 'string' && m01.adresse ? m01.adresse : typeof m01.idu === 'string' ? m01.idu : 'parcelle'}`).slice(0, 200);
  const etat = etatProjetDepuisMission(a.sorties, { projetId, horodatage, nom, auteur: 'mission à la carte' });
  const insee = typeof m01.code_insee === 'string' && /^[0-9][0-9AB][0-9]{3}$/.test(m01.code_insee) ? m01.code_insee : undefined;
  const lat = typeof m01.lat === 'number' && typeof m01.lng === 'number' ? m01.lat : null;
  const corps = {
    id: projetId, nom, graphe: etat.graphe, origine: 'mission', libelle: 'État du projet issu de la mission à la carte',
    ...(insee ? { communeInsee: insee } : {}),
    ...(typeof m01.commune === 'string' && m01.commune ? { communeNom: m01.commune.slice(0, 120) } : {}),
    ...(typeof m01.idu === 'string' && m01.idu.length <= 20 ? { parcellesIdu: [m01.idu] } : {}),
    ...(lat !== null ? { latitude: m01.lat, longitude: m01.lng } : {}),
  };
  const rep = await traiterRequete(new Request('https://interne.local/projet-core-v1/projets', { method: 'POST', body: JSON.stringify(corps) }), {
    db: a.db as unknown as ClientDb, userId: a.identite.userId, maintenant: () => new Date(a.horloge()),
    validation: { accepterV2: true },
  });
  const j = await rep.json().catch(() => ({})) as { ok?: boolean; message?: string; projet?: { id?: unknown }; version?: { id?: unknown; n?: unknown } };
  if (!j.ok || !estUuid(j.version?.id)) {
    const raison = `état du projet refusé par le cœur de projet : ${String(j.message ?? rep.status).slice(0, 300)}`;
    await ecrirePont(a.db, a.identite, { ...pont, refus: raison });
    return { ok: false, raison, pont: { ...pont, refus: raison } };
  }
  const nouveau: EtatPont = {
    ...pont, projetId, versionId: j.version!.id as string, n: typeof j.version?.n === 'number' ? j.version.n : 1,
    modules: [...etat.modulesRepris], manques: [...etat.manques].slice(0, 20), refus: null,
  };
  await ecrirePont(a.db, a.identite, nouveau);
  return { ok: true, pont: nouveau };
}

/** Ligne `agent_conceptions` portée par une mission « conception » FILLE (une seule par mission à la carte). */
export async function assurerConceptionFille(a: {
  readonly db: ClientMissionCarte; readonly identite: IdentiteMission; readonly sorties: SortiesMission;
}): Promise<{ ok: true; conceptionId: string; missionConceptionId: string } | { ok: false; raison: string }> {
  const pont = await lirePont(a.db, a.identite);
  if (estUuid(pont.conceptionId) && estUuid(pont.missionConceptionId)) return { ok: true, conceptionId: pont.conceptionId, missionConceptionId: pont.missionConceptionId };
  const c = conceptionDepuisMission(a.sorties);
  if (!c.ok) return { ok: false, raison: c.raisons.join(' ; ') };
  let fille = estUuid(pont.missionConceptionId) ? pont.missionConceptionId : null;
  if (!fille) {
    const m = await a.db.from('agent_missions').insert({
      user_id: a.identite.userId, type: 'conception', statut: 'devis', origine: 'chat',
      ...(a.identite.conversationId ? { conversation_id: a.identite.conversationId } : {}),
      ...(estUuid(pont.projetId) ? { projet_id: pont.projetId } : a.identite.projetId ? { projet_id: a.identite.projetId } : {}),
      objectif: `Conception issue de la mission à la carte (parcelle ${String(c.champs.idu)})`.slice(0, 2000),
      criteres: { mission_origine_id: a.identite.missionId, origine: 'mission_carte', cle_mission: a.identite.cleMission },
    }).select('id').single();
    if (m.error || !estUuid(m.data?.id)) {
      const raison = `mission de conception fille non créée : ${String(m.error?.message ?? 'erreur').slice(0, 200)}`;
      await ecrirePont(a.db, a.identite, { ...pont, conceptionRefus: raison });
      return { ok: false, raison };
    }
    fille = m.data.id as string;
    await ecrirePont(a.db, a.identite, { ...pont, missionConceptionId: fille });
  }
  const ins = await a.db.from('agent_conceptions').insert({
    ...c.champs, user_id: a.identite.userId, mission_id: fille, mission_origine_id: a.identite.missionId,
  }).select('id').single();
  if (ins.error || !estUuid(ins.data?.id)) {
    const raison = `dossier de conception non écrit : ${String(ins.error?.message ?? 'erreur').slice(0, 200)}`;
    await ecrirePont(a.db, a.identite, { ...(await lirePont(a.db, a.identite)), conceptionRefus: raison });
    return { ok: false, raison };
  }
  await ecrirePont(a.db, a.identite, { ...(await lirePont(a.db, a.identite)), missionConceptionId: fille, conceptionId: ins.data.id as string, conceptionRefus: null });
  return { ok: true, conceptionId: ins.data.id as string, missionConceptionId: fille };
}

/** Les modules « edge » du devis qui alimentent le pont sont-ils tous réglés (livrés ou en échec) ? */
export function modulesPontRegles(codes: readonly CodeModule[], statut: (c: CodeModule) => string | undefined): boolean {
  return codes.filter((c) => MODULES_PONT.includes(c)).every((c) => { const s = statut(c); return s === 'livre' || s === 'echec' || s === 'rembourse' || s === 'retire' || s === 'annule'; });
}
