// src/spaces/copilot/accueil/multiParcellesLogique.ts
// =============================================================================
// MULTI-PARCELLES-1 (12/12/2026) — saisie de PLUSIEURS parcelles pour une mission à la carte (unité foncière).
//
// Interrupteur du site : VITE_MISSION_MULTI_PARCELLES=actif (éteint par défaut → rien n'est affiché). Côté serveur,
// le secret COPILOT_MISSION_MULTI_PARCELLES=actif doit être posé aussi : sans lui la mission ne lit que la première
// parcelle (comportement d'avant).
//
// Ce module est PUR : il lit les références cadastrales saisies, retire les doublons, signale ce qui est illisible et
// prépare la demande envoyée au chat. Il ne vérifie NI l'existence des parcelles NI leur contiguïté : c'est le serveur
// qui lit le cadastre et affiche le récapitulatif (surface, contiguïté) avant le devis.
//
// MULTI-PARCELLES-UI-2 : la saisie accepte aussi les références écrites EN CLAIR (« AI 2 et AK 14 à Ascain »,
// « section AI n° 2, 3 et 5 à Ascain (64) »), lues par le LECTEUR DU SERVEUR lui-même (module pur partagé
// `_shared/mission-carte/references-cadastrales.ts`) : ce que la saisie accepte est ce que le serveur relira. Chaque
// ligne est lue à part ; une ligne lue en partie seulement est signalée, jamais acceptée à moitié.
// =============================================================================

import { lireReferencesLigne } from '../../../../supabase/functions/_shared/mission-carte/references-cadastrales.ts';

export const INTERRUPTEUR_MULTI_PARCELLES = 'VITE_MISSION_MULTI_PARCELLES';
/** Même borne que le serveur (MAX_PARCELLES_UNITE, unite-fonciere.ts). */
export const MAX_PARCELLES_SAISIE = 8;

export function multiParcellesFrontActif(env: Record<string, unknown> | undefined): boolean {
  return env?.[INTERRUPTEUR_MULTI_PARCELLES] === 'actif';
}

export interface ParcelleSaisie {
  /** Identifiant cadastral complet (14 caractères) ; '' pour une référence écrite en clair (section, numéro, commune). */
  readonly idu: string; readonly codeInsee: string; readonly prefixe: string; readonly section: string; readonly numero: string;
  /** MULTI-PARCELLES-UI-2 — référence écrite en clair : commune telle qu'elle a été écrite. Absente pour un identifiant. */
  readonly commune?: string;
  /** Commune normalisée par le lecteur (minuscules, sans accents) : sert à comparer deux lignes. */
  readonly communeCle?: string;
  readonly codePostal?: string | null;
  readonly departement?: string | null;
}

export interface AnalyseSaisie {
  /** Parcelles lues, sans doublon, dans l'ordre de saisie (au plus MAX_PARCELLES_SAISIE). */
  readonly parcelles: readonly ParcelleSaisie[];
  /** Morceaux de texte qui ne sont pas une référence cadastrale lisible. */
  readonly illisibles: readonly string[];
  readonly doublons: number;
  /** Parcelles lues au-delà de la borne (non reprises). */
  readonly enTrop: number;
  /** Codes de commune distincts portés par les identifiants complets (plus d'un : communes différentes, signalé). */
  readonly communes: readonly string[];
  /** MULTI-PARCELLES-UI-2 — communes distinctes des références écrites en clair (plus d'une : la demande ne part pas). */
  readonly communesNommees?: readonly string[];
  /** La demande peut partir : 2 parcelles au moins, rien d'illisible, rien en trop, une seule commune écrite en clair. */
  readonly pret: boolean;
}

const RE_IDU = /^((?:2[AB]|\d{2})\d{3})(\d{3})([0-9A-Z]{2})(\d{4})$/;
const sansAccents = (t: string) => t.normalize('NFD').replace(/[̀-ͯ]/g, '');

/** Identifiant complet lu dans un morceau (espaces, points, tirets et minuscules admis) ; null sinon. */
function iduDuMorceau(m: string): ParcelleSaisie | null {
  const net = sansAccents(m).toUpperCase().replace(/[\s.\-_]/g, '');
  const r = RE_IDU.exec(net);
  // Section : au moins une lettre (comme le serveur) — évite de prendre une suite de 14 chiffres pour une parcelle.
  if (!r || !/[A-Z]/.test(r[3])) return null;
  return { idu: net, codeInsee: r[1], prefixe: r[2], section: r[3], numero: r[4] };
}

