// src/spaces/copilot/studio3d/bim/parcoursBim.ts — BIM-10 (29/11/2026)
// =============================================================================
// Étapes « BIM & coût des travaux » et « Plans d'architecte » du parcours (chat ET Espace 3D), CALCULÉES (pur, testé) :
//   · BIM : à faire / fait / à refaire — l'empreinte du modèle courant (métré v2 publié par le Studio,
//     `mimmoza.metre.v2.dernier` du même modèle) ne correspond plus à `Chiffrage.empreinteModele` → « chiffrage à
//     mettre à jour », bouton « Recalculer » (même niveau que le dernier chiffrage) ;
//   · Plans : fait dès qu'un dossier de plans (PDF / DXF) est dans les livrables de la conversation.
// Une étape faite n'est jamais redemandée : son bouton devient « Voir » (ou « Recalculer » seulement si à refaire).
// =============================================================================
import type { Livrable } from '../../../../lib/bim/livrablesBim.ts';
import type { CoutTravauxModele } from '../../../../lib/bim/chiffrageVersBilan.ts';
import { etapeBim, type EtapeBim } from './bimChat.ts';

export const CLE_METRE_DERNIER = 'mimmoza.metre.v2.dernier';
export const COULEUR_ETAPE_PLANS = '#0f766e';

/** Empreinte du modèle courant publiée par le Studio, si le dernier métré est celui de ce modèle ; sinon null (inconnu). */
export function empreinteModeleCourante(s: { getItem(k: string): string | null } | null, architectureId: string | null): string | null {
  if (!s || !architectureId) return null;
  try {
    const v = JSON.parse(s.getItem(CLE_METRE_DERNIER) ?? 'null') as Record<string, unknown> | null;
    const m = (v && typeof v === 'object' && v.metre && typeof v.metre === 'object' ? v.metre : v) as Record<string, unknown> | null;
    if (!m || m.architectureId !== architectureId || typeof m.empreinte !== 'string') return null;
    return m.empreinte;
  } catch { return null; }
}

/** Le chiffrage est-il celui du modèle courant ? null : on ne sait pas (rien n'est alors déclaré « à refaire »). */
export function chiffrageAJour(empreinteModeleDuChiffrage: string | null | undefined, courante: string | null): boolean | null {
  if (!empreinteModeleDuChiffrage || !courante) return null;
  return empreinteModeleDuChiffrage.split('+')[0] === courante;
}

export function etapeBimParcours(cout: Pick<CoutTravauxModele, 'totalHT' | 'libelleNiveau' | 'precisionTexte'> | null, statutVolume: string | null, empreinteModeleDuChiffrage: string | null, courante: string | null): EtapeBim {
  return etapeBim(cout, statutVolume, !!cout && chiffrageAJour(empreinteModeleDuChiffrage, courante) === false);
}

export function etapePlans(livrables: readonly Livrable[], statutVolume: string | null): EtapeBim {
  const base = { cle: 'plans' as const, titre: 'Plans d’architecte', libelleCourt: 'Plans', couleur: COULEUR_ETAPE_PLANS };
  const plans = livrables.filter((l) => l.sorte.startsWith('plan-'));
  if (plans.length) {
    const d = plans[0]!;
    const formats = [...new Set(plans.filter((p) => p.version === d.version).map((p) => (p.sorte === 'plan-pdf' ? 'PDF' : p.sorte === 'plan-dxf' ? 'DXF' : 'autre')))].join(' + ');
    return { ...base, statut: 'fait', resume: `Dossier de plans (${formats}) tiré de la même maquette que le BIM, ${plans.filter((p) => p.version === d.version).length} fichier(s).`, raison: null };
  }
  if (statutVolume === 'fait') return { ...base, statut: 'a_faire', resume: 'Masse, niveaux, coupes, façades, toiture, structure et fluides en PDF / DXF, tirés de la maquette BIM.', raison: null };
  return { ...base, statut: 'bloquee', resume: 'Plans tirés de la maquette 3D.', raison: 'Faites d’abord le volume 3D' };
}
