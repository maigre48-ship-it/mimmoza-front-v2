// src/spaces/copilot/studio3d/missionLivree.ts
// =============================================================================
// MISSION-PARCOURS-1 (18/12/2026) — constat d'Albé après sa mission d'essai (Ascain, AI0001 + AI0002, M07 livré) :
// « à la fin on me redemande les parcelles, ça serait bien que tout se lance. Le problème c'est que là je ne sais pas
// où aller. » Sous la réponse de la mission, la carte « Votre parcours » disait « 0 sur 8 », redemandait le terrain,
// bloquait programme et volume, et les étapes BIM / plans disaient « Faites d'abord le volume 3D ».
//
// Ce module PUR lit, dans les messages DÉJÀ reçus (aucun appel réseau), l'état d'une mission à la carte :
//   · le bloc `progression_taches` des sorties d'outil (identifiants « mc-<uuid>-M07 » → statut par module) ;
//   · la carte « Ouvrir la maquette 3D » de M07 (`data.maquette_3d`, proposition : parcelles, commune, programme ; bons
//     des rendus commandés M14 / M15).
// Il en tire : l'héritage du parcours (terrain, programme, volume), l'état des étapes « Maquette 3D et coût travaux » et
// « Plans de principe cotés » de la carte du chat, et les actions du bloc « Et maintenant ? ».
// Rien de lisible (ancien fil, forme inattendue) : null — le parcours reste celui d'avant, à l'identique.
// =============================================================================
import { extraireRendus, type MessageSource } from '../rendu/extraction.ts';
import { codeModuleMission } from '../rendu/sectionsMission.ts';
import { cartesMaquette3D, type CarteMaquette3D } from './carteMaquette3D.ts';
import { terrainDesCriteres, type SourcesParcours } from '../../../lib/studio/parcours.ts';

export type StatutModuleMission = 'en_attente' | 'en_cours' | 'attente_utilisateur' | 'termine' | 'echec' | 'annule';

export interface ModuleMissionLu {
  readonly statut: StatutModuleMission;
  readonly libelle: string;
  /** Détail de l'étape (raison d'un échec), tel que reçu. */
  readonly detail: string | null;
}

export interface MissionLivree {
  /** Message de Mimmo qui porte l'avancement de la mission (le plus récent du fil). */
  readonly messageId: string | null;
  /** Statut par code de module (« M01 », « M12a »…). */
  readonly modules: Readonly<Record<string, ModuleMissionLu>>;
  /** IDU complets des parcelles de la mission (proposition de M07, sinon lus dans la réponse). */
  readonly parcelles: readonly string[];
  readonly commune: string | null;
  /** Nombre de logements du programme de la maquette (proposition de M07), null : inconnu. */
  readonly nbLogements: number | null;
  /** Carte de M07 (proposition dessinable, bons des rendus commandés), null : pas de maquette livrée dans le fil. */
  readonly carteMaquette: CarteMaquette3D | null;
}

type MessageMission = MessageSource & { readonly id?: string };

const RE_IDU = /\b\d[\dAB]\d{3}[\dA-Z]{3}[A-Z0-9]{2}\d{4}\b/g;
const STATUTS: readonly StatutModuleMission[] = ['en_attente', 'en_cours', 'attente_utilisateur', 'termine', 'echec', 'annule'];
const estObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

/** Le module est-il livré (terminé) ? */
export function moduleLivre(m: MissionLivree | null | undefined, code: string): boolean {
  return m?.modules[code]?.statut === 'termine';
}

/** Le module a-t-il été commandé puis non livré (échec, annulé) ? */
export function moduleNonLivre(m: MissionLivree | null | undefined, code: string): boolean {
  const s = m?.modules[code]?.statut;
  return s === 'echec' || s === 'annule';
}

