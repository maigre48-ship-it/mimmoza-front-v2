// supabase/functions/copilot-chat/agent/variantes-configurateur.ts
// =============================================================
// VIS-83 (28/11/2026) — ITÉRATION RAPIDE commandée par le chat Mimmoza (vente ET conception), sans rendu Unreal.
//
// Outil `variantes_facade` : « montre-moi la façade en bois et zinc et en néo-basque côte à côte », « compare avec un
//   séparateur avant / après », « je retiens la B ». Le SERVEUR lit les styles cités (src/lib/variantes/varianteFacade.ts,
//   même lecture que le Studio, sans IA) et rend la carte `commande-studio` (commande `variantes-facade` du catalogue du
//   pont, validée) : le site la transmet au Studio, qui ouvre les variantes en 3D temps réel et renvoie son compte rendu.
//   La variante RETENUE part dans la fiche du prochain rendu (habillage_batiments.details.style_facade / .matieres).
// Outil `configurateur_lot` : « pour le A305 : parquet foncé, cuisine chêne, peinture vert sauge », « la fiche PDF des
//   finitions du A305 », « l'image du logement avec ces finitions » → commande `configurateur-lot`.
//
// NON BRANCHÉ dans index.ts (voir le rapport VIS-83 : AVANT / APRÈS). En attendant, `studio_commander` couvre déjà les
// deux commandes (elles sont au catalogue du pont, que son schéma énumère).
// Module PUR (testé par Deno) — aucune dépendance à index.ts.
// =============================================================
import type { OutilDef, ResultatOutil } from './types.ts';
import { validerCommandeChat, PHRASE_EN_ATTENTE } from '../../../../src/spaces/promoteur/shared/echangeStudio/pontCommandesStudio.ts';
import { stylesDepuisDemande, libelleStyleVariante } from '../../../../src/lib/variantes/varianteFacade.ts';

export const OUTIL_VARIANTES_FACADE = 'variantes_facade';
export const OUTIL_CONFIGURATEUR_LOT = 'configurateur_lot';
export const SOURCE_VARIANTES = 'MimmozIA · Variantes de façade';
export const SOURCE_CONFIGURATEUR = 'MimmozIA · Configurateur acquéreur';

export const OUTIL_VARIANTES_FACADE_DEF: OutilDef = {
  name: OUTIL_VARIANTES_FACADE,
  description:
    "VARIANTES DE FAÇADE du bâtiment dessiné, comparées dans le Studio en 3D TEMPS RÉEL (gratuit, sans Unreal) : 2 à 4 variantes " +
    "côte à côte, ou coupées par un séparateur avant / après glissant, caméra synchronisée. Une variante = un style du kit " +
    "(contemporain sobre, contemporain bois et zinc, néo-basque, haussmannien moderne, méditerranéen, béton brut, traditionnel sobre, " +
    "ou « telle que dessinée ») + des matières (façade, soubassement, couleur des menuiseries, garde-corps, toiture). " +
    "QUAND : « montre-moi la façade en bois et zinc et en néo-basque côte à côte », « compare avant / après en béton brut », " +
    "« essaie des menuiseries blanches sur la B », « je retiens la B ». " +
    "COMMENT : `demande` = la phrase de l'utilisateur TELLE QUELLE (le serveur et le Studio la lisent sans IA) ; `action` retenir + `variante` " +
    "pour « je retiens la B ». APRÈS L'APPEL : ne dis JAMAIS que c'est affiché — la carte montre le compte rendu du Studio. " +
    "Une variante retenue est reprise dans la fiche du PROCHAIN rendu Unreal (studio_lancer_rendu) : propose-le en une phrase.",
  input_schema: {
    type: 'object',
    properties: {
      demande: { type: 'string', description: 'La phrase de l’utilisateur, telle quelle.' },
      action: { type: 'string', enum: ['comparer', 'ajouter', 'modifier', 'retenir', 'separateur', 'cote', 'fermer'] },
      variante: { type: 'string', description: 'A, B, C ou D (retenir, modifier).' },
      styles: { type: 'string', description: 'Identifiants du kit séparés par des virgules (facultatif : la demande suffit).' },
      mode: { type: 'string', enum: ['cote', 'separateur'] },
      facade: { type: 'string' }, soubassement: { type: 'string' }, menuiseries: { type: 'string' }, garde_corps: { type: 'string' }, toiture: { type: 'string' },
    },
  },
  available_in_modes: ['quick', 'advanced', 'report'],
};

