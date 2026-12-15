// supabase/functions/_shared/rendu/commande.ts
// =============================================================================
// IMAGES-1 — parcours « je commande une image de commercialisation », de bout en bout, côté serveur.
// -----------------------------------------------------------------------------
//   1. DEVIS (rien n'est réservé) : vues + ambiance sur une image de départ TERMINÉE du compte (aperçu validé : sa
//      fiche porte la maquette 3D du projet) → prix catalogue en jetons, jeton de devis signé, valable 24 h.
//   2. CONFIRMATION : devis vérifié (signature, compte, grille, expiration), image de départ relue, exécutant
//      disponible → réservation des jetons et création de la commande DANS UNE SEULE TRANSACTION (RPC
//      rendu_commande_reserver, idempotente par devis) → soumission à l'exécutant. Soumission impossible →
//      remboursement immédiat et intégral.
//   3. SUIVI : état réel de l'exécutant ; à l'état final → règlement au coût réel (vues livrées seulement, borné à
//      la réserve ; rien de livré → remboursement intégral), une seule fois (RPC rendu_commande_regler idempotente),
//      puis message de livraison pour la conversation (légende « Rendu du projet — non contractuel »).
//   4. ANNULATION : avant soumission → remboursement ; après → demande d'arrêt à l'exécutant, règlement au suivi.
// Aucune dépendance Deno ni réseau : le port de données et les exécutants sont injectés (tests : commande.test.ts).
// =============================================================================
import {
  calculerReglement, cleCommande, construireDevis, coutEstimeEur, estPhotomontage, lireDevis, messageLivraison,
  optionsCommande, signerDevis, texteDevis, validerDemande,
  type DemandeImage, type DevisImage, type Livraison, type NomExecuteur, type StatutFinal,
} from './commandeImage.ts';
import { capacitesExecuteur, choisirExecuteur, type EtatExecution, type ExecuteurRendu } from './executeurs.ts';
import { idSourceMaquette, validerMaquetteArchitecte, type MaquetteArchitecte } from '../../../../src/lib/studio/maquetteArchitecte.ts';
// MISSION-IMAGES-1 : bons de mission (M14 / M15 depuis la maquette de M07) et film commandé (payant).
import { DEVIS_VALIDITE_MS, VERSION_GRILLE, eurDepuisJetons } from '../billing/catalogue.ts';
import { jetonsBonVuesLivrees, lireBon, VUE_FILM, type BonRendu } from './bonMission.ts';
import {
  DELAI_LIVRAISON_RENDU_MS, estCommandeFilm, filmLivreDuTravail, jetonsFilm, messageLivraisonFilm, optionsFilmCommande, reglementFilm,
} from './commandeFilm.ts';
import { AMBIANCES_IMAGE, formaterEuros, jetonsAttendus, jetonsPourVues, libelleAmbiance, type AmbianceImage } from './commandeImage.ts';
import type { VueCatalogue } from '../../../../src/lib/studio/catalogueVues.ts';

type Obj = Record<string, unknown>;

export interface TravailSource {
  id: string;
  user_id: string;
  type: string;
  statut: string;
  fiche: Obj | null;
  options: Obj | null;
}

export type StatutCommande = 'reservee' | 'soumise' | StatutFinal;

export interface CommandeLue {
  id: string;
  user_id: string;
  executeur: NomExecuteur;
  ref_executeur: string | null;
  statut: StatutCommande;
  vues: string[];
  options: Obj | null;
  jetons_devis: number;
  jetons_factures: number | null;
  jetons_rembourses: number | null;
  resultat: Obj | null;
  erreur: string | null;
  cree_le: string;
}

export type ResultatReservation =
  | { ok: true; commandeId: string; deja: boolean; soldeRestant: number | null }
  | { ok: false; raison: 'solde_insuffisant' | 'plafond' | 'invalide'; message: string };

export interface EntreeReglement {
  statut: StatutFinal;
  jetonsFactures: number;
  resultat: Obj;
  erreur: string | null;
  coutReelEur: number | null;
}

