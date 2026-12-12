// supabase/functions/copilot-chat/agent/mission-m08.ts
// =============================================================================
// MISSION-EXECUTANTS-1 — exécutant de M08 « Plans d'architecte » dans la mission à la carte.
// -----------------------------------------------------------------------------
// INTERRUPTEUR : COPILOT_MISSION_M08=actif (ÉTEINT par défaut : exécutant non branché, rien ne change).
// M08 ne lance AUCUN calcul : il livre les planches (PDF, DXF) que le travail `dossier-projet` de M07 a déjà déposées
// dans le seau `bim-livrables` (_shared/mission-file/livrablesMoteur.ts). Sans planche déclarée par le moteur : panne
// AVANT tout affichage → M08 remboursé. Aucune conformité n'est déclarée : plans de principe, à valider par un architecte.
// =============================================================================

import { MENTION_PROFESSIONNEL } from '../../_shared/billing/catalogue.ts';
import type { Bloc, DocumentProjet } from '../../_shared/conversation/blocs.ts';
import { PanneModule, type Executeur, type ResultatModule } from '../../_shared/mission-carte/execution.ts';
import { FORMAT_DOCUMENT, SEAU_LIVRABLES, artefactFichier, livrablesMoteurDeM07, taille } from '../../_shared/mission-file/livrablesMoteur.ts';

export { INTERRUPTEUR_MISSION_M08 } from '../../_shared/mission-file/livrablesMoteur.ts';

const TITRE = { pdf: 'Planches (PDF)', dxf: 'Plans (DXF)' } as const;

/** Exécutant de M08 (pur : lit le résultat livré de M07). */
export const executeurM08: Executeur = async (c) => {
  const l = livrablesMoteurDeM07(c, 'M08');
  const docs = (l.plans?.fichiers ?? []).filter((f) => f.nature === 'pdf' || f.nature === 'dxf');
  if (!l.plans || !docs.length) throw new PanneModule('M08 : le service moteur n’a déposé aucune planche (PDF ou DXF) pour cette maquette');
  const id = (n: number, nature: string) => `moteur:${l.travail_id}:${nature}:${n}`;
  const documents: DocumentProjet[] = docs.map((f, n) => ({
    id: id(n + 1, f.nature), titre: `${TITRE[f.nature as 'pdf' | 'dxf']} — ${f.nom}`.slice(0, 120), format: FORMAT_DOCUMENT[f.nature as 'pdf' | 'dxf'], statut: 'pret',
    media: { seau: SEAU_LIVRABLES, chemin: f.chemin }, tailleOctets: f.octets, versionSource: l.version_id,
  }));
  const svg = l.plans.fichiers.find((f) => f.nature === 'svg');
  const nPdf = docs.filter((f) => f.nature === 'pdf').length, nDxf = docs.length - nPdf;
  const md = [
    '### Plans d’architecte (planches du service moteur)',
    `Planches tirées de la maquette produite par M07 (travail du moteur ${l.travail_id.slice(0, 8)})${l.plans.planches !== null ? ` : ${l.plans.planches} planche(s) déclarée(s) par le moteur` : ''}.`,
    `\n**Fichiers** : ${[nPdf ? `${nPdf} PDF` : '', nDxf ? `${nDxf} DXF` : ''].filter(Boolean).join(', ')}.`,
    ...docs.map((f) => `- ${f.nom} (${FORMAT_DOCUMENT[f.nature as 'pdf' | 'dxf']}, ${taille(f.octets)})`),
    l.plans.avertissements.length ? `\n**Avertissements du moteur**\n${l.plans.avertissements.map((a) => `- ${a}`).join('\n')}` : '',
    svg ? '' : '\nAperçu à l’écran non produit par le service moteur (image indisponible hors navigateur) : ouvrez le PDF.',
    `\nPlans de principe générés automatiquement à partir du programme et du gabarit : ni plans d’exécution, ni pièces de permis ; l’accessibilité et les règles d’urbanisme n’y sont pas vérifiées. _${MENTION_PROFESSIONNEL}_`,
  ].filter(Boolean).join('\n');
  const blocs: Bloc[] = [
    { type: 'texte', markdown: md.slice(0, 12_000), resume: `Plans d’architecte : ${docs.length} fichier(s) du service moteur (${[nPdf ? 'PDF' : '', nDxf ? 'DXF' : ''].filter(Boolean).join(', ')}).` },
    { type: 'liste_documents', titre: 'Plans d’architecte — fichiers', documents },
    ...(svg ? [{ type: 'apercu_plan', livrableId: `moteur:${l.travail_id}:plans`, titre: 'Planche (aperçu)', media: { seau: SEAU_LIVRABLES, chemin: svg.chemin }, versionSource: l.version_id } as Bloc] : []),
  ];
  return {
    blocs, artefacts: docs.map(artefactFichier),
    donnees: { plans: { travail_id: l.travail_id, planches: l.plans.planches, fichiers: docs.map((f) => ({ format: FORMAT_DOCUMENT[f.nature as 'pdf' | 'dxf'], chemin: f.chemin, octets: f.octets })) } },
  } satisfies ResultatModule;
};
