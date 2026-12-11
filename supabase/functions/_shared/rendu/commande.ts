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
import type { MaquetteArchitecte } from '../../../../src/lib/studio/maquetteArchitecte.ts';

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
  id: devis.src, user_id: userId, type: 'image', statut: 'termine', fiche: { maquette_architecte: devis.mq }, options: {},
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

  const options = optionsCommande(source.options ?? {}, devis);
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
      texte: `Commande enregistrée : ${devis.jetons} jetons réservés pour ${n} image${n > 1 ? 's' : ''}. ` +
        'Vous serez débité seulement des vues livrées ; le reste vous sera rendu.',
    },
  };
}

// ── 3. Suivi et règlement ───────────────────────────────────────────────────

async function livraisonDe(c: CommandeLue, d: DependancesCommande, factures: number, rendus: number): Promise<Livraison> {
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

async function reglerEtRepondre(c: CommandeLue, e: Pick<EtatExecution, 'statut' | 'images' | 'vuesNonProduites' | 'erreur' | 'coutReelEur'>, d: DependancesCommande): Promise<Reponse> {
  const images = e.images.slice(0, c.vues.length);
  const reg = calculerReglement({
    statut: e.statut === 'termine' ? 'termine' : e.statut === 'annule' ? 'annule' : 'echec',
    jetonsReserves: c.jetons_devis, vuesDemandees: c.vues.length, vuesLivrees: images.length,
  });
  const resultat = { images: reg.statut === 'livree' ? images : [], vues_non_produites: e.vuesNonProduites };
  const r = await d.port.regler(c.id, {
    statut: reg.statut, jetonsFactures: reg.jetonsFactures, resultat, coutReelEur: e.coutReelEur,
    erreur: reg.statut === 'livree' ? null : (e.erreur ?? 'Aucune image livrée.'),
  });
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
