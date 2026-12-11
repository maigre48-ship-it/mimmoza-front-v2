// supabase/functions/_shared/mission-file/versionsAtelier.ts
// =============================================================================
// FILM-PONT-ATELIER-1 (décision D-FM-2) — VERSIONS ENREGISTRÉES DE L'ATELIER 3D du projet d'une conversation, proposées
// AU DEVIS (modèle : les scénarios du film de FILM-L5-1). Lecture seule, code PUR (client injecté).
// -----------------------------------------------------------------------------
// Source (la même que celle que l'exécutant du film relit, rendu/fileStudioServeur.ts) :
//   agent_missions        (user_id, conversation_id)  → missions de la conversation ;
//   agent_conceptions     (user_id, mission_id | mission_origine_id ∈ ces missions, statut ≠ archive) → conceptions du
//                         projet (mission de conception du chat, conception « fille » écrite par le pont d'une mission
//                         à la carte, conception issue d'une prospection de la conversation) ;
//   agent_conception_versions (user_id, conception_id ∈ ces conceptions, modele_ref présent et dans le dossier du
//                         propriétaire) → versions FILMABLES, plus récentes d'abord.
// Clé d'une version au devis : « va1-<conception_id>-v<n> » (relue par le serveur, jamais crue du navigateur).
//
// RÉUTILISABLE (M14, agent IMAGES-MISSION-1) : `listerVersionsAtelier` + `versionsAtelierDevis` + `choisirVersionAtelier`
// donnent le même choix de version au devis pour tout module qui part d'une maquette de l'Atelier ; l'exécutant relit
// ensuite la version par `PortStudioServeur.versionEnregistree(conceptionId, n)` (rendu/fileStudioServeur.ts).
// =============================================================================

import { CLE_VERSION_ATELIER_M07, LIBELLE_VERSION_ATELIER_M07, RE_CLE_VERSION_ATELIER, type VersionAtelierDevis } from '../conversation/blocs.ts';
import { RAISON_SANS_VERSION_ATELIER } from '../mission-carte/configurateur.ts';
import { modeleDuProprietaire } from '../rendu/fileStudioServeur.ts';

export { CLE_VERSION_ATELIER_M07, LIBELLE_VERSION_ATELIER_M07, RAISON_SANS_VERSION_ATELIER, RE_CLE_VERSION_ATELIER, type VersionAtelierDevis };

/**
 * PARCOURS-INTEGRATION-6 (COPILOT_M07_VERSION_ATELIER) — entrée « Maquette produite par M07 (à venir) » au devis : la
 * version que M07 écrira dans cette mission (n = 0 : numéro pas encore connu, aucune date). Toujours APRÈS les versions
 * enregistrées ; proposée par défaut seulement s'il n'y en a aucune. Le site ne la montre que si M07 est coché.
 */
export const ENTREE_VERSION_M07_DEVIS: VersionAtelierDevis = { cle: CLE_VERSION_ATELIER_M07, n: 0, libelle: LIBELLE_VERSION_ATELIER_M07, creeLe: null };

// deno-lint-ignore no-explicit-any
type Requete = any; // eslint-disable-line @typescript-eslint/no-explicit-any -- client Supabase non typé
/** Client (service_role) : sous-ensemble structurel. */
export interface ClientVersionsAtelier { from(table: string): Requete }

const RE_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** Nombre maximal de versions proposées au devis. */
export const VERSIONS_ATELIER_MAX = 8;
/** Raison « impossible ici » quand la lecture des versions échoue (jamais vendu à l'aveugle). */
export const RAISON_VERSIONS_ILLISIBLES = 'versions de l’Atelier 3D illisibles pour le moment : redemandez le devis dans un instant';

export interface VersionAtelier {
  readonly conceptionId: string;
  readonly n: number;
  readonly modeleRef: string;
  readonly creeLe: string | null;
  readonly idu: string | null;
  readonly commune: string | null;
  readonly resume: string | null;
}

export const cleVersionAtelier = (conceptionId: string, n: number): string => `va1-${conceptionId.toLowerCase()}-v${n}`;

/** Clé lue sans confiance : { conceptionId, n } ou null. Pur. */
export function lireCleVersionAtelier(v: unknown): { conceptionId: string; n: number } | null {
  if (typeof v !== 'string' || !RE_CLE_VERSION_ATELIER.test(v)) return null;
  return { conceptionId: v.slice(4, 40), n: Number(v.slice(42)) };
}

const texteOuNull = (v: unknown, max: number): string | null => (typeof v === 'string' && v.trim() ? v.replace(/\s+/g, ' ').trim().slice(0, max) : null);
const temps = (v: string | null): number => { const t = v ? Date.parse(v) : NaN; return Number.isFinite(t) ? t : 0; };

