#!/usr/bin/env node
// scripts/essai-relecture-plans.mjs
// =============================================================================
// RELECTURE-PLANS-2 — ESSAI RÉEL de relire-plan-v1, à lancer par Albé APRÈS le déploiement (jamais en test automatique).
//
// Vérifie, dans l'ordre :
//   1. refus d'un appel SANS compte (sans jeton, puis avec la seule clé publique) : 401, rien n'est débité ;
//   2. connexion du compte d'essai (e-mail + mot de passe), solde lu (credit_accounts, RLS propriétaire) ;
//   3. 402 « solde insuffisant » sur un compte de test VIDE (si ses identifiants sont donnés) : aucun appel, solde inchangé ;
//   4. (avec --confirmer-depense) UN appel réel sur une image PNG FICTIVE générée ici (plan dessiné par ce script : aucun
//      plan de tiers), puis : débit = coût réel annoncé (solde avant − solde après = debit_jetons) ;
//   5. (si la mémoire du serveur répond) le même appel relancé : relecture rendue SANS débit (deja_relue, debit 0).
// Coût attendu de l'étape 4 : 1 à 2 jetons (0,10 à 0,20 € HT). Sans --confirmer-depense, rien n'est dépensé.
//
// Variables d'environnement :
//   SUPABASE_URL                     https://<ref>.supabase.co
//   SUPABASE_ANON_KEY                clé PUBLIQUE (anon / publishable) — jamais la clé de service
//   MIMMOZA_ESSAI_EMAIL / MIMMOZA_ESSAI_MOT_DE_PASSE            compte d'essai (avec quelques jetons)
//   MIMMOZA_ESSAI_VIDE_EMAIL / MIMMOZA_ESSAI_VIDE_MOT_DE_PASSE  facultatif : compte de test à 0 jeton (étape 3)
// Usage : node scripts/essai-relecture-plans.mjs [--confirmer-depense] [--png <fichier>]
// Aucune dépendance (Node ≥ 18 : fetch, zlib). N'écrit qu'un fichier : l'image fictive (dossier temporaire ou --png).
// =============================================================================
import { deflateSync } from 'node:zlib';
import { writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const args = process.argv.slice(2);
const DEPENSE = args.includes('--confirmer-depense');
const iPng = args.indexOf('--png');
const FICHIER_PNG = iPng >= 0 && args[iPng + 1] ? args[iPng + 1] : join(tmpdir(), 'mimmoza-essai-relecture-plan-fictif.png');
const URL_ = (process.env.SUPABASE_URL ?? '').replace(/\/+$/, '');
const ANON = process.env.SUPABASE_ANON_KEY ?? '';

let echecs = 0;
const ok = (m) => console.log(`  OK     ${m}`);
const ko = (m) => { echecs += 1; console.log(`  ÉCHEC  ${m}`); };
const info = (m) => console.log(`  …      ${m}`);
const verifier = (cond, m) => (cond ? ok(m) : ko(m));

// ── Image PNG FICTIVE : plan de 3 pièces dessiné ici (murs + étiquettes en police 5 × 7) ─────────────────────────
const POLICE = {
  A: ['01110', '10001', '10001', '11111', '10001', '10001', '10001'], B: ['11110', '10001', '10001', '11110', '10001', '10001', '11110'],
  C: ['01111', '10000', '10000', '10000', '10000', '10000', '01111'], E: ['11111', '10000', '10000', '11110', '10000', '10000', '11111'],
  H: ['10001', '10001', '10001', '11111', '10001', '10001', '10001'], I: ['01110', '00100', '00100', '00100', '00100', '00100', '01110'],
  J: ['00111', '00010', '00010', '00010', '00010', '10010', '01100'], M: ['10001', '11011', '10101', '10101', '10001', '10001', '10001'],
  N: ['10001', '11001', '10101', '10011', '10001', '10001', '10001'], O: ['01110', '10001', '10001', '10001', '10001', '10001', '01110'],
  R: ['11110', '10001', '10001', '11110', '10100', '10010', '10001'], S: ['01111', '10000', '10000', '01110', '00001', '00001', '11110'],
  U: ['10001', '10001', '10001', '10001', '10001', '10001', '01110'], ',': ['00000', '00000', '00000', '00000', '00110', '00100', '01000'],
  ' ': ['00000', '00000', '00000', '00000', '00000', '00000', '00000'],
  0: ['01110', '10001', '10011', '10101', '11001', '10001', '01110'], 1: ['00100', '01100', '00100', '00100', '00100', '00100', '01110'],
  2: ['01110', '10001', '00001', '00010', '00100', '01000', '11111'], 3: ['11110', '00001', '00001', '01110', '00001', '00001', '11110'],
  4: ['00010', '00110', '01010', '10010', '11111', '00010', '00010'], 5: ['11111', '10000', '11110', '00001', '00001', '10001', '01110'],
  6: ['01110', '10000', '10000', '11110', '10001', '10001', '01110'], 7: ['11111', '00001', '00010', '00100', '01000', '01000', '01000'],
  8: ['01110', '10001', '10001', '01110', '10001', '10001', '01110'], 9: ['01110', '10001', '10001', '01111', '00001', '00001', '01110'],
};
function planFictifPng() {
  const L = 1000, H = 700, px = new Uint8Array(L * H).fill(255);
  const rect = (x0, y0, x1, y1) => { for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) px[y * L + x] = 0; };
  const texte = (x, y, s, k = 4) => [...s].forEach((c, i) => (POLICE[c] ?? POLICE[' ']).forEach((ligne, r) => [...ligne].forEach((b, col) => { if (b === '1') rect(x + (i * 6 + col) * k, y + r * k, x + (i * 6 + col + 1) * k, y + (r + 1) * k); })));
  // Murs extérieurs (épaisseur 10 px) et deux cloisons.
  rect(100, 100, 900, 110); rect(100, 590, 900, 600); rect(100, 100, 110, 600); rect(890, 100, 900, 600);
  rect(550, 110, 556, 590); rect(556, 380, 890, 386);
  texte(170, 320, 'SEJOUR 24,70 M2');
  texte(600, 220, 'CHAMBRE 11,20 M2');
  texte(600, 470, 'CUISINE 8,40 M2');
  // PNG en niveaux de gris 8 bits.
  const brut = Buffer.alloc((L + 1) * H);
  for (let y = 0; y < H; y++) { brut[y * (L + 1)] = 0; Buffer.from(px.subarray(y * L, (y + 1) * L)).copy(brut, y * (L + 1) + 1); }
  const crcT = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
  const crc = (b) => { let c = 0xffffffff; for (const o of b) c = crcT[(c ^ o) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
  const bloc = (type, data) => { const t = Buffer.from(type, 'ascii'); const l = Buffer.alloc(4); l.writeUInt32BE(data.length); const c = Buffer.alloc(4); c.writeUInt32BE(crc(Buffer.concat([t, data]))); return Buffer.concat([l, t, data, c]); };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(L, 0); ihdr.writeUInt32BE(H, 4); ihdr[8] = 8; ihdr[9] = 0; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), bloc('IHDR', ihdr), bloc('IDAT', deflateSync(brut)), bloc('IEND', Buffer.alloc(0))]);
}
/** Résumé FICTIF de la « lecture automatique » : deux écarts volontaires (surface du séjour, nom de la cuisine). */
const PLAN = {
  niveau: { id: 'essai-n0', libelle: 'Rez-de-chaussée (essai)' },
  echelle: { metresParUnite: 0.01, nature: 'mesure' },
  pieces: [
    { id: 'essai/piece-1', nom: 'Séjour', surfaceEcrite: 24.1, aireMesuree: 24.6, statut: 'lu', contourIsole: true },
    { id: 'essai/piece-2', nom: 'Chambre', surfaceEcrite: 11.2, aireMesuree: 11.1, statut: 'lu', contourIsole: true },
    { id: 'essai/piece-3', nom: 'Cuisne', surfaceEcrite: 8.4, aireMesuree: 8.5, statut: 'lu', contourIsole: true },
  ],
  murs: 6, ouvertures: 0,
};

