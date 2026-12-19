// supabase/functions/_shared/billing/mission.ts
// =============================================================================
// Mission à la carte — devis, packs, plafond et règle de remboursement (lot MC-0, 01/12/2026)
// -----------------------------------------------------------------------------
// Module PUR (aucune E/S, aucune horloge implicite : `maintenant` est un paramètre). Le même calcul sert :
//   · au front (configurateur, aperçu du devis) : src/lib/billing/mission.ts l'importe par l'alias @shared ;
//   · à l'orchestrateur (copilot-chat, agent B) : le devis est RECALCULÉ côté serveur, le prix envoyé par le
//     navigateur n'est jamais cru ;
//   · aux RPC SQL de la migration 20261201120000 qui appliquent la même règle (miroir testé par le script de
//     vérification).
//
// Règle de remboursement — décision d'Albé du 01/12/2026 (remplace la recommandation D-MC2 du document) :
//   « pas de remboursement si l'utilisateur peut visualiser une partie du résultat, sinon c'est trop facile ».
//   · un module est remboursé SEULEMENT s'il n'a produit AUCUN résultat visible par l'utilisateur ;
//   · dès qu'une partie du livrable a été montrée (chiffres, plan partiel, une image sur plusieurs, rapport
//     incomplet), il n'y a PAS de remboursement : le forfait du module est dû ;
//   · les modules qui en dépendent et qui n'ont pas démarré sont remboursés ;
//   · le plafond reste celui du devis.
// =============================================================================

import {
  CODES_MODULES,
  DEVIS_VALIDITE_MS,
  MENTION_PROFESSIONNEL,
  MODULES_MISSION,
  PACKS_MISSION,
  SEUIL_PAIEMENT_DIRECT_EUR,
  TAUX_ACTUALISATION,
  VERSION_GRILLE,
  empreinteCatalogue,
  eurDepuisJetons,
  jetonsDepuisEur,
  prixModuleHT,
  type CodeModule,
  type CodePackMission,
  type GrilleMission,
  type ModuleMission,
  type PackMission,
} from './catalogue.ts';

export const REGLE_REMBOURSEMENT =
  "Un module n'est remboursé que s'il n'a produit aucun résultat visible. Dès qu'une partie du livrable vous a été " +
  "montrée, le module est dû. Les modules qui en dépendent et qui n'ont pas démarré sont remboursés. " +
  'Le total débité ne dépasse jamais ce devis.';

// ── Entrées ──────────────────────────────────────────────────────────────────

export interface ChoixModule {
  code: string;
  /** Nombre d'unités (M14 : nombre de vues). 1 par défaut. */
  quantite?: number;
}

/** État du module pour la version courante du projet (pré-vol, réutilisation). */
export type EtatProjetModule =
  | { etat: 'deja_fait' }
  | { etat: 'a_actualiser' }
  | { etat: 'reduit'; raison: string }
  | { etat: 'impossible'; raison: string };

export interface CatalogueMission {
  modules: readonly ModuleMission[];
  packs: readonly PackMission[];
  /** Grille 2026-12-c : actes en euros de la grille candidate ou figée (pour son empreinte) ; par défaut ceux de catalogue.ts. */
  actes?: GrilleMission['actes'];
  /** TARIFS-ADMIN : abonnements et paramètres de la grille candidate ou figée (pour son empreinte). */
  abonnements?: GrilleMission['abonnements'];
  parametres?: GrilleMission['parametres'];
  /**
   * MISSION-CARTE-3 : version d'une grille candidate (ex. « 2026-12-b »). Présente, le devis porte CETTE version et
   * l'empreinte de CETTE grille ; absente (tests existants), la version et l'empreinte de la grille active.
   */
  version?: string;
}

export interface OptionsDevis {
  /** Catalogue à utiliser (par défaut, celui de catalogue.ts ; les tests en passent un autre). */
  catalogue?: CatalogueMission;
  etats?: Partial<Record<CodeModule, EtatProjetModule>>;
  /** Dépendances substituables pour lesquelles l'utilisateur choisit l'amont complet (ex. M12a plutôt que le ratio). */
  amontComplet?: readonly CodeModule[];
  /**
   * ORDRE-M12-M13-1 (interrupteur COPILOT_MISSION_M13_DEPUIS_M12A, lu par l'appelant ; absent ou false : calcul d'avant) :
   * une dépendance SUBSTITUABLE présente dans le devis (cochée, ex. M12a pour M13) compte pour le NIVEAU et l'ORDRE
   * d'exécution — l'amont passe avant son dépendant. Elle n'entre PAS dans `depend_de` (pas de cascade de remboursement :
   * l'amont en panne, le dépendant reprend son substitut, ex. le ratio du barème).
   */
  ordreSubstituables?: boolean;
  /** Horodatage du devis, en millisecondes. */
  maintenant: number;
}

