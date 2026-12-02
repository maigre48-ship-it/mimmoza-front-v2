#!/usr/bin/env node
// scripts/preparer-deploiement.mjs — TAILLE-1
// =============================================================================
// Prépare la COPIE DE DÉPLOIEMENT compacte d'une Edge Function, pour rester sous la limite de
// 5 Mo de source que Supabase impose au déploiement sans Docker (mesure : scripts/taille-fonction.mjs).
//
// Ce que fait la copie, et RIEN d'autre :
//   · elle reprend EXACTEMENT les fichiers que la CLI téléverserait depuis supabase/functions/<f>/index.ts,
//     dans supabase/.deploiement/<f>/ en GARDANT l'arborescence du dépôt (…/supabase/functions/<f>/index.ts,
//     …/src/…), si bien que chaque import relatif reste le même ;
//   · .ts / .tsx / .mjs / .js : les COMMENTAIRES sont retirés et chaque blanc entre deux jetons est
//     ramené à un seul caractère (un saut de ligne s'il y en avait un, sinon une espace). Le texte des
//     jetons (code, chaînes, gabarits, expressions régulières) n'est JAMAIS touché. Gardés : directives
//     `/// <reference …>`, `@deno-types`, `@ts-self-types`, `@jsx…`. Contrôle à chaque fichier : la copie est
//     réanalysée par TypeScript ; même suite de jetons (nature et texte), mêmes sauts de ligne entre jetons
//     (insertion automatique des points-virgules), aucune erreur de syntaxe — sinon le script S'ARRÊTE ;
//   · .json : réécrit compact (JSON.stringify(JSON.parse(…))), contrôle d'égalité profonde ;
//   · les sources ne sont JAMAIS modifiées. La copie est ignorée par git (.gitignore) et par ESLint.
// supabase/config.toml fait pointer [functions.<f>] entrypoint vers cette copie : il faut donc la
// (re)générer JUSTE AVANT chaque déploiement de la fonction (commande dans docs/mon-petit-promoteur/TAILLE-1-journal.md).
//
// Usage (PowerShell, depuis la racine du dépôt) :
//     node scripts/preparer-deploiement.mjs copilot-chat               génère (efface puis réécrit la copie)
//     node scripts/preparer-deploiement.mjs copilot-chat --verifier    contrôle que la copie sur disque est à jour
//     node scripts/preparer-deploiement.mjs copilot-chat --max 4000000 refuse si la copie dépasse (défaut 4 000 000)
// Codes de sortie : 0 = bon ; 1 = copie absente / périmée / trop grosse ; 2 = contrôle d'équivalence en échec.
// =============================================================================

import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { isDeepStrictEqual } from "node:util";
import ts from "typescript";
import { entreeSource, LIMITE_MIMMOZA, mesurerFonction } from "./taille-fonction.mjs";

export const DOSSIER_DEPLOIEMENT = "supabase/.deploiement";
export const NOM_MANIFESTE = "MANIFESTE-DEPLOIEMENT.json";

const COMMENTAIRE_GARDE = /^\/\/\/\s*<reference\b|@deno-types\b|@ts-self-types\b|@jsx/;

function natureScript(chemin) {
  if (chemin.endsWith(".tsx")) return ts.ScriptKind.TSX;
  if (chemin.endsWith(".jsx")) return ts.ScriptKind.JSX;
  if (chemin.endsWith(".js") || chemin.endsWith(".mjs") || chemin.endsWith(".cjs")) return ts.ScriptKind.JS;
  return ts.ScriptKind.TS;
}

const estJSDoc = (n) => n.kind >= ts.SyntaxKind.FirstJSDocNode && n.kind <= ts.SyntaxKind.LastJSDocNode;

/** Les jetons (feuilles) d'un fichier, dans l'ordre, avec leur début sans blancs et leur fin. */
function jetons(sf) {
  const sortie = [];
  const visiter = (n) => {
    if (estJSDoc(n)) return; // un commentaire JSDoc est rangé dans l'arbre : c'est du blanc pour nous
    const enfants = n.getChildren(sf);
    if (enfants.length === 0) {
      if (n.kind === ts.SyntaxKind.SyntaxList) return;
      sortie.push({ kind: n.kind, debut: n.getStart(sf), fin: n.end });
      return;
    }
    for (const e of enfants) visiter(e);
  };
  visiter(sf);
  return sortie;
}

function analyser(chemin, texte) {
  const sf = ts.createSourceFile(chemin, texte, ts.ScriptTarget.Latest, true, natureScript(chemin));
  if (sf.parseDiagnostics.length > 0) {
    const d = sf.parseDiagnostics[0];
    throw new Error(`${chemin} : erreur de syntaxe (${ts.flattenDiagnosticMessageText(d.messageText, " ")}) à ${d.start}`);
  }
  return { sf, jetons: jetons(sf) };
}

