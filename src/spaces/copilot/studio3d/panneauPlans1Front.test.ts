// src/spaces/copilot/studio3d/panneauPlans1Front.test.ts
// PANNEAU-PLANS-1 — le panneau latéral (Espace 3D) hérite de la mission à la carte livrée : Prog. et Volume faits, onglets
// « Maquette 3D et coût travaux » / « Plans de principe cotés » (« Livré dans la mission », défilement jusqu'au livrable,
// fichiers déjà listés dans la réponse), commande du Studio présentée comme un complément ; contraste du bouton
// « Produire le dossier de plans » ; sans mission lisible : comportement d'avant. Sans réseau ni navigateur.
// Lancement : node --import ./scripts/crochets-tests.mjs --test src/spaces/copilot/studio3d/panneauPlans1Front.test.ts
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
import path from 'node:path';
import { calculerParcours, sourcesVides } from '../../../lib/studio/parcours.ts';
import { assemblerSourcesEcran } from './parcoursEcran.ts';
import {
  allerAuLivrableMission, heriterMission, missionDuMessage, missionLivreeDesMessages, ongletMissionPanneau, rubriqueLivrable,
  TITRE_COUT_MISSION, TITRE_LIVRE_MISSION, TITRE_PLANS_MISSION, TITRE_STUDIO_PLANS,
} from './missionLivree.ts';
import { COULEUR_ETAPE_BIM, etapeBim } from './bim/bimChat.ts';
import { COULEUR_ETAPE_PLANS, etapePlans } from './bim/parcoursBim.ts';

