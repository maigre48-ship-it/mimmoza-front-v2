// supabase/functions/copilot-chat/agent/mission-carte-reels.ts
// =============================================================================
// MISSION-CARTE-2 — Exécutants RÉELS des modules disponibles de la mission à la carte, branchés sur les moteurs
// EXISTANTS (aucun nouveau calcul métier, aucune donnée inventée) :
//   M01 Identification foncière  → get_parcelle_depuis_adresse (BAN + API Carto cadastre) ; PARCOURS-MISSION-1 : ou,
//                                  pour une référence cadastrale, API Carto cadastre directement (parcelle-cadastrale.ts)
//   M03 Urbanisme et PLU         → synthese_urbanisme (URBA-1/2/3, bloc « contraintes réglementaires », jamais « conforme »)
//   M04 Risques                  → get_risks_georisques (Géorisques, point cadastral vérifié)
//   M05 Étude de marché          → get_dvf_comparables (étude DVF MARCHE-1/2, bloc « étude de marché »)
//   M06 Programme et faisabilité → enveloppe constructible de M03 (calcul du code) + passage SDP → SHAB → logements
//                                  du moteur unique (entreesDepuisProgramme, ratios documentés [H])
//   M13 Bilan promoteur          → moteur unique (_shared/finance/bilan) : bilan À REBOURS, charge foncière admissible à
//                                  la marge cible (chargeFonciereMaximale), prix du NEUF de M05 (jamais l'ancien)
// Règle commune : un module qui ne peut rien produire de vrai lève une PanneModule AVANT de montrer quoi que ce soit
// (il est alors remboursé, ses dépendants retirés et remboursés) ; un module livré porte toujours ses sources.
// L'outil appelé passe par executeTool (registre, coûts, identité vérifiée) : ce module ne fait aucun appel réseau lui-même.
//
// Point d'extension (dossier banque M17, brochure M18 — branches dossier-banque-1 / brochure-2) : `extensions`, voir
// EXTENSIONS_ATTENDUES et le journal MISSION-CARTE-2 § 6.
// MISSION-CARTE-3 : M17 et M18 ont leurs exécutants (agent/mission-carte-documents.ts), JAMAIS appelés tant que la grille
// active les déclare « bientôt » (le devis les écarte) ; une extension fournie pour eux garde la priorité.
// =============================================================================

import { valeurInterrupteur } from '../../_shared/config/interrupteurs.ts';
import { MENTION_PROFESSIONNEL, moduleMission, type CodeModule } from '../../_shared/billing/catalogue.ts';
import type { Bloc, BlocEtudeMarche, BlocSyntheseFinanciere, Chiffre, ModuleImpossible } from '../../_shared/conversation/blocs.ts';
import { logementsSociauxExiges } from './capacite.ts';
import { PanneModule, type ContexteExecution, type Executeur, type Executeurs, type ResultatModule } from '../../_shared/mission-carte/execution.ts';
import { calculerBilanUnique } from '../../_shared/finance/bilan/moteur.ts';
import { chargeFonciereMaximale } from '../../_shared/finance/bilan/inversion.ts';
import { arrondirBilan, bilanProgramme, enEuros, entreesDepuisProgramme, estIleDeFrance, type EntreesProgramme } from '../../_shared/finance/bilan/programme.ts';
import { logementsUniqueActif, nombreLogementsUnique, traceLogements } from '../../_shared/programme/nombreLogements.ts';
import { composantsDeSortie } from './reponse-blocs.ts';
import { PortFacturationSupabase, lireSoldeJetons, type ClientMissionCarte } from '../../_shared/mission-carte/port-supabase.ts';
import type { DependancesMissionCarte } from './mission-carte.ts';
import { MODULES_DOCUMENTS, executeursDocuments, libelleRetenu, mentionSociauxNonComptes, programmeRetenuDeM06 } from './mission-carte-documents.ts';
// MISSION-EXECUTANTS-1 (interrupteurs COPILOT_MISSION_M08 / _M09 / _M12, éteints par défaut) : livrables du service moteur.
import { MODULES_LIVRABLES_MOTEUR, livrableMoteurActif, raisonLivrableImpossible } from '../../_shared/mission-file/livrablesMoteur.ts';
import { executeurM08 } from './mission-m08.ts';
import { executeurM09 } from './mission-m09.ts';
// M09-M11-BIM-1 (interrupteurs COPILOT_MISSION_M09_IFC / _M11_STRUCTURE, éteints : {}) : IFC et structure de la maquette proposée.
import { executeursBimMaquette, m11StructureActif } from './mission-bim-maquette.ts';
import { avecEffetBilan, executeurM12a, executeurM12b, executeursM12AvecBilan } from './mission-m12.ts';
import { chiffrageAuBareme, executeursPlansMaquette, plansMaquetteActive, type OptionsPlansMaquette } from './mission-plans-maquette.ts';
// CHIFFRAGE-1 (interrupteur COPILOT_MISSION_M13_CHIFFRAGE, éteint par défaut) : le chiffrage par corps d'état alimente le bilan.
import { ajoutsM13, coutDepuisChiffrage, ecartAvecRatio, entreesAvecChiffrage, m13ChiffrageActif } from './mission-m13-chiffrage.ts';
// BANQUE-DECLENCHEMENT-1 phase 2 : prix du neuf « élargir puis demander », terrain déjà bâti.
import {
  SOURCE_BATI, TEXTE_TERRAIN_BATI, brochureSurTerrainBati, ligneBati, lireBatiParcelle, prealableM13, terrainBati, type BatiParcelle, type PrixNeufRetenu,
  // PARCOURS-MISSION-1 (PC-C) : hauteur / niveaux saisis quand le PLU ne les donne pas.
  MENTION_SAISI, prealableM06, type ProgrammeHauteurSaisie,
  // PARCOURS-INTEGRATION-2 : programme tiré d'une hauteur / de niveaux LUS au règlement (chiffres de M03).
  MENTION_LU, type ProgrammeHauteurLue,
  // MISSION-M06-1 (interrupteur COPILOT_MISSION_M06_QUESTION, éteint par défaut) : aucune règle chiffrée lue.
  MENTION_DECLARE, TEXTE_M03_A_COMPLETER, m06QuestionActif, type ProgrammeReglesDeclarees,
  // M06-NIVEAUX-1 : hauteur ou niveaux LUS, emprise non lue → emprise déclarée par l'utilisateur (les deux interrupteurs).
  MENTION_EMPRISE_DECLAREE, type ProgrammeEmpriseDeclaree,
  // MIXITE-SUITE-1 (interrupteur COPILOT_URBA_MIXITE) : prix payé par le bailleur social, demandé par M13.
  CHAMP_PRIX_BAILLEUR, EXEMPLE_PRIX_BAILLEUR, QUESTION_PRIX_BAILLEUR, prixBailleurDesSaisies,
  // MIXITE-SUITE-2 (interrupteur COPILOT_URBA_MIXITE) : « réhabilitation / construction neuve » dans la question du terrain bâti.
  CHAMP_PROJET_BATI, EXEMPLE_PROJET_BATI_MIXITE, QUESTION_PROJET_BATI_MIXITE,
} from './mission-carte-saisie.ts';
import { libelleSeuilSdp, logementsRehabilitation, rehabilitationNonAppliquee, seuilSdpAtteint, seuilSdpDe, trancheRehabilitationDe, type SeuilSdp, type TrancheRehabilitation } from './mixite-suite.ts';
import { SaisieRequise } from '../../_shared/mission-carte/execution.ts';
import { couvertureGeorisques, remboursementCouvertureActif, sommeCouvertures } from '../../_shared/mission-carte/couverture.ts';
// PARCOURS-INTEGRATION-2 (interrupteur COPILOT_URBA_CHIFFRES, éteint par défaut) : chiffres lus et contrôle du programme.
import { urbaChiffresActif } from './urbanisme.ts';
import { blocControleGabarit, chiffresDeDonnees, controlerAvecChiffres, markdownControle } from '../../_shared/urbanisme/raccordementChiffres.ts';
import { HAUTEUR_ETAGE_M } from '../../_shared/urbanisme/hauteurEtage.ts';
// FAISA-URBA-1 (interrupteurs COPILOT_URBA_FICHE_RELECTURE et COPILOT_FAISA_GARDE_EMPRISE, éteints par défaut).
import { ficheRelecture, ID_BLOC_FICHE_DOCUMENT } from '../../_shared/urbanisme/ficheRelecture.ts';
import { gardeEmprise, gardeEmpriseActif } from './faisa-garde-emprise.ts';
import type { Prealable } from '../../_shared/mission-carte/execution.ts';
// TEXTES-CLIENT-1 : libellés montrés au client (aucun chiffre changé) — coupe à la fin d'un mot, sources sans nom de fichier.
import { LEGENDE_H, couper, sourceClient } from '../../_shared/texte/client.ts';
// PARCOURS-MISSION-1 (PC-A) : M01 par référence cadastrale (IDU ou « section AI n° 2 à Ascain »), API Carto cadastre.
import { chercherReseau, inseeDeLaParcelle, lireReferenceCadastrale, resoudreReferenceCadastrale, type Chercher } from '../../_shared/mission-carte/parcelle-cadastrale.ts';
// MULTI-PARCELLES-1 (interrupteur COPILOT_MISSION_MULTI_PARCELLES, éteint par défaut) : mission sur plusieurs parcelles.
import {
  MAX_PARCELLES_UNITE, MENTION_UF, calculerUniteFonciere, lireReferencesCadastrales, markdownUnite, multiParcellesActif, verdictUnite,
  type GeometrieUF, type UniteFonciere,
} from '../../_shared/mission-carte/unite-fonciere.ts';
// MULTI-PARCELLES-2 (même interrupteur) : zonage lu AVANT le devis, risques / prescriptions / servitudes par parcelle.
import {
  KIND_ZONES_PARCELLES, LECTURE_ZONES_PARCELLES, lireReleveContraintes, markdownContraintes, markdownZonageAvantDevis, noteZonageAvantDevis,
  unionRisques, zonageAvantDevis, type ZonageAvantDevis,
} from '../../_shared/mission-carte/unite-lectures.ts';
// MULTI-PARCELLES-UI-2 (même interrupteur) : récapitulatif lisible et choix explicite porté par le configurateur.
import { choixUnite, markdownRecapACorriger, markdownRecapLisible, type ChoixUnite } from '../../_shared/mission-carte/unite-recap-lisible.ts';
// M01-COMMUNE-1 (interrupteur COPILOT_M01_COMMUNE_GARDEE, éteint par défaut) : lecture du terrain élargie et garde de commune.
// CARTE-FONCIER-1 (interrupteur COPILOT_CARTE_PRIX_FONCIER, éteint par défaut) : prix d'acquisition saisi → foncier du bilan M13.
import { avecPrixFoncierPrealable, cartePrixFoncierActif, prixFoncierDuPrealable } from './carte-prix-foncier.ts';
// CARTE-PROGRAMME-1 (interrupteur COPILOT_CARTE_PROGRAMME, éteint par défaut) : nombre de logements souhaité et marge cible.
import {
  SOURCE_MARGE_CIBLE_SAISIE, avecMargeCiblePrealable, avecProgrammeSouhaiteM06, avecProgrammeSouhaitePrealable, avertissementSouhaitNonRetenu,
  carteProgrammeActif, margeCibleDuPrealable,
} from './carte-programme.ts';
// LIVRABLES-UX-1 (COPILOT_MISSION_COHERENCE_1, éteint : exécutants et préalables d'avant) : barème, mixité en tête, bâti, marge.
import {
  LIGNE_BATI_ABSENT_COHERENTE, SUFFIXE_TITRE_MIXITE, avecCoutBaremeM13, avertissementMixiteEnTete, coherence1Active, coutBaremeDuPrealable,
  niveauxDuProgramme, provenanceMargeCible,
} from './mission-coherence-1.ts';
// TOUT-EN-LIGNE-1 : M07 = maquette 3D proposée (interrupteur COPILOT_M07_MAQUETTE, inerte sans COPILOT_MAQUETTE_3D).
import { executeurM07Maquette, m07MaquetteActive } from './mission-m07-maquette.ts';
// CHIFFRAGE-CONTROLE-1 : contrôle du coût des travaux de M13 (interrupteur COPILOT_CHIFFRAGE_CONTROLE, éteint par défaut).
import { alignementM13, chiffrageControleM13Actif, controleCoutM13 } from './chiffrage-controle-m13.ts';
// FIABILITE-M06-M13-1 (interrupteur COPILOT_MISSION_M06_M13_ROBUSTES, éteint par défaut) : cause exacte de la panne de
// M06 et question « hauteur + emprise » quand d'autres règles sont lues mais ni l'une ni l'autre.
import { avecReglesPartiellesM06, causePanneM06, m06M13RobustesActif } from './mission-m06-m13-robustes.ts';
import { avertissementSansM06, markdownSansM06, sansM06De } from './mission-suite-1.ts';
// M17-RESERVE-1 : M17 sous réserve, M13b préparé (interrupteurs éteints : exécutants et préalables d'avant).
import { m13bTresorerieActif, m13DepuisM12aActif, m17SousReserveActif } from '../../_shared/mission-carte/sans-amont.ts';
import { entreesTresorerieDeM13, executeurM13b, prealableM13b } from './mission-m13b.ts';
import { MESSAGE_TRACE_ILLISIBLE, communeDeLAdresse, lireTerrainCadastral, m01CommuneGardeeActif, verifierCommune } from '../../_shared/mission-carte/commune-gardee.ts';
// M10-M19-PERMIS-1 (COPILOT_MISSION_M10_PMR / COPILOT_MISSION_M19_PERMIS, éteints : rien d'ajouté) : contrôle PMR et pièces du permis.
import { MODULES_PERMIS, executeursPermis, raisonPermisImpossible } from './mission-m10-m19.ts';

/** Sortie d'un outil du chat (forme de ToolResult). */
export interface SortieOutilChat { status: string; source?: string; message?: string; data?: Record<string, unknown> }
export type AppelerOutil = (nom: string, input: Record<string, unknown>) => Promise<SortieOutilChat>;

/** Modules disponibles branchés sur un moteur réel. */
export const MODULES_BRANCHES: readonly CodeModule[] = ['M01', 'M03', 'M04', 'M05', 'M06', 'M13'];

/**
 * Modules « bientôt » dont l'exécutant est attendu d'une branche non fusionnée : le branchement se fait par `extensions`
 * (même signature qu'un exécutant), SANS toucher au moteur ; le module reste non cochable tant que la grille ne le
 * déclare pas « disponible » (nouvelle version de grille, voir le journal).
 */
export const EXTENSIONS_ATTENDUES: Readonly<Partial<Record<CodeModule, string>>> = {
  M17: 'dossier-banque-1 (livrables PDF / Word générés dans le navigateur)',
  M18: 'brochure-2 (livrables PDF / Word générés dans le navigateur)',
};

const obj = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' && !Array.isArray(v) ? v as Record<string, unknown> : {});
const nb = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const tx = (v: unknown, max = 200): string | null => (typeof v === 'string' && v.trim() ? v.trim().replace(/\s+/g, ' ').slice(0, max) : null);
const RE_IDU = /^(?:2[AB]\d{3}|\d{5})\d{3}[0-9A-Z]{2}\d{4}$/; // même forme que pointVerifie (index.ts)
const m2 = (n: number) => `${String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ' ')} m²`;
/** Décision n° 18 : espace des milliers dans les surfaces écrites par la synthèse (« 4662 m² » → « 4 662 m² ») ; nombres entiers seulement, rien d'autre ne change. */
export const milliersM2 = (t: string) => t.replace(/(?<![\d.,])\d{4,}(?= m²)/g, (n) => n.replace(/\B(?=(\d{3})+(?!\d))/g, ' '));
const texte = (markdown: string, resume: string): Bloc => ({ type: 'texte', markdown: markdown.slice(0, 19_000), resume: resume.slice(0, 280) });
const echec = (s: SortieOutilChat, defaut: string) => tx(s.message, 400) ?? defaut;

// ── Pré-vol : modules impossibles sur CE serveur (service non branché) ────────

export interface ServicesMission { readonly urbanisme: boolean; readonly risques: boolean; readonly dvf: boolean }

/**
 * Modules qui ne peuvent pas être exécutés ici (service non branché), plus ceux qui en dépendent obligatoirement.
 * Déterministe : le configurateur et la validation calculent le MÊME devis. Seuls les modules disponibles sont listés.
 */
export function modulesImpossiblesServeur(s: ServicesMission, lire?: (k: string) => string | undefined): ModuleImpossible[] {
  const raisons = new Map<CodeModule, string>();
  if (!s.urbanisme) raisons.set('M03', 'synthèse d’urbanisme pas encore ouverte sur le serveur');
  if (!s.risques) raisons.set('M04', 'service Géorisques non branché');
  if (!s.dvf) raisons.set('M05', 'étude de marché DVF non branchée');
  let change = true;
  while (change) {
    change = false;
    for (const code of MODULES_BRANCHES) {
      if (raisons.has(code)) continue;
      const amont = (moduleMission(code)?.dependances ?? []).find((d) => d.sorte === 'obligatoire' && raisons.has(d.code));
      if (amont) { raisons.set(code, `dépend de ${moduleMission(amont.code)?.libelle ?? amont.code}, indisponible`); change = true; }
    }
  }
  // MISSION-CARTE-3 : modules documents, seulement s'ils sont DISPONIBLES dans la grille active (fermés : rien d'ajouté).
  for (const code of MODULES_DOCUMENTS) {
    if (moduleMission(code)?.statutOffre !== 'disponible') continue;
    const amont = (moduleMission(code)?.dependances ?? []).find((d) => d.sorte === 'obligatoire' && raisons.has(d.code));
    if (amont) raisons.set(code, `dépend de ${moduleMission(amont.code)?.libelle ?? amont.code}, indisponible`);
  }
  // MISSION-EXECUTANTS-1 : M08, M09, M12a, M12b, seulement s'ils sont DISPONIBLES dans la grille active (« bientôt »
  // aujourd'hui : rien d'ajouté). Disponibles sans leur interrupteur, sans M07 ou sans le service moteur : « impossible
  // ici » avec la raison (jamais vendus pour rien).
  for (const code of MODULES_LIVRABLES_MOTEUR) {
    if (moduleMission(code)?.statutOffre !== 'disponible') continue;
    const raison = raisonLivrableImpossible(code, lire);
    if (raison) raisons.set(code, raison);
  }
  // M09-M11-BIM-1 : M11, seulement s'il est DISPONIBLE dans la grille active (« bientôt » aujourd'hui : rien d'ajouté) ;
  // ouvert sans son interrupteur (ou sans M09) : « impossible ici », jamais vendu pour rien.
  if (moduleMission('M11')?.statutOffre === 'disponible') {
    if (!m11StructureActif(lire)) raisons.set('M11', 'prédimensionnement de structure pas encore ouvert sur le serveur');
    else if (raisons.has('M09')) raisons.set('M11', `dépend de ${moduleMission('M09')?.libelle ?? 'M09'}, indisponible`);
  }
  // M17-RESERVE-1 : M13b, seulement s'il est DISPONIBLE dans la grille active (« bientôt » aujourd'hui : rien d'ajouté) ;
  // ouvert sans son interrupteur (ou sans M13) : « impossible ici », jamais vendu pour rien.
  if (moduleMission('M13b')?.statutOffre === 'disponible') {
    if (!m13bTresorerieActif(lire)) raisons.set('M13b', 'plan de trésorerie pas encore ouvert sur le serveur');
    else if (raisons.has('M13')) raisons.set('M13b', `dépend de ${moduleMission('M13')?.libelle ?? 'M13'}, indisponible`);
  }
  // M10-M19-PERMIS-1 : M10 / M19, seulement s'ils sont DISPONIBLES dans la grille active (« bientôt » aujourd'hui : rien d'ajouté).
  for (const code of MODULES_PERMIS) {
    if (moduleMission(code)?.statutOffre !== 'disponible') continue;
    const raison = raisonPermisImpossible(code, raisons, lire);
    if (raison) raisons.set(code, raison);
  }
  return [...MODULES_BRANCHES, ...MODULES_DOCUMENTS, ...MODULES_LIVRABLES_MOTEUR, ...(raisons.has('M11') ? ['M11' as const] : []), ...(raisons.has('M13b') ? ['M13b' as const] : []), ...MODULES_PERMIS].filter((c) => raisons.has(c)).map((code) => ({ code, raison: raisons.get(code)! }));
}

// ── Exécutants ────────────────────────────────────────────────────────────────

interface Foncier { idu: string; lat: number | null; lng: number | null; code_insee: string | null; contenance_m2: number | null; commune: string | null; adresse: string }
const foncierDe = (c: ContexteExecution): Foncier => {
  const d = c.livres.get('M01')?.donnees as Foncier | undefined;
  if (!d?.idu) throw new PanneModule('parcelle non identifiée');
  return d;
};
const refParcelle = (f: Foncier) => ({ cadastral_ref: f.idu, parcel_id: f.idu, ...(f.lat !== null && f.lng !== null ? { lat: f.lat, lng: f.lng } : {}), ...(f.code_insee ? { code_insee: f.code_insee } : {}) });

