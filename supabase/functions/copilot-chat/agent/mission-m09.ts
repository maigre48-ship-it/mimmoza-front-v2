// supabase/functions/copilot-chat/agent/mission-m09.ts
// =============================================================================
// MISSION-EXECUTANTS-1 — exécutant de M09 « Maquette BIM (IFC) » dans la mission à la carte.
// -----------------------------------------------------------------------------
// INTERRUPTEUR : COPILOT_MISSION_M09=actif (ÉTEINT par défaut : exécutant non branché, rien ne change).
// M09 ne lance AUCUN calcul : il livre le fichier IFC que le travail `dossier-projet` de M07 a déjà déposé dans le seau
// `bim-livrables` (_shared/mission-file/livrablesMoteur.ts). Pannes AVANT tout affichage (→ M09 remboursé) : aucun IFC
// déclaré par le moteur ; IFC que le moteur déclare lui-même NON valide (un fichier que son producteur refuse n'est pas
// vendu). Les contrôles du moteur sont dits tels quels ; ils ne valent pas validation par un BIM manager.
// =============================================================================

import { MENTION_PROFESSIONNEL } from '../../_shared/billing/catalogue.ts';
import type { Bloc } from '../../_shared/conversation/blocs.ts';
import { PanneModule, type Executeur, type ResultatModule } from '../../_shared/mission-carte/execution.ts';
import { SEAU_LIVRABLES, artefactFichier, fr0, livrablesMoteurDeM07, taille } from '../../_shared/mission-file/livrablesMoteur.ts';

export { INTERRUPTEUR_MISSION_M09 } from '../../_shared/mission-file/livrablesMoteur.ts';

/** Exécutant de M09 (pur : lit le résultat livré de M07). */
export const executeurM09: Executeur = async (c) => {
  const l = livrablesMoteurDeM07(c, 'M09');
  if (!l.ifc) throw new PanneModule('M09 : le service moteur n’a déposé aucun fichier IFC pour cette maquette');
  const { fichier: f, entites, valide, controles_en_echec: echecs } = l.ifc;
  if (valide === false) throw new PanneModule(`M09 : le fichier IFC produit n’a pas passé les contrôles du service moteur${echecs.length ? ` (${echecs.slice(0, 3).join(' ; ')})` : ''}`.slice(0, 400));
  const controle = valide === true
    ? 'Contrôles de structure du fichier passés côté service moteur.'
    : 'Contrôles de structure du fichier : résultat non transmis par le service moteur (fichier non vérifié).';
  const md = [
    '### Maquette BIM (IFC)',
    `Fichier IFC 4 exporté de la maquette produite par M07 (travail du moteur ${l.travail_id.slice(0, 8)}).`,
    `\n- Fichier : ${f.nom} (${taille(f.octets)})`,
    entites !== null ? `- Entités IFC : ${fr0(entites)}` : '- Nombre d’entités : non transmis par le moteur',
    `- ${controle}`,
    echecs.length ? `\n**Contrôles signalés par le moteur**\n${echecs.map((e) => `- ${e}`).join('\n')}` : '',
    `\nMaquette de principe au niveau du gabarit et du programme : ce n’est pas une maquette d’exécution, et ces contrôles ne remplacent pas la relecture d’un BIM manager ou d’un architecte. _${MENTION_PROFESSIONNEL}_`,
  ].filter(Boolean).join('\n');
  const blocs: Bloc[] = [
    { type: 'texte', markdown: md.slice(0, 12_000), resume: `Maquette BIM : fichier IFC du service moteur (${taille(f.octets)}${entites !== null ? `, ${fr0(entites)} entités` : ''}).` },
    { type: 'liste_documents', titre: 'Maquette BIM — fichier', documents: [{ id: `moteur:${l.travail_id}:ifc:1`, titre: `Maquette BIM (IFC 4) — ${f.nom}`.slice(0, 120), format: 'IFC', statut: 'pret', media: { seau: SEAU_LIVRABLES, chemin: f.chemin }, tailleOctets: f.octets, versionSource: l.version_id }] },
    { type: 'apercu_bim', livrableId: `moteur:${l.travail_id}:ifc`, titre: 'Maquette BIM (IFC 4)', ifc: { seau: SEAU_LIVRABLES, chemin: f.chemin }, apercu: null, versionSource: l.version_id },
  ];
  return {
    blocs, artefacts: [artefactFichier(f)],
    donnees: { ifc: { travail_id: l.travail_id, chemin: f.chemin, octets: f.octets, entites, valide } },
  } satisfies ResultatModule;
};