const scanneur = ts.createScanner(ts.ScriptTarget.Latest, false);

/** Résume un blanc (espaces, sauts de ligne, commentaires) : "" / " " / "\n", commentaires gardés compris. */
function compacterBlanc(blanc, chemin) {
  scanneur.setText(blanc);
  let sortie = "";
  let separateur = "";
  for (;;) {
    const k = scanneur.scan();
    if (k === ts.SyntaxKind.EndOfFileToken) break;
    const t = scanneur.getTokenText();
    switch (k) {
      case ts.SyntaxKind.WhitespaceTrivia:
        if (separateur === "") separateur = " ";
        break;
      case ts.SyntaxKind.NewLineTrivia:
        separateur = "\n";
        break;
      case ts.SyntaxKind.SingleLineCommentTrivia:
        if (COMMENTAIRE_GARDE.test(t)) { sortie += separateur + t; separateur = "\n"; }
        else if (separateur === "") separateur = " ";
        break;
      case ts.SyntaxKind.MultiLineCommentTrivia:
        if (COMMENTAIRE_GARDE.test(t)) { sortie += separateur + t; separateur = /[\r\n\u2028\u2029]/.test(t) ? "\n" : ""; }
        else if (/[\r\n\u2028\u2029]/.test(t)) separateur = "\n";
        else if (separateur === "") separateur = " ";
        break;
      case ts.SyntaxKind.ShebangTrivia:
        sortie += t; separateur = "\n";
        break;
      default:
        throw new Error(`${chemin} : blanc inattendu entre deux jetons (${ts.SyntaxKind[k]} « ${t.slice(0, 40)} »)`);
    }
  }
  return sortie + separateur;
}

const aSautDeLigne = (s) => /[\r\n\u2028\u2029]/.test(s);

/** Retire les commentaires d'un fichier TS/JS ; contrôle l'équivalence jeton à jeton. */
export function compacterScript(chemin, texte) {
  const { jetons: a } = analyser(chemin, texte);
  let sortie = "";
  let fin = 0;
  for (const j of a) {
    sortie += compacterBlanc(texte.slice(fin, j.debut), chemin) + texte.slice(j.debut, j.fin);
    fin = j.fin;
  }
  // Contrôle : réanalyse de la copie, même suite de jetons, mêmes sauts de ligne entre jetons.
  const { jetons: b } = analyser(chemin, sortie);
  if (a.length !== b.length) throw new ControleEchoue(`${chemin} : ${a.length} jetons dans la source, ${b.length} dans la copie`);
  let finA = 0, finB = 0;
  for (let i = 0; i < a.length; i++) {
    const ja = a[i], jb = b[i];
    if (ja.kind !== jb.kind || texte.slice(ja.debut, ja.fin) !== sortie.slice(jb.debut, jb.fin)) {
      throw new ControleEchoue(`${chemin} : jeton n° ${i} différent (${ts.SyntaxKind[ja.kind]} / ${ts.SyntaxKind[jb.kind]})`);
    }
    if (aSautDeLigne(texte.slice(finA, ja.debut)) !== aSautDeLigne(sortie.slice(finB, jb.debut))) {
      throw new ControleEchoue(`${chemin} : saut de ligne perdu ou ajouté avant le jeton n° ${i}`);
    }
    finA = ja.fin; finB = jb.fin;
  }
  return sortie;
}

export class ControleEchoue extends Error {}

export function compacterJson(chemin, texte) {
  const valeur = JSON.parse(texte.replace(/^﻿/, ""));
  const sortie = JSON.stringify(valeur);
  if (!isDeepStrictEqual(JSON.parse(sortie), valeur)) throw new ControleEchoue(`${chemin} : JSON différent après compactage`);
  return sortie;
}

/** Transforme un fichier selon son extension (les autres sont recopiés tels quels). */
export function compacterFichier(chemin, contenu) {
  if (/\.(ts|tsx|mts|js|mjs|jsx)$/.test(chemin)) return Buffer.from(compacterScript(chemin, new TextDecoder().decode(contenu)), "utf8");
  if (chemin.endsWith(".json")) return Buffer.from(compacterJson(chemin, new TextDecoder().decode(contenu)), "utf8");
  return Buffer.from(contenu);
}

const sha256 = (b) => createHash("sha256").update(b).digest("hex");

