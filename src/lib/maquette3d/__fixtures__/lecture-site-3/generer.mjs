// src/lib/maquette3d/__fixtures__/lecture-site-3/generer.mjs — ESCALIERS-RACCORD-1
// Régénère les PlanReconnu de ce dossier : DXF SYNTHÉTIQUES (écrits ici, aucun contenu de tiers) lus par le paquet
// importPlans de la branche site `lecture-site-3` (Studio lecture-integration-5, LECTURE-ESCALIERS-1,
// sha256 f107201c…). Ce paquet n'est pas encore sur main : passer son chemin en argument.
//   node src/lib/maquette3d/__fixtures__/lecture-site-3/generer.mjs <chemin>/supabase/functions/_shared/importPlans/importPlans.mjs
// Hors ligne, sans réseau ; une ligne de résumé par plan.
import { writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const chemin = process.argv[2];
if (!chemin) { console.error('usage : node generer.mjs <importPlans.mjs de lecture-site-3>'); process.exit(1); }
const P = await import(pathToFileURL(chemin).href);
if (P.ESCALIERS_PLAN_VERSION !== 'mimmoza.plan-reconnu.escalier/1') { console.error('paquet sans escaliers (LECTURE-ESCALIERS-1 attendu)'); process.exit(1); }

function dxf(build) {
  const L = [];
  const g = (c, v) => { L.push(String(c), String(v)); };
  g(0,'SECTION'); g(2,'HEADER'); g(9,'$ACADVER'); g(1,'AC1015'); g(9,'$INSUNITS'); g(70,6); g(0,'ENDSEC');
  g(0,'SECTION'); g(2,'ENTITIES');
  let h = 0x100;
  const r = (x) => Math.round(x * 1e6) / 1e6;
  const api = {
    ligne: (c,x0,y0,x1,y1) => { g(0,'LINE'); g(5,(h++).toString(16).toUpperCase()); g(8,c); g(10,r(x0)); g(20,r(y0)); g(11,r(x1)); g(21,r(y1)); },
    poly: (c,pts,ferme) => { g(0,'LWPOLYLINE'); g(5,(h++).toString(16).toUpperCase()); g(8,c); g(90,pts.length); g(70,ferme?1:0); for (const [x,y] of pts) { g(10,r(x)); g(20,r(y));} },
    texte: (c,x,y,t,ht=0.25) => { g(0,'TEXT'); g(5,(h++).toString(16).toUpperCase()); g(8,c); g(10,x); g(20,y); g(40,ht); g(1,t); },
  };
  build(api);
  g(0,'ENDSEC'); g(0,'EOF');
  return new TextEncoder().encode(L.join('\n') + '\n');
}
function volee(api, c, d, u, w, n, fleche = true) {
  const g = 0.25, L = n * g, v = [-u[1], u[0]];
  const P_ = (s, q) => [d[0] + u[0]*s + v[0]*q, d[1] + u[1]*s + v[1]*q];
  const seg = (a, b) => api.ligne(c, a[0], a[1], b[0], b[1]);
  seg(P_(0, -w/2), P_(L, -w/2)); seg(P_(0, w/2), P_(L, w/2));
  seg(P_(0, -w/2), P_(0, w/2)); seg(P_(L, -w/2), P_(L, w/2));
  for (let i = 1; i < n; i++) seg(P_(i*g, -w/2), P_(i*g, w/2));
  if (fleche) {
    api.poly(c, [P_(0.1, 0), P_(L - 0.1, 0)], false);
    api.poly(c, [P_(L - 0.35, -0.15), P_(L - 0.1, 0), P_(L - 0.35, 0.15)], false);
  }
}
function maison(api, ox, titre) {
  api.poly('A-MUR', [[ox,0],[ox+10,0],[ox+10,8],[ox,8]], true);
  api.poly('A-MUR', [[ox+0.2,0.2],[ox+9.8,0.2],[ox+9.8,7.8],[ox+0.2,7.8]], true);
  if (titre) api.texte('A-TEXTE', ox + 3, -1.5, titre, 0.5);
}

// Cas de fixtures ESCALIERS-RACCORD-1 : maison 10 × 8 m, RDC (x 0..10) et R+1 (x 20..30) sur une même feuille DXF,
// titres « REZ-DE-CHAUSSEE » et « R+1 » lus par le paquet ; cloison à x = 5 (deux pièces par niveau). Plans SYNTHÉTIQUES.
function niveau(api, ox, titre, noms) {
  maison(api, ox, titre);
  api.poly('A-CLOISON', [[ox + 5, 0.2], [ox + 5, 7.8]], false);
  api.poly('A-CLOISON', [[ox + 5.07, 0.2], [ox + 5.07, 7.8]], false);
  api.texte('A-TEXTE', ox + 1.5, 6.5, noms[0], 0.3);
  api.texte('A-TEXTE', ox + 6.5, 6.5, noms[1], 0.3);
}
const RDC = (api) => niveau(api, 0, 'REZ-DE-CHAUSSEE', ['SEJOUR', 'CUISINE']);
const R1 = (api) => niveau(api, 20, 'R+1', ['CHAMBRE 1', 'CHAMBRE 2']);
const CAS = {
  // Volée droite (12 girons) au RDC, la même volée redessinée à l'étage (superposeeA).
  'droite-r1': (api) => {
    RDC(api); R1(api);
    volee(api, 'A-ESCALIER', [6.05, 1], [0, 1], 1.0, 12);
    volee(api, 'A-ESCALIER', [26.05, 1], [0, 1], 1.0, 12);
  },
  // Quart tournant à gauche : volée 1 montée +y (8 girons), palier 1,1 × 1,1, volée 2 montée −x (5 girons) ;
  // les deux volées redessinées à l'étage.
  'quart-r1': (api) => {
    RDC(api); R1(api);
    for (const ox of [0, 20]) {
      volee(api, 'A-ESCALIER', [ox + 9.25, 2], [0, 1], 1.1, 8);
      volee(api, 'A-ESCALIER', [ox + 8.7, 4.55], [-1, 0], 1.1, 5);
    }
  },
  // Demi-tournant : volée 1 montée +y (7 girons), volée 2 montée −y (7 girons), jour de 0,1 m ; RDC seulement.
  'demi-r1': (api) => {
    RDC(api); R1(api);
    volee(api, 'A-ESCALIER', [6.15, 2], [0, 1], 1.0, 7);
    volee(api, 'A-ESCALIER', [7.25, 3.75], [0, -1], 1.0, 7);
  },
  // Volée lue seulement sur le plan de l'étage.
  'etage-seul': (api) => {
    RDC(api); R1(api);
    volee(api, 'A-ESCALIER', [26.05, 1], [0, 1], 1.0, 12);
  },
};
// DXF du test lecture-site-3-escaliers.test.ts (maison 10 × 8 m, un seul niveau, volée 1,1 × 2 m montée +y).
CAS['lecture-site-3-test'] = (api) => {
  api.poly('A-MUR', [[0, 0], [10, 0], [10, 8], [0, 8]], true);
  api.poly('A-MUR', [[0.2, 0.2], [9.8, 0.2], [9.8, 7.8], [0.2, 7.8]], true);
  const x0 = 2, x1 = 3.1, y0 = 2, y1 = 4;
  api.ligne('A-ESCALIER', x0, y0, x0, y1); api.ligne('A-ESCALIER', x1, y0, x1, y1);
  api.ligne('A-ESCALIER', x0, y0, x1, y0); api.ligne('A-ESCALIER', x0, y1, x1, y1);
  for (let i = 1; i < 8; i++) api.ligne('A-ESCALIER', x0, y0 + i * 0.25, x1, y0 + i * 0.25);
  api.poly('A-ESCALIER', [[2.55, 2.1], [2.55, 3.9]], false);
  api.poly('A-ESCALIER', [[2.4, 3.65], [2.55, 3.9], [2.7, 3.65]], false);
};

for (const [nom, f] of Object.entries(CAS)) {
  const plan = JSON.parse(JSON.stringify(await P.analyserPlan({ nom: `maison-${nom}.dxf`, octets: dxf(f) })));
  writeFileSync(new URL(`./plan-${nom}.json`, import.meta.url), JSON.stringify(plan, null, 1) + '\n');
  const esc = plan.niveaux.flatMap((n) => (n.escaliers ?? []).map((e) => `${e.id} ${e.forme.valeur ?? '?'}`));
  console.log(`${nom} : ${plan.statut}, ${plan.niveaux.length} niveau(x), volées : ${esc.join(' ; ') || 'aucune'}`);
}