// ── MULTI-PARCELLES-1 : unité foncière (plusieurs références cadastrales dans le texte du terrain) ───────────────

interface ParcelleResolue { idu: string; lat: number | null; lng: number | null; code_insee: string | null; contenance_m2: number | null; commune: string | null; section: string | null; numero: string | null; geometrie: GeometrieUF | null; source: string | null }

/**
 * Résout chaque référence au cadastre (API Carto, contours compris) et calcule l'unité. Une référence non résolue, un
 * doublon de parcelle ou plus de MAX_PARCELLES_UNITE parcelles : échec motivé (rien n'est choisi à la place de l'utilisateur).
 */
export async function resoudreUniteFonciere(texteTerrain: string, chercher: Chercher, o: { readonly communeGardee?: boolean } = {}):
  Promise<{ ok: true; unite: UniteFonciere; parcelles: ParcelleResolue[] } | { ok: false; message: string } | null> {
  // M01-COMMUNE-1 (o.communeGardee, interrupteur éteint : absent → lecture d'avant) : commune écrite en tête, pluriel…
  const lu = o.communeGardee ? lireTerrainCadastral(texteTerrain) : null;
  const refs = lu ? lu.refs : lireReferencesCadastrales(texteTerrain);
  if (refs.length < 2) return null;
  if (refs.length > MAX_PARCELLES_UNITE) return { ok: false, message: `${refs.length} parcelles désignées : une mission porte sur ${MAX_PARCELLES_UNITE} parcelles au plus — découpez la demande` };
  const sorties = await Promise.all(refs.map((r) => resoudreReferenceCadastrale(r, chercher, { avecGeometrie: true })));
  const parcelles: ParcelleResolue[] = [];
  for (let i = 0; i < sorties.length; i++) {
    const s = sorties[i];
    if (s.status !== 'ok') return { ok: false, message: `parcelle n° ${i + 1} de la liste non résolue : ${tx(s.message, 300) ?? 'référence cadastrale non résolue'}` };
    const d = obj(s.data), a = obj(d.adresse), p = obj(d.parcelle), u = obj(d.a_utiliser_ensuite), g = obj(d.geometrie);
    const idu = tx(p.idu, 20)?.toUpperCase() ?? null;
    if (!idu || !RE_IDU.test(idu)) return { ok: false, message: `parcelle n° ${i + 1} de la liste : identifiant cadastral illisible` };
    if (parcelles.some((x) => x.idu === idu)) continue; // même parcelle désignée deux fois
    parcelles.push({
      idu, lat: nb(u.lat), lng: nb(u.lng), code_insee: inseeDeLaParcelle(tx(u.code_insee, 5) ?? tx(p.code_insee, 5), idu), contenance_m2: nb(p.contenance_m2),
      commune: tx(a.commune, 120), section: tx(p.section, 4), numero: tx(p.numero, 6), source: tx(s.source, 160),
      geometrie: g.type === 'Polygon' || g.type === 'MultiPolygon' ? g as unknown as GeometrieUF : null,
    });
  }
  if (parcelles.length < 2) return null;
  // M01-COMMUNE-1 : toutes les parcelles dans UNE commune, celle que le texte nomme ; sinon échec motivé (rien de livré).
  if (lu) {
    const v = await verifierCommune(lu.commune, parcelles, chercher);
    if (!v.ok) return { ok: false, message: v.message };
  }
  return { ok: true, unite: calculerUniteFonciere(parcelles), parcelles };
}

/** Données de l'unité transmises aux modules suivants (M03 surtout). */
export interface DonneesUniteFonciere {
  parcelles: { idu: string; lat: number | null; lng: number | null; contenance_m2: number | null; commune: string | null; code_insee: string | null }[];
  reference: string; verdict: ReturnType<typeof verdictUnite>; union_faite: boolean; surface_totale_m2: number | null; aire_contours_m2: number | null;
  groupes: string[][]; distance_min_groupes_m: number | null;
}
const uniteDe = (c: ContexteExecution): DonneesUniteFonciere | null => {
  const u = obj(c.livres.get('M01')?.donnees).unite_fonciere as DonneesUniteFonciere | undefined;
  return u && Array.isArray(u.parcelles) && u.parcelles.length >= 2 ? u : null;
};
/** Terrain nommé dans les textes de M06 / M13 : « parcelle `IDU` » (comme avant), ou l'unité quand M03 l'a appliquée. */
const terrainNomme = (c: ContexteExecution, f: Foncier, code = true): string => {
  const u = obj(obj(c.livres.get('M03')?.donnees).unite_fonciere);
  const q = (x: string) => (code ? `\`${x}\`` : x);
  return u.appliquee === true && Array.isArray(u.parcelles) ? `unité foncière de ${u.parcelles.length} parcelles (référence ${q(f.idu)})` : `parcelle ${q(f.idu)}`;
};

/** Phrase ajoutée à M06 / M13 quand plusieurs parcelles sont désignées ('' sinon — interrupteur éteint : toujours ''). */
const noteUnite = (c: ContexteExecution, f: Foncier): string => {
  const u = uniteDe(c);
  if (!u) return '';
  const a = obj(obj(c.livres.get('M03')?.donnees).unite_fonciere);
  return a.appliquee === true
    ? `Unité foncière de ${u.parcelles.length} parcelles (${u.parcelles.map((p) => p.idu).join(', ')}) : calcul sur l’ensemble, ${MENTION_UF}.`
    : `${u.parcelles.length} parcelles désignées, mais le calcul ne porte que sur la parcelle de référence ${f.idu}${tx(a.motif, 200) ? ` (${tx(a.motif, 200)})` : ''} : les autres parcelles ne sont pas comptées — ${MENTION_UF}.`;
};

/** Texte « unité foncière » ajouté à la synthèse d'urbanisme (M03). */
function blocUniteM03(u: DonneesUniteFonciere, outil: Record<string, unknown>, f: Foncier): { bloc: Bloc; appliquee: boolean; motif: string | null; zones: { idu: string; zone: string | null }[] } {
  const appliquee = outil.appliquee === true;
  const zones = (Array.isArray(outil.zones) ? outil.zones : []).map(obj).map((z) => ({ idu: tx(z.idu, 20) ?? '?', zone: tx(z.zone, 40), document: tx(z.document, 80), lu: z.lu === true }));
  // Sans réponse de la synthèse sur l'unité (liste refusée, interrupteur éteint côté outil) : dit tel quel, jamais supposé.
  const motif = appliquee ? null : tx(outil.motif, 200) ?? 'unité non reprise par la synthèse d’urbanisme';
  // MULTI-PARCELLES-2 : prescriptions et servitudes relevées sur chaque parcelle (absent : texte de MULTI-PARCELLES-1).
  const releve = lireReleveContraintes(outil.contraintes_parcelles);
  const sectionReleve = releve ? `\n${markdownContraintes(releve, { parcelles: u.parcelles.map((p) => p.idu), reference: f.idu })}` : '';
  const table = zones.length ? `| Parcelle | Zone lue au centre de la parcelle | Document |\n|---|---|---|\n${zones.map((z) => `| \`${z.idu}\`${z.idu === f.idu ? ' (référence)' : ''} | ${z.zone ?? (z.lu ? 'aucune zone' : 'non lue')} | ${z.document ?? '—'} |`).join('\n')}` : '';
  const md = appliquee ? [
    `### Unité foncière — ${u.parcelles.length} parcelles, une seule zone (${zones[0]?.zone ?? '?'})`,
    table,
    `\nL’enveloppe constructible ci-dessus est calculée sur **l’ensemble des ${u.parcelles.length} parcelles** : ${nb(outil.surface_m2) !== null ? `${m2(nb(outil.surface_m2)!)} — ` : ''}${tx(outil.source_surface, 120) ?? 'contour de l’ensemble'} ; contour = union des contours du cadastre (limites communes retirées).`,
    releve
      ? `Prescriptions et servitudes : relevées sur chaque parcelle (tableau ci-dessous). Risques : lus sur chaque parcelle par le module Risques. Restent lus sur la seule parcelle de référence \`${f.idu}\` : le règlement de sa zone, les plans de prévention et les monuments historiques. La zone est lue au centre de chaque parcelle : une parcelle elle-même à cheval sur deux zones n’est pas détectée.`
      : `Restent lus sur la seule parcelle de référence \`${f.idu}\` : prescriptions, servitudes, risques, plans de prévention et monuments historiques. La zone est lue au centre de chaque parcelle : une parcelle elle-même à cheval sur deux zones n’est pas détectée.`,
    `\n_Une unité foncière suppose un même propriétaire (non vérifié) — ${MENTION_UF}._`,
    sectionReleve,
  ] : [
    outil.cas === 'plusieurs_zones' ? '### Unité foncière à cheval sur plusieurs zones du PLU' : `### Unité foncière non retenue pour le calcul — ${motif}`,
    table,
    `\n**${motif!.charAt(0).toUpperCase()}${motif!.slice(1)}.** Mimmoza n’applique aucune règle de répartition entre zones ou entre terrains séparés : la synthèse ci-dessus porte sur **la seule parcelle de référence \`${f.idu}\`**, pas sur l’ensemble.`,
    `\n**Deux façons de continuer**\n1. **Traiter séparément** : une mission par zone ou par terrain d’un seul tenant.\n2. **Continuer avec cette lecture** : programme et bilan calculés sur la parcelle de référence seule, avec la réserve « ${MENTION_UF} ».`,
    sectionReleve,
  ];
  return {
    bloc: texte(md.filter(Boolean).join('\n'), appliquee ? `Unité foncière de ${u.parcelles.length} parcelles en zone ${zones[0]?.zone ?? '?'} : enveloppe calculée sur l’ensemble.` : `Unité foncière non retenue (${motif}) : synthèse sur la parcelle ${f.idu} seule.`),
    appliquee, motif, zones: zones.map((z) => ({ idu: z.idu, zone: z.zone })),
  };
}

/** LIVRABLES-UX-1 : ligne de bâti de M01 ; parcelle absente de la base cadastrale du bâti → renvoi à la BD TOPO (interrupteur). */
const ligneBatiM01 = (b: BatiParcelle | null, coherence: boolean): string => (coherence && !b ? LIGNE_BATI_ABSENT_COHERENTE : ligneBati(b));

async function m01Unite(r: { unite: UniteFonciere; parcelles: ParcelleResolue[] }, adresse: string, lireBati?: (idu: string) => Promise<BatiParcelle | null>, coherence = false): Promise<ResultatModule> {
  const u = r.unite;
  const ref = r.parcelles.find((p) => p.idu === u.reference) ?? r.parcelles[0];
  const f: Foncier = { idu: ref.idu, lat: ref.lat, lng: ref.lng, code_insee: ref.code_insee, contenance_m2: ref.contenance_m2, commune: ref.commune, adresse: `Unité de ${r.parcelles.length} parcelles — ${r.parcelles.map((p) => p.idu).join(', ')}`.slice(0, 200) };
  // Bâti existant : lu parcelle par parcelle (lecture seule) ; la parcelle de référence garde le rôle d'avant.
  const batis = lireBati ? await Promise.all(r.parcelles.map((p) => lireBati(p.idu))) : undefined;
  // MULTI-PARCELLES-2 : le drapeau « terrain bâti » vaut pour l'unité dès qu'UNE parcelle désignée est bâtie ; l'emprise
  // transmise est alors la somme des emprises lues (source dite). Une parcelle absente de la base : « non vérifié ».
  const batiRef = batis ? batis[r.parcelles.indexOf(ref)] : undefined;
  const baties = batis ? r.parcelles.filter((_, i) => terrainBati(batis[i])).map((p) => p.idu) : [];
  const nonVerifiees = batis ? r.parcelles.filter((_, i) => batis[i] === null).map((p) => p.idu) : [];
  const bati: BatiParcelle | null | undefined = batis && baties.length && !(baties.length === 1 && baties[0] === ref.idu) ? {
    surfaceParcelleM2: batis.every((b) => b && b.surfaceParcelleM2 !== null) ? batis.reduce((s, b) => s + (b!.surfaceParcelleM2 ?? 0), 0) : null,
    empriseBatieM2: batis.reduce((s, b) => s + (b?.empriseBatieM2 ?? 0), 0), tauxOccupation: null,
    source: `${SOURCE_BATI} — somme des emprises lues sur les ${r.parcelles.length - nonVerifiees.length} parcelles vérifiées de l’unité ; parcelle(s) bâtie(s) : ${baties.join(', ')}`,
  } : batiRef;
  const md = [
    markdownUnite(u, { titre: `Identification foncière — ${r.parcelles.length} parcelles` }),
    `\nTerrain désigné par ses références cadastrales : « ${adresse.slice(0, 160)} » (aucune adresse postale géocodée).`,
    `Parcelle de référence \`${ref.idu}\` (la plus grande contenance) : le marché est mesuré à son centre géométrique ; les risques sont lus sur chaque parcelle.`,
    ...(batis ? r.parcelles.map((p, i) => ligneBatiM01(batis[i], coherence).replace('- Bâti existant :', `- Bâti existant \`${p.idu}\` :`)) : []),
    baties.length ? `- **Terrain déjà construit** : ${baties.map((x) => `\`${x}\``).join(', ')} — le drapeau « terrain bâti » vaut pour toute l’unité (le programme sera un plafond théorique tant que le projet n’est pas précisé).` : '',
  ].filter(Boolean).join('\n');
  const donneesUnite: DonneesUniteFonciere = {
    parcelles: r.parcelles.map((p) => ({ idu: p.idu, lat: p.lat, lng: p.lng, contenance_m2: p.contenance_m2, commune: p.commune, code_insee: p.code_insee })),
    reference: ref.idu, verdict: verdictUnite(u), union_faite: u.union_faite, surface_totale_m2: u.surface_totale_m2, aire_contours_m2: u.aire_contours_m2,
    groupes: u.groupes.map((g) => [...g]), distance_min_groupes_m: u.distance_min_groupes_m,
  };
  return {
    blocs: [texte(md, `${r.parcelles.length} parcelles identifiées (${verdictUnite(u) === 'un_seul_tenant' ? 'un seul tenant' : verdictUnite(u) === 'non_contigues' ? 'NON contiguës' : 'contiguïté non vérifiable'}), référence ${ref.idu}.`)],
    artefacts: r.parcelles.map((p) => `parcelle:${p.idu}`),
    donnees: {
      ...f, reference_cadastrale: true, unite_fonciere: donneesUnite,
      ...(bati !== undefined ? { bati, terrain_bati: baties.length > 0, ...(baties.length ? { parcelles_baties: baties } : {}), ...(nonVerifiees.length ? { bati_non_verifie: nonVerifiees } : {}) } : {}),
    },
  };
}

function m01(appeler: AppelerOutil, adresse: string | null, lireBati?: (idu: string) => Promise<BatiParcelle | null>, chercher?: Chercher, multi = false, gardee = false, coherence = false): Executeur {
  return async () => {
    if (!adresse) throw new PanneModule('aucune adresse de terrain dans la mission');
    // M01-COMMUNE-1 (interrupteur éteint : `gardee` faux, `lu` null, tout est lu comme avant) : lecture élargie du terrain
    // (« Ascain, parcelles AI0001 et AI0002 »), commune nommée, trace cadastrale illisible. Sans `chercher` : comme avant.
    const lu = gardee && chercher ? lireTerrainCadastral(adresse) : null;
    // MULTI-PARCELLES-1 (interrupteur éteint : `multi` faux, rien n'est lu) : plusieurs références → unité foncière.
    if (multi && chercher) {
      const r = await resoudreUniteFonciere(adresse, chercher, lu ? { communeGardee: true } : {});
      if (r && !r.ok) throw new PanneModule(r.message);
      if (r) return await m01Unite(r, adresse, lireBati, coherence);
    }
    // M01-COMMUNE-1 : une référence cadastrale que personne ne sait lire n'est JAMAIS envoyée au géocodeur (incident du 15/12).
    if (lu?.traceIllisible) throw new PanneModule(MESSAGE_TRACE_ILLISIBLE);
    // PARCOURS-MISSION-1 (PC-A) : référence cadastrale (IDU 14 caractères, « section AI n° 2 à Ascain ») → API Carto
    // cadastre, sans passer par le géocodeur (qui rendait 0 résultat). Sans `chercher` (tests d'avant) : comme avant.
    const ref = lu ? (lu.refs[0] ?? null) : chercher ? lireReferenceCadastrale(adresse) : null;
    const s: SortieOutilChat = ref ? await resoudreReferenceCadastrale(ref, chercher!) : await appeler('get_parcelle_depuis_adresse', { adresse });
    if (s.status !== 'ok') throw new PanneModule(echec(s, ref ? 'référence cadastrale non résolue' : 'adresse non résolue'));
    const d = obj(s.data), a = obj(d.adresse), p = obj(d.parcelle), u = obj(d.a_utiliser_ensuite);
    const idu = tx(p.idu, 20)?.toUpperCase() ?? null;
    if (!idu || !RE_IDU.test(idu)) throw new PanneModule('aucune parcelle cadastrale identifiée à cette adresse');
    const f: Foncier = {
      // PARCOURS-MISSION-1 : Paris / Lyon / Marseille — API Carto rend la commune entière (69123) ; l'arrondissement de
      // l'IDU (69383) est transmis à DVF, aux risques et au bilan (table ARRONDISSEMENTS_PLM, INSEE).
      idu, lat: nb(u.lat), lng: nb(u.lng), code_insee: inseeDeLaParcelle(tx(u.code_insee, 5) ?? tx(p.code_insee, 5), idu), contenance_m2: nb(p.contenance_m2),
      commune: tx(a.commune, 120), adresse: tx(a.libelle, 200) ?? adresse,
    };
    // M01-COMMUNE-1 : la parcelle trouvée est-elle dans la commune nommée ? Vérifié AVANT toute lecture ou tout affichage :
    // sinon PanneModule (M01 remboursé, dépendants retirés et remboursés — règles d'execution.ts).
    if (lu) {
      const v = await verifierCommune(ref ? lu.commune : communeDeLAdresse(adresse), [{ idu, code_insee: f.code_insee, commune: f.commune }], chercher!);
      if (!v.ok) throw new PanneModule(v.message);
    }
    const score = nb(a.score_confiance);
    // Phase 2 : bâti existant de la parcelle (lecture seule ; absent ou en erreur : « non vérifié », jamais bloquant).
    const bati = lireBati ? await lireBati(idu) : undefined;
    const md = [
      '### Identification foncière',
      ref
        ? `- Terrain désigné par sa référence cadastrale : « ${adresse.slice(0, 120)} » (aucune adresse postale géocodée)`
        : `- Adresse retenue : ${f.adresse}${score !== null ? ` (adresse localisée ${precisionLisible(tx(a.precision, 40))}, confiance ${score} %)`.replace('localisée ,', 'localisée,') : ''}`,
      `- Parcelle cadastrale : \`${idu}\`${tx(p.section, 4) ? ` (section ${tx(p.section, 4)}, n° ${tx(p.numero, 6) ?? '?'})` : ''}`,
      f.contenance_m2 !== null ? `- Contenance cadastrale : ${m2(f.contenance_m2)}` : '- Contenance cadastrale : non publiée',
      f.commune ? `- Commune : ${f.commune}${f.code_insee ? ` (INSEE ${f.code_insee})` : ''}` : '',
      bati !== undefined ? ligneBatiM01(bati, coherence) : '',
      tx(d.avertissement, 600) ? `\n_${tx(d.avertissement, 600)}_` : '',
      `\nSource : ${tx(s.source, 160) ?? 'Base Adresse Nationale, API Carto cadastre (IGN)'}.`,
    ].filter(Boolean).join('\n');
    return {
      blocs: [texte(md, `Parcelle ${idu} identifiée.`)], artefacts: [`parcelle:${idu}`],
      donnees: { ...f, ...(ref ? { reference_cadastrale: true } : {}), ...(bati !== undefined ? { bati, terrain_bati: terrainBati(bati) } : {}) },
    };
  };
}

const fr2 = (v: number) => String(v).replace('.', ',');
/** TEXTES-CLIENT-1 : précision du géocodage (codes de la Base Adresse Nationale) en français. */
const LIB_PRECISION: Readonly<Record<string, string>> = { housenumber: 'au numéro', street: 'à la rue', locality: 'au lieu-dit', municipality: 'à la commune' };
const precisionLisible = (p: string | null) => (p ? LIB_PRECISION[p] ?? `précision « ${p} »` : '');

