// src/lib/studio/commandeImageParcours.ts
// =============================================================================
// IMAGES-2 (03/12/2026) — règles PURES de la carte « Commander la version 4K » (CarteCommandeImage.tsx).
//
// · Seul un APERÇU d'image TERMINÉ, avec au moins une image réellement produite, ouvre une commande : la version de
//   commercialisation reprend sa maquette 3D (le serveur le revérifie : commande-image-v1, `source_invalide`).
// · Vues proposées = vues que l'aperçu a RÉELLEMENT produites et que la machine sait rendre aujourd'hui : on ne vend
//   jamais une vue qu'on n'a pas vue sortir (« photoréaliste ou rien »).
// · Aucun prix n'est calculé ici : le devis du serveur fait foi (catalogue MC-0, module M14, signé).
// Imports relatifs (pas d'alias « @ ») : testé sous node.
// =============================================================================
import { MAX_VUES_PAR_IMAGE, VUES_DISPONIBLES, estVueCatalogue, libelleCourtVue, libelleVue, type VueCatalogue } from './catalogueVues.ts';
import type { Ambiance, CapacitesCommande, DevisAffiche, EtatCommande } from './commandeImageLogique.ts';
import type { ResultatImage, TravailStudio } from './travauxLogique.ts';

export const AMBIANCES_COMMANDE: readonly Ambiance[] = ['jour', 'fin_de_journee', 'crepuscule'];
export const LIBELLES_AMBIANCE_COMMANDE: Record<Ambiance, string> = { jour: 'Jour', fin_de_journee: 'Fin de journée', crepuscule: 'Crépuscule' };

/** Intervalle du suivi automatique d'une commande en cours. */
export const DELAI_SUIVI_MS = 10_000;

/** « 1 490 » (espace fine insécable), sans dépendre des données de langue du moteur JavaScript. */
export function formaterJetons(n: number): string {
  const s = String(Math.round(Math.abs(n)));
  return (n < 0 ? '−' : '') + s.replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
}
export const phraseJetons = (n: number): string => `${formaterJetons(n)} jeton${Math.abs(n) > 1 ? 's' : ''}`;

const resultatImage = (t: TravailStudio): ResultatImage | null => (t.type === 'image' ? (t.resultat as ResultatImage | null) : null);

/** L'aperçu peut-il servir de base à une commande ? (aperçu d'image terminé, au moins une image produite). */
export function peutCommanderImage(t: TravailStudio): boolean {
  const r = resultatImage(t);
  if (t.statut !== 'termine' || !r) return false;
  if (r.qualite !== 'apercu') return false;
  if (r.photo_requise) return false;
  return vuesProposees(t).length > 0;
}

/** Vues produites par l'aperçu, avant toute restriction d'exécutant (catalogue « disponible »). */
function vuesDeLApercu(t: TravailStudio): VueCatalogue[] {
  const r = resultatImage(t);
  const out: VueCatalogue[] = [];
  for (const i of r?.images ?? []) {
    const v = (i as { vue?: unknown }).vue;
    if (estVueCatalogue(v) && VUES_DISPONIBLES.includes(v) && !out.includes(v)) out.push(v);
  }
  return out;
}

/**
 * Vues réellement produites par l'aperçu, que la machine sait rendre en 4K aujourd'hui (ordre de l'aperçu, sans
 * doublon). INTEGRATION-8 : `capacites` (exécutant actif, donné par le serveur) restreint encore ; null : inchangé.
 */
export function vuesProposees(t: TravailStudio, capacites: CapacitesCommande | null = null): VueCatalogue[] {
  return vuesDeLApercu(t).filter((v) => !capacites || capacites.vues.includes(v)).slice(0, MAX_VUES_PAR_IMAGE);
}

