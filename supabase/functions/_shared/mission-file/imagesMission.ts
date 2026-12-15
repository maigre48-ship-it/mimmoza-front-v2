// supabase/functions/_shared/mission-file/imagesMission.ts
// =============================================================================
// IMAGES-MISSION-1 — exécutant LONG du module M14 « Perspective photoréaliste » d'une mission de fond (worker Unreal du
// PC d'Albé, même file `studio_jobs` que le film). Modèle : filmMission.ts (FILM-MISSION-1), non modifié.
// -----------------------------------------------------------------------------
// INTERRUPTEUR : COPILOT_MISSION_IMAGES=actif (ÉTEINT par défaut ; seule la valeur exacte « actif » l'allume). Éteint,
// aucun chemin ne lit ce fichier : M14 reste « bientôt », la mission est identique à l'octet près (eteint-avant.json).
//
// Règles (mêmes décisions d'Albé que le film, appliquées aux vues) :
//   · VUES CHOISIES AU DEVIS parmi le catalogue des vues (VIS-03/VIS-04, src/lib/studio/catalogueVues.ts) : saisie de
//     la mission `images_vues = { vues: [...], conception_id? }`, relue sans confiance ; le devis porte M14 × (nombre de
//     vues) ; une vue livrée qui n'a pas été choisie n'est JAMAIS comptée ;
//   · « livré » = une vue en DÉFINITION FINALE déposée par le worker dans le dossier du travail ; l'APERÇU ne compte
//     JAMAIS (options « finale » seulement ; un résultat `qualite` ≠ « finale » ne livre aucune vue) ;
//   · DÉBIT PAR VUE LIVRÉE (catalogue : M14 = 149 € HT la vue, palier 5 vues 590 € ; le catalogue n'impose PAS le lot
//     complet) : k vues livrées sur n choisies → min(prix catalogue de k vues, forfait du devis × k / n), arrondi à
//     l'entier inférieur ; k = n → le forfait du devis ; k = 0 → rien de montré, remboursé en entier (R3) ;
//   · REMBOURSEMENT MOTIVÉ de chaque vue non livrée (raison du worker `vues_non_produites`, sinon raison générique),
//     écrite dans la raison de la ligne et dans le rapport ;
//   · délais propres (tranche.ts) : 7 jours au total, 24 h « en cours » sans nouvelles, comme le film ;
//   · maquette rendue = DERNIÈRE VERSION ENREGISTRÉE de la conception (celle du devis, sinon la conception fille de la
//     mission écrite par le pont) — MÊME RÈGLE que filmMission.ts. Raccord : la fonction de choix réutilisable de
//     FILM-PONT-ATELIER-1 remplacera `conceptionARendre` ci-dessous (une seule ligne d'appel), sans autre changement.
//   · PARCOURS-INTEGRATION-6 : `version_n: 'm07'` (sans `conception_id`) = « Maquette produite par M07 (à venir) » →
//     enfiler lit `etat.mission_pont.versionAtelier` (versionM07.ts), même version que le film (D-FPA-3) ; M07 pas livré →
//     attente dans la file (délai propre : 7 jours au plus) ; refus d'écriture → panne motivée → remboursé.
// =============================================================================

import { valeurInterrupteur } from '../config/interrupteurs.ts';
import { jetonsDepuisEur, moduleMission, prixModuleHT } from '../billing/catalogue.ts';
import type { LigneDevis } from '../billing/mission.ts';
import type { Bloc, BlocGalerieImages, ImageProjet } from '../conversation/blocs.ts';
import { PanneModule, type ContexteExecution, type Prealable, type ResultatModule } from '../mission-carte/execution.ts';
import type { ClientMissionCarte } from '../mission-carte/port-supabase.ts';
import { portStudioServeur, type ClientStudioServeur, type ConceptionFilmee, type PortStudioServeur } from '../rendu/fileStudioServeur.ts';
import { LEGENDE_IMAGES_MISSION, optionsImagesMission } from '../rendu/optionsImagesServeur.ts';
import { MAX_VUES_PAR_IMAGE, VUES_CATALOGUE, libelleVue, vuesDisponibles, type VueCatalogue } from '../../../../src/lib/studio/catalogueVues.ts';
import type { IdentiteMission } from './identite.ts';
import { lirePont } from './pontProjet.ts';
import type { DelaisModuleLong, EtatTravail, ExecuteurLong, ReglementPartiel } from './tranche.ts';
import { VERSION_N_M07, versionDeM07PourRendu } from './versionM07.ts';

