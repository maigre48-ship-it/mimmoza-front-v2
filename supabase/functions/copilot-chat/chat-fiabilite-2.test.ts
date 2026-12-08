// supabase/functions/copilot-chat/chat-fiabilite-2.test.ts — CHAT-FIABILITE-2 (constats de production du 07/12, 17 h 58).
// 1. Parcelle résolue par l'adresse → référence des outils de lieu suivants (même tour / tour précédent), jamais une
//    parcelle non confirmée ni un autre lieu ; point d'adresse quand le centre cadastral est introuvable (Paris).
// 2-3. DVF : position de la surface du bien dans la tranche (calculée), ventes de surface comparable, origine des distances.
// 4. Étude de marché : source du revenu médian, score « Équipements / services » de la carte.
// 6. Règle « autre lieu » jointe au rappel des données déjà obtenues.
// Échoue sur l'ancien code (modules absents, etudePourChat sans surface, pointVerifie sans repli).
// Node : node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --test <ce fichier>
/* eslint-disable @typescript-eslint/no-explicit-any -- index.ts est importé dynamiquement, sans types (test) */
import * as na from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  autreLieu, completerAvecParcelleReference, executerAvecParcelleReference, inseeVille, noterResultatOutil, parcelleDeConversation,
  parcelleReference, parcelleSureDepuisSortie, REGLE_AUTRE_LIEU, retenirParcelleConversation,
} from './agent/parcelle-reference.ts';
import { clarifierSourcesMarche, surfaceBienDuMessage } from './agent/sources-marche.ts';
import { distancesMesureesDepuis, etudePourChat, positionSurfaceBien } from '../_shared/marche/blocEtudeMarche.ts';
import { VERSION_ETUDE_MARCHE } from '../_shared/marche/version.ts';
import * as P from '../../../evals/copilot/fiabilite/fixtures/production-0712.ts';

// deno-lint-ignore no-explicit-any
const D = Deno as any;
const servir = D.serve;
D.serve = () => ({ finished: Promise.resolve(), shutdown: async () => {}, ref() {}, unref() {} });
// deno-lint-ignore no-explicit-any
let index: any;
try { index = await import('./index.ts'); } finally { D.serve = servir; }

const echec = async () => ({ lat: null, lon: null, echec: 'aucune_geometrie' });
const props = (nom: string): string[] => Object.keys((index.TOOLS as any[]).find((t) => t.name === nom)?.input_schema?.properties ?? {});
const copie = <T>(x: T): T => JSON.parse(JSON.stringify(x));

Deno.test('Constat 1 : seule une parcelle SÛRE est retenue (numéro reconnu, parcelle trouvée, score suffisant)', () => {
  na.equal(parcelleSureDepuisSortie(P.ADRESSE_PARIS)?.idu, '75116000DT0032');
  na.equal(parcelleSureDepuisSortie(P.ADRESSE_MONTREUIL), null);
  const voie = copie(P.ADRESSE_SAINT_CLOUD); voie.data.adresse.precision = 'street';
  na.equal(parcelleSureDepuisSortie(voie), null);
  const faible = copie(P.ADRESSE_SAINT_CLOUD); faible.data.adresse.score_confiance = 30;
  na.equal(parcelleSureDepuisSortie(faible), null);
  const sansParcelle = copie(P.ADRESSE_SAINT_CLOUD); (sansParcelle.data as any).parcelle = null; sansParcelle.status = 'partial';
  na.equal(parcelleSureDepuisSortie(sansParcelle), null);
});

Deno.test('Constat 1 (Paris) : le PPR reçoit la parcelle résolue dans le tour, le point vient de l’adresse si le cadastre échoue', async () => {
  const ctx: any = {};
  noterResultatOutil(ctx, 'get_parcelle_depuis_adresse', P.ADRESSE_PARIS);
  const { entree, trace } = completerAvecParcelleReference('get_ppr_detail', P.ENTREE_PPR_PARIS, ctx, props('get_ppr_detail'));
  na.equal(entree.parcel_id, '75116000DT0032');
  na.equal(entree.lat, P.ENTREE_PPR_PARIS.lat, 'coordonnées données par le modèle conservées telles quelles');
  na.equal(trace?.origine, 'adresse_resolue_ce_tour');
  na.match(String(trace?.source), /adresse dans ce tour/);
  const pv = await index.pointVerifie(entree, ctx, echec);
  na.deepEqual(pv, { lat: 48.863185, lon: 2.283408, origine: 'adresse_dans_parcelle', idu: '75116000DT0032' });
  // Sans parcelle résolue : comportement d'avant (aucun point, jamais les coordonnées du modèle).
  na.equal(await index.pointVerifie(P.ENTREE_PPR_PARIS, {}, echec), null);
});

