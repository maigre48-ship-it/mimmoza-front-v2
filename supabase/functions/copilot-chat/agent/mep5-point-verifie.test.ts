// supabase/functions/copilot-chat/agent/mep5-point-verifie.test.ts
// MEP5-CORR (02/12, production) : get_ppr_detail a reçu des lat/lng ÉCRITS PAR LE MODÈLE (lon −1,6603) à ~3 km de la
// parcelle AI 0001 d'Ascain (lon −1,6214) et la réponse a parlé de « périmètre parcellaire confirmé ». pointVerifie
// n'accepte que le centre cadastral d'un IDU ou la parcelle ouverte ; sinon aucun point. Aucun réseau (centroïde injecté).
// Node : node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --test <ce fichier>
/* eslint-disable @typescript-eslint/no-explicit-any -- index.ts est importé dynamiquement, sans types (test) */
import * as na from 'node:assert/strict';

// deno-lint-ignore no-explicit-any
const D = Deno as any;
const servir = D.serve;
D.serve = () => ({ finished: Promise.resolve(), shutdown: async () => {}, ref() {}, unref() {} });
// deno-lint-ignore no-explicit-any
let index: any;
try { index = await import('../index.ts'); } finally { D.serve = servir; }

const AI0001 = { lat: 43.348408999493934, lon: -1.6214535632144367 };
const appels: string[] = [];
const centroide = (idu: string) => { appels.push(idu); return Promise.resolve(idu === '64065000AI0001' ? { ...AI0001, echec: null } : { lat: null, lon: null, echec: 'introuvable_cadastre' }); };

Deno.test('MEP-5 — lat/lng du modèle SEULS : aucun point (réponse à la commune)', async () => {
  appels.length = 0;
  const p = await index.pointVerifie({ commune: 'Ascain', lat: 43.3486, lng: -1.6603 }, {}, centroide);
  na.equal(p, null);
  na.deepEqual(appels, []);
});

Deno.test('MEP-5 — IDU fourni : centre cadastral, les lat/lng du modèle sont IGNORÉS', async () => {
  const p = await index.pointVerifie({ cadastral_ref: '64065000AI0001', lat: 43.3486, lng: -1.6603 }, {}, centroide);
  na.deepEqual(p, { ...AI0001, origine: 'cadastre', idu: '64065000AI0001' });
});

Deno.test('MEP-5 — IDU du contexte (parcelle de la page), espaces tolérés', async () => {
  const p = await index.pointVerifie({ lat: 1, lng: 2 }, { parcel: { cadastral_ref: '64065 000 AI 0001' } }, centroide);
  na.equal(p.origine, 'cadastre'); na.equal(p.lon, AI0001.lon);
});

Deno.test('MEP-5 — parcelle ouverte sans IDU exploitable : ses coordonnées, jamais celles du modèle', async () => {
  const p = await index.pointVerifie({ lat: 1, lng: 2 }, { parcel: { lat: 43.35, lng: -1.62 } }, centroide);
  na.deepEqual(p, { lat: 43.35, lon: -1.62, origine: 'parcelle_ouverte', idu: null });
});

Deno.test('MEP-5 — IDU introuvable et pas de parcelle ouverte : aucun point', async () => {
  na.equal(await index.pointVerifie({ cadastral_ref: '64065000ZZ9999', lat: 43.3, lng: -1.6 }, {}, centroide), null);
});
