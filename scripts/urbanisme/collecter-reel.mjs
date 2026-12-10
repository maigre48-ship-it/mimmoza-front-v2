#!/usr/bin/env node
// scripts/urbanisme/collecter-reel.mjs
// =============================================================
// URBA-2 — COLLECTE DES RÉPONSES BRUTES des sources publiques d'urbanisme, pour rejouer HORS LIGNE la synthèse
// d'urbanisme (scripts/urbanisme/essai-reel-urba.ts).
//
// Pourquoi : le proxy de la VM et celui du conteneur bloquent le Géoportail de l'urbanisme, l'API Carto et
// Géorisques ; le PC d'Albé y accède. Ce script tourne SUR LE PC, en Node seul (aucun paquet à installer,
// fetch natif de Node ≥ 18), et n'écrit que dans le dossier de sortie.
//
// Sources interrogées (les MÊMES que les fonctions Edge, URL construites de la même façon) :
//   · API Carto cadastre (IGN)       : parcelle par IDU (gpu-parcelle-v1/logique.ts urlsCadastre), au point, voisines ;
//   · API Carto GPU (IGN)            : municipality, document, zone-urba, secteur-cc (au point) ; prescriptions,
//                                      informations, assiettes de SUP (sur le CONTOUR de la parcelle, lot Q3) ;
//   · API du Géoportail de l'urbanisme : historique des documents de la partition (versions, statuts), détails du
//                                      document en vigueur (pièces, procédure), PDF du règlement écrit et des OAP ;
//   · Géorisques (API v1 sans jeton, URBA-3) : argiles, sismicité, radon, cavités, PPR GASPAR (pprn / pprt / pprm à la
//                                      commune et au point + fiches), ICPE, SSP (SIS, CASIAS), risques GASPAR, rapport ;
//   · Géoplateforme IGN (WFS BD TOPO) : tronçons de route autour de la parcelle (façade sur rue, largeur) ;
//                                      URBA-SUITE-1 : bâtiments de la parcelle (`bdtopo-batiments`, même URL que
//                                      plu-reglement-v1 : _shared/extension/bdtopoParcelle.ts, importé tel quel) ;
//   · API tabulaire data.gouv.fr     : Mérimée (monuments historiques), même requête par bande que
//                                      patrimoine-merimee-v1/logique.ts.
// Toutes ces données sont PUBLIQUES. Aucune clé, aucun compte, aucune donnée personnelle.
//
// Sortie : <sortie>\<idu>\manifest.json (url, date, source, statut HTTP, taille, SHA-256 de chaque réponse)
//          <sortie>\<idu>\<nom>.json (corps brut) et <nom>.pdf (pièces écrites).
//
// Usage (PowerShell, depuis le worktree) :
//   node scripts/urbanisme/collecter-reel.mjs                          # les 6 parcelles prévues
//   node scripts/urbanisme/collecter-reel.mjs --seulement ascain-uc,saint-cloud
//   node scripts/urbanisme/collecter-reel.mjs --idu 64065000AP0350 --lon -1.6245 --lat 43.3468 --cle essai
//   node scripts/urbanisme/collecter-reel.mjs --sans-pdf --sortie C:\Users\maigr\Dev\_urba-reel
// URBA-SUITE-1 : la requête `bdtopo-batiments` importe un module TypeScript du site ; avec Node < 22.18, lancer
//   node --experimental-transform-types --no-warnings scripts/urbanisme/collecter-reel.mjs …
// (sinon la réponse est notée « non collectée » dans le manifeste, avec la raison ; le reste de la collecte continue).
// =============================================================

