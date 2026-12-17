// supabase/functions/_shared/billing/grilleDynamique.ts
// =============================================================================
// TARIFS-ADMIN (11/12/2026) — tout le catalogue modifiable depuis Administration › Tarifs. Module PUR (Deno, Node,
// navigateur).
//
// Principe : catalogue.ts garde la STRUCTURE (codes, dépendances, contenu des packs) et des valeurs de repli ; la base
// (billing_catalogue, version active de billing_catalogue_versions) porte les valeurs EN VIGUEUR : prix, libellés,
// statuts, paliers, prix réduits, packs de jetons, abonnements (plateforme, Studio 3D, API) et remises.
//   · appliquerGrilleServeur() recopie la version active dans le catalogue en mémoire, en place (tous les modules qui
//     importent catalogue.ts voient les nouvelles valeurs), puis vérifie l'empreinte : si le catalogue ainsi obtenu n'a
//     pas EXACTEMENT l'empreinte enregistrée en base (structure du code différente de la grille publiée), tout est remis
//     comme avant et les valeurs du code restent en vigueur (les devis de mission sont alors refusés par la base,
//     CATALOGUE_DESYNCHRONISE, rien n'est débité).
//   · calculerNouvelleGrille() fabrique une nouvelle version (lignes + empreinte) à partir de la version active et des
//     changements saisis, contrôle sa cohérence (un module ouvert n'exige pas de module fermé, etc.), SANS toucher au
//     catalogue en mémoire (instantané puis restauration, dans le même tour synchrone).
// Seule la STRUCTURE reste dans le code : ajouter un module, changer le contenu d'un pack ou une dépendance = code.
// GRILLE-K-1 : exception bornée — une dépendance dont le code connaît la VARIANTE (grille-2026-12-k.ts) suit la grille.
// =============================================================================

import {
  ABONNEMENTS,
  ACTES_EUROS,
  ACTES_JETONS,
  ACTES_JETONS_LIBELLES,
  JETON_VALEUR_EUR,
  MODULES_MISSION,
  PACKS_JETONS,
  PACKS_MISSION,
  PARAMETRES,
  VERSION_GRILLE,
  definirGrillePubliee,
  definirVersionGrille,
  grillePublieeEnVigueur,
  empreinteCatalogue,
  lignesCatalogue,
  sommeModulesPackHT,
  type CodeActeJetons,
  type LigneCatalogue,
  type StatutOffre,
} from './catalogue.ts';
import { VERSION_GRILLE_FILM } from './grille-film.ts';
import { VERSION_GRILLE_IMAGES } from './grille-images.ts';
import { VERSION_GRILLE_H } from './grille-2026-12-h.ts';
import { VERSION_GRILLE_K, varianteDependances } from './grille-2026-12-k.ts';

export const GENRES_MODIFIABLES = ['acte_euros', 'acte_jetons', 'module_mission', 'pack_mission', 'pack_jetons', 'abonnement', 'parametre'] as const;
export type GenreModifiable = (typeof GENRES_MODIFIABLES)[number];

export type Champ =
  | 'prix' | 'libelle' | 'statut' | 'prix_reduit' | 'palier' | 'jetons'
  | 'prix_annuel' | 'jetons_mensuels' | 'credits' | 'recharge' | 'valeur';

export type Unite = 'eur' | 'jetons' | 'nombre' | 'pct' | 'texte' | 'statut';

/** Champs modifiables par genre, et leur unité. */
export const CHAMPS: Readonly<Record<GenreModifiable, Partial<Record<Champ, Unite>>>> = {
  acte_euros: { prix: 'eur', libelle: 'texte' },
  acte_jetons: { prix: 'jetons', libelle: 'texte' },
  module_mission: { prix: 'eur', prix_reduit: 'eur', palier: 'eur', libelle: 'texte', statut: 'statut' },
  pack_mission: { prix: 'eur', libelle: 'texte', statut: 'statut' },
  pack_jetons: { prix: 'eur', jetons: 'nombre', libelle: 'texte' },
  abonnement: { prix: 'eur', prix_annuel: 'eur', jetons_mensuels: 'nombre', credits: 'nombre', recharge: 'eur', libelle: 'texte' },
  parametre: { valeur: 'pct', libelle: 'texte' },
};