/**
 * Versions FILMABLES de l'Atelier 3D pour le projet de la conversation, plus récentes d'abord (au plus `max`).
 * Identité ou conversation invalides → []. Erreur de lecture → levée (l'appelant rend M15 « impossible ici »).
 */
export async function listerVersionsAtelier(db: ClientVersionsAtelier, userId: string | null, conversationId: string | null, max = VERSIONS_ATELIER_MAX): Promise<VersionAtelier[]> {
  if (!userId || !RE_UUID.test(userId) || !conversationId || !RE_UUID.test(conversationId)) return [];
  const m = await db.from('agent_missions').select('id').eq('user_id', userId).eq('conversation_id', conversationId).limit(100);
  if (m.error) throw new Error(`lecture des missions de la conversation : ${m.error.message ?? 'erreur'}`);
  const missions = (Array.isArray(m.data) ? m.data : []).map((x: { id?: unknown }) => x.id).filter((x: unknown): x is string => typeof x === 'string' && RE_UUID.test(x));
  if (!missions.length) return [];
  const [parMission, parOrigine] = await Promise.all([
    db.from('agent_conceptions').select('id, idu, commune').eq('user_id', userId).neq('statut', 'archive').in('mission_id', missions).limit(50),
    db.from('agent_conceptions').select('id, idu, commune').eq('user_id', userId).neq('statut', 'archive').in('mission_origine_id', missions).limit(50),
  ]);
  if (parMission.error || parOrigine.error) throw new Error(`lecture des conceptions : ${(parMission.error ?? parOrigine.error).message ?? 'erreur'}`);
  const conceptions = new Map<string, { idu: string | null; commune: string | null }>();
  for (const c of [...(parMission.data ?? []), ...(parOrigine.data ?? [])] as { id?: unknown; idu?: unknown; commune?: unknown }[]) {
    if (typeof c.id === 'string' && RE_UUID.test(c.id) && !conceptions.has(c.id)) conceptions.set(c.id, { idu: texteOuNull(c.idu, 64), commune: texteOuNull(c.commune, 80) });
  }
  if (!conceptions.size) return [];
  const v = await db.from('agent_conception_versions').select('conception_id, n, modele_ref, cree_le, resume').eq('user_id', userId)
    .in('conception_id', [...conceptions.keys()]).not('modele_ref', 'is', null).order('cree_le', { ascending: false }).limit(Math.max(1, max) * 4);
  if (v.error) throw new Error(`lecture des versions de l’Atelier 3D : ${v.error.message ?? 'erreur'}`);
  const sortie: VersionAtelier[] = [];
  for (const l of (Array.isArray(v.data) ? v.data : []) as { conception_id?: unknown; n?: unknown; modele_ref?: unknown; cree_le?: unknown; resume?: unknown }[]) {
    const c = typeof l.conception_id === 'string' ? conceptions.get(l.conception_id) : undefined;
    const n = Number(l.n);
    if (!c || !Number.isInteger(n) || n < 1 || n > 999_999 || !modeleDuProprietaire(l.modele_ref, userId)) continue;
    if (sortie.some((s) => s.conceptionId === l.conception_id && s.n === n)) continue;
    sortie.push({ conceptionId: l.conception_id as string, n, modeleRef: l.modele_ref, creeLe: typeof l.cree_le === 'string' ? l.cree_le : null, idu: c.idu, commune: c.commune, resume: texteOuNull(l.resume, 300) });
  }
  // Plus récente d'abord (date d'enregistrement, puis numéro) : la première est la version proposée par défaut.
  sortie.sort((a, b) => temps(b.creeLe) - temps(a.creeLe) || b.n - a.n || a.conceptionId.localeCompare(b.conceptionId));
  return sortie.slice(0, Math.max(0, max));
}

/** Versions telles que montrées au devis (libellé lisible ; aucune donnée inventée). Pur. */
export function versionsAtelierDevis(versions: readonly VersionAtelier[]): VersionAtelierDevis[] {
  return versions.slice(0, VERSIONS_ATELIER_MAX).map((v) => ({
    cle: cleVersionAtelier(v.conceptionId, v.n), n: v.n, creeLe: v.creeLe,
    libelle: [`Version ${v.n}`, v.idu ? `parcelle ${v.idu}${v.commune ? ` (${v.commune})` : ''}` : null, v.resume].filter(Boolean).join(' · ').slice(0, 160),
  }));
}

/** Version choisie (clé du devis) relue parmi celles que le serveur propose MAINTENANT ; null si inconnue. Pur. */
export function choisirVersionAtelier(versions: readonly VersionAtelier[], cle: unknown): VersionAtelier | null {
  const l = lireCleVersionAtelier(cle);
  if (!l) return null;
  return versions.find((v) => v.conceptionId.toLowerCase() === l.conceptionId && v.n === l.n) ?? null;
}
