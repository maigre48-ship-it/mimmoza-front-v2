// src/spaces/copilot/workspace/workspaceLogique.ts
// =============================================================================
// UI-1 (01/12/2026) — WORKSPACE DU CHAT : logique PURE (testée par workspaceLogique.test.ts).
//
// Le workspace est l'ancien panneau « Espace 3D » devenu l'espace de travail de la conversation :
//   · FERMÉ par défaut (cahier § 4 zone C, § 23 : « pas de workspace ouvert en permanence ») ;
//   · ouvert à droite (« cote »), agrandi (« large », moitié de la largeur) ou en plein écran (« plein ») ;
//   · retour instantané au chat : le contenu reste monté quand il est fermé (une saisie en cours n'est pas perdue).
//
// API publique (store `workspace.store.ts`) : ouvrirWorkspace({ type, projetId, livrableId }) — voir COORDINATION-UI.md.
// =============================================================================

/** Ce que le workspace sait ouvrir. Les types sans vue enregistrée affichent un repli lisible (jamais de maquette). */
export const TYPES_WORKSPACE = [
  'projet3d', 'terrain', 'bim', 'plan', 'images', 'film', 'visite',
  'bilan', 'etude-marche', 'variantes', 'document', 'suivi',
] as const;
export type TypeWorkspace = (typeof TYPES_WORKSPACE)[number];

export type AffichageWorkspace = 'ferme' | 'cote' | 'large' | 'plein';
export const AFFICHAGES_WORKSPACE: readonly AffichageWorkspace[] = ['ferme', 'cote', 'large', 'plein'];

export interface DemandeWorkspace {
  type: TypeWorkspace;
  /** Projet (Project Core) ou, à défaut, l'identifiant de projet de la conversation (`projetIdChat`). */
  projetId?: string | null;
  /** Livrable à montrer (id stable : artefact, travail Studio, version de bilan…). */
  livrableId?: string | null;
  /** Conversation d'origine : une demande d'une autre conversation est ignorée. */
  conversationId?: string | null;
  /** Ouverture voulue : côté (défaut), agrandi ou plein écran. */
  affichage?: Exclude<AffichageWorkspace, 'ferme'>;
  /** Cible d'origine transmise telle quelle à la vue (ex. `detail` de `mimmoza:workspace:ouvrir` émis par UI-2). */
  cible?: Readonly<Record<string, unknown>>;
}

/* ---------------- Événement de UI-2 : `mimmoza:workspace:ouvrir` (src/spaces/copilot/rendu/workspace.ts) ---------------- */

export const EVENEMENT_OUVRIR_WORKSPACE = 'mimmoza:workspace:ouvrir';

/** Type du workspace pour une cible de UI-2 (`genre`, et `typeLivrable` pour un livrable générique), sinon null. Pur. */
export function typeDepuisCibleUi2(genre: unknown, typeLivrable?: unknown): TypeWorkspace | null {
  switch (genre) {
    case 'bilan': return 'bilan';
    case 'plan': return 'plan';
    case 'bim': return 'bim';
    case 'image': return 'images';
    case 'video': return 'film';
    case 'visite': return 'visite';
    case 'document': return 'document';
    case 'etude_marche': return 'etude-marche';
    case 'variante': return 'variantes';
    case 'livrable':
      switch (typeLivrable) {
        case 'bilan': return 'bilan';
        case 'plans': return 'plan';
        case 'bim': return 'bim';
        case 'perspectives': return 'images';
        case 'film': return 'film';
        case 'visite': return 'visite';
        case 'etude_marche': return 'etude-marche';
        case 'faisabilite': case 'dossier_banque': case 'brochure': case 'document': return 'document';
        default: return null;
      }
    default: return null;
  }
}

/**
 * Le workspace prend-il la cible (→ `preventDefault()`) ? Oui seulement s'il la MONTRE vraiment : une vue enregistrée
 * pour ce type, ou le dossier de projet pour la maquette BIM et les plans. Sinon le composant de UI-2 garde son repli
 * (image en plein écran, visionneuse IFC, page de visite…), plus juste qu'un workspace qui dirait « pas encore ». Pur.
 */