export const OUTIL_CONFIGURATEUR_LOT_DEF: OutilDef = {
  name: OUTIL_CONFIGURATEUR_LOT,
  description:
    "CONFIGURATEUR ACQUÉREUR d'un lot de la grille de vente (dans la fiche du lot du Studio) : sol (parquet chêne clair inclus, parquet foncé, " +
    "carrelage grand format), faïence de salle de bain, façades de cuisine (blanc mat inclus, chêne, anthracite), peinture ; plus-values " +
    "(prix fixés par le promoteur) et prix avec finitions, aperçu 3D du logement, fiche PDF « Choix de finitions — Lot A305 ». " +
    "QUAND : « pour le A305 : parquet foncé et cuisine chêne », « combien coûte le carrelage grand format pour le A203 ? », " +
    "« la fiche des finitions du A305 », « l'image du logement A305 avec ces finitions ». " +
    "COMMENT : `lot` requis ; finitions en mots français ; `action` : choisir (défaut), apercu, pdf, image (pose les finitions dans le " +
    "logement aménagé ; l'image Unreal se lance ensuite avec studio_commander interieur-images, après accord), prix (`option`, `prix`). " +
    "VIS-89 : pour VOIR le lot avec ses finitions en image, en un seul geste (pose + images intérieures), c'est studio_commander " +
    "`configurateur-voir-lot` (lot), ACCORD requis — la carte des finitions porte aussi ce bouton, avec son devis. " +
    "APRÈS L'APPEL : ne cite AUCUN montant — le compte rendu du Studio (sous ta réponse) donne les plus-values et le prix.",
  input_schema: {
    type: 'object',
    properties: {
      lot: { type: 'string', description: 'Numéro du lot (« A305 »).' },
      action: { type: 'string', enum: ['choisir', 'apercu', 'pdf', 'poser', 'image', 'prix'] },
      sol: { type: 'string' }, faience: { type: 'string' }, cuisine: { type: 'string' }, peinture: { type: 'string' },
      demande: { type: 'string', description: 'La phrase de l’utilisateur, telle quelle.' },
      option: { type: 'string' }, prix: { type: 'number' },
    },
    required: ['lot'],
  },
  available_in_modes: ['quick', 'advanced', 'report'],
};

const sansAccents = (t: string): string => t.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[’]/g, "'");

/** Le tour parle de variantes / styles de façade à comparer (outil proposé au modèle). Pur. */
export function variantesPertinentes(textes: readonly string[]): boolean {
  return textes.some((brut) => {
    const t = sansAccents(brut ?? '');
    if (/\bvariantes?\b.*\bfacade|\bfacade\b.*\bvariantes?\b|\bcote a cote\b|\bavant ?\/? ?apres\b|\bseparateur\b|\bje retiens la [a-d]\b|\bretiens? la variante\b/.test(t)) return true;
    return /\b(facade|style)\b/.test(t) && stylesDepuisDemande(t).length >= 2;
  });
}

/** Le tour parle de finitions d'un lot (outil proposé au modèle). Pur. */
export function configurateurPertinent(textes: readonly string[]): boolean {
  return textes.some((brut) => {
    const t = sansAccents(brut ?? '');
    const lot = /\b[a-z]\d{3,4}\b|\blot\b|\bacquereur/.test(t);
    const finition = /\b(finitions?|parquet|carrelage|faience|cuisine|peinture|plus[- ]values?|options?|configurateur)\b/.test(t);
    return lot && finition;
  });
}

export interface EnvVis83 { texteRecu: string; maintenant?: () => number }

const TEXTES = ['facade', 'soubassement', 'menuiseries', 'garde_corps', 'toiture'] as const;
const nettoyer = (v: unknown, max: number): string | null => (typeof v === 'string' && v.trim() ? v.replace(/\s+/g, ' ').trim().slice(0, max) : null);

