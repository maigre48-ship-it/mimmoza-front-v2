// src/spaces/visite/servicesImagesFilmPro.ts
// =============================================================================
// MAQUETTE-EXPORT (11/12/2026) — services du panneau « Images & film pro » liés au site (Supabase).
// Chargé À LA DEMANDE par PanneauImagesFilmPro (import dynamique) : la visite publique ne charge rien de tout cela
// tant que le panneau n'est pas ouvert. Les tests injectent des faux (ServicesImagesFilmPro).
//
// RÉUTILISE les circuits existants, sans en créer un deuxième :
//   · images : commande-image-v1 (devis signé, réservation, suivi, règlement), via le client commandeImage ;
//   · film   : creerTravail (file studio_jobs, type « film »), comme le film de l'Espace 3D ;
//   · dépôt  : deposerDansBucket (envoi reprenable au-delà de 6 Mo), bucket privé « maquettes ».
// =============================================================================

import { supabase } from '@/lib/supabaseClient';
import { commandeImage, lireSoldeJetons } from '@/lib/studio/commandeImage';
import { creerTravail, suivreTravail, type NouveauTravail } from '@/lib/studio/travaux';
import { deposerDansBucket } from '@/spaces/copilot/pieces-jointes/televersement';
import { getCurrentPromoteurParcelSelection } from '@/spaces/promoteur/shared/getCurrentPromoteurParcelSelection';
import { BUCKET_MAQUETTES } from '@/lib/studio/maquetteArchitecte';
import type { ServicesImagesFilmPro } from './PanneauImagesFilmPro';

export const servicesImagesFilmPro: ServicesImagesFilmPro = {
  async utilisateur() {
    try {
      const { data } = await supabase.auth.getUser();
      return data.user?.id ?? null;
    } catch {
      return null;
    }
  },

  async deposer(chemin, contenu, type, surProgres) {
    await deposerDansBucket(BUCKET_MAQUETTES, chemin, contenu, type, surProgres);
  },

  client: commandeImage,
  lireSolde: lireSoldeJetons,

  async lancerFilm({ fiche, options, maquetteId }) {
    try {
      // Même point d'insertion que le film de l'Espace 3D (le serveur force statut et suivi ; aucun jeton débité).
      const travail = { conversation_id: `maquette:${maquetteId}`, type: 'film', fiche, options } as unknown as NouveauTravail;
      const r = await creerTravail(travail);
      if (!r.disponible) return { ok: false, message: 'Le film n’est pas encore disponible : réessayez plus tard.' };
      return { ok: true, id: r.valeur.id };
    } catch (e) {
      return { ok: false, message: e instanceof Error ? e.message : 'Le film n’a pas pu être lancé.' };
    }
  },

  suivreTravail: (id, rappel) => suivreTravail(id, rappel),

  selectionParcelle() {
    try {
      const s = getCurrentPromoteurParcelSelection();
      const f = s.parcelFeatures.find((x) => (x.properties as Record<string, unknown> | null)?.["parcel_id"] === s.focusParcelId) ?? s.parcelFeatures[0];
      const p = (f?.properties ?? {}) as Record<string, unknown>;
      const adresse = [p['adresse'], p['address'], p['label']].find((v): v is string => typeof v === 'string' && v.trim().length > 0) ?? null;
      return { focusParcelId: s.focusParcelId, communeInsee: s.communeInsee, adresse };
    } catch {
      return null;
    }
  },
};