export interface PortCommandes {
  lireTravailSource(userId: string, id: string): Promise<TravailSource | null>;
  reserver(e: { userId: string; devis: DevisImage; cle: string; options: Obj }): Promise<ResultatReservation>;
  marquerSoumise(commandeId: string, ref: string): Promise<void>;
  lireCommande(userId: string, commandeId: string): Promise<CommandeLue | null>;
  /** Règlement atomique et idempotent ; rend ce qui a réellement été facturé et rendu. */
  regler(commandeId: string, r: EntreeReglement): Promise<{ dejaRegle: boolean; jetonsFactures: number; jetonsRembourses: number }>;
  /** URL signée (bucket privé studio-rendus) ; null si impossible. */
  urlSignee(chemin: string): Promise<string | null>;
  /**
   * MAQUETTE-EXPORT — le fichier est-il déposé dans le bucket privé « maquettes » ? Absent (anciens ports, tests) :
   * non vérifié ici ; la machine de rendu refusera de toute façon un fichier introuvable.
   */
  maquetteDeposee?(chemin: string): Promise<boolean>;
}

export interface DependancesCommande {
  port: PortCommandes;
  executeurs: Record<NomExecuteur, ExecuteurRendu>;
  /** RENDU_EXECUTEUR (« runpod » pour la machine louée ; défaut : PC d'Albé). */
  executeurSouhaite?: string;
  secretDevis: string;
  maintenant(): number;
  /**
   * MISSION-IMAGES-1 — interrupteur COPILOT_MISSION_RENDUS_MAQUETTE : bons de mission acceptés (absent / false : refusés,
   * rien n'est réservé). Lu par index.ts dans la liste des interrupteurs.
   */
  bonsActifs?: boolean;
  /** MISSION-IMAGES-1 — interrupteur COPILOT_FILM_MAQUETTE_PAYANT : film payant SANS bon (absent / false : refusé). */
  filmPayant?: boolean;
  /** MISSION-IMAGES-1 — interrupteur COPILOT_FILM_QUALITE_EXIGEE : un film sans qualité déclarée n'est pas livré. */
  exigerQualiteFilm?: boolean;
}

export interface Reponse {
  statutHttp: number;
  corps: Obj;
}

const refus = (statutHttp: number, code: string, message: string, extra: Obj = {}): Reponse =>
  ({ statutHttp, corps: { ok: false, code, message, ...extra } });

/** Délai au-delà duquel une commande réservée mais jamais soumise est remboursée (coupure entre les deux étapes). */
export const DELAI_ORPHELINE_MS = 10 * 60 * 1000;

const MESSAGE_SOURCE = 'Commandez d’abord un aperçu de l’image : la version de commercialisation reprend la maquette 3D d’un aperçu terminé de votre projet.';

function sourceUtilisable(s: TravailSource | null, userId: string): s is TravailSource & { fiche: Obj } {
  return !!s && s.user_id === userId && s.type === 'image' && s.statut === 'termine'
    && !!s.fiche && typeof s.fiche === 'object' && Object.keys(s.fiche).length > 0;
}

// ── MAQUETTE-EXPORT : source « maquette 3D de la visite » (fiche.maquette_architecte) ─────────────

const MESSAGE_MAQUETTE_ABSENTE = 'La maquette 3D n’a pas été retrouvée dans votre espace de stockage : relancez « Images & film pro » depuis la maquette.';

/** Le .glb et son instantané sont-ils déposés ? (port facultatif : absent → non vérifié ici). */
async function maquetteDeposee(m: MaquetteArchitecte, d: DependancesCommande): Promise<boolean> {
  if (!d.port.maquetteDeposee) return true;
  const [glb, json] = await Promise.all([d.port.maquetteDeposee(m.chemin), d.port.maquetteDeposee(m.json)]);
  return glb && json;
}

