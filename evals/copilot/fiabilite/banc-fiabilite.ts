// evals/copilot/fiabilite/banc-fiabilite.ts — BANC-FIABILITE-1 (07/12/2026)
// Lanceur du banc de FIABILITÉ de Mimmo. HORS LIGNE par défaut : aucun appel à Anthropic, Supabase ni Géorisques
// (le réseau est remplacé par des réponses enregistrées, voir fixtures/). Aucun code produit n'est modifié.
//
// Usage (depuis la racine du dépôt ; Node 22.18+) :
//   node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs \
//        --import ./evals/copilot/fiabilite/__outils__/capture-serve.mjs --import ./scripts/crochets-tests.mjs \
//        evals/copilot/fiabilite/banc-fiabilite.ts [--seulement FIA-R01,FIA-P01] [--json <fichier>] [--detail]
//   Autre arbre (ex. une branche dans un worktree) : variable FIABILITE_RACINE=<chemin absolu de l'arbre>.
//   --reel : n'appelle RIEN ; affiche l'estimation de coût du mode réel et la commande ../lancer.mjs à lancer soi-même.
// Code de sortie : 0 si aucun cas ne régresse par rapport à etat-reference.json (vert devenu rouge), 1 sinon.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { CAS, RACINE, type CasFiabilite } from './cas.ts';
import type { Verif } from './criteres-fiabilite.ts';

const ICI = dirname(fileURLToPath(import.meta.url));
export type Verdict = 'vert' | 'rouge' | 'non_testable';
export interface LigneRapport { id: string; categorie: string; profil: string; donnees: string; titre: string; verdict: Verdict; echecs: Verif[]; verifs: number; note?: string; raison?: string; reel?: string; source: string }

export async function executerCas(c: CasFiabilite): Promise<LigneRapport> {
  const base = { id: c.id, categorie: c.categorie, profil: c.profil, donnees: c.donnees, titre: c.titre, reel: c.reel, source: c.source.renvoi };
  try {
    const r = await c.executer();
    if (r.statut === 'non_testable') return { ...base, verdict: 'non_testable', echecs: [], verifs: 0, raison: r.raison };
    const echecs = r.verifs.filter((v) => !v.ok);
    return { ...base, verdict: echecs.length ? 'rouge' : 'vert', echecs, verifs: r.verifs.length, note: r.note };
  } catch (e) {
    return { ...base, verdict: 'rouge', echecs: [{ libelle: 'exception pendant le cas', ok: false, preuve: String((e as Error)?.stack ?? e).split('\n').slice(0, 3).join(' | ') }], verifs: 1 };
  }
}

export async function executerBanc(ids?: string[]): Promise<LigneRapport[]> {
  const out: LigneRapport[] = [];
  for (const c of CAS) if (!ids || ids.includes(c.id)) out.push(await executerCas(c));
  return out;
}

export function lireReference(): Record<string, Verdict> {
  try { return JSON.parse(readFileSync(join(ICI, 'etat-reference.json'), 'utf8')).verdicts ?? {}; } catch { return {}; }
}

/** Régressions : cas vert dans la référence devenu rouge. Améliorations : rouge devenu vert (mettre à jour la référence). */
export function comparer(lignes: LigneRapport[], ref: Record<string, Verdict>) {
  return {
    regressions: lignes.filter((l) => ref[l.id] === 'vert' && l.verdict === 'rouge').map((l) => l.id),
    ameliorations: lignes.filter((l) => ref[l.id] === 'rouge' && l.verdict === 'vert').map((l) => l.id),
    nouveaux: lignes.filter((l) => !(l.id in ref)).map((l) => l.id),
  };
}

const QUESTIONS_REEL = join(ICI, 'questions-fiabilite.json');
// Coût relevé lors des passages réels du 10/11 (../lancer.mjs, RESULTATS.md) : 9 à 56 jetons Mimmoza par question.
const JETONS_PAR_QUESTION = { min: 9, max: 56 };