/**
 * Génère la copie EN MÉMOIRE. Rend { source, copie, fichiers: Map<cheminRelatifDansLaCopie, Buffer>, manifeste }.
 * `copie` = mesure de la CLI sur la copie (en mémoire) : c'est ce qui partira.
 */
export function genererCopie(racineDepot, nomFonction) {
  const racine = resolve(racineDepot);
  const source = mesurerFonction(racine, nomFonction, { entree: entreeSource(racine, nomFonction) });
  const prefixe = `${DOSSIER_DEPLOIEMENT}/${nomFonction}`;
  const fichiers = new Map();
  const empreintes = {};
  for (const { chemin } of source.fichiers) {
    const brut = readFileSync(join(racine, chemin));
    empreintes[chemin] = sha256(brut);
    fichiers.set(`${prefixe}/${chemin}`, compacterFichier(chemin, brut));
  }
  const parAbsolu = new Map([...fichiers].map(([k, v]) => [resolve(racine, k), v]));
  const copie = mesurerFonction(racine, nomFonction, {
    entree: resolve(racine, prefixe, "supabase", "functions", nomFonction, "index.ts"),
    lire: (c) => parAbsolu.get(c) ?? null,
  });
  const manquants = copie.avertissements.filter((a) => a.startsWith("failed to read file") && a.includes(`${prefixe}/`));
  const manifeste = {
    fonction: nomFonction,
    genere_par: "scripts/preparer-deploiement.mjs (TAILLE-1)",
    source_octets: source.total,
    source_fichiers: source.nombre,
    copie_octets: copie.total,
    copie_fichiers: copie.nombre,
    sources: empreintes,
  };
  return { source, copie, fichiers, manifeste, manquants };
}

function principal() {
  const args = process.argv.slice(2);
  const nom = args.find((a, i) => !a.startsWith("--") && args[i - 1] !== "--max") ?? "copilot-chat";
  const iMax = args.indexOf("--max");
  const max = iMax >= 0 ? Number(args[iMax + 1]) : LIMITE_MIMMOZA;
  const racine = resolve(dirname(fileURLToPath(import.meta.url)), "..");
  let g;
  try {
    g = genererCopie(racine, nom);
  } catch (e) {
    console.error(`ÉCHEC du contrôle d'équivalence : ${e.message}`);
    process.exit(2);
  }
  console.log(`${nom} : sources ${g.source.nombre} fichiers, ${g.source.total} octets -> copie ${g.copie.nombre} fichiers, ${g.copie.total} octets (${(g.copie.total / 1e6).toFixed(3)} Mo ; plafond ${max})`);
  if (g.manquants.length > 0) {
    console.error(`ÉCHEC : la copie référence des fichiers absents :\n  ${g.manquants.join("\n  ")}`);
    process.exit(2);
  }
  if (g.copie.total > max) {
    console.error(`ÉCHEC : la copie dépasse le plafond (${g.copie.total} > ${max} octets)`);
    process.exit(1);
  }
  const dossier = join(racine, DOSSIER_DEPLOIEMENT, nom);
  const manifesteTexte = JSON.stringify(g.manifeste, null, 2) + "\n";
  if (args.includes("--verifier")) {
    const ecarts = [];
    for (const [rel, contenu] of g.fichiers) {
      const p = join(racine, rel);
      if (!existsSync(p)) ecarts.push(`absent : ${rel}`);
      else if (!readFileSync(p).equals(contenu)) ecarts.push(`périmé : ${rel}`);
    }
    const pm = join(dossier, NOM_MANIFESTE);
    if (!existsSync(pm) || readFileSync(pm, "utf8") !== manifesteTexte) ecarts.push(`manifeste absent ou périmé : ${DOSSIER_DEPLOIEMENT}/${nom}/${NOM_MANIFESTE}`);
    if (ecarts.length > 0) {
      console.error(`Copie de déploiement NON à jour (${ecarts.length} écart(s)) :\n  ${ecarts.slice(0, 20).join("\n  ")}`);
      console.error(`Régénérer : node scripts/preparer-deploiement.mjs ${nom}`);
      process.exit(1);
    }
    console.log("Copie de déploiement à jour : 0 écart.");
    return;
  }
  rmSync(dossier, { recursive: true, force: true });
  for (const [rel, contenu] of g.fichiers) {
    const p = join(racine, rel);
    mkdirSync(dirname(p), { recursive: true });
    writeFileSync(p, contenu);
  }
  writeFileSync(join(dossier, NOM_MANIFESTE), manifesteTexte);
  console.log(`Copie écrite : ${DOSSIER_DEPLOIEMENT}/${nom}/ (${g.fichiers.size} fichiers + ${NOM_MANIFESTE}).`);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) principal();