/** Travail de départ d'une commande faite depuis la maquette : la fiche ne porte QUE la maquette (aucun aperçu). */
const sourceMaquette = (userId: string, devis: DevisImage & { mq: MaquetteArchitecte }): TravailSource & { fiche: Obj } => ({
  id: devis.src, user_id: userId, type: 'image', statut: 'termine',
  // MISSION-IMAGES-1 : un film porte aussi le titre (comme le film lancé depuis la maquette).
  fiche: { maquette_architecte: devis.mq, ...(devis.film ? { titre: devis.mq.titre } : {}) }, options: {},
});

// ── 1. Devis ────────────────────────────────────────────────────────────────

export async function etablirDevis(userId: string, demande: DemandeImage, d: DependancesCommande): Promise<Reponse> {
  const v = validerDemande(demande, userId);
  if (!v.ok) return refus(400, v.code, v.message);
  if (v.maquette) {
    if (!(await maquetteDeposee(v.maquette, d))) return refus(422, 'maquette_absente', MESSAGE_MAQUETTE_ABSENTE);
  } else {
    const source = await d.port.lireTravailSource(userId, demande.sourceTravailId);
    if (!sourceUtilisable(source, userId)) return refus(422, 'source_invalide', MESSAGE_SOURCE);
  }
  const { executeur, note } = choisirExecuteur(d.executeurSouhaite, d.executeurs);
  const devis = construireDevis({ userId, demande, vues: v.vues, ambiance: v.ambiance, executeur: executeur.nom, maintenant: d.maintenant(), maquette: v.maquette });
  const jeton = await signerDevis(devis, d.secretDevis);
  return {
    statutHttp: 200,
    corps: {
      ok: true, etape: 'devis', jeton_devis: jeton,
      devis: { jetons: devis.jetons, prix_ht_eur: devis.ht, vues: devis.vues, ambiance: devis.amb, expire_le: new Date(devis.exp).toISOString() },
      texte: texteDevis(devis), note,
      // INTEGRATION-8 : ce que l'exécutant de ce devis sait produire (absent : aucune restriction, PC d'Albé).
      ...capacitesDuDevis(executeur.nom),
    },
  };
}

// ── MISSION-IMAGES-1 : devis depuis un BON de mission, et film commandé ──────────────────────────────────

/** Demande du panneau « Images & film pro » avec un bon de mission (la maquette exportée vient d'être déposée). */
export interface DemandeBon {
  bon: unknown;
  maquetteArchitecte: unknown;
  ambiance?: unknown;
  /** Film : intérieurs filmés (la maquette en a). */
  interieurs?: unknown;
}

const MESSAGE_BONS_FERMES = 'Les rendus commandés dans une mission ne sont pas encore ouverts sur ce serveur : rien n’est réservé ni débité.';

/**
 * Devis d'un bon de mission : M14 → les vues DU BON (jamais d'autres), M15 → le film ; prix = min(forfait du bon,
 * catalogue) ; signé, valable 24 h (et jamais au-delà du bon) ; rien n'est réservé. Le bon est vérifié (signature, compte,
 * échéance) ; la maquette est celle que le navigateur vient de déposer (bucket « maquettes », dossier du compte).
 */
export async function etablirDevisBon(userId: string, demande: DemandeBon, d: DependancesCommande): Promise<Reponse> {
  if (!d.bonsActifs) return refus(403, 'bons_fermes', MESSAGE_BONS_FERMES);
  const l = await lireBon(demande.bon, d.secretDevis, userId, d.maintenant());
  if (!l.ok) return refus(l.code === 'bon_autre_compte' ? 403 : 409, l.code, l.message);
  const b = l.bon;
  if (b.k === 'M15') return await devisFilm(userId, { maquetteArchitecte: demande.maquetteArchitecte, ambiance: demande.ambiance ?? b.amb, interieurs: demande.interieurs, conversationId: b.conv, bon: b }, d);
  const v = validerDemande({ sourceTravailId: '', maquetteArchitecte: demande.maquetteArchitecte ?? null, vues: b.vues, ambiance: demande.ambiance ?? b.amb, conversationId: b.conv }, userId);
  if (!v.ok) return refus(400, v.code, v.message);
  if (!v.maquette) return refus(400, 'source_invalide', MESSAGE_MAQUETTE_ABSENTE);
  if (!(await maquetteDeposee(v.maquette, d))) return refus(422, 'maquette_absente', MESSAGE_MAQUETTE_ABSENTE);
  const { executeur, note } = choisirExecuteur(d.executeurSouhaite, d.executeurs);
  const base = construireDevis({ userId, demande: { sourceTravailId: '', vues: v.vues, conversationId: b.conv }, vues: v.vues, ambiance: v.ambiance, executeur: executeur.nom, maintenant: d.maintenant(), maquette: v.maquette });
  const bon = { m: b.m, k: 'M14' as const, j: b.j };
  const jetons = jetonsAttendus({ vues: v.vues, bon });
  const devis: DevisImage = { ...base, bon, jetons, ht: eurDepuisJetons(jetons), exp: Math.min(base.exp, b.exp) };
  return await reponseDevis(devis, executeur.nom, note, d);
}

