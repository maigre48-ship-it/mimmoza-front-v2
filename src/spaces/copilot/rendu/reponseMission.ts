// src/spaces/copilot/rendu/reponseMission.ts
// BANQUE-DECLENCHEMENT-1, phase 3 — champ de saisie sur la carte d'une mission à la carte EN ATTENTE (prix de vente HT
// du neuf, précision du projet sur un terrain déjà bâti). La réponse part dans le chat avec un bloc ```mimmoza-action```
// `repondre_mission` { champ, valeur } : le serveur la lit (jamais le modèle) et reprend la mission. Module pur.
import {
  encoderAction, validerActionUtilisateur, type ActionProposee,
} from '../../../../supabase/functions/_shared/conversation/blocs.ts';

/** Projet de repli quand la conversation n'en a pas (= PROJET_SANS_PROJET du configurateur ; le serveur ne s'en sert pas). */
export const PROJET_SANS_PROJET_REPONSE = 'mission-sans-projet';

export type FormatSaisie = 'prix_ht_m2' | 'texte';
export const formatSaisie = (a: ActionProposee): FormatSaisie => (a.contexte?.saisie === 'prix_ht_m2' ? 'prix_ht_m2' : 'texte');

/** Valeur saisie nettoyée ; null si vide ou (prix) hors de 1 000 à 50 000 € HT/m². */
export function valeurSaisie(format: FormatSaisie, brut: string): string | null {
  const t = brut.replace(/\s+/g, ' ').trim();
  if (!t) return null;
  if (format === 'texte') return t.slice(0, 300);
  const n = Number(t.replace(/[\s\u202f\u00a0.]/g, '').replace(',', '.').replace(/€.*$/, ''));
  return Number.isFinite(n) && n >= 1000 && n <= 50000 ? String(Math.round(n)) : null;
}

/** Message envoyé au chat (phrase lisible + action), ou null si la saisie est invalide. */
export function messageReponseMission(a: ActionProposee, brut: string, projetId?: string): string | null {
  if (a.action !== 'repondre_mission' || typeof a.contexte?.champ !== 'string') return null;
  const format = formatSaisie(a);
  const valeur = valeurSaisie(format, brut);
  if (valeur === null) return null;
  const r = validerActionUtilisateur({
    action: 'repondre_mission', projetId: projetId ?? PROJET_SANS_PROJET_REPONSE, objet: a.objet,
    contexte: { champ: a.contexte.champ, valeur },
  });
  if (!r.ok) return null;
  const lisible = format === 'prix_ht_m2' ? `${valeur.replace(/\B(?=(\d{3})+(?!\d))/g, ' ')} € HT/m²` : valeur;
  return encoderAction(r.action, `Ma réponse : ${lisible}`);
}