/** INTEGRATION-8 — ambiances proposées : celles du catalogue, restreintes à l'exécutant actif s'il en dit moins. */
export function ambiancesProposees(capacites: CapacitesCommande | null = null): Ambiance[] {
  const r = AMBIANCES_COMMANDE.filter((a) => !capacites || capacites.ambiances.includes(a));
  return r.length ? r : ['jour'];
}

/** Ambiance de départ : celle de l'aperçu si elle se commande, sinon « jour » (ou la première proposée). */
export function ambianceDeDepart(t: TravailStudio, capacites: CapacitesCommande | null = null): Ambiance {
  const a = (t.options as { ambiance?: unknown } | null)?.ambiance;
  const possibles = ambiancesProposees(capacites);
  if ((possibles as readonly unknown[]).includes(a)) return a as Ambiance;
  return possibles.includes('jour') ? 'jour' : possibles[0]!;
}

/**
 * INTEGRATION-8 — phrase honnête quand l'exécutant actif ne sait pas produire une vue ou l'ambiance de l'aperçu
 * (null : rien d'écarté). Ne nomme aucune machine.
 */
export function noteCapacites(t: TravailStudio, capacites: CapacitesCommande | null): string | null {
  if (!capacites) return null;
  const ecartees = vuesDeLApercu(t).filter((v) => !capacites.vues.includes(v));
  const a = (t.options as { ambiance?: unknown } | null)?.ambiance;
  const ambianceEcartee = (AMBIANCES_COMMANDE as readonly unknown[]).includes(a) && !capacites.ambiances.includes(a as Ambiance);
  if (!ecartees.length && !ambianceEcartee) return null;
  const courts = (vs: readonly VueCatalogue[]) => vs.map(libelleCourtVue).join(', ');
  const morceaux: string[] = [];
  if (ecartees.length) {
    morceaux.push(ecartees.length > 1 ? `les vues ${courts(ecartees)} ne sont pas proposées` : `la vue ${courts(ecartees)} n’est pas proposée`);
  }
  if (ambianceEcartee) morceaux.push(`l’ambiance « ${LIBELLES_AMBIANCE_COMMANDE[a as Ambiance].toLowerCase()} » n’est pas proposée`);
  const ambiances = capacites.ambiances.map((x) => LIBELLES_AMBIANCE_COMMANDE[x].toLowerCase()).join(', ');
  return `En version 4K aujourd’hui, ${morceaux.join(' et ')} (vues : ${courts(capacites.vues.filter(estVueCatalogue))} ; ambiances : ${ambiances}).`;
}

/** INTEGRATION-8 — phrase honnête de la carte : la 4K n'est pas un agrandissement de l'aperçu. */
export const PHRASE_RENDU_COMMERCIALISATION =
  'L’image 4K est un rendu de commercialisation du projet, calculé à nouveau : son cadrage et sa lumière peuvent différer de ceux de l’aperçu.';

/** L'ambiance de l'aperçu ne se commande pas (ex. nuit) : à dire, pour qu'aucun écart ne surprenne. */
export function noteAmbiance(t: TravailStudio): string | null {
  const a = (t.options as { ambiance?: unknown } | null)?.ambiance;
  if (a == null || (AMBIANCES_COMMANDE as readonly unknown[]).includes(a)) return null;
  return 'L’ambiance de cet aperçu n’est pas proposée en version de commercialisation : choisissez-en une ci-dessous.';
}

export const libelleVues = (vues: readonly string[]): string =>
  vues.map((v) => (estVueCatalogue(v) ? libelleVue(v) : v)).join(', ');

/** Ligne du solde sous le devis. `solde` null : inconnu (rien n'est affirmé ; le serveur tranchera à la confirmation). */
export function phraseSolde(solde: number | null, jetons: number): { texte: string; suffisant: boolean | null } {
  if (solde == null || !Number.isFinite(solde)) {
    return { texte: 'Solde indisponible pour l’instant : il sera vérifié à la confirmation.', suffisant: null };
  }
  if (solde < jetons) {
    return { texte: `Votre solde : ${phraseJetons(solde)}. Il manque ${phraseJetons(jetons - solde)} pour cette commande.`, suffisant: false };
  }
  return { texte: `Votre solde : ${phraseJetons(solde)}. Après réservation : ${phraseJetons(solde - jetons)}.`, suffisant: true };
}