/** Mission d'UN message (null : ce message ne porte pas l'avancement d'une mission à la carte). Pur. */
export function missionDuMessage(m: MessageMission): MissionLivree | null {
  if (m.role !== 'assistant' || m.status === 'streaming') return null;
  let rendus: ReturnType<typeof extraireRendus>['rendus'];
  try { rendus = extraireRendus(m).rendus; } catch { return null; }
  const modules: Record<string, ModuleMissionLu> = {};
  const textes: string[] = [];
  for (const r of rendus) {
    for (const b of r.blocs as readonly unknown[]) {
      if (!estObj(b)) continue;
      if (b.type === 'progression_taches' && Array.isArray(b.etapes)) {
        for (const e of b.etapes) {
          if (!estObj(e) || typeof e.id !== 'string') continue;
          // codeModuleMission rend les codes en capitales (« M12A ») : le catalogue écrit « M12a » / « M12b ».
          const code = codeModuleMission(e.id)?.replace(/[AB]$/, (x) => x.toLowerCase()) ?? null;
          const statut = STATUTS.find((s) => s === e.statut);
          if (!code || !statut) continue;
          modules[code] = {
            statut, libelle: typeof e.libelle === 'string' ? e.libelle.slice(0, 120) : code,
            detail: typeof e.detail === 'string' && e.detail.trim() ? e.detail.trim().slice(0, 300) : null,
          };
        }
      } else if (typeof b.markdown === 'string') textes.push(b.markdown);
    }
  }
  if (!Object.keys(modules).length) return null;
  let carte: CarteMaquette3D | null = null;
  try { carte = cartesMaquette3D((m.toolCalls ?? []) as never).find((c) => !!c.proposition) ?? null; } catch { carte = null; }
  const p = carte?.proposition ?? null;
  const lus = p ? [...p.parcelles] : [...new Set(textes.join('\n').match(RE_IDU) ?? [])].sort().slice(0, 12);
  return {
    messageId: typeof m.id === 'string' ? m.id : null,
    modules, parcelles: lus, commune: p?.commune ?? null,
    nbLogements: p?.programme.nb_logements ?? null,
    carteMaquette: carte,
  };
}

const CACHE = new WeakMap<object, MissionLivree | null>();
/** missionDuMessage, gardée par message (les messages du magasin sont remplacés, jamais modifiés). */
export function missionDuMessageMemo(m: MessageMission): MissionLivree | null {
  if (m.status === 'streaming') return null;
  if (CACHE.has(m)) return CACHE.get(m) ?? null;
  const v = missionDuMessage(m);
  CACHE.set(m, v);
  return v;
}

/** Mission la plus récente du fil (dernier message qui porte un avancement de mission), null sinon. Pur. */
export function missionLivreeDesMessages(messages: readonly MessageMission[]): MissionLivree | null {
  for (let i = messages.length - 1; i >= 0; i--) {
    const v = missionDuMessageMemo(messages[i]);
    if (v) return v;
  }
  return null;
}

// ── Héritage du parcours ────────────────────────────────────────────────────

const CONCEPTION_FAITE_OU_EN_COURS = new Set(['terminee', 'budget_atteint', 'fiche', 'en_attente', 'en_cours', 'attente_utilisateur']);

/** « AI0001 + AI0002 · Ascain » pour les parcelles de la mission ; null : inconnues. */
export function terrainDeLaMission(m: MissionLivree): string | null {
  return m.parcelles.length ? terrainDesCriteres({ parcel_ids: m.parcelles, ...(m.commune ? { commune: m.commune } : {}) }) : null;
}

/**
 * Sources du parcours COMPLÉTÉES par la mission livrée : seulement ce qui manque (une parcelle retenue, une conception
 * réelle ou une 3D préparée gardent la main). Terrain : M01 livré ou maquette M07 ; programme : M06 livré ;
 * volume : M07 livré AVEC sa maquette dessinable. Mission absente : sources rendues telles quelles (même objet).
 */
export function heriterMission(s: SourcesParcours, m: MissionLivree | null): SourcesParcours {
  if (!m) return s;
  const maquette = moduleLivre(m, 'M07') && !!m.carteMaquette?.proposition;
  const terrainMission = moduleLivre(m, 'M01') || maquette ? terrainDeLaMission(m) : null;
  const terrain = s.terrain ?? (terrainMission ? `${terrainMission} — terrain de la mission` : null);
  const logements = m.nbLogements !== null ? ` : ${String(m.nbLogements)} logement${m.nbLogements > 1 ? 's' : ''} retenu${m.nbLogements > 1 ? 's' : ''}` : '';
  const conception = moduleLivre(m, 'M06') && !(s.conception && CONCEPTION_FAITE_OU_EN_COURS.has(s.conception.statut))
    ? { statut: 'terminee', resume: `Programme et faisabilité livrés par la mission${logements}.` }
    : s.conception;
  const nbParcelles = m.parcelles.length;
  const volume = !s.volume.pret && maquette
    ? { pret: true, resume: `Maquette 3D livrée par la mission${nbParcelles > 1 ? ` (${String(nbParcelles)} parcelles)` : ''} : « Ouvrir la maquette 3D ».` }
    : s.volume;
  if (terrain === s.terrain && conception === s.conception && volume === s.volume) return s;
  return { ...s, terrain, conception, volume };
}