/**
 * MISSION-M06-1 : M03 n'a lu AUCUNE règle chiffrée (aucune règle extraite avec une valeur, aucune enveloppe chiffrée,
 * aucun chiffre lu par la lecture complémentaire). null si au moins une valeur est lue. Pur.
 */
export function aucuneRegleChiffree(d: Record<string, unknown>, chiffres: boolean): { motif: string; graphiques: string[]; rnu_statut?: string; rnu_secteur?: string; rnu_explication?: string } | null {
  const e = obj(d.enveloppe);
  const regles = (Array.isArray(d.regles) ? d.regles : []).map(obj).filter((r) => nb(r.valeur) !== null);
  const ch = chiffres ? chiffresDeDonnees(d.chiffres) : null;
  const chLu = ch ? (['hauteur_max_m', 'niveaux_max', 'emprise_max_pct', 'recul_voie_m', 'recul_limites_m', 'cos', 'pleine_terre_pct'] as const).some((k) => ch[k] !== null) : false;
  if (regles.length || chLu || ['emprise_max_m2', 'hauteur_max_m', 'niveaux', 'surface_plancher_brute_m2'].some((k) => nb(e[k]) !== null)) return null;
  const lecture = obj(d.lecture_reglement);
  const regime = tx(d.regime, 40);
  const msg = tx(lecture.message, 160)?.replace(/[.\s]+$/, '') ?? null;
  const motif = regime === 'rnu' ? 'commune au règlement national d’urbanisme (RNU) ou sans document publié : aucun règlement local lu, les règles nationales ne sont pas chiffrées par Mimmoza'
    : regime === 'carte_communale' ? 'carte communale : zonage seul, règles nationales (RNU) non chiffrées par Mimmoza'
    : lecture.statut === 'zonage_seul' ? `règlement écrit non lu${msg ? ` — ${msg}` : ''}`
    : lecture.statut === 'aucun_document' ? `aucun document d’urbanisme lu${msg ? ` — ${msg}` : ''}`
    : 'aucune valeur chiffrée extraite du règlement';
  const graphiques = (Array.isArray(d.contraintes_graphiques) ? d.contraintes_graphiques : []).map(obj)
    .filter((g) => g.statut === 'valeur_lue' && nb(obj(g.valeur).valeur) !== null)
    .map((g) => `${tx(g.libelle, 60) ?? 'valeur'} : ${tx(obj(g.valeur).extrait, 30) ?? tx(g.texte, 30) ?? ''} (${fr2(nb(obj(g.valeur).valeur)!)} ${tx(obj(g.valeur).unite, 20) ?? ''}), ${tx(g.source, 90) ?? 'document graphique'}`.replace(/\s+/g, ' '))
    .slice(0, 3);
  return { motif, graphiques, ...secteurRnu(d) };
}

/**
 * MISSION-M06-1 — point d'accroche de `synthese.rnu` (branche urba-rnu-1, interrupteur COPILOT_URBA_RNU ; absent ici
 * tant qu'elle n'est pas fusionnée : rien n'est lu). Rend le statut de constructibilité et le secteur de carte communale.
 */
export function secteurRnu(d: Record<string, unknown>): { rnu_statut?: string; rnu_secteur?: string; rnu_explication?: string } {
  const c = obj(obj(d.rnu).constructibilite);
  const statut = tx(c.statut, 60);
  if (!statut) return {};
  const s = obj((Array.isArray(obj(c.secteur).secteurs) ? obj(c.secteur).secteurs as unknown[] : [])[0]);
  const secteur = [tx(s.libelle, 30), tx(s.typesect, 4) ? `TYPESECT ${tx(s.typesect, 4)}` : null].filter(Boolean).join(', ');
  return { rnu_statut: statut, ...(secteur ? { rnu_secteur: secteur } : {}), ...(tx(c.explication, 300) ? { rnu_explication: tx(c.explication, 300)! } : {}) };
}

function m03(appeler: AppelerOutil, chiffres = false, question = false, fiche = false, mixite = false, ficheDocument = false): Executeur {
  return async (c) => {
    const f = foncierDe(c);
    // MULTI-PARCELLES-1 : `uf` n'existe que si M01 a identifié plusieurs parcelles (interrupteur allumé) ; sinon appel d'avant.
    const uf = uniteDe(c);
    const s = await appeler('synthese_urbanisme', {
      cadastral_ref: f.idu, ...(f.lat !== null && f.lng !== null ? { lat: f.lat, lng: f.lng } : {}),
      ...(uf ? { parcelles_unite: uf.parcelles.map((p) => p.idu) } : {}),
    });
    if (s.status !== 'ok') throw new PanneModule(echec(s, 'synthèse d’urbanisme non calculée'));
    // La synthèse relit les contours, vérifie la contiguïté et lit la zone de chaque parcelle : elle dit si l'unité est appliquée.
    const unite = uf ? blocUniteM03(uf, obj(obj(s.data).unite_fonciere), f) : null;
    const blocs = composantsDeSortie('synthese_urbanisme', s);
    if (!blocs.length) throw new PanneModule('synthèse d’urbanisme sans bloc affichable');
    const d = obj(s.data), e = obj(d.enveloppe);
    // SDP retenue seulement si l'emprise ET la hauteur sont lues (statut « calculée », ou « partielle » avec les deux :
    // les points non calculés sont alors listés dans le programme). Jamais de SDP sur une seule des deux règles.
    const sdp = (e.statut === 'calculee' || e.statut === 'partielle') && nb(e.emprise_max_m2) !== null && nb(e.hauteur_max_m) !== null
      ? nb(e.surface_plancher_brute_m2) : null;
    // MISSION-M06-1 (interrupteur éteint : null) : livrable produit, mais vide de règles chiffrées → dit « à compléter ».
    const vide = question ? aucuneRegleChiffree(d, chiffres) : null;
    const blocVide = vide ? [texte([
      `### ${TEXTE_M03_A_COMPLETER}`,
      `**${TEXTE_M03_A_COMPLETER}.** La synthèse ci-dessus est produite, mais Mimmoza n’y a lu aucune règle chiffrée (hauteur, emprise, reculs) : ${vide.motif}.`,
      vide.graphiques.length ? `\nValeur(s) lue(s) au document graphique, non reprises dans un calcul : ${vide.graphiques.join(' ; ')}.` : '',
      `\nAucune hauteur ni emprise n’est supposée. Le module « Programme et faisabilité » vous demandera la hauteur (ou le nombre de niveaux) et l’emprise maximale lues dans votre règlement ; vos valeurs seront marquées « ${MENTION_DECLARE} ».`,
    ].filter(Boolean).join('\n'), `${TEXTE_M03_A_COMPLETER} (${vide.motif.slice(0, 120)}).`)] : [];
    // FAISA-URBA-1 (U8) — fiche de relecture pour un professionnel (interrupteur COPILOT_URBA_FICHE_RELECTURE, éteint : absente).
    const relecture = fiche ? ficheRelecture(d) : null;
    const blocFicheTexte = relecture ? texte(relecture.markdown, `Fiche de relecture : ${relecture.points.length} point(s) à valider par un professionnel${relecture.bloquants.length ? ` ; bloquant le chiffrage : ${relecture.bloquants.join(', ')}` : ''}.`) : null;
    // FICHE-DOCUMENT-1 (interrupteur COPILOT_FICHE_RELECTURE_DOCUMENT, éteint : bloc d'avant, sans identifiant) : le MÊME
    // texte, marqué par un identifiant ; le site affiche alors un résumé et propose la fiche complète en PDF / Word
    // (construite dans le navigateur à partir de ce texte, sans appel réseau). Un site plus ancien affiche la fiche entière.
    const blocFiche = blocFicheTexte ? [ficheDocument ? { ...blocFicheTexte, id: ID_BLOC_FICHE_DOCUMENT } : blocFicheTexte] : [];
    return {
      blocs: [...blocs, ...(unite ? [unite.bloc] : []), ...blocVide, ...blocFiche, texte(`_${MENTION_PROFESSIONNEL}_ Le statut de la synthèse vaut au mieux « indicatif » : aucune conformité n’est déclarée.`, 'Mention : à valider par un professionnel.')],
      artefacts: [`synthese_urbanisme:${f.idu}:${tx(d.date_consultation, 40) ?? 'sans-date'}`],
      donnees: {
        statut_global: tx(d.statut_global, 60), zone: tx(obj(d.zone).code, 40), sdp_brute_m2: sdp, enveloppe_statut: tx(e.statut, 20),
        niveaux: nb(e.niveaux), emprise_max_m2: nb(e.emprise_max_m2), surface_terrain_m2: nb(e.surface_terrain_m2),
        // PARCOURS-MISSION-1 (PC-C) : hauteur lue (null = non lue → M06 peut la demander à l'utilisateur).
        hauteur_max_m: nb(e.hauteur_max_m),
        limites: Array.isArray(e.explications) ? (e.explications as unknown[]).map((x) => tx(x, 300)).filter(Boolean).slice(0, 4) : [],
        manquants: Array.isArray(e.manquants) ? (e.manquants as unknown[]).map((x) => tx(x, 200)).filter(Boolean).slice(0, 6) : [],
        // PARCOURS-INTEGRATION-2 (interrupteur COPILOT_URBA_CHIFFRES) : valeurs LUES (article, page) et `non_chiffres`.
        ...(chiffres && chiffresDeDonnees(d.chiffres) ? { chiffres: d.chiffres } : {}),
        // MULTI-PARCELLES-1 : unité appliquée ou non (et pourquoi), zones lues par parcelle — jamais présent interrupteur éteint.
        ...(unite && uf ? { unite_fonciere: { appliquee: unite.appliquee, motif: unite.motif, parcelles: uf.parcelles.map((p) => p.idu), zones: unite.zones } } : {}),
        // MISSION-M06-1 : état transmis aux modules suivants (M06 pose sa question, M13 / M17 le rappellent).
        ...(vide ? { a_completer: true, regles_chiffrees_lues: 0, motif_a_completer: vide.motif, valeurs_graphiques: vide.graphiques,
          ...(vide.rnu_statut ? { rnu_statut: vide.rnu_statut, ...(vide.rnu_secteur ? { rnu_secteur: vide.rnu_secteur } : {}), ...(vide.rnu_explication ? { rnu_explication: vide.rnu_explication } : {}) } : {}) } : {}),
        // FAISA-URBA-1 (U8) : résumé de la fiche de relecture (interrupteur éteint : champ absent).
        ...(relecture ? { fiche_relecture: { version: relecture.version, points: relecture.points.length, bloquants: relecture.bloquants } } : {}),
        // MIXITE-LLS-1 (interrupteur COPILOT_URBA_MIXITE, éteint : champ absent) : règle de mixité lue, reprise par M13.
        ...(mixite && obj(d.mixite).cle === 'mixite_sociale' ? { mixite: d.mixite } : {}),
      },
    };
  };
}

function valeurLisible(v: unknown): string | null {
  if (v === true) return 'oui';
  if (v === false) return 'non';
  if (typeof v === 'number' && Number.isFinite(v)) return String(v).replace('.', ',');
  return tx(v, 80);
}

/**
 * MULTI-PARCELLES-2 — M04 sur une unité : une lecture Géorisques par parcelle (même outil, même prix de module), puis
 * l'union. La parcelle de référence doit être lue (sinon panne, remboursée, comme pour une parcelle) ; une AUTRE
 * parcelle en échec est dite « non lue » dans le livrable, jamais « sans risque ».
 */
async function m04Unite(appeler: AppelerOutil, f: Foncier, uf: DonneesUniteFonciere, couverture = false): Promise<ResultatModule> {
  const lectures = await Promise.all(uf.parcelles.map(async (p) => {
    const cible = p.idu === f.idu ? f : { ...f, idu: p.idu, lat: p.lat, lng: p.lng, code_insee: p.code_insee ?? f.code_insee };
    const sortie = await appeler('get_risks_georisques', refParcelle(cible)).catch((e): SortieOutilChat => ({ status: 'error', message: e instanceof Error ? e.message : String(e) }));
    return { idu: p.idu, sortie };
  }));
  const ref = lectures.find((l) => l.idu === f.idu);
  if (!ref || ref.sortie.status !== 'ok') throw new PanneModule(ref ? echec(ref.sortie, 'Géorisques indisponible') : 'Géorisques indisponible');
  const u = unionRisques(lectures, { mention: MENTION_PROFESSIONNEL });
  if (u.vide) throw new PanneModule('réponse Géorisques vide');
  // FACTURE-SOURCE-1 (COPILOT_REMBOURSEMENT_COUVERTURE ; éteint : champ absent) : critères mesurés / attendus des parcelles lues.
  const cv = couverture ? sommeCouvertures(lectures.filter((l) => l.sortie.status === 'ok').map((l) => couvertureGeorisques(l.sortie.data))) : null;
  return {
    blocs: [texte(u.markdown, u.resume)], artefacts: u.lues.map((i) => `risques:${i}`),
    donnees: { parcelles_lues: [...u.lues], parcelles_non_lues: u.non_lues.map((x) => x.idu), differences_entre_parcelles: u.differences, ...(cv ? { couverture: cv } : {}) },
  };
}

function m04(appeler: AppelerOutil, couverture = false): Executeur {
  return async (c) => {
    const f = foncierDe(c);
    // MULTI-PARCELLES-2 : `uf` n'existe que si M01 a identifié plusieurs parcelles (interrupteur allumé) ; sinon lecture d'avant.
    const uf = uniteDe(c);
    if (uf) return await m04Unite(appeler, f, uf, couverture);
    const s = await appeler('get_risks_georisques', refParcelle(f));
    if (s.status !== 'ok') throw new PanneModule(echec(s, 'Géorisques indisponible'));
    const d = obj(s.data);
    const cats = (Array.isArray(d.categories) ? d.categories : []).map(obj).filter((x) => tx(x.nom, 80));
    const faits = Object.entries(obj(d.faits)).flatMap(([k, v]) => {
      const champs = Object.entries(obj(v)).map(([ck, cv]) => [ck, valeurLisible(cv)] as const).filter(([, cv]) => cv !== null);
      return champs.length ? [`- ${k.replace(/_/g, ' ')} : ${champs.map(([ck, cv]) => `${ck.replace(/_/g, ' ')} = ${cv}`).join(' ; ')}`] : [];
    });
    if (!cats.length && !faits.length) throw new PanneModule('réponse Géorisques vide');
    const point = tx(d.point_origine, 40);
    const md = [
      '### Risques (Géorisques)',
      point === 'cadastre' ? `Mesure au point cadastral de la parcelle \`${f.idu}\`.`
        // CHAT-FIABILITE-2 : centre cadastral introuvable, point d'adresse (BAN) contenu dans la parcelle résolue.
        : point === 'adresse_dans_parcelle' ? `Mesure au point d’adresse situé dans la parcelle \`${f.idu}\` (centre cadastral indisponible).`
        : 'Mesure à la commune (aucun point cadastral vérifié) : ne vaut pas test à la parcelle.',
      cats.length ? `\n| Catégorie | Niveau de risque | Critères mesurés |\n|---|---|---|\n${cats.slice(0, 12).map((x) => `| ${tx(x.nom, 80)} | ${valeurLisible(x.niveau_risque) ?? 'non mesuré'} | ${nb(x.criteres_mesures) ?? '?'} / ${nb(x.criteres_total) ?? '?'} |`).join('\n')}` : '',
      faits.length ? `\n**Faits relevés**\n${faits.slice(0, 12).join('\n')}` : '',
      '\nUn critère non mesuré n’est ni « sûr » ni « risqué ». ' + MENTION_PROFESSIONNEL,
      `\nSource : Géorisques (${tx(s.source, 400) ? couper(tx(s.source, 400)!, 160) : 'georisques.gouv.fr'}).`,
    ].filter(Boolean).join('\n');
    // FACTURE-SOURCE-1 (COPILOT_REMBOURSEMENT_COUVERTURE ; éteint : résultat d'avant, sans données) : couverture déclarée.
    const cv = couverture ? couvertureGeorisques(d) : null;
    return { blocs: [texte(md, 'Fiche risques Géorisques.')], artefacts: [`risques:${f.idu}`], ...(cv ? { donnees: { couverture: cv } } : {}) };
  };
}

/** Prix du NEUF (appartements) lu dans le bloc de l'étude : jamais l'ancien à sa place. */
export function prixNeufDeLEtude(b: BlocEtudeMarche): { valeur: number; ref: string; transactions: number } | null {
  const s = (b.segments ?? []).find((x) => x.segment === 'neuf' && x.typeBien === 'Appartement' && x.mediane && x.transactions > 0);
  return s?.mediane ? { valeur: s.mediane.valeur, ref: s.mediane.ref, transactions: s.transactions } : null;
}

function m05(appeler: AppelerOutil): Executeur {
  return async (c) => {
    const f = foncierDe(c);
    const s = await appeler('get_dvf_comparables', { parcel_id: f.idu, ...(f.lat !== null && f.lng !== null ? { lat: f.lat, lng: f.lng } : {}), ...(f.code_insee ? { code_insee: f.code_insee } : {}) });
    if (s.status !== 'ok') throw new PanneModule(echec(s, 'étude de marché DVF indisponible'));
    const bloc = composantsDeSortie('get_dvf_comparables', s).find((b): b is BlocEtudeMarche => b.type === 'etude_marche');
    if (!bloc) throw new PanneModule('aucune étude de marché DVF exploitable sur ce périmètre');
    const neuf = prixNeufDeLEtude(bloc);
    return {
      blocs: [bloc], artefacts: [`etude_marche:${bloc.sources[0]?.ref ?? f.idu}`],
      donnees: { prixNeufM2: neuf?.valeur ?? null, refPrixNeuf: neuf?.ref ?? null, transactionsNeuf: neuf?.transactions ?? 0 },
    };
  };
}

/**
 * PARCOURS-INTEGRATION-1 (2 e) — interrupteur COPILOT_MISSION_PLAFOND_SAISI=actif (ÉTEINT par défaut). Allumé : quand la
 * SDP vient d'une hauteur / de niveaux SAISIS (Lyon : PLU sans hauteur lue), M06 la présente comme le PLAFOND THÉORIQUE
 * « emprise × niveaux » qu'elle est, avec « au plus N logements », jamais comme un programme. Éteint : texte d'avant.
 */
export function plafondSaisiActif(lire: (k: string) => string | undefined = (k) => (typeof Deno !== 'undefined' ? Deno.env.get(k) : undefined)): boolean {
  return valeurInterrupteur(lire, 'COPILOT_MISSION_PLAFOND_SAISI') === 'actif';
}

/**
 * MISSION-M06-1 : programme tiré des règles DÉCLARÉES par l'utilisateur (aucune règle chiffrée lue par Mimmoza). Même
 * moteur que M06 (SDP → SHAB → logements) ; présenté comme un plafond, valeurs marquées « déclarées, non vérifiées ».
 */
function m06Declare(c: ContexteExecution, f: Foncier, u: Record<string, unknown>, d: ProgrammeReglesDeclarees): ResultatModule {
  const r = entreesDepuisProgramme({ sdpM2: d.sdp_m2, foncierEur: null });
  const p = r.programme;
  const hyps = r.hypotheses.filter((h) => h.cle === 'ratioShabSdp' || h.cle === 'surfaceMoyenneLogementM2');
  const m01d = obj(c.livres.get('M01')?.donnees);
  const bati = m01d.terrain_bati === true ? obj(m01d.bati) : null;
  const md = [
    `### Programme et faisabilité — règles ${MENTION_DECLARE}`,
    bati ? `> **${TEXTE_TERRAIN_BATI}** Emprise bâtie existante : ${m2(nb(bati.emprise_batie_m2) ?? nb(bati.empriseBatieM2) ?? 0)} (${String(bati.source ?? 'cadastre')}). Les chiffres ci-dessous supposent un terrain nu.\n` : '',
    `> **Synthèse d’urbanisme : ${d.regles_partielles ? 'ni hauteur ni emprise au sol lues' : 'aucune règle chiffrée lue'}, à compléter**${d.motif_m03 ? ` (${d.motif_m03})` : ''}. Hauteur et emprise ci-dessous **${MENTION_DECLARE}** : à vérifier au règlement applicable (${terrainNomme(c, f)}${tx(u.zone, 40) ? `, zone ${tx(u.zone, 40)}` : ''}).\n`,
    // MULTI-EMPRISE-1 : plusieurs parcelles désignées → surface du calcul dite (interrupteur éteint : '' , filtré).
    noteUnite(c, f) ? `> ${noteUnite(c, f)}\n` : '',
    '| Indicateur | Valeur | Formule |\n|---|---|---|',
    `| Emprise au sol maximale | ${m2(d.emprise_m2)} | ${d.emprise_lu} — **${MENTION_DECLARE}** |`,
    `| Hauteur / niveaux | ${d.niveaux} niveau(x) | ${d.hauteur_lu} — **${MENTION_DECLARE}** |`,
    `| Surface de plancher brute maximale | ${m2(p.sdp_m2)} | emprise (${m2(d.emprise_m2)}) × ${d.niveaux} niveau(x) |`,
    `| Surface habitable vendable (SHAB) | ${m2(p.shab_m2)} | SDP × ${String(p.ratio_shab_sdp).replace('.', ',')} |`,
    `| Logements | au plus ${p.logements} | ⌊SHAB ÷ ${String(p.surface_moyenne_logement_m2).replace('.', ',')} m²⌋ |`,
    `\n**À lire comme un plafond** : emprise × niveaux ${MENTION_DECLARE}, soit **au plus ${p.logements} logements** ; les règles non lues (reculs, prospects, pleine terre, stationnement, servitudes) peuvent le réduire fortement. Ce n’est ni un programme ni un projet dessiné.`,
    hyps.length ? `\n**Hypothèses**\n${hyps.map((h) => `- ${h.libelle} : ${String(h.valeur).replace('.', ',')} ${h.unite} — ${sourceClient(h.source)}`).join('\n')}\n\n${LEGENDE_H}` : '',
    `\nPlafond théorique sous hypothèses, pas un projet dessiné. _${MENTION_PROFESSIONNEL}_`,
  ].filter(Boolean).join('\n');
  return {
    blocs: [texte(md, `Plafond théorique avec des règles ${MENTION_DECLARE} : ${m2(p.sdp_m2)} de SDP, au plus ${p.logements} logements — pas un programme.`)],
    artefacts: [`programme:${f.idu}:${Math.round(p.sdp_m2)}`],
    donnees: {
      sdp_m2: p.sdp_m2, shab_m2: p.shab_m2, logements: p.logements, ...(bati ? { terrain_bati: true } : {}),
      regles_declarees: true, mention_regles: MENTION_DECLARE, niveaux_declares: d.niveaux, hauteur_declaree_m: d.hauteur_m, emprise_declaree_m2: d.emprise_m2,
      source_sdp: d.source, plafond_theorique: true, logements_au_plus: p.logements, m03_a_completer: true,
    },
  };
}

