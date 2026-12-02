#!/usr/bin/env node
// scripts/dvf/importer-dvf.mjs
// =============================================================================
// DVF-IMPORT-1 — import des ventes geo-dvf (Etalab, Licence Ouverte 2.0) dans public.dvf_mutations.
// =============================================================================
// Node ≥ 22.18 (suppression native des types : le module partagé geoDvf.ts est importé tel quel).
// AUCUN paquet : fetch, zlib (gzip), crypto, readline sont natifs. Aucun client Postgres n'est installé dans le
// dépôt (ni pg, ni postgres) : l'écriture passe par l'API REST de Supabase (PostgREST), par lots.
//
// Modes :
//   node scripts/dvf/importer-dvf.mjs --essai --fichier <chemin.csv|.csv.gz> [--annee 2024] [--sortie x.ndjson]
//   node scripts/dvf/importer-dvf.mjs --essai --departement 64 --annee 2024      (télécharge, n'écrit RIEN en base)
//   node scripts/dvf/importer-dvf.mjs [--annees 2021,2022] [--departements 64,69] [--lot 1000] [--paralleles 4] [--forcer]
//                                     [--sans-dependances]   (écarte les lignes « Dépendance » : −30 à −50 % de volume)
//   node scripts/dvf/importer-dvf.mjs --verifier [--departements 64,69]
//
// Variables d'environnement (JAMAIS écrites dans un fichier du dépôt) :
//   SUPABASE_SERVICE_ROLE_KEY   clé service_role (obligatoire pour l'import et --verifier) ;
//   SUPABASE_URL                URL du projet (sinon VITE_SUPABASE_URL de l'environnement ou de .env.local).
//
// Idempotence et reprise (table public.dvf_imports) :
//   · une ligne de fichier a une clé déterministe : SHA-256(ligne brute [+ rang d'occurrence]) → uuid ;
//   · par (département, millésime) : on lit les clés déjà en base, on n'envoie QUE les nouvelles (insertion
//     « ON CONFLICT DO NOTHING »), puis on supprime les clés en base absentes du fichier (lignes retirées ou
//     corrigées par la DGFiP dans la nouvelle publication) ;
//   · un fichier dont l'empreinte HTTP (ETag, ou Last-Modified + taille) n'a pas changé depuis le dernier import
//     TERMINÉ est sauté sans téléchargement ; un import interrompu est simplement refait (aucun doublon possible).
// =============================================================================

import { createGunzip } from 'node:zlib';
import { createHash } from 'node:crypto';
import { createReadStream, createWriteStream, existsSync, readFileSync } from 'node:fs';
import { createInterface } from 'node:readline';
import { Readable, PassThrough } from 'node:stream';
import { hostname } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import {
  departementsDvf, enregistrementsCsv, hexVersUuid, indexEnTete, mapperEnregistrement,
} from '../../supabase/functions/_shared/dvf/geoDvf.ts';

export const BASE_GEO_DVF = 'https://files.data.gouv.fr/geo-dvf/latest/csv';
const TAILLE_LOT_DEFAUT = 1000;
const PARALLELES_DEFAUT = 4;
const PAGE_CLES = 100000;
const LOT_SUPPRESSION = 5000;

// ── Arguments ────────────────────────────────────────────────────────────────
export function lireArguments(argv) {
  const o = { mode: 'import', annees: null, departements: null, lot: TAILLE_LOT_DEFAUT, paralleles: PARALLELES_DEFAUT,
    forcer: false, fichier: null, sortie: null, annee: null, departement: null, sansDependances: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    const suivant = () => { const v = argv[++i]; if (v == null) throw new Error(`valeur manquante après ${a}`); return v; };
    if (a === '--essai') o.mode = 'essai';
    else if (a === '--verifier') o.mode = 'verifier';
    else if (a === '--forcer') o.forcer = true;
    else if (a === '--sans-dependances') o.sansDependances = true;
    else if (a === '--annees') o.annees = suivant().split(',').map((s) => Number(s.trim())).filter(Boolean);
    else if (a === '--departements') o.departements = suivant().split(',').map((s) => s.trim().toUpperCase()).filter(Boolean);
    else if (a === '--annee') o.annee = Number(suivant());
    else if (a === '--departement') o.departement = suivant().trim().toUpperCase();
    else if (a === '--fichier') o.fichier = suivant();
    else if (a === '--sortie') o.sortie = suivant();
    else if (a === '--lot') o.lot = Math.min(5000, Math.max(50, Number(suivant()) || TAILLE_LOT_DEFAUT));
    else if (a === '--paralleles') o.paralleles = Math.min(8, Math.max(1, Number(suivant()) || PARALLELES_DEFAUT));
    else if (a === '--aide' || a === '--help' || a === '-h') o.mode = 'aide';
    else throw new Error(`argument inconnu : ${a}`);
  }
  return o;
}

