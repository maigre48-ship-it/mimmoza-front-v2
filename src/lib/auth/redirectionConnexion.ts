// src/lib/auth/redirectionConnexion.ts — RECETTE-FIX-1
// Adresse de la page de connexion qui ramène, après authentification, à la page demandée (?suite=…).
// Même forme que PrivateRoute (/connexion?suite=<chemin + requête encodés>) ; ConnexionPage lit ?suite=
// et ne suit qu'un chemin interne (suiteInterne). Utilisé par AdminGuard, qui renvoyait vers /connexion seul.

export function cheminConnexionAvecSuite(location: { pathname: string; search?: string }): string {
  const suite = encodeURIComponent(location.pathname + (location.search ?? ""));
  return `/connexion?suite=${suite}`;
}
