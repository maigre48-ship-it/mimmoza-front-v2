// supabase/functions/_shared/rendu/commandeImage.ts
// =============================================================================
// IMAGES-1 (03/12/2026) — « Je commande une image de commercialisation » : règles PURES (aucun réseau, aucun Deno).
// -----------------------------------------------------------------------------
// Partagé par la fonction commande-image-v1, ses tests Node et, plus tard, le chat (point d'extension, journal
// docs/mon-petit-promoteur/IMAGES-1-journal.md § 6).
//
// Règles tenues ici :
//   · prix = catalogue UNIQUE (MC-0, module M14 « Perspective photoréaliste » : 149 € HT la vue, 590 € les 5), en
//     jetons (1 jeton = 0,10 € HT) ; jamais un montant venu du client ;
//   · devis AVANT tout : signé (HMAC-SHA256), lié au compte, à la source, aux vues, à l'ambiance et à la grille ;
//     valable 24 h ; rien n'est réservé au devis ;
//   · règlement au coût réel : seules les vues LIVRÉES sont facturées (paliers du catalogue), jamais plus que la
//     réserve ; aucune vue livrée → remboursement intégral (décision d'Albé du 01/12 : remboursement si aucun
//     résultat visible) ;
//   · « photoréaliste ou rien » : l'image est le RENDU de la maquette 3D du projet, jamais une image inventée ;
//     chaque image porte la légende « Rendu du projet — non contractuel » ; un photomontage (bâtiment de synthèse
//     dans une photo réelle) est dit comme tel, jamais présenté comme une photographie.
// =============================================================================
import { DEVIS_VALIDITE_MS, VERSION_GRILLE, eurDepuisJetons, jetonsDepuisEur, moduleMission, prixModuleHT } from '../billing/catalogue.ts';
import { MAX_VUES_PAR_IMAGE, VUES_DISPONIBLES, estVueCatalogue, libelleVue, type VueCatalogue } from '../../../../src/lib/studio/catalogueVues.ts';
// MAQUETTE-EXPORT (11/12/2026) — commande depuis la maquette 3D de la visite (fiche.maquette_architecte, VIS-81).
import { idSourceMaquette, validerMaquetteArchitecte, type MaquetteArchitecte } from '../../../../src/lib/studio/maquetteArchitecte.ts';
// MISSION-IMAGES-1 : commande issue d'un BON de mission (M14 / M15 depuis la maquette de M07) et film payant.
import { cleBon, prixDuBon, type ModuleBon } from './bonMission.ts';
import { jetonsFilm } from './commandeFilm.ts';

export type NomExecuteur = 'pc_albe' | 'runpod';
export type AmbianceImage = 'jour' | 'fin_de_journee' | 'crepuscule';
export const AMBIANCES_IMAGE: readonly AmbianceImage[] = ['jour', 'fin_de_journee', 'crepuscule'];

/** Légende portée par CHAQUE image livrée (incrustée par la machine de rendu et affichée dans la conversation). */
export const LEGENDE_RENDU = 'Rendu du projet — non contractuel';
/** Ce qu'est l'image, dit en clair sous la livraison. */
export const NATURE_RENDU = 'Image de synthèse calculée à partir de la maquette 3D du projet : ce n’est pas une photographie.';
export const NATURE_PHOTOMONTAGE = 'Photomontage : le bâtiment, calculé à partir de la maquette 3D du projet, est inséré dans une photographie du site. Ce n’est pas une photographie du bâtiment.';

/** Module du catalogue vendu ici. */
export const CODE_MODULE_IMAGE = 'M14';
/** Préfixe du jeton de devis (HMAC : domaine séparé de celui des devis du chat). */
const DOMAINE_HMAC = 'rendu-commande-image-v1:';

const RE_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const estUuid = (v: unknown): v is string => typeof v === 'string' && RE_UUID.test(v);

// ── Prix ─────────────────────────────────────────────────────────────────────

/** Prix HT (euros) de n vues, paliers du catalogue appliqués (5 vues = 590 €). */
export function prixVuesHT(n: number): number {
  const m = moduleMission(CODE_MODULE_IMAGE);
  if (!m) throw new Error('Module M14 absent du catalogue');
  return n <= 0 ? 0 : prixModuleHT(m, Math.floor(n));
}

