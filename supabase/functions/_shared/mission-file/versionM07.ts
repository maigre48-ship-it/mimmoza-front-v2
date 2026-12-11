// supabase/functions/_shared/mission-file/versionM07.ts
// =============================================================================
// PARCOURS-INTEGRATION-6 — « Maquette produite par M07 (à venir) » : M14 (images) et M15 (film) rendent la version de
// l'Atelier 3D que M07 écrit à sa finalisation (PONT-M07-ATELIER-1, `etat.mission_pont.versionAtelier`).
// -----------------------------------------------------------------------------
// Saisie du devis : `film_scenario.version_n = 'm07'` / `images_vues.version_n = 'm07'` (SANS `conception_id` : la
// conception n'existe pas encore). Une seule version pour M14 et M15 (D-FPA-3) : les deux lisent le MÊME pont.
// À l'exécution (`enfiler`) :
//   · pont.versionAtelier présent → CETTE version, relue chez le propriétaire (`versionEnregistree`) avec le même
//     `modele_ref` ; introuvable → panne motivée (rien de montré → remboursé), jamais une autre version ;
//   · refus d'écriture (`pont.versionAtelierRefus`, ou `version_atelier_refus` dans les données de M07) → panne motivée
//     avec la raison → module remboursé (R3) ;
//   · M07 livré SANS version ni refus (moteur sans projet Studio, interrupteur éteint à sa finalisation) → panne motivée ;
//   · M07 pas encore livré → `AttenteAmont` : le module attend dans la file (tranche.ts), au plus le délai PROPRE au
//     module (`attenteMaxMs`), puis panne motivée → remboursé.
// Code PUR hors E/S injectées (base, port de la file).
// =============================================================================

import { PanneModule, type ContexteExecution } from '../mission-carte/execution.ts';
import type { ClientMissionCarte } from '../mission-carte/port-supabase.ts';
import type { ConceptionFilmee, PortStudioServeur } from '../rendu/fileStudioServeur.ts';
import type { IdentiteMission } from './identite.ts';
import { lirePont } from './pontProjet.ts';
import { AttenteAmont } from './tranche.ts';

/** Valeur de `version_n` dans la saisie quand la version choisie au devis est celle que M07 produira. */
export const VERSION_N_M07 = 'm07' as const;
export const MODULE_M07 = 'M07' as const;

const RE_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const estObj = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x);
const texte = (v: unknown): string | null => (typeof v === 'string' && v.trim() ? v.replace(/\s+/g, ' ').trim().slice(0, 300) : null);

/** Version écrite par M07 : pont d'abord, sinon les données livrées de M07 (même contenu). null si aucune. Pur. */
export function versionEcriteParM07(pont: { versionAtelier?: { conceptionId: string; n: number; modeleRef: string } | null }, donneesM07: unknown): { conceptionId: string; n: number; modeleRef: string } | null {
  const p = pont.versionAtelier;
  if (p && typeof p.conceptionId === 'string' && RE_UUID.test(p.conceptionId) && Number.isInteger(p.n) && p.n >= 1 && typeof p.modeleRef === 'string') {
    return { conceptionId: p.conceptionId, n: p.n, modeleRef: p.modeleRef };
  }
  const d = estObj(donneesM07) && estObj(donneesM07.version_atelier) ? donneesM07.version_atelier : null;
  if (d && typeof d.conception_id === 'string' && RE_UUID.test(d.conception_id) && Number.isInteger(d.n) && (d.n as number) >= 1 && typeof d.modele_ref === 'string') {
    return { conceptionId: d.conception_id, n: d.n as number, modeleRef: d.modele_ref };
  }
  return null;
}

/**
 * Version de l'Atelier à rendre pour M14 / M15 quand le devis a choisi « M07 ». Rend la version relue chez le
 * propriétaire ; lève PanneModule (refus, version introuvable, M07 livré sans version) ou AttenteAmont (M07 pas livré).
 */
export async function versionDeM07PourRendu(a: {
  readonly db: ClientMissionCarte; readonly identite: IdentiteMission; readonly port: PortStudioServeur;
  readonly c: ContexteExecution; readonly module: 'M14' | 'M15'; readonly attenteMaxMs: number;
}): Promise<ConceptionFilmee> {
  const quoi = a.module === 'M15' ? 'le film' : 'les images';
  const pont = await lirePont(a.db, a.identite);
  const donneesM07 = a.c.livres.get(MODULE_M07)?.donnees;
  const v = versionEcriteParM07(pont, donneesM07);
  if (v) {
    const lue = a.port.versionEnregistree ? await a.port.versionEnregistree(v.conceptionId, v.n) : null;
    if (!lue || lue.modele_ref !== v.modeleRef) {
      throw new PanneModule(`la maquette produite par M07 (version ${v.n} de l’Atelier 3D) est introuvable chez le propriétaire : rien n’est rendu, ${quoi} ${a.module === 'M15' ? 'est remboursé' : 'sont remboursées'}`);
    }
    return lue;
  }
  const refus = texte(pont.versionAtelierRefus) ?? (estObj(donneesM07) ? texte(donneesM07.version_atelier_refus) : null);
  if (refus) {
    throw new PanneModule(`la maquette produite par M07 n’a pas pu être enregistrée comme version de l’Atelier 3D (${refus}) : rien n’est rendu, ${quoi} ${a.module === 'M15' ? 'est remboursé' : 'sont remboursées'}`);
  }
  if (a.c.livres.has(MODULE_M07)) {
    throw new PanneModule(`M07 a été livré sans version de l’Atelier 3D (maquette du moteur sans projet Studio) : rien n’est rendu, ${quoi} ${a.module === 'M15' ? 'est remboursé' : 'sont remboursées'}`);
  }
  throw new AttenteAmont(`en attente de la maquette produite par M07 (${quoi} ${a.module === 'M15' ? 'démarrera' : 'démarreront'} dès sa livraison)`, a.attenteMaxMs);
}
