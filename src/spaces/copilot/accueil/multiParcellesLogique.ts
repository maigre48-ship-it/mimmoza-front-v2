// src/spaces/copilot/accueil/multiParcellesLogique.ts
// =============================================================================
// MULTI-PARCELLES-1 (12/12/2026) — saisie de PLUSIEURS parcelles pour une mission à la carte (unité foncière).
//
// Interrupteur du site : VITE_MISSION_MULTI_PARCELLES=actif (éteint par défaut → rien n'est affiché). Côté serveur,
// le secret COPILOT_MISSION_MULTI_PARCELLES=actif doit être posé aussi : sans lui la mission ne lit que la première
// parcelle (comportement d'avant).
//
// Ce module est PUR : il lit les références cadastrales saisies (identifiants à 14 caractères), retire les doublons,
// signale ce qui est illisible et prépare la demande envoyée au chat. Il ne vérifie NI l'existence des parcelles NI
// leur contiguïté : c'est le serveur qui lit le cadastre et affiche le récapitulatif (surface, contiguïté) avant le devis.
// =============================================================================

export const INTERRUPTEUR_MULTI_PARCELLES = 'VITE_MISSION_MULTI_PARCELLES';
/** Même borne que le serveur (MAX_PARCELLES_UNITE, unite-fonciere.ts). */
export const MAX_PARCELLES_SAISIE = 8;

export function multiParcellesFrontActif(env: Record<string, unknown> | undefined): boolean {
  return env?.[INTERRUPTEUR_MULTI_PARCELLES] === 'actif';
}

export interface ParcelleSaisie { readonly idu: string; readonly codeInsee: string; readonly prefixe: string; readonly section: string; readonly numero: string }

export interface AnalyseSaisie {
  /** Parcelles lues, sans doublon, dans l'ordre de saisie (au plus MAX_PARCELLES_SAISIE). */
  readonly parcelles: readonly ParcelleSaisie[];
  /** Morceaux de texte qui ne sont pas un identifiant cadastral à 14 caractères. */
  readonly illisibles: readonly string[];
  readonly doublons: number;
  /** Parcelles lues au-delà de la borne (non reprises). */
  readonly enTrop: number;
  /** Codes INSEE distincts (plus d'un : communes différentes, signalé). */
  readonly communes: readonly string[];
  /** La demande peut partir : 2 parcelles au moins, rien d'illisible, rien en trop. */
  readonly pret: boolean;
}

const RE_IDU = /^((?:2[AB]|\d{2})\d{3})(\d{3})([0-9A-Z]{2})(\d{4})$/;

/** Lit la saisie : une référence par ligne, ou séparées par des virgules / points-virgules / « et ». Pur. */
export function analyserSaisie(texte: string | null | undefined): AnalyseSaisie {
  const morceaux = (typeof texte === 'string' ? texte : '')
    .split(/[\n,;]+|\s+et\s+/i).map((m) => m.trim()).filter(Boolean);
  const vues = new Set<string>();
  const toutes: ParcelleSaisie[] = [];
  const illisibles: string[] = [];
  let doublons = 0;
  for (const m of morceaux) {
    const net = m.normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase().replace(/[\s.\-_]/g, '');
    const r = RE_IDU.exec(net);
    // Section : au moins une lettre (comme le serveur) — évite de prendre une suite de 14 chiffres pour une parcelle.
    if (!r || !/[A-Z]/.test(r[3])) { illisibles.push(m.slice(0, 40)); continue; }
    if (vues.has(net)) { doublons += 1; continue; }
    vues.add(net);
    toutes.push({ idu: net, codeInsee: r[1], prefixe: r[2], section: r[3], numero: r[4] });
  }
  const parcelles = toutes.slice(0, MAX_PARCELLES_SAISIE);
  const enTrop = toutes.length - parcelles.length;
  return {
    parcelles, illisibles, doublons, enTrop, communes: [...new Set(parcelles.map((p) => p.codeInsee))],
    pret: parcelles.length >= 2 && illisibles.length === 0 && enTrop === 0,
  };
}

/** Libellé court d'une parcelle : « section AI n° 2 (INSEE 64065) ». */
export function libelleParcelle(p: ParcelleSaisie): string {
  return `section ${p.section.replace(/^0/, '')} n° ${Number(p.numero)} (INSEE ${p.codeInsee}${p.prefixe !== '000' ? `, préfixe ${p.prefixe}` : ''})`;
}

/** Messages du récapitulatif local (avant l'envoi) ; aucune affirmation sur le cadastre. */
export function messagesSaisie(a: AnalyseSaisie): string[] {
  const m: string[] = [];
  if (a.illisibles.length) m.push(`Référence illisible : ${a.illisibles.map((x) => `« ${x} »`).join(', ')}. Un identifiant cadastral fait 14 caractères (ex. 64065000AI0002).`);
  if (a.enTrop > 0) m.push(`${a.enTrop} parcelle(s) en trop : une mission porte sur ${MAX_PARCELLES_SAISIE} parcelles au plus.`);
  if (a.doublons > 0) m.push(`${a.doublons} doublon(s) retiré(s).`);
  if (a.communes.length > 1) m.push(`Parcelles sur ${a.communes.length} communes (INSEE ${a.communes.join(', ')}) : les documents d’urbanisme peuvent différer.`);
  if (a.parcelles.length === 1 && !a.illisibles.length) m.push('Une seule parcelle : ajoutez-en au moins une autre, ou demandez simplement une mission sur cette parcelle dans le chat.');
  return m;
}

/** Demande envoyée au chat (toutes les références, telles quelles) ; '' si la saisie n'est pas prête. */
export function demandeMissionParcelles(a: AnalyseSaisie): string {
  if (!a.pret) return '';
  return `Prépare une mission à la carte (dossier complet) sur l’unité foncière formée de ces ${a.parcelles.length} parcelles : ${a.parcelles.map((p) => p.idu).join(', ')}. Affiche le récapitulatif des parcelles puis le devis.`;
}
