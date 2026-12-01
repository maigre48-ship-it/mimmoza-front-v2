// supabase/functions/_shared/registre/catalogue-studio.ts
// T1.4 — les 175 commandes du catalogue Studio (catalogueCommandesStudio.json, copie identique des deux dépôts) au
// format du registre. Importées TELLES QUELLES (ARCHITECTURE_CIBLE § 4.2) : `params`, `effets`, `prerequis`,
// `confirmation`, `cout` du catalogue. `visibleDuModele: false` : le modèle continue de les atteindre par les trois
// méta-outils BIM-17 (studio_catalogue, studio_commande, studio_attendre), jamais comme 175 outils de plus (§ 4.3).
// `executant: 'studio-onglet'` aujourd'hui ; basculé à `'moteur'` commande par commande (T1.5).
import {
  IDEMPOTENCE_LECTURE, RETRY_AUCUN, schemaSortieDe,
  type DefinitionOutil, type Effet, type Risque,
} from './contrat.ts';

export interface CommandeCatalogue {
  id: string; libelle: string; description: string; etape: string;
  params: { type: 'object'; properties?: Record<string, unknown>; required?: string[] };
  effets: { nature: Effet; annulable: boolean }; prerequis: string[];
  confirmation: boolean; motifConfirmation: string | null; cout: { jetons: number; detail: string };
  chat: boolean;
}
export interface Catalogue { format: string; version: number; empreinte: string; nombre: number; commandes: CommandeCatalogue[] }

export const PREFIXE_STUDIO = 'studio:';

/** Risque d'une commande : destruction → élevé ; accord demandé par le catalogue ou production → moyen ; sinon faible. */
export function risqueCommande(c: Pick<CommandeCatalogue, 'effets' | 'confirmation'>): Risque {
  if (c.effets.nature === 'destruction') return 'eleve';
  if (c.confirmation || c.effets.nature === 'production') return 'moyen';
  return 'faible';
}

const GPU = /unreal|blender|cycles|rendu/i;

export function definitionsCatalogue(cat: Catalogue): DefinitionOutil[] {
  return cat.commandes.map((c) => ({
    id: `${PREFIXE_STUDIO}${c.id}`,
    version: `catalogue-${cat.version}+${cat.empreinte}`,
    description: c.description,
    schemaEntree: c.params,
    schemaSortie: schemaSortieDe(null),
    modes: ['quick', 'advanced', 'report'],
    visibleDuModele: false,
    origine: 'catalogue-studio',
    famille: `studio/${c.etape}`,
    executant: 'studio-onglet',
    effet: c.effets.nature,
    permissions: { portee: 'projet', sessionRequise: true },
    preconditions: c.prerequis.map((p) => ({ sujet: p, etat: 'present', verifieeParRegistre: false, note: 'prérequis du catalogue, vérifié par le Studio' })),
    dependances: { lit: [], ecrit: [] },
    cout: {
      jetonsMimmoza: c.cout.jetons, eurFournisseur: 'inconnu',
      gpu: GPU.test(c.cout.detail) ? true : 'inconnu',
      source: `catalogue Studio : ${c.cout.detail}`,
    },
    duree: { typiqueS: 'inconnu', maxS: 'inconnu', source: 'catalogue : durée seulement en texte (cout.detail)' },
    risque: risqueCommande(c),
    confirmation: c.confirmation || c.effets.nature === 'destruction' ? 'outil-deux-temps' : 'jamais',
    validationEntree: 'bloquante',
    retry: RETRY_AUCUN,
    journalisation: 'complete',
    idempotence: c.effets.nature === 'lecture' ? IDEMPOTENCE_LECTURE : 'non-idempotent',
    schemaDonnees: null,
    note: [c.libelle, c.motifConfirmation, c.effets.annulable ? 'annulable' : 'non annulable', c.chat ? 'pont du chat' : null].filter(Boolean).join(' ; '),
  }));
}