// ── Configuration (URL + clé) ────────────────────────────────────────────────
export function lireConfiguration(env = process.env, racine = process.cwd()) {
  let url = env.SUPABASE_URL || env.VITE_SUPABASE_URL || '';
  if (!url) {
    const f = join(racine, '.env.local');
    if (existsSync(f)) {
      const m = readFileSync(f, 'utf8').match(/^\s*VITE_SUPABASE_URL\s*=\s*"?([^"\r\n]+)"?/m);
      if (m) url = m[1].trim();
    }
  }
  const cle = env.SUPABASE_SERVICE_ROLE_KEY || '';
  return { url: url.replace(/\/+$/, ''), cle };
}

// ── Utilitaires ──────────────────────────────────────────────────────────────
const attendre = (ms) => new Promise((r) => setTimeout(r, ms));

/** fetch avec reprises (réseau, 429, 5xx) — 5 essais, attente exponentielle. */
export async function fetchReprises(fetchFn, url, init = {}, essais = 5) {
  let derniere;
  for (let k = 0; k < essais; k++) {
    try {
      const r = await fetchFn(url, init);
      if (r.status === 429 || r.status >= 500) {
        derniere = new Error(`HTTP ${r.status} ${await r.text().catch(() => '')}`.slice(0, 300));
      } else return r;
    } catch (e) { derniere = e; }
    await attendre(Math.min(30000, 1000 * 2 ** k));
  }
  throw derniere;
}

/** Client REST minimal (PostgREST de Supabase) — la clé ne sort jamais de cet objet. */
export function creerClientRest({ url, cle, fetchFn = fetch }) {
  if (!url) throw new Error('SUPABASE_URL introuvable (variable d\'environnement ou VITE_SUPABASE_URL de .env.local)');
  if (!cle) throw new Error('SUPABASE_SERVICE_ROLE_KEY absente de l\'environnement (elle ne doit JAMAIS être écrite dans un fichier)');
  const entetes = (extra = {}) => ({ apikey: cle, Authorization: `Bearer ${cle}`, 'Content-Type': 'application/json', ...extra });
  const verifier = async (r, quoi) => {
    if (!r.ok) throw new Error(`${quoi} : HTTP ${r.status} ${(await r.text().catch(() => '')).slice(0, 400)}`);
    return r;
  };
  return {
    async rpc(nom, args) {
      const r = await verifier(await fetchReprises(fetchFn, `${url}/rest/v1/rpc/${nom}`, { method: 'POST', headers: entetes(), body: JSON.stringify(args) }), `rpc ${nom}`);
      const t = await r.text();
      return t ? JSON.parse(t) : null;
    },
    async select(table, requete) {
      const r = await verifier(await fetchReprises(fetchFn, `${url}/rest/v1/${table}?${requete}`, { headers: entetes() }), `lecture ${table}`);
      return r.json();
    },
    async inserer(table, lignes, { onConflict, ignorer = false, retour = false } = {}) {
      const prefer = [ignorer ? 'resolution=ignore-duplicates' : null, retour ? 'return=representation' : 'return=minimal'].filter(Boolean).join(',');
      const q = onConflict ? `?on_conflict=${onConflict}` : '';
      const r = await verifier(await fetchReprises(fetchFn, `${url}/rest/v1/${table}${q}`, { method: 'POST', headers: entetes({ Prefer: prefer }), body: JSON.stringify(lignes) }), `écriture ${table}`);
      return retour ? r.json() : null;
    },
    async modifier(table, filtre, valeurs) {
      await verifier(await fetchReprises(fetchFn, `${url}/rest/v1/${table}?${filtre}`, { method: 'PATCH', headers: entetes({ Prefer: 'return=minimal' }), body: JSON.stringify(valeurs) }), `mise à jour ${table}`);
    },
  };
}