/** Prix en jetons de n vues. */
export const jetonsPourVues = (n: number): number => jetonsDepuisEur(prixVuesHT(n));

// ── Hypothèses de coût fournisseur (journal § 4) ─────────────────────────────

/**
 * Hypothèses de coût, lues le 03/12/2026 (runpod.io/serverless/gpu-pricing, bfl.ai/pricing). Ce sont des
 * HYPOTHÈSES d'ordre de grandeur, jamais facturées au client : le prix client est celui du catalogue.
 */
export const HYPOTHESES_COUT = {
  usdVersEur: 0.95,
  runpod: { gpu: 'RTX 4090 PRO 24 Go (serverless)', usdParHeure: 1.34, minutesParVue4K: 30, minutesDemarrage: 3 },
  pcAlbe: { eurParVue: 0.15, note: 'électricité du PC de rendu, ordre de grandeur' },
  bfl: { modele: 'FLUX.1 Fill [pro]', usdParRetouche: 0.05, retouchesMaxParVue: 3 },
} as const;

/** Coût fournisseur ESTIMÉ (euros) d'une commande de n vues sur un exécutant, retouche BFL au pire cas comprise. */
export function coutEstimeEur(executeur: NomExecuteur, n: number, avecRetouche = false): number {
  const h = HYPOTHESES_COUT;
  const calcul = executeur === 'runpod'
    ? ((h.runpod.minutesDemarrage + n * h.runpod.minutesParVue4K) / 60) * h.runpod.usdParHeure * h.usdVersEur
    : n * h.pcAlbe.eurParVue;
  const retouche = avecRetouche ? n * h.bfl.retouchesMaxParVue * h.bfl.usdParRetouche * h.usdVersEur : 0;
  return Math.round((calcul + retouche) * 10000) / 10000;
}

// ── Demande et devis ─────────────────────────────────────────────────────────

export interface DemandeImage {
  /** Travail « image » déjà TERMINÉ du compte (aperçu validé) : sa fiche (maquette 3D) est reprise telle quelle. */
  sourceTravailId: string;
  /**
   * MAQUETTE-EXPORT — à la place d'un aperçu : la maquette 3D de la visite, exportée en .glb dans le bucket privé
   * « maquettes » (fiche.maquette_architecte). Présente : sourceTravailId est ignoré.
   */
  maquetteArchitecte?: unknown;
  vues: readonly unknown[];
  ambiance?: unknown;
  conversationId?: string | null;
}

export interface DevisImage {
  v: 1;
  uid: string;
  src: string;
  conv: string | null;
  vues: VueCatalogue[];
  amb: AmbianceImage;
  jetons: number;
  ht: number;
  exe: NomExecuteur;
  grille: string;
  emis: number;
  exp: number;
  /** Coût fournisseur estimé (euros), pour le suivi de marge ; jamais montré comme un prix. */
  coutEur: number;
  /** MAQUETTE-EXPORT — maquette de départ (validée, signée avec le devis) ; `src` est alors idSourceMaquette(empreinte). */
  mq?: MaquetteArchitecte;
  /**
   * MISSION-IMAGES-1 — devis issu d'un BON de mission : mission, module, forfait figé au devis de la mission. Le prix du
   * devis est alors min(forfait, catalogue) et la commande a UNE clé par (compte, mission, module). Absent : devis d'avant.
   */
  bon?: { m: string; k: ModuleBon; j: number };
  /** MISSION-IMAGES-1 — commande d'un FILM 60 s (vues = ['film_60s'], prix M15). Absent : images (devis d'avant). */
  film?: true;
  /** MISSION-IMAGES-1 — film : intérieurs filmés. */
  fint?: boolean;
}

export type RefusDemande = { ok: false; code: 'source_invalide' | 'vues_invalides' | 'ambiance_invalide'; message: string };

/**
 * Valide la demande et normalise les vues (ordre du choix, doublons retirés).
 * MAQUETTE-EXPORT : avec `maquetteArchitecte`, la maquette est validée pour le compte `userId` (fichiers sous son dossier).
 */
