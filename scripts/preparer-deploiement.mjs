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
//   · ALLÈGEMENT-CHAT-1, en plus, pour .ts / .mts / .js / .mjs (jamais .tsx / .jsx) :
//       1. les ANNOTATIONS DE TYPE sont effacées (.ts / .mts) par l'effaceur officiel de Node
//          (module.stripTypeScriptTypes, mode « strip » : les types deviennent des blancs, RIEN n'est réécrit ;
//          c'est la transformation qu'applique Node à nos tests). Un fichier que l'effaceur refuse
//          (enum, paramètre-propriété, namespace) garde ses types. Les « import type » disparaissent : les
//          fichiers qui ne servaient qu'aux types ne partent plus ;
//       2. une espace entre deux jetons est retirée quand elle ne les sépare pas (« a = b » → « a=b ») ;
//          jamais un saut de ligne, jamais après import / export. Contrôles : mêmes jetons, mêmes sauts de
//          ligne entre jetons, mêmes chemins suivis par la CLI ;
//       3. contrôle de bout en bout : TypeScript compile la source et la copie en JavaScript ; les deux arbres
//          doivent être identiques (parenthèses, virgules finales et « export {} » vide mis à part). Sinon
//          le fichier REPLIE sur le compactage TAILLE-1 seul (sans 1 ni 2), et c'est noté au manifeste ;
//       Node 22.18+ requis pour générer (stripTypeScriptTypes) ; sans lui, le script s'arrête (genererCopie,
//       appelée par le test de taille sous Deno, se contente alors du compactage TAILLE-1 pour les .ts).
//   · ALLÈGEMENT-1 (12/12), en plus, toujours sans toucher au texte d'un jeton gardé :
//       4. un fichier que l'effaceur refuse pour un PARAMÈTRE-PROPRIÉTÉ (« constructor(private x: T) ») est effacé
//          quand même, constructeur mis à part : le constructeur est masqué le temps de l'effacement (l'effaceur
//          garde les positions), puis remis TEL QUEL à sa place. Le contrôle par compilation (3) s'applique.
//       5. un SAUT DE LIGNE entre deux jetons est retiré quand il ne peut pas compter : après « ; », « { », « , »,
//          « ( », « [ », après un opérateur qui attend sa suite, avant un jeton qui continue ce qui précède
//          (« } », « ) », « . »…), après le « } » d'un bloc-instruction (l'insertion automatique d'un point-virgule
//          n'a jamais lieu là ; liste exacte : joindreLignes). Jamais après return / throw / break / continue, jamais
//          dans ni autour d'un import / export (la CLI lit les imports ligne à ligne), jamais au-delà de 1 000
//          caractères par ligne. Contrôles : mêmes jetons, aucun saut de ligne ajouté, mêmes chemins suivis par la
//          CLI, puis le contrôle par compilation (3) ;
//       5 bis. PONCTUATION FINALE : le « ; » de la dernière instruction devant un « } » et la virgule finale d'un
//          objet, d'un tableau, d'arguments ou de paramètres sont retirés (retirerPonctuationFinale). Contrôles :
//          mêmes jetons moins ceux-là, puis le contrôle par compilation (3), qui ignore déjà ces deux ponctuations.
//       6. ÉLAGAGE, sur la copie entière : une déclaration de PREMIER NIVEAU que rien n'utilise à l'exécution ne
//          part plus. Seules deux formes sont retirables, parce que les retirer ne peut rien exécuter de moins :
//          « function f() {…} » et « const x = <valeur sans effet> » (littéraux, tableaux et objets de telles
//          valeurs, fonctions, noms, new Set / Map d'un tableau, Object.freeze). « Rien n'utilise » = le nom
//          n'apparaît NULLE PART ailleurs dans son fichier (comparaison de texte : un homonyme suffit à garder) et
//          aucun autre fichier ne l'importe. Les exports de index.ts sont tous gardés. Un import dont un nom ne
//          sert plus perd ce nom ; s'il n'en reste aucun il devient « import './x.ts' » : le module est toujours
//          chargé, dans le même ordre, et AUCUN fichier ne sort de la copie par ce moyen. De même un nom d'une liste
//          « export { a, b } » ou « export { a } from './x.ts' » qu'aucun fichier n'importe n'est plus exporté (sauf
//          dans index.ts) ; « export … from » vidé devient « import './x.ts' ». Jamais retirés : classes,
//          let / var, instructions, tout ce qui a un effet à l'import. Contrôles (sinon arrêt, code 2) : chaque
//          fichier se réanalyse sans erreur, aucun nom retiré ne subsiste dans son fichier, tout nom importé reste
//          exporté par sa cible, mêmes fichiers atteints. Détail au manifeste (« elagues »).
//          « --sans-elagage » génère la copie sans cette étape (comparaison, secours).
//   · TAILLE-CHAT-1 (17/12), SEULEMENT avec « --noms-courts » (sans lui, la copie est la même octet pour octet) :
//       7. NOMS COURTS : variables, paramètres et noms locaux d'import raccourcis, fichier par fichier ; jamais une
//          fonction, une classe, un export, une propriété. Détail et contrôles : scripts/noms-courts-deploiement.mjs.
//   · TAILLE-CHAT-2 (19/12), SEULEMENT avec « --fusion-declarations » (sans lui, la copie est la même octet pour octet) :
//       8. FUSION DES DÉCLARATIONS VOISINES : « const a=1;const b=2 » → « const a=1,b=2 » (let, var de même), jamais
//          export / declare / using ; un saut de ligne entre les deux est gardé. Contrôles : fusionnerDeclarations.
//   · les sources ne sont JAMAIS modifiées. La copie est ignorée par git (.gitignore) et par ESLint.
// supabase/config.toml fait pointer [functions.<f>] entrypoint vers cette copie : il faut donc la
// (re)générer JUSTE AVANT chaque déploiement de la fonction (commande dans docs/mon-petit-promoteur/TAILLE-1-journal.md).
//
// Usage (PowerShell, depuis la racine du dépôt) :
//     node scripts/preparer-deploiement.mjs copilot-chat               génère (efface puis réécrit la copie)
//     node scripts/preparer-deploiement.mjs copilot-chat --verifier    contrôle que la copie sur disque est à jour
//     node scripts/preparer-deploiement.mjs copilot-chat --max 4000000 refuse si la copie dépasse (défaut 4 000 000)
//     node scripts/preparer-deploiement.mjs copilot-chat --sans-elagage  même copie, sans l'élagage (6)
//     node scripts/preparer-deploiement.mjs copilot-chat --noms-courts   + noms courts (7, TAILLE-CHAT-1 : décision d'Albé ;
//                                                                         à passer AUSSI avec --verifier)
//     node scripts/preparer-deploiement.mjs copilot-chat --fusion-declarations   + fusion des déclarations (8, TAILLE-CHAT-2)
//   Commande de déploiement recommandée (TAILLE-CHAT-2 ; garde à 3 900 000 octets, marge sous le plafond de 4 000 000) :
//     node scripts/preparer-deploiement.mjs copilot-chat --noms-courts --fusion-declarations --max 3900000
// Codes de sortie : 0 = bon ; 1 = copie absente / périmée / trop grosse ; 2 = contrôle d'équivalence en échec.
// =============================================================================

import { createHash } from "node:crypto";
import * as moduleNode from "node:module";
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, posix, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { isDeepStrictEqual } from "node:util";
import ts from "typescript";
import { entreeSource, LIMITE_MIMMOZA, mesurerFonction, MOTIF_IMPORT } from "./taille-fonction.mjs";
import { raccourcirNoms } from "./noms-courts-deploiement.mjs";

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
    if (n.kind === ts.SyntaxKind.EndOfFileToken) {
      // ALLÈGEMENT-CHAT-1 : la fin de fichier est TOUJOURS un jeton, même quand un JSDoc s'y rattache
      // (fichier de types dont il ne reste que des commentaires une fois les types effacés).
      sortie.push({ kind: n.kind, debut: n.getStart(sf), fin: n.end });
      return;
    }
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
  verifierMemesJetons(chemin, texte, a, sortie);
  return sortie;
}