// ── Sorties ──────────────────────────────────────────────────────────────────

export type OrigineLigne = 'coche' | 'ajoute_dependance';
export type TarifLigne = 'plein' | 'reduit' | 'actualisation' | 'deja_fait' | 'inclus';

export interface LigneDevis {
  code: CodeModule;
  libelle: string;
  quantite: number;
  origine: OrigineLigne;
  /** Modules du devis qui ont imposé cette ligne (origine = ajoute_dependance). */
  ajoute_par: CodeModule[];
  tarif: TarifLigne;
  /** Prix de la ligne avant pack, en jetons. */
  prix_base_jetons: number;
  /** Forfait figé de la ligne, après répartition du pack : c'est ce montant qui est débité ou remboursé. */
  prix_jetons: number;
  pack: CodePackMission | null;
  /** Rang topologique (0 = sans amont dans le devis). */
  niveau: number;
  ordre: number;
  /** Amonts OBLIGATOIRES présents dans le devis (pour la cascade de remboursement). */
  depend_de: CodeModule[];
  mention_professionnel: boolean;
  explication: string | null;
}

export interface PackApplique {
  code: CodePackMission;
  libelle: string;
  prix_jetons: number;
  somme_modules_jetons: number;
}

export interface DevisMission {
  version_grille: string;
  empreinte_catalogue: string;
  lignes: LigneDevis[];
  indisponibles: { code: string; raison: string }[];
  informations: string[];
  erreurs: string[];
  packs_appliques: PackApplique[];
  somme_modules_jetons: number;
  total_jetons: number;
  total_eur: number;
  economie_jetons: number;
  /** Lu par agent_mission_valider_devis / agent_mission_reserver (champ existant). */
  jetons_max: number;
  /** Plafond du débit (D-MC3) : jamais plus que le devis. */
  plafond_jetons: number;
  mentions: string[];
  regle_remboursement: string;
  delai_garanti: false;
  /** D-MC4 : au-delà de 500 €, le paiement direct sera proposé quand Stripe sera en place. */
  paiement_direct_conseille: boolean;
  cree_le: string;
  expire_le: string;
}

// ── Calcul du devis ──────────────────────────────────────────────────────────

const QUANTITE_MAX = 20;
const rangCode = (c: string) => (CODES_MODULES as readonly string[]).indexOf(c);
const parRang = (a: string, b: string) => rangCode(a) - rangCode(b);

interface Noeud {
  code: CodeModule;
  quantite: number;
  origine: OrigineLigne;
  ajoutePar: Set<CodeModule>;
}

/** Fermeture des dépendances obligatoires (et des substituables choisies complètes) depuis des racines. */
function fermer(
  racines: Map<CodeModule, number>,
  mod: (c: string) => ModuleMission | undefined,
  etats: Partial<Record<CodeModule, EtatProjetModule>>,
  complets: ReadonlySet<CodeModule>,
): Map<CodeModule, Noeud> {
  const noeuds = new Map<CodeModule, Noeud>();
  const file: CodeModule[] = [];
  for (const [code, quantite] of racines) {
    noeuds.set(code, { code, quantite, origine: 'coche', ajoutePar: new Set() });
    file.push(code);
  }
  while (file.length) {
    const code = file.shift()!;
    if (etats[code]?.etat === 'deja_fait') continue; // déjà produit : ses amonts ne sont pas refaits
    for (const d of mod(code)?.dependances ?? []) {
      const requise = d.sorte === 'obligatoire' || (d.sorte === 'substituable' && complets.has(d.code));
      if (!requise) continue;
      const existant = noeuds.get(d.code);
      if (existant) {
        if (existant.origine === 'ajoute_dependance') existant.ajoutePar.add(code);
        continue;
      }
      noeuds.set(d.code, { code: d.code, quantite: 1, origine: 'ajoute_dependance', ajoutePar: new Set([code]) });
      file.push(d.code);
    }
  }
  return noeuds;
}