// ── Découverte des millésimes et départements publiés ────────────────────────
export async function decouvrirAnnees(fetchFn = fetch) {
  try {
    const r = await fetchReprises(fetchFn, `${BASE_GEO_DVF}/`, {}, 3);
    if (r.ok) {
      const annees = [...new Set([...(await r.text()).matchAll(/href="(\d{4})\/?"/g)].map((m) => Number(m[1])))].sort();
      if (annees.length) return annees;
    }
  } catch { /* repli */ }
  const a = new Date().getFullYear() - 1;
  return [a - 4, a - 3, a - 2, a - 1, a];
}
export async function decouvrirDepartements(annee, fetchFn = fetch) {
  try {
    const r = await fetchReprises(fetchFn, `${BASE_GEO_DVF}/${annee}/departements/`, {}, 3);
    if (r.ok) {
      const deps = [...new Set([...(await r.text()).matchAll(/href="([0-9AB]{2,3})\.csv\.gz"/g)].map((m) => m[1]))].sort();
      if (deps.length) return deps;
    }
  } catch { /* repli */ }
  return departementsDvf();
}
export const urlDepartement = (annee, dep) => `${BASE_GEO_DVF}/${annee}/departements/${dep}.csv.gz`;

// ── Lecture en flux : octets gzip → empreinte SHA-256 + lignes décompressées ──
/**
 * `octets` : flux Node d'octets compressés (gzip) ou non (CSV brut si `gzip = false`).
 * Retourne un itérable asynchrone de lignes et une promesse de l'empreinte SHA-256 des octets SOURCE.
 */
export function lignesDepuisFlux(octets, { gzip = true } = {}) {
  const h = createHash('sha256');
  let taille = 0;
  const espion = new PassThrough();
  espion.on('data', (b) => { h.update(b); taille += b.length; });
  octets.on('error', (e) => espion.destroy(e));
  octets.pipe(espion);
  const texte = gzip ? espion.pipe(createGunzip()) : espion;
  if (gzip) espion.on('error', (e) => texte.destroy(e));
  const rl = createInterface({ input: texte, crlfDelay: Infinity });
  const fin = new Promise((ok, ko) => { texte.on('end', () => ok({ sha256: h.digest('hex'), octets: taille })); texte.on('error', ko); });
  return { lignes: rl, fin };
}

/** Clé déterministe d'une ligne : SHA-256(ligne) ; pour la n-ième occurrence (n > 1) SHA-256(empreinte#n). */
export function cleLigne(brute, rang) {
  return cleDepuisEmpreinte(createHash('sha256').update(brute, 'utf8').digest('hex'), rang);
}
function cleDepuisEmpreinte(h, rang) {
  return hexVersUuid(rang === 1 ? h : createHash('sha256').update(`${h}#${rang}`).digest('hex'));
}

/**
 * Parcourt un fichier geo-dvf (lignes asynchrones) et appelle `surLigne(ligneMappee)` pour chaque ligne retenue.
 * Retourne les compteurs. Le rang d'occurrence est compté par empreinte de ligne (mémoire : ~100 octets/ligne).
 */
export async function parcourirFichier(lignesAsync, millesime, surLigne, { sansDependances = false } = {}) {
  const c = { lignes_fichier: 0, retenues: 0, rejets: {}, sans_position: 0 };
  const rangs = new Map();
  let idx = null;
  const tampon = [];
  // enregistrementsCsv est synchrone : on lui passe les lignes une par une via un petit tampon.
  for await (const l of lignesAsync) {
    tampon.length = 0; tampon.push(l);
    for (const { brute, champs } of enregistrementsCsv(tampon)) {
      if (idx == null) { idx = indexEnTete(champs); continue; }
      c.lignes_fichier++;
      const empreinte = createHash('sha256').update(brute, 'utf8').digest('hex');
      const rang = (rangs.get(empreinte) ?? 0) + 1;
      rangs.set(empreinte, rang);
      const cle = cleDepuisEmpreinte(empreinte, rang);
      const r = mapperEnregistrement(champs, idx, { millesime, cle });
      if ('rejet' in r) { c.rejets[r.rejet] = (c.rejets[r.rejet] ?? 0) + 1; continue; }
      if (sansDependances && r.ligne.type_local === 'Dépendance') { c.rejets.dependance = (c.rejets.dependance ?? 0) + 1; continue; }
      if (r.ligne.longitude == null) c.sans_position++;
      c.retenues++;
      await surLigne(r.ligne);
    }
  }
  if (idx == null) throw new Error('fichier vide ou sans en-tête');
  return c;
}

// ── Import d'un (millésime, département) ─────────────────────────────────────
function signatureHttp(r) {
  return { etag: r.headers.get('etag'), last_modified: r.headers.get('last-modified'), taille: Number(r.headers.get('content-length')) || null };
}
const memeSignature = (a, b) => (a.etag && b.http_etag ? a.etag === b.http_etag
  : Boolean(a.last_modified) && a.last_modified === b.http_last_modified && (a.taille ?? null) === (b.octets ?? null));