/**
 * M06-NIVEAUX-1 : programme « emprise DÉCLARÉE par l'utilisateur × niveaux LUS par Mimmoza » (ou déclarés s'ils diffèrent
 * de la valeur lue). Même moteur que M06 ; présenté comme un plafond. L'emprise n'est JAMAIS dite lue ; les niveaux lus
 * gardent leur source ; le périmètre d'attente signalé par la synthèse est dit en tête. Contrôlé, jamais corrigé.
 */
function m06EmpriseDeclaree(c: ContexteExecution, f: Foncier, u: Record<string, unknown>, d: ProgrammeEmpriseDeclaree): ResultatModule {
  const r = entreesDepuisProgramme({ sdpM2: d.sdp_m2, foncierEur: null });
  const p = r.programme;
  const hyps = r.hypotheses.filter((h) => h.cle === 'ratioShabSdp' || h.cle === 'surfaceMoyenneLogementM2');
  const m01d = obj(c.livres.get('M01')?.donnees);
  const bati = m01d.terrain_bati === true ? obj(m01d.bati) : null;
  const lus = d.niveaux_origine === 'lus';
  const ch = chiffresDeDonnees(u.chiffres);
  const controle = ch ? controlerAvecChiffres(ch, {
    niveaux: d.niveaux, hauteur_par_niveau_m: HAUTEUR_ETAGE_M, emprise_m2: d.emprise_m2,
    ...(d.surface_terrain_m2 !== null ? { surface_terrain_m2: d.surface_terrain_m2 } : {}), surface_plancher_m2: p.sdp_m2,
  }) : null;
  const attente = d.alertes.filter((a) => /p[ée]rim[èe]tre d.attente/i.test(a));
  const autres = d.alertes.filter((a) => !attente.includes(a));
  const titreNiveaux = lus ? 'niveaux lus par Mimmoza' : 'niveaux déclarés par l’utilisateur';
  const md = [
    `### Programme et faisabilité — plafond théorique, emprise ${MENTION_EMPRISE_DECLAREE} (${titreNiveaux})`,
    ...attente.map((a) => `> **Périmètre d’attente — constructibilité gelée, à vérifier en mairie.** ${a} **Le plafond ci-dessous ne tient pas compte de ce gel** : il ne dit pas ce qui peut être construit aujourd’hui.\n`),
    ...autres.map((a) => `> **À vérifier** : ${a}\n`),
    bati ? `> **${TEXTE_TERRAIN_BATI}** Emprise bâtie existante : ${m2(nb(bati.emprise_batie_m2) ?? nb(bati.empriseBatieM2) ?? 0)} (${String(bati.source ?? 'cadastre')}). Les chiffres ci-dessous supposent un terrain nu.\n` : '',
    `> **Emprise au sol non lue par Mimmoza**${d.motif_emprise ? ` (${d.motif_emprise})` : ''} : la valeur ci-dessous est **${MENTION_EMPRISE_DECLAREE}** — ce n’est pas une règle d’urbanisme lue. ` +
      (lus ? `Niveaux **lus** : ${d.niveaux_lus_texte} (source : ${d.niveaux_lus_source}) — valeur lue, indicative.`
        : `Niveaux **déclarés par l’utilisateur, non vérifiés** : ${d.niveaux_declares_texte} — **différents de la valeur lue par Mimmoza** (${d.niveaux_lus_texte} ; source : ${d.niveaux_lus_source}).`) +
      ` À vérifier au règlement applicable (${terrainNomme(c, f)}${tx(u.zone, 40) ? `, zone ${tx(u.zone, 40)}` : ''}).\n`,
    // MULTI-EMPRISE-1 : plusieurs parcelles désignées → surface du calcul dite (interrupteur éteint : '' , filtré).
    noteUnite(c, f) ? `> ${noteUnite(c, f)}\n` : '',
    '| Indicateur | Valeur | Formule |\n|---|---|---|',
    `| Emprise au sol maximale | ${m2(d.emprise_m2)} | ${d.emprise_lu} — **${MENTION_EMPRISE_DECLAREE}** |`,
    lus ? `| Niveaux | ${d.niveaux} niveau(x) | ${d.niveaux_lus_texte} — **lus** (${d.niveaux_lus_source}) |`
      : `| Niveaux | ${d.niveaux} niveau(x) | ${d.niveaux_declares_texte} — **déclarés par l’utilisateur, non vérifiés** (valeur lue par Mimmoza : ${d.niveaux_lus} niveau(x)) |`,
    `| Surface de plancher brute maximale | ${m2(p.sdp_m2)} | emprise déclarée (${m2(d.emprise_m2)}) × ${d.niveaux} niveau(x) ${lus ? 'lus' : 'déclarés'} |`,
    `| Surface habitable vendable (SHAB) | ${m2(p.shab_m2)} | SDP × ${String(p.ratio_shab_sdp).replace('.', ',')} |`,
    `| Logements | au plus ${p.logements} | ⌊SHAB ÷ ${String(p.surface_moyenne_logement_m2).replace('.', ',')} m²⌋ |`,
    `\n**À lire comme un plafond** : emprise ${MENTION_EMPRISE_DECLAREE} × niveaux ${lus ? 'lus' : 'déclarés'}, soit **au plus ${p.logements} logements** ; les règles non lues (reculs, prospects, pleine terre, stationnement, servitudes) peuvent le réduire fortement. Ce n’est ni un programme ni un projet dessiné.`,
    d.reserves.length ? `\n**Réserves sur la hauteur lue**\n${d.reserves.map((x) => `- ${x}`).join('\n')}` : '',
    hyps.length ? `\n**Hypothèses**\n${hyps.map((h) => `- ${h.libelle} : ${String(h.valeur).replace('.', ',')} ${h.unite} — ${h.source}`).join('\n')}` : '',
    controle ? `\n${markdownControle(controle, 'programme M06')}` : '',
    `\nPlafond théorique sous hypothèses, pas un projet dessiné. _${MENTION_PROFESSIONNEL}_`,
  ].filter(Boolean).join('\n');
  const blocControle = controle ? blocControleGabarit((c.livres.get('M03')?.blocs ?? []).find((b) => b.type === 'contraintes_reglementaires'), controle, 'programme M06') : null;
  return {
    blocs: [...(blocControle ? [blocControle] : []), texte(md, `Plafond théorique : emprise ${MENTION_EMPRISE_DECLAREE} × ${d.niveaux} niveau(x) ${lus ? 'lus' : 'déclarés'}, ${m2(p.sdp_m2)} de SDP, au plus ${p.logements} logements — pas un programme${attente.length ? ' ; périmètre d’attente : constructibilité gelée, à vérifier en mairie' : ''}.`)],
    artefacts: [`programme:${f.idu}:${Math.round(p.sdp_m2)}`],
    donnees: {
      sdp_m2: p.sdp_m2, shab_m2: p.shab_m2, logements: p.logements, ...(bati ? { terrain_bati: true } : {}),
      emprise_declaree: true, mention_emprise: MENTION_EMPRISE_DECLAREE, emprise_declaree_m2: d.emprise_m2,
      niveaux_origine: d.niveaux_origine, niveaux_lus: d.niveaux_lus, niveaux_lus_texte: d.niveaux_lus_texte, source_niveaux_lus: d.niveaux_lus_source,
      ...(lus ? { hauteur_lue: true, hauteur_lue_m: d.hauteur_m, references_hauteur: [...d.references] } : { niveaux_declares: d.niveaux, hauteur_declaree_m: d.hauteur_m }),
      source_sdp: d.source, plafond_theorique: true, logements_au_plus: p.logements,
      ...(d.alertes.length ? { alertes_urbanisme: [...d.alertes] } : {}), ...(attente.length ? { perimetre_attente: true } : {}),
      ...(controle ? { controle_gabarit: { depassements: controle.depassements, non_controles: controle.non_controles, message: controle.message, alertes: controle.alertes.map((a) => ({ champ: a.champ, nature: a.nature, message: a.message })) } } : {}),
    },
  };
}

function m06(plafondSaisi = false, chiffres = false, garde = false, robustes = false): Executeur {
  return (c) => Promise.resolve().then(() => {
    const f = foncierDe(c);
    const u = obj(c.livres.get('M03')?.donnees);
    // MISSION-M06-1 : règles déclarées (préalable, interrupteur COPILOT_MISSION_M06_QUESTION ; éteint : jamais présent).
    const declare = (c.prealable?.programme_declare ?? null) as ProgrammeReglesDeclarees | null;
    if (declare) return m06Declare(c, f, u, declare);
    // M06-NIVEAUX-1 : niveaux LUS, emprise DÉCLARÉE (préalable ; présent seulement si COPILOT_MISSION_M06_QUESTION et
    // COPILOT_URBA_CHIFFRES sont allumés et que M03 a lu une hauteur sans emprise).
    const mixte = (chiffres ? c.prealable?.programme_emprise_declaree ?? null : null) as ProgrammeEmpriseDeclaree | null;
    if (mixte) return m06EmpriseDeclaree(c, f, u, mixte);
    // PARCOURS-MISSION-1 (PC-C) : programme tiré d'une hauteur / d'un nombre de niveaux SAISIS (préalable de M06).
    const saisi = (c.prealable?.programme_saisi ?? null) as ProgrammeHauteurSaisie | null;
    // PARCOURS-INTEGRATION-2 : programme tiré d'une hauteur / de niveaux LUS (préalable, interrupteur COPILOT_URBA_CHIFFRES).
    const lue = (!saisi && chiffres ? c.prealable?.programme_lu ?? null : null) as ProgrammeHauteurLue | null;
    const sdp = saisi ? saisi.sdp_m2 : lue ? lue.sdp_m2 : nb(u.sdp_brute_m2);
    if (sdp === null || sdp <= 0) {
      // FIABILITE-M06-M13-1 (interrupteur allumé) : la vraie règle limitante (emprise nulle, hauteur < 1 niveau, valeurs non lues).
      if (robustes) throw new PanneModule(causePanneM06(u));
      const manque = (Array.isArray(u.manquants) ? (u.manquants as string[]) : []).slice(0, 3).join(' ; ');
      throw new PanneModule(`enveloppe constructible non calculée par la synthèse d’urbanisme${manque ? ` (${manque})` : ''} : aucun programme sans règle chiffrée`);
    }
    const r = entreesDepuisProgramme({ sdpM2: sdp, foncierEur: null });
    const p = r.programme;
    const hyps = r.hypotheses.filter((h) => h.cle === 'ratioShabSdp' || h.cle === 'surfaceMoyenneLogementM2');
    const limites = (Array.isArray(u.limites) ? (u.limites as string[]) : []).slice(0, 3);
    // Phase 2 : parcelle déjà bâtie (lue par M01) → le plafond n'est PAS un projet (813 logements sur une résidence existante).
    const m01 = obj(c.livres.get('M01')?.donnees);
    const bati = m01.terrain_bati === true ? obj(m01.bati) : null;
    // PARCOURS-INTEGRATION-1 (2 e) : hauteur saisie + interrupteur → plafond « emprise × niveaux », logements « au plus ».
    const plafond = Boolean(saisi) && plafondSaisi;
    // PARCOURS-INTEGRATION-2 : contrôle du programme (niveaux × 3 m, emprise) contre les valeurs LUES ; jamais corrigé.
    const ch = chiffres ? chiffresDeDonnees(u.chiffres) : null;
    const nvProg = saisi ? saisi.niveaux : lue ? lue.niveaux : nb(u.niveaux);
    const empProg = saisi ? saisi.emprise_m2 : lue ? lue.emprise_m2 : nb(u.emprise_max_m2);
    const controle = ch ? controlerAvecChiffres(ch, {
      ...(nvProg !== null ? { niveaux: nvProg, hauteur_par_niveau_m: HAUTEUR_ETAGE_M } : {}),
      ...(empProg !== null ? { emprise_m2: empProg } : {}), ...(nb(u.surface_terrain_m2) !== null ? { surface_terrain_m2: nb(u.surface_terrain_m2)! } : {}),
      surface_plancher_m2: p.sdp_m2,
    }) : null;
    // FAISA-URBA-1 (F3) : emprise bornée par les seuls reculs (interrupteur COPILOT_FAISA_GARDE_EMPRISE ; éteint : null).
    const alerteEmprise = garde ? gardeEmprise(u, empProg) : null;
    const md = [
      bati ? '### Programme et faisabilité — terrain bâti — plafond théorique, ne représente pas un projet'
        : plafond ? '### Plafond théorique d’emprise × niveaux — hauteur saisie, ce n’est pas un programme'
        : '### Programme et faisabilité — plafond théorique',
      bati ? `> **${TEXTE_TERRAIN_BATI}** Emprise bâtie existante : ${m2(nb(bati.emprise_batie_m2) ?? nb(bati.empriseBatieM2) ?? 0)} (${String(bati.source ?? 'cadastre')}). Les chiffres ci-dessous supposent un terrain nu.\n` : '',
      `Calcul automatique de Mimmoza à partir de l’enveloppe constructible INDICATIVE de la synthèse d’urbanisme (${terrainNomme(c, f)}${tx(u.zone, 40) ? `, zone ${tx(u.zone, 40)}` : ''}).`,
      noteUnite(c, f) ? `\n> ${noteUnite(c, f)}` : '',
      // CHAT-RENDU-1 : la note de hauteur s'écrit AVANT le tableau. Placée entre l'en-tête et les lignes, elle coupait le
      // tableau Markdown en deux : les lignes sortaient en texte brut, avec leurs barres verticales.
      saisi
        ? `\n> **Hauteur saisie par l’utilisateur** : ${saisi.lu}. Le règlement lu ne donne pas de hauteur maximale : à vérifier au PLU (article sur la hauteur des constructions).`
        : lue ? `\n> **Hauteur ${MENTION_LU}** : ${lue.lu}. Valeur lue, indicative : à vérifier par un professionnel.` : '',
      '\n| Indicateur | Valeur | Formule |\n|---|---|---|',
      saisi
        ? `| Surface de plancher brute maximale | ${m2(p.sdp_m2)} | emprise plafond de la synthèse (${m2(saisi.emprise_m2)}) × ${saisi.niveaux} niveau(x) — **${MENTION_SAISI}** |`
        : lue ? `| Surface de plancher brute maximale | ${m2(p.sdp_m2)} | emprise plafond (${m2(lue.emprise_m2)}) × ${lue.niveaux} niveau(x) — **hauteur ${MENTION_LU}** (${lue.references.join(' ; ')}) |`
        : `| Surface de plancher brute maximale | ${m2(p.sdp_m2)} | enveloppe de la synthèse${nb(u.niveaux) !== null ? ` (${nb(u.niveaux)} niveau(x))` : ''} |`,
      `| Surface habitable vendable (SHAB) | ${m2(p.shab_m2)} | SDP × ${String(p.ratio_shab_sdp).replace('.', ',')} |`,
      `| Logements | ${plafond ? `au plus ${p.logements}` : p.logements} | ⌊SHAB ÷ ${String(p.surface_moyenne_logement_m2).replace('.', ',')} m²⌋ |`,
      plafond ? `\n**À lire comme un plafond** : emprise plafond (${m2(saisi!.emprise_m2)}) × ${saisi!.niveaux} niveau(x) saisis, soit **au plus ${p.logements} logements** ; les règles non lues (emprise au sol, pleine terre, prospects, stationnement) peuvent le réduire fortement. Ce n’est ni un programme ni un projet dessiné.` : '',
      limites.length ? `\n**Règles qui limitent**\n${limites.map((l) => `- ${milliersM2(l)}`).join('\n')}` : '',
      u.enveloppe_statut === 'partielle' && Array.isArray(u.manquants) && (u.manquants as string[]).length
        ? `\n**Enveloppe partielle — non pris en compte** : ${(u.manquants as string[]).join(' ; ')}.` : '',
      // UI-CAPTURES-1 : en encadré (citation), comme la note de hauteur — en simple paragraphe l'alerte ne se voyait pas.
      alerteEmprise ? `\n> ${alerteEmprise.texte}\n` : '',
      hyps.length ? `\n**Hypothèses**\n${hyps.map((h) => `- ${h.libelle} : ${String(h.valeur).replace('.', ',')} ${h.unite} — ${sourceClient(h.source)}`).join('\n')}\n\n${LEGENDE_H}` : '',
      controle ? `\n${markdownControle(controle, 'programme M06')}` : '',
      `\nPlafond théorique sous hypothèses, pas un projet dessiné. _${MENTION_PROFESSIONNEL}_`,
    ].filter(Boolean).join('\n');
    const blocControle = controle ? blocControleGabarit((c.livres.get('M03')?.blocs ?? []).find((b) => b.type === 'contraintes_reglementaires'), controle, 'programme M06') : null;
    return {
      blocs: [...(blocControle ? [blocControle] : []), texte(md, bati ? `Terrain déjà construit : plafond théorique (${m2(p.sdp_m2)} de SDP sur terrain nu), pas un projet.`
        : plafond ? `Plafond théorique d’emprise × niveaux (hauteur saisie par l’utilisateur) : ${m2(p.sdp_m2)} de SDP, au plus ${p.logements} logements — pas un programme.`
        : `Programme théorique : ${m2(p.sdp_m2)} de SDP, ${p.logements} logements${saisi ? ` (hauteur saisie par l’utilisateur)` : ''}.`)],
      artefacts: [`programme:${f.idu}:${Math.round(p.sdp_m2)}`],
      donnees: {
        sdp_m2: p.sdp_m2, shab_m2: p.shab_m2, logements: p.logements, ...(bati ? { terrain_bati: true, plafond_theorique: true } : {}),
        ...(saisi ? { hauteur_saisie: true, niveaux_saisis: saisi.niveaux, hauteur_saisie_m: saisi.hauteur_m, source_sdp: saisi.source } : {}),
        ...(plafond ? { plafond_theorique: true, logements_au_plus: p.logements } : {}),
        // FAISA-SUITE-1 (F-6, interrupteur COPILOT_LOGEMENTS_UNIQUE ; éteint : clé absente) : trace du nombre de logements.
        ...(logementsUniqueActif((k) => (typeof Deno !== 'undefined' ? Deno.env.get(k) : undefined)) ? { logements_trace: traceLogements(nombreLogementsUnique({ sdpM2: p.sdp_m2, ratioShabSdp: p.ratio_shab_sdp })!) } : {}),
        ...(lue ? { hauteur_lue: true, niveaux_lus: lue.niveaux, hauteur_lue_m: lue.hauteur_m, source_sdp: lue.source, references_hauteur: [...lue.references] } : {}),
        ...(alerteEmprise ? { emprise_non_bornee: true, emprise_part_terrain_pct: alerteEmprise.part_terrain_pct, emprise_regles_non_lues: [...alerteEmprise.regles_non_lues] } : {}),
        ...(controle ? { controle_gabarit: { depassements: controle.depassements, non_controles: controle.non_controles, message: controle.message, alertes: controle.alertes.map((a) => ({ champ: a.champ, nature: a.nature, message: a.message })) } } : {}),
      },
    } satisfies ResultatModule;
  });
}

