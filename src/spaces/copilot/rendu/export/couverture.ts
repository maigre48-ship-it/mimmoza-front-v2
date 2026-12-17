// src/spaces/copilot/rendu/export/couverture.ts
// =============================================================================
// COUVERTURE-1 — Page de couverture du dossier de financement (PDF et Word). Module PUR (testé par node --test).
//   · Le projet a un VRAI visuel (image d'un bloc `galerie_images` / `galerie_variantes`, fichier réel du projet) :
//     la couverture l'utilise, avec sa légende habituelle (« Rendu du projet — non contractuel » pour un rendu ;
//     « Image d’inspiration — non contractuelle » si le projet n'a qu'une image d'inspiration).
//   · Sinon : une ILLUSTRATION GÉNÉRIQUE (maquette blanche sur un bureau, public/illustrations/couverture/) est choisie
//     automatiquement et de façon déterministe selon le programme ; elle porte TOUJOURS la mention
//     « Illustration — ne représente pas le projet ». Jamais d'image inventée présentée comme le projet.
//   · Textes : « Dossier de financement », nom du projet, adresse, commune, référence cadastrale (si connue), date
//     d'édition, « Établi avec Mimmoza ». Aucun prix ni chiffre clé sur la couverture.
//   · BANQUE-FORME-1 (facultatif, comportement par défaut INCHANGÉ) :
//       – `porteur` : raison sociale du porteur de projet, affichée sur la couverture (« Présenté par … ») quand elle
//         est fournie (jamais déduite) ;
//       – `sansIllustration: true` : quand le projet n'a pas de visuel réel, PAS d'illustration générique (couverture
//         typographique, sans mention d'image) — pour le dossier banque, où l'illustration n'apporte rien au banquier.
// =============================================================================
import type { ImageProjet, RefMedia } from '../../../../../supabase/functions/_shared/conversation/blocs.ts';
import type { DonneesProjet } from './donneesProjet.ts';
import { dateFr } from './etudeMarcheDocument.ts';

export type CleIllustration =
  | 'immeuble_ville' | 'collectif_balcons' | 'petit_collectif_vegetalise' | 'residence_jardin' | 'maisons_mitoyennes' | 'maisons_individuelles';

/** Les six illustrations génériques (fichiers du dossier public, servis par le site). */
export const ILLUSTRATIONS_COUVERTURE: Readonly<Record<CleIllustration, { readonly chemin: string; readonly description: string }>> = {
  immeuble_ville: { chemin: '/illustrations/couverture/couverture-immeuble-ville.jpg', description: 'immeuble de ville (type haussmannien)' },
  collectif_balcons: { chemin: '/illustrations/couverture/couverture-collectif-balcons.jpg', description: 'immeuble collectif moderne à balcons' },
  petit_collectif_vegetalise: { chemin: '/illustrations/couverture/couverture-petit-collectif-vegetalise.jpg', description: 'petit collectif à toitures végétalisées' },
  residence_jardin: { chemin: '/illustrations/couverture/couverture-residence-jardin.jpg', description: 'résidence en U autour d’un jardin' },
  maisons_mitoyennes: { chemin: '/illustrations/couverture/couverture-maisons-mitoyennes.jpg', description: 'maisons mitoyennes' },
  maisons_individuelles: { chemin: '/illustrations/couverture/couverture-maisons-individuelles.jpg', description: 'maisons individuelles à toits de tuiles' },
};
export const CLES_ILLUSTRATION = Object.keys(ILLUSTRATIONS_COUVERTURE) as readonly CleIllustration[];

export const MENTION_ILLUSTRATION = 'Illustration — ne représente pas le projet';
export const LEGENDE_RENDU_PROJET = 'Rendu du projet — non contractuel';
export const LEGENDE_INSPIRATION_PROJET = 'Image d’inspiration — non contractuelle';
export const ID_IMAGE_COUVERTURE = 'couverture';
export const TITRE_COUVERTURE = 'Dossier de financement';
export const ETABLI_AVEC = 'Établi avec Mimmoza';