import { createHash } from 'node:crypto';
import { mkdirSync, writeFileSync, existsSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const VERSION_COLLECTE = 'urba-3-collecte-1';
const ICI = dirname(fileURLToPath(import.meta.url));
const SORTIE_DEFAUT = resolve(ICI, '..', '..', '..', '_urba-reel');
const UA = 'mimmoza-collecte-urba/1.0 (+donnees publiques)';
const T_JSON_MS = 60_000;
const T_PDF_MS = 300_000;
const MAX_PDF_OCTETS = 150 * 1024 * 1024;

/**
 * Les 6 parcelles d'essai. IDU et zone VÉRIFIÉS le 02/12/2026 (API Carto cadastre et GPU, au point indiqué).
 * Le point est à l'intérieur de la parcelle (c'est lui qui a servi à trouver l'IDU).
 */
export const PARCELLES = [
  {
    cle: 'ascain-uc', idu: '64065000AP0350', lon: -1.6245, lat: 43.3468,
    cas: 'Ascain (64065) — PLU, zone UC ; PPRI et ABF',
    verifie: "02/12/2026 : zone UC du PLU 64065_PLU_20230204 ; 3 assiettes AC1 (abords : Pont sur la Nivelle, Maison Earle, Église de l'Assomption) ; rapport Géorisques : inondation « Risque Existant » à l'adresse ; aucun PPR cité par GASPAR (à confirmer par la collecte).",
  },
  {
    cle: 'paris-ug', idu: '75111000BL0012', lon: 2.3790, lat: 48.8590,
    cas: 'Grande ville, PLU complexe — Paris 11e (PLU bioclimatique), zone UG',
    verifie: '02/12/2026 : zone UG du PLU 75056_PLU_20260616 ; prescription surfacique « Hauteur plafond » (typepsc 39, valeur NON portée par les attributs).',
  },
  {
    cle: 'lyon-plui', idu: '69383000EM0156', lon: 4.8590, lat: 45.7605,
    cas: 'PLUi intercommunal — Lyon 3e (PLU-H de la Métropole de Lyon), zone UPr1',
    verifie: '02/12/2026 : zone UPr1 du PLUi 200046977_PLUI_20261103 (partition DU_200046977).',
  },
  {
    cle: 'ladapeyre-rnu', idu: '23102000AW0034', lon: 2.05, lat: 46.25,
    cas: 'Commune au RNU — Ladapeyre (23102)',
    verifie: '02/12/2026 : API Carto GPU municipality is_rnu = true ; aucun document au point.',
  },
  {
    cle: 'riguepeu-cc', idu: '323430000D0002', lon: 0.3308, lat: 43.6602,
    cas: 'Carte communale — Riguepeu (32343)',
    verifie: '02/12/2026 : partition DU_32343, document CC 32343_CC_20161219 en vigueur ; un secteur de carte communale couvre le point.',
  },
  {
    cle: 'saint-cloud', idu: '92064000AH0545', lon: 2.2193, lat: 48.8448,
    cas: 'Saint-Cloud (92064) — PLU, zone UA',
    verifie: '02/12/2026 : zone UA, PLU 92064_PLU_20120705 (règlement publié aussi sur saintcloud.fr, champ urlfic).',
    // URBA-3 : le champ urlfic du GPU (http://www.saintcloud.fr/files/site/principal/documents/plu/12_2015/…) répond 404 ;
    // règlement EN VIGUEUR publié par la commune (page https://www.saintcloud.fr/plan-local-durbanisme-plu, vérifiée le
    // 02/12/2026) : « 4. Règlement avril 2024 suite à la MS3 » — postérieur à la version publiée au GPU (2012, modif. n° 1).
    reglement_commune: 'https://www.saintcloud.fr/sites/st-cloud/files/inline-files/4.%20R%C3%A8glement_avril%202024%20suite%20%C3%A0%20la%20MS3_VF.pdf',
  },
];

// ── Arguments ──────────────────────────────────────────────────────────────────
function lireArguments(argv) {
  const a = { sortie: SORTIE_DEFAUT, seulement: null, sansPdf: false, idu: null, lon: null, lat: null, cle: null, liste: null };
  for (let i = 0; i < argv.length; i++) {
    const k = argv[i], v = argv[i + 1];
    if (k === '--sortie') { a.sortie = resolve(v); i++; }
    else if (k === '--seulement') { a.seulement = v.split(',').map((x) => x.trim()).filter(Boolean); i++; }
    else if (k === '--sans-pdf') a.sansPdf = true;
    else if (k === '--idu') { a.idu = v.replace(/\s/g, '').toUpperCase(); i++; }
    else if (k === '--lon') { a.lon = Number(v); i++; }
    else if (k === '--lat') { a.lat = Number(v); i++; }
    else if (k === '--cle') { a.cle = v; i++; }
    else if (k === '--liste') { a.liste = resolve(v); i++; }
    else if (k === '--aide' || k === '-h') { console.log(readFileSync(fileURLToPath(import.meta.url), 'utf8').split('\n').slice(1, 39).join('\n')); process.exit(0); }
  }
  return a;
}

// ── Outils ─────────────────────────────────────────────────────────────────────
const sha256 = (b) => createHash('sha256').update(b).digest('hex');
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
const arr7 = (n) => Math.round(n * 1e7) / 1e7;

/** URBA-3 — GASPAR indexe Paris / Lyon / Marseille sous la commune globale (75056, 69123, 13055). */
export function inseeGlobal(insee) {
  if (/^751(?:0[1-9]|1\d|20)$/.test(insee)) return '75056';
  if (/^6938[1-9]$/.test(insee)) return '69123';
  if (/^132(?:0[1-9]|1[0-6])$/.test(insee)) return '13055';
  return insee;
}

/** Même construction que gpu-parcelle-v1/logique.ts (urlsCadastre). */
export function urlsCadastre(iduBrut) {
  const idu = String(iduBrut ?? '').replace(/\s/g, '').toUpperCase();
  const m = /^(2[AB]\d{3}|\d{5})(\d{3})([0-9A-Z]{2})(\d{4})$/.exec(idu);
  if (!m) return [];
  const [, insee, prefixe, section, numero] = m;
  // URBA-3 : numéro sur 4 caractères (sinon 400) ; Paris / Lyon / Marseille : commune globale + code_arr d'abord.
  const plm = /^(751(?:0[1-9]|1\d|20)|6938[1-9]|132(?:0[1-9]|1[0-6]))$/.test(insee)
    ? { insee: insee.startsWith('75') ? '75056' : insee.startsWith('69') ? '69123' : '13055', arr: insee.slice(2) } : null;
  return [...(plm ? [plm] : []), { insee, arr: null }].map((x) => {
    const u = new URL('https://apicarto.ign.fr/api/cadastre/parcelle');
    u.searchParams.set('code_insee', x.insee);
    if (x.arr) u.searchParams.set('code_arr', x.arr);
    u.searchParams.set('section', section);
    u.searchParams.set('numero', numero);
    if (prefixe !== '000') u.searchParams.set('com_abs', prefixe);
    return u.toString();
  });
}

/** Même construction que gpu-parcelle-v1/logique.ts (urlCouche) et _shared/documents/gpuReglement.ts (urlApiCarto). */
export const urlGpu = (couche, geom) => `https://apicarto.ign.fr/api/gpu/${couche}?geom=${encodeURIComponent(JSON.stringify(geom))}`;

/** Bande de latitude de patrimoine-merimee-v1/logique.ts (bornesBande + urlBande), rayon 500 m. */
const MERIMEE_BASE = 'https://tabular-api.data.gouv.fr/api/resources/3a52af4a-f9da-4dcc-8110-b07774dfb3bc/data/';
const MERIMEE_COLONNES = ['Reference', 'Titre_editorial_de_la_notice', 'Denomination_de_l_edifice', 'Autre_appellation_de_l_edifice', 'Typologie_de_la_protection', 'Date_et_typologie_de_la_protection', 'Adresse_forme_editoriale', 'Commune_forme_editoriale', 'Format_abrege_du_siecle_de_construction', 'coordonnees_au_format_WGS84'];
export function urlMerimeeBande(lat, rayonM, page) {
  const delta = rayonM / 111_000 + 0.001;
  const a = (lat - delta).toFixed(5), b = (lat + delta).toFixed(5);
  const [min, max] = a < b ? [a, b] : [b, a];
  const qs = new URLSearchParams({ coordonnees_au_format_WGS84__greater: min, coordonnees_au_format_WGS84__less: max, page: String(page), page_size: '50', columns: MERIMEE_COLONNES.join(',') });
  return `${MERIMEE_BASE}?${qs.toString()}`;
}

function geometrieArrondie(g) {
  if (!g) return null;
  const anneau = (a) => a.map((p) => [arr7(p[0]), arr7(p[1])]);
  if (g.type === 'Polygon') return { type: 'Polygon', coordinates: g.coordinates.map(anneau) };
  if (g.type === 'MultiPolygon') return { type: 'MultiPolygon', coordinates: g.coordinates.map((p) => p.map(anneau)) };
  return null;
}

function bbox(g, margeM) {
  const pts = g.type === 'Polygon' ? g.coordinates.flat() : g.coordinates.flat(2);
  let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const [x, y] of pts) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
  const dy = margeM / 110_574, dx = margeM / (111_320 * Math.cos(((y0 + y1) / 2) * Math.PI / 180));
  return [x0 - dx, y0 - dy, x1 + dx, y1 + dy];
}

