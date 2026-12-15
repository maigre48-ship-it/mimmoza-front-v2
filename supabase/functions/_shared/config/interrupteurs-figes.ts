// supabase/functions/_shared/config/interrupteurs-figes.ts
// INTERRUPTEURS-1 — deux fonctions d'interrupteur dont le FICHIER SOURCE doit rester sans dépendance nouvelle :
//   · _shared/mission-carte/configurateur.ts (missionCarteActive : corps figé par mission-carte-interrupteur.test.ts) ;
//   · _shared/billing/grille-m07.ts (missionM07Active).
// Les tests de grille (grille-2026-12-*.test.ts) recopient billing/*.ts + configurateur.ts + blocs.ts dans un dossier
// temporaire : ces fichiers ne peuvent donc pas importer _shared/config/interrupteurs.ts. Ils restent INCHANGÉS et
// tout le code de production importe ICI leur version qui lit aussi la liste COPILOT_INTERRUPTEURS (secret individuel
// prioritaire). Test statique : interrupteurs.test.ts (aucun autre import de ces deux noms depuis leur fichier source).
import { missionCarteActive as missionCarteActiveSecretSeul } from '../mission-carte/configurateur.ts';
import { missionM07Active as missionM07ActiveSecretSeul } from '../billing/grille-m07.ts';
import { avecInterrupteurs, type Lire } from './interrupteurs.ts';

/** COPILOT_MISSION_CARTE (secret individuel, sinon la liste) === 'actif'. */
export function missionCarteActive(lire: Lire): boolean {
  return missionCarteActiveSecretSeul(avecInterrupteurs(lire));
}
/** COPILOT_MISSION_M07 (secret individuel, sinon la liste) === 'actif'. */
export function missionM07Active(lire: Lire): boolean {
  return missionM07ActiveSecretSeul(avecInterrupteurs(lire));
}