/** Ce qui décrit le programme, relu dans les données du projet (aucune déduction au-delà de ces textes). */
export interface IndicesProgramme {
  /** Textes décrivant l'opération (nom du projet, titre du bilan, programme saisi). */
  readonly textes: readonly string[];
  /** Le projet porte un programme de logements (bilan) : c'est un collectif sauf mention contraire. */
  readonly logements: number | null;
  /** Niveaux maximum (enveloppe du règlement lu) : ≤ 3 (R+2) → petit collectif. */
  readonly niveauxMax: number | null;
}

export interface ChoixIllustration { readonly cle: CleIllustration; readonly raison: string }

const norm = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[’']/g, ' ').replace(/\s+/g, ' ');
const RE_VILLE = /\b(haussmann\w*|immeubles? (de ville|ancien|existant)s?|ancien immeuble|bati (ancien|existant)|batiment (ancien|existant)|rehabilit\w*|renov\w*|restructur\w*|reconversion|transformation (d un|de l|de bureaux|d immeuble)|surelevation)\b/;
const RE_MITOYENNES = /\b(mitoyen\w*|maisons? (de ville|accolees?|en bande|groupees?|jumelees?))\b/;
const RE_INDIVIDUELLES = /\b(lotissements?|lots? a batir|maisons? individuelles?|pavillon\w*|maisons?)\b/;
const RE_RESIDENCE = /\b(residences?|ilots?|plusieurs batiments|(deux|trois|quatre|cinq|six|[2-9]) batiments|batiments [a-f] (et|a) [a-f])\b/;
const RE_PETIT = /\b(petits? (collectifs?|immeubles?)|r ?\+ ?[0-2])(?![\d])/;
const RE_COLLECTIF = /\b(collectifs?|immeubles?|appartements?|logements)\b/;

/**
 * Choix DÉTERMINISTE de l'illustration générique (premier critère rempli, dans cet ordre) :
 *  1. immeuble de ville / ancien / réhabilitation → immeuble de ville ;
 *  2. maisons accolées (mitoyennes, de ville, en bande) → maisons mitoyennes ;
 *  3. maisons individuelles, lotissement, pavillons, « maison(s) » → maisons individuelles ;
 *  4. résidence, îlot, plusieurs bâtiments → résidence en U ;
 *  5. collectif (mot « collectif / immeuble / logements » ou programme de logements du bilan) : « petit collectif »,
 *     R+2 au plus ou règlement limité à 3 niveaux → petit collectif végétalisé ; sinon → collectif à balcons ;
 *  6. inconnu → collectif à balcons.
 */
export function choisirIllustration(ind: IndicesProgramme): ChoixIllustration {
  const textes = ind.textes.map((t) => t.trim()).filter(Boolean);
  const cherche = (re: RegExp) => textes.find((t) => re.test(norm(t)));
  const cite = (t: string) => `« ${t} »`;
  let t: string | undefined;
  if ((t = cherche(RE_VILLE))) return { cle: 'immeuble_ville', raison: `immeuble de ville, ancien ou réhabilitation : ${cite(t)}` };
  if ((t = cherche(RE_MITOYENNES))) return { cle: 'maisons_mitoyennes', raison: `maisons accolées : ${cite(t)}` };
  if ((t = cherche(RE_INDIVIDUELLES))) return { cle: 'maisons_individuelles', raison: `maisons individuelles : ${cite(t)}` };
  if ((t = cherche(RE_RESIDENCE))) return { cle: 'residence_jardin', raison: `résidence ou plusieurs bâtiments : ${cite(t)}` };
  const motCollectif = cherche(RE_COLLECTIF);
  const collectif = !!motCollectif || (ind.logements !== null && ind.logements > 1);
  if (collectif) {
    if ((t = cherche(RE_PETIT))) return { cle: 'petit_collectif_vegetalise', raison: `petit collectif : ${cite(t)}` };
    if (ind.niveauxMax !== null && ind.niveauxMax <= 3) return { cle: 'petit_collectif_vegetalise', raison: `petit collectif : ${ind.niveauxMax} niveau(x) au plus (R+${ind.niveauxMax - 1})` };
    return { cle: 'collectif_balcons', raison: motCollectif ? `collectif : ${cite(motCollectif)}` : `collectif : programme de ${ind.logements} logements` };
  }
  return { cle: 'collectif_balcons', raison: 'programme inconnu : illustration par défaut' };
}

/** Indices du programme relus dans les données du projet (+ textes saisis par l'utilisateur, facultatifs). Pure. */
export function indicesProgramme(d: DonneesProjet, saisis: readonly (string | null | undefined)[] = []): IndicesProgramme {
  const textes = [...saisis, d.titre, d.bilan?.titre].filter((x): x is string => typeof x === 'string' && !!x.trim());
  return {
    textes: [...new Set(textes)],
    logements: d.bilan?.programme?.logements ?? null,
    niveauxMax: d.urbanisme?.enveloppe?.niveaux ?? null,
  };
}

/** Image de la couverture : visuel réel du projet, ou illustration générique (toujours avec sa mention). */
export type ImageCouverture =
  | { readonly id: typeof ID_IMAGE_COUVERTURE; readonly source: 'projet'; readonly media: RefMedia; readonly legende: string }
  | { readonly id: typeof ID_IMAGE_COUVERTURE; readonly source: 'illustration'; readonly cle: CleIllustration; readonly chemin: string; readonly legende: typeof MENTION_ILLUSTRATION }
  /** BANQUE-FORME-1 : aucune image (option `sansIllustration`, projet sans visuel réel) ; aucune mention imprimée. */
  | { readonly id: typeof ID_IMAGE_COUVERTURE; readonly source: 'aucune'; readonly legende: '' };

export interface CouvertureDocument {
  readonly titre: string;
  readonly nomProjet: string;
  /** Adresse, commune, référence cadastrale (si connue) : libellé + valeur. */
  readonly lignes: readonly { readonly libelle: string; readonly valeur: string }[];
  readonly date: string;
  readonly etabliAvec: string;
  readonly image: ImageCouverture;
  /** Illustration générique retenue (sert aussi de repli si le visuel du projet ne peut pas être lu). */
  readonly choix: ChoixIllustration;
  /** BANQUE-FORME-1 : raison sociale du porteur de projet (absente = rien d'affiché). */
  readonly porteur?: string;
  /** BANQUE-FORME-1 : pas d'illustration générique, même en repli (le visuel réel du projet reste utilisé). */
  readonly sansIllustration?: boolean;
}

export interface OptionsCouverture {
  /** Adresse saisie par l'utilisateur (sinon « non renseignée »). */
  readonly adresse?: string | null;
  /** Description du programme saisie par l'utilisateur (ex. « 3 maisons mitoyennes »), lue pour le choix. */
  readonly programme?: string | null;
  /** Choix explicite de l'utilisateur : remplace le choix automatique (jamais le visuel réel du projet). */
  readonly illustration?: CleIllustration | null;
  /** BANQUE-FORME-1 : raison sociale du porteur (ex. « SCCV Les Tilleuls »), saisie par l'utilisateur ; vide = absente. */
  readonly porteur?: string | null;
  /**
   * BANQUE-FORME-1 : true = sans visuel réel du projet, AUCUNE illustration générique (couverture typographique).
   * Défaut false : comportement inchangé (illustration générique avec sa mention).
   */
  readonly sansIllustration?: boolean;
}

/** Libellé du porteur imprimé sur la couverture. */
export const PRESENTE_PAR = 'Présenté par';

/** Visuel réel du projet à mettre en couverture : un rendu d'abord, sinon une image d'inspiration du projet. */
export function visuelDuProjet(visuels: readonly ImageProjet[]): ImageProjet | null {
  return visuels.find((v) => v.nature === 'rendu_fidele') ?? visuels.find((v) => v.nature === 'inspiration_ia') ?? null;
}

const illustration = (choix: ChoixIllustration): ImageCouverture =>
  ({ id: ID_IMAGE_COUVERTURE, source: 'illustration', cle: choix.cle, chemin: ILLUSTRATIONS_COUVERTURE[choix.cle].chemin, legende: MENTION_ILLUSTRATION });
const SANS_IMAGE: ImageCouverture = { id: ID_IMAGE_COUVERTURE, source: 'aucune', legende: '' };

const departement = (insee: string | null | undefined) => (insee ? (/^97/.test(insee) ? insee.slice(0, 3) : insee.slice(0, 2)) : null);

/** Couverture du dossier de financement. Pure. */
export function couvertureDossierBanque(d: DonneesProjet, editeLe: string, o: OptionsCouverture = {}): CouvertureDocument {
  const nomProjet = d.titre ?? (d.parcelle?.commune ? `Opération à ${d.parcelle.commune}` : 'Opération immobilière');
  const auto = choisirIllustration(indicesProgramme(d, [o.programme]));
  const choix: ChoixIllustration = o.illustration && ILLUSTRATIONS_COUVERTURE[o.illustration] ? { cle: o.illustration, raison: 'choix de l’utilisateur' } : auto;
  const v = visuelDuProjet(d.visuels);
  const image: ImageCouverture = v
    ? { id: ID_IMAGE_COUVERTURE, source: 'projet', media: v.media, legende: v.nature === 'rendu_fidele' ? LEGENDE_RENDU_PROJET : LEGENDE_INSPIRATION_PROJET }
    : o.sansIllustration ? SANS_IMAGE : illustration(choix);
  const commune = d.parcelle?.commune ?? null, dep = departement(d.parcelle?.insee);
  const adresse = o.adresse?.trim();
  const lignes = [
    { libelle: 'Adresse', valeur: adresse || 'non renseignée' },
    { libelle: 'Commune', valeur: commune ? `${commune}${dep ? ` (${dep})` : ''}` : 'non renseignée' },
    ...(d.parcelle?.idu ? [{ libelle: 'Référence cadastrale', valeur: d.parcelle.idu }] : []),
    // M17-RESERVE-1 : programme déclaré, non vérifié (absent : couverture d'avant).
    ...(d.programmeNonVerifie ? [{ libelle: 'Réserve', valeur: 'programme déclaré par le porteur, non vérifié par une étude de faisabilité' }] : []),
  ];
  const porteur = o.porteur?.replace(/\s+/g, ' ').trim();
  return {
    titre: TITRE_COUVERTURE, nomProjet, lignes, date: `Édition du ${dateFr(editeLe)}`, etabliAvec: ETABLI_AVEC, image, choix,
    ...(porteur ? { porteur } : {}), ...(o.sansIllustration ? { sansIllustration: true } : {}),
  };
}

/**
 * BANQUE-RACCORD-1 : applique à une couverture DÉJÀ construite les options du dossier banque (BANQUE-FORME-1 § 6) :
 * raison sociale du porteur (« Présenté par … », vide = rien) et `sansIllustration` (une illustration générique est
 * retirée ; un visuel RÉEL du projet est gardé). Sans option : couverture inchangée. Pure.
 */
export function couvertureAvecOptionsBanque(c: CouvertureDocument, o: { readonly porteur?: string | null; readonly sansIllustration?: boolean } = {}): CouvertureDocument {
  const porteur = o.porteur?.replace(/\s+/g, ' ').trim();
  return {
    ...c, ...(porteur ? { porteur } : {}),
    ...(o.sansIllustration ? { sansIllustration: true, image: c.image.source === 'projet' ? c.image : SANS_IMAGE } : {}),
  };
}

/**
 * BANQUE-RACCORD-1 (autorisation d'Albé du 08/12, 18 h 20) : options de couverture du DOSSIER BANQUE à l'export.
 *  · porteur = raison sociale DÉCLARÉE de la société de promotion, à défaut nom DÉCLARÉ de la SCCV ; ni l'un ni l'autre →
 *    null (aucune ligne « Présenté par ») ;
 *  · sansIllustration = vrai quand l'utilisateur n'a CHOISI aucune illustration (liste « Automatique ») ; une illustration
 *    choisie reste imprimée avec sa mention ; un visuel réel du projet est toujours utilisé (couvertureAvecOptionsBanque).
 * `forcer` : valeur explicite de l'appelant (OptionsExportDossier.sansIllustration), prioritaire. Pure.
 */
export function optionsCouvertureBanque(pieces: { readonly promoteurSociete?: string; readonly sccvNom?: string } | null | undefined,
  illustrationChoisie: CleIllustration | null | undefined, forcer?: boolean): { readonly porteur: string | null; readonly sansIllustration: boolean } {
  const net = (s: string | undefined) => (s ?? '').replace(/\s+/g, ' ').trim();
  const porteur = net(pieces?.promoteurSociete) || net(pieces?.sccvNom) || null;
  return { porteur, sansIllustration: forcer ?? !illustrationChoisie };
}

/** Le visuel du projet n'a pas pu être lu : la couverture passe à l'illustration générique, AVEC sa mention. Pure. */
export function couvertureSansVisuel(c: CouvertureDocument): CouvertureDocument {
  if (c.image.source !== 'projet') return c;
  return { ...c, image: c.sansIllustration ? SANS_IMAGE : illustration(c.choix) };
}

/** Tous les textes imprimés sur la couverture (la mention d'image comprise). */
export function textesCouverture(c: CouvertureDocument): string[] {
  return [c.titre, c.nomProjet, ...(c.porteur ? [`${PRESENTE_PAR} ${c.porteur}`] : []), ...c.lignes.map((l) => `${l.libelle} : ${l.valeur}`), c.date, c.etabliAvec,
    ...(c.image.legende ? [c.image.legende] : [])];
}

/* ─────────── INTEGRATION-11 — choix de l'illustration à côté du bouton « Dossier banque » (décision d'Albé du 07/12) ───────────
 * Petite liste : « Automatique (selon le programme) » par défaut, puis les six illustrations. Le choix remplace le choix
 * automatique (`OptionsCouverture.illustration`) ; il est SANS EFFET quand le projet a un vrai visuel (dit à l'écran).
 * La règle automatique (dont le mot « résidence ») est inchangée. */
export const CHOIX_AUTOMATIQUE = 'auto';
export type ChoixIllustrationCouverture = CleIllustration | typeof CHOIX_AUTOMATIQUE;

/** Libellés courts de la liste (français, sans nom interne). */
export const LIBELLES_ILLUSTRATION: Readonly<Record<CleIllustration, string>> = {
  immeuble_ville: 'Immeuble de ville',
  collectif_balcons: 'Collectif à balcons',
  petit_collectif_vegetalise: 'Petit collectif végétalisé',
  residence_jardin: 'Résidence autour d’un jardin',
  maisons_mitoyennes: 'Maisons mitoyennes',
  maisons_individuelles: 'Maisons individuelles',
};

export const OPTIONS_ILLUSTRATION_COUVERTURE: readonly { readonly valeur: ChoixIllustrationCouverture; readonly libelle: string }[] = [
  { valeur: CHOIX_AUTOMATIQUE, libelle: 'Automatique (selon le programme)' },
  ...CLES_ILLUSTRATION.map((cle) => ({ valeur: cle, libelle: LIBELLES_ILLUSTRATION[cle] })),
];

/** Lecture sans confiance (stockage du navigateur, valeur d'une liste) : toute valeur inconnue → automatique. Pure. */
export function lireChoixIllustration(v: unknown): ChoixIllustrationCouverture {
  return typeof v === 'string' && Object.prototype.hasOwnProperty.call(ILLUSTRATIONS_COUVERTURE, v) ? v as CleIllustration : CHOIX_AUTOMATIQUE;
}

/** Option à passer à `couvertureDossierBanque` : null = choix automatique. Pure. */
export const illustrationDuChoix = (c: ChoixIllustrationCouverture): CleIllustration | null => (c === CHOIX_AUTOMATIQUE ? null : c);

/** BANQUE-RACCORD-1 : effet du choix « Automatique » du DOSSIER BANQUE quand le projet n'a pas de visuel réel. */
export const NOTE_SANS_ILLUSTRATION = `Couverture sans illustration : le projet n’a pas de visuel. Choisissez une illustration pour en ajouter une, avec la mention « ${MENTION_ILLUSTRATION} ».`;

/** Phrase affichée sous la liste : effet réel du choix sur la couverture. Pure. */
export function noteIllustrationCouverture(d: DonneesProjet, c: ChoixIllustrationCouverture): string {
  if (visuelDuProjet(d.visuels)) return 'Sans effet : le projet a un visuel, la couverture du dossier banque le montre.';
  if (c === CHOIX_AUTOMATIQUE) {
    const auto = choisirIllustration(indicesProgramme(d));
    return `Couverture : illustration « ${LIBELLES_ILLUSTRATION[auto.cle]} » choisie selon le programme, avec la mention « ${MENTION_ILLUSTRATION} ».`;
  }
  return `Couverture : illustration « ${LIBELLES_ILLUSTRATION[c]} » (votre choix), avec la mention « ${MENTION_ILLUSTRATION} ».`;
}