const polygoneBbox = ([x0, y0, x1, y1]) => ({ type: 'Polygon', coordinates: [[[x0, y0], [x1, y0], [x1, y1], [x0, y1], [x0, y0]]].map((a) => a.map(([x, y]) => [arr7(x), arr7(y)])) });

function dansPolygone(lon, lat, g) {
  const polys = g.type === 'Polygon' ? [g.coordinates] : g.coordinates;
  return polys.some((rings) => {
    let dedans = false;
    const r = rings[0];
    for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
      const [xi, yi] = r[i], [xj, yj] = r[j];
      if ((yi > lat) !== (yj > lat) && lon < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) dedans = !dedans;
    }
    return dedans;
  });
}

function centroide(g) {
  const r = (g.type === 'Polygon' ? g.coordinates : g.coordinates[0])[0];
  let sx = 0, sy = 0;
  for (const [x, y] of r.slice(0, -1)) { sx += x; sy += y; }
  return { lon: sx / (r.length - 1), lat: sy / (r.length - 1) };
}

// ── Collecteur d'une parcelle ──────────────────────────────────────────────────
class Collecte {
  constructor(dossier, entete) { this.dossier = dossier; this.entete = entete; this.reponses = []; mkdirSync(dossier, { recursive: true }); }

  async obtenir(nom, source, url, { pdf = false, accept = 'application/json' } = {}) {
    const date = new Date().toISOString();
    let statut = null, octets = null, erreur = null, fichier = null, corps = null;
    for (let essai = 1; essai <= 2; essai++) {
      try {
        const r = await fetch(url, { headers: { Accept: pdf ? 'application/pdf,*/*' : accept, 'User-Agent': UA }, signal: AbortSignal.timeout(pdf ? T_PDF_MS : T_JSON_MS), redirect: 'follow' });
        statut = r.status;
        const annonce = Number(r.headers.get('content-length'));
        if (pdf && Number.isFinite(annonce) && annonce > MAX_PDF_OCTETS) { erreur = `trop volumineux (${Math.round(annonce / 1048576)} Mo annoncés)`; break; }
        const b = Buffer.from(await r.arrayBuffer());
        octets = b.length;
        if (pdf) {
          if (!r.ok) { erreur = `HTTP ${r.status}`; break; }
          if (b.subarray(0, 5).toString('latin1') !== '%PDF-') { erreur = 'la réponse n’est pas un PDF'; fichier = `${nom}.bin`; writeFileSync(join(this.dossier, fichier), b); break; }
          fichier = `${nom}.pdf`;
          writeFileSync(join(this.dossier, fichier), b);
        } else {
          const texte = b.toString('utf8');
          try { corps = JSON.parse(texte); } catch { corps = null; }
          fichier = `${nom}.json`;
          writeFileSync(join(this.dossier, fichier), corps !== null ? JSON.stringify(corps, null, 1) : JSON.stringify({ non_json: texte.slice(0, 20_000) }));
          if (!r.ok) erreur = `HTTP ${r.status}`;
        }
        this.reponses.push({ nom, source, url, date, statut_http: statut, fichier, octets, sha256: sha256(b), erreur });
        return { ok: r.ok && !erreur, statut, corps };
      } catch (e) {
        erreur = e instanceof Error ? `${e.name}: ${e.message}` : String(e);
        if (essai === 1) await pause(1500);
      }
    }
    this.reponses.push({ nom, source, url, date, statut_http: statut, fichier, octets, sha256: null, erreur });
    return { ok: false, statut, corps: null };
  }