// ── Appels ──────────────────────────────────────────────────────────────────────────────────────────────────────
async function appel(chemin, { jeton, corps, methode = 'POST', entetes = {} } = {}) {
  const r = await fetch(`${URL_}${chemin}`, {
    method: methode,
    headers: { 'Content-Type': 'application/json', ...(ANON ? { apikey: ANON } : {}), ...(jeton ? { Authorization: `Bearer ${jeton}` } : {}), ...entetes },
    ...(corps !== undefined ? { body: JSON.stringify(corps) } : {}),
  });
  let json = null; try { json = await r.json(); } catch { /* corps vide */ }
  return { statut: r.status, json };
}
async function connexion(email, motDePasse) {
  const r = await appel('/auth/v1/token?grant_type=password', { corps: { email, password: motDePasse } });
  if (r.statut !== 200 || !r.json?.access_token) throw new Error(`connexion refusée pour ${email} (HTTP ${r.statut})`);
  return { jeton: r.json.access_token, uid: r.json.user?.id };
}
async function solde(jeton, uid) {
  const r = await appel(`/rest/v1/credit_accounts?select=current_credits&user_id=eq.${uid}`, { jeton, methode: 'GET' });
  return Array.isArray(r.json) && typeof r.json[0]?.current_credits === 'number' ? r.json[0].current_credits : null;
}
const corpsRelecture = (png, uid) => ({
  image_png_base64: png.toString('base64'), plan: PLAN, page: 1,
  // Chemin FICTIF fixe dans le dossier du compte (aucun fichier n'est lu) : clé de la mémoire du serveur.
  piece_jointe: `${uid}/0e55a100-0000-4000-8000-000000000001/20261203-000000-plan-fictif.png`, appel_id: 'essai_relecture_plans_2',
});

