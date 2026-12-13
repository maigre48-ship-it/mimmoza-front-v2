// supabase/functions/copilot-chat/marche-etude-neuf-1.test.ts — MARCHE-ETUDE-NEUF-1
// get_etude_marche (toolEtudeMarche) de bout en bout dans copilot-chat, interrupteur COPILOT_ETUDE_MARCHE_SEGMENTS :
//   · éteint (lu à l'appel) : sortie d'avant (médiane tous biens marquée « neuf_et_ancien_melanges », constat DVF) ;
//   · allumé : schéma avec typeProjet, marche_dvf par segment, prix de sortie du neuf « insuffisant » à Ascain, plus
//     aucune trace de la médiane tous biens ; corps envoyé à market-study inchangé.
// SANS réseau : fetch simulé (market-study rendue depuis l'extrait RÉEL d'Ascain passé par segmentsDvf ; geo.api simulée).
// Le schéma éteint est couvert par les goldens (registre-golden, mission-carte-golden, urbanisme-golden), lancés sans
// l'interrupteur.
// Node : node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --test <ce fichier>
/* eslint-disable @typescript-eslint/no-explicit-any -- index.ts est importé dynamiquement, sans types (test) */
import * as na from 'node:assert/strict';
import { extraitReel, ASCAIN } from '../_shared/marche/__fixtures__/dvf-reel.ts';
import { filtreFonction, versVueDvf } from '../_shared/marche/__fixtures__/vue-dvf.ts';
import { segmenterVentesDvf } from '../_shared/marche/segmentsDvf.ts';

// deno-lint-ignore no-explicit-any
const D = Deno as any;
D.env.set('COPILOT_FN_MARKET', 'market-study-investisseur-v1');
D.env.set('SUPABASE_URL', 'https://fictif.supabase.co');
D.env.set('SUPABASE_SERVICE_ROLE_KEY', 'cle-fictive');
D.env.set('COPILOT_ETUDE_MARCHE_SEGMENTS', 'actif'); // schéma lu au chargement
const servir = D.serve;
D.serve = () => ({ finished: Promise.resolve(), shutdown: async () => {}, ref() {}, unref() {} });
// deno-lint-ignore no-explicit-any
let index: any;
try { index = await import('./index.ts'); } finally { D.serve = servir; }

const LIGNES = versVueDvf(extraitReel('ascain-64065-extrait.csv')).filter(filtreFonction);
const tri = LIGNES.map((l) => l.prix_m2 as number).sort((a, b) => a - b);
const m = Math.floor(tri.length / 2);
const TOUS_BIENS = Math.round(tri.length % 2 ? tri[m] : (tri[m - 1] + tri[m]) / 2);

/** Réponse de market-study-investisseur-v1 (forme v1.5.3) : DVF communal tous biens, et segments si l'interrupteur est allumé. */
function reponseMarket(segments: boolean) {
  return {
    success: true,
    meta: { commune_nom: 'Ascain', commune_insee: '64065', departement: '64', project_type: 'logement', project_type_label: 'Logement', radius_km: 5 },
    core: {
      dvf: {
        nb_transactions: LIGNES.length, prix_m2_median: TOUS_BIENS, prix_m2_moyen: null, prix_m2_min: tri[0], prix_m2_max: tri[tri.length - 1],
        evolution_prix_pct: null, coverage: 'ok', perimetre: 'commune', perimetre_label: 'commune 64065', nb_transactions_plafonne: false,
        ...(segments ? { segments_dvf: segmenterVentesDvf(LIGNES, { perimetreLibelle: 'commune 64065', periodeLibelle: '24 derniers mois' }) } : {}),
      },
      insee: null, transport: null, bpe: null,
    },
    scores: { offre: 55, global: 60 },
    insights: [{ type: 'neutral', category: 'dvf', message: `${LIGNES.length} transactions DVF - Prix médian : ${TOUS_BIENS} €/m²` }],
    warnings: [],
  };
}