  ecrireManifeste(extra) {
    const m = { version: VERSION_COLLECTE, ...this.entete, ...extra, collecte_terminee_le: new Date().toISOString(), node: process.version, reponses: this.reponses };
    writeFileSync(join(this.dossier, 'manifest.json'), JSON.stringify(m, null, 1));
    return m;
  }
}

const SRC = {
  cadastre: 'API Carto cadastre (IGN)',
  gpu: "Géoportail de l'urbanisme via API Carto (IGN)",
  gpuApi: "API du Géoportail de l'urbanisme",
  georisques: 'Géorisques (BRGM / ministère de la Transition écologique)',
  bdtopo: 'BD TOPO® (IGN, Géoplateforme WFS)',
  merimee: 'Mérimée — Immeubles protégés au titre des MH (ministère de la Culture), API tabulaire data.gouv.fr',
};

/**
 * URBA-SUITE-1 (D-UR-4) — URL WFS des bâtiments BD TOPO de la parcelle : la MÊME que plu-reglement-v1 en production
 * (complements.ts → _shared/extension/bdtopoParcelle.ts : anneauParcelle, contourEnLambert93, urlBatimentsParcelle,
 * Lambert-93, rectangle de la parcelle + 5 m, 200 objets au plus). Le module est importé, pas recopié : aucune dérive.
 */