function estimationReel(): string {
  const q = JSON.parse(readFileSync(QUESTIONS_REEL, 'utf8')) as unknown[];
  const n = q.length;
  return [
    `Mode réel : ${n} questions (questions-fiabilite.json), CHAQUE question est un vrai message à Mimmo.`,
    `Coût estimé : ${n * JETONS_PAR_QUESTION.min} à ${n * JETONS_PAR_QUESTION.max} jetons Mimmoza (9 à 56 par question, relevés le 10/11).`,
    'Rien n’a été envoyé. Pour lancer (compte de TEST uniquement, plafond obligatoire), dans PowerShell :',
    '  $env:MIMMOZA_JETON = "<jeton de session du compte de test>"',
    `  node evals/copilot/lancer.mjs https://<projet>.supabase.co/functions/v1/copilot-chat --questions evals/copilot/fiabilite/questions-fiabilite.json --confirmer --plafond-jetons ${n * 30}`,
    '  Remove-Item Env:MIMMOZA_JETON',
    'À blanc (aucun réseau) sur les réponses de production enregistrées :',
    '  node evals/copilot/lancer.mjs --a-blanc --questions evals/copilot/fiabilite/questions-fiabilite.json --reponses evals/copilot/fiabilite/exemples/production-0207-12.json',
  ].join('\n');
}

function afficher(lignes: LigneRapport[], detail: boolean): string {
  const sym: Record<Verdict, string> = { vert: 'VERT ', rouge: 'ROUGE', non_testable: 'N/T  ' };
  const out: string[] = [`Banc de fiabilité de Mimmo — arbre : ${fileURLToPath(RACINE)}`, ''];
  for (const l of lignes) {
    out.push(`${sym[l.verdict]} ${l.id.padEnd(8)} [${l.categorie}/${l.donnees}] ${l.titre}`);
    for (const e of l.echecs) out.push(`        ✗ ${e.libelle}${e.preuve ? ` — ${e.preuve}` : ''}`);
    if (l.raison) out.push(`        · ${l.raison}`);
    if (detail && l.note) out.push(`        · ${l.note}`);
  }
  const n = (v: Verdict) => lignes.filter((l) => l.verdict === v).length;
  out.push('', `Total : ${lignes.length} cas — ${n('vert')} vert(s), ${n('rouge')} rouge(s), ${n('non_testable')} non testable(s) hors ligne.`);
  const parCat = new Map<string, Record<Verdict, number>>();
  for (const l of lignes) { const c = parCat.get(l.categorie) ?? { vert: 0, rouge: 0, non_testable: 0 }; c[l.verdict]++; parCat.set(l.categorie, c); }
  for (const [k, c] of parCat) out.push(`  ${k.padEnd(15)} vert ${c.vert}  rouge ${c.rouge}  n/t ${c.non_testable}`);
  return out.join('\n');
}

export async function principal(argv: string[]): Promise<number> {
  const a = (nom: string) => { const i = argv.indexOf(nom); return i >= 0 ? argv[i + 1] : undefined; };
  if (argv.includes('--reel')) { console.log(estimationReel()); return 0; }
  const ids = a('--seulement')?.split(',').map((s) => s.trim()).filter(Boolean);
  const lignes = await executerBanc(ids);
  console.log(afficher(lignes, argv.includes('--detail')));
  const ref = lireReference();
  const c = comparer(lignes, ref);
  if (Object.keys(ref).length) {
    console.log(`\nPar rapport à etat-reference.json : ${c.regressions.length} régression(s)${c.regressions.length ? ` (${c.regressions.join(', ')})` : ''}, ${c.ameliorations.length} amélioration(s)${c.ameliorations.length ? ` (${c.ameliorations.join(', ')} — mettre à jour la référence)` : ''}.`);
  }
  const fichier = a('--json') ?? join(ICI, 'resultats', `fiabilite-${new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19)}.json`);
  mkdirSync(dirname(fichier), { recursive: true });
  writeFileSync(fichier, JSON.stringify({ arbre: fileURLToPath(RACINE), lignes, comparaison: c }, null, 2));
  console.log(`Rapport écrit : ${fichier}`);
  return c.regressions.length ? 1 : 0;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  principal(process.argv.slice(2)).then((code) => { process.exitCode = code; }, (e) => { console.error(e); process.exitCode = 2; });
}