/** Lit toutes les clés en base d'un (département, millésime), par pages ordonnées. */
export async function lireClesEnBase(client, dep, millesime) {
  const cles = new Set();
  let apres = null;
  for (;;) {
    const page = (await client.rpc('dvf_cles_lot', { p_departement: dep, p_millesime: millesime, p_apres: apres, p_limite: PAGE_CLES })) ?? [];
    for (const k of page) cles.add(k);
    if (page.length < PAGE_CLES) break;
    apres = page[page.length - 1];
  }
  return cles;
}

/**
 * Importe un fichier. `ouvrir()` renvoie { statut: 200|404, signature, ouvrirFlux } : la signature vient d'une
 * requête HEAD (rien n'est téléchargé si le fichier n'a pas changé) ; `ouvrirFlux()` rend le flux d'octets gzip.
 * Retourne un résumé ; ne lève pas pour un 404 (département sans fichier : Alsace-Moselle, Mayotte selon l'année).
 */
export async function importerLot({ client, millesime, dep, url, ouvrir, options = {}, journal = console.log }) {
  const { lot = TAILLE_LOT_DEFAUT, paralleles = PARALLELES_DEFAUT, forcer = false, publication = null, sansDependances = false } = options;
  const ouverture = await ouvrir();
  const [precedent] = await client.select('dvf_imports',
    `select=*&millesime=eq.${millesime}&code_departement=eq.${encodeURIComponent(dep)}&statut=in.(termine,absent)&order=fin.desc&limit=1`);
  if (ouverture.statut === 404) {
    if (precedent?.statut !== 'absent') {
      await client.inserer('dvf_imports', [{ millesime, code_departement: dep, url, statut: 'absent', publication, fin: new Date().toISOString(), machine: hostname() }]);
    }
    return { dep, millesime, statut: 'absent' };
  }
  if (!forcer && precedent?.statut === 'termine' && memeSignature(ouverture.signature, precedent)) {
    return { dep, millesime, statut: 'inchange' };
  }

  const [suivi] = await client.inserer('dvf_imports', [{
    millesime, code_departement: dep, url, statut: 'en_cours', publication: publication ?? ouverture.signature.last_modified,
    http_etag: ouverture.signature.etag, http_last_modified: ouverture.signature.last_modified, octets: ouverture.signature.taille,
    machine: hostname(),
  }], { retour: true });
  const filtreSuivi = `id=eq.${suivi.id}`;
  const t0 = Date.now();
  try {
    const enBase = await lireClesEnBase(client, dep, millesime);
    const nbAvant = enBase.size;
    let inserees = 0;
    let tampon = [];
    const enVol = new Set();
    let erreurEnvoi = null;
    const envoyer = async (lignes) => {
      if (erreurEnvoi) throw erreurEnvoi;
      const p = client.inserer('dvf_mutations', lignes, { onConflict: 'code_departement,millesime,cle', ignorer: true })
        .then(() => { inserees += lignes.length; }, (e) => { erreurEnvoi ??= e; })
        .finally(() => enVol.delete(p));
      enVol.add(p);
      if (enVol.size >= paralleles) await Promise.race(enVol);
      if (erreurEnvoi) throw erreurEnvoi;
    };
    const { lignes, fin } = lignesDepuisFlux(await ouverture.ouvrirFlux(), { gzip: true });
    const compteurs = await parcourirFichier(lignes, millesime, async (l) => {
      if (l.code_departement !== dep) l.code_departement = dep; // le fichier départemental fait foi (clé de lot)
      if (enBase.delete(l.cle)) return;                            // déjà en base : rien à écrire
      tampon.push(l);
      if (tampon.length >= lot) { const b = tampon; tampon = []; await envoyer(b); }
    }, { sansDependances });
    if (tampon.length) await envoyer(tampon);
    await Promise.all(enVol);
    if (erreurEnvoi) throw erreurEnvoi;
    const { sha256, octets } = await fin;
    // Clés restantes = lignes en base absentes du fichier publié → supprimées (correction ou retrait DGFiP).
    const perimees = [...enBase];
    let supprimees = 0;
    for (let i = 0; i < perimees.length; i += LOT_SUPPRESSION) {
      supprimees += Number(await client.rpc('dvf_supprimer_cles', { p_departement: dep, p_millesime: millesime, p_cles: perimees.slice(i, i + LOT_SUPPRESSION) })) || 0;
    }
    const comptage = (await client.rpc('dvf_comptages', { p_departement: dep })) ?? [];
    const enBaseApres = Number(comptage.find((x) => Number(x.millesime) === millesime)?.nb_lignes ?? 0);
    const statut = enBaseApres === compteurs.retenues ? 'termine' : 'echec';
    await client.modifier('dvf_imports', filtreSuivi, {
      statut, fin: new Date().toISOString(), empreinte_sha256: sha256, octets: ouverture.signature.taille ?? octets,
      nb_lignes_fichier: compteurs.lignes_fichier, nb_lignes_retenues: compteurs.retenues,
      nb_rejets: Object.values(compteurs.rejets).reduce((a, b) => a + b, 0), nb_sans_position: compteurs.sans_position,
      nb_inserees: inserees, nb_supprimees: supprimees, nb_en_base: enBaseApres,
      erreur: statut === 'echec' ? `écart : ${enBaseApres} en base pour ${compteurs.retenues} lignes retenues` : null,
    });
    journal(`  ${millesime} ${dep.padEnd(3)} ${statut.padEnd(8)} fichier ${compteurs.lignes_fichier} · retenues ${compteurs.retenues} · avant ${nbAvant} · +${inserees} · −${supprimees} · en base ${enBaseApres} · ${((Date.now() - t0) / 1000).toFixed(0)} s`);
    return { dep, millesime, statut, ...compteurs, inserees, supprimees, en_base: enBaseApres, sha256 };
  } catch (e) {
    await client.modifier('dvf_imports', filtreSuivi, { statut: 'echec', fin: new Date().toISOString(), erreur: String(e?.message ?? e).slice(0, 1000) }).catch(() => {});
    throw e;
  }
}