function amontsRequis(m: ModuleMission | undefined, complets: ReadonlySet<CodeModule>): CodeModule[] {
  return (m?.dependances ?? [])
    .filter((d) => d.sorte === 'obligatoire' || (d.sorte === 'substituable' && complets.has(d.code)))
    .map((d) => d.code);
}

/** ORDRE-M12-M13-1 : amonts requis + dépendances substituables (comptées pour l'ordre seulement, si présentes dans le devis). */
function amontsDOrdre(m: ModuleMission | undefined, complets: ReadonlySet<CodeModule>): CodeModule[] {
  return [...amontsRequis(m, complets), ...(m?.dependances ?? []).filter((d) => d.sorte === 'substituable' && !complets.has(d.code)).map((d) => d.code)];
}

/** Répartit `total` entiers entre des poids, au plus fort reste (somme exacte, déterministe). */
export function repartir(total: number, poids: readonly number[]): number[] {
  const somme = poids.reduce((s, p) => s + p, 0);
  if (somme <= 0) return poids.map((_, i) => (i === 0 ? total : 0));
  const bruts = poids.map((p) => (total * p) / somme);
  const parts = bruts.map(Math.floor);
  let reste = total - parts.reduce((s, p) => s + p, 0);
  const ordre = bruts.map((b, i) => ({ i, f: b - Math.floor(b) })).sort((a, b) => b.f - a.f || a.i - b.i);
  for (const { i } of ordre) {
    if (reste <= 0) break;
    parts[i] += 1;
    reste -= 1;
  }
  return parts;
}

/**
 * Calcule le devis d'une mission à la carte : modules cochés, dépendances obligatoires ajoutées (et expliquées),
 * modules indisponibles écartés avec leur raison, ordre topologique, packs les plus avantageux, total en jetons et
 * en euros, plafond. Déterministe : même entrée → même sortie.
 */
