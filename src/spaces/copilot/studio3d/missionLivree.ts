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
// PANNEAU-PLANS-1 : onglets « BIM € » / « Plans » du panneau latéral (Espace 3D) quand la mission a livré la maquette.
import type { EtapeBim } from './bim/bimChat.ts';
import { allerALaSection } from '../rendu/sectionsMission.ts';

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
  /** PANNEAU-PLANS-1 — fichiers déjà listés dans la réponse (blocs `liste_documents`), rangés par onglet. */
  readonly documents?: readonly DocumentMission[];
  /** PANNEAU-PLANS-1 — titres des blocs de livrables (listes de fichiers, aperçus) : repères de défilement par onglet. */
  readonly reperes?: readonly { readonly titre: string; readonly rubrique: RubriqueMission }[];
}

/** Onglet du panneau latéral qui montre un livrable de la mission : plans (M08) ou maquette et coût (M09, M12a, M12b). */
export type RubriqueMission = 'plans' | 'cout';

export interface DocumentMission {
  readonly titre: string;
  /** « PDF », « DXF », « IFC », « XLSX »… tel que reçu. */
  readonly format: string;
  /** Fichier du stockage Mimmoza (seaux du contrat des blocs), signé au clic ; null : pas de fichier téléchargeable. */
  readonly media: { readonly seau: SeauMission; readonly chemin: string } | null;
  readonly rubrique: RubriqueMission;
}
type SeauMission = 'studio-rendus' | 'bim-livrables' | 'visites';
const SEAUX_MISSION: readonly SeauMission[] = ['studio-rendus', 'bim-livrables', 'visites'];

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
  const documents: DocumentMission[] = [];
  const reperes: { titre: string; rubrique: RubriqueMission }[] = [];
  for (const r of rendus) {
    for (const b of r.blocs as readonly unknown[]) {
      if (!estObj(b)) continue;
      if (b.type === 'liste_documents' || b.type === 'apercu_plan' || b.type === 'apercu_bim') {
        lireBlocLivrable(b, documents, reperes);
        continue;
      }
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
    documents: documents.slice(0, 12), reperes: reperes.slice(0, 12),
  };
}

/** Onglet d'un livrable d'après le titre de son bloc, sinon son format (null : ni plans ni maquette / coût). */
export function rubriqueLivrable(titreBloc: string, format: string | null): RubriqueMission | null {
  const t = titreBloc.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  if (/\bplans?\b/.test(t)) return 'plans';
  if (/\b(bim|ifc|dpgf|chiffrage|corps d.etat|cout)\b/.test(t)) return 'cout';
  const f = (format ?? '').toUpperCase();
  return f === 'DXF' ? 'plans' : f === 'IFC' || f === 'XLSX' ? 'cout' : null;
}

