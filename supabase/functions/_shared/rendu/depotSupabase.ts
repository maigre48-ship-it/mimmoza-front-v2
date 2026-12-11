// supabase/functions/_shared/rendu/depotSupabase.ts
// =============================================================================
// IMAGES-1 — implémentation Supabase des ports de commande (PortCommandes) et de la file du PC d'Albé (PortFileStudio).
// Deux clients, droits au plus juste :
//   · `utilisateur` (clé publique + JWT de l'appelant) : lecture de l'image de départ et des commandes (RLS
//     propriétaire), insertion / annulation du travail studio_jobs (déclencheur de protection, plafond de 2 actifs),
//     URL signées du bucket privé studio-rendus (politique « propriétaire ») ;
//   · `serveur` (service_role) : SEULEMENT les trois RPC rendu_commande_* (réservées au service_role).
// =============================================================================
import type { CommandeLue, EntreeReglement, PortCommandes, ResultatReservation, TravailSource } from './commande.ts';
import { cheminImageCommande, type DepotVue, type LigneStudioJob, type PortFileStudio, type PreparerDepots } from './executeurs.ts';
import type { CommandePourDepot, DependancesDepot } from './renouvellementDepot.ts';

// deno-lint-ignore no-explicit-any
type ClientSb = any; // eslint-disable-line @typescript-eslint/no-explicit-any -- client Supabase non typé (aucun type généré de la base)
type Obj = Record<string, unknown>;

/** Durée des liens de téléchargement des images livrées. */
export const DUREE_URL_S = 7 * 24 * 3600;

const COLONNES_COMMANDE = 'id, user_id, executeur, ref_executeur, statut, vues, options, jetons_devis, jetons_factures, jetons_rembourses, resultat, erreur, cree_le';

export function portCommandesSupabase(utilisateur: ClientSb, serveur: ClientSb): PortCommandes {
  return {
    async lireTravailSource(userId, id): Promise<TravailSource | null> {
      const { data, error } = await utilisateur.from('studio_jobs').select('id, user_id, type, statut, fiche, options').eq('id', id).eq('user_id', userId).maybeSingle();
      if (error) throw new Error(`lecture de l'image de départ : ${error.message}`);
      return (data as TravailSource | null) ?? null;
    },

    async reserver({ userId, devis, cle, options }): Promise<ResultatReservation> {
      const { data, error } = await serveur.rpc('rendu_commande_reserver', {
        p_user_id: userId, p_conversation_id: devis.conv, p_source_travail: devis.src, p_executeur: devis.exe,
        p_vues: devis.vues, p_ambiance: devis.amb, p_options: options, p_devis: devis, p_cle: cle,
        p_jetons: devis.jetons, p_cout_estime_eur: devis.coutEur,
      });
      if (error) throw new Error(`réservation : ${error.message}`);
      const r = (data ?? {}) as Obj;
      if (r['ok'] === true && typeof r['commande_id'] === 'string') {
        return { ok: true, commandeId: r['commande_id'], deja: r['deja'] === true, soldeRestant: typeof r['solde_restant'] === 'number' ? r['solde_restant'] : null };
      }
      if (r['raison'] === 'solde_insuffisant') return { ok: false, raison: 'solde_insuffisant', message: `Solde insuffisant : ${devis.jetons} jetons nécessaires.` };
      if (r['raison'] === 'plafond') return { ok: false, raison: 'plafond', message: 'Vous avez déjà 2 commandes d’images en cours : attendez qu’une se termine.' };
      return { ok: false, raison: 'invalide', message: 'Commande refusée.' };
    },

    async marquerSoumise(commandeId, ref) {
      const { data, error } = await serveur.rpc('rendu_commande_soumise', { p_id: commandeId, p_ref: ref });
      if (error) throw new Error(`soumission : ${error.message}`);
      // IMAGES-2 : false = commande déjà réglée (remboursée par le balayage des commandes orphelines, migration
      // 20261203130000) : on lève, pour que confirmerCommande ARRÊTE le travail parti (sinon rendu gratuit).
      if (data === false) throw new Error('soumission : commande déjà réglée (remboursée entre-temps)');
    },

    async lireCommande(userId, commandeId): Promise<CommandeLue | null> {
      const { data, error } = await utilisateur.from('rendu_commandes').select(COLONNES_COMMANDE).eq('id', commandeId).eq('user_id', userId).maybeSingle();
      if (error) throw new Error(`lecture de la commande : ${error.message}`);
      return (data as CommandeLue | null) ?? null;
    },

    async regler(commandeId, r: EntreeReglement) {
      const { data, error } = await serveur.rpc('rendu_commande_regler', {
        p_id: commandeId, p_statut: r.statut, p_jetons: r.jetonsFactures, p_resultat: r.resultat, p_erreur: r.erreur, p_cout_reel_eur: r.coutReelEur,
      });
      if (error) throw new Error(`règlement : ${error.message}`);
      const o = (data ?? {}) as Obj;
      if (o['ok'] !== true) throw new Error(`règlement refusé : ${String(o['raison'])}`);
      return { dejaRegle: o['deja_regle'] === true, jetonsFactures: Number(o['jetons_factures'] ?? 0), jetonsRembourses: Number(o['jetons_rembourses'] ?? 0) };
    },

    async urlSignee(chemin) {
      const { data, error } = await utilisateur.storage.from('studio-rendus').createSignedUrl(chemin, DUREE_URL_S);
      return error || !data?.signedUrl ? null : data.signedUrl as string;
    },

    // MAQUETTE-EXPORT — fichier déposé dans le bucket privé « maquettes » (client UTILISATEUR : politique
    // « propriétaire », le premier dossier est son identifiant ; ne voit jamais les fichiers d'un autre compte).
    async maquetteDeposee(chemin) {
      const i = chemin.lastIndexOf('/');
      if (i <= 0) return false;
      const { data, error } = await utilisateur.storage.from('maquettes').list(chemin.slice(0, i), { search: chemin.slice(i + 1), limit: 5 });
      return !error && Array.isArray(data) && data.some((o: { name?: string }) => o?.name === chemin.slice(i + 1));
    },
  };
}

