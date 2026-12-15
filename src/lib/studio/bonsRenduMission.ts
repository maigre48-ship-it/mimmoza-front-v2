// src/lib/studio/bonsRenduMission.ts
// =============================================================================
// MISSION-IMAGES-1 (15/12/2026) — bons de rendu d'une mission à la carte (M14 images, M15 film) côté SITE.
// -----------------------------------------------------------------------------
// Le serveur (copilot-chat, interrupteur COPILOT_MISSION_RENDUS_MAQUETTE) joint à la carte « Ouvrir la maquette 3D » de M07
// les bons SIGNÉS des rendus commandés dans la mission (`rendus`). Au clic, la maquette proposée est dessinée sous un
// nouvel identifiant de plan ; les bons sont gardés sur l'appareil POUR CE PLAN, et le panneau « Images & film pro » de
// cette maquette les présente : commande pré-remplie (vues / film de la mission), prix figé par la mission, débit à la
// livraison seulement. Le site ne vérifie rien (le serveur revérifie signature, compte, échéance, et n'accepte qu'UNE
// commande par bon) : un bon modifié est refusé, jamais facturé.
// Interrupteur du site : RENDUS_MISSION_SITE_ACTIF (false : aucun bon lu ni gardé, panneau d'avant).
// Module PUR (stockage injecté). Imports relatifs avec extension : testé sous node.
// =============================================================================

/** Interrupteur du site (allumage dans un commit séparé : `git revert <sha>` pour revenir). */
export const RENDUS_MISSION_SITE_ACTIF = false as boolean;

export type ModuleBonSite = 'M14' | 'M15';

export interface BonRenduSite {
  readonly module: ModuleBonSite;
  /** Jeton signé (« bon1.… ») : présenté tel quel à commande-image-v1. */
  readonly bon: string;
  readonly libelle: string;
  /** M14 : vues de la mission ; M15 : []. */
  readonly vues: readonly string[];
  /** Forfait figé au devis de la mission (jetons, plafond du prix). */
  readonly jetons: number;
  readonly expireLe: string;
}

const estObjet = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);

/** Lecture SANS confiance des bons d'une carte (sortie d'outil) ; liste vide si aucun ou forme inattendue. Pur. */
export function lireBonsCarte(v: unknown): BonRenduSite[] {
  if (!Array.isArray(v)) return [];
  const out: BonRenduSite[] = [];
  for (const b of v.slice(0, 4)) {
    if (!estObjet(b) || (b['module'] !== 'M14' && b['module'] !== 'M15')) continue;
    if (typeof b['bon'] !== 'string' || !b['bon'].startsWith('bon1.') || b['bon'].length > 4000) continue;
    const vues = Array.isArray(b['vues']) ? b['vues'].filter((x): x is string => typeof x === 'string' && /^[a-z_]{1,40}$/.test(x)).slice(0, 6) : [];
    if (b['module'] === 'M14' && !vues.length) continue;
    const jetons = typeof b['jetons'] === 'number' && Number.isInteger(b['jetons']) && b['jetons'] > 0 ? b['jetons'] : null;
    if (jetons === null || out.some((x) => x.module === b['module'])) continue;
    out.push({
      module: b['module'], bon: b['bon'], libelle: typeof b['libelle'] === 'string' ? b['libelle'].slice(0, 80) : (b['module'] === 'M14' ? 'Images de la mission' : 'Film de la mission'),
      vues: b['module'] === 'M14' ? vues : [], jetons,
      // `expire_le` (carte du serveur) ou `expireLe` (bon gardé sur l'appareil).
      expireLe: typeof b['expire_le'] === 'string' ? b['expire_le'] : typeof b['expireLe'] === 'string' ? b['expireLe'] : '',
    });
  }
  return out;
}

export interface StockageBons { getItem(k: string): string | null; setItem(k: string, v: string): void; removeItem(k: string): void }

const cle = (planId: string) => `mzia-bons-rendu:${planId}`;
const stockageParDefaut = (): StockageBons | null => {
  try { return typeof localStorage === 'undefined' ? null : localStorage; } catch { return null; }
};

/** Garde les bons pour la maquette `planId` (rien si l'interrupteur est éteint ou la liste vide). Rend true si gardés. */
export function memoriserBons(planId: string, bons: readonly BonRenduSite[], s: StockageBons | null = stockageParDefaut(), actif = RENDUS_MISSION_SITE_ACTIF): boolean {
  if (!actif || !s || !bons.length || !planId) return false;
  try { s.setItem(cle(planId), JSON.stringify(bons)); return true; } catch { return false; }
}

/** Bons non expirés de la maquette `planId` ([] : aucun, interrupteur éteint, stockage illisible). */
export function lireBonsMaquette(planId: string, maintenant = Date.now(), s: StockageBons | null = stockageParDefaut(), actif = RENDUS_MISSION_SITE_ACTIF): BonRenduSite[] {
  if (!actif || !s || !planId) return [];
  try {
    const l = lireBonsCarte(JSON.parse(s.getItem(cle(planId)) ?? 'null') as unknown);
    return l.filter((b) => !b.expireLe || !(Date.parse(b.expireLe) < maintenant));
  } catch { return []; }
}

/** Retire les bons convertis en commande (la commande, elle, est retrouvée par le suivi du panneau). */
export function oublierBons(planId: string, modules: readonly ModuleBonSite[], s: StockageBons | null = stockageParDefaut()): void {
  if (!s || !planId) return;
  try {
    const reste = lireBonsCarte(JSON.parse(s.getItem(cle(planId)) ?? 'null') as unknown).filter((b) => !modules.includes(b.module));
    if (reste.length) s.setItem(cle(planId), JSON.stringify(reste)); else s.removeItem(cle(planId));
  } catch { /* stockage illisible : rien */ }
}

/** Phrase du panneau pour un bon (pur). */
export function phraseBon(b: BonRenduSite, libelleVues: (v: readonly string[]) => string): string {
  const prix = `${String(b.jetons).replace(/\B(?=(\d{3})+(?!\d))/g, ' ')} jetons au plus`;
  return b.module === 'M14' ? `${b.libelle} : ${libelleVues(b.vues)} — ${prix}` : `${b.libelle} — ${prix}`;
}