/** Garde-fou contre une faute de frappe : 100 000 € HT, 100 000 jetons ; 10 000 000 crédits. */
export const PRIX_MAX = 100_000;
export const NOMBRE_MAX = 10_000_000;
const STATUTS: readonly StatutOffre[] = ['disponible', 'bientot', 'retire'];

/** Une ligne de billing_catalogue telle que lue en base (prix_ht_eur peut arriver en texte : numeric). */
export interface LigneServeur {
  genre: string;
  code: string;
  libelle?: string;
  prix_ht_eur: number | string;
  prix_jetons: number;
  jetons_credites?: number | null;
  statut_offre?: string;
  details?: Record<string, unknown> | null;
}

/** Un changement saisi. `quantite` : palier visé (champ « palier »). `valeur` null : supprime (prix annuel). */
export interface Changement {
  genre: GenreModifiable;
  code: string;
  champ: Champ;
  valeur: number | string | null;
  quantite?: number;
}
/** Ancien nom (prix seuls). */
export type ChangementPrix = Changement;

/** Une ligne du récapitulatif d'une publication. */
export interface DifferencePrix {
  genre: GenreModifiable;
  code: string;
  champ: Champ;
  quantite?: number;
  libelle: string;
  unite: Unite;
  avant: number | string | null;
  apres: number | string | null;
}

// ── Instantané / restauration ────────────────────────────────────────────────

type Objet = Record<string, unknown>;
const cloner = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;

function remettre(cible: Objet, sauve: Objet): void {
  for (const k of Object.keys(cible)) if (!(k in sauve)) delete cible[k];
  Object.assign(cible, cloner(sauve));
}

interface Instantane {
  version: string;
  /** GRILLE-H-1 : grille publiée (lue en base) en mémoire. */
  publiee: boolean;
  listes: Objet[][];
  jetons: Record<string, number>;
  libellesJetons: Record<string, string>;
}

const LISTES = (): Objet[][] => [ACTES_EUROS, MODULES_MISSION, PACKS_MISSION, PACKS_JETONS, ABONNEMENTS, PARAMETRES] as unknown as Objet[][];

function instantane(): Instantane {
  return {
    version: VERSION_GRILLE,
    publiee: grillePublieeEnVigueur(),
    listes: LISTES().map((l) => l.map((o) => cloner(o))),
    jetons: { ...ACTES_JETONS },
    libellesJetons: { ...ACTES_JETONS_LIBELLES },
  };
}

function restaurer(i: Instantane): void {
  definirVersionGrille(i.version);
  definirGrillePubliee(i.publiee);
  LISTES().forEach((l, n) => l.forEach((o, k) => remettre(o, i.listes[n][k])));
  for (const c of Object.keys(ACTES_JETONS) as CodeActeJetons[]) {
    ACTES_JETONS[c] = i.jetons[c];
    ACTES_JETONS_LIBELLES[c] = i.libellesJetons[c];
  }
}

/** Valeurs du CODE (catalogue.ts au chargement du module) : pour les tests et le retour au code. */
const DU_CODE = instantane();

/** Remet les valeurs et la version du code (tests ; jamais appelé en production). */
export function revenirAuCatalogueDuCode(): void {
  restaurer(DU_CODE);
}

// ── Application d'une ligne de la base ───────────────────────────────────────

const nombre = (v: unknown): number => (typeof v === 'number' ? v : Number(v));
const nombreOu = (v: unknown): number | undefined => (v === undefined || v === null ? undefined : nombre(v));
const statut = (v: unknown, defaut: StatutOffre): StatutOffre => (STATUTS.includes(v as StatutOffre) ? (v as StatutOffre) : defaut);

function poser<T extends object, K extends keyof T>(o: T, k: K, v: T[K] | undefined): void {
  if (v === undefined) delete o[k]; else o[k] = v;
}

