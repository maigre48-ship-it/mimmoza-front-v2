#!/usr/bin/env node
// scripts/taille-fonction.mjs — TAILLE-1
// =============================================================================
// Calcule la taille de la SOURCE qu'envoie `npx supabase functions deploy <fonction>` quand la CLI
// déploie SANS Docker (mode API, CLI 3.x) : c'est cette somme que le serveur compare à sa limite
// (« Function source code exceeds the maximum deployment size (5 MB) », réponse 413).
//
// Le parcours reproduit celui de la CLI (dépôt supabase/cli, apps/cli/src/shared/functions/deploy.ts :
// `importPathPattern`, `walkImportPaths`, `collectSourceDeployFiles`) :
//   · départ : l'`entrypoint` de [functions.<fonction>] dans supabase/config.toml s'il existe,
//     sinon supabase/functions/<fonction>/index.ts ;
//   · CHAQUE fichier lu est fouillé par une expression régulière, SANS analyse syntaxique : un
//     « import … from './x.ts' » écrit dans un COMMENTAIRE ou dans une chaîne est suivi comme un vrai ;
//     les imports dynamiques `import('./x.ts')` à chaîne littérale le sont aussi ;
//   · seuls les chemins relatifs (./, ../) ou absolus dont le dernier segment porte un point sont
//     suivis ; https:, npm:, jsr: (dépendances distantes) ne sont PAS téléversés ;
//   · un chemin introuvable donne « WARN: failed to read file: open … » et est ignoré ;
//   · chaque fichier est envoyé BRUT (ni minifié ni compressé) : .ts, .json, et tout fichier atteint,
//     y compris sous src/** (hors de supabase/).
// Nos fonctions n'ont ni carte d'imports (deno.json) ni static_files : rien d'autre n'est envoyé.
//
// Usage (PowerShell, depuis la racine du dépôt) :
//     node scripts/taille-fonction.mjs copilot-chat              ce qui partira au déploiement (suit config.toml)
//     node scripts/taille-fonction.mjs copilot-chat --source     le graphe des SOURCES (supabase/functions/<f>/index.ts)
//     node scripts/taille-fonction.mjs copilot-chat --max 4000000   code de sortie 1 au-dessus
//     node scripts/taille-fonction.mjs copilot-chat --liste      tous les fichiers, du plus gros au plus petit
//     node scripts/taille-fonction.mjs copilot-chat --json
//     node scripts/taille-fonction.mjs copilot-chat --racine ..\mimmoza-front-v2-integ4   (un autre worktree)
// =============================================================================

import { existsSync, readFileSync, statSync } from "node:fs";
import { dirname, isAbsolute, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

/** Copie EXACTE de l'expression de la CLI (deploy.ts, `importPathPattern`). */
export const MOTIF_IMPORT =
  /(?:import|export)\s+(?:type\s+)?(?:{[^{}]+}|.*?)\s*(?:from)?\s*['"](.*?)['"]|import\(\s*(?:"([^"\r\n]*)"|'([^'\r\n]*)')\s*[,)]/gi;

/** Limite du serveur (mode API) : 5 Mo. */
export const LIMITE_SUPABASE = 5 * 1024 * 1024;
/** Marge de TAILLE-1 pour copilot-chat : 4 Mo décimaux (4 000 000 octets), plus sévère que 4 Mio. */
export const LIMITE_MIMMOZA = 4_000_000;

const enSlash = (p) => p.split(sep).join("/");

/** Lit l'`entrypoint` de [functions.<fonction>] dans supabase/config.toml (chemin absolu), ou null. */
export function entreeConfiguree(racineDepot, nomFonction) {
  const config = join(resolve(racineDepot), "supabase", "config.toml");
  if (!existsSync(config)) return null;
  const lignes = readFileSync(config, "utf8").split(/\r?\n/);
  let dans = false;
  for (const ligne of lignes) {
    const t = ligne.trim();
    if (t.startsWith("[")) { dans = t === `[functions.${nomFonction}]`; continue; }
    if (!dans) continue;
    const m = /^entrypoint\s*=\s*"([^"]*)"/.exec(t);
    if (m && m[1].length > 0) return isAbsolute(m[1]) ? m[1] : resolve(join(resolve(racineDepot), "supabase"), m[1]);
  }
  return null;
}

/** Entrée des SOURCES : supabase/functions/<fonction>/index.ts. */
export const entreeSource = (racineDepot, nomFonction) =>
  join(resolve(racineDepot), "supabase", "functions", nomFonction, "index.ts");

/** Lecture disque par défaut : contenu (Uint8Array) ou null si introuvable. */
function lireDisque(chemin) {
  try {
    if (!statSync(chemin).isFile()) return null;
    return readFileSync(chemin);
  } catch {
    return null;
  }
}

/**
 * Parcourt le graphe téléversé, comme la CLI.
 * options.entree : chemin absolu de départ (défaut : config.toml, sinon l'entrée des sources) ;
 * options.lire   : (cheminAbsolu) => Uint8Array | null — pour mesurer une copie EN MÉMOIRE.
 * Rend { fonction, entree, total, nombre, fichiers: [{chemin, octets}], avertissements }.
 */
