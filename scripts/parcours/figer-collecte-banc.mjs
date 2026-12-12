// scripts/parcours/figer-collecte-banc.mjs — PARCOURS-BANC-8
// =============================================================================
// Fige en fixtures du banc « Parcours complet » ce que collecte-banc.ps1 a téléchargé sur le PC d'Albé (dossier hors git,
// par défaut C:\Users\maigr\Dev\_banc-collecte), DE LA MÊME FAÇON que les fixtures existantes :
//   · DVF (<collecte>\dvf\<insee>-<année>.csv, files.data.gouv.fr/geo-dvf) → scripts/parcours/preparer-fixtures.mjs
//     --dvf … --dvf-seul oui (colonnes lues par le moteur, gzip, lignes et valeurs inchangées), puis `dvf: true` et la
//     source dans parcelles.json / parcelles-elargies.json, et tests/parcours/fixtures/dvf/sources-collecte-banc.json
//     (URL, date, empreinte SHA-256 de chaque fichier d'origine) ;
//   · urbanisme (<collecte>\urba\<idu>\ : collecte réelle de scripts/urbanisme/collecter-reel.mjs, règlement PDF compris)
//     → copie dans un dossier de REJEU (jamais le dossier de collecte), scripts/urbanisme/essai-reel-urba.ts (texte des
//     PDF, synthèse rejouée par le code de la copie), scripts/parcours/preparer-fixtures.mjs --urba … --urba-rejeu … --idu …
//     (synthèse, Géorisques, cadastre), scripts/parcours/preparer-entrees-urba.ts (entrée de la synthèse, PARCOURS-BANC-8),
//     puis la source dans parcelles*.json.
// Rien n'est inventé : une commune sans fichier reste `dvf: false` ; une parcelle dont la collecte est incomplète est
// ignorée et dite ; un règlement PDF absent de la collecte reste « non collecté ». Aucun réseau, aucun modèle, aucune base.
// Le dossier de collecte n'est JAMAIS modifié. Ce script ne lance ni le banc ni git : relancer le banc ensuite, et relever
// les planchers seulement après mesure (commit séparé « À VALIDER PAR ALBÉ »).
//
// Usage (racine d'une copie du dépôt — worktree —, Node 22) :
//   node scripts/parcours/figer-collecte-banc.mjs --collecte C:\Users\maigr\Dev\_banc-collecte [--code "<branche> <commit>"]
//        [--rejeu <dossier>] [--sans-dvf] [--sans-urba] [--essai]   (--essai : dit ce qui serait fait, n'écrit rien)
// =============================================================================
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ICI = dirname(fileURLToPath(import.meta.url));
const RACINE = resolve(ICI, '..', '..');
const FIX = join(RACINE, 'tests', 'parcours', 'fixtures');
const argv = process.argv.slice(2);
const val = (k) => { const i = argv.indexOf(k); return i >= 0 ? argv[i + 1] ?? null : null; };
const a = { collecte: val('--collecte'), code: val('--code'), rejeu: val('--rejeu'), sansDvf: argv.includes('--sans-dvf'), sansUrba: argv.includes('--sans-urba'), essai: argv.includes('--essai') };
if (!a.collecte || !existsSync(a.collecte)) { console.error('Usage : --collecte <dossier de collecte-banc.ps1> [--code "<branche> <commit>"] [--rejeu <dossier>] [--sans-dvf] [--sans-urba] [--essai]'); process.exit(2); }
const COLLECTE = resolve(a.collecte);
/** JSON écrit par PowerShell : UTF-8 avec BOM possible. */
const lireJson = (p) => JSON.parse(readFileSync(p, 'utf8').replace(/^\uFEFF/, ''));
const sha256 = (p) => createHash('sha256').update(readFileSync(p)).digest('hex');
const jour = (iso) => String(iso ?? '').slice(0, 10) || 'date inconnue';
const NODE_TS = ['--experimental-transform-types', '--no-warnings', '--import', './supabase/functions/copilot-chat/__outils__/deno-node.mjs'];
const lancer = (args) => { console.log(`  > node ${args.join(' ')}`); return a.essai ? '' : execFileSync(process.execPath, args, { cwd: RACINE, encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'], maxBuffer: 64 * 1024 * 1024 }); };

// Manifestes de collecte-banc.ps1 (un par lancement, jamais écrasés) : le plus récent d'abord pour chaque fichier.
const manifestes = readdirSync(COLLECTE).filter((f) => /^manifeste-collecte-.*\.json$/.test(f)).sort().reverse().map((f) => ({ f, m: lireJson(join(COLLECTE, f)) }));
const entreeDvf = (nom) => { for (const { m } of manifestes) { const e = (m.dvf ?? []).find((x) => x.fichier === nom && x.sha256); if (e) return e; } return null; };

const JEUX = ['parcelles.json', 'parcelles-elargies.json'];
const jeux = Object.fromEntries(JEUX.map((f) => [f, lireJson(join(FIX, f))]));
const casDe = (pred) => JEUX.flatMap((f) => jeux[f].cas.filter(pred));
const bilan = { dvf: [], dvf_refuses: [], communes_dvf: [], urbanisme: [], urbanisme_ignorees: [] };

// ── 1. DVF ────────────────────────────────────────────────────────────────────
const DVF = join(COLLECTE, 'dvf');
if (!a.sansDvf && existsSync(DVF)) {
  console.log('1. DVF (geo-dvf) → tests/parcours/fixtures/dvf');
  const fichiers = readdirSync(DVF).filter((x) => /^\d{5}-\d{4}\.csv$/.test(x)).sort();
  for (const f of fichiers) {
    const e = entreeDvf(f);
    const h = sha256(join(DVF, f));
    // Empreinte du manifeste ≠ fichier : le fichier a changé depuis le téléchargement → refus (rien n'est figé).
    if (e && e.sha256.toLowerCase() !== h) { bilan.dvf_refuses.push(`${f} : empreinte ${h} ≠ manifeste ${e.sha256}`); continue; }
    bilan.dvf.push({ fichier: f, url: e?.url ?? null, telecharge_le: e?.date ?? null, sha256_origine: h, octets_origine: readFileSync(join(DVF, f)).length, dans_le_manifeste: !!e });
  }
  if (bilan.dvf_refuses.length) { console.error(`DVF REFUSÉ — fichiers modifiés depuis la collecte :\n  ${bilan.dvf_refuses.join('\n  ')}`); process.exit(1); }
  if (bilan.dvf.length) {
    const sortie = lancer(['scripts/parcours/preparer-fixtures.mjs', '--dvf', DVF, '--dvf-seul', 'oui']);
    const figes = a.essai ? [] : (JSON.parse(sortie).dvf ?? []);
    for (const x of bilan.dvf) { const g = figes.find((y) => y.fichier === `dvf/${x.fichier}.gz`); if (g) { x.lignes = g.lignes; x.octets_fixture = g.octets_fixture; } }
    const parCommune = new Map();
    for (const x of bilan.dvf) { const [insee, an] = x.fichier.replace('.csv', '').split('-'); parCommune.set(insee, [...(parCommune.get(insee) ?? []), { an, date: x.telecharge_le }]); }
    for (const [insee, l] of parCommune) {
      const annees = l.map((x) => x.an).sort();
      const dates = [...new Set(l.map((x) => jour(x.date)))].sort();
      for (const c of casDe((c) => c.insee === insee)) {
        // Le jeu de référence n'a pas de champ `dvf` (absent = oui) : seule sa source est mise à jour si ses fichiers sont refigés.
        if ('dvf' in c) c.dvf = true;
        const arr = /^(751(?:0[1-9]|1\d|20)|6938[1-9]|132(?:0[1-9]|1[0-6]))$/.test(insee);
        c.sources.dvf = `geo-dvf ${annees[0]}-${annees[annees.length - 1]} (${annees.length} millésime(s) : ${annees.join(', ')}) de ${arr ? `l'arrondissement ${insee} seulement : les ventes des arrondissements voisins dans le rayon ne sont pas dans le banc` : `la commune ${insee}`} — files.data.gouv.fr/geo-dvf (DGFiP / Etalab), téléchargé le ${dates.join(', ')} par collecte-banc.ps1 ; empreintes SHA-256 : fixtures/dvf/sources-collecte-banc.json`;
      }
      bilan.communes_dvf.push(`${insee} (${annees.join(', ')})`);
    }
    if (!a.essai) {
      const f = join(FIX, 'dvf', 'sources-collecte-banc.json');
      const avant = existsSync(f) ? lireJson(f).fichiers ?? [] : [];
      const tous = [...avant.filter((x) => !bilan.dvf.some((y) => y.fichier === x.fichier)), ...bilan.dvf].sort((x, y) => x.fichier.localeCompare(y.fichier));
      writeFileSync(f, JSON.stringify({ source: 'DVF géolocalisées (DGFiP, mise en forme Etalab — geo-dvf), https://files.data.gouv.fr/geo-dvf/latest/csv/<année>/communes/<département>/<insee>.csv — fichiers téléchargés par collecte-banc.ps1 sur le PC d’Albé, figés par scripts/parcours/figer-collecte-banc.mjs (colonnes lues par le moteur seulement, gzip ; lignes et valeurs inchangées)', fige_le: new Date().toISOString().slice(0, 10), fichiers: tous }, null, 1));
    }
  } else console.log('  aucun fichier <insee>-<année>.csv dans le dossier dvf : rien à figer');
}

// ── 2. Urbanisme ──────────────────────────────────────────────────────────────
const URBA = join(COLLECTE, 'urba');
if (!a.sansUrba && existsSync(URBA)) {
  console.log('2. Urbanisme (collecte réelle) → tests/parcours/fixtures/urbanisme, georisques, cadastre, urbanisme-entree');
  const connus = new Set(casDe(() => true).map((c) => c.idu));
  const idus = [];
  for (const d of readdirSync(URBA, { withFileTypes: true }).filter((x) => x.isDirectory() && existsSync(join(URBA, x.name, 'manifest.json'))).map((x) => x.name).sort()) {
    const m = lireJson(join(URBA, d, 'manifest.json'));
    if (!connus.has(d)) { bilan.urbanisme_ignorees.push(`${d} : parcelle absente des jeux du banc`); continue; }
    if (m.statut !== 'collectee') { bilan.urbanisme_ignorees.push(`${d} : collecte incomplète (${String(m.statut)})`); continue; }
    idus.push({ idu: d, m });
  }
  if (idus.length) {
    const rejeu = resolve(a.rejeu ?? join(tmpdir(), `banc-rejeu-${new Date().toISOString().replace(/[-:T]/g, '').slice(0, 14)}`));
    const liste = idus.map((x) => x.idu).join(',');
    if (!a.essai) { mkdirSync(rejeu, { recursive: true }); for (const { idu } of idus) cpSync(join(URBA, idu), join(rejeu, idu), { recursive: true, errorOnExist: false, force: true }); }
    console.log(`  dossier de rejeu : ${rejeu}`);
    lancer([...NODE_TS, 'scripts/urbanisme/essai-reel-urba.ts', '--dossier', rejeu, '--seulement', liste]);
    lancer(['scripts/parcours/preparer-fixtures.mjs', '--urba', URBA, '--urba-rejeu', rejeu, '--idu', liste, ...(a.code ? ['--code', a.code] : [])]);
    lancer([...NODE_TS, 'scripts/parcours/preparer-entrees-urba.ts', '--dossier', rejeu, '--idu', liste, ...(a.code ? ['--code', a.code] : [])]);
    for (const { idu, m } of idus) {
      const pdf = (m.reponses ?? []).filter((r) => /^reglement/.test(String(r.nom)) && String(r.fichier ?? '').endsWith('.pdf'));
      const lus = pdf.filter((r) => !r.erreur && existsSync(join(URBA, idu, r.fichier)));
      const regl = lus.length ? `règlement PDF collecté (${lus.map((r) => r.fichier).join(', ')}), texte extrait` : `règlement écrit PDF NON collecté${pdf.length ? ` (${pdf.map((r) => `${r.nom} : ${r.erreur ?? 'fichier absent'}`).join(' ; ')})` : ' (aucune pièce « règlement » publiée au Géoportail de l’urbanisme)'}`;
      for (const c of casDe((c) => c.idu === idu)) {
        c.urbanisme = true;
        c.sources.urbanisme = `collecte réelle du ${jour(m.collecte_terminee_le)} (collecte-banc.ps1 → scripts/urbanisme/collecter-reel.mjs, réponses brutes avec empreintes SHA-256 dans le manifeste de la collecte ; ${regl}) rejouée hors ligne le ${new Date().toISOString().slice(0, 10)}${a.code ? ` avec le code de ${a.code}` : ''} ; remplace la collecte WEB partielle du 09/12/2026 quand il y en avait une`;
      }
      bilan.urbanisme.push(`${idu} : ${regl}`);
    }
  } else console.log('  aucune parcelle collectée complète dans le dossier urba : rien à figer');
}

if (!a.essai && (bilan.communes_dvf.length || bilan.urbanisme.length)) for (const f of JEUX) writeFileSync(join(FIX, f), JSON.stringify(jeux[f], null, 1));
console.log(JSON.stringify({ essai: a.essai, ...bilan, dvf: bilan.dvf.length }, null, 1));
console.log(`\nEnsuite : relancer le banc (--jeu reference puis --jeu elargi) et les tests tests/parcours ; vérifier \`git status\` (fixtures seulement) ; les planchers ne se relèvent qu'après mesure, dans un commit « À VALIDER PAR ALBÉ ».`);