/** Contrôle : réanalyse de la copie, même suite de jetons (nature et texte), mêmes sauts de ligne entre jetons. */
function verifierMemesJetons(chemin, texte, a, sortie) {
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
}

export class ControleEchoue extends Error {}

// ── Allègement de copilot-chat, piste 3 (décision du 14/12) : annotations des schémas JSON ─────────────────
// Dans la COPIE seulement, un fichier « *.schema.json » perd ses ANNOTATIONS draft-07 (`title`, `description`,
// `$comment`), que la validation n'utilise pas (_shared/projet/projectGraph/jsonSchema.ts ne les lit pas). Elles ne
// sont retirées qu'aux endroits où elles sont des MOTS-CLÉS du schéma : jamais le nom d'une propriété déclarée dans
// `properties` / `definitions` (une propriété peut s'appeler « description »), jamais dans `const`, `enum`, `default`
// ou `examples` (des données). Contrôle : le schéma copié est égal, en profondeur, au schéma source sans ces
// annotations, et aucun autre mot-clé n'a bougé.
export const ANNOTATIONS_SCHEMA = new Set(["title", "description", "$comment"]);
const SOUS_SCHEMAS_MAP = new Set(["properties", "definitions", "$defs", "patternProperties", "dependencies"]);
const SOUS_SCHEMA = new Set(["items", "additionalItems", "additionalProperties", "propertyNames", "contains", "not", "if", "then", "else"]);
const SOUS_SCHEMAS_LISTE = new Set(["allOf", "anyOf", "oneOf", "items"]);
export function sansAnnotationsSchema(noeud) {
  if (Array.isArray(noeud) || noeud === null || typeof noeud !== "object") return noeud;
  const sortie = {};
  for (const [k, v] of Object.entries(noeud)) {
    if (ANNOTATIONS_SCHEMA.has(k) && (typeof v === "string")) continue;
    if (SOUS_SCHEMAS_MAP.has(k) && v && typeof v === "object" && !Array.isArray(v)) {
      sortie[k] = Object.fromEntries(Object.entries(v).map(([nom, s]) => [nom, sansAnnotationsSchema(s)]));
    } else if (SOUS_SCHEMAS_LISTE.has(k) && Array.isArray(v)) {
      sortie[k] = v.map(sansAnnotationsSchema);
    } else if (SOUS_SCHEMA.has(k)) {
      sortie[k] = sansAnnotationsSchema(v);
    } else {
      sortie[k] = v; // données (const, enum, default, examples…) et mots-clés simples : tels quels
    }
  }
  return sortie;
}
/** Compte des annotations retirées (contrôle et manifeste). */
function compterAnnotations(a, b) {
  return JSON.stringify(a).length - JSON.stringify(b).length;
}
export const EST_SCHEMA_JSON = /\.schema\.json$/;

export function compacterJson(chemin, texte) {
  const valeur = JSON.parse(texte.replace(/^﻿/, ""));
  const sortie = JSON.stringify(valeur);
  if (!isDeepStrictEqual(JSON.parse(sortie), valeur)) throw new ControleEchoue(`${chemin} : JSON différent après compactage`);
  return sortie;
}

// ── ALLÈGEMENT-CHAT-1 : effacement des types, resserrement des espaces, contrôle par compilation ──────────

const effaceurNode = moduleNode.stripTypeScriptTypes;
/** Vrai si ce Node sait effacer les types (module.stripTypeScriptTypes : Node 22.13+ ; on demande 22.18+). */
export const EFFACEMENT_DISPONIBLE = typeof effaceurNode === "function";

/** Efface les annotations de type (mode « strip » : blancs à la place, rien n'est réécrit). Lève si refus. */
export function effacerTypes(texte) {
  const emettre = process.emitWarning; // « ExperimentalWarning » de Node : tue pour garder la sortie lisible
  process.emitWarning = () => {};
  try {
    return effaceurNode(texte, { mode: "strip" });
  } finally {
    process.emitWarning = emettre;
  }
}

/**
 * ALLÈGEMENT-1 : efface les types d'un fichier que l'effaceur refuse à cause de paramètres-propriétés
 * (« constructor(private x: T) »). Chaque constructeur concerné est remplacé, le temps de l'effacement, par
 * « constructor(){} » complété d'espaces (même longueur, sauts de ligne gardés) ; l'effaceur garde les positions, donc le constructeur
 * d'origine est ensuite remis TEL QUEL (types compris) au même endroit. Lève si rien n'est à masquer, si
 * l'effaceur refuse encore (enum, namespace) ou si une position a bougé.
 */
export function effacerTypesHorsConstructeurs(chemin, texte) {
  const sf = ts.createSourceFile(chemin, texte, ts.ScriptTarget.Latest, true, natureScript(chemin));
  const zones = [];
  const visiter = (n) => {
    if (ts.isConstructorDeclaration(n) && n.parameters.some((p) => ts.getCombinedModifierFlags(p) & ts.ModifierFlags.ParameterPropertyModifier)) {
      zones.push([n.getStart(sf), n.end]);
      return;
    }
    ts.forEachChild(n, visiter);
  };
  visiter(sf);
  if (zones.length === 0) throw new ControleEchoue(`${chemin} : aucun paramètre-propriété à masquer`);
  let masque = texte;
  for (const [a, b] of zones) {
    // Bouchon « constructor(){} » posé sur des espaces ; les sauts de ligne du constructeur restent en place
    // (le mot « constructor » tient sur une ligne, puis « ( ) { } » un par un).
    const cases = texte.slice(a, b).split("").map((c) => (/[\r\n\u2028\u2029]/.test(c) ? c : " "));
    let i = cases.join("").search(/ {11}/);
    if (i < 0) throw new ControleEchoue(`${chemin} : constructeur non masquable`);
    for (const c of "constructor") cases[i++] = c;
    for (const c of "(){}") {
      while (i < cases.length && cases[i] !== " ") i++;
      if (i >= cases.length) throw new ControleEchoue(`${chemin} : constructeur non masquable`);
      cases[i++] = c;
    }
    masque = masque.slice(0, a) + cases.join("") + masque.slice(b);
  }
  let efface = effacerTypes(masque);
  if (efface.length !== texte.length) throw new ControleEchoue(`${chemin} : l'effaceur a déplacé le texte`);
  for (const [a, b] of zones) {
    if (efface.slice(a, b) !== masque.slice(a, b)) throw new ControleEchoue(`${chemin} : le masque du constructeur a été modifié`);
    efface = efface.slice(0, a) + texte.slice(a, b) + efface.slice(b);
  }
  return efface;
}

const CAR_MOT = /[A-Za-z0-9_$\\\u0080-\uFFFF]/;
const CAR_OPERATEUR = "+-*/%&|^!~<>=?.:";

/** L'espace entre deux jetons est-elle nécessaire ? Règle prudente : en cas de doute, oui. */
function espaceUtile(prec, suiv, naturePrec) {
  const x = prec[prec.length - 1];
  const y = suiv[0];
  if (x === undefined || y === undefined) return true;
  if (prec === "import" || prec === "export") return true; // la CLI exige un blanc après import / export
  if (CAR_MOT.test(x) && CAR_MOT.test(y)) return true; // « return x », « 1 in a »
  if (naturePrec === ts.SyntaxKind.NumericLiteral && y === ".") return true; // « 1 .toString() »
  if (CAR_OPERATEUR.includes(x) && CAR_OPERATEUR.includes(y)) return true; // « a - -b », « x ? .5 : 1 », « > = »
  if (x === "/" || y === "/") return true; // division, expression régulière, « / / »
  return false;
}

