// supabase/functions/copilot-chat/agent/bim-travaux.ts
// =============================================================
// BIM-04 (29/11/2026) — BIM ET COÛT DES TRAVAUX commandés par le chat Mimmoza.
//
// Outil `bim_cout_travaux` : « fais-moi la maquette BIM », « chiffre les travaux », « la DPGF détaillée », « applique mes
// prix », « télécharge la DPGF Excel / l'IFC ». Le SERVEUR traduit le geste en commande du catalogue du pont
// (src/lib/bim/commandesBim.ts → bim-maquette-ifc, bim-chiffrer, bim-appliquer-prix, bim-telecharger), validée, et rend
// la carte `commande-studio` : le site la transmet au Studio (une fois), qui calcule et renvoie son compte rendu ; le
// CHIFFRAGE lui-même arrive au site par le canal du métré (mimmoza-chiffrage v1) et la carte du chat l'affiche
// (total HT, €/m² SDP, lots, précision, « Voir le détail », « Télécharger la DPGF », « Ouvrir la maquette BIM »).
// Aucun montant n'est inventé ni cité par le modèle : ils viennent du Studio. Aucun débit (calcul local du Studio).
// Module PUR (testé par node --test : src/lib/bim/outilBimAgent.test.ts) — aucune dépendance à index.ts ni à Deno.
// =============================================================
import type { OutilDef, ResultatOutil } from './types.ts';
import { PHRASE_EN_ATTENTE } from '../../../../src/spaces/promoteur/shared/echangeStudio/pontCommandesStudio.ts';
import { actionDepuisDemande, bimPertinent, commandeBim, lotsDepuisTexte, OUTIL_BIM_TRAVAUX, type ActionBim } from '../../../../src/lib/bim/commandesBim.ts';
// BIM-16 — tout piloté par le chat : réglages lus dans la phrase, coût annoncé, action suivante proposée.
import { optionsDepuisDemande, PHRASE_COUT_BIM, PLANCHES_BIM, type OptionsBim16 } from '../../../../src/lib/bim/commandesBim.ts';

export { bimPertinent, OUTIL_BIM_TRAVAUX };
export const SOURCE_BIM = 'MimmozIA · BIM et coût des travaux';