// ── Étapes « Maquette 3D et coût travaux » / « Plans de principe cotés » (carte du chat) ──

export const TITRE_COUT_MISSION = 'Maquette 3D et coût travaux';
export const TITRE_PLANS_MISSION = 'Plans de principe cotés';

/** Demandes PRÉREMPLIES (jamais envoyées seules) pour relancer un module non livré. */
export function demandeRelance(m: MissionLivree, quoi: 'cout' | 'plans'): string {
  const ou = m.parcelles.length ? ` (parcelles ${m.parcelles.join(', ')}${m.commune ? `, ${m.commune}` : ''})` : '';
  return quoi === 'cout'
    ? `Je voudrais le chiffrage des travaux par corps d’état et la DPGF de mon projet${ou}, à partir de la maquette 3D de la mission.`
    : `Je voudrais les plans de principe cotés (plan de masse, plans par niveau) de mon projet${ou}, à partir de la maquette 3D de la mission.`;
}

export interface EtapeMissionChat {
  readonly cle: 'bim' | 'plans';
  readonly titre: string;
  readonly statut: 'fait' | 'a_faire';
  readonly resume: string;
  readonly raison: string | null;
  /** fait : voir la section dans la réponse ; à faire : préremplir la demande. */
  readonly action: { readonly libelle: string; readonly preremplir?: string; readonly section?: string };
}

/** Raison courte d'un module non livré (détail reçu, sans la répétition « Livrable … »). */
function raisonNonLivre(m: MissionLivree, codes: readonly string[]): string | null {
  for (const c of codes) {
    const d = m.modules[c]?.detail;
    if (moduleNonLivre(m, c) && d) return d.length > 180 ? `${d.slice(0, 179)}…` : d;
  }
  return null;
}

/**
 * Étape de la carte du chat quand une maquette M07 est livrée (null : pas de maquette livrée → étape d'avant).
 * Coût : M12a ou M12b livré → fait ; sinon (refusé, en échec ou non commandé) → à relancer dans le chat.
 * Plans : M08 livré → fait ; sinon → à relancer.
 */
export function etapeMissionChat(m: MissionLivree | null, quoi: 'cout' | 'plans'): EtapeMissionChat | null {
  if (!m || !moduleLivre(m, 'M07') || !m.carteMaquette?.proposition) return null;
  const codes = quoi === 'cout' ? ['M12a', 'M12b'] : ['M08'];
  const titre = quoi === 'cout' ? TITRE_COUT_MISSION : TITRE_PLANS_MISSION;
  const cle = quoi === 'cout' ? 'bim' as const : 'plans' as const;
  const livre = codes.find((c) => moduleLivre(m, c));
  if (livre) {
    return { cle, titre, statut: 'fait', resume: `${m.modules[livre]!.libelle} : livré par la mission.`, raison: null,
      action: { libelle: 'Voir dans la réponse', section: m.modules[livre]!.libelle } };
  }
  const commande = codes.some((c) => m.modules[c]);
  const raison = raisonNonLivre(m, codes);
  return {
    cle, titre, statut: 'a_faire',
    resume: commande
      ? `Commandé dans la mission mais non livré (remboursé) — la maquette 3D est prête : vous pouvez le redemander à Mimmo.`
      : `Non commandé dans la mission — la maquette 3D est prête : demandez-le à Mimmo.`,
    raison,
    action: { libelle: commande ? 'Redemander à Mimmo' : 'Demander à Mimmo', preremplir: demandeRelance(m, quoi) },
  };
}