export function calculerDevisMission(selection: readonly ChoixModule[], options: OptionsDevis): DevisMission {
  const catalogue = options.catalogue ?? { modules: MODULES_MISSION, packs: PACKS_MISSION };
  const etats = options.etats ?? {};
  const complets = new Set<CodeModule>(options.amontComplet ?? []);
  const mod = (c: string) => catalogue.modules.find((m) => m.code === c);
  const erreurs: string[] = [];
  const informations: string[] = [];

  // 1. Racines (codes connus, quantités entières bornées ; un code coché deux fois garde la plus grande quantité).
  const racines = new Map<CodeModule, number>();
  for (const choix of selection) {
    const m = mod(choix.code);
    if (!m) {
      erreurs.push(`Module inconnu : ${choix.code}.`);
      continue;
    }
    const q = choix.quantite ?? 1;
    if (!Number.isInteger(q) || q < 1 || q > QUANTITE_MAX || (q > 1 && !m.unite)) {
      erreurs.push(`Quantité invalide pour ${m.code} : ${q}.`);
      continue;
    }
    racines.set(m.code, Math.max(racines.get(m.code) ?? 0, q));
  }

  // 2. Indisponibilités, propagées le long des dépendances obligatoires (règles 4 et 5 du § 3.2).
  const indisponibles = new Map<CodeModule, string>();
  const etendu = fermer(racines, mod, etats, complets);
  const raisonPropre = (c: CodeModule): string | null => {
    const e = etats[c];
    if (e?.etat === 'deja_fait') return null;
    if (e?.etat === 'impossible') return `impossible ici : ${e.raison}`;
    const s = mod(c)?.statutOffre;
    if (s === 'bientot') return 'bientôt disponible';
    if (s === 'retire') return 'retiré de l’offre';
    return null;
  };
  let change = true;
  while (change) {
    change = false;
    for (const code of [...etendu.keys()].sort(parRang)) {
      if (indisponibles.has(code)) continue;
      const propre = raisonPropre(code);
      if (propre) {
        indisponibles.set(code, propre);
        change = true;
        continue;
      }
      if (etats[code]?.etat === 'deja_fait') continue;
      const bloquant = amontsRequis(mod(code), complets).find((a) => indisponibles.has(a));
      if (bloquant) {
        indisponibles.set(code, `demande ${bloquant} (${indisponibles.get(bloquant)})`);
        change = true;
      }
    }
  }

  // 3. Fermeture recalculée depuis les seules racines disponibles : un amont ajouté pour un module écarté disparaît.
  const racinesOk = new Map([...racines].filter(([c]) => !indisponibles.has(c)));
  const noeuds = fermer(racinesOk, mod, etats, complets);
  const indispoAffiches = [...indisponibles]
    .filter(([c]) => racines.has(c)) // seuls les modules cochés sont listés ; leur raison nomme l'amont bloquant
    .sort(([a], [b]) => parRang(a, b))
    .map(([code, raison]) => ({ code, raison }));

  // 4. Informations : substituts et dépendances conseillées.
  for (const code of [...noeuds.keys()].sort(parRang)) {
    if (etats[code]?.etat === 'deja_fait') continue;
    for (const d of mod(code)?.dependances ?? []) {
      if (noeuds.has(d.code)) continue;
      if (d.sorte === 'substituable' && !complets.has(d.code)) {
        informations.push(`${code} : ${d.code} non commandé, remplacé par « ${d.substitut} » (précision indicative).`);
      } else if (d.sorte === 'conseillee' && mod(d.code)?.statutOffre === 'disponible') {
        informations.push(`${code} : ${d.code} est conseillé (non ajouté).`);
      }
    }
  }

  // 5. Niveaux topologiques et ordre stable.
  const niveaux = new Map<CodeModule, number>();
  const niveau = (c: CodeModule, pile: Set<CodeModule> = new Set()): number => {
    if (niveaux.has(c)) return niveaux.get(c)!;
    if (pile.has(c)) throw new Error(`Cycle de dépendances autour de ${c}.`);
    pile.add(c);
    const amonts = etats[c]?.etat === 'deja_fait' ? [] : (options.ordreSubstituables ? amontsDOrdre(mod(c), complets) : amontsRequis(mod(c), complets)).filter((a) => noeuds.has(a));
    const n = amonts.length ? 1 + Math.max(...amonts.map((a) => niveau(a, pile))) : 0;
    pile.delete(c);
    niveaux.set(c, n);
    return n;
  };
  const codes = [...noeuds.keys()].sort((a, b) => niveau(a) - niveau(b) || parRang(a, b));

  // 6. Prix de base de chaque ligne.
  const lignes: LigneDevis[] = codes.map((code, ordre) => {
    const m = mod(code)!;
    const n = noeuds.get(code)!;
    const e = etats[code];
    let tarif: TarifLigne = 'plein';
    let base = jetonsDepuisEur(prixModuleHT(m, n.quantite));
    let explication: string | null = null;
    if (e?.etat === 'deja_fait') {
      tarif = 'deja_fait';
      base = 0;
      explication = 'Déjà produit pour cette version du projet : non refacturé.';
    } else if (m.prixHT === 0) {
      tarif = 'inclus';
      base = 0;
    } else if (e?.etat === 'a_actualiser') {
      tarif = 'actualisation';
      base = Math.ceil(base * TAUX_ACTUALISATION[m.nature]);
      explication = m.nature === 'calcul' ? 'Actualisation à 50 % (livrable périmé).' : 'Actualisation d’un rendu : prix plein.';
    } else if (e?.etat === 'reduit' && m.prixReduitHT != null) {
      tarif = 'reduit';
      base = jetonsDepuisEur(prixModuleHT(m, n.quantite, true));
      explication = `Version réduite : ${e.raison}.`;
    }
    if (n.origine === 'ajoute_dependance' && !explication) {
      explication = `Ajouté car ${[...n.ajoutePar].sort(parRang).join(', ')} en a besoin.`;
    }
    return {
      code, libelle: m.libelle, quantite: n.quantite, origine: n.origine, ajoute_par: [...n.ajoutePar].sort(parRang), tarif,
      prix_base_jetons: base, prix_jetons: base, pack: null, niveau: niveau(code), ordre,
      depend_de: etats[code]?.etat === 'deja_fait' ? [] : amontsRequis(m, complets).filter((a) => noeuds.has(a)).sort(parRang),
      mention_professionnel: m.mentionProfessionnel, explication,
    };
  });
  const parCode = new Map(lignes.map((l) => [l.code, l]));
  const sommeModules = lignes.reduce((s, l) => s + l.prix_base_jetons, 0);

  // 7. Packs : toutes les combinaisons de packs disjoints applicables ; on garde la moins chère.
  const eligibles = catalogue.packs.filter(
    (p) => p.statutOffre === 'disponible' &&
      p.modules.every((lp) => {
        const l = parCode.get(lp.code);
        return l && l.tarif === 'plein' && l.quantite >= lp.quantite;
      }),
  );
  const coutCouvert = (lp: { code: CodeModule; quantite: number }) => jetonsDepuisEur(prixModuleHT(mod(lp.code)!, lp.quantite));
  const coutReste = (code: CodeModule, couvert: number) => {
    const l = parCode.get(code)!;
    return l.quantite > couvert ? jetonsDepuisEur(prixModuleHT(mod(code)!, l.quantite - couvert)) : 0;
  };
  let meilleur: { packs: PackMission[]; total: number } = { packs: [], total: sommeModules };
  for (let masque = 1; masque < 1 << eligibles.length; masque++) {
    const choisis = eligibles.filter((_, i) => masque & (1 << i));
    const couverts = choisis.flatMap((p) => p.modules.map((lp) => lp.code));
    if (new Set(couverts).size !== couverts.length) continue; // packs qui se recouvrent
    let total = 0;
    for (const l of lignes) {
      const lp = choisis.flatMap((p) => p.modules).find((x) => x.code === l.code);
      total += lp ? coutReste(l.code, lp.quantite) : l.prix_base_jetons;
    }
    total += choisis.reduce((s, p) => s + jetonsDepuisEur(p.prixHT), 0);
    const mieux = total < meilleur.total || (total === meilleur.total && meilleur.packs.length > 0 && choisis.length < meilleur.packs.length);
    if (mieux) meilleur = { packs: choisis, total };
  }

  // 8. Répartition du prix du pack sur ses modules (forfait figé par ligne, somme exacte).
  const packsAppliques: PackApplique[] = [];
  for (const p of meilleur.packs) {
    const prixPack = jetonsDepuisEur(p.prixHT);
    const poids = p.modules.map(coutCouvert);
    const parts = repartir(prixPack, poids);
    p.modules.forEach((lp, i) => {
      const l = parCode.get(lp.code)!;
      l.prix_jetons = parts[i] + coutReste(lp.code, lp.quantite);
      l.pack = p.code;
    });
    packsAppliques.push({ code: p.code, libelle: p.libelle, prix_jetons: prixPack, somme_modules_jetons: poids.reduce((s, x) => s + x, 0) });
  }

  const total = lignes.reduce((s, l) => s + l.prix_jetons, 0);
  const mentions = lignes.filter((l) => l.mention_professionnel).map((l) => `${l.code} ${l.libelle} : ${MENTION_PROFESSIONNEL}`);
  return {
    version_grille: catalogue.version ?? VERSION_GRILLE,
    empreinte_catalogue: catalogue.version ? empreinteCatalogue({ version: catalogue.version, modules: catalogue.modules, packs: catalogue.packs, actes: catalogue.actes, abonnements: catalogue.abonnements, parametres: catalogue.parametres }) : empreinteCatalogue(),
    lignes,
    indisponibles: indispoAffiches,
    informations,
    erreurs,
    packs_appliques: packsAppliques,
    somme_modules_jetons: sommeModules,
    total_jetons: total,
    total_eur: eurDepuisJetons(total),
    economie_jetons: sommeModules - total,
    jetons_max: total,
    plafond_jetons: total,
    mentions,
    regle_remboursement: REGLE_REMBOURSEMENT,
    delai_garanti: false,
    paiement_direct_conseille: eurDepuisJetons(total) > SEUIL_PAIEMENT_DIRECT_EUR,
    cree_le: new Date(options.maintenant).toISOString(),
    expire_le: new Date(options.maintenant + DEVIS_VALIDITE_MS).toISOString(),
  };
}