/** Commune telle qu'elle est écrite dans la ligne (accents et majuscules de l'utilisateur) ; à défaut, sa forme lue. */
function communeEcrite(ligne: string, cle: string): string {
  const propre = ligne.replace(/\s+/g, ' ');
  const i = sansAccents(propre).toLowerCase().replace(/[’`]/g, "'").lastIndexOf(cle);
  const brut = i >= 0 && sansAccents(propre).length === propre.length ? propre.slice(i, i + cle.length) : cle;
  return brut === brut.toLowerCase() ? brut.replace(/(^|[\s'-])([a-zà-ÿ])/g, (_m, a: string, b: string) => `${a}${b.toUpperCase()}`) : brut;
}

/**
 * Lit la saisie (pur). Une ligne (ou un groupe séparé par « ; ») porte soit des identifiants complets séparés par des
 * virgules ou « et », soit des références en clair lues par le lecteur du serveur. Une ligne qui n'est lue qu'en
 * partie est signalée « illisible » : rien n'est accepté à moitié.
 */
export function analyserSaisie(texte: string | null | undefined): AnalyseSaisie {
  const vues = new Set<string>();
  const toutes: ParcelleSaisie[] = [];
  const illisibles: string[] = [];
  let doublons = 0;
  const ajouter = (p: ParcelleSaisie) => {
    const cle = p.idu || `${p.section}${p.numero}@${p.communeCle}`;
    if (vues.has(cle)) { doublons += 1; return; }
    vues.add(cle); toutes.push(p);
  };
  for (const ligne of (typeof texte === 'string' ? texte : '').split(/[\n;]+/).map((l) => l.trim()).filter(Boolean)) {
    const morceaux = ligne.split(/,|\s+et\s+/i).map((m) => m.trim()).filter(Boolean);
    const idus = morceaux.map(iduDuMorceau);
    if (idus.every((p) => p !== null)) { for (const p of idus) ajouter(p!); continue; }
    // Références en clair : le lecteur du serveur lit la ligne entière. Elle n'est retenue que s'il a lu autant de
    // références que la ligne en annonce (morceaux jusqu'à celui qui nomme la commune : « … à Ascain », « … (64) »).
    const refs = lireReferencesLigne(ligne);
    const dernier = morceaux.reduce((k, m, i) => (/(?:^|\s)(?:à|a|sur|commune)\s|\(/i.test(m) ? i : k), -1);
    const annoncees = dernier >= 0 ? dernier + 1 : morceaux.length;
    if (refs.length && refs.length >= annoncees) {
      for (const r of refs) {
        if (r.forme === 'idu') ajouter({ idu: r.idu, codeInsee: r.codeInsee, prefixe: r.prefixe, section: r.section, numero: r.numero });
        else ajouter({ idu: '', codeInsee: '', prefixe: '', section: r.section, numero: r.numero, commune: communeEcrite(ligne, r.commune), communeCle: r.commune, codePostal: r.codePostal, departement: r.departement });
      }
      continue;
    }
    // Ligne non lue en entier : les identifiants complets restent lus, le reste est signalé (la ligne entière s'il n'y en a aucun).
    if (idus.some((p) => p !== null)) morceaux.forEach((m, i) => { if (idus[i]) ajouter(idus[i]!); else illisibles.push(m.slice(0, 40)); });
    else illisibles.push(ligne.slice(0, 40));
  }
  const parcelles = toutes.slice(0, MAX_PARCELLES_SAISIE);
  const enTrop = toutes.length - parcelles.length;
  const communesNommees = [...new Map(parcelles.filter((p) => p.communeCle).map((p) => [p.communeCle!, p.commune!])).values()];
  return {
    parcelles, illisibles, doublons, enTrop, communes: [...new Set(parcelles.filter((p) => p.idu).map((p) => p.codeInsee))], communesNommees,
    pret: parcelles.length >= 2 && illisibles.length === 0 && enTrop === 0 && communesNommees.length <= 1,
  };
}

/** Libellé court d'une parcelle : « section AI n° 2 (INSEE 64065) ». Conservé pour les appelants d'origine ; l'accueil affiche `nomParcelle`. */
export function libelleParcelle(p: ParcelleSaisie): string {
  return `section ${p.section.replace(/^0/, '')} n° ${Number(p.numero)} (INSEE ${p.codeInsee}${p.prefixe !== '000' ? `, préfixe ${p.prefixe}` : ''})`;
}

const lieu = (p: ParcelleSaisie) => `${p.commune}${p.codePostal ? ` ${p.codePostal}` : p.departement ? ` (${p.departement})` : ''}`;

/** MULTI-PARCELLES-UI-2 — nom affiché d'une parcelle, sans vocabulaire de cadastre : « section AI n° 2 à Ascain (64) ». */
export function nomParcelle(p: ParcelleSaisie): string {
  const base = `section ${p.section.replace(/^0/, '')} n° ${Number(p.numero)}`;
  return p.idu ? base : `${base} à ${lieu(p)}`;
}

/** Messages du récapitulatif local (avant l'envoi) ; aucune affirmation sur le cadastre. */
export function messagesSaisie(a: AnalyseSaisie): string[] {
  const m: string[] = [];
  if (a.illisibles.length) m.push(`Référence illisible : ${a.illisibles.map((x) => `« ${x} »`).join(', ')}. Écrivez la section, le numéro et la commune, par exemple « AI 2 et AK 14 à Ascain » (pour une section d’une seule lettre : « section A n° 12 à Ascain »).`);
  if (a.enTrop > 0) m.push(`${a.enTrop} parcelle(s) en trop : une mission porte sur ${MAX_PARCELLES_SAISIE} parcelles au plus.`);
  if (a.doublons > 0) m.push(`${a.doublons} doublon(s) retiré(s).`);
  if ((a.communesNommees?.length ?? 0) > 1) m.push(`Parcelles sur ${a.communesNommees!.length} communes (${a.communesNommees!.join(', ')}) : écrites par section et numéro, les parcelles d’une demande doivent être dans la même commune. Faites une demande par commune.`);
  if (a.communes.length > 1) m.push(`Vos parcelles sont sur ${a.communes.length} communes : les règles d’urbanisme peuvent différer.`);
  if (a.parcelles.length === 1 && !a.illisibles.length) m.push('Une seule parcelle : ajoutez-en au moins une autre, ou demandez simplement une mission sur cette parcelle dans le chat.');
  return m;
}

/** MULTI-PARCELLES-UI-2 — la demande ne peut pas partir à cause d'une erreur (≠ simple information). */
export function saisieEnErreur(a: AnalyseSaisie): boolean {
  return a.illisibles.length > 0 || a.enTrop > 0 || (a.communesNommees?.length ?? 0) > 1;
}

/**
 * MULTI-PARCELLES-UI-2 — phrase annoncée aux lecteurs d'écran APRÈS une pause de frappe (zone `aria-live="polite"`) :
 * un seul résumé, au lieu d'une alerte par message à chaque touche. '' quand rien n'est saisi.
 */
export function annonceSaisie(a: AnalyseSaisie): string {
  const n = a.parcelles.length;
  if (!n && !a.illisibles.length) return '';
  const lues = n === 0 ? 'Aucune parcelle lue.' : `${n} parcelle${n > 1 ? 's' : ''} lue${n > 1 ? 's' : ''}.`;
  return [lues, ...messagesSaisie(a), a.pret ? 'Vous pouvez préparer la demande.' : ''].filter(Boolean).join(' ');
}

/**
 * Demande envoyée au chat ; '' si la saisie n'est pas prête. Identifiants complets tels quels ; références en clair
 * réécrites sous la forme que relit le serveur (« parcelles AI 2, AK 14 à Ascain (64) »).
 */
export function demandeMissionParcelles(a: AnalyseSaisie): string {
  if (!a.pret) return '';
  const idus = a.parcelles.filter((p) => p.idu).map((p) => p.idu);
  const clair = a.parcelles.filter((p) => !p.idu);
  const lieuClair = clair.find((p) => p.codePostal) ?? clair.find((p) => p.departement) ?? clair[0];
  const sections = clair.length ? `${clair.map((p) => `${p.section.replace(/^0/, '')} ${Number(p.numero)}`).join(', ')} à ${lieu(lieuClair)}` : '';
  const liste = [idus.join(', '), sections && idus.length ? `parcelles ${sections}` : sections].filter(Boolean).join(', ');
  return `Prépare une mission à la carte (dossier complet) sur l’unité foncière formée de ces ${a.parcelles.length} parcelles : ${liste}. Affiche le récapitulatif des parcelles puis le devis.`;
}

/** MULTI-PARCELLES-UI-2 — message affiché après « Préparer la demande » (rien n'est encore envoyé). */
export function confirmationPreparation(n: number): string {
  return `Demande préparée pour ${n} parcelles : elle est écrite dans la zone de saisie du chat. Relisez-la, puis envoyez-la. La mission ne démarre qu’après votre validation du devis.`;
}

/**
 * MULTI-PARCELLES-UI-2 — où lire une référence cadastrale (aide de la saisie). Aucun lien : seulement des documents
 * que le client a déjà, et le nom du site public du cadastre.
 */
export const AIDE_REFERENCE_CADASTRALE: readonly string[] = [
  'sur votre avis de taxe foncière ;',
  'dans l’acte de vente ou le titre de propriété, ou dans le compromis ;',
  'sur le plan cadastral en ligne, cadastre.gouv.fr, en cherchant par l’adresse.',
];