const arr2 = (v: number) => Math.round(v * 100) / 100;

/**
 * PARCOURS-INTEGRATION-8 — bilan programme complet de M13 au foncier = charge foncière admissible, dans la forme de la
 * sortie `calculer_bilan_financier` en mode programme (`chat_bilan_vente_v1`, champs relus par bilanDepuisSortie du site,
 * sans `a_citer` ni `chiffres_entree` pour rester compact). MÊME moteur (bilanProgramme) et MÊMES entrées que M13 ; la
 * charge foncière est marquée « outil » avec sa source (jamais un prix de terrain négocié). null si le moteur ne rend pas
 * exactement le CA, le coût et le résultat affichés par M13 (aucun second bilan différent). Pure.
 */
export function bilanProgrammeAuFoncierAdmissible(p: EntreesProgramme, chargeFonciere: number, margeCiblePct: number, affiche: { readonly ca_ht_eur: number; readonly cout_total_eur: number; readonly resultat_eur: number }): Record<string, unknown> | null {
  if (!(chargeFonciere > 0)) return null;
  const r = bilanProgramme({
    ...p, foncierEur: chargeFonciere,
    provenances: { ...p.provenances, foncierEur: 'outil' },
    sources: { ...p.sources, foncierEur: `charge foncière admissible calculée par le moteur de bilan Mimmoza (bilan à rebours, marge cible ${String(margeCiblePct).replace('.', ',')} % du CA HT) — ce n’est pas un prix de terrain négocié` },
  });
  if (r.statut !== 'ok' || !r.bilan || !r.scenarios || !r.seuil) return null;
  const b = r.bilan;
  if (b.ca_ht_eur !== affiche.ca_ht_eur || b.cout_total_eur !== affiche.cout_total_eur || b.resultat_eur !== affiche.resultat_eur) return null;
  return {
    status: 'ok', source: 'Moteur de bilan unique Mimmoza — bilan à rebours de la mission à la carte (M13), foncier = charge foncière admissible',
    data: {
      kind: 'chat_bilan_vente_v1', mode: 'programme', titre: p.titre ?? 'Bilan à rebours', base_montants: 'HT', programme: r.programme,
      recettes_detail: b.recettes, recettes_ttc_eur: b.ca_ttc_eur, tva_collectee_eur: b.tva_collectee_eur,
      postes: b.postes.map((x) => ({ label: x.label, montant_eur: x.montant_eur, formule: x.formule })),
      totaux_sections_eur: b.totaux_sections_eur,
      recettes_eur: b.ca_ht_eur, cout_total_eur: b.cout_total_eur, resultat_eur: b.resultat_eur, marge_sur_ca_pct: b.marge_sur_ca_pct,
      seuil_equilibre_recettes_eur: r.seuil.ca_ht_eur, surface_vendable_m2: r.programme.shab_m2, prix_equilibre_m2_eur: r.seuil.prix_equilibre_m2_shab_ht_eur,
      ...(r.seuil.prix_equilibre_libre_m2_ttc_eur !== null ? { prix_equilibre_libre_m2_eur: r.seuil.prix_equilibre_libre_m2_ttc_eur } : {}),
      scenarios: r.scenarios.map((s) => ({ label: s.label, recettes_eur: s.recettes_eur, cout_total_eur: s.cout_total_eur, resultat_eur: s.resultat_eur, marge_sur_ca_pct: s.marge_sur_ca_pct, ecart_resultat_base_eur: s.ecart_resultat_base_eur })),
      hypotheses_detail: r.hypotheses,
      hypotheses_moteur_par_defaut: r.hypotheses_moteur_par_defaut ?? [],
      question_unique: null,
      reserves: [`Bilan à rebours : le prix du terrain retenu est la charge foncière admissible pour une marge cible de ${String(margeCiblePct).replace('.', ',')} % du CA HT, pas un prix négocié. ${MENTION_PROFESSIONNEL}`, ...r.reserves].slice(0, 12),
    },
  };
}

/**
 * CARTE-FONCIER-1 — comparaison du prix d'acquisition SAISI à la charge foncière admissible (bilan M13 de la mission). Pure.
 * `bPa` : bilan du moteur unique au foncier = prix saisi (mêmes entrées que le bilan à rebours).
 */
/** Longueur maximale du titre d'un bloc `synthese_financiere` (contrat `_shared/conversation/blocs.ts`). */
export const TITRE_SYNTHESE_MAX = 120;
/**
 * MISSION-ECARTS-1 (point 2) — titre du bilan M13 ramené dans la limite du contrat des blocs (120 caractères), sans quoi
 * le bloc entier est refusé (« Ce contenu (synthèse financière) n'a pas pu être affiché »). Un titre qui tient est rendu
 * TEL QUEL ; sinon : libellés de tête raccourcis, puis mention de mixité raccourcie, puis coupure avec « … ». Pur.
 */
export function titreSyntheseM13(titre: string): string {
  if (titre.length <= TITRE_SYNTHESE_MAX) return titre;
  let t = titre
    .replace('Bilan promoteur au prix d’acquisition saisi, comparé à la charge foncière admissible', 'Bilan au prix d’acquisition saisi')
    .replace('Bilan promoteur à rebours (charge foncière admissible)', 'Bilan à rebours (charge foncière admissible)')
    .replace('Bilan promoteur au prix d’acquisition saisi', 'Bilan au prix d’acquisition saisi');
  if (t.length > TITRE_SYNTHESE_MAX) t = t.replace(SUFFIXE_TITRE_MIXITE, ' — mixité sociale à vérifier');
  if (t.length > TITRE_SYNTHESE_MAX) t = t.replace(', non vérifié par la faisabilité', ', non vérifié');
  return t.length > TITRE_SYNTHESE_MAX ? `${t.slice(0, TITRE_SYNTHESE_MAX - 1)}…` : t;
}

export function comparaisonPrixFoncier(prix: number, admissible: number, margeCiblePct: number, bPa: { readonly ca_ht_eur: number; readonly cout_total_eur: number; readonly resultat_eur: number }, inatteignable: boolean): {
  avertissement: string; resume: string; markdown: string;
  donnees: { valeur_eur: number; source: string; charge_fonciere_admissible_eur: number; ecart_eur: number; resultat_eur: number; marge_sur_ca_pct: number; ca_ht_eur: number; cout_total_eur: number; marge_cible_pct: number };
} {
  const ecart = Math.round(admissible - prix);
  const marge = arr2((bPa.resultat_eur / bPa.ca_ht_eur) * 100);
  const pct = (v: number) => `${String(v).replace('.', ',')} %`;
  const cible = pct(margeCiblePct);
  // MISSION-ECARTS-1 (point 2) : phrase demandée par Albé, mot pour mot (« marge cible de 10 % inatteignable même avec un
  // terrain gratuit »), la charge foncière admissible (0 €) étant dite à côté.
  const sens = inatteignable
    ? `marge cible de ${cible} du CA HT inatteignable même avec un terrain gratuit (charge foncière admissible : ${enEuros(admissible)} HT)`
    : ecart >= 0 ? `prix saisi inférieur de ${enEuros(ecart)} HT à la charge foncière admissible (${enEuros(admissible)} HT, marge cible ${cible} du CA HT)`
    : `prix saisi SUPÉRIEUR de ${enEuros(-ecart)} HT à la charge foncière admissible (${enEuros(admissible)} HT, marge cible ${cible} du CA HT) : la marge cible n’est pas atteinte`;
  const avertissement = `Foncier retenu : ${enEuros(prix)} HT, prix d’acquisition saisi par l’utilisateur ; ${sens} ; marge réelle à ce prix : ${enEuros(bPa.resultat_eur)} HT, soit ${pct(marge)} du CA HT.`;
  const markdown = [
    '### Prix d’acquisition comparé à la charge foncière admissible',
    '| | Montant HT | Source |\n|---|---|---|',
    `| Prix d’acquisition du foncier | ${enEuros(prix)} | saisi par l’utilisateur (configurateur de la mission) |`,
    `| Charge foncière admissible | ${enEuros(admissible)} | calcul Mimmoza (bilan à rebours, marge cible ${cible} du CA HT)${inatteignable ? ' — marge cible inatteignable même avec un terrain gratuit' : ''} |`,
    `| Écart (admissible − prix saisi) | ${ecart >= 0 ? '+' : '−'}${enEuros(Math.abs(ecart))} | ${ecart >= 0 ? 'marge de négociation au-delà de la marge cible' : 'dépassement : la marge cible n’est pas atteinte à ce prix'} |`,
    `| Marge réelle avec ce prix | ${enEuros(bPa.resultat_eur)} (${pct(marge)} du CA HT) | bilan Mimmoza, foncier = prix saisi |`,
    '\nLe chiffre d’affaires, le prix de revient et la marge affichés ci-dessus sont calculés avec le prix d’acquisition saisi ; la charge foncière admissible est le prix du terrain qui donnerait exactement la marge cible.\n',
  ].join('\n');
  return {
    avertissement, markdown,
    resume: `Bilan au prix d’acquisition saisi (${enEuros(prix)} HT) : marge ${enEuros(bPa.resultat_eur)} HT (${pct(marge)} du CA) ; charge foncière admissible ${enEuros(admissible)} HT${inatteignable ? ` — marge cible de ${cible} inatteignable même avec un terrain gratuit` : ''}.`,
    donnees: {
      valeur_eur: prix, source: 'saisi par l’utilisateur (configurateur de la mission)', charge_fonciere_admissible_eur: admissible, ecart_eur: ecart,
      resultat_eur: bPa.resultat_eur, marge_sur_ca_pct: marge, ca_ht_eur: bPa.ca_ht_eur, cout_total_eur: bPa.cout_total_eur, marge_cible_pct: margeCiblePct,
    },
  };
}

/**
 * CARTE-FONCIER-1 — bilan programme complet de M13 au foncier = prix d'acquisition SAISI (même forme que
 * `bilanProgrammeAuFoncierAdmissible`, lu par le « Dossier banque » et l'Excel du site) : la ligne « Prix d'acquisition du
 * terrain » porte la valeur, la provenance « utilisateur » et sa source. null si le moteur ne rend pas exactement les
 * montants affichés par M13 (jamais deux bilans différents). Pure.
 */
export function bilanProgrammeAuPrixSaisi(p: EntreesProgramme, prix: number, admissible: number, margeCiblePct: number, affiche: { readonly ca_ht_eur: number; readonly cout_total_eur: number; readonly resultat_eur: number }): Record<string, unknown> | null {
  if (!(prix > 0)) return null;
  const r = bilanProgramme({
    ...p, foncierEur: prix,
    provenances: { ...p.provenances, foncierEur: 'utilisateur' },
    sources: { ...p.sources, foncierEur: 'prix d’acquisition du foncier saisi par l’utilisateur (configurateur de la mission)' },
  });
  if (r.statut !== 'ok' || !r.bilan || !r.scenarios || !r.seuil) return null;
  const b = r.bilan;
  if (b.ca_ht_eur !== affiche.ca_ht_eur || b.cout_total_eur !== affiche.cout_total_eur || b.resultat_eur !== affiche.resultat_eur) return null;
  return {
    status: 'ok', source: 'Moteur de bilan unique Mimmoza — bilan de la mission à la carte (M13), foncier = prix d’acquisition saisi par l’utilisateur',
    data: {
      kind: 'chat_bilan_vente_v1', mode: 'programme', titre: p.titre ?? 'Bilan promoteur', base_montants: 'HT', programme: r.programme,
      recettes_detail: b.recettes, recettes_ttc_eur: b.ca_ttc_eur, tva_collectee_eur: b.tva_collectee_eur,
      postes: b.postes.map((x) => ({ label: x.label, montant_eur: x.montant_eur, formule: x.formule })),
      totaux_sections_eur: b.totaux_sections_eur,
      recettes_eur: b.ca_ht_eur, cout_total_eur: b.cout_total_eur, resultat_eur: b.resultat_eur, marge_sur_ca_pct: b.marge_sur_ca_pct,
      seuil_equilibre_recettes_eur: r.seuil.ca_ht_eur, surface_vendable_m2: r.programme.shab_m2, prix_equilibre_m2_eur: r.seuil.prix_equilibre_m2_shab_ht_eur,
      ...(r.seuil.prix_equilibre_libre_m2_ttc_eur !== null ? { prix_equilibre_libre_m2_eur: r.seuil.prix_equilibre_libre_m2_ttc_eur } : {}),
      scenarios: r.scenarios.map((s) => ({ label: s.label, recettes_eur: s.recettes_eur, cout_total_eur: s.cout_total_eur, resultat_eur: s.resultat_eur, marge_sur_ca_pct: s.marge_sur_ca_pct, ecart_resultat_base_eur: s.ecart_resultat_base_eur })),
      hypotheses_detail: r.hypotheses,
      hypotheses_moteur_par_defaut: r.hypotheses_moteur_par_defaut ?? [],
      question_unique: null,
      reserves: [`Foncier : prix d’acquisition saisi par l’utilisateur (${enEuros(prix)} HT). Charge foncière admissible pour une marge cible de ${String(margeCiblePct).replace('.', ',')} % du CA HT : ${enEuros(admissible)} HT (écart ${enEuros(Math.round(admissible - prix))}). ${MENTION_PROFESSIONNEL}`, ...r.reserves].slice(0, 12),
    },
  };
}

/**
 * ORDRE-M12-M13-1 — chiffrage lu par M13. Interrupteur COPILOT_MISSION_M13_DEPUIS_M12A éteint (`depuisM12a` faux) : celui
 * de CHIFFRAGE-1 (M12a, sinon M12b ; rien interrupteur COPILOT_MISSION_M13_CHIFFRAGE éteint), à l'identique. Allumé :
 * M12a SEUL (la dépendance substituable du catalogue) — M12b n'est pas une dépendance de M13 ; M12a en panne → barème.
 */
function chiffrageLuParM13(livres: ReadonlyMap<CodeModule, ResultatModule>, chiffrage: boolean, depuisM12a: boolean) {
  if (depuisM12a) return coutDepuisChiffrage(new Map([...livres].filter(([k]) => k !== 'M12b')));
  return chiffrage ? coutDepuisChiffrage(livres) : null;
}

/** ORDRE-M12-M13-1 — repli de M13 sur le barème quand M12a est commandé mais pas utilisable (null : rien à dire). Pure. */
export function repliM13SansM12a(c: Pick<ContexteExecution, 'livres' | 'substituablesNonLivres'>): { avertissement: string; donnees: { module: 'M12a'; raison: string } } | null {
  const panne = c.substituablesNonLivres?.find((x) => x.code === 'M12a');
  const raison = panne ? `non livré (${couper(panne.raison.replace(/^Panne : /, '').replace(/ — Aucun résultat visible[\s\S]*$/, ''), 160)})`
    : c.livres.has('M12a') ? 'livré mais inutilisable pour le bilan (aucun lot chiffré, ou somme des lots différente du total)' : null;
  if (!raison) return null;
  return {
    avertissement: `Coût des travaux : le chiffrage par corps d’état (M12a) commandé dans cette mission est ${raison} — le bilan retombe sur le barème Mimmoza (ratio €/m² de SDP).`,
    donnees: { module: 'M12a', raison },
  };
}

