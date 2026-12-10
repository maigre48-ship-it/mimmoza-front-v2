// supabase/functions/copilot-chat/dvf-ancrage-1.test.ts — DVF-ANCRAGE-1 (production du 09/12/2026, copilot-chat v367).
// « Prix au m² des appartements vendus autour du 10 rue de Paris à Montreuil (DVF) » : le n° 10 est inconnu de la BAN,
// la VOIE est localisée (48.85615, 2.42547) et la carte s'y centre, mais l'étude DVF disait « Rayon centré sur le centre
// de la commune (aucune parcelle ni coordonnée transmise) ». Et « médiane … sur 311 ventes » contre « Transactions
// analysées 314 » (3 VEFA comptées dans le total seulement).
// Échoue sur l'ancien code (point de voie non transmis, module ancrage-dvf absent, compositionVentes absente).
// Node : node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --test <ce fichier>
/* eslint-disable @typescript-eslint/no-explicit-any -- index.ts est importé dynamiquement, sans types (test) */
import * as na from 'node:assert/strict';
import { executerAvecParcelleReference, noterResultatOutil, pointNonConfirmeDepuisSortie, pointNonConfirmeDuTour } from './agent/parcelle-reference.ts';
import { ancrageDvf, annoterEtudeAncrage } from './agent/ancrage-dvf.ts';
import { composantsDeSortie } from './agent/reponse-blocs.ts';
import { blocDepuisEtude, compositionVentes, distancesMesureesDepuis, etudePourChat } from '../_shared/marche/blocEtudeMarche.ts';
import { construireEtudeMarche } from '../_shared/marche/etudeMarche.ts';
import { GRANDE_VILLE_FICTIVE, grandeVilleFictive, SOURCE_FICTIVE } from '../_shared/marche/__fixtures__/dvf-fictif.ts';
import * as P from '../../../evals/copilot/fiabilite/fixtures/production-0712.ts';

// deno-lint-ignore no-explicit-any
const D = Deno as any;
D.env.set('COPILOT_FN_DVF', 'dvf-comparables-v1');
D.env.set('SUPABASE_URL', 'https://fictif.supabase.co');
D.env.set('SUPABASE_SERVICE_ROLE_KEY', 'cle-fictive');
const servir = D.serve;
D.serve = () => ({ finished: Promise.resolve(), shutdown: async () => {}, ref() {}, unref() {} });
// deno-lint-ignore no-explicit-any
let index: any;
try { index = await import('./index.ts'); } finally { D.serve = servir; }

const VOIE = { lat: 48.856152, lon: 2.425466 };
const COMMUNES: Record<string, { code: string; nom: string; cp: string }> = {
  montreuil: { code: '93048', nom: 'Montreuil', cp: '93100' },
  'saint-cloud': { code: '92064', nom: 'Saint-Cloud', cp: '92210' },
};

/** Étude telle que dvf-comparables-v1 la rend : centreOrigine « point » si un point lui est transmis (handler.ts l. 334). */
const etudeFonction = (body: any) => JSON.parse(JSON.stringify(construireEtudeMarche(grandeVilleFictive(), {
  centre: body.lat != null ? { lat: GRANDE_VILLE_FICTIVE.lat, lon: GRANDE_VILLE_FICTIVE.lon } : { lat: GRANDE_VILLE_FICTIVE.lat, lon: GRANDE_VILLE_FICTIVE.lon },
  centreOrigine: body.lat != null ? 'point' : 'centre_commune', rayonM: 1000, mois: 24, aujourdhui: '2026-12-09', moisDisponibles: 72,
  typeBien: 'Appartement', commune: { insee: GRANDE_VILLE_FICTIVE.insee, nom: GRANDE_VILLE_FICTIVE.nom }, source: SOURCE_FICTIVE,
})));