/** Film commandé SANS bon : seulement interrupteur COPILOT_FILM_MAQUETTE_PAYANT allumé (sinon refusé, rien n'est réservé). */
export async function etablirDevisFilm(userId: string, demande: Omit<DemandeBon, 'bon'> & { conversationId?: string | null }, d: DependancesCommande): Promise<Reponse> {
  if (!d.filmPayant) return refus(403, 'film_payant_ferme', 'Le film commandé hors mission n’est pas ouvert : il se lance sans débit depuis la maquette. Rien n’est réservé.');
  return await devisFilm(userId, { ...demande, bon: null }, d);
}

async function devisFilm(userId: string, p: { maquetteArchitecte: unknown; ambiance?: unknown; interieurs?: unknown; conversationId?: string | null; bon: BonRendu | null }, d: DependancesCommande): Promise<Reponse> {
  const m = validerMaquetteArchitecte(p.maquetteArchitecte, userId);
  if (!m.ok) return refus(400, 'source_invalide', m.message);
  if (!(await maquetteDeposee(m.valeur, d))) return refus(422, 'maquette_absente', MESSAGE_MAQUETTE_ABSENTE);
  const amb: AmbianceImage = AMBIANCES_IMAGE.includes(p.ambiance as AmbianceImage) ? p.ambiance as AmbianceImage : 'jour';
  if (jetonsFilm() <= 0) return refus(503, 'film_indisponible', 'Le film n’est pas au catalogue en vigueur : rien n’est réservé.');
  const maintenant = d.maintenant();
  const vues = [VUE_FILM] as unknown as VueCatalogue[];
  const bon = p.bon ? { m: p.bon.m, k: 'M15' as const, j: p.bon.j } : undefined;
  const jetons = jetonsAttendus({ vues, film: true, ...(bon ? { bon } : {}) });
  const conv = typeof p.conversationId === 'string' && p.conversationId.length <= 200 ? p.conversationId : null;
  // Film : toujours la machine de rendu habituelle (PC d'Albé, file studio_jobs) — la machine louée ne sait pas filmer.
  const devis: DevisImage = {
    v: 1, uid: userId, src: idSourceMaquette(m.valeur.empreinte), conv, vues, amb, jetons, ht: eurDepuisJetons(jetons), exe: 'pc_albe',
    grille: VERSION_GRILLE, emis: maintenant, exp: Math.min(maintenant + DEVIS_VALIDITE_MS, p.bon?.exp ?? Infinity), coutEur: 0,
    mq: m.valeur, film: true, fint: p.interieurs === true, ...(bon ? { bon } : {}),
  };
  return await reponseDevis(devis, 'pc_albe', null, d);
}