/** Recopie une ligne de base dans le catalogue en mémoire. false : code inconnu du code déployé. */
function appliquerLigne(l: LigneServeur): boolean {
  const eur = nombre(l.prix_ht_eur);
  const d = l.details ?? {};
  switch (l.genre) {
    case 'acte_euros': {
      const a = ACTES_EUROS.find((x) => x.code === l.code);
      if (!a) return false;
      a.prixHT = eur;
      if (l.libelle != null) a.libelle = l.libelle;
      return true;
    }
    case 'acte_jetons': {
      if (!(l.code in ACTES_JETONS)) return false;
      ACTES_JETONS[l.code as CodeActeJetons] = nombre(l.prix_jetons);
      if (l.libelle != null) ACTES_JETONS_LIBELLES[l.code as CodeActeJetons] = l.libelle;
      return true;
    }
    case 'module_mission': {
      const m = MODULES_MISSION.find((x) => x.code === l.code);
      if (!m) return false;
      m.prixHT = eur;
      if (l.libelle != null) m.libelle = l.libelle;
      m.statutOffre = statut(l.statut_offre, m.statutOffre);
      poser(m, 'prixReduitHT', nombreOu(d['prix_reduit_ht_eur']));
      const p = d['paliers'];
      poser(m, 'paliers', Array.isArray(p)
        ? p.map((x) => ({ quantite: nombre((x as Objet)['quantite']), prixHT: nombre((x as Objet)['prix_ht_eur']) }))
        : undefined);
      // GRILLE-K-1 : la grille fait foi pour une variante STRUCTURELLE connue du code (M12b : M09 avant 2026-12-k, M07
      // ensuite) ; toute autre dépendance lue n'est pas appliquée (l'empreinte ne se retrouve pas : grille refusée).
      const variante = varianteDependances(m.code, d['dependances']);
      if (variante) m.dependances = variante;
      return true;
    }
    case 'pack_mission': {
      const p = PACKS_MISSION.find((x) => x.code === l.code);
      if (!p) return false;
      p.prixHT = eur;
      if (l.libelle != null) p.libelle = l.libelle;
      p.statutOffre = statut(l.statut_offre, p.statutOffre);
      return true;
    }
    case 'pack_jetons': {
      const p = PACKS_JETONS.find((x) => x.code === l.code);
      if (!p) return false;
      p.prixHT = eur;
      if (l.jetons_credites != null) p.jetons = nombre(l.jetons_credites);
      if (l.libelle != null) p.libelle = l.libelle;
      if (d['remise_pct'] != null) p.remisePct = nombre(d['remise_pct']);
      return true;
    }
    case 'abonnement': {
      const a = ABONNEMENTS.find((x) => x.code === l.code);
      if (!a) return false;
      a.prixMensuelHT = eur;
      if (l.libelle != null) a.libelle = l.libelle;
      a.prixMensuelAnnuelHT = nombreOu(d['prix_annuel_mensuel_ht']) ?? null;
      poser(a, 'jetonsMensuels', nombreOu(d['jetons_mensuels']));
      poser(a, 'credits', nombreOu(d['credits']));
      poser(a, 'rechargeParMilleHT', nombreOu(d['recharge_par_mille_ht']));
      return true;
    }
    case 'parametre': {
      const p = PARAMETRES.find((x) => x.code === l.code);
      if (!p) return false;
      p.valeur = nombre(d['valeur']);
      if (l.libelle != null) p.libelle = l.libelle;
      return true;
    }
    default:
      return false;
  }
}

export type ResultatApplication =
  | { ok: true; version: string; deja: boolean }
  | { ok: false; raison: 'code_inconnu' | 'empreinte'; detail: string };

/**
 * Applique la grille ACTIVE de la base au catalogue en mémoire. Tout ou rien : si une ligne vise un code inconnu, ou
 * si l'empreinte recalculée diffère de celle de la base, le catalogue est laissé exactement comme avant.
 */
export function appliquerGrilleServeur(version: string, empreinte: string, lignes: readonly LigneServeur[]): ResultatApplication {
  // GRILLE-H-1 : succès (déjà en mémoire ou appliquée) = la grille en mémoire est la grille active de la base.
  if (version === VERSION_GRILLE && empreinte === empreinteCatalogue()) {
    definirGrillePubliee(true);
    return { ok: true, version, deja: true };
  }
  const avant = instantane();
  for (const l of lignes) {
    if (!appliquerLigne(l)) {
      restaurer(avant);
      return { ok: false, raison: 'code_inconnu', detail: `${l.genre}:${l.code} absent du code déployé` };
    }
  }
  definirVersionGrille(version);
  const calculee = empreinteCatalogue();
  if (calculee !== empreinte) {
    restaurer(avant);
    return { ok: false, raison: 'empreinte', detail: `grille ${version} : empreinte ${empreinte} en base, ${calculee} recalculée` };
  }
  definirGrillePubliee(true);
  return { ok: true, version, deja: false };
}