Deno.test('Constat 1 : centre cadastral trouvé → il reste prioritaire sur le point d’adresse', async () => {
  const ctx: any = {};
  noterResultatOutil(ctx, 'get_parcelle_depuis_adresse', P.ADRESSE_PARIS);
  const pv = await index.pointVerifie(P.ENTREE_RISQUES_PARIS, ctx, async () => ({ lat: 48.8631, lon: 2.2835, echec: null }));
  na.equal(pv.origine, 'cadastre');
});

Deno.test('Constat 1 : jamais pour un autre lieu, jamais en écrasant une valeur, seulement dans les propriétés du schéma', () => {
  const ctx: any = {};
  noterResultatOutil(ctx, 'get_parcelle_depuis_adresse', P.ADRESSE_SAINT_CLOUD);
  for (const autre of [{ commune: 'Montreuil' }, { code_insee: '93048' }, { parcel_id: '64065000AI0001' }, { zip_code: '93100' }, { address: '12 parc de la Bérengère' }]) {
    const r = completerAvecParcelleReference('get_risks_georisques', autre, ctx, props('get_risks_georisques'));
    na.deepEqual(r.entree, autre, JSON.stringify(autre));
    na.equal(r.trace, null);
  }
  // Même lieu, autrement écrit : compatible.
  na.equal(completerAvecParcelleReference('get_etude_marche', { city: 'saint cloud', zip_code: '92210', project_type: 'logement' }, ctx, props('get_etude_marche')).entree.parcel_id, '92064000AC0030');
  // Outil hors liste : rien.
  na.equal(completerAvecParcelleReference('get_taxes_locales', {}, ctx, ['parcel_id']).trace, null);
  // Seules les propriétés déclarées par le schéma reçoivent une valeur.
  na.deepEqual(completerAvecParcelleReference('get_zonage_plu', {}, ctx, ['cadastral_ref']).entree, { cadastral_ref: '92064000AC0030' });
  na.deepEqual(completerAvecParcelleReference('get_zonage_plu', { lat: 1, lng: 2 }, ctx, ['cadastral_ref', 'lat', 'lng']).entree, { lat: 1, lng: 2, cadastral_ref: '92064000AC0030' });
  na.equal(autreLieu({ code_insee: '75056' }, { ...parcelleReference(ctxParis())!, }), null, 'Paris : 75056 = arrondissement 75116');
  na.equal(inseeVille('69383'), '69123');
});
function ctxParis(): any { const c: any = {}; noterResultatOutil(c, 'get_parcelle_depuis_adresse', P.ADRESSE_PARIS); return c; }

Deno.test('Constat 1 : une adresse NON confirmée dans le tour annule la parcelle (du tour ou du tour précédent)', () => {
  const ctx: any = {};
  retenirParcelleConversation(ctx, P.APPELS_CONVERSATION.parisSeul);
  na.equal(parcelleReference(ctx)?.origine, 'adresse_resolue_tour_precedent');
  noterResultatOutil(ctx, 'get_parcelle_depuis_adresse', P.ADRESSE_MONTREUIL);
  na.equal(parcelleReference(ctx), null);
  const { entree } = completerAvecParcelleReference('get_risks_georisques', {}, ctx, props('get_risks_georisques'));
  na.deepEqual(entree, {});
});