const ICI = path.dirname(fileURLToPath(import.meta.url));
const RACINE = path.resolve(ICI, '../../../..');
const FIXTURE = JSON.parse(readFileSync(new URL('../rendu/__fixtures__/mission-ascain-a4f9f4c4-blocs-2026-12-15.json', import.meta.url), 'utf8')) as {
  mimmoza_blocs: { version: number; blocs: Record<string, unknown>[] };
};
const MC = 'mc-be1b31ac-d208-4580-af17-ef642d0b0634';
/** Mission du 18/12, 16 h (capture d'Albé) : M01, M06, M07, M08, M09, M12a, M12b… livrés, M13b remboursé. */
const ETAPES_18_12 = [
  ['M01', 'Identification foncière et cadastre', 'termine'], ['M03', 'Urbanisme et PLU', 'termine'], ['M04', 'Risques', 'termine'],
  ['M05', 'Étude de marché', 'termine'], ['M06', 'Programme et faisabilité', 'termine'], ['M07', 'Maquette 3D et volumétrie', 'termine'],
  ['M13', 'Bilan promoteur', 'termine'], ['M18', 'Brochure commerciale (hors images)', 'termine'], ['M08', 'Plans de principe cotés', 'termine'],
  ['M09', 'Maquette BIM (IFC)', 'termine'], ['M12a', 'Chiffrage par corps d\'état', 'termine'], ['M12b', 'DPGF', 'termine'],
  ['M13b', 'Trésorerie et TRI', 'echec'], ['M17', 'Dossier banque', 'termine'],
] as const;
const DOSSIER = 'u/missions/plans-maquette/fnv1a32-00000000';
const media = (f: string) => ({ seau: 'bim-livrables', chemin: `${DOSSIER}/${f}` });
/** Blocs de livrables de la réponse, même forme que celle reçue le 18/12 (chemins fictifs). */
const BLOCS_LIVRABLES = [
  { type: 'liste_documents', titre: 'Plans de principe — fichier', documents: [{ id: 'm:plans.pdf', media: media('plans-de-principe.pdf'), titre: 'Plans de principe cotés (3 planches)', format: 'PDF', statut: 'pret', tailleOctets: 61011, versionSource: null }] },
  { type: 'apercu_plan', titre: 'Plans de principe (aperçu)', media: media('plan-RDC.svg'), niveaux: [{ id: 'n0', media: media('plan-RDC.svg'), libelle: 'Rez-de-chaussée' }], livrableId: 'm:plans', versionSource: null },
  { type: 'liste_documents', titre: 'Maquette BIM — fichier', documents: [{ id: 'm:bim.ifc', media: media('maquette-bim.ifc'), titre: 'Maquette BIM (IFC 4) — LOD 200 indicatif', format: 'IFC', statut: 'pret', tailleOctets: 369375, versionSource: null }] },
  { type: 'apercu_bim', titre: 'Maquette BIM (IFC 4)', ifc: media('maquette-bim.ifc'), apercu: null, livrableId: 'm:ifc', versionSource: null },
  { type: 'liste_documents', titre: 'DPGF — fichier', documents: [{ id: 'm:dpgf.xlsx', media: media('dpgf.xlsx'), titre: 'DPGF (classeur Excel)', format: 'XLSX', statut: 'pret', tailleOctets: 62815, versionSource: null }] },
  { type: 'liste_documents', titre: 'Dossier banque', documents: [{ id: 'm:banque.pdf', media: media('banque.pdf'), titre: 'Dossier de financement', format: 'PDF', statut: 'pret', tailleOctets: 1000, versionSource: null }] },
];
const carre = (i: number) => {
  const x0 = -1.58 + i * 0.00065, y0 = 43.31;
  return { type: 'Feature', properties: { idu: `64065000AI000${i + 1}` }, geometry: { type: 'Polygon', coordinates: [[[x0, y0], [x0 + 0.00065, y0], [x0 + 0.00065, y0 + 0.00043], [x0, y0 + 0.00043], [x0, y0]]] } };
};
const carteM07 = {
  type: 'maquette_3d', libelle: 'Ouvrir la maquette 3D', evenement: 'mimmoza:ouvrir-maquette-3d', module: 'M07',
  proposition: {
    version: 'm07-maquette/1', titre: 'Proposition Mimmoza — Ascain, parcelles 64065000AI0001 + 64065000AI0002',
    parcelles: ['64065000AI0001', '64065000AI0002'], commune: 'Ascain', code_insee: '64065', parcelles_geo: [carre(0), carre(1)],
    regles: { hauteur_max_m: 7, point_mesure: 'egout', niveaux_max: null, emprise_sol_max_pct: 40, recul_voie_m: null, recul_limites_m: 4, pleine_terre_min_pct: null, mixite_sociale_pct: null },
    programme: { nb_logements: 12, typologies: null, niveaux: null, nb_lls: null },
    sources: ['hauteur maximale 7 m (à l’égout) lue par M03'],
  },
};
type Etapes = readonly (readonly [string, string, string])[];
const reponse = (o: { etapes?: Etapes; carte?: unknown; livrables?: boolean } = {}) => ({
  id: 'msg-mission-18-12', role: 'assistant' as const, status: 'complete', text: 'La mission est exécutée et débitée.',
  toolCalls: [{ id: 'tc', name: 'mission_carte', status: 'success', output: { status: 'ok', data: {
    kind: 'mission_carte_v1',
    mimmoza_blocs: { ...FIXTURE.mimmoza_blocs, blocs: [
      ...FIXTURE.mimmoza_blocs.blocs.map((b) => (b.type === 'progression_taches'
        ? { ...b, etapes: (o.etapes ?? ETAPES_18_12).map(([code, libelle, statut]) => ({ id: `${MC}-${code}`, libelle, statut, detail: statut === 'echec' ? 'Panne : remboursé.' : 'Livrable livré et vérifié.' })) }
        : b)),
      ...(o.livrables === false ? [] : BLOCS_LIVRABLES),
    ] },
    ...(o.carte === null ? {} : { maquette_3d: o.carte ?? carteM07 }),
  } } }],
});
const question = { id: 'msg-q', role: 'user' as const, status: 'complete', text: 'Je valide la mission : 14 module(s).', toolCalls: [] };
const AVANT_BLOQUE = { volume: 'a_faire' };