/** Retire les espaces inutiles entre deux jetons (jamais un saut de ligne) ; contrôle jeton à jeton. */
export function resserrerScript(chemin, texte) {
  const { jetons: a } = analyser(chemin, texte);
  let sortie = "";
  let fin = 0;
  let prec = null;
  for (const j of a) {
    const blanc = texte.slice(fin, j.debut);
    const t = texte.slice(j.debut, j.fin);
    sortie += blanc === " " && prec !== null && !espaceUtile(prec.texte, t, prec.kind) ? "" : blanc;
    sortie += t;
    fin = j.fin;
    prec = { texte: t, kind: j.kind };
  }
  sortie += texte.slice(fin);
  verifierMemesJetons(chemin, texte, a, sortie);
  return sortie;
}

const INSTRUCTION_A_POINT_VIRGULE = new Set([
  ts.SyntaxKind.ExpressionStatement, ts.SyntaxKind.VariableStatement, ts.SyntaxKind.ReturnStatement,
  ts.SyntaxKind.BreakStatement, ts.SyntaxKind.ContinueStatement, ts.SyntaxKind.ThrowStatement,
]);

/**
 * ALLÈGEMENT-1 : retire deux ponctuations qui ne changent rien au programme —
 *   · le « ; » qui termine la DERNIÈRE instruction avant un « } » (« return x;} » → « return x} ») : devant une
 *     accolade fermante, le point-virgule est toujours sous-entendu. Seulement pour une instruction-expression,
 *     une déclaration de variables, return, break, continue, throw (jamais l'instruction vide, ni un champ de classe) ;
 *   · la VIRGULE FINALE d'un objet, d'un tableau, d'une liste d'arguments ou de paramètres (« [a,b,] » → « [a,b] »),
 *     sauf si le dernier élément du tableau est un trou (« [a,,] » compte deux cases).
 * Contrôle : les jetons de la sortie sont ceux de l'entrée, moins exactement les jetons retirés ; aucun blanc ne bouge.
 */
export function retirerPonctuationFinale(chemin, texte) {
  const { sf, jetons: a } = analyser(chemin, texte);
  const retraits = new Set(); // position du jeton « ; » ou « , » à retirer
  const apresBlancs = (p) => { while (p < texte.length && /\s/.test(texte[p])) p++; return p; };
  const virguleFinale = (liste) => {
    if (!liste || !liste.hasTrailingComma || liste.length === 0) return;
    const p = apresBlancs(liste[liste.length - 1].end);
    if (texte[p] === ",") retraits.add(p);
  };
  const visiter = (n) => {
    if (estJSDoc(n)) return;
    if (INSTRUCTION_A_POINT_VIRGULE.has(n.kind) && texte[n.end - 1] === ";" && texte[apresBlancs(n.end)] === "}") retraits.add(n.end - 1);
    if (ts.isObjectLiteralExpression(n)) virguleFinale(n.properties);
    else if (ts.isArrayLiteralExpression(n)) { if (n.elements.length > 0 && !ts.isOmittedExpression(n.elements[n.elements.length - 1])) virguleFinale(n.elements); }
    else if (ts.isCallExpression(n) || ts.isNewExpression(n)) virguleFinale(n.arguments);
    else if (ts.isFunctionLike(n)) virguleFinale(n.parameters);
    ts.forEachChild(n, visiter);
  };
  visiter(sf);
  if (retraits.size === 0) return texte;
  // Seul un vrai jeton « ; » ou « , » est retiré (jamais un caractère pris dans une chaîne ou un gabarit).
  const parDebut = new Map(a.map((j) => [j.debut, j]));
  let sortie = "";
  let fin = 0;
  const gardes = [];
  for (const j of a) {
    const retire = retraits.has(j.debut) && j.fin === j.debut + 1 && (j.kind === ts.SyntaxKind.SemicolonToken || j.kind === ts.SyntaxKind.CommaToken);
    sortie += texte.slice(fin, j.debut);
    if (!retire) { sortie += texte.slice(j.debut, j.fin); gardes.push(j); }
    fin = j.fin;
  }
  sortie += texte.slice(fin);
  for (const p of retraits) if (!parDebut.has(p)) throw new ControleEchoue(`${chemin} : ponctuation finale hors jeton (position ${p})`);
  const { jetons: b } = analyser(chemin, sortie);
  if (gardes.length !== b.length) throw new ControleEchoue(`${chemin} : ${gardes.length} jetons attendus sans la ponctuation finale, ${b.length} trouvés`);
  for (let i = 0; i < b.length; i++) {
    if (gardes[i].kind !== b[i].kind || texte.slice(gardes[i].debut, gardes[i].fin) !== sortie.slice(b[i].debut, b[i].fin)) {
      throw new ControleEchoue(`${chemin} : jeton n° ${i} différent après retrait de la ponctuation finale`);
    }
  }
  return sortie;
}

/** ALLÈGEMENT-1 : longueur de ligne au-delà de laquelle le saut de ligne est gardé (lisibilité des traces). */
export const LIGNE_MAX = 1000;
const FIN_SANS_ASI = new Set([
  ts.SyntaxKind.SemicolonToken, ts.SyntaxKind.OpenBraceToken, ts.SyntaxKind.CommaToken,
  ts.SyntaxKind.OpenParenToken, ts.SyntaxKind.OpenBracketToken,
]);
/** Un opérateur qui ATTEND sa suite : aucun point-virgule automatique ne peut le suivre. */
const OPERATEUR_EN_ATTENTE = new Set([
  ts.SyntaxKind.PlusToken, ts.SyntaxKind.ColonToken, ts.SyntaxKind.EqualsToken, ts.SyntaxKind.EqualsGreaterThanToken,
  ts.SyntaxKind.QuestionToken, ts.SyntaxKind.AmpersandAmpersandToken, ts.SyntaxKind.BarBarToken, ts.SyntaxKind.QuestionQuestionToken,
]);
/** Un jeton qui ne peut pas COMMENCER une instruction : il continue forcément ce qui précède. */
const JETON_DE_SUITE = new Set([
  ts.SyntaxKind.CloseBraceToken, ts.SyntaxKind.CloseParenToken, ts.SyntaxKind.CloseBracketToken,
  ts.SyntaxKind.DotToken, ts.SyntaxKind.QuestionDotToken, ts.SyntaxKind.QuestionToken, ts.SyntaxKind.ColonToken,
  ts.SyntaxKind.BarBarToken, ts.SyntaxKind.AmpersandAmpersandToken, ts.SyntaxKind.QuestionQuestionToken,
]);
/** Mots après lesquels un saut de ligne TERMINE l'instruction (productions « restreintes ») : jamais touchés. */
const MOT_RESTREINT = new Set([
  ts.SyntaxKind.ReturnKeyword, ts.SyntaxKind.ThrowKeyword, ts.SyntaxKind.BreakKeyword, ts.SyntaxKind.ContinueKeyword,
  ts.SyntaxKind.YieldKeyword, ts.SyntaxKind.AsyncKeyword,
]);
/** Parents d'un bloc « { … } » qui est une INSTRUCTION complète : rien à terminer après son « } ». */
const PARENT_DE_BLOC_INSTRUCTION = new Set([
  ts.SyntaxKind.Block, ts.SyntaxKind.SourceFile, ts.SyntaxKind.IfStatement, ts.SyntaxKind.ForStatement,
  ts.SyntaxKind.ForOfStatement, ts.SyntaxKind.ForInStatement, ts.SyntaxKind.WhileStatement, ts.SyntaxKind.DoStatement,
  ts.SyntaxKind.TryStatement, ts.SyntaxKind.CatchClause, ts.SyntaxKind.CaseClause, ts.SyntaxKind.DefaultClause,
  ts.SyntaxKind.FunctionDeclaration, ts.SyntaxKind.LabeledStatement,
]);