export function portFileStudioSupabase(utilisateur: ClientSb): PortFileStudio {
  return {
    async inserer(l) {
      const { data, error } = await utilisateur.from('studio_jobs').insert(l).select('id').single();
      if (error || typeof data?.id !== 'string') throw new Error(error?.message ?? 'travail non créé');
      return data.id as string;
    },
    async lire(id, userId): Promise<LigneStudioJob | null> {
      const { data, error } = await utilisateur.from('studio_jobs').select('id, user_id, statut, progression, etape, resultat, erreur').eq('id', id).eq('user_id', userId).maybeSingle();
      if (error) throw new Error(error.message);
      return (data as LigneStudioJob | null) ?? null;
    },
    async annuler(id, userId) {
      const { error } = await utilisateur.from('studio_jobs').update({ statut: 'annule' }).eq('id', id).eq('user_id', userId);
      if (error) throw new Error(error.message);
    },
  };
}

/**
 * IMAGES-2 — URL signées de TÉLÉVERSEMENT pour la machine louée (une par vue, chemin imposé sous
 * `<user_id>/<commande_id>/`, valables 2 h côté Supabase). Client `serveur` (service_role) : la machine louée ne reçoit
 * ainsi aucun secret, seulement le droit de déposer CE fichier. Vue hors charte → refus (aucune URL).
 */
export function preparerDepotsSupabase(serveur: ClientSb, bucket = 'studio-rendus'): PreparerDepots {
  return async (t, vues): Promise<DepotVue[]> => Promise.all(vues.map(async (vue) => {
    if (!/^[a-z_]{1,40}$/.test(vue)) throw new Error(`dépôt : vue invalide`);
    const chemin = cheminImageCommande(t.userId, t.commandeId, vue);
    const { data, error } = await serveur.storage.from(bucket).createSignedUploadUrl(chemin);
    if (error || typeof data?.signedUrl !== 'string') throw new Error(`dépôt : ${error?.message ?? 'URL de dépôt absente'}`);
    return { vue, chemin, url: data.signedUrl as string };
  }));
}

/**
 * IMAGES-3 — ports de la fonction `commande-image-depot-v1` (client `serveur`, service_role) : relire la commande
 * (propriétaire, exécutant, statut, vues) et créer une URL de téléversement fraîche pour un chemin CALCULÉ par le serveur.
 */
export function portDepotSupabase(serveur: ClientSb, bucket = 'studio-rendus'): Pick<DependancesDepot, 'lireCommande' | 'creerUrl'> {
  return {
    async lireCommande(id) {
      const { data, error } = await serveur.from('rendu_commandes').select('user_id, executeur, statut, vues').eq('id', id).maybeSingle();
      if (error) throw new Error(`lecture de la commande : ${error.message}`);
      return (data as CommandePourDepot | null) ?? null;
    },
    async creerUrl(chemin) {
      const { data, error } = await serveur.storage.from(bucket).createSignedUploadUrl(chemin);
      if (error || typeof data?.signedUrl !== 'string') throw new Error(`dépôt : URL non créée (${error?.message ?? 'réponse vide'})`);
      return data.signedUrl as string;
    },
  };
}