test('capture du 18/12 : le parcours du panneau hérite de la mission (Terrain, Prog., Volume faits ; plus « Faites d’abord le volume 3D »)', () => {
  const messages = [question, reponse()];
  const mission = missionLivreeDesMessages(messages);
  assert.ok(mission);
  const p = calculerParcours(heriterMission(assemblerSourcesEcran({ messages: messages as never, conversationId: 'c1', typeChoisi: null, missions: [], travaux: [], parcelle: null, brief: null, film: null, visite: null }), mission));
  const statut = (cle: string) => p.etapes.find((e) => e.cle === cle)?.statut;
  assert.deepEqual([statut('terrain'), statut('conception'), statut('volume')], ['fait', 'fait', 'fait']);
  // Les étapes d'avant (Studio) seraient « bloquées » sans volume : l'onglet de la mission ne l'est jamais.
  for (const [quoi, avant] of [['plans', etapePlans([], AVANT_BLOQUE.volume)], ['cout', etapeBim(null, AVANT_BLOQUE.volume)]] as const) {
    assert.equal(avant.statut, 'bloquee', 'constat : onglet d’avant bloqué');
    const o = ongletMissionPanneau(mission, quoi, avant);
    assert.ok(o);
    assert.equal(o.etape.statut, 'fait');
    assert.equal(o.etape.raison, null);
    assert.doesNotMatch(o.etape.resume, /Faites d’abord/);
    assert.match(o.etape.resume, new RegExp(`^${TITRE_LIVRE_MISSION} : `));
  }
});

test('onglets renommés et livrables rangés : plans (M08, PDF) ; maquette 3D et coût (M09, M12a, M12b ; IFC, XLSX) ; dossier banque ailleurs', () => {
  const m = missionDuMessage(reponse())!;
  const plans = ongletMissionPanneau(m, 'plans', etapePlans([], 'fait'))!;
  const cout = ongletMissionPanneau(m, 'cout', etapeBim(null, 'fait'))!;
  assert.equal(plans.etape.titre, TITRE_PLANS_MISSION);
  assert.equal(plans.etape.libelleCourt, 'Plans de principe cotés');
  assert.equal(cout.etape.titre, TITRE_COUT_MISSION);
  assert.equal(cout.etape.libelleCourt, 'Maquette 3D et coût travaux');
  assert.equal(plans.etape.couleur, COULEUR_ETAPE_PLANS, 'couleur de l’étape conservée');
  assert.deepEqual(plans.livraison?.modules.map((x) => x.code), ['M08']);
  assert.deepEqual(cout.livraison?.modules.map((x) => x.code), ['M09', 'M12a', 'M12b']);
  assert.deepEqual(plans.livraison?.documents.map((d) => d.format), ['PDF']);
  assert.deepEqual(cout.livraison?.documents.map((d) => d.format), ['IFC', 'XLSX']);
  assert.equal(plans.livraison?.documents[0]?.media?.chemin, `${DOSSIER}/plans-de-principe.pdf`);
  assert.equal(plans.livraison?.messageId, 'msg-mission-18-12');
  assert.deepEqual(plans.livraison?.sections, ['Plans de principe cotés', 'Plans de principe — fichier', 'Plans de principe (aperçu)']);
  assert.ok(cout.livraison?.sections.includes('Maquette BIM — fichier'));
  assert.ok(![...plans.livraison!.documents, ...cout.livraison!.documents].some((d) => d.titre === 'Dossier de financement'), 'dossier banque : ni plans ni coût');
  assert.equal(rubriqueLivrable('Plans de principe — fichier', 'PDF'), 'plans');
  assert.equal(rubriqueLivrable('Chiffrage par corps d’état', null), 'cout');
  assert.equal(rubriqueLivrable('', 'DXF'), 'plans');
  assert.equal(rubriqueLivrable('Dossier banque', 'PDF'), null);
});