export function executerOutilVariantesFacade(input: Record<string, unknown>, env: EnvVis83): ResultatOutil {
  const demande = nettoyer(input.demande, 300) ?? nettoyer(env.texteRecu, 300) ?? '';
  const action = typeof input.action === 'string' ? input.action : /\bje retiens\b|\bretiens?\b|\bon garde\b/.test(sansAccents(demande)) ? 'retenir' : 'comparer';
  const varianteBrute = nettoyer(input.variante, 12) ?? (/\b(?:retiens?|garde|choisis)\s+(?:la\s+)?(?:variante\s+)?([a-d])\b/i.exec(demande)?.[1] ?? null);
  const params: Record<string, string | number | boolean> = { action, ...(demande ? { demande } : {}) };
  if (varianteBrute) params.variante = varianteBrute.toUpperCase();
  const styles = nettoyer(input.styles, 200);
  if (styles) params.styles = styles;
  if (input.mode === 'cote' || input.mode === 'separateur') params.mode = input.mode;
  for (const k of TEXTES) { const v = nettoyer(input[k], 60); if (v) params[k] = v; }
  const v = validerCommandeChat('variantes-facade', params);
  if (!v.ok) return { status: 'error', source: SOURCE_VARIANTES, message: `Commande refusée : ${(v as { erreur: string }).erreur}. Rien n’a été envoyé au Studio.` };
  if (action === 'retenir' && !params.variante) return { status: 'error', source: SOURCE_VARIANTES, message: 'Quelle variante retenir (A, B, C ou D) ? Demande-le en une question courte. Rien n’a été envoyé.' };
  const lus = styles ? styles.split(/[,;]+/).map((x) => x.trim()).filter(Boolean) : stylesDepuisDemande(demande);
  const message = action === 'retenir'
    ? `Variante ${params.variante} retenue dans le Studio (la carte affichera son compte rendu). Elle sera reprise dans la fiche du prochain rendu Unreal (style de façade et matières). Réponds en UNE phrase et propose l’image ou le film. Si le Studio n'est pas ouvert : « ${PHRASE_EN_ATTENTE} »`
    : `Variantes de façade demandées au Studio${lus.length ? ` : ${lus.map((s, i) => `${'ABCD'[i]} · ${libelleStyleVariante(s)}`).join(', ')}` : ''}. Ne dis pas qu’elles sont affichées : le compte rendu du Studio, sous ta réponse, le dira. Réponds en UNE phrase ; ajoute que l’utilisateur peut glisser le séparateur et retenir une variante. Si le Studio n'est pas ouvert : « ${PHRASE_EN_ATTENTE} »`;
  return {
    status: 'ok', source: SOURCE_VARIANTES, message,
    data: {
      carte: 'commande-studio', commande: { id: v.id, params: v.params }, phrase: null, libelle: 'Variantes de façade',
      variantes_facade: { styles: lus, mode: params.mode === 'separateur' || /separateur|avant ?\/? ?apres/.test(sansAccents(demande)) ? 'separateur' : 'cote', matieres: Object.fromEntries(TEXTES.filter((k) => params[k]).map((k) => [k, params[k]])) },
      emis_le: (env.maintenant ?? Date.now)(),
    },
  };
}

const POSTES = ['sol', 'faience', 'cuisine', 'peinture'] as const;

export function executerOutilConfigurateurLot(input: Record<string, unknown>, env: EnvVis83): ResultatOutil {
  const demande = nettoyer(input.demande, 300) ?? nettoyer(env.texteRecu, 300) ?? '';
  const lot = (nettoyer(input.lot, 12) ?? /\b([A-Za-z]\d{3,4})\b/.exec(demande)?.[1] ?? '').toUpperCase();
  if (!/^[A-Z]\d{2,4}$/.test(lot)) return { status: 'error', source: SOURCE_CONFIGURATEUR, message: 'Quel lot (« A305 ») ? Demande-le en une question courte. Rien n’a été envoyé.' };
  const t = sansAccents(demande);
  const action = typeof input.action === 'string' ? input.action
    : /\b(pdf|fiche|imprim)/.test(t) ? 'pdf' : /\b(image|rendu|photo)\b/.test(t) ? 'image' : /\b(apercu|3d|maquette)\b/.test(t) ? 'apercu' : 'choisir';
  const params: Record<string, string | number | boolean> = { lot, action, ...(demande ? { demande } : {}) };
  for (const k of POSTES) { const v = nettoyer(input[k], 60); if (v) params[k] = v; }
  if (typeof input.option === 'string') params.option = input.option;
  if (typeof input.prix === 'number' && Number.isFinite(input.prix)) params.prix = input.prix;
  const v = validerCommandeChat('configurateur-lot', params);
  if (!v.ok) return { status: 'error', source: SOURCE_CONFIGURATEUR, message: `Commande refusée : ${(v as { erreur: string }).erreur}. Rien n’a été envoyé au Studio.` };
  const choix = Object.fromEntries(POSTES.filter((k) => params[k]).map((k) => [k, params[k] as string]));
  const suite = action === 'image'
    ? ' Les finitions seront posées dans le logement aménagé ; pour l’image, propose le bouton « Voir ce lot avec ses finitions » de la carte (studio_commander configurateur-voir-lot : pose puis interieur-images, accord requis, devis affiché).'
    : action === 'pdf' ? ' La fiche PDF « Choix de finitions » sera jointe au compte rendu du Studio.' : '';
  return {
    status: 'ok', source: SOURCE_CONFIGURATEUR,
    message: `Configurateur du lot ${lot} demandé au Studio. Ne cite AUCUN montant : le compte rendu du Studio, sous ta réponse, donne les plus-values et le prix avec finitions.${suite} Réponds en UNE phrase. Si le Studio n'est pas ouvert : « ${PHRASE_EN_ATTENTE} »`,
    data: {
      carte: 'commande-studio', commande: { id: v.id, params: v.params }, phrase: null, libelle: `Finitions du lot ${lot}`,
      configurateur_lot: { lot, choix, action },
      emis_le: (env.maintenant ?? Date.now)(),
    },
  };
}