export const INTERRUPTEUR_MISSION_IMAGES = 'COPILOT_MISSION_IMAGES';
/** Seule la valeur exacte « actif » allume les images en mission. */
export const missionImagesActive = (lire: (k: string) => string | undefined): boolean => valeurInterrupteur(lire, INTERRUPTEUR_MISSION_IMAGES) === 'actif';
export const MODULE_IMAGES = 'M14' as const;
/** Saisie de la mission qui porte le choix du devis : `{ vues: VueCatalogue[], conception_id?: uuid }`. */
export const CLE_SAISIE_IMAGES = 'images_vues';
/** Vues au plus par mission : un seul travail d'image (worker et base : 6 vues au plus par image). */
export const VUES_MISSION_MAX = MAX_VUES_PAR_IMAGE;

const JOUR = 24 * 3600_000;
/** Délais des images : 7 jours au total ; 24 h « en cours » sans nouvelles (mêmes délais que le film). */
export const DELAIS_IMAGES: DelaisModuleLong = {
  livraisonMaxMs: 7 * JOUR,
  silenceMaxMs: JOUR,
  service: 'machine de rendu',
  phraseAttente: 'les images sont calculées par la machine de rendu de Mimmoza (poste dédié) : elles démarrent dès qu’elle est allumée et libre ; aucun délai n’est garanti ; chaque vue non livrée sous 7 jours est remboursée automatiquement.',
};

/** PARCOURS-INTEGRATION-6 : attente maximale de la version produite par M07 avant d'arrêter les images (délai propre : 7 jours). */
export const ATTENTE_M07_IMAGES_MS = DELAIS_IMAGES.livraisonMaxMs;

const RE_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const estObj = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x);
/** Même règle que `cheminDuClient` de rendu/executeurs.ts (recopiée, comme cheminDuClientFilm ; concordance testée). */
export function cheminDuClientImages(chemin: unknown, userId: string): chemin is string {
  return typeof chemin === 'string' && chemin.startsWith(`${userId}/`) && !chemin.includes('..') && chemin.length <= 400;
}

export interface ChoixImages {
  readonly vues: VueCatalogue[]; readonly conceptionId: string | null;
  /** DÉCISION ALBÉ 11/12 (D-FPA-3) : version de l'Atelier 3D choisie au devis (null : règle d'avant, dernière version). */
  readonly versionN: number | null;
  /** PARCOURS-INTEGRATION-6 : version choisie au devis = celle que M07 produira (`version_n: 'm07'`). Absent sinon. */
  readonly versionM07?: true;
}

/** Vues choisies au devis : 1 à 6 vues « cochables » du catalogue, sans doublon, rendues dans l'ordre du catalogue. Pur. */
export function vuesChoisiesNettes(v: unknown, dispo: readonly VueCatalogue[] = vuesDisponibles()): { ok: true; vues: VueCatalogue[] } | { ok: false; raison: string } {
  if (!Array.isArray(v) || v.length < 1) return { ok: false, raison: 'aucune vue choisie au devis' };
  if (v.length > VUES_MISSION_MAX) return { ok: false, raison: `${VUES_MISSION_MAX} vues au plus par mission` };
  if (new Set(v).size !== v.length) return { ok: false, raison: 'vue choisie deux fois' };
  const refusee = v.find((x) => typeof x !== 'string' || !(dispo as readonly string[]).includes(x));
  if (refusee !== undefined) return { ok: false, raison: `vue « ${String(refusee).slice(0, 40)} » absente du catalogue des vues produites` };
  return { ok: true, vues: VUES_CATALOGUE.filter((x) => (v as string[]).includes(x)) };
}