export const OUTIL_BIM_TRAVAUX_DEF: OutilDef = {
  name: OUTIL_BIM_TRAVAUX,
  description:
    "BIM ET COÛT DES TRAVAUX du bâtiment dessiné dans le Studio (calcul local, aucun jeton). Actions : " +
    "`maquette-ifc` (maquette BIM IFC 4), `chiffrer-lots` (chiffrage par corps d'état, ±15 %, esquisse/APS), " +
    "`chiffrer-dpgf` (DPGF détaillée par ouvrage, ±5-10 %, APD/PRO), `appliquer-prix` (prix de l'utilisateur à la place de la grille Mimmoza ; " +
    "CSV « ouvrage;unité;prix HT » dans `prix_csv`, ou import dans l'Espace 3D), `telecharger-dpgf` (Excel), `telecharger-ifc`, `voir-maquette` (ouvre la maquette 3D du projet dans l'Espace 3D avec les LOTS demandés " +
    "en surbrillance et leur montant : « montre-moi le gros œuvre sur la maquette » → `lots` [\"03\"]). " +
    "`lots` : codes des corps d'état (00 installation de chantier, 01 terrassements-VRD, 02 fondations, 03 gros œuvre, 04 charpente-couverture, " +
    "05 étanchéité, 06 façades-ITE, 07 menuiseries extérieures, 08 serrurerie-garde-corps, 09 cloisons-doublages, 10 menuiseries intérieures, " +
    "11 sols durs-faïence, 12 sols souples-parquets, 13 peinture, 14 plomberie, 15 CVC, 16 électricité, 17 ascenseurs, 18 espaces verts). " +
    "Réglages facultatifs du chiffrage : `departement` (coefficient régional), `aleas_pct` (0 à 20), `tva_pct` (0, 5,5, 10, 20). " +
    "Le chiffrage met À JOUR SEUL le coût des travaux du bilan (il remplace le ratio ; l'utilisateur peut revenir au ratio). " +
    "BIM-16 — aussi : `controle-pmr` (« est-ce que c'est PMR ? » : contrôle d'accessibilité de la maquette, pas une attestation), " +
    "`plans` (dossier de plans tiré de la maquette BIM ; `planches` parmi garde, masse, niveaux, logements, coupes, facades, toiture, " +
    "fondations, techniques, vrd, nomenclatures, accessibilite — « pour le permis » : garde, masse, niveaux, coupes, facades, toiture ; " +
    "« notice d'accessibilité » : accessibilite ; `formats` parmi pdf, dxf, png, ifc ; `papier` A3 | A1 | auto ; `echelle` 100 | 50), " +
    "`prix-ouvrage` (« mets mon prix de béton à 180 €/m³ » : `ouvrage` en mots, `prix_unitaire`, `unite` ; plusieurs ouvrages possibles → " +
    "le compte rendu les liste et rien ne change), `structure` (`systeme` refends | dalle-epaisse | auto, lot BIM-15), `regenerer` " +
    "(après une modification du programme : chiffrage, IFC et, avec `plans: true`, le dossier de plans refaits), `contexte-reel` " +
    "(`voisins` / `relief` vrai ou faux, `rayon_m` 50-500 : voisins IGN, relief et photo aérienne dans la vue 3D), et pour " +
    "`voir-maquette` `isoler: true` = SEULS ces lots visibles (les autres invisibles ; sinon les autres en gris). " +
    "COÛT : annonce-le en une demi-phrase — " + PHRASE_COUT_BIM + " ; la grille de facturation ne prévoit aucune ligne BIM. " +
    "QUAND : l'utilisateur parle de BIM, d'IFC, de DPGF, de métré, de coût / chiffrage / budget des travaux, de ses prix, de plans tirés de la maquette, de PMR, de structure, du contexte réel. " +
    "Après la 3D, PROPOSE en une phrase « chiffrer les travaux par corps d'état », puis la DPGF détaillée. " +
    "APRÈS L'APPEL : ne cite AUCUN montant — la carte sous ta réponse donne total HT, €/m² SDP, lots et précision ; " +
    "rappelle qu'il s'agit d'une estimation à confronter aux prix de ses entreprises. Une étape faite n'est pas redemandée.",
  input_schema: {
    type: 'object',
    properties: {
      action: { type: 'string', enum: ['maquette-ifc', 'chiffrer-lots', 'chiffrer-dpgf', 'appliquer-prix', 'telecharger-dpgf', 'telecharger-ifc', 'voir-maquette', 'controle-pmr', 'plans', 'prix-ouvrage', 'structure', 'regenerer', 'contexte-reel'] },
      lots: { type: 'array', items: { type: 'string' }, description: 'Codes de lots à mettre en surbrillance (voir-maquette), ex. ["03"].' },
      demande: { type: 'string', description: 'La phrase de l’utilisateur, telle quelle.' },
      departement: { type: 'string', description: 'Département du projet (64, 2A, 974).' },
      aleas_pct: { type: 'number', description: 'Aléas et imprévus en % du total HT (0 à 20).' },
      tva_pct: { type: 'number', description: 'TVA en % (0, 5.5, 10, 20).' },
      prix_csv: { type: 'string', description: 'Prix de l’utilisateur, CSV « ouvrage;unité;prix HT » (appliquer-prix).' },
      // BIM-16
      planches: { type: 'array', items: { type: 'string', enum: [...PLANCHES_BIM] }, description: 'Planches du dossier (plans).' },
      formats: { type: 'array', items: { type: 'string', enum: ['pdf', 'dxf', 'png', 'ifc'] }, description: 'Fichiers des plans.' },
      papier: { type: 'string', enum: ['A3', 'A1', 'auto'] },
      echelle: { type: 'string', enum: ['100', '50'] },
      ouvrage: { type: 'string', description: 'Ouvrage dont l’utilisateur fixe le prix, en mots ou identifiant (prix-ouvrage).' },
      prix_unitaire: { type: 'number', description: 'Prix unitaire HT en euros (prix-ouvrage).' },
      unite: { type: 'string', enum: ['U', 'ml', 'm2', 'm3', 'kg', 'ens', 'forfait'] },
      systeme: { type: 'string', enum: ['refends', 'dalle-epaisse', 'auto'], description: 'Système structurel (structure).' },
      plans: { type: 'boolean', description: 'regenerer : refaire aussi le dossier de plans.' },
      voisins: { type: 'boolean', description: 'contexte-reel : afficher (true) ou masquer (false) les voisins IGN.' },
      relief: { type: 'boolean', description: 'contexte-reel : afficher (true) ou masquer (false) le relief et la photo aérienne.' },
      rayon_m: { type: 'number', description: 'contexte-reel : rayon du voisinage en mètres (50 à 500).' },
      isoler: { type: 'boolean', description: 'voir-maquette : seuls les lots demandés visibles.' },
    },
  },
  available_in_modes: ['quick', 'advanced', 'report'],
};

