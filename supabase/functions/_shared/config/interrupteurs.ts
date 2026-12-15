// supabase/functions/_shared/config/interrupteurs.ts
// INTERRUPTEURS-1 — liste d'interrupteurs dans UN SEUL secret, pour passer sous la limite Supabase de 100 secrets.
//
// Secret : COPILOT_INTERRUPTEURS = liste de noms séparés par des virgules (espaces tolérés), chaque élément étant
//   · NOM          → l'interrupteur vaut « actif » ;
//   · NOM=valeur   → l'interrupteur vaut « valeur » (ex. COPILOT_ROUTAGE=par-tache, COPILOT_PROMPT_CACHE=desactive).
//   Exemple : COPILOT_INTERRUPTEURS="COPILOT_MISSION_CARTE, COPILOT_URBA_RNU, COPILOT_ROUTAGE=par-tache"
//
// Sémantique, pour tout nom d'interrupteur lu par le code :
//   1. le secret INDIVIDUEL, s'il est défini, l'emporte TOUJOURS (compatibilité : rien ne change tant qu'il existe) ;
//   2. sinon, « actif » si le nom figure SEUL dans la liste ;
//   3. sinon, la valeur après « = » si le nom figure sous la forme NOM=valeur ;
//   4. sinon, undefined (interrupteur éteint, comme avant).
// Un nom présent plusieurs fois dans la liste : la PREMIÈRE occurrence l'emporte.
// Garde-fou : la liste ne fournit JAMAIS une clé d'API, un secret, un jeton ou une URL (motif NOM_INTERDIT_DANS_LA_LISTE) :
// ces noms restent des secrets individuels, la liste est ignorée pour eux.
//
// La liste est relue à chaque appel (Deno.env.get est une lecture en mémoire) mais ANALYSÉE une seule fois tant que
// son texte ne change pas (cache d'une entrée) : coût négligeable, et les tests qui posent/retirent des variables
// d'environnement voient toujours l'état courant.

export type Lire = (k: string) => string | undefined;

/** Nom du secret unique qui porte la liste des interrupteurs. */
export const SECRET_INTERRUPTEURS = 'COPILOT_INTERRUPTEURS';

/** Noms que la liste ne peut JAMAIS fournir (clés, secrets, jetons, mots de passe, URL). */
export const NOM_INTERDIT_DANS_LA_LISTE = /(KEY|KEYS|SECRET|TOKEN|PASSWORD|JWT|_URL|_URI)$|^SUPABASE_/;

const NOM_VALIDE = /^[A-Z][A-Z0-9_]*$/;

/** Analyse le texte du secret. Éléments vides ou mal formés ignorés ; première occurrence d'un nom retenue. */
export function analyserInterrupteurs(brut: string | null | undefined): ReadonlyMap<string, string> {
  const carte = new Map<string, string>();
  if (typeof brut !== 'string' || !brut.trim()) return carte;
  for (const element of brut.split(',')) {
    const t = element.trim();
    if (!t) continue;
    const egal = t.indexOf('=');
    const nom = (egal < 0 ? t : t.slice(0, egal)).trim();
    const valeur = egal < 0 ? 'actif' : t.slice(egal + 1).trim();
    if (!NOM_VALIDE.test(nom) || nom === SECRET_INTERRUPTEURS || NOM_INTERDIT_DANS_LA_LISTE.test(nom)) continue;
    if (!carte.has(nom)) carte.set(nom, valeur);
  }
  return carte;
}

let cacheBrut: string | undefined;
let cacheCarte: ReadonlyMap<string, string> = new Map();
function carteDe(brut: string | undefined): ReadonlyMap<string, string> {
  if (brut !== cacheBrut) { cacheBrut = brut; cacheCarte = analyserInterrupteurs(brut); }
  return cacheCarte;
}

/**
 * Valeur effective de l'interrupteur `nom`, lue avec le lecteur `lire` (Deno.env.get en production, lecteur fictif
 * dans les tests) : secret individuel d'abord, puis la liste COPILOT_INTERRUPTEURS lue AVEC LE MÊME lecteur.
 */
export function valeurInterrupteur(lire: Lire, nom: string): string | undefined {
  const individuel = lire(nom);
  if (individuel !== undefined) return individuel;
  if (nom === SECRET_INTERRUPTEURS || NOM_INTERDIT_DANS_LA_LISTE.test(nom)) return undefined;
  return carteDe(lire(SECRET_INTERRUPTEURS)).get(nom);
}

/** Lecteur enrichi : même sémantique que valeurInterrupteur, pour les modules qui attendent un lecteur. */
export function avecInterrupteurs(lire: Lire): Lire {
  return (k) => valeurInterrupteur(lire, k);
}

// globalThis (et non `Deno`) : ce module est aussi compilé côté front (tsc -b), où le type Deno n'existe pas.
function lireDeno(k: string): string | undefined {
  const env = (globalThis as { Deno?: { env?: { get(k: string): string | undefined } } }).Deno?.env;
  try { return env?.get(k); } catch { return undefined; }
}

/** Lecture d'un INTERRUPTEUR dans l'environnement de la fonction Edge (secret individuel, sinon la liste). */
export function lireEnv(k: string): string | undefined {
  return valeurInterrupteur(lireDeno, k);
}