/** Choix du devis lu SANS confiance dans les saisies de la mission. Pur. */
export function lireChoixImages(saisies: Readonly<Record<string, unknown>> | undefined): { ok: true; choix: ChoixImages } | { ok: false; raison: string } {
  const brut = saisies?.[CLE_SAISIE_IMAGES];
  if (!estObj(brut)) return { ok: false, raison: 'vues non choisies au devis' };
  const v = vuesChoisiesNettes(brut.vues);
  if (!v.ok) return v;
  const c = brut.conception_id;
  if (c !== undefined && c !== null && !(typeof c === 'string' && RE_UUID.test(c))) return { ok: false, raison: 'maquette du devis : identifiant de conception invalide' };
  // DÉCISION ALBÉ 11/12 (D-FPA-3) : version de l'Atelier choisie au devis, lue comme `lireChoixFilm` (absente : comportement
  // d'avant, à l'identique) ; présente → entier 1..999 999 ET conception présente.
  const n = brut.version_n;
  // PARCOURS-INTEGRATION-6 : « Maquette produite par M07 (à venir) » — explicite, et sans conception (même règle que le film).
  if (n === VERSION_N_M07) {
    if (c !== undefined && c !== null) return { ok: false, raison: 'maquette du devis : « M07 (à venir) » ne porte pas de conception' };
    return { ok: true, choix: { vues: v.vues, conceptionId: null, versionN: null, versionM07: true } };
  }
  if (n !== undefined && n !== null && !(Number.isInteger(n) && (n as number) >= 1 && (n as number) <= 999_999 && typeof c === 'string')) {
    return { ok: false, raison: 'maquette du devis : version de l’Atelier 3D invalide' };
  }
  return { ok: true, choix: { vues: v.vues, conceptionId: typeof c === 'string' ? c : null, versionN: typeof n === 'number' ? n : null } };
}

/** Saisie `images_vues` de la mission (posée par l'outil `mission_carte` à la validation). */
export function saisieDesVues(vues: readonly string[], conceptionId?: string | null, versionN?: number | typeof VERSION_N_M07 | null): Record<string, unknown> {
  // PARCOURS-INTEGRATION-6 : « Maquette produite par M07 (à venir) » → `version_n: 'm07'`, sans conception.
  if (versionN === VERSION_N_M07) return { [CLE_SAISIE_IMAGES]: { vues: [...vues], version_n: VERSION_N_M07 } };
  return { [CLE_SAISIE_IMAGES]: {
    vues: [...vues], ...(conceptionId ? { conception_id: conceptionId } : {}),
    // DÉCISION ALBÉ 11/12 (D-FPA-3) : même { conception_id, version_n } que `film_scenario` quand la version est choisie au devis.
    ...(conceptionId && versionN ? { version_n: versionN } : {}),
  } };
}

/**
 * Préalable de M14 (avant tout démarrage) : vues choisies au devis, lisibles, et AUTANT que la quantité facturée au devis.
 * Lève une PanneModule MOTIVÉE (rien de montré → remboursé), sinon rend le choix à l'exécutant. Pur.
 */
export const prealableImages: Prealable = ({ ligne, saisies }) => {
  const l = lireChoixImages(saisies);
  if (!l.ok) return Promise.reject(new PanneModule(`préalable de M14 : ${l.raison}`));
  if (l.choix.vues.length !== ligne.quantite) {
    return Promise.reject(new PanneModule(`préalable de M14 : ${l.choix.vues.length} vue(s) choisie(s) pour ${ligne.quantite} vue(s) au devis`));
  }
  return Promise.resolve({ images: {
    vues: l.choix.vues, conception_id: l.choix.conceptionId,
    ...(l.choix.versionN !== null ? { version_n: l.choix.versionN } : {}),
    ...(l.choix.versionM07 ? { version_n: VERSION_N_M07 } : {}),
  } });
};

const choixDuContexte = (c: ContexteExecution): ChoixImages | null => {
  const f = c.prealable?.images;
  if (!estObj(f)) return null;
  const l = lireChoixImages({ [CLE_SAISIE_IMAGES]: { vues: f.vues, conception_id: f.conception_id, ...(f.version_n !== undefined ? { version_n: f.version_n } : {}) } });
  return l.ok ? l.choix : null;
};

export interface VueLivree {
  readonly vue: VueCatalogue; readonly libelle: string; readonly jpeg: string; readonly png: string | null;
  readonly largeur: number | null; readonly hauteur: number | null;
}
export interface VueNonLivree { readonly vue: VueCatalogue; readonly libelle: string; readonly raison: string }

const RAISON_GENERIQUE = 'vue non livrée par la machine de rendu';
const texteCourt = (v: unknown, max = 300): string | null => (typeof v === 'string' && v.trim() ? v.replace(/\s+/g, ' ').trim().slice(0, max) : null);
const dimension = (v: unknown): number | null => (typeof v === 'number' && Number.isInteger(v) && v > 0 && v <= 20_000 ? v : null);

/**
 * Vues de CE travail réellement livrées en définition finale, parmi celles CHOISIES au devis. Aperçu (`qualite` ≠
 * « finale ») → aucune vue livrée. Une vue non choisie, hors du dossier du travail, d'un autre client, sans JPEG, ou en
 * double n'est jamais comptée. Chaque vue choisie non livrée porte sa raison (celle du worker si elle est donnée). Pur.
 */