async function avecFetch<T>(segments: boolean, f: (corps: any[]) => Promise<T>): Promise<T> {
  const corps: any[] = [];
  const avant = globalThis.fetch;
  globalThis.fetch = (async (url: any, init?: any) => {
    const u = String(url);
    if (u.includes('/functions/v1/market-study-investisseur-v1')) {
      corps.push(JSON.parse(String(init?.body ?? '{}')));
      return new Response(JSON.stringify(reponseMarket(segments)), { status: 200, headers: { 'Content-Type': 'application/json' } });
    }
    if (u.includes('geo.api.gouv.fr')) {
      const rep = { code: ASCAIN.insee, nom: ASCAIN.nom, codesPostaux: ['64310'], codeDepartement: '64', population: 4658 };
      return new Response(JSON.stringify(u.includes('/communes?') ? [rep] : rep), { status: 200, headers: { 'Content-Type': 'application/json' } });
    }
    return new Response('[]', { status: 404 });
  }) as typeof fetch;
  try { return await f(corps); } finally { globalThis.fetch = avant; }
}
const outil = () => (index.TOOLS as any[]).find((t) => t.name === 'get_etude_marche');

Deno.test('allumé : schéma avec typeProjet facultatif et phrase sur le prix de sortie', () => {
  const p = outil().input_schema.properties;
  na.deepEqual(p.typeProjet.enum, ['collectif', 'individuel', 'mixte']);
  na.equal((outil().input_schema.required ?? []).includes('typeProjet'), false);
  na.match(outil().description, /marche_dvf\.prix_de_sortie_neuf, jamais une médiane tous biens/);
});

Deno.test('éteint à l’appel : sortie d’avant (médiane tous biens marquée mêlée, constat DVF gardé)', async () => {
  D.env.delete('COPILOT_ETUDE_MARCHE_SEGMENTS');
  try {
    await avecFetch(false, async () => {
      const s: any = await index.toolEtudeMarche({ commune_insee: '64065', project_type: 'logement', typeProjet: 'collectif' }, {});
      na.equal(s.status, 'ok');
      na.equal(s.data.marche_dvf.prix_m2_median, TOUS_BIENS);
      na.equal(s.data.marche_dvf.segments, 'neuf_et_ancien_melanges');
      na.equal('prix_de_sortie_neuf' in s.data.marche_dvf, false);
      na.ok(s.data.constats.some((c: any) => c.categorie === 'dvf'));
    });
  } finally { D.env.set('COPILOT_ETUDE_MARCHE_SEGMENTS', 'actif'); }
});

Deno.test('allumé, Ascain, collectif : neuf insuffisant, aucune médiane tous biens relayée, corps envoyé inchangé', async () => {
  await avecFetch(true, async (corps) => {
    const s: any = await index.toolEtudeMarche({ commune_insee: '64065', project_type: 'logement', typeProjet: 'collectif' }, {});
    na.equal(s.status, 'ok');
    na.equal('typeProjet' in corps[0], false, 'market-study ne reçoit pas typeProjet');
    const md = s.data.marche_dvf;
    na.equal(md.segments, 'separes');
    na.deepEqual(md.prix_de_sortie_neuf.lignes.map((l: any) => [l.type, l.statut]), [['Appartement', 'insuffisant']]);
    na.match(md.prix_de_sortie_neuf.lignes[0].a_faire, /get_dvf_comparables/);
    na.equal(md.selection_type.neuf.source, 'insuffisant');
    na.equal(JSON.stringify(s.data).includes(String(TOUS_BIENS)), false, 'médiane tous biens encore relayée');
    na.match(md.consigne_prix_de_sortie, /PRIX DE SORTIE d’un programme NEUF/);
  });
});

Deno.test('allumé, fonction pas encore redéployée : non_disponible, médiane tous biens renommée « contexte seulement »', async () => {
  await avecFetch(false, async () => {
    const s: any = await index.toolEtudeMarche({ commune_insee: '64065', project_type: 'logement', type_projet: 'immeuble' }, {});
    const md = s.data.marche_dvf;
    na.equal(md.segments, 'non_disponible');
    na.equal(md.prix_de_sortie_neuf.lignes[0].statut, 'non_disponible');
    na.equal(md.tous_biens.prix_m2_median_tous_biens, TOUS_BIENS);
    na.equal('prix_m2_median' in md, false);
  });
});