/** Ouverture HTTP réelle d'un fichier départemental : HEAD d'abord, téléchargement en flux seulement si besoin. */
export function ouvrirHttp(url, fetchFn = fetch) {
  return async () => {
    const h = await fetchReprises(fetchFn, url, { method: 'HEAD' }, 5);
    if (h.status === 404) return { statut: 404, signature: signatureHttp(h), ouvrirFlux: null };
    // HEAD refusé par le serveur (405/501) : pas de signature, donc pas de saut possible — on télécharge.
    const sansHead = h.status === 405 || h.status === 501;
    if (!h.ok && !sansHead) throw new Error(`HEAD ${url} : HTTP ${h.status}`);
    return {
      statut: 200, signature: sansHead ? { etag: null, last_modified: null, taille: null } : signatureHttp(h),
      ouvrirFlux: async () => {
        const r = await fetchReprises(fetchFn, url, {}, 5);
        if (!r.ok) throw new Error(`téléchargement ${url} : HTTP ${r.status}`);
        return Readable.fromWeb(r.body);
      },
    };
  };
}

// ── Modes ────────────────────────────────────────────────────────────────────
async function modeEssai(o) {
  let flux, gzip, annee = o.annee, origine;
  if (o.fichier) {
    origine = resolve(o.fichier);
    gzip = /\.gz$/i.test(o.fichier);
    flux = createReadStream(origine);
    annee ??= Number((o.fichier.replace(/^.*[\\/]/, '').match(/(20\d{2})(?!.*20\d{2})/) ?? [])[1]) || new Date().getFullYear() - 1;
  } else {
    if (!o.departement || !o.annee) throw new Error('--essai : donner --fichier, ou --departement ET --annee');
    origine = urlDepartement(o.annee, o.departement);
    const ouv = await ouvrirHttp(origine)();
    if (ouv.statut === 404) throw new Error(`aucun fichier publié : ${origine}`);
    flux = await ouv.ouvrirFlux(); gzip = true;
  }
  const sortie = o.sortie ?? `dvf-essai-${o.departement ?? 'fichier'}-${annee}.ndjson`;
  const ecriture = createWriteStream(sortie, 'utf8');
  const t0 = Date.now();
  const natures = {}, types = {}, mutations = new Set();
  let octetsJson = 0;
  const { lignes, fin } = lignesDepuisFlux(flux, { gzip });
  const c = await parcourirFichier(lignes, annee, (l) => {
    const j = JSON.stringify(l);
    octetsJson += j.length + 1;
    natures[l.nature_mutation ?? '∅'] = (natures[l.nature_mutation ?? '∅'] ?? 0) + 1;
    types[l.type_local ?? '∅'] = (types[l.type_local ?? '∅'] ?? 0) + 1;
    mutations.add(l.id_mutation);
    if (!ecriture.write(j + '\n')) return new Promise((r) => ecriture.once('drain', r));
  }, { sansDependances: o.sansDependances });
  const { sha256, octets } = await fin;
  await new Promise((r) => ecriture.end(r));
  console.log(JSON.stringify({
    mode: 'essai (aucune écriture en base)', origine, millesime: annee, sortie: resolve(sortie),
    octets_source: octets, sha256, ...c, mutations_distinctes: mutations.size,
    natures, types_local: types, json_moyen_octets: c.retenues ? Math.round(octetsJson / c.retenues) : 0,
    duree_s: Math.round((Date.now() - t0) / 100) / 10,
  }, null, 2));
}