async function reponseDevis(devis: DevisImage, nom: ExecuteurRendu['nom'], note: string | null, d: DependancesCommande): Promise<Reponse> {
  const jeton = await signerDevis(devis, d.secretDevis);
  const expire = new Date(devis.exp).toISOString().slice(0, 16).replace('T', ' à ');
  const texte = devis.film
    ? [`Devis — film 60 s de la maquette, ambiance ${libelleAmbiance(devis.amb)}.`, `Prix : ${devis.jetons} jetons (${formaterEuros(devis.ht)} HT).`,
      'Les jetons sont réservés à la commande et débités seulement à la livraison du film final ; rien de livré sous 7 jours : tout vous est rendu.',
      `Devis valable jusqu’au ${expire} (UTC).`].join('\n')
    : texteDevis(devis);
  return {
    statutHttp: 200,
    corps: {
      ok: true, etape: 'devis', jeton_devis: jeton,
      devis: { jetons: devis.jetons, prix_ht_eur: devis.ht, vues: devis.vues, ambiance: devis.amb, expire_le: new Date(devis.exp).toISOString(), ...(devis.film ? { film: true } : {}) },
      texte: devis.bon ? `${texte}\nCommandé dans votre mission : prix figé au devis de la mission (jamais plus), débité à la livraison seulement.` : texte,
      note, ...(devis.bon ? { mission: { id: devis.bon.m, module: devis.bon.k, forfait: devis.bon.j } } : {}),
      ...(devis.film ? {} : capacitesDuDevis(nom)),
    },
  };
}

/** Un devis signé qui ne relève pas du verrou de vente des images (bon de mission ou film) — handler.ts. */
export async function devisHorsVente(jeton: unknown, userId: string, d: DependancesCommande): Promise<boolean> {
  const l = await lireDevis(jeton, d.secretDevis, userId, d.maintenant());
  return l.ok && (!!l.devis.bon || !!l.devis.film);
}

const capacitesDuDevis = (nom: ExecuteurRendu['nom']): Obj => {
  const c = capacitesExecuteur(nom);
  return c ? { capacites: { vues: [...c.vues], ambiances: [...c.ambiances] } } : {};
};

/**
 * INTEGRATION-8 — vues et ambiances que l'exécutant ACTIF (celui des nouveaux devis) sait produire, pour que la carte
 * « Commander en 4K » ne propose rien d'autre. Rien n'est lu en base, rien n'est réservé ; le nom de l'exécutant
 * n'est pas renvoyé. `capacites: null` : aucune restriction (PC d'Albé).
 */
export function lireCapacites(d: DependancesCommande): Reponse {
  const { executeur } = choisirExecuteur(d.executeurSouhaite, d.executeurs);
  const c = capacitesDuDevis(executeur.nom);
  return { statutHttp: 200, corps: { ok: true, etape: 'capacites', capacites: c['capacites'] ?? null } };
}

// ── 2. Confirmation ─────────────────────────────────────────────────────────

