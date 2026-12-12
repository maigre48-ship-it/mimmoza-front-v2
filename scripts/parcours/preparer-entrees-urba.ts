// scripts/parcours/preparer-entrees-urba.ts — PARCOURS-BANC-8
// =============================================================================
// Fige, dans tests/parcours/fixtures/urbanisme-entree/<idu>.json.gz, l'ENTRÉE de la synthèse d'urbanisme
// (EntreeSynthese : zonage, prescriptions, règlement lu, servitudes, risques, PPR, monuments, parcelle, compléments) telle
// que le rejeu hors ligne (_shared/urbanisme/rejeu.ts → entreeDepuisDossier) la construit depuis les réponses BRUTES
// collectées (scripts/urbanisme/collecter-reel.mjs, ou collecte web de tests/parcours/fixtures/collecte-web montée en
// dossier de rejeu par preparer-collecte-web.mjs --dossier). C'est ce que plu-reglement-v1 passe à construireSynthese.
//
// Pourquoi : les interrupteurs COPILOT_URBA_RUPTURES, COPILOT_URBA_CHIFFRES et COPILOT_URBA_LECTURE_ELARGIE sont lus par
// plu-reglement-v1 AVANT la synthèse (champs urbaRuptures / urbaChiffres / urbaLectureElargie de l'entrée). Les synthèses
// figées du banc (fixtures/urbanisme) ont été rejouées interrupteurs éteints. Avec l'entrée figée, le banc rejoue
// construireSynthese DE LA BRANCHE MESURÉE, interrupteurs allumés, en mode « interrupteurs allumés » (banc.ts).
//
// Le texte des PDF est lu dans les caches <nom>.pages.json écrits par scripts/urbanisme/essai-reel-urba.ts à côté des PDF
// (un PDF sans cache est IGNORÉ et signalé : lancer d'abord essai-reel-urba.ts sur le dossier). Rien n'est écrit dans le
// dossier de collecte. Aucun réseau, aucun modèle, aucune base.
//
// Usage (racine du dépôt, Node 22) :
//   node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs \
//        scripts/parcours/preparer-entrees-urba.ts --dossier <collecte ou rejeu> [--idu <idu1,idu2…>] [--code "<branche> <commit>"]
// =============================================================================
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';
import { entreeDepuisDossier, type DossierCollecte } from '../../supabase/functions/_shared/urbanisme/rejeu.ts';
import { construireSynthese } from '../../supabase/functions/_shared/urbanisme/synthese.ts';

const ICI = dirname(fileURLToPath(import.meta.url));
const FIX = resolve(ICI, '..', '..', 'tests', 'parcours', 'fixtures', 'urbanisme-entree');
const FIX_SYNTHESES = resolve(ICI, '..', '..', 'tests', 'parcours', 'fixtures', 'urbanisme');
const argv = process.argv.slice(2);
const val = (k: string): string | null => { const i = argv.indexOf(k); return i >= 0 ? argv[i + 1] ?? null : null; };
const dossier = val('--dossier');
if (!dossier || !existsSync(dossier)) { console.error('Usage : --dossier <collecte ou rejeu> [--idu <idu1,idu2…>] [--code "<branche> <commit>"]'); process.exit(2); }
const seulement = val('--idu')?.split(',').map((x) => x.trim()).filter(Boolean) ?? null;

/** Comme chargerDossier de essai-reel-urba.ts, mais SANS extraction de PDF : seuls les caches <nom>.pages.json sont lus. */
function charger(rep: string): { d: DossierCollecte; sansCache: string[] } {
  const manifeste = JSON.parse(readFileSync(join(rep, 'manifest.json'), 'utf8')) as Record<string, unknown>;
  const json: Record<string, unknown> = {};
  const pdf: Record<string, string[]> = {};
  const sansCache: string[] = [];
  for (const r of (manifeste.reponses ?? []) as Array<Record<string, unknown>>) {
    const f = typeof r.fichier === 'string' ? join(rep, r.fichier) : null;
    if (!f || !existsSync(f)) continue;
    if (f.endsWith('.json')) json[String(r.nom)] = JSON.parse(readFileSync(f, 'utf8'));
    else if (f.endsWith('.pdf')) {
      const cache = f.replace(/\.pdf$/i, '.pages.json');
      if (existsSync(cache)) pdf[String(r.nom)] = JSON.parse(readFileSync(cache, 'utf8')) as string[];
      else sansCache.push(String(r.fichier));
    }
  }
  return { d: { manifeste, json, pdf }, sansCache };
}