export function validerDemande(d: DemandeImage, userId = ''): { ok: true; vues: VueCatalogue[]; ambiance: AmbianceImage; maquette: MaquetteArchitecte | null } | RefusDemande {
  let maquette: MaquetteArchitecte | null = null;
  if (d.maquetteArchitecte !== undefined && d.maquetteArchitecte !== null) {
    const m = validerMaquetteArchitecte(d.maquetteArchitecte, userId);
    if (!m.ok) return { ok: false, code: 'source_invalide', message: m.message };
    maquette = m.valeur;
  } else if (!estUuid(d.sourceTravailId)) return { ok: false, code: 'source_invalide', message: 'Image de départ introuvable.' };
  const vues: VueCatalogue[] = [];
  for (const v of Array.isArray(d.vues) ? d.vues : []) {
    if (!estVueCatalogue(v) || !VUES_DISPONIBLES.includes(v)) {
      return { ok: false, code: 'vues_invalides', message: `Vue non proposée : ${String(v)}.` };
    }
    if (!vues.includes(v)) vues.push(v);
  }
  if (vues.length < 1 || vues.length > MAX_VUES_PAR_IMAGE) {
    return { ok: false, code: 'vues_invalides', message: `Choisissez entre 1 et ${MAX_VUES_PAR_IMAGE} vues.` };
  }
  const ambiance = d.ambiance ?? 'jour';
  if (!AMBIANCES_IMAGE.includes(ambiance as AmbianceImage)) {
    return { ok: false, code: 'ambiance_invalide', message: 'Ambiance non proposée (jour, fin de journée ou crépuscule).' };
  }
  return { ok: true, vues, ambiance: ambiance as AmbianceImage, maquette };
}

export function construireDevis(p: {
  userId: string; demande: DemandeImage; vues: VueCatalogue[]; ambiance: AmbianceImage; executeur: NomExecuteur; maintenant: number;
  maquette?: MaquetteArchitecte | null;
}): DevisImage {
  const n = p.vues.length;
  const conv = typeof p.demande.conversationId === 'string' && p.demande.conversationId.length <= 200 ? p.demande.conversationId : null;
  return {
    v: 1, uid: p.userId, src: p.maquette ? idSourceMaquette(p.maquette.empreinte) : p.demande.sourceTravailId, conv, vues: [...p.vues], amb: p.ambiance,
    jetons: jetonsPourVues(n), ht: prixVuesHT(n), exe: p.executeur, grille: VERSION_GRILLE,
    emis: p.maintenant, exp: p.maintenant + DEVIS_VALIDITE_MS, coutEur: coutEstimeEur(p.executeur, n),
    ...(p.maquette ? { mq: p.maquette } : {}),
  };
}

/** Texte du devis montré AVANT toute réservation. */
export function texteDevis(d: DevisImage): string {
  const n = d.vues.length;
  const vues = d.vues.map((v) => libelleVue(v)).join(', ');
  const expire = new Date(d.exp).toISOString().slice(0, 16).replace('T', ' à ');
  return [
    `Devis — ${n} image${n > 1 ? 's' : ''} de commercialisation en 4K (${vues}), ambiance ${libelleAmbiance(d.amb)}.`,
    `Prix : ${d.jetons} jetons (${formaterEuros(d.ht)} HT).`,
    'Les jetons sont réservés à la commande ; seules les vues livrées sont débitées, le reste vous est rendu. Aucune vue livrée : tout vous est rendu.',
    `Chaque image est un rendu de la maquette 3D de votre projet, légendé « ${LEGENDE_RENDU} ».`,
    `Devis valable jusqu’au ${expire} (UTC).`,
  ].join('\n');
}

export function libelleAmbiance(a: AmbianceImage): string {
  return a === 'jour' ? 'jour' : a === 'fin_de_journee' ? 'fin de journée' : 'crépuscule';
}

export function formaterEuros(eur: number): string {
  const [e, c] = eur.toFixed(2).split('.');
  return `${e.replace(/\B(?=(\d{3})+(?!\d))/g, ' ')}${c === '00' ? '' : `,${c}`} €`;
}

// ── Jeton de devis signé ─────────────────────────────────────────────────────

const enc = new TextEncoder();

