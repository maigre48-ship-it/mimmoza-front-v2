// scripts/noms-courts-deploiement.mjs — TAILLE-CHAT-1 (17/12/2026)
// =============================================================================
// NOMS COURTS, dans la COPIE de déploiement seulement (jamais dans les sources), et SEULEMENT sur demande :
//     node scripts/preparer-deploiement.mjs copilot-chat --noms-courts
// Sans ce drapeau, la copie est identique à celle d'avant TAILLE-CHAT-1 (décision d'Albé attendue).
//
// Ce qui est renommé : les VARIABLES et PARAMÈTRES non exportés d'un fichier (const / let / var, paramètres, variables
// de catch, noms pris par déstructuration), y compris au premier niveau du module, et le NOM LOCAL d'un import
// (« import { valeurInterrupteur } » devient « import { valeurInterrupteur as a } » : le module importé et le nom de
// la fonction importée ne changent pas). Chaque variable reçoit un nom NEUF, unique dans le fichier, qui n'apparaît
// nulle part ailleurs dans ce fichier (aucune capture possible) ; les plus utilisées reçoivent les noms les plus courts ;
// un renommage qui ne fait rien gagner n'est pas fait.
// Jamais renommés : fonctions et classes déclarées, tout ce qui est exporté (« export const », « export { x } »,
// « export default x »), « import type », propriétés d'objets (« o.x », « { x: 1 } »), paramètres-propriétés de
// constructeur, étiquettes, globales.
// Le NOM D'UNE FONCTION reste le même : une variable qui reçoit une fonction ou une classe ANONYME (« const f = () => … »,
// « x = function () {} », valeur par défaut « (f = () => …) ») n'est pas renommée, car JavaScript lui donne ce nom
// (f.name, traces d'erreur). Un fichier qui contient « eval » ou « with » n'est pas touché.
// Raccourci écrit en clair : « { x } » devient « { x: a } » (objet et déstructuration), la clé ne change pas.
//
// Contrôle à chaque fichier (sinon le fichier garde ses noms, et c'est noté au manifeste) :
//   · la copie se réanalyse sans erreur de syntaxe ;
//   · empreinte « à renommage près » identique : même arbre syntaxique, chaque identifiant étant remplacé par sa
//     variable de rattachement (n° d'apparition), résolue par le vérificateur de TypeScript DANS CHACUN des deux
//     textes — une référence qui changerait de variable (capture) ou de nature (variable → fonction, globale) diffère ;
//   · mêmes chemins suivis par la CLI de Supabase (cheminsSuivis).
// Ce qui CHANGE, à dire franchement : le texte d'un message d'erreur JavaScript produit PAR UN BOGUE (« x is not a
// function », « Cannot access 'x' before initialization ») cite le nom court ; et Function.prototype.toString d'une
// fonction rend le texte compacté (c'était déjà le cas depuis TAILLE-1).
// =============================================================================
import ts from "typescript";

const K = ts.SyntaxKind;

/** Mots qu'un nom court ne prend jamais (réservés, contextuels, et mots que la CLI lit dans ses expressions). */
const INTERDITS = new Set(`break case catch class const continue debugger default delete do else enum export extends false finally for function
if import in instanceof new null return super switch this throw true try typeof var void while with yield let static implements interface package
private protected public await async of get set from as type declare module namespace require undefined NaN Infinity arguments eval
abstract any boolean constructor global is keyof never number object readonly string symbol unique unknown accessor satisfies using out
infer asserts assert override`.split(/\s+/).filter(Boolean));

const PREMIERS = "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ_$";
const SUIVANTS = PREMIERS + "0123456789";

/** Générateur de noms : a, b, …, $, aa, ab, … (en sautant les interdits et les noms déjà présents). */
function* nomsCandidats(reserves) {
  for (let longueur = 1; ; longueur++) {
    const total = PREMIERS.length * SUIVANTS.length ** (longueur - 1);
    for (let i = 0; i < total; i++) {
      let n = i;
      let s = PREMIERS[n % PREMIERS.length];
      n = Math.floor(n / PREMIERS.length);
      for (let j = 1; j < longueur; j++) { s += SUIVANTS[n % SUIVANTS.length]; n = Math.floor(n / SUIVANTS.length); }
      if (!INTERDITS.has(s) && !reserves.has(s)) yield s;
    }
  }
}