// ── Saisie de l'administrateur ───────────────────────────────────────────────

const estGenre = (g: unknown): g is GenreModifiable => (GENRES_MODIFIABLES as readonly unknown[]).includes(g);

function objetVise(genre: GenreModifiable, code: string): Objet | null {
  switch (genre) {
    case 'acte_euros': return (ACTES_EUROS.find((x) => x.code === code) as unknown as Objet) ?? null;
    case 'acte_jetons': return code in ACTES_JETONS ? { code } : null;
    case 'module_mission': return (MODULES_MISSION.find((x) => x.code === code) as unknown as Objet) ?? null;
    case 'pack_mission': return (PACKS_MISSION.find((x) => x.code === code) as unknown as Objet) ?? null;
    case 'pack_jetons': return (PACKS_JETONS.find((x) => x.code === code) as unknown as Objet) ?? null;
    case 'abonnement': return (ABONNEMENTS.find((x) => x.code === code) as unknown as Objet) ?? null;
    case 'parametre': return (PARAMETRES.find((x) => x.code === code) as unknown as Objet) ?? null;
  }
}

const centimes = (n: number) => Math.abs(n * 100 - Math.round(n * 100)) < 1e-7;
const dixiemes = (n: number) => Math.abs(n * 10 - Math.round(n * 10)) < 1e-7;

/** Vérifie la forme de la saisie (genres, codes, champs, types, bornes). Lève une Error au message lisible. */
export function validerChangements(brut: unknown): Changement[] {
  if (!Array.isArray(brut) || brut.length === 0) throw new Error('Aucun changement.');
  if (brut.length > 300) throw new Error('Trop de changements en une fois (300 au plus).');
  const vus = new Set<string>();
  return brut.map((x) => {
    const o = (x ?? {}) as Objet;
    const genre = o['genre'];
    const code = typeof o['code'] === 'string' ? o['code'] : '';
    // Compatibilité : un changement sans « champ » est un changement de prix.
    const champ = (o['champ'] ?? 'prix') as Champ;
    const valeur = o['valeur'] !== undefined ? o['valeur'] : o['prix'];
    if (!estGenre(genre)) throw new Error(`Type non modifiable : ${String(genre)}.`);
    const unite = CHAMPS[genre][champ];
    if (!unite) throw new Error(`${code} : « ${String(champ)} » ne se modifie pas pour ce type.`);
    const cible = objetVise(genre, code);
    if (!cible) throw new Error(`Code inconnu : ${code}.`);
    const quantite = champ === 'palier' ? nombre(o['quantite']) : undefined;
    const cle = `${genre}:${code}:${champ}:${quantite ?? ''}`;
    if (vus.has(cle)) throw new Error(`${code} : « ${champ} » changé deux fois.`);
    vus.add(cle);

    if (unite === 'texte') {
      const t = typeof valeur === 'string' ? valeur.trim() : '';
      if (t.length < 1 || t.length > 200) throw new Error(`${code} : libellé vide ou trop long (200 caractères au plus).`);
      return { genre, code, champ, valeur: t };
    }
    if (unite === 'statut') {
      if (!STATUTS.includes(valeur as StatutOffre)) throw new Error(`${code} : statut invalide.`);
      return { genre, code, champ, valeur: valeur as StatutOffre };
    }
    // Champs facultatifs : seul le prix annuel d'un abonnement peut être retiré (null).
    if (valeur === null && champ === 'prix_annuel') return { genre, code, champ, valeur: null };
    const n = typeof valeur === 'number' ? valeur : Number.NaN;
    if (!Number.isFinite(n) || n < 0) throw new Error(`${code} : valeur invalide.`);
    if (champ === 'palier') {
      const m = cible as { paliers?: { quantite: number }[] };
      if (!m.paliers?.some((p) => p.quantite === quantite)) throw new Error(`${code} : pas de palier de ${quantite}.`);
    }
    if (champ === 'prix_reduit' && (cible as { prixReduitHT?: number }).prixReduitHT === undefined) {
      throw new Error(`${code} : pas de prix réduit.`);
    }
    if (champ === 'jetons_mensuels' && (cible as { famille?: string }).famille !== 'plateforme') throw new Error(`${code} : jetons mensuels réservés aux formules de la plateforme.`);
    if ((champ === 'credits' || champ === 'recharge') && (cible as { famille?: string }).famille !== 'api') throw new Error(`${code} : réservé aux formules API.`);
    switch (unite) {
      case 'pct':
        if (n > 100 || !dixiemes(n)) throw new Error(`${code} : pourcentage entre 0 et 100 (0,1 près).`);
        break;
      case 'jetons':
      case 'nombre':
        if (!Number.isInteger(n) || n > NOMBRE_MAX) throw new Error(`${code} : nombre entier attendu.`);
        if (champ === 'jetons' && n < 1) throw new Error(`${code} : un pack contient au moins 1 jeton.`);
        if (unite === 'jetons' && n > PRIX_MAX) throw new Error(`${code} : valeur invalide.`);
        break;
      case 'eur':
        if (n > PRIX_MAX) throw new Error(`${code} : valeur invalide.`);
        // Prix convertis en jetons (1 jeton = 0,10 €) : au dixième ; prix annuel et recharge : au centime.
        if (champ === 'prix_annuel' || champ === 'recharge') {
          if (!centimes(n)) throw new Error(`${code} : au centime près.`);
        } else if (!dixiemes(n)) {
          throw new Error(`${code} : le prix doit être un multiple de 0,10 € (1 jeton).`);
        }
        break;
    }
    return { genre, code, champ, valeur: n, ...(quantite !== undefined ? { quantite } : {}) };
  });
}

