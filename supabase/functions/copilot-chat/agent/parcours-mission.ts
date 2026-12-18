// supabase/functions/copilot-chat/agent/parcours-mission.ts
// =============================================================================
// MISSION-ECARTS-1 (point 6) — le bloc « PARCOURS — FAIT FOI » hérite de la mission à la carte LIVRÉE dans le fil.
//
// Constat (18/12/2026, Ascain AI0001 + AI0002) : après la mission (M01, M06, M07 livrés, bons M14 / M15 commandés), une
// demande d'images pouvait recevoir « choisissez le terrain » : le bloc serveur ne lisait que les missions de conception,
// la 3D préparée et les rendus — pas la mission à la carte. Le site (lot MISSION-PARCOURS-1, missionLivree.ts) lit déjà
// cette mission dans la sortie de l'outil `mission_carte` ; le serveur lit LA MÊME CHOSE, dans copilot_tool_calls :
//   · bloc `progression_taches` de la sortie (identifiants « mc-<uuid>-Mxx » → statut par module) ;
//   · carte `data.maquette_3d` de M07 (proposition : parcelles, commune, programme.nb_logements ; bons des rendus M14 / M15).
// Héritage (mêmes règles que le site) : terrain (M01 livré ou maquette), programme (M06 livré), volume (M07 livré avec sa
// maquette dessinable) — seulement ce qui manque. Consigne : images / film → « Ouvrir la maquette 3D » › « Images & film
// pro », avec les bons déjà commandés ; jamais redemander le terrain. Rien de lisible : null, bloc d'avant à l'identique.
// Module PUR.
// =============================================================================
import { terrainDesCriteres, type SourcesParcours } from '../../../../src/lib/studio/parcours.ts';

export interface BonRenduMission { readonly module: 'M14' | 'M15'; readonly libelle: string; readonly jetons: number | null; readonly expireLe: string | null }
export interface MissionLivreeServeur {
  readonly missionId: string | null;
  /** Statut par code de module (« M01 », « M12a »…), tel que reçu dans la progression. */
  readonly modules: Readonly<Record<string, string>>;
  readonly parcelles: readonly string[];
  readonly commune: string | null;
  readonly nbLogements: number | null;
  /** Maquette de M07 dessinable (proposition présente) et M07 livré. */
  readonly maquette: boolean;
  readonly bons: readonly BonRenduMission[];
}

/** Outil dont les sorties portent la mission (= OUTIL_MISSION_CARTE de mission-carte.ts ; pas d'import : graphe). */
export const OUTIL_SORTIES_A_LA_CARTE = 'mission_carte';

const estObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const RE_ETAPE = /^(mc-[0-9a-z-]{6,80})-(M\d{2}[ab]?)$/i;
const RE_IDU = /^\d[\dAB]\d{3}[\dA-Z]{3}[A-Z0-9]{2}\d{4}$/;
const STATUTS = new Set(['en_attente', 'en_cours', 'attente_utilisateur', 'termine', 'echec', 'annule']);
const livre = (m: MissionLivreeServeur, code: string) => m.modules[code] === 'termine';

/** Mission livrée lue dans UNE sortie de l'outil `mission_carte` (copilot_tool_calls.tool_output) ; null sinon. Pur. */
export function missionDeLaSortie(sortie: unknown): MissionLivreeServeur | null {
  if (!estObj(sortie)) return null;
  const data = estObj(sortie.data) ? sortie.data : sortie;
  const mb = estObj(data.mimmoza_blocs) ? data.mimmoza_blocs : null;
  const blocs = mb && Array.isArray(mb.blocs) ? mb.blocs : [];
  const modules: Record<string, string> = {};
  let missionId: string | null = null;
  for (const b of blocs) {
    if (!estObj(b) || b.type !== 'progression_taches' || !Array.isArray(b.etapes)) continue;
    for (const e of b.etapes) {
      if (!estObj(e) || typeof e.id !== 'string' || typeof e.statut !== 'string' || !STATUTS.has(e.statut)) continue;
      const m = RE_ETAPE.exec(e.id);
      if (!m) continue;
      missionId ??= m[1];
      modules[m[2].replace(/[AB]$/, (x) => x.toLowerCase())] = e.statut;
    }
  }
  if (!Object.keys(modules).length) return null;
  const carte = estObj(data.maquette_3d) ? data.maquette_3d : null;
  const p = carte && estObj(carte.proposition) ? carte.proposition : null;
  const parcelles = p && Array.isArray(p.parcelles) ? p.parcelles.filter((x): x is string => typeof x === 'string' && RE_IDU.test(x)).slice(0, 12) : [];
  const prog = p && estObj(p.programme) ? p.programme : null;
  const nb = prog && typeof prog.nb_logements === 'number' && Number.isFinite(prog.nb_logements) && prog.nb_logements > 0 ? Math.round(prog.nb_logements) : null;
  const bons: BonRenduMission[] = (carte && Array.isArray(carte.rendus) ? carte.rendus : []).flatMap((r) => {
    if (!estObj(r) || (r.module !== 'M14' && r.module !== 'M15') || typeof r.bon !== 'string' || !r.bon) return [];
    return [{
      module: r.module, libelle: typeof r.libelle === 'string' ? r.libelle.slice(0, 80) : r.module === 'M14' ? 'images de la mission' : 'film de la mission',
      jetons: typeof r.jetons === 'number' && Number.isFinite(r.jetons) ? r.jetons : null, expireLe: typeof r.expire_le === 'string' ? r.expire_le.slice(0, 10) : null,
    }];
  });
  return {
    missionId, modules, parcelles, commune: p && typeof p.commune === 'string' && p.commune.trim() ? p.commune.trim().slice(0, 80) : null,
    nbLogements: nb, maquette: modules.M07 === 'termine' && !!p, bons,
  };
}

