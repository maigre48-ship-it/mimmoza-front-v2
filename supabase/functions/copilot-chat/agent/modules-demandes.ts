// supabase/functions/copilot-chat/agent/modules-demandes.ts
// =============================================================================
// MISSION-ECARTS-1 (point 1) — modules de la mission à la carte NOMMÉS par l'utilisateur dans son message (logique pure).
//
// Constat de production (18/12/2026, 10:41 UTC, Ascain AI0001 + AI0002) : « Je veux l'identification foncière, la lecture du
// plan, l'urbanisme, les risques, l'étude de marché, la faisabilité, la maquette 3D, les plans de principe cotés, le
// chiffrage par corps d'état, la DPGF, le bilan promoteur, le dossier banque et la brochure. » → le configurateur ne
// cochait que le pack Faisabilité + dossier banque + brochure (8 modules, 1 190 jetons) ; le modèle invitait à cocher à la
// main « M07, M08, M09, M10, M14 et vues souhaitées » (codes faux, images non demandées). Après cochage manuel, la
// validation partait à 14 modules / 11 830 jetons, dont 6 images (7 390) et un film (1 490) jamais demandés.
//
// Correctif déterministe : le serveur lit le message REÇU (jamais un paramètre du modèle) ; quand l'utilisateur nomme au
// moins deux modules, l'opération « proposer » coche EXACTEMENT ces modules (avec leurs prérequis obligatoires). Les
// visuels (perspectives, film, visite) ne sont cochés que s'ils sont nommés. Un refus (« sans film », « pas d'images »)
// l'emporte. Un seul module nommé, ou aucun : sélection d'avant (pack par défaut, documents), à l'identique.
// =============================================================================

import type { CodeModule, GrilleMission } from '../../_shared/billing/catalogue.ts';
import type { ModuleImpossible } from '../../_shared/conversation/blocs.ts';
import { basculerModule } from '../../_shared/mission-carte/configurateur.ts';
import { normaliser } from './intention-mission.ts';

/** Modules « visuels » : jamais cochés d'office, seulement s'ils sont nommés. */
export const CODES_VISUELS: readonly string[] = ['M14', 'M15', 'M16'];