export async function confirmerCommande(userId: string, jetonDevis: unknown, d: DependancesCommande): Promise<Reponse> {
  const l = await lireDevis(jetonDevis, d.secretDevis, userId, d.maintenant());
  if (!l.ok) return refus(l.code === 'devis_autre_compte' ? 403 : 409, l.code, l.message);
  const devis = l.devis;
  let source: TravailSource | null;
  if (devis.mq) {
    if (!(await maquetteDeposee(devis.mq, d))) return refus(422, 'maquette_absente', MESSAGE_MAQUETTE_ABSENTE);
    source = sourceMaquette(userId, devis as DevisImage & { mq: MaquetteArchitecte });
  } else {
    source = await d.port.lireTravailSource(userId, devis.src);
  }
  if (!sourceUtilisable(source, userId)) return refus(422, 'source_invalide', MESSAGE_SOURCE);
  const executeur = d.executeurs[devis.exe];
  const dispo = executeur.disponibilite();
  if (!dispo.ok) return refus(503, 'executeur_indisponible', `${dispo.raison} Aucun jeton n’a été réservé : demandez un nouveau devis.`);

  // MISSION-IMAGES-1 : film → options du travail « film » ; bon de mission → rattaché à la commande (suivi, délai, prorata).
  const options0 = devis.film ? optionsFilmCommande({ ambiance: devis.amb, interieurs: devis.fint === true }) : optionsCommande(source.options ?? {}, devis);
  const options = devis.bon ? { ...options0, bon_mission: { mission: devis.bon.m, module: devis.bon.k, forfait: devis.bon.j } } : options0;
  const res = await d.port.reserver({ userId, devis, cle: await cleCommande(devis), options });
  if (!res.ok) {
    return refus(res.raison === 'solde_insuffisant' ? 402 : res.raison === 'plafond' ? 409 : 400, res.raison, res.message);
  }
  if (res.deja) return await suivreCommande(userId, res.commandeId, d); // même devis confirmé deux fois : une commande

  let ref: string | null = null;
  try {
    ref = (await executeur.soumettre({
      commandeId: res.commandeId, userId, conversationId: devis.conv, sourceTravailId: devis.src, fiche: source.fiche, options,
    })).ref;
    await d.port.marquerSoumise(res.commandeId, ref);
  } catch (e) {
    // Travail parti mais commande non marquée : on l'arrête, pour ne pas rendre gratuitement ce qui va être remboursé.
    if (ref) { try { await executeur.annuler(ref, userId); } catch { /* journalisé par l'erreur ci-dessous */ } }
    const r = await d.port.regler(res.commandeId, {
      statut: 'echec', jetonsFactures: 0, resultat: { images: [] }, coutReelEur: null,
      erreur: `Soumission impossible : ${e instanceof Error ? e.message : String(e)}`.slice(0, 2000),
    });
    return refus(502, 'soumission_impossible',
      `Le rendu n’a pas pu être lancé : vos ${r.jetonsRembourses || devis.jetons} jetons vous ont été rendus. Réessayez plus tard.`,
      { commande_id: res.commandeId });
  }
  const n = devis.vues.length;
  return {
    statutHttp: 200,
    corps: {
      ok: true, etape: 'commande', commande_id: res.commandeId, statut: 'soumise', jetons_reserves: devis.jetons,
      solde_restant: res.soldeRestant,
      // MAQUETTE-EXPORT : travail studio_jobs créé (PC d'Albé) — le site suit son état réel (statut, étape, progression).
      travail_id: executeur.nom === 'pc_albe' ? ref : null,
      texte: devis.film
        ? `Commande du film enregistrée : ${devis.jetons} jetons réservés, débités seulement à la livraison du film final ; rien de livré sous 7 jours : tout vous est rendu.`
        : `Commande enregistrée : ${devis.jetons} jetons réservés pour ${n} image${n > 1 ? 's' : ''}. ` +
        'Vous serez débité seulement des vues livrées ; le reste vous sera rendu.',
    },
  };
}

// ── 3. Suivi et règlement ───────────────────────────────────────────────────

async function livraisonDe(c: CommandeLue, d: DependancesCommande, factures: number, rendus: number): Promise<Livraison> {
  if (estCommandeFilm(c.options)) {
    // MISSION-IMAGES-1 : film commandé — lien signé du MP4 (et de l'affiche) seulement s'il a été livré.
    const f = c.resultat?.['film'] as Obj | null | undefined;
    const video = c.statut === 'livree' && typeof f?.['video_path'] === 'string' ? await d.port.urlSignee(f['video_path'] as string) : null;
    const affiche = video && typeof f?.['poster_path'] === 'string' ? await d.port.urlSignee(f['poster_path'] as string) : null;
    return messageLivraisonFilm({ statut: c.statut as StatutFinal, url: video, affiche, jetonsFactures: factures, jetonsReserves: c.jetons_devis, raison: c.erreur });
  }
  const images = Array.isArray(c.resultat?.['images']) ? (c.resultat!['images'] as { vue: string; chemin: string }[]) : [];
  const signees = await Promise.all(images.map(async (i) => ({ ...i, url: await d.port.urlSignee(i.chemin) })));
  const statut = c.statut as StatutFinal;
  return messageLivraison({
    images: signees,
    reglement: { statut, vuesLivrees: statut === 'livree' ? images.length : 0, jetonsFactures: factures, jetonsRembourses: rendus },
    jetonsReserves: c.jetons_devis,
    photomontage: estPhotomontage(c.options),
    nonProduites: Array.isArray(c.resultat?.['vues_non_produites']) ? (c.resultat!['vues_non_produites'] as string[]) : [],
  });
}

