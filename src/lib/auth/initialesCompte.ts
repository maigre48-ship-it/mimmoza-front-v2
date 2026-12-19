// src/lib/auth/initialesCompte.ts — RECETTE-FIX-1
// Initiales affichées dans la pastille « compte » de l'en-tête (AppShell).
// Avant : repli codé en dur « AM » (tout visiteur non connecté voyait « AM »), et pour un compte sans nom
// les deux premiers caractères de l'e-mail (« albe.maigre@… » → « AL »).
// Maintenant : nom complet (prénom + nom) sinon partie locale de l'e-mail (« albe.maigre » → « AM »),
// sinon null : l'appelant affiche alors une icône neutre (jamais d'initiales inventées).

/** Première lettre (ou chiffre) d'un mot, accents conservés, en majuscule. */
function premiereLettre(mot: string): string {
  const m = mot.match(/[\p{L}\p{N}]/u);
  return m ? m[0].toLocaleUpperCase("fr-FR") : "";
}

/**
 * Initiales d'un compte : 2 caractères au plus, ou null si rien d'exploitable.
 * - nom « Albé Maigre » → « AM » ; « Albé » → « A » ;
 * - sinon e-mail : partie locale découpée sur . _ - + (« albe.maigre@x.fr » → « AM ») ;
 *   sans séparateur, ses deux premières lettres (« albe@x.fr » → « AL »).
 */
export function initialesCompte(nomComplet: string | null | undefined, email: string | null | undefined): string | null {
  const nom = (nomComplet ?? "").trim();
  if (nom) {
    const mots = nom.split(/[\s-]+/).map(premiereLettre).filter(Boolean);
    const ini = (mots[0] ?? "") + (mots.length > 1 ? mots[mots.length - 1] : "");
    if (ini) return ini;
  }
  const local = (email ?? "").trim().split("@")[0] ?? "";
  if (!local) return null;
  const morceaux = local.split(/[._\-+]+/).map(premiereLettre).filter(Boolean);
  if (morceaux.length >= 2) return morceaux[0] + morceaux[1];
  const lettres = [...local].filter((c) => /[\p{L}\p{N}]/u.test(c)).slice(0, 2).join("");
  return lettres ? lettres.toLocaleUpperCase("fr-FR") : null;
}