export function mesurerFonction(racineDepot, nomFonction, options = {}) {
  const racine = resolve(racineDepot);
  const entree = options.entree ?? entreeConfiguree(racine, nomFonction) ?? entreeSource(racine, nomFonction);
  const lire = options.lire ?? lireDisque;
  const vus = new Set();
  const pile = [entree];
  const fichiers = [];
  const avertissements = [];
  while (pile.length > 0) {
    const courant = pile.pop();
    if (vus.has(courant)) continue;
    vus.add(courant);
    const contenu = lire(courant);
    if (contenu === null) {
      avertissements.push(`failed to read file: open ${enSlash(relative(racine, courant))}`);
      continue;
    }
    fichiers.push({ chemin: enSlash(relative(racine, courant)), octets: contenu.length });
    const texte = new TextDecoder().decode(contenu);
    MOTIF_IMPORT.lastIndex = 0;
    for (const m of texte.matchAll(MOTIF_IMPORT)) {
      const brut = m[1] ?? m[2] ?? m[3];
      if (brut === undefined) continue;
      // La CLI passe le chemin en barres obliques (toSlash) : sous Windows, « \n » devient « /n ».
      const chemin = brut.trim().replaceAll("\\", "/");
      const dernier = chemin.slice(chemin.lastIndexOf("/") + 1);
      if (!dernier.includes(".")) continue;
      if (!chemin.startsWith("./") && !chemin.startsWith("../") && !chemin.startsWith("/") && !/^[A-Za-z]:\//.test(chemin)) continue;
      const cible = chemin.startsWith(".") ? resolve(dirname(courant), chemin) : resolve(chemin);
      if (cible !== racine && !cible.startsWith(racine + sep)) {
        avertissements.push(`hors racine (ignoré) : ${JSON.stringify(chemin).slice(0, 80)} depuis ${enSlash(relative(racine, courant))}`);
        continue;
      }
      pile.push(cible);
    }
  }
  fichiers.sort((a, b) => b.octets - a.octets || (a.chemin < b.chemin ? -1 : 1));
  const total = fichiers.reduce((s, f) => s + f.octets, 0);
  return { fonction: nomFonction, entree: enSlash(relative(racine, entree)), total, nombre: fichiers.length, fichiers, avertissements };
}

/** Totaux par famille : .json ; src/** ; dossier de la fonction ; _shared ; autres. */
export function familles(mesure) {
  const f = { json: 0, src: 0, fonction: 0, shared: 0, autres: 0 };
  for (const { chemin, octets } of mesure.fichiers) {
    // Une copie générée (supabase/.deploiement/<f>/…) reproduit l'arborescence du dépôt : on la retire pour classer.
    const c = chemin.replace(/^supabase\/\.deploiement\/[^/]+\//, "");
    if (c.endsWith(".json")) f.json += octets;
    if (c.startsWith("src/")) f.src += octets;
    else if (c.startsWith(`supabase/functions/${mesure.fonction}/`)) f.fonction += octets;
    else if (c.startsWith("supabase/functions/_shared/")) f.shared += octets;
    else f.autres += octets;
  }
  return f;
}

const ko = (n) => `${(n / 1000).toFixed(1)} Ko`;

const estPrincipal = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (estPrincipal) {
  const args = process.argv.slice(2);
  const avecValeur = ["--max", "--racine"];
  const nom = args.find((a, i) => !a.startsWith("--") && !avecValeur.includes(args[i - 1])) ?? "copilot-chat";
  const iMax = args.indexOf("--max");
  const max = iMax >= 0 ? Number(args[iMax + 1]) : null;
  const iRacine = args.indexOf("--racine");
  const racine = iRacine >= 0 ? resolve(args[iRacine + 1]) : resolve(dirname(fileURLToPath(import.meta.url)), "..");
  const options = args.includes("--source") ? { entree: entreeSource(racine, nom) } : {};
  const m = mesurerFonction(racine, nom, options);
  if (m.nombre === 0) {
    console.error(`Entrée introuvable : ${m.entree}. Si c'est la copie de déploiement, la générer : node scripts/preparer-deploiement.mjs ${nom}`);
    process.exit(1);
  }
  const fam = familles(m);
  if (args.includes("--json")) {
    console.log(JSON.stringify({ ...m, familles: fam }, null, 2));
  } else {
    console.log(`${nom} (entrée ${m.entree}) : ${m.nombre} fichiers téléversés, ${m.total} octets = ${(m.total / 1e6).toFixed(3)} Mo (limite Supabase ${LIMITE_SUPABASE} octets ; marge Mimmoza ${LIMITE_MIMMOZA})`);
    console.log(`  dont .json ${ko(fam.json)} ; src/** ${ko(fam.src)} ; ${nom}/ ${ko(fam.fonction)} ; _shared/ ${ko(fam.shared)} ; autres ${ko(fam.autres)}`);
    const n = args.includes("--liste") ? m.fichiers.length : 15;
    for (const f of m.fichiers.slice(0, n)) console.log(`  ${String(f.octets).padStart(9)}  ${f.chemin}`);
    for (const a of m.avertissements) console.log(`  AVERTISSEMENT : ${a}`);
  }
  if (max !== null && m.total > max) {
    console.error(`DÉPASSEMENT : ${m.total} > ${max} octets`);
    process.exit(1);
  }
}