function reponseFinale(c: CommandeLue, livraison: Livraison, factures: number, rendus: number): Reponse {
  return {
    statutHttp: 200,
    corps: { ok: true, etape: 'final', commande_id: c.id, statut: c.statut, jetons_factures: factures, jetons_rembourses: rendus, livraison },
  };
}

async function reglerEtRepondre(c: CommandeLue, e: Pick<EtatExecution, 'statut' | 'images' | 'vuesNonProduites' | 'erreur' | 'coutReelEur' | 'resultat'>, d: DependancesCommande): Promise<Reponse> {
  const fin = e.statut === 'termine' ? 'termine' as const : e.statut === 'annule' ? 'annule' as const : 'echec' as const;
  let entree: EntreeReglement;
  if (estCommandeFilm(c.options)) {
    // MISSION-IMAGES-1 : film — forfait débité si le MP4 FINAL de CE travail est livré ; sinon rien (remboursé).
    const f = fin === 'termine' && c.ref_executeur ? filmLivreDuTravail(e.resultat ?? null, c.user_id, c.ref_executeur, { exigerQualite: d.exigerQualiteFilm === true }) : null;
    const reg = reglementFilm({ statut: fin, livre: f?.ok === true, jetonsReserves: c.jetons_devis });
    entree = {
      statut: reg.statut, jetonsFactures: reg.jetonsFactures, coutReelEur: e.coutReelEur,
      resultat: { film: f?.ok && reg.statut === 'livree' ? { video_path: f.video, poster_path: f.affiche, qualite_rendu: f.qualiteRendu, definition: f.definition } : null },
      erreur: reg.statut === 'livree' ? null : (f && !f.ok ? f.raison : e.erreur ?? 'Film non livré.'),
    };
  } else {
    const images = e.images.slice(0, c.vues.length);
    const reg = calculerReglement({ statut: fin, jetonsReserves: c.jetons_devis, vuesDemandees: c.vues.length, vuesLivrees: images.length });
    // MISSION-IMAGES-1 : commande issue d'un bon → même prorata que M14 en mission (forfait si tout est livré).
    const bon = c.options?.['bon_mission'];
    const factures = reg.statut === 'livree' && bon && typeof bon === 'object'
      ? jetonsBonVuesLivrees(reg.vuesLivrees, c.vues.length, c.jetons_devis, jetonsPourVues(reg.vuesLivrees)) : reg.jetonsFactures;
    entree = {
      statut: reg.statut, jetonsFactures: factures, coutReelEur: e.coutReelEur,
      resultat: { images: reg.statut === 'livree' ? images : [], vues_non_produites: e.vuesNonProduites },
      erreur: reg.statut === 'livree' ? null : (e.erreur ?? 'Aucune image livrée.'),
    };
  }
  const { resultat } = entree;
  const reg = { statut: entree.statut };
  const r = await d.port.regler(c.id, entree);
  // Déjà réglée par un appel concurrent : on relit ce qui a été écrit, pour ne pas montrer deux vérités.
  const finale = r.dejaRegle ? await d.port.lireCommande(c.user_id, c.id) : null;
  const c2: CommandeLue = finale ?? { ...c, statut: reg.statut, resultat, jetons_factures: r.jetonsFactures, jetons_rembourses: r.jetonsRembourses };
  const f = c2.jetons_factures ?? r.jetonsFactures;
  const rr = c2.jetons_rembourses ?? r.jetonsRembourses;
  return reponseFinale(c2, await livraisonDe(c2, d, f, rr), f, rr);
}