export async function urlBatimentsBdTopo(geometrie) {
  const m = await import('../../supabase/functions/_shared/extension/bdtopoParcelle.ts');
  const anneau = m.anneauParcelle(geometrie);
  return anneau ? m.urlBatimentsParcelle(m.contourEnLambert93(anneau)) : null;
}

const choisirPieces = (details) => {
  const wm = details && typeof details.writingMaterials === 'object' && details.writingMaterials ? details.writingMaterials : {};
  const entrees = Object.entries(wm).filter(([n, u]) => typeof u === 'string' && /\.pdf$/i.test(n));
  // Mêmes motifs que _shared/documents/gpuReglement.ts (RE_REGLEMENT, RE_PAS_ECRIT) : le choix final est fait au rejeu.
  const RE_REGLEMENT = /r[eè]glement|reglt|_regl/i;
  const RE_PAS_ECRIT = /graphique|zonage|plan[_ -]?de|planche|carte|annexe|oap|orientation|padd|rapport|pr[eé]sentation|justification|[eé]valuation|servitude|notice|d[eé]lib|arr[eê]t[eé]/i;
  const reglement = entrees.filter(([n]) => RE_REGLEMENT.test(n) && !RE_PAS_ECRIT.test(n.replace(RE_REGLEMENT, ''))).slice(0, 6);
  const oap = entrees.filter(([n]) => /orientation|(^|_)oap(_|\d|\.)/i.test(n)).slice(0, 3);
  return { reglement, oap };
};