test('maquette livrée mais module non livré : jamais « bloquée » ; un chiffrage / des plans du Studio gardent leur état', () => {
  const sansPlans = missionDuMessage(reponse({ etapes: ETAPES_18_12.filter(([c]) => !['M08', 'M09', 'M12a', 'M12b'].includes(c)), livrables: false }))!;
  const p = ongletMissionPanneau(sansPlans, 'plans', etapePlans([], 'a_faire'))!;
  assert.equal(p.etape.statut, 'a_faire');
  assert.equal(p.livraison, null);
  assert.match(p.etape.resume, /Non commandé dans la mission/);
  assert.equal(p.etape.titre, TITRE_PLANS_MISSION);
  const studio = { cle: 'plans' as const, titre: 'Plans d’architecte', libelleCourt: 'Plans', couleur: COULEUR_ETAPE_PLANS, statut: 'fait' as const, resume: 'Dossier de plans (PDF) tiré de la même maquette que le BIM, 4 fichier(s).', raison: null };
  const garde = ongletMissionPanneau(sansPlans, 'plans', studio)!;
  assert.equal(garde.etape.statut, 'fait');
  assert.equal(garde.etape.resume, studio.resume);
  assert.equal(garde.etape.titre, TITRE_PLANS_MISSION);
  const aRefaire = { ...etapeBim(null, 'fait'), statut: 'a_faire' as const, aRefaire: true };
  assert.equal(ongletMissionPanneau(sansPlans, 'cout', aRefaire)?.etape.aRefaire, true, '« à mettre à jour » du Studio conservé');
});

test('sans mission lisible (ou sans maquette M07 livrée) : onglets d’avant, à l’identique', () => {
  const avant = etapePlans([], 'a_faire');
  assert.equal(ongletMissionPanneau(null, 'plans', avant), null);
  assert.equal(ongletMissionPanneau(null, 'cout', etapeBim(null, null)), null);
  assert.equal(missionLivreeDesMessages([question, { id: 'a', role: 'assistant' as const, status: 'complete', text: 'Bonjour', toolCalls: [] }]), null);
  assert.equal(ongletMissionPanneau(missionDuMessage(reponse({ carte: null })), 'plans', avant), null, 'M07 sans maquette dessinable');
  const m07Echec = missionDuMessage(reponse({ etapes: ETAPES_18_12.map(([c, l, s]) => [c, l, c === 'M07' ? 'echec' : s] as const) }));
  assert.equal(ongletMissionPanneau(m07Echec, 'plans', avant), null, 'M07 non livré');
  // Onglet d'avant inchangé (titres, statut, raison).
  assert.equal(avant.titre, 'Plans d’architecte');
  assert.equal(avant.libelleCourt, 'Plans');
  assert.equal(avant.raison, 'Faites d’abord le volume 3D');
  assert.equal(etapeBim(null, null).libelleCourt, 'BIM €');
  // Le panneau ne remplace l'onglet et son écran QUE si la mission en donne un.
  const panneau = readFileSync(new URL('./JarvisDraftPanel.tsx', import.meta.url), 'utf8');
  assert.match(panneau, /etape: ongletCout\?\.etape \?\? etapeBimEcran,/);
  assert.match(panneau, /ecran: ongletCout \? <LivraisonMissionOnglet [^\n]*>\{ecranBim\}<\/LivraisonMissionOnglet> : ecranBim,/);
  assert.match(panneau, /etape: ongletPlans\?\.etape \?\? etapePlansEcran,/);
  assert.match(panneau, /ecran: ongletPlans \? <LivraisonMissionOnglet [^\n]*>\{ecranPlans\}<\/LivraisonMissionOnglet> : ecranPlans,/);
  assert.match(panneau, /const missionFil = useMemo\(\(\) => missionLivreeDesMessages\(messages as never\), \[messages\]\);/);
});

test('« Voir dans la conversation » : défile jusqu’au livrable DANS la réponse de la mission, repère après repère', () => {
  const vus: string[] = [];
  const section = (titre: string) => ({ getAttribute: () => titre, scrollIntoView: () => { vus.push(titre); }, classList: { add() {}, remove() {} }, focus() {} });
  const message = { closest: () => message, querySelectorAll: () => [section('Identification foncière'), section('Plans de principe — fichier')] };
  const requetes: string[] = [];
  const racine = { querySelector: (s: string) => { requetes.push(s); return message; }, querySelectorAll: () => [] };
  assert.equal(allerAuLivrableMission({ messageId: 'msg-mission-18-12', sections: ['Plans de principe cotés', 'Plans de principe — fichier'] }, racine as never), true);
  assert.deepEqual(requetes, ['[data-message-id="msg-mission-18-12"]']);
  assert.deepEqual(vus, ['Plans de principe — fichier']);
  assert.equal(allerAuLivrableMission({ messageId: null, sections: ['Plans de principe cotés'] }, { querySelector: () => null, querySelectorAll: () => [] } as never), false);
  assert.equal(allerAuLivrableMission({ messageId: 'x', sections: ['A'] }, null), false);
  assert.match(readFileSync(new URL('../components/CopilotMessage.tsx', import.meta.url), 'utf8'), /className="copilot-message copilot-message--assistant" data-message-id=\{message\.id\}/);
});