mkdirSync(FIX, { recursive: true });
const bilan: Array<Record<string, unknown>> = [];
for (const idu of readdirSync(dossier, { withFileTypes: true }).filter((x) => x.isDirectory() && existsSync(join(dossier, x.name, 'manifest.json'))).map((x) => x.name).sort()) {
  if (seulement && !seulement.includes(idu)) continue;
  const { d, sansCache } = charger(join(dossier, idu));
  if (d.manifeste.statut !== 'collectee') { console.warn(`${idu} : collecte incomplète (${String(d.manifeste.statut)}) — ignorée`); continue; }
  if (sansCache.length) console.warn(`${idu} : PDF sans cache de texte, IGNORÉS (lancer essai-reel-urba.ts d'abord) : ${sansCache.join(', ')}`);
  const { entree, ecarts } = entreeDepuisDossier(d);
  // Contrôle : la synthèse rejouée SANS interrupteur depuis cette entrée doit redonner la synthèse figée du banc
  // (fixtures/urbanisme/<idu>.json), au champ `chiffres` près (ajouté par URBA-CHIFFRES-1 après le figeage, et retiré de la
  // sortie de l'outil du chat tant que COPILOT_URBA_CHIFFRES est éteint). null : aucune synthèse figée à comparer.
  const figee = existsSync(join(FIX_SYNTHESES, `${idu}.json`)) ? (JSON.parse(readFileSync(join(FIX_SYNTHESES, `${idu}.json`), 'utf8')) as { synthese: Record<string, unknown> }).synthese : null;
  const rejouee = JSON.parse(JSON.stringify(construireSynthese(entree))) as Record<string, unknown>;
  const champsDifferents = figee ? Object.keys({ ...figee, ...rejouee }).filter((k) => k !== 'chiffres' && JSON.stringify(figee[k]) !== JSON.stringify(rejouee[k])) : null;
  if (champsDifferents?.length) console.warn(`${idu} : ATTENTION — la synthèse rejouée sans interrupteur DIFFÈRE de la synthèse figée (champs : ${champsDifferents.join(', ')}) : refiger aussi la synthèse (preparer-fixtures.mjs / preparer-collecte-web.mjs --figer).`);
  const texte = JSON.stringify({
    idu, source: 'ENTRÉE de construireSynthese construite par le rejeu hors ligne (_shared/urbanisme/rejeu.ts, entreeDepuisDossier) depuis la collecte réelle GPU / règlement / Géorisques / Mérimée — aucun interrupteur dans l’entrée figée',
    collecte_le: d.manifeste.collecte_terminee_le ?? null, figee_avec: val('--code'), figee_le: new Date().toISOString().slice(0, 10),
    controle_synthese_figee: champsDifferents === null ? 'aucune synthèse figée à comparer' : champsDifferents.length ? `DIFFÉRENTE (champs : ${champsDifferents.join(', ')})` : 'identique, interrupteurs éteints (au champ « chiffres » près)',
    pdf_sans_cache: sansCache, batiments_bdtopo_collectes: !!(entree.complements && 'batiments_bdtopo' in entree.complements),
    entree, ecarts_au_chemin_du_chat: ecarts,
  });
  const gz = gzipSync(Buffer.from(texte, 'utf8'), { level: 9 });
  writeFileSync(join(FIX, `${idu}.json.gz`), gz);
  bilan.push({ idu, identique_a_la_synthese_figee: champsDifferents === null ? null : champsDifferents.length === 0, octets_json: Buffer.byteLength(texte), octets_fixture: gz.length, pdf_sans_cache: sansCache.length });
}
console.log(JSON.stringify({ urbanisme_entree: bilan }, null, 1));