function m13(chiffrage = false, mixite = false, coherence = false, controleCout = false, tresorerie = false, depuisM12a = false): Executeur {
  return (c) => Promise.resolve().then(() => {
    const f = foncierDe(c);
    const g = obj(c.livres.get('M06')?.donnees);
    const sdp = nb(g.sdp_m2);
    if (sdp === null || sdp <= 0) throw new PanneModule('programme absent');
    const marche = obj(c.livres.get('M05')?.donnees);
    // Phase 2 : prix retenu par le préalable (étude M05, paliers élargis, ou prix HT saisi par l'utilisateur).
    const retenu = (c.prealable?.prix ?? null) as PrixNeufRetenu | null;
    const prix = retenu ? retenu.prixEurM2 : nb(marche.prixNeufM2);
    if (prix === null || prix <= 0) {
      throw new PanneModule(c.livres.has('M05')
        ? 'aucune vente d’appartement NEUF dans l’étude de marché DVF : le prix de vente n’est pas estimé depuis l’ancien, le bilan n’est pas calculé'
        : 'aucun prix de vente du neuf (étude de marché non commandée) : le bilan n’est pas calculé');
    }
    // VARIANTE-MISSION-2 (interrupteur COPILOT_VARIANTE_MISSION ; éteint : null, tout ce qui suit est le code d'avant) :
    // M06 porte le programme RETENU (variante de l'utilisateur) → le bilan est calculé sur SA SHAB vendue et SON nombre
    // de logements (source dite), pas sur le ratio SHAB/SDP ni la surface moyenne par défaut.
    const vr = programmeRetenuDeM06(g);
    // LIVRABLES-UX-1 (COPILOT_MISSION_COHERENCE_1 ; éteint : null) : coût des travaux au BARÈME Mimmoza (get_couts_construction,
    // même outil que le chat), sauf chiffrage par corps d'état livré (CHIFFRAGE-1, qui fait foi).
    // ORDRE-M12-M13-1 : M12a seul quand COPILOT_MISSION_M13_DEPUIS_M12A est allumé (éteint : lecture d'avant, identique).
    const coutLu = chiffrageLuParM13(c.livres, chiffrage, depuisM12a);
    const cb = coherence && !coutLu ? coutBaremeDuPrealable(c.prealable) : null;
    // CARTE-PROGRAMME-1 (COPILOT_CARTE_PROGRAMME ; éteint, ou rien de saisi : null, entrées d'avant) : marge cible saisie au
    // configurateur ; programme souhaité (origine « souhaite ») compté comme une donnée de l'utilisateur.
    const mcs = margeCibleDuPrealable(c.prealable);
    const provVr = vr?.origine === 'souhaite' ? 'utilisateur' as const : 'outil' as const;
    const entreesProgramme: EntreesProgramme = {
      titre: `Bilan à rebours — ${terrainNomme(c, f, false)}`, sdpM2: sdp, prixVenteEurM2: prix, foncierEur: null,
      ...(cb ? { coutTravauxEurM2Sdp: cb.valeur } : {}),
      ...(retenu?.base === 'HT' ? { basePrixVente: 'HT' as const } : {}),
      ...(vr ? { shabM2: vr.shab_m2, nombreLogements: vr.logements } : {}),
      taxeAmenagement: { ileDeFrance: estIleDeFrance(f.code_insee) === true },
      // PARCOURS-MISSION-1 : le repère ECLN est une donnée publique tierce (« outil »), ni une étude autour du terrain ni une saisie.
      provenances: { prixVenteEurM2: retenu?.provenance === 'ecln' ? 'outil' : retenu?.provenance ?? 'etude', ...(vr ? { shabM2: provVr, nombreLogements: provVr } : {}), ...(cb ? { coutTravauxEurM2Sdp: 'outil' as const } : {}), ...(mcs !== null ? { margeCiblePct: 'utilisateur' as const } : {}) },
      sources: { prixVenteEurM2: retenu ? retenu.source : `médiane DVF des ventes d’appartements neufs (${tx(marche.refPrixNeuf, 120) ?? 'étude de marché'}, ${nb(marche.transactionsNeuf) ?? '?'} ventes)`, ...(vr ? { shabM2: vr.source_logements, nombreLogements: vr.source_logements } : {}), ...(cb ? { coutTravauxEurM2Sdp: cb.source } : {}), ...(mcs !== null ? { margeCiblePct: SOURCE_MARGE_CIBLE_SAISIE } : {}) },
      ...(mcs !== null ? { margeCiblePct: mcs } : {}),
    };
    // CHIFFRAGE-1 : un chiffrage par corps d'état DÉJÀ livré dans la mission (M12a, sinon M12b) remplace le ratio €/m².
    // Interrupteur éteint, ou aucun chiffrage utilisable : `cout` est null et le bilan est celui d'avant.
    const cout = coutLu;
    // ORDRE-M12-M13-1 (éteint : null) : M12a commandé mais en panne ou inutilisable → barème, et c'est dit.
    const repli = depuisM12a && !cout ? repliM13SansM12a(c) : null;
    // MEP 25 : les MÊMES entrées servent au bilan de M13 et au bilan transmis au dossier banque (bilan_programme).
    const entreesBilan: EntreesProgramme = cout ? entreesAvecChiffrage(entreesProgramme, cout) : entreesProgramme;
    // MIXITE-LLS-1 (interrupteur éteint : `mx` null, code d'avant) : règle de mixité LUE par M03 et seuil atteint → les
    // logements sociaux se vendent au bailleur ; sans prix bailleur saisi, AUCUN bilan (jamais au prix du libre, jamais supposé).
    const mx = mixite ? mixiteDeM03(c) : null;
    let entreesMx = entreesBilan;
    let avertissementMixite: string | null = null;
    // LIVRABLES-UX-1 (COPILOT_MISSION_COHERENCE_1) : mixité citée mais non chiffrée → dit EN TÊTE du bilan (titre, 1er avertissement).
    let mixiteEnTete = false;
    if (mx) {
      const r0 = entreesDepuisProgramme(entreesBilan);
      const L = r0.programme.logements;
      // MIXITE-SUITE-2 : réponse « réhabilitation » au terrain bâti → tranches du cas de la réhabilitation (le plus exigeant, [H] dit).
      const nature = natureProjetDeM06(c);
      const rehabAppl = mx.rehabilitation && nature === 'rehabilitation' ? logementsRehabilitation(mx.rehabilitation, L, r0.programme.sdp_m2) : null;
      if (mx.lue || rehabAppl) {
        // MIXITE-SUITE-1 : seuil en m² de SDP comparé à la SDP du bilan (même calcul que le préalable).
        const exiges = exigesMixiteM13(mx, L, r0.programme.sdp_m2, nature);
        const dRehab = rehabAppl ? `Mixité sociale — cas de la réhabilitation lu au règlement (${mx.rehabilitation!.reference}), appliqué sur votre réponse « réhabilitation » : ${rehabAppl.calcul}` : '';
        if (exiges > 0) {
          const prixBailleur = nb(c.prealable?.[CHAMP_PRIX_BAILLEUR]);
          if (prixBailleur === null || prixBailleur <= 0) {
            throw new PanneModule(rehabAppl
              ? `bilan non calculé : ${exiges} logement(s) social(aux) sur ${L} exigé(s) par le cas de la réhabilitation lu au règlement (${mx.rehabilitation!.reference} : ${rehabAppl.calcul}) ; le prix de vente HT payé par le bailleur (€ HT/m² SHAB ou € HT par logement) n’est pas connu et n’est jamais supposé — donnez-le dans le chat pour calculer le bilan`
              : `bilan non calculé : ${exiges} logement(s) social(aux) sur ${L} exigé(s) par la règle de mixité lue au règlement (${mx.reference} : ${mx.texte}) ; le prix de vente HT payé par le bailleur (€ HT/m² SHAB ou € HT par logement) n’est pas connu et n’est jamais supposé — donnez-le dans le chat pour calculer le bilan`);
          }
          entreesMx = { ...entreesBilan, lls: { nombre: exiges, prixEurM2Ht: prixBailleur }, provenances: { ...(entreesBilan.provenances ?? {}), 'lls.nombre': 'outil' as const } };
          avertissementMixite = rehabAppl
            ? `${dRehab} → ${exiges} logement(s) social(aux) vendus au bailleur à ${String(Math.round(prixBailleur))} € HT/m² SHAB (${typeof c.prealable?.prix_bailleur_source === 'string' ? c.prealable.prix_bailleur_source : 'prix saisi par l’utilisateur'}).`
            : `Mixité sociale lue au règlement (${mx.reference}) : ${exiges} logement(s) social(aux) vendus au bailleur à ${String(Math.round(prixBailleur))} € HT/m² SHAB (${typeof c.prealable?.prix_bailleur_source === 'string' ? c.prealable.prix_bailleur_source : 'prix saisi par l’utilisateur'}).`;
        } else avertissementMixite = rehabAppl ? `${dRehab} → aucun logement social (tranche non atteinte).` : mx.seuilSdp
          ? `Mixité sociale lue au règlement (${mx.reference}) : seuil non atteint (${m2(r0.programme.sdp_m2)} de SDP ; règle : ${libelleSeuilSdp(mx.seuilSdp)}) — aucun logement social.`
          : `Mixité sociale lue au règlement (${mx.reference}) : seuil non atteint (${L} logements) — aucun logement social.`;
      } else if (coherence) { avertissementMixite = avertissementMixiteEnTete(mx.texte); mixiteEnTete = true; }
      else avertissementMixite = `Mixité sociale ${mx.texte} : le bilan compte TOUS les logements au prix du libre tant que la règle n’est pas vérifiée — jamais « confirmée ».`;
      // MIXITE-SUITE-1 : cas de la réhabilitation lu au règlement, signalé (la mission ne sait pas si le projet en est une).
      // MIXITE-SUITE-2 : réponse « construction neuve » (ou démolition-reconstruction) → non appliqué, dit ; appliqué → rien à ajouter.
      if (mx.rehabilitation && !rehabAppl) avertissementMixite = nature === 'construction_neuve'
        ? `${avertissementMixite} Mixité sociale : cas de la réhabilitation lu (${mx.rehabilitation.reference}) — non appliqué, construction neuve (réponse de l’utilisateur).`
        : `${avertissementMixite} Mixité sociale : ${rehabilitationNonAppliquee(mx.rehabilitation)} (précisez-le dans le chat).`;
    }
    const r = entreesDepuisProgramme(entreesMx);
    if (r.manques.length) throw new PanneModule(`bilan incomplet : ${r.manques.join(' ; ')}`);
    const inv = chargeFonciereMaximale(r.entrees);
    if (inv.chargeFonciereMax === null) throw new PanneModule(`charge foncière non calculable : ${inv.motif ?? 'bilan incomplet'}`);
    const x = inv.chargeFonciereMax;
    const brut = calculerBilanUnique({ ...r.entrees, foncier: { ...r.entrees.foncier, prixEur: x } });
    const b = arrondirBilan(brut);
    // Défauts documentés du moteur appliqués aux postes non fournis (même filtre que bilanProgramme, BILAN-2).
    const defautsMoteur = brut.hypotheses.filter((h) => h.source === 'defaut' && !/^tva|plafondAvantLivraison|fraisStructure|coefficientRegional/.test(h.cle) && h.valeur !== 0);
    if (!(b.ca_ht_eur > 0)) throw new PanneModule('chiffre d’affaires nul');
    const ref = `mission-carte:${f.idu}#M13`;
    const ch = (valeur: number, cle: string, unite: Chiffre['unite'] = 'EUR'): Chiffre => ({ valeur, unite, source: 'calcule', ref: `${ref}.${cle}` });
    const inatteignable = x === 0 && !!inv.motif;
    // CARTE-FONCIER-1 (interrupteur COPILOT_CARTE_PRIX_FONCIER ; éteint, ou aucun prix saisi : `pa` null, code d'avant) : le
    // prix d'acquisition SAISI au configurateur devient le foncier du bilan affiché ; la charge foncière admissible (bilan à
    // rebours ci-dessus, inchangé) et l'écart restent dits. Même moteur, mêmes entrées : seul le prix du terrain change.
    const pa = prixFoncierDuPrealable(c.prealable);
    const bPa = pa ? arrondirBilan(calculerBilanUnique({ ...r.entrees, foncier: { ...r.entrees.foncier, prixEur: pa.valeur_eur } })) : null;
    const comparaison = pa && bPa ? comparaisonPrixFoncier(pa.valeur_eur, x, inv.margeCiblePctCa, bPa, inatteignable) : null;
    const bb = bPa ?? b;
    const taux = arr2((bb.resultat_eur / bb.ca_ht_eur) * 100);
    // VARIANTE-MISSION-2 : « plafond » contre « retenu », dit dans les avertissements, le texte et les données.
    const plafondDit = vr ? `${vr.plafond.logements !== null ? `${vr.plafond.logements} logements, ` : ''}${vr.plafond.sdp_m2 !== null ? m2(vr.plafond.sdp_m2) : 'SDP non calculée'} de SDP` : '';
    const souhaitRefuse = avertissementSouhaitNonRetenu(g);
    // MISSION-SUITE-1 (COPILOT_MISSION_M13_SANS_M06 ; éteint : jamais présent) : M06 non livré, programme souhaité seul.
    const sm6 = vr ? sansM06De(g) : null;
    const avertissementsVariante = sm6 ? [] : souhaitRefuse ? [souhaitRefuse] : vr ? [
      `Programme du bilan : ${vr.origine === 'souhaite' ? 'programme SOUHAITÉ par vous au configurateur' : `variante ${vr.code} RETENUE par vous`} (${r.programme.logements} logements, ${m2(r.programme.sdp_m2)} de SDP, ${m2(r.programme.shab_m2)} de SHAB vendue) — pas le plafond calculé par M06 (${plafondDit}).`,
      ...(vr.logements_sociaux > 0 && entreesMx === entreesBilan ? [mentionSociauxNonComptes(vr)] : []),
    ] : [];
    // CHIFFRAGE-1 : source du coût et écart avec le ratio (null interrupteur éteint ou sans chiffrage).
    // ORDRE-M12-M13-1 (allumé seulement) : l'écart est mesuré contre le BARÈME que M13 aurait pris sans M12a (même préalable),
    // pas contre le ratio par défaut du moteur ; éteint : comparaison d'avant.
    const cbEcart = depuisM12a && cout && coherence ? coutBaremeDuPrealable(c.prealable) : null;
    const entreesRatio: EntreesProgramme = cbEcart
      ? { ...entreesProgramme, coutTravauxEurM2Sdp: cbEcart.valeur, provenances: { ...entreesProgramme.provenances, coutTravauxEurM2Sdp: 'outil' as const }, sources: { ...entreesProgramme.sources, coutTravauxEurM2Sdp: cbEcart.source } }
      : entreesProgramme;
    const ajout = cout ? ajoutsM13(cout, ecartAvecRatio(entreesRatio, cout, x)) : null;
    // CHIFFRAGE-CONTROLE-1 (interrupteur éteint : null, M13 d'avant) : coût retenu comparé à la fourchette de référence,
    // marge rejouée au foncier affiché, charge foncière au centre de la fourchette. Aucun montant affiché ne change.
    const ctrl = controleCout && !inatteignable ? controleCoutM13({
      entrees: entreesMx, bilan: bb, foncierEur: bPa ? pa!.valeur_eur : x, rebours: !bPa,
      niveaux: niveauxDuProgramme(c.livres as never),
      // PLANS-MOTEUR-2 : un chiffrage tiré de la maquette proposée est une estimation au BARÈME (±20 %) : il est contrôlé
      // comme un ratio (marge rejouée, charge foncière au centre ; zone ABC lue dans le barème du préalable), il ne fait
      // pas foi. Chiffrage du service moteur, ou aucun chiffrage : entrée d'avant.
      ...(cout && chiffrageAuBareme(cout.retour.reference)
        ? { sourceCout: (coherence ? coutBaremeDuPrealable(c.prealable)?.source : null) ?? null, chiffrageParLot: false, chiffrageAuBareme: true, ...alignementM13(cout) }
        : { sourceCout: cb?.source ?? null, chiffrageParLot: !!cout }),
    }) : null;
    const bloc: BlocSyntheseFinanciere = {
      type: 'synthese_financiere',
      // CARTE-PROGRAMME-1 : programme souhaité dit « — 12 logements souhaités » (titre ≤ 120 caractères) ; variante : d'avant.
      // MISSION-ECARTS-1 (point 2) : le contrat du bloc limite le titre à 120 caractères ; au-delà (prix saisi + programme
      // souhaité + mixité en tête : 175 caractères le 18/12 à Ascain), TOUT le bloc était refusé à l'affichage. Le titre est
      // désormais resserré (titreSyntheseM13) ; un titre qui tenait déjà reste identique.
      titre: titreSyntheseM13(sm6 ? `${comparaison ? 'Bilan promoteur au prix d’acquisition saisi' : 'Bilan promoteur à rebours'} — votre programme (${vr!.logements} logements), non vérifié par la faisabilité`.slice(0, 200)
        : `${comparaison ? `Bilan promoteur au prix d’acquisition saisi, comparé à la charge foncière admissible${vr ? (vr.origine === 'souhaite' ? ` — ${vr.logements} logements souhaités` : ` — programme retenu : variante ${vr.code}`) : ''}`
        : vr ? `Bilan promoteur à rebours (charge foncière admissible) — ${vr.origine === 'souhaite' ? `${vr.logements} logements souhaités` : `programme retenu : variante ${vr.code}`}` : 'Bilan promoteur à rebours (charge foncière admissible)'}${mixiteEnTete ? SUFFIXE_TITRE_MIXITE : ''}`.slice(0, 200)),
      base: 'HT',
      ca: ch(bb.ca_ht_eur, 'ca_ht_eur'), prixRevient: ch(bb.cout_total_eur, 'cout_total_eur'), marge: ch(bb.resultat_eur, 'resultat_eur'),
      tauxMarge: ch(taux, 'marge_sur_ca_pct', 'PCT'),
      repartitionCouts: bb.postes.filter((p) => p.montant_eur !== 0).slice(0, 30).map((p, n) => ({
        cle: `poste-${n + 1}`, libelle: p.label.slice(0, 80), montant: { valeur: p.montant_eur, unite: 'EUR' as const, source: 'calcule' as const, ref: `${ref}.postes.${n}` },
      })),
      reference: { moteur: 'bilan-unique', ref, version: 1 },
      statut: 'brouillon',
      avertissements: [
        ...(sm6 ? [avertissementSansM06(sm6)] : []),
        // LIVRABLES-UX-1 : mixité non chiffrée en PREMIER (éteint : jamais).
        ...(mixiteEnTete && avertissementMixite ? [avertissementMixite] : []),
        comparaison ? comparaison.avertissement
        : inatteignable
          ? `Même avec un terrain gratuit, la marge cible de ${inv.margeCiblePctCa} % du CA n’est pas atteinte : l’opération ne tient pas avec ces hypothèses.`
          : mcs !== null ? `Charge foncière admissible : ${enEuros(x)} HT pour une marge cible de ${String(inv.margeCiblePctCa).replace('.', ',')} % du CA HT (${SOURCE_MARGE_CIBLE_SAISIE}).`
          : `Charge foncière admissible : ${enEuros(x)} HT pour une marge cible de ${inv.margeCiblePctCa} % du CA HT${inv.margeCibleSource === 'defaut' ? ' (hypothèse par défaut [H] ; donnez votre marge cible dans le chat pour la changer)' : ''}.`,
        retenu?.base === 'HT'
          ? `Prix de vente : ${String(Math.round(prix))} €/m² SHAB HT, saisi par l’utilisateur.`
          : retenu?.provenance === 'ecln'
            // PARCOURS-MISSION-1 (PC-B, D-1) : repère présenté comme tel, jamais comme un prix observé autour du terrain.
            ? `Prix de vente : ${retenu.libelle ?? 'moyenne départementale ECLN'}, ${String(Math.round(prix))} €/m² TTC hors parking (${retenu.perimetre}, appartements neufs réservés, SDES) — aucune vente de neuf exploitable autour du terrain ; converti en HT par le calcul ; remplacez-le par votre prix au configurateur.`
            : `Prix de vente : médiane DVF du neuf, ${String(Math.round(prix))} €/m² SHAB${retenu && retenu.perimetre !== '2 km, 24 mois' ? ` (périmètre élargi : ${retenu.perimetre})` : ''}, considéré comme TTC (hypothèse [H]) et converti en HT par le calcul.`,
        // LIVRABLES-UX-1 : provenance de la marge cible (éteint : jamais) ; coût au barème dit avec sa source.
        ...(coherence ? [provenanceMargeCible(inv.margeCiblePctCa, inv.margeCibleSource)] : []),
        ...(cb ? [`Coût des travaux : ${String(Math.round(cb.valeur))} €/m² SDP HT — ${cb.source}.`] : []),
        ...(repli ? [repli.avertissement] : []),
        ...(ctrl ? [ctrl.avertissement] : []),
        ...avertissementsVariante,
        ...(avertissementMixite && !mixiteEnTete ? [avertissementMixite] : []),
        ...(ajout ? ajout.avertissements : []),
        ...(obj(c.livres.get('M06')?.donnees).hauteur_saisie === true ? [`Programme calculé avec une hauteur saisie par l’utilisateur (${String(obj(c.livres.get('M06')?.donnees).niveaux_saisis ?? '?')} niveau(x)) : le PLU lu n’en donne pas.`] : []),
        // MISSION-M06-1 : jamais présent interrupteur éteint.
        ...(obj(c.livres.get('M06')?.donnees).regles_declarees === true ? [`Programme calculé avec une hauteur (${String(obj(c.livres.get('M06')?.donnees).niveaux_declares ?? '?')} niveau(x)) et une emprise ${MENTION_DECLARE} : aucune règle chiffrée lue par Mimmoza (M03 à compléter).`] : []),
        ...(obj(c.livres.get('M06')?.donnees).programme_confirme === true
          ? [`Terrain déjà construit — projet confirmé par l’utilisateur : ${String(obj(c.livres.get('M06')?.donnees).projet_libelle ?? 'programme saisi')}, ${m2(sdp)} de SDP.`]
          : obj(c.livres.get('M06')?.donnees).terrain_bati === true ? ['Terrain déjà construit : bilan calculé sur le plafond théorique d’un terrain nu, pas sur un projet.'] : []),
        ...(noteUnite(c, f) ? [noteUnite(c, f)] : []),
        // VARIANTE-MISSION-2 : avec une variante, une réserve du moteur de moins par avertissement ajouté (10 au plus, mention gardée).
        ...r.avertissements.slice(0, Math.max(1, 3 - avertissementsVariante.length)),
        MENTION_PROFESSIONNEL,
      ].map((a) => couper(a, 300)).slice(0, coherence ? 99 : 10).filter((a, _i, t) => !coherence || t.length <= 10 || a !== couper(MENTION_PROFESSIONNEL, 300))
        // LIVRABLES-UX-1 (allumé) : 10 au plus, la mention « à valider par un professionnel » toujours gardée en dernier.
        .slice(0, 10).map((a, i, t) => (coherence && i === t.length - 1 && t.length === 10 && !t.includes(couper(MENTION_PROFESSIONNEL, 300)) ? couper(MENTION_PROFESSIONNEL, 300) : a)),
      resume: comparaison ? comparaison.resume
        : inatteignable ? 'Bilan à rebours : marge cible inatteignable même avec un terrain gratuit.' : `Charge foncière admissible ${enEuros(x)} HT (moteur de bilan Mimmoza).`,
    };
    const hyps = r.hypotheses.filter((h) => h.provenance !== 'utilisateur');
    const md = [
      ...(comparaison ? [comparaison.markdown] : []),
      ...(sm6 ? [markdownSansM06(sm6, r.programme)] : vr ? [
        `### Programme du bilan : retenu (${libelleRetenu(vr)}), pas le plafond`,
        `| | Plafond calculé | Programme retenu (${libelleRetenu(vr)}) — base de ce bilan |\n|---|---|---|`,
        `| Surface de plancher (SDP) | ${vr.plafond.sdp_m2 !== null ? m2(vr.plafond.sdp_m2) : 'non calculée'} | ${m2(r.programme.sdp_m2)} |`,
        `| Surface habitable vendue (SHAB) | ${vr.plafond.shab_m2 !== null ? m2(vr.plafond.shab_m2) : 'non calculée'} | ${m2(r.programme.shab_m2)} |`,
        `| Logements | ${vr.plafond.logements ?? 'non calculé'} | ${r.programme.logements} |`,
        `\nLe chiffre d’affaires, les coûts et la charge foncière admissible ci-dessus sont calculés sur le programme RETENU. Aucun bilan n’est calculé sur le plafond dans cette mission.${vr.logements_sociaux > 0 ? `\n\n**${mentionSociauxNonComptes(vr)}**` : ''}\n`,
      ] : []),
      '### Hypothèses du bilan',
      '| Hypothèse | Valeur | Source |\n|---|---|---|',
      ...hyps.slice(0, 20).map((h) => `| ${h.libelle} | ${String(h.valeur).replace('.', ',')} ${h.unite} | ${couper(sourceClient(h.source).replace(/\|/g, '/'), 300)} |`),
      ...defautsMoteur.slice(0, 15).map((h) => `| ${h.libelle} | ${String(h.valeur ?? '—').replace('.', ',')} ${h.unite} | [H] valeur par défaut du bilan Mimmoza |`),
      `\nFormule : ${inv.formule.replace('par dichotomie sur le moteur unique (tolérance 1 centime)', 'recherché par approximations successives, au centime près')}.`,
      `\n_${MENTION_PROFESSIONNEL}_ Les hypothèses marquées [H] sont des valeurs par défaut documentées, à remplacer par les vôtres.`,
      ...(ajout ? [`\n${ajout.markdown}`] : []),
      ...(ctrl ? [`\n${ctrl.markdown}`] : []),
    ].join('\n');
    return {
      blocs: [bloc, texte(md, 'Hypothèses du bilan, avec leur source.')],
      artefacts: [`bilan:${f.idu}:${Math.round(x)}`],
      donnees: {
        charge_fonciere_admissible_eur: x, resultat_eur: b.resultat_eur,
        // PARCOURS-MISSION-1 : origine du prix de sortie, reprise par le dossier de financement (M17).
        prix_vente_provenance: retenu?.provenance ?? 'etude', prix_vente_eur_m2: prix, prix_vente_base: retenu?.base ?? 'TTC',
        ...(retenu?.provenance === 'ecln' ? { prix_vente_libelle: `${retenu.libelle ?? 'moyenne départementale ECLN'}, ${retenu.perimetre}` } : {}),
        // VARIANTE-MISSION-2 : programme sur lequel CE bilan est calculé (relu par M17 : même programme exigé) et plafond de M06.
        ...(vr ? { programme_retenu: { variante: vr.code, sdp_m2: r.programme.sdp_m2, shab_m2: r.programme.shab_m2, logements: r.programme.logements, logements_sociaux: vr.logements_sociaux, logements_sociaux_au_prix_bailleur: false }, programme_plafond: vr.plafond } : {}),
        // PARCOURS-INTEGRATION-8 : bilan programme COMPLET au foncier = charge foncière admissible (même moteur, mêmes
        // entrées), transmis au site par `projet_mission` pour que le « Dossier banque » du chat porte le bilan de la
        // mission (avant : « bilan non renseigné » alors que M13 était livré). Absent si la marge cible est inatteignable
        // (terrain à 0 €) ou si le moteur rend d'autres montants que ceux affichés par M13 (jamais deux bilans différents).
        // CARTE-FONCIER-1 : prix saisi → le bilan transmis (dossier banque, Excel) porte ce foncier et sa source.
        ...(() => { const bp = pa && bPa ? bilanProgrammeAuPrixSaisi(entreesMx, pa.valeur_eur, x, inv.margeCiblePctCa, bPa) : inatteignable ? null : bilanProgrammeAuFoncierAdmissible(entreesMx, x, inv.margeCiblePctCa, b); return bp ? { bilan_programme: bp } : {}; })(),
        ...(comparaison ? { prix_acquisition_foncier: comparaison.donnees } : {}),
        // CARTE-PROGRAMME-1 : marge cible saisie au configurateur (éteint ou rien de saisi : clé absente).
        ...(mcs !== null ? { marge_cible_saisie: { pct_ca: mcs, source: SOURCE_MARGE_CIBLE_SAISIE } } : {}),
        ...(avertissementMixite ? { mixite_sociale: avertissementMixite } : {}),
        ...(ajout ? ajout.donnees : {}),
        ...(repli ? { cout_travaux_repli: repli.donnees } : {}),
        ...(ctrl ? { controle_cout: ctrl.controle, ...(ctrl.charge_fonciere_au_central_eur !== undefined ? { charge_fonciere_au_centre_fourchette_eur: ctrl.charge_fonciere_au_central_eur } : {}) } : {}),
        ...(sm6 ? { programme_non_verifie: { sans_m06: true, raison_m06: sm6.raison } } : {}),
        // M17-RESERVE-1 (COPILOT_MISSION_M13B_TRESORERIE ; éteint : clé absente) : entrées exactes du bilan transmis, pour M13b.
        // M13B-FONCIER-1 : prix saisi → bilan AU PRIX SAISI transmis même si la charge admissible est 0 (avant : rien, M13b en panne).
        ...(tresorerie && (pa && bPa ? true : !inatteignable) ? entreesTresorerieDeM13(entreesMx, pa && bPa ? pa.valeur_eur : x, !!(pa && bPa)) : {}),
      },
    } satisfies ResultatModule;
  });
}