export interface EnvBim { texteRecu: string; maintenant?: () => number }

const nettoyer = (v: unknown, max: number): string | null => (typeof v === 'string' && v.trim() ? v.replace(/\s+/g, ' ').trim().slice(0, max) : null);

const SUITE: Readonly<Record<ActionBim, string>> = {
  'maquette-ifc': 'La maquette IFC sera jointe au compte rendu du Studio ; propose ensuite « chiffrer les travaux par corps d’état ».',
  'chiffrer-lots': 'Le chiffrage par corps d’état (±15 %) part au bilan, qui se met à jour seul ; propose ensuite la DPGF détaillée ou « appliquer mes prix ».',
  'chiffrer-dpgf': 'La DPGF détaillée (±5-10 %) part au bilan, qui se met à jour seul ; propose ensuite de la télécharger en Excel ou d’appliquer ses prix.',
  'appliquer-prix': 'Les prix de l’utilisateur remplacent la grille Mimmoza et le chiffrage est refait ; le bilan suit seul.',
  'telecharger-dpgf': 'Le fichier Excel sera joint au compte rendu du Studio (bouton de téléchargement sous ta réponse).',
  'telecharger-ifc': 'Le fichier IFC sera joint au compte rendu du Studio (bouton de téléchargement sous ta réponse).',
  'voir-maquette': 'La maquette s’ouvre dans l’Espace 3D avec ces lots en surbrillance et leur montant.',
  'controle-pmr': 'Le compte rendu du Studio donne le quota de logements accessibles et les écarts (pas une attestation : à vérifier par un architecte ou un contrôleur technique) ; propose ensuite la notice d’accessibilité (planche « accessibilite »).',
  plans: 'Les fichiers du dossier de plans seront joints au compte rendu du Studio (bouton de téléchargement sous ta réponse) ; document à vérifier par un architecte. Propose ensuite de les ouvrir dans l’onglet Plans.',
  'prix-ouvrage': 'Le prix de l’utilisateur remplace celui de la grille pour CET ouvrage puis le chiffrage est refait ; si plusieurs ouvrages correspondent, le compte rendu les liste et rien ne change : demande lequel.',
  structure: 'Le système porteur choisi s’applique à la maquette, au chiffrage et aux plans quand le module structure (BIM-15) est branché ; sinon le compte rendu le dit. Prédimensionnement à valider par un BET structure.',
  regenerer: 'Chiffrage, maquette IFC (et plans si demandé) sont refaits sur la maquette en vigueur ; le bilan suit seul.',
  'contexte-reel': 'La vue 3D du Studio affiche ou masque les voisins IGN et le relief avec la photo aérienne.',
};