function b64url(octets: Uint8Array): string {
  let s = '';
  for (const o of octets) s += String.fromCharCode(o);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
function deB64url(t: string): Uint8Array<ArrayBuffer> {
  const s = atob(t.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((t.length + 3) % 4));
  const o = new Uint8Array(new ArrayBuffer(s.length));
  for (let i = 0; i < s.length; i++) o[i] = s.charCodeAt(i);
  return o;
}

async function cleHmac(secret: string): Promise<CryptoKey> {
  if (!secret || secret.length < 16) throw new Error('Secret de devis absent ou trop court');
  return await crypto.subtle.importKey('raw', enc.encode(DOMAINE_HMAC + secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify']);
}

export async function signerDevis(d: DevisImage, secret: string): Promise<string> {
  const corps = b64url(enc.encode(JSON.stringify(d)));
  const sig = new Uint8Array(await crypto.subtle.sign('HMAC', await cleHmac(secret), enc.encode(corps)));
  return `${corps}.${b64url(sig)}`;
}

export type LectureDevis =
  | { ok: true; devis: DevisImage }
  | { ok: false; code: 'devis_invalide' | 'devis_expire' | 'devis_autre_compte' | 'grille_changee'; message: string };

export async function lireDevis(jeton: unknown, secret: string, userId: string, maintenant: number): Promise<LectureDevis> {
  const invalide: LectureDevis = { ok: false, code: 'devis_invalide', message: 'Devis invalide : demandez un nouveau devis.' };
  if (typeof jeton !== 'string' || jeton.length > 4000) return invalide;
  const [corps, sig, reste] = jeton.split('.');
  if (!corps || !sig || reste !== undefined) return invalide;
  let ok = false;
  try {
    ok = await crypto.subtle.verify('HMAC', await cleHmac(secret), deB64url(sig), enc.encode(corps));
  } catch { return invalide; }
  if (!ok) return invalide;
  let d: DevisImage;
  try { d = JSON.parse(new TextDecoder().decode(deB64url(corps))) as DevisImage; } catch { return invalide; }
  if (d?.v !== 1) return invalide;
  if (d.uid !== userId) return { ok: false, code: 'devis_autre_compte', message: 'Ce devis a été établi pour un autre compte.' };
  if (d.grille !== VERSION_GRILLE) return { ok: false, code: 'grille_changee', message: 'Les prix ont changé depuis ce devis : demandez un nouveau devis.' };
  // Le prix est RECALCULÉ : un devis signé avec une autre grille de prix ne passe pas, même si la version est la même.
  // MISSION-IMAGES-1 : film → prix M15 ; bon de mission → min(forfait du bon, catalogue). Sinon : règle d'avant.
  if (d.jetons !== jetonsAttendus(d)) return invalide;
  if (maintenant > d.exp) return { ok: false, code: 'devis_expire', message: 'Ce devis a expiré : demandez un nouveau devis.' };
  return { ok: true, devis: d };
}

/** MISSION-IMAGES-1 — prix d'un devis recalculé (images d'avant : jetonsPourVues ; film : M15 ; bon : plafonné). */
export function jetonsAttendus(d: Pick<DevisImage, 'vues' | 'bon' | 'film'>): number {
  const catalogue = d.film ? jetonsFilm() : jetonsPourVues(d.vues.length);
  return d.bon ? prixDuBon(d.bon.j, catalogue) : catalogue;
}

/** Clé d'idempotence d'une commande : un même devis ne réserve qu'une fois (MISSION-IMAGES-1 : un bon, une commande). */
export async function cleCommande(d: DevisImage): Promise<string> {
  if (d.bon) return await cleBon({ u: d.uid, m: d.bon.m, k: d.bon.k });
  const h = new Uint8Array(await crypto.subtle.digest('SHA-256', enc.encode(JSON.stringify([d.uid, d.src, d.vues, d.amb, d.emis, d.exe]))));
  return 'img-' + Array.from(h.slice(0, 16), (o) => o.toString(16).padStart(2, '0')).join('');
}

// ── Options du travail de rendu ──────────────────────────────────────────────

type Obj = Record<string, unknown>;

/**
 * Options du travail commandé : celles de l'image de départ (fond, calage, photo du client, existant…) — la
 * géométrie du projet ne vient QUE de la fiche de l'image de départ —, avec la qualité finale (4K), les vues et
 * l'ambiance du devis, et la livraison commerciale légendée. Le pack est retiré (les vues le remplacent).
 */
export function optionsCommande(source: Obj, d: DevisImage): Obj {
  const { pack: _pack, livraison: livraisonSource, ...reste } = source;
  const livraison: Obj = livraisonSource && typeof livraisonSource === 'object' ? { ...(livraisonSource as Obj) } : {};
  delete livraison['sans_mention'];
  return { ...reste, qualite: 'finale', vues: [...d.vues], ambiance: d.amb, livraison: { ...livraison, active: true, mention: LEGENDE_RENDU } };
}

export const estPhotomontage = (options: Obj | null | undefined): boolean =>
  options?.['fond'] === 'photo_rue' || options?.['fond'] === 'photo_client';

// ── Règlement ────────────────────────────────────────────────────────────────

export type StatutFinal = 'livree' | 'echec' | 'annulee';

export interface Reglement {
  statut: StatutFinal;
  vuesLivrees: number;
  jetonsFactures: number;
  jetonsRembourses: number;
}

/**
 * Règlement au coût réel. `livree` avec k vues → prix de k vues (paliers), borné à la réserve ; sinon 0 et
 * remboursement intégral. Un travail terminé SANS aucune image est un échec pour le client.
 */
export function calculerReglement(p: { statut: 'termine' | 'echec' | 'annule'; jetonsReserves: number; vuesDemandees: number; vuesLivrees: number }): Reglement {
  const k = Math.max(0, Math.min(p.vuesLivrees, p.vuesDemandees));
  const statut: StatutFinal = p.statut === 'termine' && k > 0 ? 'livree' : p.statut === 'annule' ? 'annulee' : 'echec';
  const jetonsFactures = statut === 'livree' ? Math.min(p.jetonsReserves, jetonsPourVues(k)) : 0;
  return { statut, vuesLivrees: statut === 'livree' ? k : 0, jetonsFactures, jetonsRembourses: p.jetonsReserves - jetonsFactures };
}

// ── Livraison dans la conversation ───────────────────────────────────────────

export interface ImageLivree { vue: string; chemin: string; url: string | null }

export interface Livraison {
  texte: string;
  legende: string;
  nature: string;
  images: { vue: string; libelle: string; url: string; legende: string }[];
}

/** Message livré dans la conversation (markdown), sans nom d'outil interne. Les images sans URL ne sont pas citées. */
export function messageLivraison(p: { images: readonly ImageLivree[]; reglement: Reglement; jetonsReserves: number; photomontage: boolean; nonProduites?: readonly string[] }): Livraison {
  const nature = p.photomontage ? NATURE_PHOTOMONTAGE : NATURE_RENDU;
  const images = p.images.filter((i) => i.url).map((i) => ({
    vue: i.vue, libelle: estVueCatalogue(i.vue) ? libelleVue(i.vue) : i.vue, url: i.url as string, legende: LEGENDE_RENDU,
  }));
  const r = p.reglement;
  const lignes: string[] = [];
  if (r.statut === 'livree') {
    lignes.push(`Vos images de commercialisation sont prêtes (${r.vuesLivrees} vue${r.vuesLivrees > 1 ? 's' : ''}).`, '');
    for (const i of images) lignes.push(`![${i.libelle} — ${LEGENDE_RENDU}](${i.url})`, `*${i.libelle} — ${LEGENDE_RENDU}.*`, '');
    lignes.push(nature);
    if (p.nonProduites?.length) lignes.push(`Vues non produites (non débitées) : ${p.nonProduites.map((v) => (estVueCatalogue(v) ? libelleVue(v) : v)).join(', ')}.`);
    lignes.push(`${r.jetonsFactures} jetons débités${r.jetonsRembourses > 0 ? ` ; ${r.jetonsRembourses} jetons vous ont été rendus` : ''}.`);
  } else {
    lignes.push(r.statut === 'annulee'
      ? 'La commande d’images a été annulée avant livraison.'
      : 'Le rendu des images n’a pas abouti : aucune image n’a été livrée.');
    lignes.push(`Les ${p.jetonsReserves} jetons réservés vous ont été intégralement rendus.`);
  }
  return { texte: lignes.join('\n'), legende: LEGENDE_RENDU, nature, images };
}

export { eurDepuisJetons };