/** Analyse un fichier seul avec le vérificateur de TypeScript (aucune bibliothèque, aucune résolution d'import). */
function programmeSeul(chemin, texte) {
  const nom = "/copie/" + chemin.replace(/^\/+/, "");
  const options = { noLib: true, noResolve: true, allowJs: true, target: ts.ScriptTarget.ESNext, module: ts.ModuleKind.ESNext, types: [], noEmit: true };
  const sf = ts.createSourceFile(nom, texte, ts.ScriptTarget.Latest, true, nom.endsWith(".js") || nom.endsWith(".mjs") ? ts.ScriptKind.JS : ts.ScriptKind.TS);
  const hote = {
    getSourceFile: (f) => (f === nom ? sf : undefined),
    getDefaultLibFileName: () => "lib.d.ts",
    writeFile: () => {},
    getCurrentDirectory: () => "/",
    getDirectories: () => [],
    fileExists: (f) => f === nom,
    readFile: (f) => (f === nom ? texte : undefined),
    getCanonicalFileName: (f) => f,
    useCaseSensitiveFileNames: () => true,
    getNewLine: () => "\n",
  };
  const programme = ts.createProgram({ rootNames: [nom], options, host: hote });
  return { sf, checker: programme.getTypeChecker() };
}

const deroulerParentheses = (n) => { while (n && (n.kind === K.ParenthesizedExpression || n.kind === K.AsExpression || n.kind === K.SatisfiesExpression || n.kind === K.NonNullExpression)) n = n.expression; return n; };
/** Une fonction ou une classe ANONYME : JavaScript la nommera d'après la variable qui la reçoit. */
const anonymeNommable = (n) => {
  const x = deroulerParentheses(n);
  return Boolean(x) && (x.kind === K.ArrowFunction || ((x.kind === K.FunctionExpression || x.kind === K.ClassExpression) && !x.name));
};
const AFFECTATIONS_NOMMANTES = new Set([K.EqualsToken, K.BarBarEqualsToken, K.AmpersandAmpersandEqualsToken, K.QuestionQuestionEqualsToken]);

/** Le symbole de VARIABLE auquel se rattache cet identifiant (ou null : propriété, fonction, import, globale…). */
function symboleDe(checker, id) {
  const p = id.parent;
  let s;
  if (p && ts.isShorthandPropertyAssignment(p) && p.name === id) s = checker.getShorthandAssignmentValueSymbol(p);
  else if (p && ts.isExportSpecifier(p) && !p.parent.parent.moduleSpecifier && (p.propertyName ?? p.name) === id) s = checker.getExportSpecifierLocalTargetSymbol(p);
  else s = checker.getSymbolAtLocation(id);
  return s ?? null;
}
const estVariable = (s) => Boolean(s) && (s.flags & (ts.SymbolFlags.BlockScopedVariable | ts.SymbolFlags.FunctionScopedVariable)) !== 0 && (s.flags & ts.SymbolFlags.Alias) === 0;
/** Nom local d'un import (« import { x } », « import { y as x } », « import X », « import * as X »), hors « import type ». */
const estImportLocal = (s) => Boolean(s) && (s.flags & ts.SymbolFlags.Alias) !== 0 && (s.declarations ?? []).length === 1 && (() => {
  const d = s.declarations[0];
  if (ts.isImportSpecifier(d)) return !d.isTypeOnly && !d.parent.parent.isTypeOnly;
  if (ts.isImportClause(d)) return !d.isTypeOnly;
  if (ts.isNamespaceImport(d)) return !d.parent.isTypeOnly;
  return false;
})();
const estRenommable = (s) => estVariable(s) || estImportLocal(s);