export function workspacePrendCible(type: TypeWorkspace | null, vueEnregistree: boolean): boolean {
  if (!type) return false;
  return vueEnregistree || type === 'bim' || type === 'plan';
}

export const LIBELLES_WORKSPACE: Readonly<Record<TypeWorkspace, string>> = {
  projet3d: 'Projet 3D',
  terrain: 'Terrain',
  bim: 'Maquette BIM',
  plan: 'Plans',
  images: 'Images',
  film: 'Film',
  visite: 'Visite virtuelle',
  bilan: 'Bilan promoteur',
  'etude-marche': 'Étude de marché',
  variantes: 'Variantes',
  document: 'Document',
  suivi: 'Suivi du projet',
};

/**
 * Étape du dossier de projet (panneau existant `JarvisDraftPanel`) qui montre ce type de livrable, sinon null.
 * Les clés sont celles du parcours (`src/lib/studio/parcours.ts`) et de BIM-04 (`ETAPE_BIM`, 'plans').
 */
export function etapeDuDossier(type: TypeWorkspace, etapeBim: string): string | null {
  switch (type) {
    case 'projet3d': return 'volume';
    case 'terrain': return 'terrain';
    case 'bim': return etapeBim;
    case 'plan': return 'plans';
    case 'images':
    case 'film':
    case 'visite': return 'final';
    default: return null;
  }
}

/** Le type est montré par le dossier de projet existant (sinon : vue enregistrée ou repli). */
export const montreParLeDossier = (type: TypeWorkspace): boolean => etapeDuDossier(type, 'bim') !== null;

const texteCourt = (v: unknown, max = 200): string | null =>
  typeof v === 'string' && v.trim() && v.length <= max ? v.trim() : null;

/** Valide une demande venue d'un composant (UI-2, colonne, carte) : type connu, identifiants courts. Pur. */
export function normaliserDemande(d: unknown): DemandeWorkspace | null {
  if (!d || typeof d !== 'object') return null;
  const o = d as Record<string, unknown>;
  if (!TYPES_WORKSPACE.includes(o.type as TypeWorkspace)) return null;
  const affichage = o.affichage === 'cote' || o.affichage === 'large' || o.affichage === 'plein' ? o.affichage : undefined;
  const cible = o.cible && typeof o.cible === 'object' && !Array.isArray(o.cible) ? o.cible as Record<string, unknown> : null;
  return {
    type: o.type as TypeWorkspace,
    projetId: texteCourt(o.projetId),
    livrableId: texteCourt(o.livrableId),
    conversationId: texteCourt(o.conversationId),
    ...(affichage ? { affichage } : {}),
    ...(cible ? { cible } : {}),
  };
}

/**
 * Affichage après une demande d'ouverture : l'affichage demandé, sinon on garde l'actuel s'il est déjà ouvert,
 * sinon « cote ». Sur petit écran, « large » n'a pas de sens : il devient « plein ». Pur.
 */
export function affichageApresOuverture(actuel: AffichageWorkspace, voulu: DemandeWorkspace['affichage'], petitEcran: boolean): AffichageWorkspace {
  const cible: AffichageWorkspace = voulu ?? (actuel === 'ferme' ? 'cote' : actuel);
  if (petitEcran && cible === 'large') return 'plein';
  return cible;
}

/** Classe historique de `CopilotChat` (CSS existante `is-3d-*`). Pur. */
export function classeAffichage(a: AffichageWorkspace): string {
  return a === 'cote' ? 'is-3d-ouvert' : `is-3d-${a}`;
}

/** Ancienne préférence (`mzia.atelier3d.fenetre`) : n'impose plus l'ouverture ; seule la largeur est reprise. Pur. */
export function largeurPreferee(valeurStockee: string | null): 'cote' | 'large' {
  return valeurStockee === 'large' ? 'large' : 'cote';
}