/** fetch simulé : geo.api (référentiel des communes) et dvf-comparables-v1 (corps reçu mémorisé). */
async function avecFetch<T>(f: (corps: any[]) => Promise<T>): Promise<T> {
  const corps: any[] = [];
  const avant = globalThis.fetch;
  globalThis.fetch = (async (url: any, init?: any) => {
    const u = String(url);
    if (u.includes('/functions/v1/dvf-comparables-v1')) {
      const body = JSON.parse(String(init?.body ?? '{}'));
      corps.push(body);
      const etude = etudeFonction(body);
      return new Response(JSON.stringify({ status: 'ok', summary: 'fictif', stats: { transactions_count: etude.reference.ancien.transactions }, comps: [{ price_m2: 4000 }], etude }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    }
    if (u.includes('geo.api.gouv.fr')) {
      const q = new URL(u);
      const nom = (q.searchParams.get('nom') ?? '').toLowerCase();
      const code = q.searchParams.get('code') ?? u.match(/communes\/(\d{5})/)?.[1] ?? null;
      const c = Object.values(COMMUNES).find((x) => x.nom.toLowerCase() === nom || x.code === code) ?? COMMUNES[nom];
      const rep = c ? { code: c.code, nom: c.nom, codesPostaux: [c.cp], codeDepartement: c.code.slice(0, 2), population: 100000 } : null;
      return new Response(JSON.stringify(rep ? (u.includes('/communes?') ? [rep] : rep) : []), { status: 200, headers: { 'Content-Type': 'application/json' } });
    }
    return new Response('[]', { status: 404 });
  }) as typeof fetch;
  try { return await f(corps); } finally { globalThis.fetch = avant; }
}

Deno.test('DVF-ANCRAGE-1 — sortie BAN « voie, numéro non confirmé » : point mémorisé pour le tour, aucune parcelle', () => {
  const p = pointNonConfirmeDepuisSortie(P.ADRESSE_MONTREUIL, '10')!;
  na.deepEqual(p, { nature: 'voie', lat: VOIE.lat, lon: VOIE.lon, libelle: 'Rue de Paris 93100 Montreuil', numeroDemande: '10', codeInsee: '93048', commune: 'Montreuil', codePostal: '93100' });
  // Commune seule : jamais un point.
  const commune = JSON.parse(JSON.stringify(P.ADRESSE_MONTREUIL)); commune.data.adresse.precision = 'municipality';
  na.equal(pointNonConfirmeDepuisSortie(commune), null);
  // Parcelle sûre : ce n'est pas un point « non confirmé » (la parcelle passe par pointVerifie).
  na.equal(pointNonConfirmeDepuisSortie(P.ADRESSE_SAINT_CLOUD), null);
  // Voie SANS numéro demandé : sortie « ok » avec la parcelle du point de la rue → le point de voie, jamais cette parcelle.
  const voieSansNumero = JSON.parse(JSON.stringify(P.ADRESSE_SAINT_CLOUD)); voieSansNumero.data.adresse.precision = 'street';
  const v = pointNonConfirmeDepuisSortie(voieSansNumero)!;
  na.equal(v.nature, 'voie');
  na.equal('idu' in v, false);
  const ctx: any = {};
  noterResultatOutil(ctx, 'get_parcelle_depuis_adresse', P.ADRESSE_MONTREUIL, { adresse: '10 rue de Paris, Montreuil' });
  na.equal(pointNonConfirmeDuTour(ctx)?.numeroDemande, '10');
  // Une adresse sûre ensuite efface le point de voie.
  noterResultatOutil(ctx, 'get_parcelle_depuis_adresse', P.ADRESSE_SAINT_CLOUD, { adresse: '6 parc de la Bérengère' });
  na.equal(pointNonConfirmeDuTour(ctx), null);
});

Deno.test('DVF-ANCRAGE-1 — ordre des points : vérifié > contexte > voie du tour (même commune) > centre de la commune', () => {
  const voie = pointNonConfirmeDepuisSortie(P.ADRESSE_MONTREUIL, '10');
  na.equal(ancrageDvf({ verifie: { lat: 1, lon: 2, origine: 'cadastre' }, contexte: {}, pointNonConfirme: voie, codeInsee: '93048' }).origine, 'cadastre');
  na.equal(ancrageDvf({ verifie: null, contexte: { lat: 3, lng: 4 }, pointNonConfirme: voie, codeInsee: '93048' }).origine, 'coordonnees_transmises');
  const a = ancrageDvf({ verifie: null, contexte: {}, pointNonConfirme: voie, codeInsee: '93048' });
  na.deepEqual([a.origine, a.lat, a.lon], ['voie_localisee', VOIE.lat, VOIE.lon]);
  na.equal(ancrageDvf({ verifie: null, contexte: {}, pointNonConfirme: voie, codeInsee: '92064' }).origine, 'centre_commune', 'autre commune : pas la voie');
  na.equal(ancrageDvf({ verifie: null, contexte: {}, pointNonConfirme: null, codeInsee: '93048' }).origine, 'centre_commune');
  // Étude d'une fonction qui n'a PAS pris le point (centre de la commune) : rien n'est prétendu.
  const e = etudeFonction({});
  na.equal(annoterEtudeAncrage({ etude: e }, a).etude, e);
});

Deno.test('DVF-ANCRAGE-1 — production Montreuil : le DVF reçoit le point de la VOIE et l’étude le DIT (jamais le centre de commune en silence)', async () => {
  await avecFetch(async (corps) => {
    const ctx: any = { message_utilisateur: 'Quel est le prix au m² des appartements vendus ces dernières années autour du 10 rue de Paris à Montreuil (DVF) ?' };
    await executerAvecParcelleReference('get_parcelle_depuis_adresse', { adresse: '10 rue de Paris, Montreuil' }, ctx, ['adresse'], async () => P.ADRESSE_MONTREUIL);
    const props = Object.keys((index.TOOLS as any[]).find((t) => t.name === 'get_dvf_comparables').input_schema.properties);
    const sortie: any = await executerAvecParcelleReference('get_dvf_comparables', { commune: 'Montreuil', type_local: 'Appartement' }, ctx, props,
      (entree) => index.toolDvfComparables(entree, ctx));
    na.equal(corps.length, 1);
    na.equal(corps[0].lat, VOIE.lat);
    na.equal(corps[0].lon, VOIE.lon);
    na.equal(corps[0].parcel_id, undefined, 'aucune parcelle inventée');
    na.equal(sortie.status, 'ok');
    na.equal(sortie.data.point_origine, 'voie_localisee');
    na.equal(sortie.data.parcelle_reference, undefined);
    const e = sortie.data.etude;
    na.equal(e.perimetre.centreOrigine, 'voie');
    na.match(e.distancesMesureesDepuis, /^Rayon centré sur le milieu de la voie « Rue de Paris 93100 Montreuil » — numéro 10 non confirmé par la Base Adresse Nationale, pas de parcelle/);
    na.match(e.avertissements[0], /milieu de la voie « Rue de Paris 93100 Montreuil »/);
    na.doesNotMatch(JSON.stringify(e.avertissements), /centre de la commune/);
    na.doesNotMatch(e.distancesMesureesDepuis, /centre de la commune|point du bien/);
    // Le composant affiché porte le même avertissement.
    const [bloc]: any[] = composantsDeSortie('get_dvf_comparables', sortie);
    na.match(bloc.avertissements[0], /milieu de la voie/);
  });
});

Deno.test('DVF-ANCRAGE-1 — sans adresse dans le tour : centre de la commune, DIT comme dernier recours (comportement d’avant)', async () => {
  await avecFetch(async (corps) => {
    const ctx: any = {};
    const sortie: any = await index.toolDvfComparables({ commune: 'Montreuil', type_local: 'Appartement' }, ctx);
    na.equal(corps[0].lat, undefined);
    na.equal(sortie.data.point_origine, 'centre_commune');
    na.match(sortie.data.etude.distancesMesureesDepuis, /centre de la commune/);
    na.ok(sortie.data.etude.avertissements.some((a: string) => /Rayon centré sur le centre de la commune/.test(a)));
  });
});

Deno.test('DVF-ANCRAGE-1 — voie localisée dans une AUTRE commune : non transmise', async () => {
  await avecFetch(async (corps) => {
    const ctx: any = {};
    noterResultatOutil(ctx, 'get_parcelle_depuis_adresse', P.ADRESSE_MONTREUIL, { adresse: '10 rue de Paris, Montreuil' });
    const sortie: any = await index.toolDvfComparables({ commune: 'Saint-Cloud' }, ctx);
    na.equal(corps[0].commune_insee, '92064');
    na.equal(corps[0].lat, undefined);
    na.equal(sortie.data.point_origine, 'centre_commune');
  });
});

Deno.test('DVF-ANCRAGE-1 — 311 contre 314 : le total compte ancien + neuf, le résumé dit les deux exactement', () => {
  const e = etudeFonction({ lat: 1 });
  const ancien = e.parType.ancien.Appartement.transactions, neuf = e.parType.neuf.Appartement.transactions;
  na.ok(neuf > 0, 'jeu fictif avec VEFA');
  na.equal(e.transactions, ancien + neuf + e.parType.ancien.Maison.transactions + e.parType.neuf.Maison.transactions);
  na.equal(compositionVentes(e), `${e.transactions} = ${ancien} appartements dans l’ancien + ${neuf} appartements dans le neuf (VEFA)`);
  const b: any = blocDepuisEtude(e, { ref: 'dvf-comparables-v1:99101' });
  na.equal(b.transactions, e.transactions);
  na.match(b.resume, new RegExp(`médiane .* sur ${ancien} ventes \\(DVF.*\\)\\. Ventes retenues au total : ${e.transactions} = ${ancien} appartements dans l’ancien \\+ ${neuf} appartements dans le neuf \\(VEFA\\)\\.$`));
  // Total = effectif de la médiane : rien à expliquer, résumé d'avant.
  const seul = { ...e, transactions: ancien };
  na.equal(compositionVentes(seul), null);
  na.doesNotMatch(String((blocDepuisEtude(seul, { ref: 'x:1' }) as any).resume), /au total/);
  // Consigne au modèle : ne jamais présenter l'un pour l'autre.
  na.match(String((etudePourChat(e) as any).consigne), /toutes les ventes retenues \(ancien \+ neuf, tous types\)/);
});

Deno.test('DVF-ANCRAGE-1 — distancesMesureesDepuis : voie et adresse sans parcelle, jamais « point du bien »', () => {
  na.match(String(distancesMesureesDepuis('voie')), /milieu de la voie \(numéro non confirmé, pas de parcelle\)/);
  na.match(String(distancesMesureesDepuis('adresse_sans_parcelle')), /aucune parcelle/);
  na.equal(distancesMesureesDepuis('voie', { phrase: 'Phrase exacte.' }), 'Phrase exacte.');
});
