// src/lib/revue/mediasPanneau.ts
// =============================================================================
// VIS-85 (VIS-84) — médias à relire depuis le panneau « film / visite / images » de l'Espace 3D (propriétaire).
// Le panneau a déjà signé les adresses du film ou des images qu'il montre : on les associe aux médias du résultat
// (`mediasDuResultat` : MÊMES clés d'ancrage que la page du relecteur — « film », ou l'identifiant de la vue), pour que
// les épingles du propriétaire et du relecteur tombent au même endroit. Module PUR.
// =============================================================================
import { mediasDuResultat, type MediaRevue, type Support } from './modele.ts';

export type MediaAffichePanneau = MediaRevue & { readonly url: string; readonly urlPoster: string | null };

/** Médias du résultat qui ont une adresse signée (les autres sont écartés : rien n'est montré sans fichier). */
export function mediasDuPanneau(support: Extract<Support, 'image' | 'film'>, resultat: unknown, adresses: Readonly<Record<string, { url: string | null | undefined; urlPoster?: string | null }>>): MediaAffichePanneau[] {
  return mediasDuResultat(support, resultat).flatMap((m) => {
    const a = adresses[m.cle];
    return a?.url ? [{ ...m, url: a.url, urlPoster: a.urlPoster ?? null }] : [];
  });
}

/** Libellé du bouton du panneau (un bouton par action). */
export const LIBELLE_BOUTON_REVUE = 'Commentaires et relecture';
