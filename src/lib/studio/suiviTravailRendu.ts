// src/lib/studio/suiviTravailRendu.ts
// =============================================================================
// MAQUETTE-EXPORT (11/12/2026) — phrase de suivi d'un travail de rendu à partir de son état RÉEL dans studio_jobs
// (statut, étape, progression écrits par la machine de rendu). Module PUR, testé par suiviTravailRendu.test.ts.
//
// Défaut constaté le 10/12 sur la carte « Version 4K » : « Votre commande attend une machine de rendu » restait
// affiché alors que le travail était en cours. Règle : on lit le travail lui-même ; un travail qui avance
// (progression > 0) est EN COURS, même si son statut n'a pas encore été relu comme tel ; on rafraîchit jusqu'à
// « termine », « echec » ou « annule ».
// =============================================================================

export type StatutStudio = 'en_attente' | 'en_cours' | 'termine' | 'echec' | 'annule';

export interface EtatTravailLu {
  readonly statut: StatutStudio;
  readonly progression: number | null;
  readonly etape: string | null;
}

export interface PhraseSuivi {
  readonly texte: string;
  /** Pourcentage à afficher (barre) ; null : inconnu ou sans objet. */
  readonly pourcentage: number | null;
  readonly final: boolean;
  readonly ton: 'attente' | 'cours' | 'succes' | 'erreur' | 'neutre';
}

export const estFinalStudio = (s: StatutStudio): boolean => s === 'termine' || s === 'echec' || s === 'annule';

/** Un travail encore « en_attente » mais qui a déjà progressé est en cours (la machine l'a pris). */
export function estEnCours(t: EtatTravailLu): boolean {
  return t.statut === 'en_cours' || (t.statut === 'en_attente' && (t.progression ?? 0) > 0);
}

export function phraseSuiviTravail(t: EtatTravailLu, quoi = 'Le rendu'): PhraseSuivi {
  const p = typeof t.progression === 'number' && Number.isFinite(t.progression) ? Math.max(0, Math.min(100, Math.round(t.progression))) : null;
  const etape = t.etape && t.etape.trim() && !/attente/i.test(t.etape) ? t.etape.trim() : null;
  if (t.statut === 'termine') return { texte: `${quoi} est terminé.`, pourcentage: 100, final: true, ton: 'succes' };
  if (t.statut === 'echec') return { texte: `${quoi} n’a pas abouti.`, pourcentage: null, final: true, ton: 'erreur' };
  if (t.statut === 'annule') return { texte: `${quoi} a été annulé.`, pourcentage: null, final: true, ton: 'neutre' };
  if (estEnCours(t)) {
    return { texte: `${quoi} est en cours${etape ? ` — ${etape}` : ''}${p ? ` (${p} %)` : ''}.`, pourcentage: p && p > 0 ? p : null, final: false, ton: 'cours' };
  }
  return { texte: `${quoi} attend une machine de rendu.`, pourcentage: null, final: false, ton: 'attente' };
}

/** Lecture prudente d'une ligne studio_jobs (temps réel ou sondage) ; null si illisible. */
export function lireEtatTravail(brut: unknown): EtatTravailLu | null {
  if (!brut || typeof brut !== 'object') return null;
  const o = brut as Record<string, unknown>;
  const s = o['statut'];
  if (s !== 'en_attente' && s !== 'en_cours' && s !== 'termine' && s !== 'echec' && s !== 'annule') return null;
  return {
    statut: s,
    progression: typeof o['progression'] === 'number' ? o['progression'] : null,
    etape: typeof o['etape'] === 'string' ? o['etape'] : null,
  };
}

/** Suivi injecté (site : travaux.ts → suivreTravail, temps réel + sondage 5 s ; tests : faux). Renvoie l'arrêt. */
export type SuivreTravail = (id: string, rappel: (t: EtatTravailLu) => void) => () => void;