export function vuesFinalesDuTravail(resultat: Readonly<Record<string, unknown>>, userId: string, travailId: string, choisies: readonly VueCatalogue[]): {
  readonly livrees: VueLivree[]; readonly nonLivrees: VueNonLivree[]; readonly ignorees: string[]; readonly avertissements: string[]; readonly apercu: boolean;
} {
  const apercu = resultat.qualite !== 'finale';
  const dossier = `${userId}/${travailId}/`;
  const livrees: VueLivree[] = [];
  const ignorees: string[] = [];
  if (!apercu && Array.isArray(resultat.images)) {
    for (const i of resultat.images) {
      if (!estObj(i) || typeof i.vue !== 'string') continue;
      const vue = i.vue as VueCatalogue;
      const jpeg = i.jpeg_path;
      if (!choisies.includes(vue)) { ignorees.push(`${String(i.vue).slice(0, 40)} (vue non choisie au devis : non comptée)`); continue; }
      if (livrees.some((l) => l.vue === vue)) continue;
      if (!cheminDuClientImages(jpeg, userId) || !jpeg.startsWith(dossier) || !/\.jpe?g$/i.test(jpeg)) { ignorees.push(`${vue} (fichier hors du dossier du travail : non comptée)`); continue; }
      const png = i.png_path;
      livrees.push({
        vue, libelle: libelleVue(vue), jpeg,
        png: cheminDuClientImages(png, userId) && png.startsWith(dossier) && /\.png$/i.test(png) ? png : null,
        largeur: dimension(i.largeur), hauteur: dimension(i.hauteur),
      });
    }
  }
  const raisons = new Map<string, string>();
  if (Array.isArray(resultat.vues_non_produites)) {
    for (const x of resultat.vues_non_produites) {
      if (estObj(x) && typeof x.id === 'string') raisons.set(x.id, texteCourt(x.raison) ?? RAISON_GENERIQUE);
      else if (typeof x === 'string') raisons.set(x, RAISON_GENERIQUE);
    }
  }
  const nonLivrees = choisies.filter((v) => !livrees.some((l) => l.vue === v)).map((vue) => ({
    vue, libelle: libelleVue(vue),
    raison: apercu ? 'la machine de rendu a livré un APERÇU, pas la définition finale : non comptée' : raisons.get(vue) ?? RAISON_GENERIQUE,
  }));
  const avertissements = Array.isArray(resultat.avertissements)
    ? resultat.avertissements.filter((x): x is string => typeof x === 'string').map((x) => x.slice(0, 300)).slice(0, 8) : [];
  return { livrees, nonLivrees, ignorees, avertissements, apercu };
}

/**
 * Jetons dus pour k vues livrées sur n choisies : forfait du devis si k = n ; sinon min(prix catalogue de k vues,
 * forfait × k / n arrondi à l'entier inférieur) — jamais plus que le devis, jamais plus que le catalogue. Pur.
 */
export function jetonsPourVuesLivrees(k: number, n: number, forfaitJetons: number): number {
  if (!(n > 0) || !(k > 0)) return 0;
  if (k >= n) return forfaitJetons;
  const m = moduleMission(MODULE_IMAGES);
  const catalogue = m ? jetonsDepuisEur(prixModuleHT(m, k)) : forfaitJetons;
  return Math.min(catalogue, Math.floor((forfaitJetons * k) / n), forfaitJetons);
}

/** Raison écrite sur la ligne (≤ 2000 caractères) : vues livrées et débitées, remboursement motivé de chaque vue non livrée. */
export function raisonReglementVues(livrees: readonly { libelle: string }[], nonLivrees: readonly VueNonLivree[], jetons: number, forfait: number): string {
  const l = `${livrees.length} vue(s) livrée(s) en définition finale et débitée(s) (${jetons} jetons sur ${forfait}) : ${livrees.map((x) => x.libelle).join(', ')}.`;
  const r = nonLivrees.map((x) => `« ${x.libelle} » non livrée, remboursée : ${x.raison}`).join(' ; ');
  return `${l} ${r ? `${r}. ` : ''}Le reste du devis vous est rendu à la clôture de la mission.`.slice(0, 2000);
}

