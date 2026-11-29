// src/lib/variantes/cartesVis83.ts
// =============================================================================
// VIS-83 — lecture PURE des sorties des outils `variantes_facade` et `configurateur_lot` (copilot-chat, agent/
// variantes-configurateur.ts) pour les cartes du chat, et les commandes de leurs boutons (une par action).
// =============================================================================
import { libelleStyleVariante, LETTRES_VARIANTES } from './varianteFacade.ts';
import { phraseDevisVoirLot } from '../../spaces/promoteur/shared/echangeStudio/pontCommandesStudio.ts';

export interface CommandeBouton {
  readonly id: string; readonly params: Record<string, string | number | boolean>; readonly libelle: string; readonly cle: string;
  /** VIS-89 — action longue (rendu) : la carte montre le DEVIS et demande l'accord ; l'envoi porte alors `confirme: true`. */
  readonly devis?: string;
  readonly confirme?: boolean;
}


export interface CarteVariantes { readonly styles: readonly string[]; readonly mode: 'cote' | 'separateur'; readonly matieres: Readonly<Record<string, string>> }
export interface CarteConfigurateur { readonly lot: string; readonly choix: Readonly<Record<string, string>>; readonly action: string }

const estObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);

export function lireCarteVariantes(data: unknown): CarteVariantes | null {
  if (!estObj(data) || !estObj(data.variantes_facade)) return null;
  const v = data.variantes_facade;
  const styles = Array.isArray(v.styles) ? v.styles.filter((x): x is string => typeof x === 'string').slice(0, 4) : [];
  const matieres = estObj(v.matieres) ? Object.fromEntries(Object.entries(v.matieres).filter(([, x]) => typeof x === 'string')) as Record<string, string> : {};
  return { styles, mode: v.mode === 'separateur' ? 'separateur' : 'cote', matieres };
}

export function lireCarteConfigurateur(data: unknown): CarteConfigurateur | null {
  if (!estObj(data) || !estObj(data.configurateur_lot)) return null;
  const c = data.configurateur_lot;
  if (typeof c.lot !== 'string' || !/^[A-Z]\d{2,4}$/.test(c.lot)) return null;
  const choix = estObj(c.choix) ? Object.fromEntries(Object.entries(c.choix).filter(([, x]) => typeof x === 'string')) as Record<string, string> : {};
  return { lot: c.lot, choix, action: typeof c.action === 'string' ? c.action : 'choisir' };
}

/** Boutons de la carte des variantes : un par action. Pur. */
export function boutonsVariantes(c: CarteVariantes, appelId: string): CommandeBouton[] {
  const lettres = LETTRES_VARIANTES.slice(0, Math.max(2, c.styles.length || 2));
  return [
    { id: 'variantes-facade', params: { action: 'cote' }, libelle: 'Côte à côte', cle: `${appelId}:cote` },
    { id: 'variantes-facade', params: { action: 'separateur' }, libelle: 'Séparateur avant / après', cle: `${appelId}:separateur` },
    ...lettres.map((l, i) => ({ id: 'variantes-facade', params: { action: 'retenir', variante: l }, libelle: `Retenir ${l}${c.styles[i] ? ` · ${libelleStyleVariante(c.styles[i]!)}` : ''}`, cle: `${appelId}:retenir-${l}` })),
  ];
}

/** Boutons de la carte du configurateur. Pur. */
export function boutonsConfigurateur(c: CarteConfigurateur, appelId: string): CommandeBouton[] {
  return [
    { id: 'configurateur-lot', params: { lot: c.lot, action: 'apercu' }, libelle: 'Aperçu 3D du logement', cle: `${appelId}:apercu` },
    { id: 'configurateur-lot', params: { lot: c.lot, action: 'pdf' }, libelle: `Fiche PDF du lot ${c.lot}`, cle: `${appelId}:pdf` },
    // VIS-89 — un seul bouton : pose des finitions (aménagement d'abord si besoin) puis images intérieures, accord et devis avant.
    { id: 'configurateur-voir-lot', params: { lot: c.lot }, libelle: 'Voir ce lot avec ses finitions', cle: `${appelId}:voir-lot`, devis: phraseDevisVoirLot() },
  ];
}