/** Tous les identifiants d'un arbre, dans l'ordre. */
function identifiants(sf) {
  const sortie = [];
  const visiter = (n) => {
    if (n.kind >= K.FirstJSDocNode && n.kind <= K.LastJSDocNode) return;
    if (ts.isIdentifier(n)) sortie.push(n);
    ts.forEachChild(n, visiter);
  };
  visiter(sf);
  return sortie;
}

/** Interdit tout renommage dans ce fichier ? (eval, with) */
function intouchable(sf) {
  let oui = false;
  const visiter = (n) => {
    if (oui) return;
    if (n.kind === K.WithStatement) { oui = true; return; }
    if (ts.isIdentifier(n) && n.text === "eval") { oui = true; return; }
    ts.forEachChild(n, visiter);
  };
  visiter(sf);
  return oui;
}

/**
 * Empreinte « à renommage près » : arbre syntaxique, littéraux en clair, chaque identifiant remplacé par
 * « #k » s'il se rattache à une variable (k = rang d'apparition de la variable), sinon par son texte.
 * Le raccourci « { x } » est noté comme « { x: x } » (clé en clair, valeur rattachée), dans les objets comme dans
 * les déstructurations, pour comparer avec « { x: a } ».
 */
export function empreinteRenommage(chemin, texte) {
  const { sf, checker } = programmeSeul(chemin, texte);
  if (sf.parseDiagnostics.length > 0) throw new Error(`${chemin} : erreur de syntaxe`);
  const rangs = new Map();
  const sortie = [];
  const ident = (id) => {
    const s = symboleDe(checker, id);
    if (estRenommable(s)) {
      if (!rangs.has(s)) rangs.set(s, rangs.size);
      sortie.push(`#${rangs.get(s)}`);
    } else sortie.push(JSON.stringify(id.text));
  };
  const visiter = (n) => {
    if (n.kind >= K.FirstJSDocNode && n.kind <= K.LastJSDocNode) return;
    if (ts.isShorthandPropertyAssignment(n)) {
      sortie.push(K.PropertyAssignment, "(", JSON.stringify(n.name.text));
      ident(n.name);
      if (n.objectAssignmentInitializer) { sortie.push("="); visiter(n.objectAssignmentInitializer); }
      sortie.push(")");
      return;
    }
    if (ts.isBindingElement(n) && !n.propertyName && !n.dotDotDotToken && ts.isObjectBindingPattern(n.parent) && ts.isIdentifier(n.name)) {
      sortie.push(K.BindingElement, "(", JSON.stringify(n.name.text));
      ident(n.name);
      if (n.initializer) { sortie.push("="); visiter(n.initializer); }
      sortie.push(")");
      return;
    }
    if (ts.isBindingElement(n) && n.propertyName && ts.isIdentifier(n.propertyName) && ts.isObjectBindingPattern(n.parent) && ts.isIdentifier(n.name)) {
      sortie.push(K.BindingElement, "(", JSON.stringify(n.propertyName.text));
      ident(n.name);
      if (n.initializer) { sortie.push("="); visiter(n.initializer); }
      sortie.push(")");
      return;
    }
    if (ts.isImportSpecifier(n)) {
      sortie.push(K.ImportSpecifier, "(", n.isTypeOnly ? "type" : "", JSON.stringify((n.propertyName ?? n.name).text));
      ident(n.name);
      sortie.push(")");
      return;
    }
    if (ts.isExportSpecifier(n)) {
      sortie.push(K.ExportSpecifier, "(", n.isTypeOnly ? "type" : "", JSON.stringify(n.name.text));
      if (n.propertyName) ident(n.propertyName); else ident(n.name);
      sortie.push(")");
      return;
    }
    if (ts.isPropertyAssignment(n) && ts.isIdentifier(n.name)) {
      sortie.push(K.PropertyAssignment, "(", JSON.stringify(n.name.text));
      visiter(n.initializer);
      sortie.push(")");
      return;
    }
    if (ts.isIdentifier(n)) { ident(n); return; }
    sortie.push(n.kind);
    if (typeof n.operator === "number") sortie.push(`op${n.operator}`);
    if (typeof n.text === "string" && n.kind !== K.SourceFile) sortie.push(JSON.stringify(n.text));
    sortie.push("(");
    ts.forEachChild(n, visiter, (liste) => { sortie.push("["); liste.forEach(visiter); sortie.push("]"); });
    sortie.push(")");
  };
  visiter(sf);
  return sortie.join(" ");
}