/** Mission la plus récente parmi des sorties (de la plus récente à la plus ancienne) ; null : aucune. Pur. */
export function missionLivreeDesSorties(sorties: readonly unknown[]): MissionLivreeServeur | null {
  for (const s of sorties) { const m = missionDeLaSortie(s); if (m) return m; }
  return null;
}

const CONCEPTION_FAITE_OU_EN_COURS = new Set(['terminee', 'budget_atteint', 'fiche', 'en_attente', 'en_cours', 'attente_utilisateur']);

/** Sources du parcours complétées par la mission livrée (mêmes règles que le site, missionLivree.heriterMission). Pur. */
export function heriterMissionServeur(s: SourcesParcours, m: MissionLivreeServeur | null): SourcesParcours {
  if (!m) return s;
  const terrainMission = (livre(m, 'M01') || m.maquette) && m.parcelles.length
    ? terrainDesCriteres({ parcel_ids: m.parcelles, ...(m.commune ? { commune: m.commune } : {}) }) : null;
  const terrain = s.terrain ?? (terrainMission ? `${terrainMission} — terrain de la mission` : null);
  const logements = m.nbLogements !== null ? ` : ${String(m.nbLogements)} logement${m.nbLogements > 1 ? 's' : ''} retenu${m.nbLogements > 1 ? 's' : ''}` : '';
  const conception = livre(m, 'M06') && !(s.conception && CONCEPTION_FAITE_OU_EN_COURS.has(s.conception.statut))
    ? { statut: 'terminee', resume: `Programme et faisabilité livrés par la mission${logements}.` } : s.conception;
  const volume = !s.volume.pret && m.maquette
    ? { pret: true, resume: `Maquette 3D livrée par la mission${m.parcelles.length > 1 ? ` (${String(m.parcelles.length)} parcelles)` : ''} : « Ouvrir la maquette 3D ».` }
    : s.volume;
  if (terrain === s.terrain && conception === s.conception && volume === s.volume) return s;
  return { ...s, terrain, conception, volume };
}

/** Consigne ajoutée au bloc « PARCOURS — FAIT FOI » quand la maquette de la mission est livrée ('' sinon). Pur. */
export function consigneMissionLivree(m: MissionLivreeServeur | null): string {
  if (!m || !m.maquette) return '';
  const terrain = m.parcelles.length ? `${m.parcelles.join(', ')}${m.commune ? ` (${m.commune})` : ''}` : 'celui de la mission';
  const bons = m.bons.map((b) => `${b.libelle}${b.jetons !== null ? ` (${String(b.jetons)} jetons au plus, débités à la livraison)` : ''}${b.expireLe ? `, bon valable jusqu’au ${b.expireLe.slice(8, 10)}/${b.expireLe.slice(5, 7)}/${b.expireLe.slice(0, 4)}` : ''}`);
  return [
    '# MISSION À LA CARTE LIVRÉE DANS CETTE CONVERSATION (sortie de la mission relue à l’instant — FAIT FOI)',
    `Terrain : ${terrain}${livre(m, 'M06') ? ` ; programme livré${m.nbLogements !== null ? ` (${String(m.nbLogements)} logements)` : ''}` : ''} ; maquette 3D livrée (M07).`,
    'Ne redemande JAMAIS le terrain, les parcelles ni le programme : ils sont connus.',
    bons.length
      ? `Images et film DÉJÀ COMMANDÉS dans la mission : ${bons.join(' ; ')}. Pour les lancer : bouton « Ouvrir la maquette 3D » sous la réponse de la mission, puis « Images & film pro » — aucun nouveau devis, ne propose pas de les recommander.`
      : 'Pour des images ou un film : bouton « Ouvrir la maquette 3D » sous la réponse de la mission, puis « Images & film pro ».',
  ].join('\n');
}
