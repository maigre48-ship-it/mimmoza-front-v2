// scripts/parcours/preparer-fixtures.mjs — PARCOURS-BANC-1 (lot PC-L)
// =============================================================================
// Fige, dans tests/parcours/fixtures/, les sorties RÉELLES déjà collectées sur le PC d'Albé et utilisées par le banc
// « Parcours complet » (scripts/parcours/banc.ts). Aucun réseau, aucun modèle, aucune base. À relancer seulement pour
// rafraîchir les données (nouvelle collecte) : le banc, lui, ne lit QUE les fixtures.
//
//   · DVF : fichiers geo-dvf (DGFiP / Etalab) déjà téléchargés dans <dvf> (_dvf-reel, 02/12/2026), colonnes lues par le
//     moteur d'étude de marché seulement, compressés (gzip) — lignes et valeurs inchangées ;
//   · urbanisme : synthèse produite par le REJEU hors ligne (scripts/urbanisme/essai-reel-urba.ts) de la collecte du
//     02/12/2026 ; <urba-rejeu> = dossier où le rejeu a écrit <idu>/synthese.json (jamais _urba-reel lui-même) ;
//   · Géorisques : réponses brutes collectées le 02/12/2026 (zonage sismique, radon, argiles, risques GASPAR) + leur
//     entrée du manifeste (URL, date, empreinte) ;
//   · cadastre : réponse API Carto collectée le 02/12/2026 (géométrie retirée : contenance, section, numéro).
//
// Usage : node scripts/parcours/preparer-fixtures.mjs --dvf <dossier _dvf-reel> --urba <dossier _urba-reel>
//                                                     --urba-rejeu <dossier du rejeu> [--code "<branche> <commit>"]
//                                                     [--idu <idu1,idu2…>]
// PARCOURS-BANC-4 : --idu choisit les parcelles de la collecte réelle (par défaut AP0350 et EM0156) ; --dvf devient
//   facultatif (aucun fichier geo-dvf des nouvelles communes sur le PC : M05 non rejouable pour elles) ; --dvf-seul oui :
//   fige seulement les fichiers geo-dvf de <dvf> (aucune synthèse réécrite), pour rendre M05 rejouable après un
//   téléchargement des fichiers des communes du jeu élargi (puis passer `dvf` à true dans parcelles-elargies.json).
// =============================================================================
import { readFileSync, writeFileSync, mkdirSync, readdirSync, existsSync } from 'node:fs';
import { join, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';

const ICI = dirname(fileURLToPath(import.meta.url));
const FIX = resolve(ICI, '..', '..', 'tests', 'parcours', 'fixtures');
const a = Object.fromEntries(process.argv.slice(2).reduce((acc, x, i, t) => (x.startsWith('--') ? [...acc, [x.slice(2), t[i + 1]]] : acc), []));
if (a['dvf-seul'] ? !a.dvf : (!a.urba || !a['urba-rejeu'])) { console.error('Usage : --dvf <dossier> --urba <dossier> --urba-rejeu <dossier> [--code "<branche> <commit>"]'); process.exit(2); }

/** Colonnes geo-dvf lues par _shared/marche/etudeMarche.ts (vérifié : sortie du moteur identique avec et sans les autres). */
export const COLONNES_DVF = ['id_mutation', 'date_mutation', 'numero_disposition', 'nature_mutation', 'valeur_fonciere', 'adresse_numero',
  'adresse_suffixe', 'adresse_nom_voie', 'code_postal', 'code_commune', 'nom_commune', 'id_parcelle', 'lot1_numero', 'lot1_surface_carrez',
  'lot2_numero', 'lot2_surface_carrez', 'lot3_numero', 'lot3_surface_carrez', 'lot4_numero', 'lot4_surface_carrez', 'lot5_numero',
  'lot5_surface_carrez', 'nombre_lots', 'type_local', 'surface_reelle_bati', 'nombre_pieces_principales', 'longitude', 'latitude'];

// Les fichiers geo-dvf n'ont ni guillemets ni virgules dans les champs (contrôlé ici : nombre de champs constant).
function reduireCsv(texte) {
  const l = texte.split(/\r?\n/).filter((x) => x.trim());
  const tete = l[0].split(',');
  const idx = COLONNES_DVF.map((c) => tete.indexOf(c));
  const out = [COLONNES_DVF.join(',')];
  for (const x of l.slice(1)) {
    const v = x.split(',');
    if (v.length !== tete.length) throw new Error(`ligne à ${v.length} champs au lieu de ${tete.length} : ${x.slice(0, 80)}`);
    out.push(idx.map((i) => (i < 0 ? '' : v[i])).join(','));
  }
  return out.join('\n') + '\n';
}

mkdirSync(join(FIX, 'dvf'), { recursive: true });
const dvf = [];
for (const f of (a.dvf ? readdirSync(a.dvf) : []).filter((x) => /^\d{5}-\d{4}\.csv$/.test(x)).sort()) {
  const brut = readFileSync(join(a.dvf, f), 'utf8');
  const gz = gzipSync(Buffer.from(reduireCsv(brut), 'utf8'), { level: 9 });
  writeFileSync(join(FIX, 'dvf', `${f}.gz`), gz);
  dvf.push({ fichier: `dvf/${f}.gz`, lignes: brut.split(/\r?\n/).filter((x) => x.trim()).length - 1, octets_origine: Buffer.byteLength(brut), octets_fixture: gz.length });
}

if (a['dvf-seul']) { console.log(JSON.stringify({ dvf }, null, 1)); process.exit(0); }
const IDU_URBA = a.idu ? String(a.idu).split(',').map((x) => x.trim()).filter(Boolean) : ['64065000AP0350', '69383000EM0156'];
const FICHIERS_GEORISQUES = { zonage_sismique: 'georisques-zonage-sismique.json', radon: 'georisques-radon.json', argiles: 'georisques-rga.json', gaspar_risques: 'georisques-gaspar-risques.json' };
mkdirSync(join(FIX, 'urbanisme'), { recursive: true });
mkdirSync(join(FIX, 'georisques'), { recursive: true });
mkdirSync(join(FIX, 'cadastre'), { recursive: true });
const urba = [];
for (const idu of IDU_URBA) {
  const rep = join(a.urba, idu);
  const manifeste = JSON.parse(readFileSync(join(rep, 'manifest.json'), 'utf8'));
  const entree = (fichier) => (manifeste.reponses ?? []).find((r) => r.fichier === fichier) ?? null;
  const s = JSON.parse(readFileSync(join(a['urba-rejeu'], idu, 'synthese.json'), 'utf8'));
  writeFileSync(join(FIX, 'urbanisme', `${idu}.json`), JSON.stringify({
    idu, source: 'REJEU hors ligne (scripts/urbanisme/essai-reel-urba.ts) de la collecte réelle GPU / règlement / Géorisques / Mérimée',
    collecte_le: manifeste.collecte_terminee_le ?? null, rejoue_avec: a.code ?? null, rejoue_le: new Date().toISOString().slice(0, 10),
    synthese: s.synthese, ecarts_au_chemin_du_chat: s.ecarts_au_chemin_du_chat ?? [],
  }, null, 1));
  const geo = {};
  for (const [cle, f] of Object.entries(FICHIERS_GEORISQUES)) {
    const e = entree(f);
    geo[cle] = existsSync(join(rep, f)) ? { url: e?.url ?? null, date: e?.date ?? null, sha256: e?.sha256 ?? null, reponse: JSON.parse(readFileSync(join(rep, f), 'utf8')) } : null;
  }
  writeFileSync(join(FIX, 'georisques', `${idu}.json`), JSON.stringify({ idu, source: 'API Géorisques (BRGM / MTE), réponses brutes collectées', collecte_le: manifeste.collecte_terminee_le ?? null, reponses: geo }, null, 1));
  for (const f of ['cadastre-idu.json', 'cadastre-point.json']) {
    if (!existsSync(join(rep, f))) continue;
    const c = JSON.parse(readFileSync(join(rep, f), 'utf8'));
    const props = (c.features ?? []).map((x) => x.properties).filter((p) => p && (p.idu === idu || `${p.code_insee ?? ''}${p.com_abs ?? '000'}${p.section ?? ''}${p.numero ?? ''}` === idu));
    if (!props.length) continue;
    const e = entree(f);
    writeFileSync(join(FIX, 'cadastre', `${idu}.json`), JSON.stringify({ idu, source: 'API Carto cadastre (IGN), réponse collectée (géométrie retirée)', url: e?.url ?? null, date: e?.date ?? null, sha256_reponse: e?.sha256 ?? null, proprietes: props[0] }, null, 1));
    break;
  }
  urba.push(idu);
}
console.log(JSON.stringify({ dvf, urbanisme: urba }, null, 1));