/** Fichiers et repère d'un bloc de livrable (liste de documents, aperçu de plan ou de maquette BIM). */
function lireBlocLivrable(b: Record<string, unknown>, documents: DocumentMission[], reperes: { titre: string; rubrique: RubriqueMission }[]): void {
  const titreBloc = typeof b.titre === 'string' ? b.titre.trim().slice(0, 160) : '';
  const parDefaut = b.type === 'apercu_plan' ? 'plans' as const : b.type === 'apercu_bim' ? 'cout' as const : null;
  let rubriqueBloc: RubriqueMission | null = parDefaut ?? (titreBloc ? rubriqueLivrable(titreBloc, null) : null);
  if (b.type === 'liste_documents' && Array.isArray(b.documents)) {
    for (const d of b.documents) {
      if (!estObj(d) || typeof d.titre !== 'string' || d.statut !== 'pret') continue;
      const format = typeof d.format === 'string' ? d.format.slice(0, 8) : '';
      const rubrique = rubriqueLivrable(titreBloc, format) ?? rubriqueLivrable(d.titre, format);
      if (!rubrique) continue;
      rubriqueBloc ??= rubrique;
      const seau = estObj(d.media) ? SEAUX_MISSION.find((x) => x === (d.media as Record<string, unknown>).seau) : undefined;
      const m = seau && estObj(d.media) && typeof d.media.chemin === 'string' ? { seau, chemin: d.media.chemin } : null;
      documents.push({ titre: d.titre.slice(0, 120), format, media: m, rubrique });
    }
  }
  if (titreBloc && rubriqueBloc) reperes.push({ titre: titreBloc, rubrique: rubriqueBloc });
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

// ── PANNEAU-PLANS-1 : onglets du panneau latéral (Espace 3D) ────────────────

/** Modules de la mission montrés par chaque onglet du panneau latéral. */
export const MODULES_ONGLET: Readonly<Record<RubriqueMission, readonly string[]>> = { cout: ['M09', 'M12a', 'M12b'], plans: ['M08'] };
export const TITRE_LIVRE_MISSION = 'Livré dans la mission';
export const TITRE_STUDIO_PLANS = 'Dossier complet par le Studio (sur le PC)';
export const TITRE_STUDIO_COUT = 'Chiffrage détaillé par le Studio (sur le PC)';

export interface LivraisonOnglet {
  readonly messageId: string | null;
  /** Modules livrés montrés par l'onglet, dans l'ordre du catalogue. */
  readonly modules: readonly { readonly code: string; readonly libelle: string }[];
  /** Repères de la réponse à atteindre, dans l'ordre d'essai (libellés des modules, puis titres des blocs de fichiers). */
  readonly sections: readonly string[];
  readonly documents: readonly DocumentMission[];
}

export interface OngletMission {
  readonly etape: EtapeBim;
  /** Livrables de la mission montrés par l'onglet ; null : rien de livré (l'écran du Studio reste seul). */
  readonly livraison: LivraisonOnglet | null;
}

/**
 * Onglet « BIM € » / « Plans » du panneau latéral quand la mission a livré la maquette M07 (null : pas de maquette de
 * mission → onglet d'avant, à l'identique). Titres « Maquette 3D et coût travaux » / « Plans de principe cotés » ;
 * jamais « bloquée » ; module livré (M09 / M12a / M12b ; M08) → fait, « Livré dans la mission » ; sinon un chiffrage ou des
 * plans déjà produits par le Studio gardent leur état, et à défaut l'étape dit ce qui manque (comme la carte du chat).
 */
export function ongletMissionPanneau(m: MissionLivree | null, quoi: RubriqueMission, avant: EtapeBim): OngletMission | null {
  if (!m || !moduleLivre(m, 'M07') || !m.carteMaquette?.proposition) return null;
  const titre = quoi === 'cout' ? TITRE_COUT_MISSION : TITRE_PLANS_MISSION;
  const base = { ...avant, titre, libelleCourt: titre };
  const livres = MODULES_ONGLET[quoi].filter((c) => moduleLivre(m, c)).map((code) => ({ code, libelle: m.modules[code]!.libelle }));
  if (livres.length) {
    const sections = [...new Set([...livres.map((l) => l.libelle), ...(m.reperes ?? []).filter((r) => r.rubrique === quoi).map((r) => r.titre)])];
    return {
      etape: { ...base, statut: 'fait', aRefaire: false, raison: null, resume: `${TITRE_LIVRE_MISSION} : ${livres.map((l) => l.libelle).join(', ')}.` },
      livraison: { messageId: m.messageId, modules: livres, sections, documents: (m.documents ?? []).filter((d) => d.rubrique === quoi) },
    };
  }
  if (avant.statut === 'fait' || avant.aRefaire) return { etape: base, livraison: null };
  const chat = etapeMissionChat(m, quoi);
  return { etape: { ...base, statut: 'a_faire', aRefaire: false, resume: chat?.resume ?? avant.resume, raison: chat?.raison ?? null }, livraison: null };
}

interface RacineMinimale { querySelector?: (s: string) => unknown }

/**
 * Fait défiler le fil jusqu'au livrable de la mission (dans la réponse de la mission si elle est affichée, sinon dans la
 * page) : essaie chaque repère dans l'ordre. Rend true si un repère a été atteint. Ne lève jamais.
 */
export function allerAuLivrableMission(l: Pick<LivraisonOnglet, 'messageId' | 'sections'>, racine: RacineMinimale | null = typeof document !== 'undefined' ? document : null): boolean {
  try {
    const id = l.messageId?.replace(/["\\]/g, '') ?? '';
    const message = id && racine?.querySelector ? racine.querySelector(`[data-message-id="${id}"]`) as Parameters<typeof allerALaSection>[0] : null;
    return l.sections.some((s) => allerALaSection(message ?? null, s, (racine ?? null) as Parameters<typeof allerALaSection>[2]));
  } catch { return false; }
}