export interface OptionsExecuteursReels {
  readonly appeler: AppelerOutil;
  /** Adresse du terrain (validation du configurateur). */
  readonly adresse: string | null;
  /** Exécutants de modules NON branchés ici (M17, M18…), fournis par une branche ; ne remplacent jamais un module branché. */
  readonly extensions?: Executeurs;
  /** Phase 2 : lecture du bâti existant de la parcelle (M01) ; absente : rien n'est lu (comportement d'avant). */
  readonly lireBati?: (idu: string) => Promise<BatiParcelle | null>;
  /**
   * PARCOURS-MISSION-1 (PC-A) : accès au cadastre (API Carto) et au référentiel des communes pour un terrain désigné par
   * sa référence cadastrale. Absent : M01 passe toujours par get_parcelle_depuis_adresse (comportement d'avant).
   */
  readonly chercherCadastre?: Chercher;
  /** PARCOURS-INTEGRATION-1 (2 e) : défaut = interrupteur COPILOT_MISSION_PLAFOND_SAISI (éteint). */
  readonly plafondSaisi?: boolean;
  /** MULTI-PARCELLES-1 : défaut = interrupteur COPILOT_MISSION_MULTI_PARCELLES (éteint). */
  readonly multiParcelles?: boolean;
  /** PARCOURS-INTEGRATION-2 : défaut = interrupteur COPILOT_URBA_CHIFFRES (éteint). */
  readonly urbaChiffres?: boolean;
  /** MISSION-M06-1 : défaut = interrupteur COPILOT_MISSION_M06_QUESTION (éteint). */
  readonly m06Question?: boolean;
  /** FAISA-URBA-1 (U8) : défaut = interrupteur COPILOT_URBA_FICHE_RELECTURE (éteint). */
  readonly ficheRelecture?: boolean;
  /** FAISA-URBA-1 (F3) : défaut = interrupteur COPILOT_FAISA_GARDE_EMPRISE (éteint). */
  readonly gardeEmprise?: boolean;
  /** FICHE-DOCUMENT-1 : défaut = interrupteur COPILOT_FICHE_RELECTURE_DOCUMENT (éteint) ; sans effet sans la fiche. */
  readonly ficheDocument?: boolean;
  /** MISSION-EXECUTANTS-1 : lecture des interrupteurs de M08 / M09 / M12 ; défaut : environnement de la fonction. */
  readonly lire?: (k: string) => string | undefined;
  /** FACTURE-SOURCE-1 : M04 déclare sa couverture (défaut : interrupteur COPILOT_REMBOURSEMENT_COUVERTURE, éteint). */
  readonly remboursementCouverture?: boolean;
  /** CHIFFRAGE-1 : défaut = interrupteur COPILOT_MISSION_M13_CHIFFRAGE (éteint). */
  readonly m13Chiffrage?: boolean;
  /** ORDRE-M12-M13-1 : défaut = interrupteur COPILOT_MISSION_M13_DEPUIS_M12A (éteint). */
  readonly m13DepuisM12a?: boolean;
  /** LIVRABLES-UX-1 : défaut = interrupteur COPILOT_MISSION_COHERENCE_1 (éteint). */
  readonly coherence?: boolean;
  /** CHIFFRAGE-CONTROLE-1 : défaut = interrupteur COPILOT_CHIFFRAGE_CONTROLE (éteint). */
  readonly chiffrageControle?: boolean;
  /** M01-COMMUNE-1 : défaut = interrupteur COPILOT_M01_COMMUNE_GARDEE (éteint). */
  readonly communeGardee?: boolean;
  /** MIXITE-LLS-1 : défaut = interrupteur COPILOT_URBA_MIXITE (éteint). */
  readonly urbaMixite?: boolean;
  /** CARTE-PROGRAMME-1 : défaut = interrupteur COPILOT_CARTE_PROGRAMME (éteint : exécutant de M06 d'avant). */
  readonly carteProgramme?: boolean;
  /** FIABILITE-M06-M13-1 : défaut = interrupteur COPILOT_MISSION_M06_M13_ROBUSTES (éteint : panne de M06 d'avant). */
  readonly m06m13Robustes?: boolean;
  /** PLANS-MOTEUR-2 : propriétaire de la mission (dossier des fichiers) ; lu seulement COPILOT_MISSION_PLANS_MAQUETTE allumé. */
  readonly plansMaquette?: OptionsPlansMaquette;
  /** M17-RESERVE-1 : défaut = interrupteur COPILOT_MISSION_M17_SOUS_RESERVE (éteint). */
  readonly m17SousReserve?: boolean;
  /** M17-RESERVE-1 : défaut = interrupteur COPILOT_MISSION_M13B_TRESORERIE (éteint). */
  readonly m13bTresorerie?: boolean;
}

/** MIXITE-LLS-1 — SEULE la valeur exacte « actif » allume la mixité lue dans M03 / M13. */
export function urbaMixiteActif(lire: (k: string) => string | undefined = (k) => (typeof Deno !== 'undefined' ? Deno.env.get(k) : undefined)): boolean {
  return valeurInterrupteur(lire, 'COPILOT_URBA_MIXITE') === 'actif';
}
/** MIXITE-LLS-1 — prix HT/m² SHAB payé par le bailleur, rendu par le préalable de M13 (MIXITE-SUITE-1 : prealableMixiteM13) ; jamais supposé. */
export { CHAMP_PRIX_BAILLEUR };
/** MIXITE-LLS-1 — règle de mixité transmise par M03 : part LUE (statut « extraite », seuil en logements) ou état non lu. Pure. */
interface MixiteM03 { lue: number | null; seuil: number | null; arrondi: 'superieur' | 'inferieur' | 'plus_proche' | null; reference: string; texte: string; seuilSdp?: SeuilSdp | null; rehabilitation?: TrancheRehabilitation | null }
function mixiteDeM03(c: { livres: ReadonlyMap<CodeModule, ResultatModule> }): MixiteM03 | null {
  const m = obj(obj(c.livres.get('M03')?.donnees).mixite);
  if (m.cle !== 'mixite_sociale') return null;
  const ci = obj(m.citation);
  const reference = [tx(ci.article, 80), nb(ci.page) !== null ? `p. ${nb(ci.page)}` : null].filter(Boolean).join(', ') || 'référence non repérée';
  const seuil = obj(m.seuil);
  // MIXITE-SUITE-1 : seuil en m² de SDP admis (comparé à la SDP du programme par exigesMixiteM13).
  const sSdp = seuilSdpDe(m.seuil);
  const lue = m.statut === 'extraite' && nb(m.part_pct) !== null && (seuil.unite !== 'm2_sdp' || sSdp) ? nb(m.part_pct) : null;
  const arrondi = m.arrondi === 'superieur' || m.arrondi === 'inferieur' || m.arrondi === 'plus_proche' ? m.arrondi : null;
  const texte = lue !== null
    ? `${String(lue).replace('.', ',')} %${nb(seuil.a_partir_de_logements) !== null ? ` dès ${nb(seuil.a_partir_de_logements)} logements` : sSdp ? ` ${libelleSeuilSdp(sSdp)}` : ''}${arrondi ? `, arrondi à l’entier ${arrondi === 'superieur' ? 'supérieur' : arrondi === 'inferieur' ? 'inférieur' : 'le plus proche'}` : ', arrondi supérieur [H]'}`
    : m.statut === 'non_trouvee' ? 'non trouvée dans les pages lues du règlement' : `${m.statut === 'ambigue' ? 'ambiguë' : 'à vérifier'}${tx(m.raison, 160) ? ` (${tx(m.raison, 160)})` : ''}`;
  const rehab = trancheRehabilitationDe(m);
  return { lue, seuil: lue !== null ? nb(seuil.a_partir_de_logements) : null, arrondi, reference, texte, ...(sSdp && lue !== null ? { seuilSdp: sSdp } : {}), ...(rehab ? { rehabilitation: rehab } : {}) };
}

/**
 * MIXITE-SUITE-2 — réponse de l'utilisateur à la question du terrain bâti, lue dans M06 confirmé : « réhabilitation », ou
 * « construction neuve » (démolition-reconstruction comprise). null : pas de réponse de ce type. Pure.
 */
function natureProjetDeM06(c: { livres: ReadonlyMap<CodeModule, ResultatModule> }): 'rehabilitation' | 'construction_neuve' | null {
  const g = obj(c.livres.get('M06')?.donnees);
  if (g.programme_confirme !== true) return null;
  return g.projet === 'rehabilitation' ? 'rehabilitation' : g.projet === 'construction_neuve' || g.projet === 'demolition_reconstruction' ? 'construction_neuve' : null;
}

/** MIXITE-SUITE-1 — logements sociaux exigés par la règle lue de M03 (seuil en logements ou en m² de SDP). Pure. */
function exigesMixiteM13(mx: MixiteM03, logements: number, sdpM2: number | null, nature: 'rehabilitation' | 'construction_neuve' | null = null): number {
  // MIXITE-SUITE-2 : réhabilitation répondue → tranches du cas de la réhabilitation (le plus exigeant des deux, [H] dit).
  if (mx.rehabilitation && nature === 'rehabilitation') return logementsRehabilitation(mx.rehabilitation, logements, sdpM2).exiges ?? 0;
  if (mx.lue === null) return 0;
  if (mx.seuilSdp) {
    const at = seuilSdpAtteint(mx.seuilSdp, sdpM2);
    if (at === null) throw new PanneModule(`bilan non calculé : seuil de mixité sociale en surface de plancher (${libelleSeuilSdp(mx.seuilSdp)}, ${mx.reference}) et SDP du programme non connue — à vérifier`);
    if (!at) return 0;
  } else if (mx.seuil !== null && logements < mx.seuil) return 0;
  return logementsSociauxExiges(logements, mx.lue, mx.arrondi);
}

/**
 * MIXITE-SUITE-1 — préalable de M13 (interrupteur COPILOT_URBA_MIXITE ; éteint : jamais posé). Après le prix du neuf
 * (préalable d'avant, inchangé) : si la règle de mixité LUE par M03 exige des logements sociaux pour le programme de M06,
 * la mission ATTEND le prix HT payé par le bailleur (€ HT/m² SHAB ou € HT par logement, converti par la SHAB moyenne du
 * programme). « Je ne sais pas » : rien n'est rendu, M13 lève sa panne d'avant (remboursée). Jamais de prix supposé.
 */
export function prealableMixiteM13(base: Prealable): Prealable {
  return async (c) => {
    const mx = mixiteDeM03(c);
    let pre: Awaited<ReturnType<Prealable>>;
    try {
      pre = await base(c);
    } catch (e) {
      // MIXITE-SUITE-2 : terrain déjà bâti (M06) ET cas de la réhabilitation lu → même question unique, avec
      // « réhabilitation / construction neuve » en réponses possibles (la règle appliquée au bilan en dépend).
      if (mx?.rehabilitation && e instanceof SaisieRequise && e.demande.champ === CHAMP_PROJET_BATI) throw questionProjetBatiMixite(e, mx.rehabilitation, c.saisies[CHAMP_PROJET_BATI]);
      throw e;
    }
    const rehabDite = !!mx?.rehabilitation && natureProjetDeM06(c) === 'rehabilitation';
    if (!mx || (mx.lue === null && !rehabDite)) return pre;
    const g = obj(c.livres.get('M06')?.donnees);
    const sdp = nb(g.sdp_m2);
    if (sdp === null || sdp <= 0) return pre; // M13 lèvera « programme absent », comme avant.
    const vr = programmeRetenuDeM06(g);
    const prog = entreesDepuisProgramme({ sdpM2: sdp, foncierEur: null, ...(vr ? { shabM2: vr.shab_m2, nombreLogements: vr.logements } : {}) }).programme;
    let exiges: number;
    try { exiges = exigesMixiteM13(mx, prog.logements, prog.sdp_m2, natureProjetDeM06(c)); } catch { return pre; } // M13 dira la panne.
    if (exiges <= 0) return pre;
    const saisi = prixBailleurDesSaisies(c.saisies[CHAMP_PRIX_BAILLEUR]);
    if (saisi && 'inconnu' in saisi) return pre;
    if (saisi) {
      const m2Shab = saisi.unite === 'm2_shab' ? saisi.valeur : prog.shab_m2 > 0 && prog.logements > 0 ? Math.round(saisi.valeur * prog.logements / prog.shab_m2 * 100) / 100 : null;
      if (m2Shab === null) return pre;
      const source = saisi.unite === 'm2_shab' ? `prix HT/m² SHAB saisi par l’utilisateur (${saisi.lu})`
        : `prix saisi par l’utilisateur : ${saisi.lu}, converti en € HT/m² SHAB par la SHAB moyenne du programme (${prog.logements} logements, ${m2(prog.shab_m2)} de SHAB)`;
      return { ...(pre ?? {}), [CHAMP_PRIX_BAILLEUR]: m2Shab, prix_bailleur_source: source };
    }
    throw new SaisieRequise({
      code: c.ligne.code, champ: CHAMP_PRIX_BAILLEUR, question: QUESTION_PRIX_BAILLEUR,
      explication: `${rehabDite ? `Le cas de la réhabilitation lu au règlement (${mx.rehabilitation!.reference}, appliqué sur votre réponse « réhabilitation »)` : `La règle de mixité sociale lue au règlement (${mx.reference} : ${mx.texte})`} exige ${exiges} logement(s) social(aux) sur ${prog.logements} pour ce programme ; ils sont vendus au bailleur social, jamais au prix du libre, et ce prix n’est jamais supposé. Répondez dans le chat avec l’unité, par exemple ${EXEMPLE_PRIX_BAILLEUR} (prix HT : un prix TTC n’est pas repris). Le bilan, puis le dossier banque, reprendront avec votre prix ; sans prix, le bilan n’est pas calculé (module remboursé).`,
    });
  };
}

/** MIXITE-SUITE-2 — question du terrain bâti avec « réhabilitation / construction neuve » (même champ, question unique). */
function questionProjetBatiMixite(e: SaisieRequise, rh: TrancheRehabilitation, incomplet: unknown): SaisieRequise {
  const regle = `Le règlement lu prévoit un cas de la réhabilitation pour la mixité sociale (${rh.reference} : « ${rh.texte} ») : répondez « réhabilitation » ou « construction neuve », la règle appliquée au bilan en dépend (réhabilitation : ces tranches, construction neuve : la part générale lue).`;
  const explication = incomplet === 'rehabilitation'
    ? `${TEXTE_TERRAIN_BATI} Pour une réhabilitation, indiquez la surface de plancher réhabilitée (ex. « réhabilitation de 600 m² de SDP ») ou le nombre de logements. ${regle}`
    : `${e.demande.explication} ${regle} Exemples : ${EXEMPLE_PROJET_BATI_MIXITE}.`;
  return new SaisieRequise({ ...e.demande, question: QUESTION_PROJET_BATI_MIXITE, explication });
}

/** FAISA-URBA-1 — SEULE la valeur exacte « actif » allume la fiche de relecture dans M03. */
export const INTERRUPTEUR_FICHE_RELECTURE = 'COPILOT_URBA_FICHE_RELECTURE';
export function ficheRelectureActif(lire: (k: string) => string | undefined = (k) => (typeof Deno !== 'undefined' ? Deno.env.get(k) : undefined)): boolean {
  return valeurInterrupteur(lire, INTERRUPTEUR_FICHE_RELECTURE) === 'actif';
}

/**
 * FICHE-DOCUMENT-1 — SEULE la valeur exacte « actif » marque le bloc de la fiche de relecture (identifiant
 * ID_BLOC_FICHE_DOCUMENT) : le site affiche un résumé et la fiche complète à télécharger (PDF / Word). Sans effet si
 * COPILOT_URBA_FICHE_RELECTURE est éteint (pas de fiche).
 */
export const INTERRUPTEUR_FICHE_RELECTURE_DOCUMENT = 'COPILOT_FICHE_RELECTURE_DOCUMENT';
export function ficheRelectureDocumentActif(lire: (k: string) => string | undefined = (k) => (typeof Deno !== 'undefined' ? Deno.env.get(k) : undefined)): boolean {
  return valeurInterrupteur(lire, INTERRUPTEUR_FICHE_RELECTURE_DOCUMENT) === 'actif';
}

/**
 * MISSION-EXECUTANTS-1 — exécutants des livrables du service moteur, CHACUN derrière son interrupteur (éteint : absent,
 * le module reste « exécutant non branché », comme avant). Purs : ils lisent le résultat livré de M07.
 */
export function executeursLivrablesMoteur(lire?: (k: string) => string | undefined, plans?: OptionsPlansMaquette): Executeurs {
  // M09-M11-BIM-1 (éteints : {} → objet d'avant) : M09 / M11 tirés de la maquette proposée, prioritaires sur le service moteur.
  const bim = executeursBimMaquette(lire, plans);
  return Object.keys(bim).length ? { ...executeursLivrablesMoteurAvant(lire, plans), ...bim } : executeursLivrablesMoteurAvant(lire, plans);
}
function executeursLivrablesMoteurAvant(lire?: (k: string) => string | undefined, plans?: OptionsPlansMaquette): Executeurs {
  // PLANS-MOTEUR-2 (COPILOT_MISSION_PLANS_MAQUETTE, inerte sans M07 « maquette proposée » ; éteint : objet d'avant) :
  // M08 / M12a / M12b tirés de la maquette proposée (mission-plans-v1) ; M09 reste au service moteur.
  if (plansMaquetteActive(lire)) {
    const m = executeursPlansMaquette(plans ?? { userId: null }, m13ChiffrageActif(lire) ? avecEffetBilan : undefined);
    return {
      ...(livrableMoteurActif('M08', lire) ? { M08: m.M08 } : {}),
      ...(livrableMoteurActif('M09', lire) ? { M09: executeurM09 } : {}),
      ...(livrableMoteurActif('M12a', lire) ? { M12a: m.M12a, M12b: m.M12b } : {}),
    };
  }
  return {
    ...(livrableMoteurActif('M08', lire) ? { M08: executeurM08 } : {}),
    ...(livrableMoteurActif('M09', lire) ? { M09: executeurM09 } : {}),
    // CHIFFRAGE-1 : interrupteur COPILOT_MISSION_M13_CHIFFRAGE éteint → les MÊMES exécutants qu'avant.
    ...(livrableMoteurActif('M12a', lire) ? (m13ChiffrageActif(lire) ? executeursM12AvecBilan() : { M12a: executeurM12a, M12b: executeurM12b }) : {}),
  };
}