/**
 * Raccourcit les noms de variables d'un fichier. Rend { texte, renommes, octets } ; texte === entrée si rien à faire.
 * Lève si le contrôle échoue (l'appelant garde alors le fichier tel quel).
 */
export function raccourcirNoms(chemin, texte, cheminsSuivis) {
  const { sf, checker } = programmeSeul(chemin, texte);
  if (sf.parseDiagnostics.length > 0 || intouchable(sf)) return { texte, renommes: 0, octets: 0 };
  const ids = identifiants(sf);
  // 1. Variables candidates et leurs références.
  const refs = new Map(); // symbole -> identifiants
  const exclus = new Set();
  for (const id of ids) {
    const s = symboleDe(checker, id);
    if (!estRenommable(s)) continue;
    if (!refs.has(s)) refs.set(s, []);
    refs.get(s).push(id);
    const p = id.parent;
    // références qui interdisent le renommage : « export { x } », « export default x »
    if (ts.isExportSpecifier(p) || ts.isExportAssignment(p)) exclus.add(s);
    if (ts.isBinaryExpression(p) && p.left === id && AFFECTATIONS_NOMMANTES.has(p.operatorToken.kind) && anonymeNommable(p.right)) exclus.add(s);
    if (ts.isShorthandPropertyAssignment(p) && p.objectAssignmentInitializer && anonymeNommable(p.objectAssignmentInitializer)) exclus.add(s);
  }
  for (const [s] of refs) {
    const decls = s.declarations ?? [];
    if (decls.length === 0) { exclus.add(s); continue; }
    for (const d of decls) {
      if (d.getSourceFile() !== sf) { exclus.add(s); break; }
      if (ts.isImportSpecifier(d) || ts.isImportClause(d) || ts.isNamespaceImport(d)) {
        // la déclaration doit être un vrai import de premier niveau
        const imp = ts.isImportSpecifier(d) ? d.parent.parent.parent : ts.isImportClause(d) ? d.parent : d.parent.parent;
        if (!ts.isImportDeclaration(imp) || imp.parent !== sf) { exclus.add(s); break; }
      } else if (ts.isVariableDeclaration(d)) {
        if (!ts.isIdentifier(d.name)) { exclus.add(s); break; }
        if (ts.getCombinedModifierFlags(d) & (ts.ModifierFlags.Export | ts.ModifierFlags.Ambient)) { exclus.add(s); break; }
        if (d.initializer && anonymeNommable(d.initializer)) { exclus.add(s); break; }
      } else if (ts.isParameter(d)) {
        if (ts.getCombinedModifierFlags(d) & ts.ModifierFlags.ParameterPropertyModifier) { exclus.add(s); break; }
        if (d.initializer && anonymeNommable(d.initializer)) { exclus.add(s); break; }
        if (ts.isIdentifier(d.name) && d.name.text === "this") { exclus.add(s); break; }
      } else if (ts.isBindingElement(d)) {
        if (d.initializer && anonymeNommable(d.initializer)) { exclus.add(s); break; }
        // la variable d'un élément lié dans une déclaration exportée (« export const { a } = o »)
        let q = d.parent;
        while (q && !ts.isVariableDeclaration(q) && !ts.isParameter(q)) q = q.parent;
        if (q && ts.isVariableDeclaration(q) && (ts.getCombinedModifierFlags(q) & (ts.ModifierFlags.Export | ts.ModifierFlags.Ambient))) { exclus.add(s); break; }
      } else { exclus.add(s); break; }
    }
  }
  const aRenommer = [...refs].filter(([s, l]) => !exclus.has(s) && l[0].text.length > 1);
  if (aRenommer.length === 0) return { texte, renommes: 0, octets: 0 };
  const renommesIds = new Set(aRenommer.flatMap(([, l]) => l));
  // 2. Noms réservés : tout identifiant qui RESTE dans le fichier (y compris propriétés, globales, fonctions…).
  const reserves = new Set();
  for (const id of ids) if (!renommesIds.has(id)) reserves.add(id.text);
  // 3. Attribution : les plus fréquentes d'abord. Un nom neuf qui ne raccourcit pas n'est pas pris.
  // Gain d'un renommage : (ancien - nouveau) par référence, moins « x as » pour un import sans alias.
  const surcout = (s) => { const d = s.declarations[0]; return ts.isImportSpecifier(d) && !d.propertyName ? d.name.text.length + 4 : 0; };
  aRenommer.sort((a, b) => b[1].length * b[1][0].text.length - a[1].length * a[1][0].text.length || a[1][0].pos - b[1][0].pos);
  let nouveaux;
  for (let tour = 0; ; tour++) {
    // chaque tour réserve au moins un nom de plus : au plus un tour par variable
    if (tour > aRenommer.length + 1) throw new Error(`${chemin} : attribution des noms instable`);
    const gen = nomsCandidats(reserves);
    nouveaux = new Map();
    const gardes = [];
    let prochain = gen.next().value;
    for (const [s, l] of aRenommer) {
      const gain = (l[0].text.length - prochain.length) * l.length - surcout(s);
      if (gain > 0) { nouveaux.set(s, prochain); prochain = gen.next().value; }
      else gardes.push(s);
    }
    // Une variable gardée garde son nom : ce nom ne doit pas avoir été donné à une autre ; sinon on le réserve et on recommence.
    const donnes = new Set(nouveaux.values());
    const conflits = gardes.map((s) => refs.get(s)[0].text).filter((n) => donnes.has(n));
    if (conflits.length === 0) break;
    for (const n of conflits) reserves.add(n);
  }
  if (nouveaux.size === 0) return { texte, renommes: 0, octets: 0 };
  // 4. Réécriture.
  const coupes = [];
  for (const [s, nom] of nouveaux) {
    for (const id of refs.get(s)) {
      const p = id.parent;
      const debut = id.getStart(sf);
      let remplacement = nom;
      if (ts.isShorthandPropertyAssignment(p) && p.name === id) remplacement = `${id.text}:${nom}`;
      else if (ts.isImportSpecifier(p) && p.name === id && !p.propertyName) remplacement = `${id.text} as ${nom}`;
      else if (ts.isBindingElement(p) && p.name === id && !p.propertyName && !p.dotDotDotToken && ts.isObjectBindingPattern(p.parent)) remplacement = `${id.text}:${nom}`;
      coupes.push([debut, id.end, remplacement]);
    }
  }
  coupes.sort((a, b) => b[0] - a[0]);
  let sortie = texte;
  for (const [a, b, r] of coupes) sortie = sortie.slice(0, a) + r + sortie.slice(b);
  // 5. Contrôles.
  const reanalyse = ts.createSourceFile(chemin, sortie, ts.ScriptTarget.Latest, true, sf.scriptKind);
  if (reanalyse.parseDiagnostics.length > 0) throw new Error(`${chemin} : erreur de syntaxe après renommage`);
  if (empreinteRenommage(chemin, texte) !== empreinteRenommage(chemin, sortie)) throw new Error(`${chemin} : empreinte à renommage près différente`);
  if (cheminsSuivis && cheminsSuivis(texte) !== cheminsSuivis(sortie)) throw new Error(`${chemin} : chemins suivis par la CLI différents`);
  return { texte: sortie, renommes: nouveaux.size, octets: Buffer.byteLength(texte) - Buffer.byteLength(sortie) };
}