/** Réglages BIM-16 : ceux du modèle d'abord, sinon ceux lus dans la phrase de l'utilisateur. Pur. */
function optionsBim16(input: Record<string, unknown>, action: ActionBim, demande: string): OptionsBim16 & { isoler?: boolean } {
  const lus = optionsDepuisDemande(action, demande);
  const s = (v: unknown): string | null => (typeof v === 'string' && v.trim() ? v.trim() : null);
  const b = (v: unknown): boolean | null => (typeof v === 'boolean' ? v : null);
  const n = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);
  const tab = (v: unknown): string[] | null => (Array.isArray(v) && v.length ? v.map(String) : null);
  return {
    planches: tab(input.planches) ?? lus.planches ?? null, formats: tab(input.formats) ?? lus.formats ?? null,
    lots: action === 'plans' ? (tab(input.lots) ?? null) : null,
    papier: s(input.papier) ?? lus.papier ?? null, echelle: s(input.echelle) ?? lus.echelle ?? null,
    ouvrage: s(input.ouvrage) ?? lus.ouvrage ?? null, prix: n(input.prix_unitaire) ?? lus.prix ?? null, unite: s(input.unite) ?? lus.unite ?? null,
    systeme: s(input.systeme) ?? lus.systeme ?? null, plans: b(input.plans) ?? lus.plans ?? null,
    voisins: b(input.voisins) ?? lus.voisins ?? null, relief: b(input.relief) ?? lus.relief ?? null, rayon: n(input.rayon_m) ?? lus.rayon ?? null,
    isoler: b(input.isoler) ?? lus.isoler ?? false,
  };
}

export function executerOutilBimTravaux(input: Record<string, unknown>, env: EnvBim): ResultatOutil {
  const demande = nettoyer(input.demande, 300) ?? nettoyer(env.texteRecu, 300) ?? '';
  const action = typeof input.action === 'string' && input.action ? input.action : actionDepuisDemande(demande);
  if (!action) {
    return { status: 'error', source: SOURCE_BIM, message: 'Geste BIM non compris. Demande en UNE question courte : maquette BIM (IFC), chiffrage par corps d’état, DPGF détaillée, application de ses prix ou téléchargement. Rien n’a été envoyé au Studio.' };
  }
  if (action === 'voir-maquette') {
    const lots = lotsDepuisTexte(input.lots ?? null).length ? lotsDepuisTexte(input.lots) : lotsDepuisTexte(demande);
    if (lots.length === 0) return { status: 'error', source: SOURCE_BIM, message: 'Quel lot montrer sur la maquette (gros œuvre, façades, menuiseries…) ? Demande-le en une question courte. Rien n’a été ouvert.' };
    const isoler = optionsBim16(input, 'voir-maquette', demande).isoler === true;
    return {
      status: 'ok', source: SOURCE_BIM,
      message: `Maquette BIM ouverte dans l’Espace 3D, lot(s) ${lots.join(', ')} en surbrillance avec leur montant${isoler ? ', les autres lots masqués' : ''} (affiché par la carte, ne cite aucun montant). Coût : ${PHRASE_COUT_BIM}. Si aucune maquette IFC n’a encore été produite, la carte propose de la produire. Réponds en UNE phrase.`,
      data: { carte: 'bim-maquette', bim: { action: 'voir-maquette', lots, ...(isoler ? { isoler: true } : {}) }, libelle: 'Voir les lots sur la maquette', emis_le: (env.maintenant ?? Date.now)() },
    };
  }
  const prixCsv = typeof input.prix_csv === 'string' ? input.prix_csv : null;
  const c = commandeBim(action, {
    departement: typeof input.departement === 'string' || typeof input.departement === 'number' ? String(input.departement) : null,
    aleasPct: (input.aleas_pct ?? null) as number | null,
    tvaPct: (input.tva_pct ?? null) as number | null,
  }, prixCsv, optionsBim16(input, action as ActionBim, demande));
  if (!c.ok) return { status: 'error', source: SOURCE_BIM, message: `Commande refusée : ${(c as { erreur: string }).erreur}. Rien n’a été envoyé au Studio ; dis-le en une phrase et propose la correction.` };
  const cmd = c.valeur;
  return {
    status: 'ok', source: SOURCE_BIM,
    message: `${cmd.libelle} demandé au Studio. Ne cite AUCUN montant : la carte sous ta réponse donne le résultat. ${SUITE[cmd.action]} Coût : ${PHRASE_COUT_BIM}. Réponds en UNE ou DEUX phrases. Si le Studio n'est pas ouvert : « ${PHRASE_EN_ATTENTE} »`,
    data: {
      carte: 'commande-studio', commande: { id: cmd.id, params: cmd.params }, phrase: null, libelle: cmd.libelle,
      bim: { action: cmd.action },
      emis_le: (env.maintenant ?? Date.now)(),
    },
  };
}