/**
 * GRILLE-H-1 : numéros PRIS par le code sans ligne en base — grilles figées 2026-12-f (film, grille-film.ts) et 2026-12-g
 * (images, grille-images.ts), grille unique 2026-12-h (grille-2026-12-h.ts et sa migration). Une publication depuis
 * Administration › Tarifs ne les reçoit jamais (deux contenus sous un même numéro sont interdits ; mission-carte.ts relit
 * un devis 2026-12-f / 2026-12-g dans la grille figée) : après 2026-12-e vient 2026-12-i. Concordance testée.
 * GRILLE-K-1 : + 2026-12-k, publiée par la migration structurelle (M12b dépend de M07) : une publication d'administration
 * faite avant cette migration ne prend jamais ce numéro (après 2026-12-j vient 2026-12-l).
 */
export const VERSIONS_RESERVEES: readonly string[] = [VERSION_GRILLE_FILM, VERSION_GRILLE_IMAGES, VERSION_GRILLE_H, VERSION_GRILLE_K];

/** Version suivante : même mois → lettre suivante ; nouveau mois → « a ». Format imposé par la base : AAAA-MM-[a-z]. */
export function versionSuivante(existantes: readonly string[], maintenant: Date): string {
  // GRILLE-H-1 : saute les numéros réservés (VERSIONS_RESERVEES) ; sans eux, calcul d'avant à l'identique.
  let v = versionSuivanteBrute(existantes, maintenant);
  const prises = [...existantes];
  while (VERSIONS_RESERVEES.includes(v)) {
    prises.push(v);
    v = versionSuivanteBrute(prises, maintenant);
  }
  return v;
}

function versionSuivanteBrute(existantes: readonly string[], maintenant: Date): string {
  const mois = new Intl.DateTimeFormat('fr-CA', { timeZone: 'Europe/Paris', year: 'numeric', month: '2-digit' }).format(maintenant).slice(0, 7);
  const valides = existantes.filter((v) => /^\d{4}-\d{2}-[a-z]$/.test(v)).sort();
  const plusGrande = valides.at(-1) ?? '';
  // Jamais en arrière : si une version d'un mois postérieur existe (horloge), on continue après elle.
  const base = plusGrande.slice(0, 7) > mois ? plusGrande.slice(0, 7) : mois;
  const memeMois = valides.filter((v) => v.startsWith(`${base}-`));
  if (!memeMois.length) return `${base}-a`;
  const derniere = memeMois.at(-1)!.charCodeAt(8);
  if (derniere >= 'z'.charCodeAt(0)) throw new Error(`26 grilles déjà publiées en ${base} : attendez le mois suivant.`);
  return `${base}-${String.fromCharCode(derniere + 1)}`;
}

