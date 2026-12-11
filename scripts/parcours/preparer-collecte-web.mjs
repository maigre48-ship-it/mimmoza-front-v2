// scripts/parcours/preparer-collecte-web.mjs — PARCOURS-BANC-2
// =============================================================================
// Collecte WEB (PARCOURS-BANC-2, 09/12/2026) d'Ascain AI0002 et de Bayonne BC0009 : réponses publiques relevées par
// l'outil de lecture web (WebFetch) avec URL et date, rangées dans tests/parcours/fixtures/collecte-web/<idu>/ au format
// de scripts/urbanisme/collecter-reel.mjs (manifest.json + <nom>.json). Champs TRANSCRITS (pas d'octets bruts, donc pas
// d'empreinte) ; ce qui n'a pas pu être relevé est listé dans le manifeste (`erreur`, `non_collecte`).
//
// Étape 1 (--dossier) : monte un dossier de REJEU hors ligne (jamais _urba-reel lui-même) :
//   · copie des réponses web de chaque parcelle ;
//   · pour AI0002 seulement : ajout des réponses de la collecte réelle du 02/12/2026 de 64065000AP0350 dont l'URL est
//     IDENTIQUE (même commune, même PLU, même document GPU) : historique de la partition, détails du document, règlement
//     écrit et OAP (PDF + texte des pages), radon et risques GASPAR à la commune.
// Puis : scripts/urbanisme/essai-reel-urba.ts --dossier <dossier> --seulement 64065000AI0002,64102000BC0009
// Étape 2 (--figer) : fige la synthèse rejouée et les réponses Géorisques / cadastre dans tests/parcours/fixtures/
//   (urbanisme/, georisques/, cadastre/), au même format que preparer-fixtures.mjs.
//
// Usage :
//   node scripts/parcours/preparer-collecte-web.mjs --dossier <rejeu> --urba <_urba-reel> [--idu <idu1,idu2…>]
//   node scripts/parcours/preparer-collecte-web.mjs --figer <rejeu> [--code "<branche> <commit>"] [--idu <idu1,idu2…>]
// PARCOURS-BANC-4 : --idu choisit les parcelles (par défaut celles de PARCOURS-BANC-2, IDU_WEB) ; collectes web du
//   09/12/2026 ajoutées : Marseille 4e 132048180E0219, Saint-Pierre-des-Corps 37233000BC0187, Castelnau-le-Lez 34057000CM0412.
// Aucun réseau, aucun modèle, aucune base.
// =============================================================================
import { readFileSync, writeFileSync, mkdirSync, readdirSync, existsSync, copyFileSync } from 'node:fs';
import { join, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ICI = dirname(fileURLToPath(import.meta.url));
const FIX = resolve(ICI, '..', '..', 'tests', 'parcours', 'fixtures');
const WEB = join(FIX, 'collecte-web');
const a = Object.fromEntries(process.argv.slice(2).reduce((acc, x, i, t) => (x.startsWith('--') ? [...acc, [x.slice(2), t[i + 1]]] : acc), []));
const lire = (p) => JSON.parse(readFileSync(p, 'utf8'));
export const IDU_WEB = ['64065000AI0002', '64102000BC0009'];
/** PARCOURS-BANC-4 : parcelles traitées (--idu), par défaut celles de PARCOURS-BANC-2. */
const IDUS = a.idu ? String(a.idu).split(',').map((x) => x.trim()).filter(Boolean) : IDU_WEB;
/** Réponses de 64065000AP0350 (collecte réelle du 02/12/2026) dont l'URL est la même pour AI0002. */
const PARTAGEES_ASCAIN = (nom) => ['gpu-documents-partition', 'gpu-details', 'georisques-radon', 'georisques-gaspar-risques'].includes(nom) || /^(reglement|oap)--64065_/.test(nom);

if (a.dossier) {
  if (!a.urba && IDUS.includes('64065000AI0002')) { console.error('--urba <dossier _urba-reel> requis (AI0002)'); process.exit(2); }
  for (const idu of IDUS) {
    const src = join(WEB, idu), dst = join(resolve(a.dossier), idu);
    mkdirSync(dst, { recursive: true });
    const m = lire(join(src, 'manifest.json'));
    for (const f of readdirSync(src)) if (f !== 'manifest.json') copyFileSync(join(src, f), join(dst, f));
    if (idu === '64065000AI0002') {
      const rep = join(resolve(a.urba), '64065000AP0350');
      const mAp = lire(join(rep, 'manifest.json'));
      for (const r of mAp.reponses ?? []) {
        if (!PARTAGEES_ASCAIN(String(r.nom)) || !r.fichier || !existsSync(join(rep, r.fichier))) continue;
        copyFileSync(join(rep, r.fichier), join(dst, r.fichier));
        const cache = String(r.fichier).replace(/\.pdf$/i, '.pages.json');
        if (cache !== r.fichier && existsSync(join(rep, cache))) copyFileSync(join(rep, cache), join(dst, cache));
        m.reponses.push({ ...r, remarque: `repris de la collecte réelle de 64065000AP0350 du ${String(r.date ?? '').slice(0, 10)} (URL identique)` });
      }
    }
    writeFileSync(join(dst, 'manifest.json'), JSON.stringify(m, null, 1));
    console.log(`${idu} : ${m.reponses.length} réponses → ${dst}`);
  }
} else if (a.figer) {
  const FICHIERS_GEORISQUES = { zonage_sismique: 'georisques-zonage-sismique', radon: 'georisques-radon', argiles: 'georisques-rga', gaspar_risques: 'georisques-gaspar-risques' };
  for (const idu of IDUS) {
    const rep = join(resolve(a.figer), idu);
    const m = lire(join(rep, 'manifest.json'));
    const entree = (nom) => (m.reponses ?? []).find((r) => r.nom === nom) ?? null;
    const s = lire(join(rep, 'synthese.json'));
    writeFileSync(join(FIX, 'urbanisme', `${idu}.json`), JSON.stringify({
      idu, source: 'REJEU hors ligne (scripts/urbanisme/essai-reel-urba.ts) de la collecte WEB du 09/12/2026 (tests/parcours/fixtures/collecte-web) — champs transcrits par l’outil de lecture web ; collecte PARTIELLE (voir le manifeste)',
      collecte_le: m.collecte_terminee_le ?? null, rejoue_avec: a.code ?? null, rejoue_le: new Date().toISOString().slice(0, 10),
      synthese: s.synthese, ecarts_au_chemin_du_chat: s.ecarts_au_chemin_du_chat ?? [],
    }, null, 1));
    const geo = {};
    for (const [cle, nom] of Object.entries(FICHIERS_GEORISQUES)) {
      const e = entree(nom);
      geo[cle] = e?.fichier && existsSync(join(rep, e.fichier)) ? { url: e.url, date: e.date, sha256: e.sha256 ?? null, transcrit: !e.sha256, reponse: lire(join(rep, e.fichier)) } : null;
    }
    writeFileSync(join(FIX, 'georisques', `${idu}.json`), JSON.stringify({ idu, source: `API Géorisques (BRGM / MTE) — réponses relevées par l’outil de lecture web le 09/12/2026${idu === '64065000AI0002' ? ' (radon et risques GASPAR d’Ascain : collecte réelle du 02/12/2026, même URL)' : ''}`, collecte_le: m.collecte_terminee_le ?? null, reponses: geo }, null, 1));
    const c = entree('cadastre-idu');
    const props = lire(join(rep, c.fichier)).features[0].properties;
    writeFileSync(join(FIX, 'cadastre', `${idu}.json`), JSON.stringify({ idu, source: 'API Carto cadastre (IGN), réponse relevée par l’outil de lecture web (géométrie retirée ; contour complet dans collecte-web/)', url: c.url, date: c.date, sha256_reponse: null, proprietes: props }, null, 1));
    console.log(`${idu} : figé (urbanisme, georisques, cadastre)`);
  }
} else {
  console.error('Usage : --dossier <rejeu> --urba <_urba-reel>  |  --figer <rejeu> [--code "<branche> <commit>"]');
  process.exit(2);
}