/**
 * Règlement à l'unité de M14, relu sur le résultat SAUVÉ (`donnees.images`) — jamais recalculé ailleurs. null : toutes
 * les vues choisies sont livrées (forfait du devis, voie ordinaire). Pur.
 */
export function reglementVues(res: ResultatModule, ligne: LigneDevis): ReglementPartiel | null {
  const d = estObj(res.donnees) && estObj(res.donnees.images) ? res.donnees.images : null;
  if (!d || !Array.isArray(d.livrees) || !Array.isArray(d.non_livrees)) return null;
  const k = d.livrees.length;
  const n = k + d.non_livrees.length;
  if (k >= n || k === 0) return null;
  const jetons = jetonsPourVuesLivrees(k, n, ligne.prix_jetons);
  const livrees = (d.livrees as Record<string, unknown>[]).map((x) => ({ libelle: String(x.libelle ?? x.vue ?? '') }));
  const nonLivrees = (d.non_livrees as Record<string, unknown>[]).map((x) => ({ vue: String(x.vue) as VueCatalogue, libelle: String(x.libelle ?? x.vue ?? ''), raison: String(x.raison ?? RAISON_GENERIQUE) }));
  return { jetons, raison: raisonReglementVues(livrees, nonLivrees, jetons, ligne.prix_jetons) };
}

/**
 * Maquette à rendre : la conception du devis, sinon celle de la mission (pont), dans sa DERNIÈRE version enregistrée —
 * MÊME RÈGLE que filmMission.ts (`enfiler`). RACCORD FILM-PONT-ATELIER-1 : remplacer le corps par l'appel à la fonction de
 * choix réutilisable quand elle sera fusionnée (même entrée : choix du devis, base, identité, port ; même sortie).
 */
async function conceptionARendre(a: { db: ClientMissionCarte; identite: IdentiteMission; port: PortStudioServeur }, conceptionDuDevis: string | null): Promise<ConceptionFilmee> {
  const conceptionId = conceptionDuDevis ?? (await lirePont(a.db, a.identite)).conceptionId ?? null;
  if (!conceptionId || !RE_UUID.test(conceptionId)) throw new PanneModule('aucune maquette à rendre : pas de conception rattachée à la mission');
  const version = await a.port.derniereVersion(conceptionId);
  if (!version) throw new PanneModule('aucune maquette à rendre : la conception n’a aucune version enregistrée dans l’Atelier 3D');
  return version;
}

/** DÉCISION ALBÉ 11/12 (D-FPA-3) : la version de l'Atelier choisie au devis, et elle seule (même règle que filmMission.ts). */
async function versionEnregistree(port: PortStudioServeur, conceptionId: string, n: number): Promise<ConceptionFilmee> {
  const choisie = port.versionEnregistree ? await port.versionEnregistree(conceptionId, n) : null;
  if (!choisie) throw new PanneModule(`la version ${n} de l’Atelier 3D choisie au devis est introuvable chez le propriétaire : aucune image n’est rendue`);
  return choisie;
}

