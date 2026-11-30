// src/spaces/copilot/studio3d/bim/bimChat.ts — BIM-04 (29/11/2026)
// =============================================================================
// Logique PURE (testée par node --test) de la carte « BIM & coût des travaux » du chat et de l'écran de l'Espace 3D :
//   · lireCarteBim       : appel de l'outil `bim_cout_travaux` → carte (commande du Studio, ou ouverture de la maquette) ;
//   · etatChiffrage      : le chiffrage affiché est-il celui demandé par l'appel (plus récent) ou encore l'ancien ?
//   · arbreLots          : tableau par lot dépliable jusqu'aux lignes ;
//   · montantLots        : total des lots sélectionnés (MÊMES montants que le bilan et la visionneuse) ;
//   · trouverIfc         : dernière maquette IFC reçue du Studio (compte rendu direct ou trace relue) ;
//   · demandes d'ouverture de l'écran BIM / de la visionneuse (événement de page + dernière demande gardée en mémoire,
//     pour un Espace 3D monté APRÈS le clic).
// =============================================================================
import { OUTIL_BIM_TRAVAUX, type ActionBim, ACTIONS_BIM, lotsDepuisTexte, type OptionsBim16 } from '../../../../lib/bim/commandesBim.ts';
import type { CodeLot, LigneChiffree } from '../../../../lib/bim/contratChiffrage.ts';
import type { CoutTravauxModele } from '../../../../lib/bim/chiffrageVersBilan.ts';

export const ETAPE_BIM = 'bim';
/** Code couleur de l'étape « BIM & coût des travaux » (vert olive : distinct des autres étapes du parcours). */
export const COULEUR_ETAPE_BIM = '#4d7c0f';
export const LIBELLE_COURT_BIM = 'BIM €';
export const TITRE_ETAPE_BIM = 'BIM & coût des travaux';
export const EVENEMENT_OUVRIR_BIM = 'mimmoza:bim-ouvrir';
/** Au-delà, une carte relue (ancienne conversation) n'ouvre plus rien d'elle-même. */
export const FENETRE_OUVERTURE_MS = 2 * 60_000;

const estObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

export interface CarteBim {
  appelId: string;
  action: ActionBim;
  libelle: string;
  /** Commande transmise au Studio (null : ouverture de la maquette dans le site). */
  commande: { id: string; params: Record<string, string | number | boolean> } | null;
  lots: CodeLot[];
  emisLe: number;
  /** BIM-16 : seuls les lots demandés visibles sur la maquette. */
  isoler?: boolean;
}

export function lireCarteBim(tc: { id: string; name: string; status?: string; output?: unknown }): CarteBim | null {
  if (tc.name !== OUTIL_BIM_TRAVAUX || tc.status === 'running') return null;
  const o = tc.output;
  if (!estObj(o) || o.status !== 'ok' || !estObj(o.data) || !estObj(o.data.bim)) return null;
  const d = o.data; const b = d.bim as Record<string, unknown>;
  if (typeof b.action !== 'string' || !(ACTIONS_BIM as readonly string[]).includes(b.action)) return null;
  const commande = d.carte === 'commande-studio' && estObj(d.commande) && typeof d.commande.id === 'string' && estObj(d.commande.params)
    ? { id: d.commande.id, params: d.commande.params as Record<string, string | number | boolean> } : null;
  if (!commande && b.action !== 'voir-maquette') return null;
  return {
    appelId: tc.id, action: b.action as ActionBim, libelle: typeof d.libelle === 'string' ? d.libelle : b.action,
    commande, lots: lotsDepuisTexte(b.lots ?? []), emisLe: typeof d.emis_le === 'number' ? d.emis_le : 0,
    ...(b.isoler === true ? { isoler: true } : {}),
  };
}

export const ACTIONS_CHIFFRAGE: ReadonlySet<ActionBim> = new Set(['chiffrer-lots', 'chiffrer-dpgf', 'appliquer-prix', 'prix-ouvrage', 'regenerer']);