/** Contraste WCAG 2.x entre deux couleurs #rrggbb. */
function contraste(a: string, b: string): number {
  const lum = (h: string) => {
    const [r, g, bl] = [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * bl;
  };
  const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
}

test('« Produire le dossier de plans » lisible : texte blanc imposé dans le dossier de l’Espace 3D, contraste WCAG AA', () => {
  assert.ok(contraste('#ffffff', COULEUR_ETAPE_PLANS) >= 4.5, `plans : ${contraste('#ffffff', COULEUR_ETAPE_PLANS).toFixed(2)}`);
  assert.ok(contraste('#ffffff', COULEUR_ETAPE_BIM) >= 4.5, `BIM : ${contraste('#ffffff', COULEUR_ETAPE_BIM).toFixed(2)}`);
  assert.ok(contraste('#5745a8', COULEUR_ETAPE_PLANS) < 3, 'constat : violet du dossier sur vert foncé, illisible');
  const css = readFileSync(new URL('./bim/Bim.css', import.meta.url), 'utf8');
  const regle = /\.jarvis-dossier \.mzbim__btn\.is-primaire,\s*\.jarvis-dossier \.mzbim__btn\.is-primaire:hover,[^{]*\{([^}]*)\}/.exec(css);
  assert.ok(regle, 'règle du bouton principal dans le dossier (survol compris)');
  assert.match(regle[1], /color: #fff !important/);
  assert.match(regle[1], /background: var\(--etape\) !important/);
  assert.match(readFileSync(new URL('./bim/EcranPlansArchitecte.tsx', import.meta.url), 'utf8'), /className="mzbim__btn is-primaire"[^>]*>Produire le dossier de plans</);
});

// ── Rendu (esbuild → react-dom/server), client Supabase remplacé par un objet vide ──
async function chargerComposants() {
  const require = createRequire(import.meta.url);
  const esbuild = require('esbuild') as typeof import('esbuild');
  const entree = `export { ParcoursPanneau } from ${JSON.stringify(path.join(ICI, 'ParcoursGuide.tsx'))};
export { LivraisonMissionOnglet } from ${JSON.stringify(path.join(ICI, 'bim', 'LivraisonMissionOnglet.tsx'))};`;
  const r = esbuild.buildSync({
    stdin: { contents: entree, resolveDir: ICI, loader: 'ts' }, bundle: true, write: false, format: 'esm', platform: 'node', jsx: 'automatic',
    external: ['react', 'react-dom', 'react/jsx-runtime', 'lucide-react'], loader: { '.css': 'empty' }, logLevel: 'silent',
    alias: { '@/lib/supabaseClient': path.join(ICI, '__fixtures__', 'supabase-vide.panneau-plans-1.ts') },
  });
  const dossier = path.join(RACINE, 'node_modules', '.cache', 'panneau-plans-1');
  mkdirSync(dossier, { recursive: true });
  const fichier = path.join(dossier, 'panneau.mjs');
  writeFileSync(fichier, r.outputFiles[0].text);
  const m = await import(pathToFileURL(fichier).href) as typeof import('./ParcoursGuide.tsx') & typeof import('./bim/LivraisonMissionOnglet.tsx');
  const react = await import('react');
  const serveur = await import('react-dom/server');
  return { m, h: react.createElement, rendre: serveur.renderToStaticMarkup };
}
const texte = (html: string) => html.replace(/<[^>]+>/g, ' ').replace(/&#x27;|&#39;/g, '’').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/\s+/g, ' ');

test('panneau : onglet « Plans de principe cotés » — « Livré dans la mission », Voir dans la conversation, PDF, puis le Studio (sans « bloquée »)', async () => {
  const { m, h, rendre } = await chargerComposants();
  const messages = [question, reponse()];
  const mission = missionLivreeDesMessages(messages)!;
  const p = calculerParcours(heriterMission(sourcesVides('image'), mission));
  const plans = ongletMissionPanneau(mission, 'plans', etapePlans([], 'fait'))!;
  const cout = ongletMissionPanneau(mission, 'cout', etapeBim(null, 'fait'))!;
  const ecranStudio = h('p', null, 'ÉCRAN DU STUDIO');
  const bim = {
    etape: cout.etape, ecran: h(m.LivraisonMissionOnglet, { livraison: cout.livraison, titreStudio: 'Chiffrage', couleur: cout.etape.couleur }, ecranStudio),
    plans: { etape: plans.etape, ecran: h(m.LivraisonMissionOnglet, { livraison: plans.livraison, titreStudio: TITRE_STUDIO_PLANS, couleur: plans.etape.couleur }, ecranStudio) },
  };
  const html = rendre(h(m.ParcoursPanneau, { parcours: p, active: 'plans', bim }));
  const t = texte(html);
  assert.match(t, /Plans de principe cotés Fait/);
  assert.match(t, /Livré dans la mission/);
  assert.match(t, /Voir dans la conversation/);
  assert.match(t, /Télécharger PDF · Plans de principe cotés \(3 planches\)/);
  assert.match(t, new RegExp(`${TITRE_STUDIO_PLANS.replace(/[()]/g, '\\$&')} Facultatif`));
  assert.ok(t.indexOf('Livré dans la mission') < t.indexOf('ÉCRAN DU STUDIO'), 'la livraison de la mission d’abord, le Studio en dessous');
  assert.doesNotMatch(t, /Bloquée|Faites d’abord le volume 3D/);
  assert.match(html, /mz-parcours__onglet-libelle mz-parcours__onglet-libelle--long" aria-hidden="true">Plans de principe cotés</);
  assert.match(html, /aria-hidden="true">Maquette 3D et coût travaux</);
  assert.doesNotMatch(html, />BIM €</);
  // Onglets 2 et 3 faits (coche), pas de cadenas.
  assert.match(html, /is-fait[^"]*" title="2\. Programme &amp; conception — Fait"/);
  assert.match(html, /is-fait[^"]*" title="3\. Volume 3D — Fait"/);
  // Sans livraison (module non commandé) : l'écran du Studio seul, sous son intertitre.
  const sans = texte(rendre(h(m.LivraisonMissionOnglet, { livraison: null, titreStudio: TITRE_STUDIO_PLANS, couleur: COULEUR_ETAPE_PLANS }, ecranStudio)));
  assert.doesNotMatch(sans, /Livré dans la mission|Facultatif/);
  assert.match(sans, /Dossier complet par le Studio \(sur le PC\) ÉCRAN DU STUDIO/);
});

test('sans mission : panneau d’avant (onglets « BIM € » et « Plans », Plans bloqué tant que le volume n’est pas fait)', async () => {
  const { m, h, rendre } = await chargerComposants();
  const p = calculerParcours(sourcesVides('image'));
  const bim = { etape: etapeBim(null, null), ecran: h('p', null, 'BIM'), plans: { etape: etapePlans([], null), ecran: h('p', null, 'PLANS') } };
  const html = rendre(h(m.ParcoursPanneau, { parcours: p, active: 'plans', bim }));
  const t = texte(html);
  assert.match(t, /Plans d’architecte Bloquée/);
  assert.match(t, /Faites d’abord le volume 3D/);
  assert.match(html, /aria-hidden="true">BIM €</);
  assert.match(html, /class="mz-parcours__onglet-libelle" aria-hidden="true">Plans</);
  assert.doesNotMatch(t, /Livré dans la mission/);
});