/** Exécutant long M14. Le port de la file est celui du serveur, au nom de l'identité de mission. */
export function executeurImages(a: {
  readonly db: ClientMissionCarte; readonly identite: IdentiteMission; readonly port?: PortStudioServeur;
}): ExecuteurLong {
  const port = a.port ?? portStudioServeur(a.db as unknown as ClientStudioServeur, a.identite);
  let dernier: { id: string; vues: VueCatalogue[] } | null = null;
  return {
    delais: DELAIS_IMAGES,
    reglementPartiel: reglementVues,
    async enfiler(c: ContexteExecution, cle: string) {
      const choix = choixDuContexte(c);
      if (!choix) throw new PanneModule('vues du devis non transmises à l’exécutant des images');
      if (!port.deposerImages) throw new PanneModule('dépôt des images indisponible sur ce serveur');
      // DÉCISION ALBÉ 11/12 (D-FPA-3, raccord FILM-PONT-ATELIER-1) : version choisie au devis → `versionEnregistree`
      // (relue chez le propriétaire ; introuvable → panne motivée, JAMAIS une autre version) ; sinon règle d'avant.
      // PARCOURS-INTEGRATION-6 : « M07 (à venir) » → la version écrite par M07 (pont), la même que celle du film.
      const version = choix.versionM07
        ? await versionDeM07PourRendu({ db: a.db, identite: a.identite, port, c, module: 'M14', attenteMaxMs: ATTENTE_M07_IMAGES_MS })
        : choix.versionN !== null && choix.conceptionId
        ? await versionEnregistree(port, choix.conceptionId, choix.versionN)
        : await conceptionARendre({ db: a.db, identite: a.identite, port }, choix.conceptionId);
      const r = await port.deposerImages({ conception: version, options: optionsImagesMission(choix.vues), cle, titre: `Images du projet — ${choix.vues.length} vue(s)` });
      return { travailId: r.job.id };
    },
    async lire(travailId: string): Promise<EtatTravail | null> {
      const t = await port.lire(travailId);
      if (!t) return null;
      // Vues relues dans les options DU TRAVAIL (validées au dépôt) : la livraison n'est comparée qu'à elles.
      const vo = t.options && Array.isArray(t.options.vues) ? vuesChoisiesNettes(t.options.vues) : null;
      dernier = { id: travailId, vues: vo && vo.ok ? vo.vues : [] };
      return { statut: t.statut, progression: t.progression ?? null, etape: t.etape ?? null, erreur: t.erreur ?? null, resultat: t.resultat ?? null, majLe: t.maj_le ?? null };
    },
    finaliser(resultat, c) {
      if (!dernier) return Promise.reject(new PanneModule('travail des images inconnu à la livraison'));
      const choix = choixDuContexte(c);
      // Vues comptables : celles du devis ET du travail déposé (jamais une vue ajoutée en route).
      const choisies = (choix?.vues ?? dernier.vues).filter((v) => dernier!.vues.includes(v));
      if (!choisies.length) return Promise.reject(new PanneModule('vues du devis introuvables à la livraison : rien n’est livré'));
      const f = vuesFinalesDuTravail(resultat, a.identite.userId, dernier.id, choisies);
      if (!f.livrees.length) {
        const motifs = f.nonLivrees.map((x) => `« ${x.libelle} » : ${x.raison}`).join(' ; ');
        return Promise.reject(new PanneModule(`aucune vue livrée en définition finale (${motifs || 'raison non transmise'})`.slice(0, 600)));
      }
      const images: ImageProjet[] = f.livrees.map((l) => ({
        id: `m14-${dernier!.id}-${l.vue}`.slice(0, 200),
        media: { seau: 'studio-rendus', chemin: l.jpeg, ...(l.largeur ? { largeur: l.largeur } : {}), ...(l.hauteur ? { hauteur: l.hauteur } : {}) },
        nature: 'rendu_fidele', legende: `${l.libelle} — ${LEGENDE_IMAGES_MISSION}`, origine: { type: 'studio_job', id: dernier!.id },
      }));
      const galerie: BlocGalerieImages = { type: 'galerie_images', titre: 'Images du projet', images, resume: `${f.livrees.length} vue(s) livrée(s) en définition finale.` };
      const md = ['### Images du projet',
        `${f.livrees.length} vue(s) sur ${choisies.length} livrée(s) en définition finale par la machine de rendu de Mimmoza. ${LEGENDE_IMAGES_MISSION} : image de synthèse calculée à partir de la maquette 3D, ce n’est pas une photographie.`,
        ...(f.nonLivrees.length ? ['', '**Vues non livrées — remboursées**', ...f.nonLivrees.map((x) => `- ${x.libelle} : ${x.raison}`)] : []),
        ...(f.avertissements.length ? ['', '**À savoir**', ...f.avertissements.map((x) => `- ${x}`)] : [])].join('\n');
      const blocs: Bloc[] = [galerie, { type: 'texte', markdown: md, resume: 'Images livrées.' }];
      return Promise.resolve({
        blocs, artefacts: f.livrees.map((l) => `studio-rendus:${l.jpeg}`),
        donnees: { images: {
          travail_id: dernier.id, qualite: 'finale', vues_choisies: choisies,
          livrees: f.livrees.map((l) => ({ vue: l.vue, libelle: l.libelle, jpeg_path: l.jpeg, png_path: l.png, largeur: l.largeur, hauteur: l.hauteur })),
          non_livrees: f.nonLivrees.map((x) => ({ vue: x.vue, libelle: x.libelle, raison: x.raison })),
          ...(f.ignorees.length ? { ignorees: f.ignorees.slice(0, 12) } : {}),
          jetons_dus: f.nonLivrees.length ? jetonsPourVuesLivrees(f.livrees.length, choisies.length, c.ligne.prix_jetons) : c.ligne.prix_jetons,
        } },
      } satisfies ResultatModule);
    },
    async abandonner(travailId: string, raison: string) {
      return await port.annuler(travailId, raison);
    },
  };
}