/** Date d'expiration du devis, en clair (« jusqu'au 04/12 à 10 h 00 »), heure locale. */
export function phraseExpiration(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const p = (n: number) => String(n).padStart(2, '0');
  return `Devis valable jusqu’au ${p(d.getDate())}/${p(d.getMonth() + 1)} à ${p(d.getHours())} h ${p(d.getMinutes())}.`;
}

/** Le devis ne correspond plus à la sélection (vues ou ambiance changées après coup) : il faut en redemander un. */
export function devisPerime(d: DevisAffiche | null, vues: readonly string[], ambiance: Ambiance): boolean {
  if (!d) return true;
  if (d.ambiance !== ambiance) return true;
  const a = [...d.vues].sort().join('|');
  const b = [...vues].sort().join('|');
  return a !== b;
}

export interface BilanCommande { titre: string; ton: 'succes' | 'neutre' | 'erreur'; lignes: string[] }

/** Résumé de fin : ce qui a été livré, débité, rendu. Jamais d'image annoncée qui n'est pas dans la livraison. */
export function bilanCommande(e: EtatCommande): BilanCommande | null {
  if (!e.final) return null;
  const f = e.jetonsFactures ?? 0;
  const r = e.jetonsRembourses ?? 0;
  if (e.statut === 'livree' && e.images.length > 0) {
    const n = e.images.length;
    const lignes = [`${phraseJetons(f)} débité${f > 1 ? 's' : ''} pour ${n} image${n > 1 ? 's' : ''} livrée${n > 1 ? 's' : ''}.`];
    if (r > 0) lignes.push(`${phraseJetons(r)} vous ${r > 1 ? 'ont' : 'a'} été rendu${r > 1 ? 's' : ''} (vues non produites).`);
    return { titre: `Image${n > 1 ? 's' : ''} livrée${n > 1 ? 's' : ''}`, ton: 'succes', lignes };
  }
  const rendus = r > 0 ? `Vos ${phraseJetons(r)} vous ont été rendus.` : 'Aucun jeton n’a été débité.';
  if (e.statut === 'annulee') return { titre: 'Commande annulée', ton: 'neutre', lignes: ['Aucune image livrée.', rendus] };
  return { titre: 'Aucune image livrée', ton: 'erreur', lignes: [rendus] };
}

/** Texte d'avancement d'une commande en cours (la progression n'est affichée que si la machine la donne). */
export function phraseAvancement(e: EtatCommande): string {
  if (e.final) return '';
  if (e.texte) return e.texte;
  return e.statut === 'reservee' ? 'Commande en cours d’envoi à la machine de rendu.' : 'Rendu en cours.';
}

/* ───────────── Commande en cours, retrouvée à la réouverture (stockage du navigateur) ───────────── */

export interface StockageSimple { getItem(k: string): string | null; setItem(k: string, v: string): void; removeItem(k: string): void }
const cle = (sourceId: string) => `mzia-commande-image:${sourceId}`;

export function commandeMemorisee(s: StockageSimple | null | undefined, sourceId: string): string | null {
  try { const v = s?.getItem(cle(sourceId)) ?? null; return v && /^[0-9a-f-]{36}$/i.test(v) ? v : null; } catch { return null; }
}
export function memoriserCommande(s: StockageSimple | null | undefined, sourceId: string, commandeId: string): void {
  try { s?.setItem(cle(sourceId), commandeId); } catch { /* stockage plein ou interdit : le suivi reste possible tant que la carte est ouverte */ }
}
export function oublierCommande(s: StockageSimple | null | undefined, sourceId: string): void {
  try { s?.removeItem(cle(sourceId)); } catch { /* idem */ }
}
