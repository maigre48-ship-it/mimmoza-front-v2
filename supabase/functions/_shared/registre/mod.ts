// supabase/functions/_shared/registre/mod.ts
// T1.4 — construction du registre : outils de copilot-chat (ToolDef + META_COPILOT) et commandes du catalogue Studio.
// Le ToolDef fournit ce que voit le modèle (description, input_schema, modes) ; le registre n'y touche pas.
import { COUT_INCONNU, DUREE_INCONNUE, RETRY_AUCUN, schemaSortieDe, VERSION_CONTRAT_REGISTRE, type DefinitionOutil, type MetaOutil } from './contrat.ts';
import { META_COPILOT, META_INTERRUPTEURS } from './meta-copilot.ts';
import { definitionsCatalogue, PREFIXE_STUDIO, risqueCommande, type Catalogue } from './catalogue-studio.ts';
import { Registre, type OptionsRegistre } from './executer.ts';

export * from './contrat.ts';
export { Registre } from './executer.ts';
export { validerEntree } from './validation.ts';
export { versOutilMcp, depuisOutilMcp } from './mcp.ts';

/**
 * Version du REGISTRE (métadonnées). Toute modification de META_COPILOT ou du contrat l'incrémente ; l'instantané
 * `registre.json` (test registre.test.ts) rend chaque changement visible dans le diff git.
 */
// ORCH (01/12) : meta-2 = projet_choisir, projet_bilan (T1.7) et lectures du Project Core par projet_etat.
// Intégration MPP 2 (01/12) : meta-3 = analyser_plan (import de plans, Edge import-plans-v1).
// ORCH-3 (02/12) : meta-4 = calculer_capacite (capacité réglementaire calculée par le code).
// INTÉGRATION 14 (07/12) : meta-5 = calculer_bilan_marchand (bilan marchand de biens, moteur _shared/finance/marchand).
export const VERSION_REGISTRE = `${VERSION_CONTRAT_REGISTRE}+meta-5`;

export interface ToolDefLike {
  name: string;
  description: string;
  input_schema: { type: 'object'; properties?: Record<string, unknown>; required?: string[] };
  available_in_modes: Array<'quick' | 'advanced' | 'report'>;
}

/** Métadonnées prudentes pour un outil sans entrée (signalé : ne doit pas arriver, le test de complétude l'empêche). */
const META_PAR_DEFAUT: MetaOutil = {
  famille: 'non-classe', executant: 'edge', effet: 'modification', permissions: { portee: 'utilisateur', sessionRequise: false },
  preconditions: [], dependances: { lit: [], ecrit: [] }, cout: COUT_INCONNU, duree: DUREE_INCONNUE, risque: 'moyen',
  confirmation: 'jamais', validationEntree: 'signalee', retry: RETRY_AUCUN, journalisation: 'sans-entrees-sensibles',
  idempotence: 'non-idempotent', schemaDonnees: null, note: 'métadonnées absentes de META_COPILOT',
};

export function definitionsCopilot(outils: readonly ToolDefLike[], catalogue: Catalogue | null): DefinitionOutil[] {
  const parId = new Map((catalogue?.commandes ?? []).map((c) => [c.id, c] as const));
  return outils.map((t) => {
    // CONFIG-1 : un outil posé derrière un interrupteur n'existe dans TOOLS que si l'interrupteur est allumé.
    const meta = META_COPILOT[t.name] ?? META_INTERRUPTEURS[t.name];
    if (!meta) console.error(`[registre] outil « ${t.name} » sans métadonnées : valeurs prudentes appliquées`);
    const m = meta ?? META_PAR_DEFAUT;
    const def: DefinitionOutil = {
      ...m,
      id: t.name,
      version: META_INTERRUPTEURS[t.name] ? `${VERSION_REGISTRE}+${t.name}` : VERSION_REGISTRE,
      description: t.description,
      schemaEntree: t.input_schema,
      schemaSortie: schemaSortieDe(m.schemaDonnees),
      modes: [...t.available_in_modes],
      visibleDuModele: true,
      origine: 'copilot-chat',
    };
    // BIM-17 : le risque de studio_commande est celui de la commande demandée.
    if (t.name === 'studio_commande') {
      def.risqueDe = (e) => {
        const c = typeof e.commande === 'string' ? parId.get(e.commande) : undefined;
        return c ? risqueCommande(c) : 'moyen';
      };
    }
    return def;
  });
}

export function construireRegistre(p: { outils: readonly ToolDefLike[]; catalogue: Catalogue | null; options?: OptionsRegistre }): Registre {
  const defs = [...definitionsCopilot(p.outils, p.catalogue), ...(p.catalogue ? definitionsCatalogue(p.catalogue) : [])];
  // CONFIG-1 : outils d'interrupteur allumés → version suffixée (« meta-3+mission_carte ») ; éteints → version inchangée.
  const allumes = p.outils.map((t) => t.name).filter((n) => META_INTERRUPTEURS[n]).sort();
  return new Registre(defs, allumes.length ? `${VERSION_REGISTRE}+${allumes.join('+')}` : VERSION_REGISTRE, p.options);
}

/** Instantané sérialisable (documentation, contrôle, diff git) : sans fonctions, sans descriptions longues. */
export function exporterRegistre(r: Registre): Record<string, unknown> {
  return {
    format: 'mimmoza-registre-outils',
    version: r.version,
    nombre: r.taille,
    outils: r.liste().map((d) => ({
      id: d.id, origine: d.origine, visibleDuModele: d.visibleDuModele, alias: d.alias ?? [], famille: d.famille,
      executant: d.executant, effet: d.effet, risque: d.risque, risqueVariable: Boolean(d.risqueDe), confirmation: d.confirmation,
      permissions: d.permissions, preconditions: d.preconditions.map((x) => x.sujet), dependances: d.dependances,
      cout: d.cout, duree: d.duree, validationEntree: d.validationEntree, retry: d.retry, journalisation: d.journalisation,
      idempotence: d.idempotence, modes: d.modes, schemaSortieDetaille: d.schemaDonnees !== null,
    })),
  };
}

export { PREFIXE_STUDIO };