export async function suivreCommande(userId: string, commandeId: unknown, d: DependancesCommande): Promise<Reponse> {
  if (typeof commandeId !== 'string') return refus(400, 'commande_invalide', 'Commande introuvable.');
  const c = await d.port.lireCommande(userId, commandeId);
  if (!c || c.user_id !== userId) return refus(404, 'commande_introuvable', 'Commande introuvable.');

  if (c.statut === 'livree' || c.statut === 'echec' || c.statut === 'annulee') {
    const f = c.jetons_factures ?? 0;
    const r = c.jetons_rembourses ?? 0;
    return reponseFinale(c, await livraisonDe(c, d, f, r), f, r);
  }
  if (!c.ref_executeur) {
    if (d.maintenant() - Date.parse(c.cree_le) < DELAI_ORPHELINE_MS) {
      return { statutHttp: 200, corps: { ok: true, etape: 'suivi', commande_id: c.id, statut: 'reservee', texte: 'Commande en cours d’envoi à la machine de rendu.' } };
    }
    return await reglerEtRepondre(c, { statut: 'echec', images: [], vuesNonProduites: [], erreur: 'Commande jamais transmise à la machine de rendu.', coutReelEur: null }, d);
  }

  let e: EtatExecution;
  try {
    e = await d.executeurs[c.executeur].etat(c.ref_executeur, userId);
  } catch {
    return { statutHttp: 200, corps: { ok: true, etape: 'suivi', commande_id: c.id, statut: c.statut, texte: 'Suivi momentanément indisponible ; votre commande n’est pas perdue.' } };
  }
  // MISSION-IMAGES-1 : commande issue d'un bon de mission, ou film commandé — rien de livré sous 7 jours → travail arrêté,
  // tout est rendu (D-F3). Commandes d'images d'avant : aucun délai (comportement inchangé).
  if ((e.statut === 'en_file' || e.statut === 'en_cours') && (estCommandeFilm(c.options) || !!c.options?.['bon_mission'])
    && d.maintenant() - Date.parse(c.cree_le) > DELAI_LIVRAISON_RENDU_MS) {
    try { await d.executeurs[c.executeur].annuler(c.ref_executeur, userId); } catch { /* le règlement ci-dessous rend tout */ }
    return await reglerEtRepondre(c, { statut: 'echec', images: [], vuesNonProduites: [], erreur: 'Rien n’a été livré sous 7 jours : rendu arrêté, tout vous est rendu.', coutReelEur: null }, d);
  }
  if (e.statut === 'en_file' || e.statut === 'en_cours') {
    // MAQUETTE-EXPORT (défaut du 10/12, carte « Version 4K ») : un travail qui avance (progression > 0) est EN COURS,
    // même si son statut n'a pas encore été relu comme tel ; l'étape réelle de la machine est dite.
    const enCours = e.statut === 'en_cours' || (e.progression ?? 0) > 0;
    const etapeReelle = enCours && e.etape && !/attente/i.test(e.etape) ? ` — ${e.etape}` : '';
    return {
      statutHttp: 200,
      corps: {
        ok: true, etape: 'suivi', commande_id: c.id, statut: c.statut, execution: enCours ? 'en_cours' : 'en_file', progression: e.progression, etape_rendu: e.etape,
        travail_id: c.executeur === 'pc_albe' ? c.ref_executeur : null,
        texte: enCours ? `Rendu en cours${etapeReelle}${e.progression != null && e.progression > 0 ? ` (${e.progression} %)` : ''}.` : 'Votre commande attend une machine de rendu.',
      },
    };
  }
  return await reglerEtRepondre(c, e, d);
}

// ── 4. Annulation ───────────────────────────────────────────────────────────

export async function annulerCommande(userId: string, commandeId: unknown, d: DependancesCommande): Promise<Reponse> {
  if (typeof commandeId !== 'string') return refus(400, 'commande_invalide', 'Commande introuvable.');
  const c = await d.port.lireCommande(userId, commandeId);
  if (!c || c.user_id !== userId) return refus(404, 'commande_introuvable', 'Commande introuvable.');
  if (c.statut === 'livree' || c.statut === 'echec' || c.statut === 'annulee') return await suivreCommande(userId, commandeId, d);
  if (!c.ref_executeur) {
    return await reglerEtRepondre(c, { statut: 'annule', images: [], vuesNonProduites: [], erreur: 'Annulée à votre demande.', coutReelEur: null }, d);
  }
  try { await d.executeurs[c.executeur].annuler(c.ref_executeur, userId); } catch { /* l'état réel est relu ci-dessous */ }
  return await suivreCommande(userId, commandeId, d);
}

export { coutEstimeEur };