// ── Règle de remboursement et règlement plafonné ─────────────────────────────

export type StatutModule =
  | 'devis' | 'en_attente' | 'en_cours' | 'attente_utilisateur'
  | 'livre' | 'echec' | 'retire' | 'annule' | 'rembourse';

export const STATUTS_NON_DEMARRES: readonly StatutModule[] = ['devis', 'en_attente'];
export const STATUTS_ACTIFS: readonly StatutModule[] = ['en_cours', 'attente_utilisateur'];

export interface SuiviModule {
  code: CodeModule;
  statut: StatutModule;
  /** Premier moment où une partie du résultat a été montrée à l'utilisateur (colonne resultat_visible_le). */
  resultat_visible_le?: string | null;
}

export type ActionReglement = 'debiter' | 'rembourser' | 'attendre';

export interface DecisionModule {
  action: ActionReglement;
  raison: string;
}

/**
 * Règle d'Albé (01/12/2026), pour UN module :
 *   · livré → débité ;
 *   · arrêté (échec, annulation, retrait, ou encore en cours à la clôture) → débité si une partie du résultat a été
 *     visible, remboursé sinon ;
 *   · non démarré → remboursé à la clôture (ou s'il dépend d'un module arrêté) ; en attente sinon.
 */
export function decisionModule(s: SuiviModule, cloture = false): DecisionModule {
  const visible = Boolean(s.resultat_visible_le);
  if (s.statut === 'livre') return { action: 'debiter', raison: 'Livrable livré et vérifié.' };
  if (STATUTS_NON_DEMARRES.includes(s.statut)) {
    return cloture ? { action: 'rembourser', raison: 'Module non démarré : remboursé.' } : { action: 'attendre', raison: 'Pas encore démarré.' };
  }
  if (STATUTS_ACTIFS.includes(s.statut) && !cloture) return { action: 'attendre', raison: 'En cours.' };
  return visible
    ? { action: 'debiter', raison: 'Une partie du résultat a été montrée : pas de remboursement.' }
    : { action: 'rembourser', raison: 'Aucun résultat visible : remboursé.' };
}