/** Libellé lisible de la ligne visée (pour le récapitulatif). */
function libelleDe(genre: GenreModifiable, code: string): string {
  if (genre === 'acte_jetons') return ACTES_JETONS_LIBELLES[code as CodeActeJetons] ?? code;
  return String((objetVise(genre, code) as { libelle?: string } | null)?.libelle ?? code);
}

/** Valeur actuelle d'un champ (catalogue en mémoire). */
export function valeurActuelle(c: Pick<Changement, 'genre' | 'code' | 'champ' | 'quantite'>): number | string | null {
  const o = objetVise(c.genre, c.code) as Objet | null;
  if (!o) return null;
  switch (c.champ) {
    case 'prix':
      if (c.genre === 'acte_jetons') return ACTES_JETONS[c.code as CodeActeJetons];
      return nombre(c.genre === 'abonnement' ? o['prixMensuelHT'] : o['prixHT']);
    case 'libelle': return libelleDe(c.genre, c.code);
    case 'statut': return String(o['statutOffre']);
    case 'prix_reduit': return nombreOu(o['prixReduitHT']) ?? null;
    case 'palier': return (o['paliers'] as { quantite: number; prixHT: number }[] | undefined)?.find((p) => p.quantite === c.quantite)?.prixHT ?? null;
    case 'jetons': return nombre(o['jetons']);
    case 'prix_annuel': return nombreOu(o['prixMensuelAnnuelHT']) ?? null;
    case 'jetons_mensuels': return nombreOu(o['jetonsMensuels']) ?? null;
    case 'credits': return nombreOu(o['credits']) ?? null;
    case 'recharge': return nombreOu(o['rechargeParMilleHT']) ?? null;
    case 'valeur': return nombre(o['valeur']);
  }
}

function appliquerChangement(c: Changement): void {
  const v = c.valeur;
  if (c.genre === 'acte_jetons') {
    if (c.champ === 'prix') ACTES_JETONS[c.code as CodeActeJetons] = v as number;
    else ACTES_JETONS_LIBELLES[c.code as CodeActeJetons] = v as string;
    return;
  }
  const o = objetVise(c.genre, c.code) as Objet;
  switch (c.champ) {
    case 'prix': o[c.genre === 'abonnement' ? 'prixMensuelHT' : 'prixHT'] = v; break;
    case 'libelle': o['libelle'] = v; break;
    case 'statut': o['statutOffre'] = v; break;
    case 'prix_reduit': o['prixReduitHT'] = v; break;
    case 'palier':
      o['paliers'] = (o['paliers'] as { quantite: number; prixHT: number }[]).map((p) => (p.quantite === c.quantite ? { ...p, prixHT: v as number } : p));
      break;
    case 'jetons': o['jetons'] = v; break;
    case 'prix_annuel': o['prixMensuelAnnuelHT'] = v; break;
    case 'jetons_mensuels': o['jetonsMensuels'] = v; break;
    case 'credits': o['credits'] = v; break;
    case 'recharge': o['rechargeParMilleHT'] = v; break;
    case 'valeur': o['valeur'] = v; break;
  }
  // Pack de jetons : la remise affichée suit le prix et le nombre de jetons.
  if (c.genre === 'pack_jetons' && (c.champ === 'prix' || c.champ === 'jetons')) {
    const p = o as unknown as { prixHT: number; jetons: number; remisePct: number };
    p.remisePct = Math.round((1 - p.prixHT / (p.jetons * JETON_VALEUR_EUR)) * 100);
  }
}

/**
 * Cohérence de la grille en mémoire. `erreurs` : la publication est refusée ; `alertes` : affichées, non bloquantes.
 */