export async function collecterParcelle(p, opts) {
  const debut = Date.now();
  const dossier = join(opts.sortie, p.idu);
  const c = new Collecte(dossier, { cle: p.cle, idu: p.idu, cas: p.cas ?? null, verifie: p.verifie ?? null, point_demande: { lon: p.lon ?? null, lat: p.lat ?? null }, collecte_commencee_le: new Date().toISOString() });
  console.log(`\n=== ${p.cle} — ${p.idu} → ${dossier}`);

  // 1. Cadastre : la parcelle par son IDU (même URL que les fonctions Edge), puis au point (contrôle).
  let geometrie = null, contenance = null, iduPoint = null;
  for (const [i, u] of urlsCadastre(p.idu).entries()) {
    const r = await c.obtenir(i ? `cadastre-idu-${i}` : 'cadastre-idu', SRC.cadastre, u);
    const f = r.corps?.features?.[0];
    if (f?.geometry) { geometrie = f.geometry; contenance = f.properties?.contenance ?? null; break; }
  }
  if (Number.isFinite(p.lon) && Number.isFinite(p.lat)) {
    const r = await c.obtenir('cadastre-point', SRC.cadastre, `https://apicarto.ign.fr/api/cadastre/parcelle?geom=${encodeURIComponent(JSON.stringify({ type: 'Point', coordinates: [p.lon, p.lat] }))}`);
    iduPoint = r.corps?.features?.[0]?.properties?.idu ?? null;
    if (!geometrie && r.corps?.features?.[0]?.geometry) geometrie = r.corps.features[0].geometry;
  }
  if (!geometrie) { console.log('  ✗ parcelle introuvable au cadastre : collecte arrêtée pour cette parcelle'); return c.ecrireManifeste({ statut: 'parcelle_introuvable' }); }
  let point = Number.isFinite(p.lon) && Number.isFinite(p.lat) && dansPolygone(p.lon, p.lat, geometrie) ? { lon: p.lon, lat: p.lat } : centroide(geometrie);
  if (!dansPolygone(point.lon, point.lat, geometrie)) console.log('  ⚠ le point retenu n’est pas dans le contour (parcelle concave) : vérifier');
  const parcelleGeo = geometrieArrondie(geometrie);
  const pt = { type: 'Point', coordinates: [point.lon, point.lat] };
  console.log(`  parcelle : contenance ${contenance ?? '?'} m² ; point ${point.lon.toFixed(6)}, ${point.lat.toFixed(6)} ; IDU au point : ${iduPoint ?? '?'}${iduPoint && iduPoint !== p.idu ? ' ⚠ DIFFÉRENT' : ''}`);

  // 2. API Carto GPU.
  const muni = await c.obtenir('gpu-municipality', SRC.gpu, urlGpu('municipality', pt));
  const insee = muni.corps?.features?.[0]?.properties?.insee ?? p.idu.slice(0, 5);
  const doc = await c.obtenir('gpu-document', SRC.gpu, urlGpu('document', pt));
  const zone = await c.obtenir('gpu-zone-urba', SRC.gpu, urlGpu('zone-urba', pt));
  await c.obtenir('gpu-zone-urba-parcelle', SRC.gpu, urlGpu('zone-urba', parcelleGeo));
  await c.obtenir('gpu-secteur-cc', SRC.gpu, urlGpu('secteur-cc', pt));
  for (const couche of ['prescription-surf', 'prescription-lin', 'prescription-pct', 'info-surf', 'info-lin', 'info-pct', 'assiette-sup-s', 'assiette-sup-l', 'assiette-sup-p']) {
    await c.obtenir(`gpu-${couche}`, SRC.gpu, urlGpu(couche, parcelleGeo));
  }

  // 3. API du GPU : historique de la partition, détails du document en vigueur, pièces écrites.
  const partition = doc.corps?.features?.[0]?.properties?.partition ?? zone.corps?.features?.[0]?.properties?.partition
    ?? (muni.corps?.features?.[0]?.properties?.is_rnu === false ? `DU_${insee}` : null);
  let details = null;
  if (partition) {
    const hist = await c.obtenir('gpu-documents-partition', SRC.gpuApi, `https://www.geoportail-urbanisme.gouv.fr/api/document?partition=${encodeURIComponent(partition)}`);
    const docs = Array.isArray(hist.corps) ? hist.corps : [];
    const enVigueur = docs.filter((d) => d?.status === 'document.production').sort((a, b) => String(b.uploadDate).localeCompare(String(a.uploadDate)))[0] ?? null;
    const pd = doc.corps?.features?.[0]?.properties ?? {};
    const id = pd.id ?? pd.gpu_doc_id ?? enVigueur?.id ?? null;
    if (id) {
      const d = await c.obtenir('gpu-details', SRC.gpuApi, `https://www.geoportail-urbanisme.gouv.fr/api/document/${id}/details`);
      details = d.corps;
      if (!opts.sansPdf && details) {
        const { reglement, oap } = choisirPieces(details);
        for (const [n, u] of reglement) await c.obtenir(`reglement--${n.replace(/\.pdf$/i, '')}`, SRC.gpuApi, u, { pdf: true });
        for (const [n, u] of oap) await c.obtenir(`oap--${n.replace(/\.pdf$/i, '')}`, SRC.gpuApi, u, { pdf: true });
        if (!reglement.length) console.log('  ⚠ aucune pièce « règlement » repérée dans les pièces écrites publiées');
      }
    }
  }
  const urlfic = zone.corps?.features?.[0]?.properties?.urlfic;
  if (!opts.sansPdf && typeof urlfic === 'string' && /^https?:\/\//.test(urlfic)) await c.obtenir('reglement-urlfic', 'URL du règlement publiée par la collectivité (champ urlfic du GPU)', urlfic, { pdf: true });
  // URBA-3 : règlement publié par la commune (URL vérifiée à la main, voir PARCELLES) — pour comparaison avec le GPU.
  if (!opts.sansPdf && p.reglement_commune) await c.obtenir('reglement-commune', 'Règlement publié par la commune (site officiel)', p.reglement_commune, { pdf: true });

  // 4. Géorisques (mêmes points d'accès que risques-v1/logique.ts et ppr-detail-v1/logique.ts). URBA-3 : /api/v1/ppr,
  //    /sis, /sites_sols_pollues, /infosols → 404 « No endpoint » ; /api/v2/gaspar/ppr → 401 (jeton). Remplacés par
  //    /api/v1/gaspar/pprn|pprt|pprm (commune et point, + fiche détaillée) et /api/v1/ssp (conclusions_sis, casias).
  const latlon = `${point.lon},${point.lat}`;
  const B = 'https://georisques.gouv.fr/api/v1';
  const geo = [
    ['georisques-rga', `https://georisques.gouv.fr/api/v1/rga?latlon=${latlon}`],
    ['georisques-zonage-sismique', `https://georisques.gouv.fr/api/v1/zonage_sismique?latlon=${latlon}`],
    ['georisques-radon', `https://georisques.gouv.fr/api/v1/radon?code_insee=${insee}`],
    ['georisques-cavites', `https://georisques.gouv.fr/api/v1/cavites?latlon=${latlon}&rayon=500`],
    ...['pprn', 'pprt', 'pprm'].flatMap((f) => [
      [`georisques-gaspar-${f}-commune`, `${B}/gaspar/${f}?codeInsee=${encodeURIComponent(inseeGlobal(insee))}&page=0&page_size=50`],
      [`georisques-gaspar-${f}-point`, `${B}/gaspar/${f}?latitude=${point.lat}&longitude=${point.lon}&page=0&page_size=50`],
    ]),
    ['georisques-icpe', `https://georisques.gouv.fr/api/v1/installations_classees?latlon=${latlon}&rayon=500`],
    ['georisques-ssp-sis', `${B}/ssp/conclusions_sis?latlon=${latlon}&rayon=500&page_size=50`],
    ['georisques-ssp-casias', `${B}/ssp/casias?latlon=${latlon}&rayon=500&page_size=50`],
    ['georisques-ssp', `${B}/ssp?latlon=${latlon}&rayon=500&page_size=10`],
    ['georisques-gaspar-risques', `https://georisques.gouv.fr/api/v1/gaspar/risques?code_insee=${encodeURIComponent(insee)}&rayon=1000`],
    ['georisques-rapport', `https://georisques.gouv.fr/api/v1/resultats_rapport_risque?latlon=${latlon}`],
  ];
  const vusPpr = new Map();
  for (const [n, u] of geo) {
    const r = await c.obtenir(n, SRC.georisques, u);
    const f = /^georisques-gaspar-(ppr[ntm])-/.exec(n)?.[1];
    if (f && Array.isArray(r.corps?.content)) for (const it of r.corps.content) if (typeof it?.idGaspar === 'string' && !vusPpr.has(it.idGaspar)) vusPpr.set(it.idGaspar, f);
  }
  // Fiches détaillées (statut, dates d'approbation) : au plus 8, comme ppr-detail-v1.
  for (const [id, f] of [...vusPpr].slice(0, 8)) await c.obtenir(`georisques-gaspar-detail--${id}`, SRC.georisques, `${B}/gaspar/${f}/${encodeURIComponent(id)}`);

  // 5. Voirie (BD TOPO) et parcelles voisines (cadastre) autour de la parcelle : façade sur rue, largeur de voie.
  const [x0, y0, x1, y1] = bbox(geometrie, 40);
  await c.obtenir('bdtopo-troncons', SRC.bdtopo, `https://data.geopf.fr/wfs/ows?service=WFS&version=2.0.0&request=GetFeature&typeNames=BDTOPO_V3:troncon_de_route&bbox=${y0.toFixed(7)},${x0.toFixed(7)},${y1.toFixed(7)},${x1.toFixed(7)},urn:ogc:def:crs:EPSG::4326&outputFormat=application/json&count=200`);
  // URBA-SUITE-1 (D-UR-4) : bâtiments BD TOPO de la parcelle (réponse brute, Lambert-93) pour que le banc mesure le bâti
  // existant (rejeu.ts → complements `batiments_bdtopo` → ruptures.ts alerteTerrainBati, interrupteur COPILOT_URBA_RUPTURES).
  let urlBat = null, raisonBat = null;
  try { urlBat = await urlBatimentsBdTopo(geometrie); } catch (e) { raisonBat = `module bdtopoParcelle.ts non chargé (${e instanceof Error ? e.message : String(e)}) : relancer avec node --experimental-transform-types`; }
  if (urlBat) await c.obtenir('bdtopo-batiments', SRC.bdtopo, urlBat);
  else {
    c.reponses.push({ nom: 'bdtopo-batiments', source: SRC.bdtopo, url: null, date: new Date().toISOString(), statut_http: null, fichier: null, octets: null, sha256: null, erreur: raisonBat ?? 'contour de la parcelle illisible : requête non construite' });
    console.log(`  ⚠ bdtopo-batiments non collectée : ${raisonBat ?? 'contour illisible'}`);
  }
  await c.obtenir('cadastre-voisines', SRC.cadastre, `https://apicarto.ign.fr/api/cadastre/parcelle?geom=${encodeURIComponent(JSON.stringify(polygoneBbox(bbox(geometrie, 40))))}&_limit=500`);

  // 6. Mérimée : monuments dans la bande de ± 500 m (pages de 50, comme patrimoine-merimee-v1).
  for (let page = 1; page <= 30; page++) {
    const r = await c.obtenir(`merimee-bande-p${page}`, SRC.merimee, urlMerimeeBande(point.lat, 500, page));
    const total = r.corps?.meta?.total;
    if (!r.ok || !Array.isArray(r.corps?.data) || r.corps.data.length < 50 || (Number.isFinite(total) && page * 50 >= total)) break;
  }

  const m = c.ecrireManifeste({ statut: 'collectee', point_retenu: point, idu_au_point: iduPoint, contenance_m2: contenance, code_insee: insee, partition, duree_s: Math.round((Date.now() - debut) / 1000) });
  const ko = m.reponses.filter((r) => r.erreur);
  console.log(`  ${m.reponses.length} réponses enregistrées, ${ko.length} en erreur${ko.length ? ' : ' + ko.map((r) => `${r.nom} (${r.erreur})`).join(' ; ') : ''}`);
  return m;
}

async function principal() {
  const opts = lireArguments(process.argv.slice(2));
  let liste = PARCELLES;
  if (opts.liste) liste = JSON.parse(readFileSync(opts.liste, 'utf8'));
  if (opts.idu) liste = [{ cle: opts.cle ?? opts.idu, idu: opts.idu, lon: opts.lon ?? undefined, lat: opts.lat ?? undefined, cas: 'parcelle donnée en argument' }];
  if (opts.seulement) liste = liste.filter((p) => opts.seulement.includes(p.cle) || opts.seulement.includes(p.idu));
  if (!liste.length) { console.error('Aucune parcelle à collecter.'); process.exit(2); }
  mkdirSync(opts.sortie, { recursive: true });
  console.log(`Collecte URBA-2 (${VERSION_COLLECTE}) — ${liste.length} parcelle(s) — sortie : ${opts.sortie}`);
  const bilan = [];
  for (const p of liste) {
    try {
      const m = await collecterParcelle(p, opts);
      bilan.push({ cle: p.cle, idu: p.idu, statut: m.statut, reponses: m.reponses.length, erreurs: m.reponses.filter((r) => r.erreur).length });
    } catch (e) {
      console.error(`  ✗ ${p.cle} : ${e instanceof Error ? e.message : String(e)}`);
      bilan.push({ cle: p.cle, idu: p.idu, statut: 'echec', erreur: String(e) });
    }
  }
  const fichierBilan = join(opts.sortie, 'collecte-bilan.json');
  const precedent = existsSync(fichierBilan) ? JSON.parse(readFileSync(fichierBilan, 'utf8')) : null;
  writeFileSync(fichierBilan, JSON.stringify({ version: VERSION_COLLECTE, le: new Date().toISOString(), bilan, precedent: precedent?.le ?? null }, null, 1));
  console.log('\nBilan :');
  for (const b of bilan) console.log(`  ${b.cle.padEnd(16)} ${b.idu}  ${b.statut}  ${b.reponses ?? 0} réponses, ${b.erreurs ?? '?'} erreur(s)`);
  console.log(`\nTerminé. Dossier : ${opts.sortie}`);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  principal().catch((e) => { console.error(e); process.exit(1); });
}