/** Modules du devis qui dépendent (transitivement, dépendances obligatoires) de `code`. */
export function dependantsDe(devis: Pick<DevisMission, 'lignes'>, code: CodeModule): CodeModule[] {
  const res = new Set<CodeModule>();
  const file = [code];
  while (file.length) {
    const c = file.shift()!;
    for (const l of devis.lignes) {
      if (l.depend_de.includes(c) && !res.has(l.code)) {
        res.add(l.code);
        file.push(l.code);
      }
    }
  }
  return [...res].sort(parRang);
}

export interface LigneReglement {
  code: CodeModule;
  statut: StatutModule;
  action: ActionReglement;
  raison: string;
  jetons_debites: number;
  jetons_rembourses: number;
}

export interface Reglement {
  lignes: LigneReglement[];
  total_debite: number;
  total_rembourse: number;
  /** Jetons au-delà du plafond, absorbés par Mimmoza (jamais facturés). */
  perte_absorbee: number;
  plafond_jetons: number;
}

/**
 * Règle une mission ligne à ligne. Les modules non démarrés qui dépendent d'un module arrêté SANS livrable sont
 * retirés et remboursés. Le total débité est plafonné au devis.
 */
export function reglerMission(
  devis: Pick<DevisMission, 'lignes' | 'plafond_jetons'>,
  suivis: readonly SuiviModule[],
  options: { cloture?: boolean } = {},
): Reglement {
  const cloture = options.cloture ?? false;
  const statut = new Map<CodeModule, SuiviModule>(suivis.map((s) => [s.code, s]));
  const arretes = devis.lignes
    .map((l) => statut.get(l.code) ?? { code: l.code, statut: 'en_attente' as StatutModule })
    .filter((s) => ['echec', 'annule', 'retire', 'rembourse'].includes(s.statut));
  const retires = new Map<CodeModule, CodeModule>();
  for (const a of arretes) {
    for (const d of dependantsDe(devis, a.code)) {
      const s = statut.get(d);
      if (!s || STATUTS_NON_DEMARRES.includes(s.statut)) {
        if (!retires.has(d)) retires.set(d, a.code);
      }
    }
  }
  const lignes: LigneReglement[] = devis.lignes.map((l) => {
    const s = statut.get(l.code) ?? { code: l.code, statut: 'en_attente' as StatutModule };
    if (retires.has(l.code)) {
      return {
        code: l.code, statut: 'retire', action: 'rembourser',
        raison: `Dépend de ${retires.get(l.code)}, arrêté : non démarré, remboursé.`,
        jetons_debites: 0, jetons_rembourses: l.prix_jetons,
      };
    }
    const d = decisionModule(s, cloture);
    return {
      code: l.code, statut: s.statut, action: d.action, raison: d.raison,
      jetons_debites: d.action === 'debiter' ? l.prix_jetons : 0,
      jetons_rembourses: d.action === 'rembourser' ? l.prix_jetons : 0,
    };
  });
  const brut = lignes.reduce((s, l) => s + l.jetons_debites, 0);
  const total = Math.min(brut, devis.plafond_jetons);
  return {
    lignes,
    total_debite: total,
    total_rembourse: lignes.reduce((s, l) => s + l.jetons_rembourses, 0),
    perte_absorbee: brut - total,
    plafond_jetons: devis.plafond_jetons,
  };
}