Deno.test('Constat 1 : tour précédent — reprise seulement si rien ne l’annule ; parcelle ouverte à l’écran prioritaire', () => {
  na.equal(parcelleDeConversation(P.APPELS_CONVERSATION.parisSeul)?.idu, '75116000DT0032');
  na.equal(parcelleDeConversation(P.APPELS_CONVERSATION.parisPuisAscainPuisMontreuil), null);
  na.equal(parcelleDeConversation(P.APPELS_CONVERSATION.parisPuisAscain), null);
  na.equal(parcelleDeConversation([]), null);
  const ouverte: any = { parcel: { id: 'x', cadastral_ref: '64065000AI0001' } };
  retenirParcelleConversation(ouverte, P.APPELS_CONVERSATION.parisSeul);
  na.equal(parcelleReference(ouverte), null);
  // Même tour : l'adresse demandée prime sur la parcelle ouverte.
  noterResultatOutil(ouverte, 'get_parcelle_depuis_adresse', P.ADRESSE_SAINT_CLOUD);
  na.equal(parcelleReference(ouverte)?.idu, '92064000AC0030');
});

Deno.test('Constat 1 : executerAvecParcelleReference mémorise l’adresse, complète l’outil suivant et trace la source', async () => {
  const ctx: any = {};
  await executerAvecParcelleReference('get_parcelle_depuis_adresse', { adresse: '6 parc' }, ctx, ['adresse'], async () => P.ADRESSE_SAINT_CLOUD);
  let recu: any = null;
  const sortie: any = await executerAvecParcelleReference('get_dvf_comparables', { commune: 'Saint-Cloud' }, ctx, props('get_dvf_comparables'), async (e) => { recu = e; return { status: 'ok', data: { a: 1 } }; });
  na.equal(recu.parcel_id, '92064000AC0030');
  na.equal(sortie.data.a, 1);
  na.equal(sortie.data.parcelle_reference.idu, '92064000AC0030');
  // Le point d'appel unique de copilot-chat passe bien par là, et le DVF transmet le point vérifié.
  const src = readFileSync(new URL('./index.ts', import.meta.url), 'utf8');
  na.match(src, /return await executerAvecParcelleReference\(name, input, ctx, proprietes, \(entree\) => executeToolLieu\(/);
  na.match(src, /retenirParcelleConversation\(effectiveContext, await appelsLieu\)/);
  const dvf = src.slice(src.indexOf('async function toolDvfComparables('), src.indexOf('async function toolRisksGeorisques('));
  na.match(dvf, /const pv = await pointVerifie\(input, ctx\);/);
  na.match(dvf, /lat: pv\?\.lat \?\? ref\.lat/);
});

const etude = (centreOrigine: 'point' | 'centre_commune' = 'point', surfacesVentes: number[] | null = [12, 25, 40, 55, 60, 64, 66, 69, 69, 72, 80, 95, 130, 160, 185, 210, 250]) => ({
  version: VERSION_ETUDE_MARCHE, perimetre: { centreOrigine }, reference: { type: 'Appartement' },
  parType: { ancien: { Appartement: { transactions: 17, surfaceMin: 12, surfaceMax: 250, surfaceMediane: 69, ...(surfacesVentes ? { surfacesVentes } : {}) }, Maison: { transactions: 0 } }, neuf: {} },
});

Deno.test('Constat 2 : 200 m² dans 12–250 m² → « DANS la tranche », ventes ±25 % comptées ; hors tranche dit seulement hors tranche', () => {
  const p = positionSurfaceBien(etude().parType.ancien.Appartement, 200)!;
  na.equal(p.position, 'dans_la_tranche');
  na.equal(p.ventesComparables, 4);
  na.deepEqual(p.bornesComparables, { min: 150, max: 250 });
  na.doesNotMatch(String(p.texte), /HORS/);
  na.match(String(p.texte), /DANS la tranche.*4 ventes de surface comparable \(150 m² à 250 m², ±25 %\) sur 17/);
  na.match(String(p.texte), /peu représentatif/);
  na.equal(positionSurfaceBien(etude().parType.ancien.Appartement, 300)!.position, 'au_dessus_de_la_tranche');
  na.equal(positionSurfaceBien(etude().parType.ancien.Appartement, 8)!.position, 'sous_la_tranche');
  // Étude d'une version antérieure (sans surfaces) : rien n'est compté, et c'est dit.
  const ancienne = positionSurfaceBien(etude('point', null).parType.ancien.Appartement, 200)!;
  na.equal(ancienne.ventesComparables, null);
  na.match(String(ancienne.texte), /non calculé/);
  na.equal(positionSurfaceBien(etude().parType.ancien.Appartement, null), null);
  const ch: any = etudePourChat(etude(), { surfaceBien: 200 });
  na.equal(ch.parType.ancien.Appartement.positionSurfaceBien.position, 'dans_la_tranche');
  na.equal('positionSurfaceBien' in ch.parType.ancien.Maison, false);
  na.match(ch.consigne, /positionSurfaceBien/);
  na.equal('positionSurfaceBien' in (etudePourChat(etude()) as any).parType.ancien.Appartement, false, 'sans surface : sortie d’avant');
});

Deno.test('Constat 2 : surface du bien lue dans la question, une seule valeur', () => {
  na.equal(surfaceBienDuMessage(P.QUESTION_SAINT_CLOUD), 200);
  na.equal(surfaceBienDuMessage('un T3 de 68,5 m² à Lyon'), 68.5);
  na.equal(surfaceBienDuMessage('1 200 m2 de terrain'), 1200);
  na.equal(surfaceBienDuMessage('80 m² ou 120 m² ?'), null);
  na.equal(surfaceBienDuMessage('dans un rayon de 500 m'), null);
  na.equal(surfaceBienDuMessage(undefined), null);
});

Deno.test('Constat 3 : origine des distances dite, « proches de votre adresse » interdit hors point du bien', () => {
  na.match(String(distancesMesureesDepuis('centre_commune')), /centre de la commune, pas depuis l’adresse/);
  na.match(String(distancesMesureesDepuis('point')), /point du bien/);
  na.equal(distancesMesureesDepuis(null), null);
  const ch: any = etudePourChat(etude('centre_commune'));
  na.match(ch.distancesMesureesDepuis, /centre de la commune/);
  na.match(ch.consigne, /proches de votre adresse/);
});

Deno.test('Constat 4 (Saint-Cloud) : revenu médian et score d’équipements avec la même source que la carte', () => {
  const entree = copie(P.MARCHE_SAINT_CLOUD);
  const d: any = clarifierSourcesMarche(entree);
  na.deepEqual(entree, P.MARCHE_SAINT_CLOUD, 'entrée non modifiée');
  na.match(d.avertissements[0], /^Table FiLoSoFi détaillée sans ligne pour la commune 92064 : le revenu médian \(57 540 €\) vient de la base socio-économique communale INSEE\.$/);
  na.equal(d.avertissements[1], P.MARCHE_SAINT_CLOUD.avertissements[1]);
  na.match(d.demographie_insee.revenu_median_source_libelle, /socio-économique/);
  na.equal(d.a_citer.equipements_services.valeur, 100);
  na.match(d.a_citer.equipements_services.note, /95\/100, avant bonus/);
  na.match(d.equipements_bpe.score_libelle, /brut/);
  na.equal(d.a_citer.revenu_median.valeur, 57540);
  na.match(d.regle_citation, /présentes dans cette sortie/);
  // Revenu FiLoSoFi réel : l'avertissement (s'il existe) n'est pas réécrit.
  const f: any = clarifierSourcesMarche({ demographie_insee: { revenu_median: 25000, revenu_median_source: 'filosofi' }, avertissements: ['Aucune donnée FiLoSoFi pour la commune 1'] });
  na.equal(f.avertissements[0], 'Aucune donnée FiLoSoFi pour la commune 1');
  na.equal(clarifierSourcesMarche(undefined), undefined);
});

Deno.test('Constat 6 : la règle « autre lieu » accompagne le rappel des données déjà obtenues', () => {
  na.match(REGLE_AUTRE_LIEU, /autre adresse, une autre parcelle ou une autre commune/);
  na.match(REGLE_AUTRE_LIEU, /n'écris pas « je dispose déjà des données de … »/);
  const src = readFileSync(new URL('./index.ts', import.meta.url), 'utf8');
  na.match(src, /'# DONNÉES DÉJÀ OBTENUES DANS CETTE CONVERSATION',[\s\S]{0,900}REGLE_AUTRE_LIEU,/);
});

Deno.test('Jamais « conforme » dans les textes ajoutés', () => {
  for (const t of [REGLE_AUTRE_LIEU, JSON.stringify(clarifierSourcesMarche(copie(P.MARCHE_SAINT_CLOUD))), JSON.stringify(etudePourChat(etude('centre_commune'), { surfaceBien: 200 }))]) {
    na.doesNotMatch(t, /conforme/i);
  }
});