export function executeursReels(o: OptionsExecuteursReels): Executeurs {
  const chiffres = o.urbaChiffres ?? urbaChiffresActif();
  const base: Executeurs = { M01: m01(o.appeler, o.adresse, o.lireBati, o.chercherCadastre, o.multiParcelles ?? multiParcellesActif(), o.communeGardee ?? m01CommuneGardeeActif(o.lire), o.coherence ?? coherence1Active(o.lire)), M03: m03(o.appeler, chiffres, o.m06Question ?? m06QuestionActif(), o.ficheRelecture ?? ficheRelectureActif(), o.urbaMixite ?? urbaMixiteActif(o.lire), o.ficheDocument ?? ficheRelectureDocumentActif()), M04: m04(o.appeler, o.remboursementCouverture ?? remboursementCouvertureActif(o.lire)), M05: m05(o.appeler), M06: (o.carteProgramme ?? carteProgrammeActif(o.lire)) ? avecProgrammeSouhaiteM06(m06(o.plafondSaisi ?? plafondSaisiActif(), chiffres, o.gardeEmprise ?? gardeEmpriseActif(), o.m06m13Robustes ?? m06M13RobustesActif(o.lire))) : m06(o.plafondSaisi ?? plafondSaisiActif(), chiffres, o.gardeEmprise ?? gardeEmpriseActif(), o.m06m13Robustes ?? m06M13RobustesActif(o.lire)), M13: m13(o.m13Chiffrage ?? m13ChiffrageActif(o.lire), o.urbaMixite ?? urbaMixiteActif(o.lire), o.coherence ?? coherence1Active(o.lire), o.chiffrageControle ?? chiffrageControleM13Actif(o.lire), o.m13bTresorerie ?? m13bTresorerieActif(o.lire), o.m13DepuisM12a ?? m13DepuisM12aActif(o.lire)) };
  const ext = Object.fromEntries(Object.entries(o.extensions ?? {}).filter(([k]) => !(MODULES_BRANCHES as readonly string[]).includes(k)));
  // MISSION-CARTE-3 : documents M17 / M18 (une extension fournie pour eux garde la priorité ; un module branché jamais remplacé).
  // MISSION-EXECUTANTS-1 : M08 / M09 / M12 (interrupteurs éteints : {} → même objet qu'avant ; une extension garde la priorité).
  // M10-M19-PERMIS-1 (interrupteurs éteints : {} → même objet qu'avant ; une extension garde la priorité).
  const tous00: Executeurs = { ...executeursDocuments(o.m17SousReserve ?? m17SousReserveActif(o.lire)), ...executeursLivrablesMoteur(o.lire, o.plansMaquette), ...executeursPermis(o.lire, { userId: o.plansMaquette?.userId ?? null }), ...ext, ...base };
  // M17-RESERVE-1 (COPILOT_MISSION_M13B_TRESORERIE ; éteint : même objet) : M13b, jamais appelé tant que la grille le dit « bientôt ».
  const tous0: Executeurs = (o.m13bTresorerie ?? m13bTresorerieActif(o.lire)) && !tous00.M13b ? { ...tous00, M13b: executeurM13b() } : tous00;
  // TOUT-EN-LIGNE-1 (COPILOT_M07_MAQUETTE avec COPILOT_MAQUETTE_3D ; éteints : même objet) : M07 = maquette 3D proposée.
  const tous: Executeurs = m07MaquetteActive(o.lire) ? { ...tous0, M07: executeurM07Maquette(o.chercherCadastre) } : tous0;
  // Phase 2 : pas de brochure tirée du plafond théorique d'un terrain déjà bâti.
  return tous.M18 ? { ...tous, M18: brochureSurTerrainBati(tous.M18) } : tous;
}

/**
 * Phase 2 : préalables des modules réels (M13 : prix du neuf « élargir puis demander »).
 * PARCOURS-MISSION-1 : M06 demande la hauteur / les niveaux quand le PLU ne les donne pas (PC-C) ; M13 se replie sur la
 * moyenne départementale ECLN si `repliEcln` (PC-B, D-1) avant de demander le prix.
 */
export function prealablesReels(appeler: AppelerOutil, o: { readonly repliEcln?: boolean; readonly urbaChiffres?: boolean; readonly m06Question?: boolean; readonly urbaMixite?: boolean; readonly prixFoncier?: boolean; readonly coherence?: boolean; readonly carteProgramme?: boolean; readonly m06m13Robustes?: boolean; readonly m13bTresorerie?: boolean } = {}): Partial<Record<CodeModule, Prealable>> {
  const p = prealablesReels0(appeler, o);
  // M17-RESERVE-1 (COPILOT_MISSION_M13B_TRESORERIE ; éteint : même objet) : entrées banque saisies, pour M13b.
  return (o.m13bTresorerie ?? m13bTresorerieActif()) ? { ...p, M13b: prealableM13b } : p;
}

function prealablesReels0(appeler: AppelerOutil, o: { readonly repliEcln?: boolean; readonly urbaChiffres?: boolean; readonly m06Question?: boolean; readonly urbaMixite?: boolean; readonly prixFoncier?: boolean; readonly coherence?: boolean; readonly carteProgramme?: boolean; readonly m06m13Robustes?: boolean }): Partial<Record<CodeModule, Prealable>> {
  // PARCOURS-INTEGRATION-2 : M06 utilise la hauteur / les niveaux LUS (interrupteur COPILOT_URBA_CHIFFRES, éteint par défaut).
  const chiffres = o.urbaChiffres ?? urbaChiffresActif();
  // MISSION-M06-1 : question quand aucune règle chiffrée n'est lue (interrupteur COPILOT_MISSION_M06_QUESTION, éteint par défaut).
  const question = o.m06Question ?? m06QuestionActif();
  const m13 = prealableM13({ appeler, ...(o.repliEcln ? { repliEcln: true } : {}) });
  // MIXITE-SUITE-1 (COPILOT_URBA_MIXITE, éteint : préalable d'avant) : prix payé par le bailleur social.
  const m13m = (o.urbaMixite ?? urbaMixiteActif()) ? prealableMixiteM13(m13) : m13;
  // CARTE-FONCIER-1 (COPILOT_CARTE_PRIX_FONCIER, éteint : préalable d'avant, même fonction) : prix d'acquisition saisi rendu à M13.
  const m13f = (o.prixFoncier ?? cartePrixFoncierActif()) ? avecPrixFoncierPrealable(m13m) : m13m;
  // LIVRABLES-UX-1 (COPILOT_MISSION_COHERENCE_1, éteint : préalable d'avant, même fonction) : coût des travaux au barème.
  const m06p0 = question ? prealableM06({ ...(chiffres ? { chiffres: true } : {}), question: true }) : chiffres ? prealableM06({ chiffres: true }) : prealableM06();
  // FIABILITE-M06-M13-1 (avec COPILOT_MISSION_M06_QUESTION ; éteint : même préalable qu'avant) : règles lues sans hauteur ni emprise → question.
  const m06p = question && (o.m06m13Robustes ?? m06M13RobustesActif()) ? avecReglesPartiellesM06(m06p0) : m06p0;
  const m13c = (o.coherence ?? coherence1Active()) ? avecCoutBaremeM13(m13f, appeler) : m13f;
  // CARTE-PROGRAMME-1 (COPILOT_CARTE_PROGRAMME, éteint : préalables d'avant, mêmes fonctions) : programme souhaité (M06), marge cible (M13).
  if (!(o.carteProgramme ?? carteProgrammeActif())) return { M06: m06p, M13: m13c };
  return { M06: avecProgrammeSouhaitePrealable(m06p), M13: avecMargeCiblePrealable(m13c) };
}

/**
 * PARCOURS-MISSION-1 (PC-B) — interrupteur du repli ECLN dans la mission : COPILOT_MISSION_REPLI_ECLN=actif (ÉTEINT par
 * défaut, comme les autres interrupteurs du chat). Éteint : la mission demande le prix (comportement de
 * banque-declenchement-1). Lu ici pour ne pas toucher index.ts.
 */
export function repliEclnActif(lire: (k: string) => string | undefined = (k) => (typeof Deno !== 'undefined' ? Deno.env.get(k) : undefined)): boolean {
  return valeurInterrupteur(lire, 'COPILOT_MISSION_REPLI_ECLN') === 'actif';
}

/**
 * MULTI-PARCELLES-1 — récapitulatif des parcelles choisies, affiché AVANT le devis (opération « proposer »). null : le
 * terrain ne désigne pas plusieurs parcelles (configurateur d'avant). Lecture seule du cadastre ; rien n'est débité.
 */
/**
 * MULTI-PARCELLES-UI-2 — `o.lisible` : présentation lisible du récapitulatif (parcelles nommées par section et numéro,
 * identifiant complet écrit une seule fois, un seul tableau étroit) ; absent : texte de MULTI-PARCELLES-1 / -2 à
 * l'identique. `choix` (toujours rendu quand le cas se présente) : choix explicite à porter par le configurateur.
 */
export async function recapParcellesAvantDevis(terrain: string, chercher: Chercher, appeler?: AppelerOutil, o: { readonly lisible?: boolean; readonly communeGardee?: boolean } = {}): Promise<{ bloc: Bloc; note: string; donnees?: Record<string, unknown>; choix?: ChoixUnite } | null> {
  // M01-COMMUNE-1 (o.communeGardee absent : appel d'avant) : même lecture et même garde de commune que M01.
  const r = await resoudreUniteFonciere(terrain, chercher, o.communeGardee ? { communeGardee: true } : {}).catch((e) => ({ ok: false as const, message: e instanceof Error ? e.message : String(e) }));
  if (!r) return null;
  if (!r.ok) {
    return {
      bloc: texte(o.lisible ? markdownRecapACorriger(r.message) : `### Parcelles choisies — à corriger\nUne des parcelles désignées n’a pas pu être lue au cadastre : ${r.message}.\n\nSi vous validez en l’état, le module « Identification foncière » échouera et la mission sera remboursée. Corrigez la liste des références puis demandez un nouveau devis.`, 'Liste de parcelles à corriger avant de valider.'),
      note: `ATTENTION : la liste de parcelles n’est pas résolue (${r.message}). Dis-le à l’utilisateur et demande-lui de corriger les références AVANT de valider ; n’invente aucune parcelle. `,
    };
  }
  const v = verdictUnite(r.unite);
  // MULTI-PARCELLES-2 : zone de chaque parcelle lue AVANT le devis (`appeler` absent : récapitulatif de MULTI-PARCELLES-1).
  const z = appeler ? await lireZonageAvantDevis(r.parcelles.map((p) => p.idu), r.unite.reference, appeler) : null;
  const resumeZ = !z ? '' : z.cas === 'une_zone' ? `, zone ${z.groupes[0].zone}` : z.cas === 'plusieurs_zones' ? `, À CHEVAL SUR ${z.groupes.length} ZONES (${z.groupes.map((g) => g.zone).join(', ')})` : z.cas === 'incomplet' ? ', zonage lu en partie' : ', zonage non lu';
  const choix = choixUnite(r.unite, z);
  return {
    ...(choix ? { choix } : {}),
    bloc: texte(o.lisible ? markdownRecapLisible(r.unite, z, { choixAuDevis: true }) : markdownUnite(r.unite, { avantDevis: true, ...(z ? { sectionZonage: markdownZonageAvantDevis(z, { reference: r.unite.reference, unSeulTenant: v === 'un_seul_tenant' && r.unite.union_faite }) } : {}) }),
      `${r.parcelles.length} parcelles : ${v === 'un_seul_tenant' ? 'un seul tenant' : v === 'non_contigues' ? 'NON contiguës' : 'contiguïté non vérifiable'}${r.unite.surface_totale_m2 !== null ? `, ${m2(r.unite.surface_totale_m2)} au total` : ''}${resumeZ}.`),
    ...(z ? { donnees: {
      parcelles: r.parcelles.map((p) => p.idu), reference: r.unite.reference, verdict: v, surface_totale_m2: r.unite.surface_totale_m2,
      zonage: { cas: z.cas, groupes: z.groupes.map((g) => ({ zone: g.zone, document: g.document, parcelles: [...g.parcelles] })), non_lues: [...z.non_lues], date: z.date },
    } } : {}),
    note: `Un récapitulatif des ${r.parcelles.length} parcelles est affiché AVANT le devis : ne le recopie pas. ` + (z ? noteZonageAvantDevis(z, r.unite.reference) : '') + (v === 'un_seul_tenant' && r.unite.union_faite
      ? (z && z.cas !== 'non_lu'
        ? `Les parcelles forment un seul tenant d’après le cadastre ; rappelle que l’identité de propriétaire n’est pas vérifiée (${MENTION_UF}). `
        : `Les parcelles forment un seul tenant d’après le cadastre ; rappelle que l’identité de propriétaire n’est pas vérifiée et que le zonage sera vérifié parcelle par parcelle par le module Urbanisme (${MENTION_UF}). `)
      : `Les parcelles NE forment PAS une unité d’un seul tenant exploitable (voir le récapitulatif) : dis-le clairement et propose les deux choix — traiter séparément (une mission par terrain) ou continuer avec la réserve « ${MENTION_UF} », la mission ne calculant alors que sur la parcelle de référence ${r.unite.reference}. N’invente aucune règle de regroupement. `),
  };
}

/**
 * MULTI-PARCELLES-2 — zone de chaque parcelle, lue AVANT le devis par l'outil `synthese_urbanisme` en lecture légère
 * (`lecture: 'zones_parcelles'` : contours relus au cadastre, zone au centre de chaque parcelle ; aucun règlement lu,
 * aucun calcul). Aucun outil nouveau : `synthese_urbanisme` est déjà celui de M03 (liste blanche des missions inchangée).
 * Outil éteint, en panne ou réponse d'une autre forme : « non lu », dit tel quel — jamais une zone supposée.
 */
async function lireZonageAvantDevis(idus: readonly string[], reference: string, appeler: AppelerOutil): Promise<ZonageAvantDevis> {
  const s = await appeler('synthese_urbanisme', { cadastral_ref: reference, parcelles_unite: [...idus], lecture: LECTURE_ZONES_PARCELLES })
    .catch((e): SortieOutilChat => ({ status: 'error', message: e instanceof Error ? e.message : String(e) }));
  const d = obj(s.data);
  if (s.status !== 'ok' || d.kind !== KIND_ZONES_PARCELLES) {
    return zonageAvantDevis(idus, [], { motif: s.status === 'ok' ? 'lecture du zonage par parcelle non disponible sur ce serveur' : 'synthèse d’urbanisme indisponible sur ce serveur' });
  }
  const zones = (Array.isArray(d.zones) ? d.zones : []).map(obj).map((x) => ({ idu: tx(x.idu, 20) ?? '', zone: tx(x.zone, 80), document: tx(x.document, 80), lu: x.lu === true }));
  return zonageAvantDevis(idus, zones, { date: tx(d.date_consultation, 40), motif: tx(d.motif_non_lu, 160) });
}

export { TEXTE_TERRAIN_BATI };

// ── Dépendances réelles de l'outil (assemblées ici pour garder index.ts minimal) ─────────────────────────────

/**
 * Dépendances RÉELLES de l'outil mission_carte : solde lu dans credit_accounts, port Supabase (RPC MC-0), exécutants
 * branchés sur les outils existants, pré-vol des services. `admin` : client service_role (getAdmin d'index.ts).
 */
export function dependancesReelles<C extends object, A>(p: {
  readonly userId: string | null;
  readonly admin: () => ClientMissionCarte;
  /**
   * executeTool d'index.ts. Appelé avec QUATRE arguments seulement (outil, entrée, contexte du tour, identité JWT du
   * chat) : jamais d'identité de mission (5e argument réservé au moteur des missions longues, SÉCURITÉ P0). Le type
   * n'en admet pas d'autre.
   */
  readonly executer: (nom: string, input: Record<string, unknown>, ctx: C, auth: A) => Promise<SortieOutilChat>;
  readonly auth: A;
  readonly ctx: C;
  readonly services: ServicesMission;
  readonly extensions?: Executeurs;
  /** PARCOURS-MISSION-1 (PC-A) : accès au cadastre ; défaut : réseau réel (API Carto, geo.api.gouv.fr). */
  readonly chercherCadastre?: Chercher;
  /** PARCOURS-MISSION-1 (PC-B) : repli ECLN ; défaut : interrupteur COPILOT_MISSION_REPLI_ECLN. */
  readonly repliEcln?: boolean;
  /** MULTI-PARCELLES-1 : défaut : interrupteur COPILOT_MISSION_MULTI_PARCELLES (éteint). */
  readonly multiParcelles?: boolean;
  /**
   * MULTI-PARCELLES-UI-2 : présentation LISIBLE du récapitulatif d'avant devis (sans effet interrupteur éteint). Absent :
   * texte de MULTI-PARCELLES-1 / -2 à l'identique. index.ts le demande ; il sera le défaut quand les textes d'origine
   * seront retirés (décision D-MPU2-1).
   */
  readonly recapLisible?: boolean;
  /** M01-COMMUNE-1 : défaut : interrupteur COPILOT_M01_COMMUNE_GARDEE (éteint : tout est passé comme avant). */
  readonly communeGardee?: boolean;
}): DependancesMissionCarte {
  const multiParcelles = p.multiParcelles ?? multiParcellesActif();
  const communeGardee = p.communeGardee ?? m01CommuneGardeeActif();
  const gardeOpt = communeGardee ? { communeGardee: true } : {};
  const chercherCadastre = p.chercherCadastre ?? chercherReseau;
  const repliEcln = p.repliEcln ?? repliEclnActif();
  const brut = p.ctx as unknown as Record<string, unknown>;
  const conversationId = typeof brut.conversation_id === 'string' ? brut.conversation_id : null;
  const projetId = typeof brut.projet_id === 'string' ? brut.projet_id : null;
  const userId = p.userId;
  const appeler: AppelerOutil = (nom, input) => p.executer(nom, input, p.ctx, p.auth);
  return {
    reel: {
      userId,
      lireSolde: () => (userId ? lireSoldeJetons(p.admin(), userId) : Promise.resolve(null)),
      creerPort: (v) => new PortFacturationSupabase(p.admin(), {
        userId: userId ?? '', cleMission: v.missionId, adresse: v.adresse ?? null, projetId, conversationId,
        objectif: `Mission à la carte${v.adresse ? ` — ${v.adresse}` : ''} (${v.selection.join(', ')})`,
      }),
      executeurs: (v) => executeursReels({ appeler, adresse: v.adresse ?? null, extensions: p.extensions, lireBati: (idu) => lireBatiParcelle(p.admin(), idu), chercherCadastre, multiParcelles, ...gardeOpt, plansMaquette: { userId } }),
      impossibles: modulesImpossiblesServeur(p.services),
      // MULTI-PARCELLES-1 : récapitulatif des parcelles AVANT le devis (absent interrupteur éteint : configurateur d'avant).
      // MULTI-PARCELLES-2 : le récapitulatif lit aussi la zone de chaque parcelle (outil synthese_urbanisme, lecture légère).
      ...(multiParcelles ? { recapParcelles: (terrain: string) => recapParcellesAvantDevis(terrain, chercherCadastre, appeler, { ...(p.recapLisible ? { lisible: true } : {}), ...gardeOpt }) } : {}),
      // Phase 2 : préalables (prix du neuf) et reprise d'une mission en attente de la réponse de l'utilisateur.
      // PARCOURS-MISSION-1 : + hauteur saisie (M06) et repli ECLN (M13, interrupteur).
      prealables: () => prealablesReels(appeler, { repliEcln }),
      rattacher: async (filtre) => {
        if (!userId) return null;
        const r = await PortFacturationSupabase.rattacher(p.admin(), { userId, ...(filtre ?? {}) });
        if (!r) return null;
        return { port: r.port, reprise: r.reprise, executeurs: executeursReels({ appeler, adresse: typeof r.reprise.adresse === 'string' ? r.reprise.adresse : null, extensions: p.extensions, lireBati: (idu) => lireBatiParcelle(p.admin(), idu), chercherCadastre, multiParcelles, ...gardeOpt, plansMaquette: { userId } }) };
      },
    },
  };
}