async function principal() {
  if (!URL_ || !ANON) { console.error('SUPABASE_URL et SUPABASE_ANON_KEY (clé publique) sont requis.'); return 2; }
  const png = planFictifPng();
  writeFileSync(FICHIER_PNG, png);
  console.log(`Image FICTIVE écrite : ${FICHIER_PNG} (${png.length} octets, 1000 × 700 px)`);

  console.log('\n1. Refus sans compte');
  const sans = await appel('/functions/v1/relire-plan-v1', { corps: corpsRelecture(png, '00000000-0000-4000-8000-000000000000') , entetes: { apikey: ANON } });
  verifier(sans.statut === 401, `sans jeton : HTTP ${sans.statut} (attendu 401)`);
  const anon = await appel('/functions/v1/relire-plan-v1', { jeton: ANON, corps: corpsRelecture(png, '00000000-0000-4000-8000-000000000000') });
  verifier(anon.statut === 401, `clé publique seule : HTTP ${anon.statut} (attendu 401)`);

  console.log('\n2. Compte d’essai');
  const email = process.env.MIMMOZA_ESSAI_EMAIL, mdp = process.env.MIMMOZA_ESSAI_MOT_DE_PASSE;
  if (!email || !mdp) { ko('MIMMOZA_ESSAI_EMAIL / MIMMOZA_ESSAI_MOT_DE_PASSE manquants : étapes 2 à 5 non faites'); return 1; }
  const c = await connexion(email, mdp);
  const avant = await solde(c.jeton, c.uid);
  verifier(avant !== null, `solde lu : ${avant} jeton(s)`);

  console.log('\n3. Solde insuffisant (402)');
  const ev = process.env.MIMMOZA_ESSAI_VIDE_EMAIL, mv = process.env.MIMMOZA_ESSAI_VIDE_MOT_DE_PASSE;
  if (ev && mv) {
    const v = await connexion(ev, mv);
    const s0 = await solde(v.jeton, v.uid);
    const r = await appel('/functions/v1/relire-plan-v1', { jeton: v.jeton, corps: corpsRelecture(png, v.uid) });
    const s1 = await solde(v.jeton, v.uid);
    verifier(r.statut === 402 && r.json?.code === 'solde_insuffisant', `compte vide (solde ${s0}) : HTTP ${r.statut} ${r.json?.code ?? ''} (attendu 402 solde_insuffisant)`);
    verifier(s0 === s1, `solde du compte vide inchangé (${s0} → ${s1})`);
    if (r.json?.message) info(`message : ${r.json.message}`);
  } else {
    info('non vérifié : aucun compte de test vide fourni (MIMMOZA_ESSAI_VIDE_EMAIL / _MOT_DE_PASSE). Le 402 est couvert par les tests');
    info('simulés ; pour l’essai réel, créer un compte de test sans jeton (solde 0 < plafond de 2 à 3 jetons) et relancer.');
  }

  console.log('\n4. Appel réel sur l’image fictive');
  if (!DEPENSE) { info('non lancé : ajouter --confirmer-depense (coût attendu 1 à 2 jetons, 0,10 à 0,20 € HT)'); return echecs ? 1 : 0; }
  const r = await appel('/functions/v1/relire-plan-v1', { jeton: c.jeton, corps: corpsRelecture(png, c.uid) });
  const apres = await solde(c.jeton, c.uid);
  if (r.statut !== 200 || r.json?.ok !== true) { ko(`relecture : HTTP ${r.statut} ${JSON.stringify(r.json).slice(0, 300)}`); return 1; }
  const k = r.json.cout;
  info(`modèle ${k.modele} ; jetons fournisseur : entrée ${k.jetons_entree}, sortie ${k.jetons_sortie} ; coût ${k.jetons} jeton(s) = ${k.eur_ht} € HT ; réservé ${k.jetons_reserves}`);
  info(`déjà relue : ${r.json.deja_relue} ; débit de cet appel : ${r.json.debit_jetons} ; mémoire du serveur : ${r.json.memoire ? r.json.memoire.id : 'indisponible (migration non appliquée ?)'}`);
  for (const p of [...r.json.relecture.pieces, ...r.json.relecture.ajouts]) info(`  ${p.verdict.padEnd(18)} ${p.nomActuel ?? p.nomVu ?? ''}${p.nomVu && p.nomActuel ? ` → ${p.nomVu}` : ''}${p.surfaceVueM2 !== null ? ` → ${p.surfaceVueM2} m²` : ''}${p.texteLu ? ` (« ${p.texteLu} »)` : ''}`);
  if (r.json.relecture.rejetees.length) info(`  ${r.json.relecture.rejetees.length} proposition(s) écartée(s) par la validation`);
  verifier(k.jetons >= 1 && k.jetons <= k.jetons_reserves, `coût réel ${k.jetons} jeton(s) ≤ plafond réservé ${k.jetons_reserves}`);
  if (avant !== null && apres !== null) verifier(avant - apres === r.json.debit_jetons, `débit au coût réel : solde ${avant} → ${apres} (écart ${avant - apres}, annoncé ${r.json.debit_jetons})`);
  else ko('solde illisible avant ou après l’appel');

  console.log('\n5. Même page relancée (mémoire du serveur)');
  if (!r.json.memoire) { info('non vérifié : la mémoire du serveur ne répond pas (table plan_relectures absente) — pas de second appel, pour ne rien refacturer'); return echecs ? 1 : 0; }
  const r2 = await appel('/functions/v1/relire-plan-v1', { jeton: c.jeton, corps: corpsRelecture(png, c.uid) });
  const apres2 = await solde(c.jeton, c.uid);
  verifier(r2.statut === 200 && r2.json?.deja_relue === true && r2.json?.debit_jetons === 0, `relecture retrouvée : deja_relue=${r2.json?.deja_relue}, debit_jetons=${r2.json?.debit_jetons}`);
  verifier(apres2 === apres, `solde inchangé (${apres} → ${apres2})`);
  return echecs ? 1 : 0;
}

principal().then((code) => { if (code !== 2) console.log(`\n${echecs ? `${echecs} échec(s)` : 'Aucun échec'}.`); process.exitCode = code; })
  .catch((e) => { console.error(`Essai interrompu : ${e instanceof Error ? e.message : String(e)}`); process.exitCode = 1; });