export function controlerGrille(): { erreurs: string[]; alertes: string[] } {
  const erreurs: string[] = [];
  const alertes: string[] = [];
  const mod = (c: string) => MODULES_MISSION.find((m) => m.code === c)!;
  for (const m of MODULES_MISSION) {
    if (m.statutOffre !== 'disponible') continue;
    for (const d of m.dependances) {
      if (d.sorte === 'obligatoire' && mod(d.code).statutOffre !== 'disponible') {
        erreurs.push(`${m.code} ${m.libelle} est ouvert mais exige ${d.code} ${mod(d.code).libelle}, qui ne l'est pas.`);
      }
    }
  }
  for (const p of PACKS_MISSION) {
    const somme = sommeModulesPackHT(p);
    if (p.statutOffre === 'disponible') {
      for (const l of p.modules) {
        const m = mod(l.code);
        if (m.statutOffre !== 'disponible') erreurs.push(`${p.libelle} est ouvert mais contient ${m.code} ${m.libelle}, fermé.`);
        else if (m.prixHT === 0) erreurs.push(`${p.libelle} est ouvert mais contient ${m.code} ${m.libelle}, inclus (0 €) : un pack ne s'applique qu'aux modules payants.`);
      }
      if (p.prixHT >= somme) erreurs.push(`${p.libelle} est ouvert à ${p.prixHT} € pour ${somme} € de modules : aucune économie.`);
    } else if (p.prixHT >= somme) {
      alertes.push(`${p.libelle} : ${p.prixHT} € pour ${somme} € de modules (aucune économie).`);
    }
  }
  for (const m of MODULES_MISSION) {
    if (m.prixReduitHT !== undefined && m.prixReduitHT > m.prixHT) alertes.push(`${m.code} : prix réduit (${m.prixReduitHT} €) au-dessus du prix normal.`);
    for (const p of m.paliers ?? []) {
      if (p.prixHT > m.prixHT * p.quantite) alertes.push(`${m.code} : palier de ${p.quantite} (${p.prixHT} €) plus cher que ${p.quantite} × ${m.prixHT} €.`);
    }
  }
  for (const p of PACKS_JETONS) {
    if (p.remisePct < 0) alertes.push(`${p.libelle} : plus cher que la valeur des jetons (${p.jetons} × 0,10 €).`);
    if (p.remisePct > 15) alertes.push(`${p.libelle} : remise de ${p.remisePct} % (au-delà de 15 %, la marge du chat descend sous 2,55 × le coût).`);
  }
  for (const a of ABONNEMENTS) {
    if (a.prixMensuelAnnuelHT != null && a.prixMensuelAnnuelHT > a.prixMensuelHT) alertes.push(`${a.libelle} : prix annuel (par mois) au-dessus du prix mensuel.`);
  }
  return { erreurs, alertes };
}

/** Ancien nom. */
export function alertesGrille(): string[] {
  return controlerGrille().alertes;
}

export interface NouvelleGrille {
  version: string;
  empreinte: string;
  lignes: LigneCatalogue[];
  differences: DifferencePrix[];
  alertes: string[];
}

/**
 * Nouvelle grille = grille active de la base + changements. Synchrone : instantané, calcul, restauration — le catalogue
 * en mémoire n'est jamais laissé modifié. Lève une Error si la grille active n'est pas compatible avec le code, si rien
 * ne change, ou si la grille obtenue est incohérente (module ouvert qui exige un module fermé…).
 */
export function calculerNouvelleGrille(
  active: { version: string; empreinte: string; lignes: readonly LigneServeur[] },
  changements: readonly Changement[],
  version: string,
): NouvelleGrille {
  const avant = instantane();
  try {
    const r = appliquerGrilleServeur(active.version, active.empreinte, active.lignes);
    if (!r.ok) throw new Error(`Grille active incompatible avec le code déployé (${r.detail}) : redéployez avant de modifier les tarifs.`);
    const differences: DifferencePrix[] = [];
    for (const c of changements) {
      const avantValeur = valeurActuelle(c);
      if (avantValeur === c.valeur) continue;
      differences.push({
        genre: c.genre, code: c.code, champ: c.champ, ...(c.quantite !== undefined ? { quantite: c.quantite } : {}),
        libelle: libelleDe(c.genre, c.code), unite: CHAMPS[c.genre][c.champ]!, avant: avantValeur, apres: c.valeur,
      });
      appliquerChangement(c);
    }
    if (!differences.length) throw new Error('Rien ne change.');
    const { erreurs, alertes } = controlerGrille();
    if (erreurs.length) throw new Error(erreurs.join(' '));
    definirVersionGrille(version);
    return { version, empreinte: empreinteCatalogue(), lignes: lignesCatalogue(), differences, alertes };
  } finally {
    restaurer(avant);
  }
}

/** Une version publiée peut-elle être réactivée avec le code déployé ? (même structure : l'empreinte se retrouve) */
export function versionCompatible(version: string, empreinte: string, lignes: readonly LigneServeur[]): ResultatApplication {
  const avant = instantane();
  try {
    return appliquerGrilleServeur(version, empreinte, lignes);
  } finally {
    restaurer(avant);
  }
}