// ── Bloc « Et maintenant ? » ────────────────────────────────────────────────

export type ActionEtMaintenant =
  | { readonly id: 'maquette'; readonly libelle: string }
  | { readonly id: 'rendus'; readonly libelle: string }
  | { readonly id: 'dossier-banque'; readonly libelle: string }
  | { readonly id: 'brochure'; readonly libelle: string };

/**
 * Actions claires selon l'état de la mission (2 à 4 ; moins de 2 : pas de bloc, la réponse se suffit).
 * Chaque action réutilise un geste existant : bouton « Ouvrir la maquette 3D » (carte de M07), « Images & film pro »
 * de la maquette (bons de rendu), boutons « Dossier banque » et « Compléter la brochure » sous la dernière réponse.
 */
export function actionsEtMaintenant(m: MissionLivree | null): ActionEtMaintenant[] {
  if (!m) return [];
  const a: ActionEtMaintenant[] = [];
  const carte = moduleLivre(m, 'M07') ? m.carteMaquette : null;
  if (carte?.proposition) a.push({ id: 'maquette', libelle: 'Ouvrir la maquette 3D' });
  const bons = carte?.bons ?? [];
  if (carte?.proposition && bons.length) {
    const images = bons.some((b) => b.module === 'M14'); const film = bons.some((b) => b.module === 'M15');
    a.push({ id: 'rendus', libelle: images && film ? 'Lancer les images et le film commandés' : images ? 'Lancer les images commandées' : 'Lancer le film commandé' });
  }
  if (moduleLivre(m, 'M17')) a.push({ id: 'dossier-banque', libelle: 'Télécharger le dossier banque' });
  if (moduleLivre(m, 'M18')) a.push({ id: 'brochure', libelle: 'Compléter la brochure' });
  return a.length >= 2 ? a : [];
}

// ── Pont vers les boutons « Documents du projet » (DocumentsProjet.tsx) ─────

export const EVENEMENT_DOCUMENTS_PROJET = 'mimmoza:documents-projet';
export interface DemandeDocumentsProjet { readonly action: 'dossier-banque' | 'completer-brochure'; prise?: boolean }

/** Demande aux boutons « Documents du projet » de faire leur geste ; false : personne ne l'a prise. */
export function demanderDocumentsProjet(action: DemandeDocumentsProjet['action'], cible: Pick<Window, 'dispatchEvent'> | null = typeof window !== 'undefined' ? window : null): boolean {
  if (!cible) return false;
  const d: DemandeDocumentsProjet = { action };
  try { cible.dispatchEvent(new CustomEvent(EVENEMENT_DOCUMENTS_PROJET, { detail: d })); } catch { return false; }
  return d.prise === true;
}

// ── Actions du parcours quand la maquette de la mission est livrée ──────────

const CIBLES_MAQUETTE: ReadonlySet<string> = new Set(['dimensions', 'studio-batiment', 'studio-interieur', 'studio-exterieur']);
const CIBLES_PRO: ReadonlySet<string> = new Set(['feuille-image', 'feuille-film', 'feuille-visite', 'apercu', 'final']);

/**
 * Où mène une action du parcours quand la maquette M07 de la mission est livrée : « maquette » (volume, Studio,
 * extérieurs, intérieurs → la maquette de la mission), « pro » (vues, aperçu, final, film, visite → « Images & film pro »
 * de la maquette, avec les bons des rendus commandés), null : action d'avant (terrain, programme, habillage, résultats…).
 */
export function cibleMaquetteMission(m: MissionLivree | null, cible: string): 'maquette' | 'pro' | null {
  if (!m || !moduleLivre(m, 'M07') || !m.carteMaquette?.proposition) return null;
  return CIBLES_MAQUETTE.has(cible) ? 'maquette' : CIBLES_PRO.has(cible) ? 'pro' : null;
}

/** Carte à ouvrir pour la mission (« pro » : panneau Images & film pro). */
export function carteMaquetteMission(m: MissionLivree | null, pro: boolean): CarteMaquette3D | null {
  const c = m && moduleLivre(m, 'M07') && m.carteMaquette?.proposition ? m.carteMaquette : null;
  if (!c) return null;
  return pro ? { ...c, panneau: 'pro' } : c;
}