/**
 * ALLÈGEMENT-1 : retire le saut de ligne qui ne peut pas compter —
 *   · après « ; », « { », « , », « ( », « [ » ;
 *   · après un opérateur qui attend sa suite (« + », « : », « = », « => », « ? », « && », « || », « ?? ») ;
 *   · avant un jeton qui continue forcément ce qui précède (« } », « ) », « ] », « . », « ?. », « ? », « : », « && »,
 *     « || », « ?? ») ;
 *   · après le « } » d'un bloc qui est une instruction complète (corps de fonction déclarée, if, for, while, try…).
 * À ces endroits la grammaire n'insère jamais de point-virgule automatique. Gardés : le saut de ligne après
 * return / throw / break / continue / yield / async, tout saut de ligne dans ou autour d'une déclaration
 * import / export de premier niveau et avant le mot export / import, celui dont le retrait collerait deux jetons,
 * et celui qui ferait dépasser LIGNE_MAX. Contrôle : mêmes jetons, aucun saut de ligne ajouté, aucun retiré ailleurs.
 */
export function joindreLignes(chemin, texte) {
  const { sf, jetons: a } = analyser(chemin, texte);
  const debuts = new Set();
  const fins = new Set();
  const zones = [];
  for (const st of sf.statements) {
    if (ts.isImportDeclaration(st) || ts.isExportDeclaration(st) || ts.isExportAssignment(st) || ts.isImportEqualsDeclaration(st)) {
      zones.push([st.getStart(sf), st.end]);
      fins.add(st.end);
    }
  }
  const dansZone = (p) => zones.some(([x, y]) => p >= x && p < y);
  const finsDeBloc = new Set();
  const visiter = (n) => {
    if (estJSDoc(n)) return;
    if (n.kind === ts.SyntaxKind.Block && n.parent && PARENT_DE_BLOC_INSTRUCTION.has(n.parent.kind)) finsDeBloc.add(n.end);
    ts.forEachChild(n, visiter);
  };
  visiter(sf);
  let sortie = "";
  let fin = 0;
  let prec = null;
  let colonne = 0;
  for (const j of a) {
    const blanc = texte.slice(fin, j.debut);
    const t = texte.slice(j.debut, j.fin);
    const retirable = blanc === "\n" && prec !== null && !MOT_RESTREINT.has(prec.kind)
      && (FIN_SANS_ASI.has(prec.kind) || OPERATEUR_EN_ATTENTE.has(prec.kind) || JETON_DE_SUITE.has(j.kind)
        || (prec.kind === ts.SyntaxKind.CloseBraceToken && finsDeBloc.has(prec.fin)))
      && !espaceUtile(prec.texte, t, prec.kind)
      && j.kind !== ts.SyntaxKind.ImportKeyword && j.kind !== ts.SyntaxKind.ExportKeyword && j.kind !== ts.SyntaxKind.EndOfFileToken
      && !fins.has(prec.fin) && !dansZone(j.debut) && colonne + t.length <= LIGNE_MAX;
    if (retirable) debuts.add(sortie.length);
    else sortie += blanc;
    sortie += t;
    const ajoute = retirable ? t : blanc + t;
    const dernier = ajoute.lastIndexOf("\n");
    colonne = dernier < 0 ? colonne + ajoute.length : ajoute.length - dernier - 1;
    fin = j.fin;
    prec = { kind: j.kind, fin: j.fin, texte: t };
  }
  sortie += texte.slice(fin);
  // Contrôle : mêmes jetons ; un saut de ligne ne disparaît qu'aux endroits retenus, aucun n'apparaît.
  const { jetons: b } = analyser(chemin, sortie);
  if (a.length !== b.length) throw new ControleEchoue(`${chemin} : ${a.length} jetons avant de joindre les lignes, ${b.length} après`);
  let finA = 0, finB = 0;
  for (let i = 0; i < a.length; i++) {
    const ja = a[i], jb = b[i];
    if (ja.kind !== jb.kind || texte.slice(ja.debut, ja.fin) !== sortie.slice(jb.debut, jb.fin)) {
      throw new ControleEchoue(`${chemin} : jeton n° ${i} différent après avoir joint les lignes`);
    }
    const avant = aSautDeLigne(texte.slice(finA, ja.debut)), apres = aSautDeLigne(sortie.slice(finB, jb.debut));
    if (avant !== apres && !(avant && !apres && debuts.has(jb.debut))) {
      throw new ControleEchoue(`${chemin} : saut de ligne perdu ou ajouté avant le jeton n° ${i}`);
    }
    finA = ja.fin; finB = jb.fin;
  }
  return sortie;
}