/** « a-jour » : chiffrage émis après l'appel ; « ancien » : un chiffrage antérieur existe ; « attente » : aucun. */
export function etatChiffrage(cout: Pick<CoutTravauxModele, 'provenance' | 'niveau'> | null, carte: Pick<CarteBim, 'action' | 'emisLe'>): 'a-jour' | 'ancien' | 'attente' {
  if (!cout) return 'attente';
  if (!ACTIONS_CHIFFRAGE.has(carte.action) || carte.emisLe <= 0) return 'a-jour';
  const emis = Date.parse(cout.provenance.emisLe);
  const niveauAttendu = carte.action === 'chiffrer-dpgf' ? 'dpgf' : carte.action === 'chiffrer-lots' ? 'lot' : cout.niveau;
  return emis >= carte.emisLe - 5_000 && cout.niveau === niveauAttendu ? 'a-jour' : 'ancien';
}

export interface NoeudLot { code: CodeLot; libelle: string; montantHT: number; part: number; partMesuree: number; lignes: LigneChiffree[] }

/** Tableau par lot (lots chiffrés d'abord, par code) avec leurs lignes. */
export function arbreLots(c: CoutTravauxModele): NoeudLot[] {
  return c.lots.filter((l) => l.montantHT > 0 || c.lignes.some((x) => x.lot === l.code)).map((l) => ({
    code: l.code, libelle: l.libelle, montantHT: l.montantHT, part: l.part, partMesuree: l.partMesuree,
    lignes: c.lignes.filter((x) => x.lot === l.code),
  }));
}

/** Montant HT des lots choisis (les montants du chiffrage, sans recalcul). */
export function montantLots(c: CoutTravauxModele, lots: readonly CodeLot[]): number {
  return c.lots.filter((l) => lots.includes(l.code)).reduce((s, l) => s + l.montantHT, 0);
}

/** Les plus gros lots (répartition affichée dans la carte du chat), le reste regroupé. */
export function repartition(c: CoutTravauxModele, n = 5): { libelle: string; code: CodeLot | null; montantHT: number; part: number }[] {
  const tries = [...c.lots].filter((l) => l.montantHT > 0).sort((a, b) => b.montantHT - a.montantHT);
  const tete = tries.slice(0, n).map((l) => ({ libelle: l.libelle, code: l.code as CodeLot | null, montantHT: l.montantHT, part: l.part }));
  const reste = tries.slice(n);
  if (reste.length) tete.push({ libelle: `${reste.length} autre(s) lot(s)`, code: null, montantHT: reste.reduce((s, l) => s + l.montantHT, 0), part: reste.reduce((s, l) => s + l.part, 0) });
  return tete;
}

export interface FichierConnu { nom: string; format: string; url: string | null; chemin: string | null }
/** Dernière maquette IFC connue : compte rendu reçu dans cette session (url), sinon trace relue (chemin à signer). */
export function trouverIfc(suivis: readonly { fichiers: readonly FichierConnu[] }[], traces: readonly { params?: Record<string, unknown> | null }[]): FichierConnu | null {
  for (let i = suivis.length - 1; i >= 0; i--) {
    const f = [...suivis[i]!.fichiers].reverse().find((x) => x.format === 'ifc' && (x.url || x.chemin));
    if (f) return f;
  }
  for (let i = traces.length - 1; i >= 0; i--) {
    const p = traces[i]!.params;
    const fichiers = p && Array.isArray(p.fichiers) ? (p.fichiers as FichierConnu[]) : [];
    const f = [...fichiers].reverse().find((x) => x && x.format === 'ifc' && typeof x.chemin === 'string' && x.chemin);
    if (f) return { nom: f.nom, format: 'ifc', url: null, chemin: f.chemin };
  }
  return null;
}

/* ─── Demandes d'ouverture (chat → Espace 3D) ─── */

export interface DemandeOuvertureBim {
  conversationId: string | null;
  /** « detail » : écran BIM ; « maquette » : écran BIM avec la visionneuse ouverte (lots en surbrillance). */
  vue: 'detail' | 'maquette' | 'plans';
  lots: CodeLot[];
  jeton: number;
  quand: number;
  /** BIM-16 : seuls les lots demandés visibles. */
  isoler?: boolean;
}
let derniere: DemandeOuvertureBim | null = null;
let compteur = 0;

export function creerDemandeOuverture(conversationId: string | null, vue: DemandeOuvertureBim['vue'], lots: readonly CodeLot[] = [], maintenant = Date.now(), isoler = false): DemandeOuvertureBim {
  compteur += 1;
  return { conversationId, vue, lots: [...lots], jeton: compteur, quand: maintenant, ...(isoler ? { isoler: true } : {}) };
}

