// supabase/functions/_shared/registre/mcp.ts
// T1.4 — extension aux outils MCP tiers (ARCHITECTURE_CIBLE § 4.4). Le contrat du registre est un sur-ensemble du
// format d'outil MCP (`name`, `description`, `inputSchema`, `outputSchema`, `annotations`).
//   · versOutilMcp : expose un outil du registre à un client MCP (lecture seule au début : à filtrer par l'appelant) ;
//   · depuisOutilMcp : importe l'outil d'un serveur MCP tiers. Ce que le registre ne SAIT pas d'un tiers reste `inconnu`,
//     et toute action non déclarée en lecture seule passe par la confirmation du registre (§ 25 : actions externes).
import {
  COUT_INCONNU, DUREE_INCONNUE, RETRY_AUCUN, schemaSortieDe,
  type DefinitionOutil, type JSONSchema, type Risque,
} from './contrat.ts';

export interface OutilMcp {
  name: string;
  title?: string;
  description?: string;
  inputSchema: JSONSchema;
  outputSchema?: JSONSchema;
  annotations?: { readOnlyHint?: boolean; destructiveHint?: boolean; idempotentHint?: boolean; openWorldHint?: boolean; title?: string };
}

export function versOutilMcp(d: DefinitionOutil): OutilMcp {
  return {
    name: d.id,
    description: d.description,
    inputSchema: d.schemaEntree,
    outputSchema: d.schemaSortie,
    annotations: {
      readOnlyHint: d.effet === 'lecture',
      destructiveHint: d.effet === 'destruction',
      idempotentHint: d.idempotence !== 'non-idempotent',
      openWorldHint: d.executant === 'mcp' || (d.dependances.services?.length ?? 0) > 0,
    },
  };
}

export function depuisOutilMcp(o: OutilMcp, serveur: string): DefinitionOutil {
  const a = o.annotations ?? {};
  const lecture = a.readOnlyHint === true;
  const risque: Risque = a.destructiveHint ? 'eleve' : lecture ? 'faible' : 'moyen';
  return {
    id: `mcp:${serveur}:${o.name}`,
    version: '0.0.0-tiers',
    description: o.description ?? o.title ?? o.name,
    schemaEntree: o.inputSchema,
    schemaSortie: o.outputSchema ?? schemaSortieDe(null),
    modes: ['quick', 'advanced', 'report'],
    visibleDuModele: false,           // un outil tiers n'est montré au modèle qu'après revue (golden test)
    origine: 'mcp',
    famille: `mcp/${serveur}`,
    executant: 'mcp',
    effet: a.destructiveHint ? 'destruction' : lecture ? 'lecture' : 'modification',
    permissions: { portee: 'utilisateur', sessionRequise: true },
    preconditions: [],
    dependances: { lit: [], ecrit: [], services: [serveur] },
    cout: COUT_INCONNU,
    duree: DUREE_INCONNUE,
    risque,
    confirmation: lecture ? 'jamais' : 'registre',
    validationEntree: 'bloquante',
    retry: RETRY_AUCUN,
    journalisation: 'sans-entrees-sensibles',
    idempotence: 'non-idempotent',     // annotation d'un tiers : déclarative, non vérifiée
    schemaDonnees: null,
    note: 'outil tiers : annotations déclaratives non vérifiées',
  };
}