/** Repères de chaque module, sur le texte normalisé (minuscules, sans accents, apostrophe droite). */
const REPERES: readonly (readonly [CodeModule, RegExp])[] = [
  ['M01', /\bidentification(?: fonciere)?\b|\bcadastre\b/],
  ['M02', /\blecture (?:du |des |de mon |de mes )?plans?\b|\bplans? deposes?\b/],
  ['M03', /\burbanisme\b|\bplu\b/],
  ['M04', /\brisques?\b/],
  ['M05', /\betudes? de marche\b|\banalyse de marche\b/],
  ['M06', /\bfaisabilite\b|\bprogrammation\b/],
  ['M07', /\bmaquettes? 3d\b|\bvolumetrie\b|\bmaquettes?\b(?! bim)/],
  ['M08', /\bplans? de principe\b|\bplans? d'architecte\b|\bplans? cotes\b/],
  ['M09', /\bmaquettes? bim\b|\bifc\b/],
  ['M10', /\bpmr\b/],
  ['M11', /\bstructure\b|\bpredimensionnement\b/],
  ['M12a', /\bchiffrage\b/],
  ['M12b', /\bdpgf\b/],
  ['M13', /\bbilan(?: promoteur)?\b/],
  ['M13b', /\btresorerie\b|\btri\b/],
  ['M14', /\bperspectives?\b|\bimages?\b|\bvisuels?\b|\brendus? photo/],
  ['M15', /\bfilms?\b|\bvideos?\b/],
  ['M16', /\bvisites? virtuelles?\b|\b360\b/],
  ['M17', /\bdossiers? (?:de |pour (?:la |une |ma |le |mon )?)?(?:banque|bancaire|financement|pret|credit)s?\b/],
  ['M18', /\bbrochures?\b|\bplaquettes? commerciales?\b/],
  ['M19', /\bpieces? (?:preparatoires? )?(?:au |du |de )?permis\b|\bdossier de permis\b/],
];
/** Refus juste avant le repère (« sans film », « pas de perspective », « hors images »). */
const RE_REFUS_AVANT = /(?:\bsans|\bpas (?:de |d'|besoin d(?:e |'))|\bhors|\bni)\s*(?:(?:la|le|les|l'|un|une|des|du|de)\s*)?$/;
/** Une demande de mission à la carte (sinon : rien n'est lu, sélection d'avant). */
const RE_DEMANDE = /\bje (?:veux|voudrais|souhaite)\b|\bj'aimerais\b|\bil me faut\b|\bavec\b|\bmission\b|\bcomprenant\b|\binclu(?:s|ant|re)\b/;

/** Nombre minimal de modules nommés pour que la sélection suive le message (un seul : sélection d'avant). */
export const MIN_MODULES_NOMMES = 2;

/**
 * Modules nommés dans le message, dans l'ordre du repérage (sans doublon). [] si le message n'est pas une demande, s'il est
 * une validation de composant, ou s'il nomme moins de MIN_MODULES_NOMMES modules. Pur.
 */
export function modulesNommesDansMessage(message: unknown): CodeModule[] {
  if (typeof message !== 'string' || message.includes('```mimmoza-')) return [];
  const t = normaliser(message);
  // Un pack nommé (« pack Faisabilité et la brochure ») garde la sélection d'avant : le pack reste la base du devis.
  if (t.length < 8 || !RE_DEMANDE.test(t) || /\bpacks?\b/.test(t)) return [];
  const codes: CodeModule[] = [];
  for (const [code, re] of REPERES) {
    const g = new RegExp(re.source, 'g');
    let m: RegExpExecArray | null;
    let retenu = false;
    while ((m = g.exec(t)) !== null) {
      if (!RE_REFUS_AVANT.test(t.slice(Math.max(0, m.index - 30), m.index))) { retenu = true; break; }
    }
    if (retenu) codes.push(code);
  }
  return codes.length >= MIN_MODULES_NOMMES ? codes : [];
}

/** Note pour le modèle (sortie de l'outil) : modules cochés d'après le message, refus, visuels non demandés. */
export function noteModulesNommes(p: { nommes: readonly string[]; libelle: (c: string) => string; refus: readonly string[]; visuelsNonDemandes: boolean }): string {
  return `Modules cochés par le serveur d'après le message de l'utilisateur, avec leurs prérequis : ${p.nommes.map(p.libelle).join(', ')}. ` +
    (p.refus.length ? `Non cochables ici : ${p.refus.join(' ')} Dis-le en une phrase. ` : '') +
    (p.visuelsNonDemandes ? 'Les visuels (perspectives, film, visite) ne sont PAS cochés : l’utilisateur ne les a pas demandés ; ne l’invite pas à les ajouter. ' : '') +
    'Cite les modules par leur libellé, jamais par un code ; le total affiché par le configurateur est exactement celui que « Valider la mission » réservera. ';
}

/**
 * Sélection de départ du configurateur pour des modules nommés : chacun coché avec ses prérequis OBLIGATOIRES, dans la
 * grille et avec les « impossibles ici » du devis (`contexteDe`, appelé une fois avec les codes nommés). Un module non
 * cochable n'est pas ajouté : sa raison va dans `refus`. null sans module nommé ou si rien n'est cochable. Pur.
 */
export function selectionNommee(
  codes: readonly CodeModule[],
  contexteDe: (codes: readonly string[]) => { impossibles: readonly ModuleImpossible[]; grille?: GrilleMission },
): { selection: string[]; nommes: CodeModule[]; refus: string[] } | null {
  if (!codes.length) return null;
  const { impossibles, grille } = contexteDe(codes);
  let selection: string[] = [];
  const refus: string[] = [];
  const nommes: CodeModule[] = [];
  for (const code of codes) {
    const b = basculerModule(selection, code, true, impossibles, grille);
    if (b.refus) refus.push(b.refus);
    else { selection = b.selection; nommes.push(code); }
  }
  return selection.length ? { selection, nommes, refus } : null;
}