/** Les chemins que la CLI suivrait dans ce texte (même filtre que taille-fonction.mjs), dans l'ordre. */
export function cheminsSuivis(texte) {
  const sortie = [];
  for (const m of texte.matchAll(new RegExp(MOTIF_IMPORT.source, MOTIF_IMPORT.flags))) {
    const brut = m[1] ?? m[2] ?? m[3];
    if (brut === undefined) continue;
    const c = brut.trim().replaceAll("\\", "/");
    if (!c.slice(c.lastIndexOf("/") + 1).includes(".")) continue;
    if (!c.startsWith("./") && !c.startsWith("../") && !c.startsWith("/") && !/^[A-Za-z]:\//.test(c)) continue;
    sortie.push(c);
  }
  return sortie.join("\n");
}

const DRAPEAUX_SENS = ts.NodeFlags.Let | ts.NodeFlags.Const | ts.NodeFlags.Using | ts.NodeFlags.OptionalChain;

/**
 * Empreinte du JavaScript que TypeScript produit pour ce fichier (transpileModule, ESNext, sans commentaires) :
 * l'arbre syntaxique de la sortie, parenthèses d'expression ignorées (l'arbre porte déjà la priorité),
 * virgules finales ignorées, « export {} » vide ignoré. Deux fichiers de même empreinte s'exécutent pareil.
 */
export function empreinteJs(chemin, texte) {
  const js = ts.transpileModule(texte, {
    fileName: chemin,
    reportDiagnostics: false,
    compilerOptions: { target: ts.ScriptTarget.ESNext, module: ts.ModuleKind.ESNext, removeComments: true },
  }).outputText;
  const sf = ts.createSourceFile("empreinte.mjs", js, ts.ScriptTarget.Latest, false, ts.ScriptKind.JS);
  const sortie = [];
  const visiter = (n) => {
    while (n.kind === ts.SyntaxKind.ParenthesizedExpression) n = n.expression;
    if (ts.isExportDeclaration(n) && !n.moduleSpecifier && n.exportClause && ts.isNamedExports(n.exportClause) && n.exportClause.elements.length === 0) return;
    sortie.push(n.kind, n.flags & DRAPEAUX_SENS);
    if (typeof n.operator === "number") sortie.push(`op${n.operator}`);
    if (typeof n.token === "number") sortie.push(`tk${n.token}`);
    if (typeof n.keywordToken === "number") sortie.push(`kw${n.keywordToken}`);
    if (ts.isIdentifier(n) || ts.isPrivateIdentifier(n)) sortie.push(JSON.stringify(n.text));
    else if (n.kind !== ts.SyntaxKind.SourceFile && typeof n.text === "string") sortie.push(JSON.stringify(n.rawText ?? n.text)); // littéraux
    sortie.push("(");
    ts.forEachChild(n, visiter, (liste) => { sortie.push("["); liste.forEach(visiter); sortie.push("]"); });
    sortie.push(")");
  };
  visiter(sf);
  return sortie.join(" ");
}

/** Bilan de l'allègement, rempli par compacterFichier (manifeste). */
export const nouveauBilan = () => ({ types_effaces: 0, types_gardes: [], types_effaces_hors_constructeurs: [], resserres: 0, ponctuation_finale: 0, lignes_jointes: 0, replis: [] });

/** Transforme un fichier selon son extension (les autres sont recopiés tels quels). */
export function compacterFichier(chemin, contenu, bilan = nouveauBilan()) {
  if (/\.(ts|tsx|mts|js|mjs|jsx)$/.test(chemin)) {
    const source = new TextDecoder().decode(contenu);
    const prudent = compacterScript(chemin, source); // TAILLE-1 seul : c'est aussi le repli
    let texte = source;
    let efface = false;
    if (EFFACEMENT_DISPONIBLE && /\.(ts|mts)$/.test(chemin) && !chemin.endsWith(".d.ts")) {
      try {
        texte = effacerTypes(source);
        efface = true;
      } catch {
        try {
          texte = effacerTypesHorsConstructeurs(chemin, source); // ALLÈGEMENT-1 : paramètre-propriété
          efface = true;
          bilan.types_effaces_hors_constructeurs.push(chemin);
        } catch {
          texte = source;
          bilan.types_gardes.push(chemin); // enum, namespace : types gardés
        }
      }
    }
    let sortie = efface ? compacterScript(chemin, texte) : prudent;
    let resserre = false;
    if (!/\.(tsx|jsx)$/.test(chemin)) {
      const r = resserrerScript(chemin, sortie);
      if (cheminsSuivis(r) === cheminsSuivis(sortie)) { sortie = r; resserre = true; }
    }
    let ponctuation = false;
    if (resserre) {
      // ALLÈGEMENT-1 : « ; » devant « } » et virgules finales (jamais sans le resserrement, jamais en .tsx / .jsx).
      const p = retirerPonctuationFinale(chemin, sortie);
      if (p !== sortie && cheminsSuivis(p) === cheminsSuivis(sortie)) { sortie = p; ponctuation = true; }
    }
    let joint = false;
    if (resserre) {
      // ALLÈGEMENT-1 : sauts de ligne sans portée retirés (jamais sans le resserrement, jamais en .tsx / .jsx).
      const l = joindreLignes(chemin, sortie);
      if (l !== sortie && cheminsSuivis(l) === cheminsSuivis(sortie)) { sortie = l; joint = true; }
    }
    if (sortie !== prudent && empreinteJs(chemin, source) !== empreinteJs(chemin, sortie)) {
      bilan.replis.push(chemin);
      return Buffer.from(prudent, "utf8");
    }
    if (efface) bilan.types_effaces++;
    if (resserre) bilan.resserres++;
    if (ponctuation) bilan.ponctuation_finale++;
    if (joint) bilan.lignes_jointes++;
    return Buffer.from(sortie, "utf8");
  }
  if (chemin.endsWith(".json")) {
    const compact = compacterJson(chemin, new TextDecoder().decode(contenu));
    if (!EST_SCHEMA_JSON.test(chemin)) return Buffer.from(compact, "utf8");
    // Piste 3 : annotations du schéma retirées, puis contrôle (aucun autre mot-clé changé).
    const valeur = JSON.parse(compact);
    const allege = sansAnnotationsSchema(valeur);
    const sortie = JSON.stringify(allege);
    if (!isDeepStrictEqual(JSON.parse(sortie), sansAnnotationsSchema(valeur)) || compterAnnotations(valeur, allege) < 0) {
      throw new ControleEchoue(`${chemin} : schéma différent après retrait des annotations`);
    }
    return Buffer.from(sortie, "utf8");
  }
  return Buffer.from(contenu);
}

// ── ALLÈGEMENT-1 : élagage des déclarations de premier niveau inutilisées ────────────────────────────────

const K = ts.SyntaxKind;
const EST_SCRIPT = /\.(ts|tsx|mts|js|mjs|jsx)$/;
const EST_ELAGABLE = /\.(ts|mts|js|mjs)$/;

/** Une valeur dont l'évaluation ne peut RIEN faire d'autre que la produire (liste fermée ; en cas de doute, non). */
export function valeurSansEffet(n) {
  if (!n) return true;
  switch (n.kind) {
    case K.StringLiteral: case K.NumericLiteral: case K.BigIntLiteral: case K.NoSubstitutionTemplateLiteral:
    case K.TrueKeyword: case K.FalseKeyword: case K.NullKeyword: case K.RegularExpressionLiteral:
    case K.ArrowFunction: case K.FunctionExpression: case K.Identifier:
      return true;
    case K.ParenthesizedExpression: case K.AsExpression: case K.SatisfiesExpression: case K.NonNullExpression:
      return valeurSansEffet(n.expression);
    case K.PrefixUnaryExpression:
      return (n.operator === K.MinusToken || n.operator === K.PlusToken || n.operator === K.ExclamationToken)
        && (n.operand.kind === K.NumericLiteral || n.operand.kind === K.TrueKeyword || n.operand.kind === K.FalseKeyword);
    case K.ArrayLiteralExpression:
      return n.elements.every((e) => e.kind !== K.SpreadElement && e.kind !== K.OmittedExpression && valeurSansEffet(e));
    case K.ObjectLiteralExpression:
      return n.properties.every((p) =>
        (ts.isPropertyAssignment(p) && !ts.isComputedPropertyName(p.name) && valeurSansEffet(p.initializer))
        || ts.isShorthandPropertyAssignment(p)
        || (ts.isMethodDeclaration(p) && !ts.isComputedPropertyName(p.name)));
    case K.NewExpression:
      return ts.isIdentifier(n.expression) && (n.expression.text === "Set" || n.expression.text === "Map")
        && (n.arguments ?? []).length <= 1 && (n.arguments ?? []).every((x) => x.kind === K.ArrayLiteralExpression && valeurSansEffet(x));
    case K.CallExpression:
      return ts.isPropertyAccessExpression(n.expression) && ts.isIdentifier(n.expression.expression)
        && n.expression.expression.text === "Object" && n.expression.name.text === "freeze"
        && n.arguments.length === 1 && valeurSansEffet(n.arguments[0]);
    default:
      return false;
  }
}

const aModificateur = (st, k) => Boolean(st.modifiers?.some((m) => m.kind === k));

/** Les noms liés par une déclaration (identifiant ou motif de déstructuration). */
function nomsLies(nom, sortie = []) {
  if (ts.isIdentifier(nom)) sortie.push(nom.text);
  else for (const e of nom.elements) if (!ts.isOmittedExpression(e)) nomsLies(e.name, sortie);
  return sortie;
}

/** Ce qu'un module exporte : { noms: Set, etoile: bool } (etoile = « export * » : la liste n'est pas fermée). */
function exportsDe(sf) {
  const noms = new Set();
  let etoile = false;
  for (const st of sf.statements) {
    if (ts.isExportDeclaration(st)) {
      if (!st.exportClause) etoile = true;
      else if (ts.isNamespaceExport(st.exportClause)) noms.add(st.exportClause.name.text);
      else for (const e of st.exportClause.elements) noms.add(e.name.text);
    } else if (ts.isExportAssignment(st)) noms.add("default");
    else if (aModificateur(st, K.ExportKeyword)) {
      if (aModificateur(st, K.DefaultKeyword)) noms.add("default");
      else if (ts.isVariableStatement(st)) for (const d of st.declarationList.declarations) for (const n of nomsLies(d.name)) noms.add(n);
      else if (st.name) noms.add(st.name.text);
    }
  }
  return { noms, etoile };
}

/** Compte les identifiants (par texte) de chaque instruction de premier niveau, et du fichier entier. */
function compterNoms(sf) {
  const total = new Map();
  const parInstruction = [];
  for (const st of sf.statements) {
    const m = new Map();
    const visiter = (n) => {
      if (estJSDoc(n)) return;
      if (ts.isIdentifier(n) || ts.isPrivateIdentifier(n)) m.set(n.text, (m.get(n.text) ?? 0) + 1);
      ts.forEachChild(n, visiter);
    };
    visiter(st);
    parInstruction.push(m);
    for (const [k, c] of m) total.set(k, (total.get(k) ?? 0) + c);
  }
  return { total, parInstruction };
}

/** Les imports relatifs d'un module : noms demandés par cible, et cibles prises EN ENTIER (import *, export *, import()). */
function importsDe(cle, sf, marquer, entier) {
  const cible = (spec) => posix.normalize(posix.join(posix.dirname(cle), spec));
  const relatif = (n) => n && ts.isStringLiteralLike(n) && n.text.startsWith(".");
  for (const st of sf.statements) {
    if (ts.isImportDeclaration(st) && relatif(st.moduleSpecifier)) {
      const q = cible(st.moduleSpecifier.text);
      const c = st.importClause;
      if (!c) continue;
      if (c.name) marquer(q, "default", cle);
      if (c.namedBindings) {
        if (ts.isNamespaceImport(c.namedBindings)) entier.add(q);
        else for (const e of c.namedBindings.elements) marquer(q, (e.propertyName ?? e.name).text, cle);
      }
    } else if (ts.isExportDeclaration(st) && relatif(st.moduleSpecifier)) {
      const q = cible(st.moduleSpecifier.text);
      if (!st.exportClause || ts.isNamespaceExport(st.exportClause)) entier.add(q);
      else for (const e of st.exportClause.elements) marquer(q, (e.propertyName ?? e.name).text, cle);
    } else if (ts.isImportEqualsDeclaration(st)) {
      throw new ControleEchoue(`${cle} : « import x = » non pris en charge par l'élagage`);
    }
  }
  const visiter = (n) => {
    if (ts.isCallExpression(n) && n.expression.kind === K.ImportKeyword) {
      const a = n.arguments[0];
      if (relatif(a)) entier.add(cible(a.text));
      else if (!a || !ts.isStringLiteralLike(a)) throw new ControleEchoue(`${cle} : import() dynamique à chemin calculé — élagage impossible`);
    }
    ts.forEachChild(n, visiter);
  };
  visiter(sf);
}

/**
 * ALLÈGEMENT-1 : élague la copie (Map<clé, Buffer>, modifiée en place). `entree` = clé de index.ts (ses exports
 * sont tous gardés). Rend { declarations, imports_reduits, octets, fichiers, noms: { clé: [noms retirés] } }.
 * Lève ControleEchoue si un contrôle échoue : la copie ne doit alors PAS être utilisée.
 */
export function elaguerCopie(fichiers, entree) {
  const textes = new Map();
  for (const [k, b] of fichiers) if (EST_SCRIPT.test(k)) textes.set(k, new TextDecoder().decode(b));
  if (!textes.has(entree)) throw new ControleEchoue(`élagage : entrée absente de la copie (${entree})`);
  const analyserTout = () => new Map([...textes].map(([k, t]) => [k, analyser(k, t).sf]));
  const avant = analyserTout();
  const exportsAvant = new Map([...avant].map(([k, sf]) => [k, exportsDe(sf)]));
  const retires = new Map();
  let declarations = 0, importsReduits = 0, exportsReduits = 0;
  let arbres = avant;
  for (let tour = 0; ; tour++) {
    if (tour > 100) throw new ControleEchoue("élagage : pas de point fixe après 100 tours");
    const demandes = new Map();
    const entier = new Set([entree]);
    const marquer = (q, nom) => { if (!demandes.has(q)) demandes.set(q, new Set()); demandes.get(q).add(nom); };
    for (const [k, sf] of arbres) importsDe(k, sf, marquer, entier);
    let change = false;
    for (const [k, sf] of arbres) {
      if (!EST_ELAGABLE.test(k) || k.endsWith(".d.ts")) continue;
      const texte = textes.get(k);
      const { total, parInstruction } = compterNoms(sf);
      const ailleurs = (nom, i) => (total.get(nom) ?? 0) - (parInstruction[i].get(nom) ?? 0) > 0;
      const coupes = [];
      sf.statements.forEach((st, i) => {
        if (ts.isFunctionDeclaration(st) || ts.isVariableStatement(st)) {
          let noms;
          if (ts.isFunctionDeclaration(st)) {
            if (!st.name || !st.body || aModificateur(st, K.DefaultKeyword)) return;
            noms = [st.name.text];
          } else {
            if (!(st.declarationList.flags & ts.NodeFlags.Const) || (st.declarationList.flags & ts.NodeFlags.Using)) return;
            if (!st.declarationList.declarations.every((d) => ts.isIdentifier(d.name) && d.initializer && valeurSansEffet(d.initializer))) return;
            noms = st.declarationList.declarations.map((d) => d.name.text);
          }
          if (aModificateur(st, K.DeclareKeyword)) return;
          const exporte = aModificateur(st, K.ExportKeyword);
          for (const n of noms) {
            if (ailleurs(n, i)) return; // le nom apparaît ailleurs dans le fichier (usage, homonyme, « export { n } »)
            if (exporte && (entier.has(k) || demandes.get(k)?.has(n))) return; // importé par un autre fichier
          }
          const debutBlanc = st.getFullStart();
          const debut = /^\s*$/.test(texte.slice(debutBlanc, st.getStart(sf))) ? debutBlanc : st.getStart(sf);
          coupes.push([debut, st.end, ""]);
          if (!retires.has(k)) retires.set(k, []);
          retires.get(k).push(...noms);
          declarations++;
        } else if (ts.isImportDeclaration(st) && st.importClause && !st.importClause.isTypeOnly && !st.importClause.name
          && !st.attributes && st.importClause.namedBindings && ts.isNamedImports(st.importClause.namedBindings)) {
          const elements = st.importClause.namedBindings.elements;
          const gardes = elements.filter((e) => e.isTypeOnly || ailleurs(e.name.text, i));
          if (gardes.length === elements.length) return;
          const spec = st.moduleSpecifier.getText(sf);
          coupes.push([st.getStart(sf), st.end,
            gardes.length > 0 ? `import {${gardes.map((e) => e.getText(sf)).join(",")}}from${spec};` : `import ${spec};`]);
          importsReduits++;
        } else if (ts.isExportDeclaration(st) && !st.isTypeOnly && !st.attributes && st.exportClause && ts.isNamedExports(st.exportClause)
          && k !== entree && !entier.has(k)) {
          // « export { a, b } » ou « export { a } from './m.ts' » : un nom qu'aucun autre fichier n'importe n'est plus exporté.
          const elements = st.exportClause.elements;
          const gardes = elements.filter((e) => e.isTypeOnly || demandes.get(k)?.has(e.name.text));
          if (gardes.length === elements.length) return;
          const liste = gardes.map((e) => e.getText(sf)).join(",");
          const spec = st.moduleSpecifier ? st.moduleSpecifier.getText(sf) : null;
          // Sans nom restant, « export … from » devient « import './m.ts' » : le module reste chargé, au même rang.
          coupes.push([st.getStart(sf), st.end,
            spec ? (gardes.length > 0 ? `export {${liste}}from${spec};` : `import ${spec};`) : (gardes.length > 0 ? `export {${liste}};` : "")]);
          exportsReduits++;
        }
      });
      if (coupes.length === 0) continue;
      let t = texte;
      for (const [a, b, r] of coupes.sort((x, y) => y[0] - x[0])) t = t.slice(0, a) + r + t.slice(b);
      textes.set(k, t);
      change = true;
    }
    if (!change) break;
    arbres = analyserTout(); // réanalyse : une erreur de syntaxe arrête tout
  }
  // ── Contrôles ──
  const exportsApres = new Map([...arbres].map(([k, sf]) => [k, exportsDe(sf)]));
  for (const [k, noms] of retires) {
    const { total } = compterNoms(arbres.get(k));
    for (const n of noms) if (total.has(n)) throw new ControleEchoue(`élagage : « ${n} » retiré de ${k} mais encore nommé dans ce fichier`);
  }
  const demandes = [];
  for (const [k, sf] of arbres) importsDe(k, sf, (q, nom) => demandes.push([q, nom, k]), new Set());
  for (const [q, nom, k] of demandes) {
    const ap = exportsApres.get(q), av = exportsAvant.get(q);
    if (!ap) continue; // .json, fichier hors copie : inchangé par l'élagage
    if (ap.etoile || ap.noms.has(nom)) continue;
    if (av.noms.has(nom)) throw new ControleEchoue(`élagage : ${k} importe « ${nom} » que ${q} n'exporte plus`);
  }
  const specs = (sf) => sf.statements.filter((st) => (ts.isImportDeclaration(st) || ts.isExportDeclaration(st)) && st.moduleSpecifier).map((st) => st.moduleSpecifier.text).join("\n");
  let octets = 0, touches = 0;
  for (const [k, t] of textes) {
    if (specs(avant.get(k)) !== specs(arbres.get(k))) throw new ControleEchoue(`élagage : la liste des modules importés par ${k} a changé`);
    const b = Buffer.from(t, "utf8");
    if (b.equals(fichiers.get(k))) continue;
    octets += fichiers.get(k).length - b.length;
    touches++;
    fichiers.set(k, b);
  }
  return { declarations, imports_reduits: importsReduits, exports_reduits: exportsReduits, octets, fichiers: touches, noms: Object.fromEntries([...retires].sort(([x], [y]) => (x < y ? -1 : 1)).map(([k, v]) => [k, [...v].sort()])) };
}

// ── TAILLE-CHAT-2 : fusion des déclarations voisines (étape 8, SEULEMENT avec « --fusion-declarations ») ──────────
/** Nature d'une instruction de déclaration fusionnable : "const" / "let" / "var", ou null (export, declare, using…). */
function natureDeclaration(st) {
  if (!ts.isVariableStatement(st) || (st.modifiers && st.modifiers.length > 0)) return null;
  const f = st.declarationList.flags;
  if (f & ts.NodeFlags.Using) return null; // « using » / « await using » : jamais touchés
  if (f & ts.NodeFlags.Const) return "const";
  if (f & ts.NodeFlags.Let) return "let";
  return "var";
}

/** Pour chaque déclarateur d'une liste (dans l'ordre du texte) : le numéro de sa liste et son début. */
function groupesDeclarateurs(sf) {
  const sortie = [];
  const numeros = new Map(); // liste → numéro, dans l'ordre du texte
  const visiter = (x) => {
    if (estJSDoc(x)) return;
    if (ts.isVariableDeclarationList(x)) numeros.set(x, numeros.size + 1);
    else if (ts.isVariableDeclaration(x) && numeros.has(x.parent)) sortie.push({ groupe: numeros.get(x.parent), debut: x.getStart(sf) });
    ts.forEachChild(x, visiter);
  };
  visiter(sf);
  return sortie;
}

/**
 * TAILLE-CHAT-2 : deux instructions VOISINES de même nature, dans la même liste d'instructions, sont réunies en une :
 * « const a=1;const b=2 » → « const a=1,b=2 » (de même let, var). JavaScript évalue les déclarateurs d'une liste un par
 * un, dans l'ordre, exactement comme des instructions successives (mêmes liaisons, même zone morte temporelle, même nom
 * déduit pour une fonction anonyme) : rien ne change à l'exécution. Jamais touchées : déclarations exportées, « declare »,
 * « using », celles sans « ; » explicite. Un saut de ligne entre les deux est GARDÉ (« ,\n ») : mêmes numéros de ligne,
 * même découpage en lignes pour l'expression de la CLI. Contrôles (sinon ControleEchoue) : réanalyse sans erreur ; jetons
 * de la sortie = jetons de l'entrée où chaque « ; » fusionné devient « , » et le mot-clé suivant disparaît ; mêmes
 * déclarateurs, regroupés exactement comme prévu ; mêmes chemins suivis par la CLI.
 * Rend { texte, fusions, octets }.
 */
export function fusionnerDeclarations(chemin, texte) {
  const { sf, jetons: a } = analyser(chemin, texte);
  const fusions = []; // [début du « ; », début du premier déclarateur suivant]
  const visiter = (n) => {
    if (estJSDoc(n)) return;
    const st = n.statements;
    if (st) {
      for (let i = 1; i < st.length; i++) {
        const na = natureDeclaration(st[i - 1]);
        if (na === null || na !== natureDeclaration(st[i]) || texte[st[i - 1].end - 1] !== ";") continue;
        const debutMot = st[i].getStart(sf);
        if (texte.slice(debutMot, debutMot + na.length) !== na) continue;
        if (!/^\s*$/.test(texte.slice(st[i - 1].end, debutMot))) continue;
        const precedents = st[i - 1].declarationList.declarations;
        fusions.push([st[i - 1].end - 1, st[i].declarationList.declarations[0].getStart(sf), precedents[precedents.length - 1].getStart(sf)]);
      }
    }
    ts.forEachChild(n, visiter);
  };
  visiter(sf);
  if (fusions.length === 0) return { texte, fusions: 0, octets: 0 };
  fusions.sort((x, y) => x[0] - y[0]);
  let sortie = "";
  let fin = 0;
  for (const [pv, decl] of fusions) {
    sortie += texte.slice(fin, pv) + "," + (aSautDeLigne(texte.slice(pv, decl)) ? "\n" : "");
    fin = decl;
  }
  sortie += texte.slice(fin);
  // Contrôle 1 : jetons attendus.
  const pointsVirgules = new Set(fusions.map(([pv]) => pv));
  const attendus = [];
  for (let i = 0; i < a.length; i++) {
    const j = a[i];
    if (pointsVirgules.has(j.debut)) {
      if (j.kind !== ts.SyntaxKind.SemicolonToken) throw new ControleEchoue(`${chemin} : fusion sur un jeton qui n'est pas « ; »`);
      attendus.push({ kind: ts.SyntaxKind.CommaToken, texte: "," });
      i++; // le mot-clé const / let / var qui suit disparaît
      const mot = a[i];
      if (!mot || ![ts.SyntaxKind.ConstKeyword, ts.SyntaxKind.LetKeyword, ts.SyntaxKind.VarKeyword].includes(mot.kind)) {
        throw new ControleEchoue(`${chemin} : fusion non suivie d'un mot-clé de déclaration`);
      }
      continue;
    }
    attendus.push({ kind: j.kind, texte: texte.slice(j.debut, j.fin) });
  }
  const { sf: sf2, jetons: b } = analyser(chemin, sortie);
  if (attendus.length !== b.length) throw new ControleEchoue(`${chemin} : ${attendus.length} jetons attendus après fusion, ${b.length} trouvés`);
  for (let i = 0; i < b.length; i++) {
    if (attendus[i].kind !== b[i].kind || attendus[i].texte !== sortie.slice(b[i].debut, b[i].fin)) {
      throw new ControleEchoue(`${chemin} : jeton n° ${i} différent après fusion des déclarations`);
    }
  }
  // Contrôle 2 : mêmes déclarateurs, regroupés comme prévu (chaque fusion réunit deux groupes voisins, rien d'autre).
  const avant = groupesDeclarateurs(sf);
  const apres = groupesDeclarateurs(sf2);
  if (avant.length !== apres.length) throw new ControleEchoue(`${chemin} : ${avant.length} déclarateurs avant fusion, ${apres.length} après`);
  // Groupes attendus : chaque fusion réunit le groupe du dernier déclarateur de l'instruction précédente et celui du
  // premier déclarateur de l'instruction absorbée (union-find) ; la correspondance avec la sortie doit être une bijection.
  const groupeDe = new Map(avant.map((d) => [d.debut, d.groupe]));
  const parent = new Map();
  const racine = (g) => { while (parent.has(g)) g = parent.get(g); return g; };
  for (const [, absorbe, precedent] of fusions) {
    const ga = groupeDe.get(precedent), gb = groupeDe.get(absorbe);
    if (ga === undefined || gb === undefined) throw new ControleEchoue(`${chemin} : déclarateurs fusionnés introuvables`);
    if (racine(gb) !== racine(ga)) parent.set(racine(gb), racine(ga));
  }
  const versSortie = new Map(), versEntree = new Map();
  for (let i = 0; i < avant.length; i++) {
    const g = racine(avant[i].groupe), h = apres[i].groupe;
    if ((versSortie.has(g) && versSortie.get(g) !== h) || (versEntree.has(h) && versEntree.get(h) !== g)) {
      throw new ControleEchoue(`${chemin} : regroupement inattendu au déclarateur n° ${i}`);
    }
    versSortie.set(g, h); versEntree.set(h, g);
  }
  // Contrôle 3 : la CLI suit les mêmes chemins.
  if (cheminsSuivis(texte) !== cheminsSuivis(sortie)) throw new ControleEchoue(`${chemin} : chemins suivis par la CLI changés par la fusion`);
  return { texte: sortie, fusions: fusions.length, octets: Buffer.byteLength(texte) - Buffer.byteLength(sortie) };
}

const sha256 = (b) => createHash("sha256").update(b).digest("hex");

/**
 * Génère la copie EN MÉMOIRE. Rend { source, copie, fichiers: Map<cheminRelatifDansLaCopie, Buffer>, manifeste }.
 * `copie` = mesure de la CLI sur la copie (en mémoire) : c'est ce qui partira.
 */
export function genererCopie(racineDepot, nomFonction, options = {}) {
  const racine = resolve(racineDepot);
  const source = mesurerFonction(racine, nomFonction, { entree: entreeSource(racine, nomFonction) });
  const prefixe = `${DOSSIER_DEPLOIEMENT}/${nomFonction}`;
  const fichiers = new Map();
  const empreintes = {};
  const bilan = nouveauBilan();
  for (const { chemin } of source.fichiers) {
    const brut = readFileSync(join(racine, chemin));
    empreintes[chemin] = sha256(brut);
    fichiers.set(`${prefixe}/${chemin}`, compacterFichier(chemin, brut, bilan));
  }
  const mesurerCopie = () => {
    const parAbsolu = new Map([...fichiers].map(([k, v]) => [resolve(racine, k), v]));
    return mesurerFonction(racine, nomFonction, {
      entree: resolve(racine, prefixe, "supabase", "functions", nomFonction, "index.ts"),
      lire: (c) => parAbsolu.get(c) ?? null,
    });
  };
  // ALLÈGEMENT-1 : élagage des déclarations inutilisées (options.elagage === false pour s'en passer).
  let elagage = null;
  if (options.elagage !== false) {
    const atteintsAvant = mesurerCopie().fichiers.map((f) => f.chemin).sort().join("\n");
    const garder = new Set(atteintsAvant.split("\n"));
    for (const k of [...fichiers.keys()]) if (!garder.has(k)) fichiers.delete(k); // jamais atteints (types purs) : hors élagage
    elagage = elaguerCopie(fichiers, `${prefixe}/supabase/functions/${nomFonction}/index.ts`);
    if (mesurerCopie().fichiers.map((f) => f.chemin).sort().join("\n") !== atteintsAvant) {
      throw new ControleEchoue("élagage : les fichiers atteints depuis index.ts ont changé");
    }
  }
  // TAILLE-CHAT-1 : noms courts (variables et noms locaux d'import), SEULEMENT sur demande (options.nomsCourts === true).
  let nomsCourts = null;
  if (options.nomsCourts === true) {
    const atteintsAvant = mesurerCopie().fichiers.map((f) => f.chemin).sort().join("\n");
    nomsCourts = { fichiers: 0, renommes: 0, octets: 0, replis: [] };
    for (const [k, b] of fichiers) {
      if (!EST_ELAGABLE.test(k) || k.endsWith(".d.ts")) continue;
      const chemin = k.slice(prefixe.length + 1);
      try {
        const r = raccourcirNoms(chemin, new TextDecoder().decode(b), cheminsSuivis);
        if (r.renommes === 0) continue;
        fichiers.set(k, Buffer.from(r.texte, "utf8"));
        nomsCourts.fichiers++; nomsCourts.renommes += r.renommes; nomsCourts.octets += r.octets;
      } catch (e) {
        nomsCourts.replis.push(`${chemin} (${e.message})`); // contrôle en échec : le fichier garde ses noms
      }
    }
    if (mesurerCopie().fichiers.map((f) => f.chemin).sort().join("\n") !== atteintsAvant) {
      throw new ControleEchoue("noms courts : les fichiers atteints depuis index.ts ont changé");
    }
  }
  // TAILLE-CHAT-2 : fusion des déclarations voisines, SEULEMENT sur demande (options.fusionDeclarations === true).
  let fusion = null;
  if (options.fusionDeclarations === true) {
    const atteintsAvant = mesurerCopie().fichiers.map((f) => f.chemin).sort().join("\n");
    fusion = { fichiers: 0, fusions: 0, octets: 0, replis: [] };
    for (const [k, b] of fichiers) {
      if (!EST_ELAGABLE.test(k) || k.endsWith(".d.ts")) continue;
      const chemin = k.slice(prefixe.length + 1);
      try {
        const r = fusionnerDeclarations(chemin, new TextDecoder().decode(b));
        if (r.fusions === 0) continue;
        fichiers.set(k, Buffer.from(r.texte, "utf8"));
        fusion.fichiers++; fusion.fusions += r.fusions; fusion.octets += r.octets;
      } catch (e) {
        fusion.replis.push(`${chemin} (${e.message})`); // contrôle en échec : le fichier reste tel quel
      }
    }
    if (mesurerCopie().fichiers.map((f) => f.chemin).sort().join("\n") !== atteintsAvant) {
      throw new ControleEchoue("fusion des déclarations : les fichiers atteints depuis index.ts ont changé");
    }
  }
  const copie = mesurerCopie();
  const manquants = copie.avertissements.filter((a) => a.startsWith("failed to read file") && a.includes(`${prefixe}/`));
  // ALLÈGEMENT-CHAT-1 : seuls les fichiers encore atteints depuis la copie partent (les fichiers de types
  // purs ne sont plus importés) ; on n'écrit qu'eux.
  const atteints = new Set(copie.fichiers.map((f) => f.chemin));
  for (const k of [...fichiers.keys()]) if (!atteints.has(k)) fichiers.delete(k);
  const manifeste = {
    fonction: nomFonction,
    genere_par: "scripts/preparer-deploiement.mjs (TAILLE-1 + ALLÈGEMENT-CHAT-1 + ALLÈGEMENT-1)",
    node: process.versions.node,
    typescript: ts.version,
    source_octets: source.total,
    source_fichiers: source.nombre,
    copie_octets: copie.total,
    copie_fichiers: copie.nombre,
    allegement: {
      ...bilan,
      sources_non_envoyees: source.nombre - copie.nombre,
      elagage: elagage ? { declarations: elagage.declarations, imports_reduits: elagage.imports_reduits, exports_reduits: elagage.exports_reduits, octets: elagage.octets, fichiers: elagage.fichiers } : null,
      ...(nomsCourts ? { noms_courts: nomsCourts } : {}),
      ...(fusion ? { fusion_declarations: fusion } : {}),
    },
    sources: empreintes,
    elagues: elagage ? Object.fromEntries(Object.entries(elagage.noms).map(([k, v]) => [k.slice(prefixe.length + 1), v])) : {},
  };
  return { source, copie, fichiers, manifeste, manquants };
}

function principal() {
  const args = process.argv.slice(2);
  const nom = args.find((a, i) => !a.startsWith("--") && args[i - 1] !== "--max") ?? "copilot-chat";
  const iMax = args.indexOf("--max");
  const max = iMax >= 0 ? Number(args[iMax + 1]) : LIMITE_MIMMOZA;
  const racine = resolve(dirname(fileURLToPath(import.meta.url)), "..");
  if (!EFFACEMENT_DISPONIBLE) {
    // Sans l'effaceur, la copie garderait ses types : plus lourde, et différente de celle des autres postes.
    console.error(`ÉCHEC : Node ${process.versions.node} ne sait pas effacer les types (module.stripTypeScriptTypes). Node 22.18+ requis.`);
    process.exit(2);
  }
  let g;
  try {
    g = genererCopie(racine, nom, { elagage: !args.includes("--sans-elagage"), nomsCourts: args.includes("--noms-courts"), fusionDeclarations: args.includes("--fusion-declarations") });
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
      console.error(`Régénérer : node scripts/preparer-deploiement.mjs ${args.filter((a) => a !== "--verifier").join(" ") || nom}`);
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