async function modeImport(o) {
  const client = creerClientRest(lireConfiguration());
  const annees = o.annees ?? await decouvrirAnnees();
  console.log(`DVF-IMPORT-1 — millésimes ${annees.join(', ')} · lot ${o.lot} · ${o.paralleles} envois en parallèle${o.forcer ? ' · FORCÉ' : ''}`);
  const bilan = { termine: 0, inchange: 0, absent: 0, echec: 0 };
  const t0 = Date.now();
  for (const annee of annees) {
    const deps = o.departements ?? await decouvrirDepartements(annee);
    for (const dep of deps) {
      const url = urlDepartement(annee, dep);
      try {
        const r = await importerLot({ client, millesime: annee, dep, url, ouvrir: ouvrirHttp(url), options: o });
        bilan[r.statut] = (bilan[r.statut] ?? 0) + 1;
        if (r.statut === 'inchange' || r.statut === 'absent') console.log(`  ${annee} ${dep.padEnd(3)} ${r.statut}`);
      } catch (e) {
        bilan.echec++;
        console.error(`  ${annee} ${dep.padEnd(3)} ÉCHEC : ${e?.message ?? e}`);
      }
    }
  }
  console.log(`Bilan : ${JSON.stringify(bilan)} en ${Math.round((Date.now() - t0) / 60000)} min`);
  if (bilan.echec) process.exitCode = 1;
}

async function modeVerifier(o) {
  const client = creerClientRest(lireConfiguration());
  const suivis = await client.select('dvf_imports', 'select=millesime,code_departement,statut,nb_lignes_retenues,nb_en_base,fin&order=fin.desc.nullslast&limit=10000');
  const dernier = new Map();
  for (const s of suivis) { const k = `${s.millesime}|${s.code_departement}`; if (!dernier.has(k)) dernier.set(k, s); }
  const deps = o.departements ?? [...new Set(suivis.map((s) => s.code_departement))].sort();
  let ecarts = 0, total = 0;
  console.log('dep  millésime  en base     attendu     statut du dernier import');
  for (const dep of deps) {
    const lignes = (await client.rpc('dvf_comptages', { p_departement: dep })) ?? [];
    const millesimes = new Set([...lignes.map((x) => Number(x.millesime)), ...suivis.filter((s) => s.code_departement === dep).map((s) => s.millesime)]);
    for (const m of [...millesimes].sort()) {
      const n = Number(lignes.find((x) => Number(x.millesime) === m)?.nb_lignes ?? 0);
      const s = dernier.get(`${m}|${dep}`);
      const attendu = s?.statut === 'termine' ? s.nb_lignes_retenues : s?.statut === 'absent' ? 0 : null;
      const ok = attendu == null || attendu === n;
      if (!ok) ecarts++;
      total += n;
      console.log(`${dep.padEnd(4)} ${String(m).padEnd(10)} ${String(n).padEnd(11)} ${String(attendu ?? '—').padEnd(11)} ${s?.statut ?? 'jamais importé'}${ok ? '' : '   ← ÉCART'}`);
    }
  }
  console.log(`Total en base (départements listés) : ${total} lignes · écarts : ${ecarts}`);
  if (ecarts) process.exitCode = 1;
}

export async function principal(argv = process.argv.slice(2)) {
  const o = lireArguments(argv);
  if (o.mode === 'aide') { console.log(readFileSync(new URL(import.meta.url), 'utf8').split('\n').slice(5, 25).join('\n')); return; }
  if (o.mode === 'essai') return modeEssai(o);
  if (o.mode === 'verifier') return modeVerifier(o);
  return modeImport(o);
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  principal().catch((e) => { console.error(`ERREUR : ${e?.message ?? e}`); process.exitCode = 1; });
}