/** Diffuse la demande (CopilotChat ouvre l'Espace 3D sur l'étape BIM ; l'écran BIM ouvre la visionneuse). */
export function demanderOuvertureBim(conversationId: string | null, vue: DemandeOuvertureBim['vue'], lots: readonly CodeLot[] = [], isoler = false): DemandeOuvertureBim {
  const d = creerDemandeOuverture(conversationId, vue, lots, Date.now(), isoler);
  derniere = d;
  try { if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent(EVENEMENT_OUVRIR_BIM, { detail: d })); } catch { /* */ }
  return d;
}

/** Dernière demande récente pour la conversation (un écran monté après le clic la reprend une fois). */
export function demandeEnAttente(conversationId: string | null, maintenant = Date.now()): DemandeOuvertureBim | null {
  return derniere && derniere.conversationId === conversationId && maintenant - derniere.quand <= 30_000 ? derniere : null;
}
export function reinitialiserDemandesBim(): void { derniere = null; }

/* ─── Onglet de l'étape dans l'Espace 3D ─── */

export type StatutEtapeBim = 'fait' | 'a_faire' | 'bloquee';
export interface EtapeBim {
  cle: typeof ETAPE_BIM | 'plans'; titre: string; libelleCourt: string; couleur: string; statut: StatutEtapeBim; resume: string; raison: string | null;
  /** BIM-10 : le modèle a changé depuis le chiffrage (empreintes différentes) → « chiffrage à mettre à jour ». */
  aRefaire?: boolean;
}

/** Statut CALCULÉ (jamais déclaré) : chiffrage reçu → fait ; 3D faite → à faire ; sinon bloquée (« faites d'abord la 3D »). */
export function etapeBim(cout: Pick<CoutTravauxModele, 'totalHT' | 'libelleNiveau' | 'precisionTexte'> | null, statutVolume: string | null, aRefaire = false): EtapeBim {
  const eur = (x: number) => `${Math.round(x).toLocaleString('fr-FR')} €`;
  const base = { cle: ETAPE_BIM, titre: TITRE_ETAPE_BIM, libelleCourt: LIBELLE_COURT_BIM, couleur: COULEUR_ETAPE_BIM } as const;
  if (cout && aRefaire) return { ...base, statut: 'a_faire', aRefaire: true, resume: `Chiffrage à mettre à jour : le modèle a changé depuis le dernier chiffrage (${eur(cout.totalHT)} HT).`, raison: null };
  if (cout) return { ...base, statut: 'fait', resume: `${eur(cout.totalHT)} HT · ${cout.libelleNiveau} · ${cout.precisionTexte}`, raison: null };
  if (statutVolume === 'fait') return { ...base, statut: 'a_faire', resume: 'Chiffrer les travaux depuis la maquette : par corps d’état, puis DPGF détaillée.', raison: null };
  return { ...base, statut: 'bloquee', resume: 'Coût des travaux tiré de la maquette 3D.', raison: 'Faites d’abord le volume 3D' };
}

/* ─── BIM-16 — geste suivant proposé par la carte du chat (une ou deux actions, jamais une étape faite redemandée) ─── */

export type GesteSuivantBim =
  | { readonly libelle: string; readonly action: ActionBim; readonly options?: OptionsBim16 }
  | { readonly libelle: string; readonly ouvrir: DemandeOuvertureBim['vue'] };

/** Après chaque geste BIM, l'action suivante logique (pure, testée). */
export function gestesSuivants(action: ActionBim): GesteSuivantBim[] {
  switch (action) {
    case 'maquette-ifc': return [{ libelle: 'Chiffrer par corps d’état', action: 'chiffrer-lots' }];
    case 'chiffrer-lots': return [{ libelle: 'Passer en DPGF détaillée', action: 'chiffrer-dpgf' }];
    case 'chiffrer-dpgf': case 'prix-ouvrage': case 'appliquer-prix': return [{ libelle: 'Exporter la DPGF en Excel', action: 'telecharger-dpgf' }];
    case 'controle-pmr': return [{ libelle: 'Produire la notice d’accessibilité', action: 'plans', options: { planches: ['accessibilite'] } }];
    case 'plans': return [{ libelle: 'Ouvrir l’onglet Plans', ouvrir: 'plans' }];
    case 'structure': return [{ libelle: 'Régénérer le BIM', action: 'regenerer' }];
    case 'regenerer': return [{ libelle: 'Ouvrir la maquette BIM', ouvrir: 'maquette' }];
    default: return [];
  }
}
