// supabase/functions/copilot-chat/agent/projet-contexte.test.ts
// T1.7 (01/12/2026) — Mimmo branché sur le cœur de projet : résolution du projet du message (dont le cas réel d'Albé :
// adresse à Saint-Cloud alors que l'opération Ascain était active), rattachement, création par le code de projet-core-v1,
// bilan de l'étude la plus récente filtrée par propriétaire, premier bilan du moteur unique avec hypothèses marquées.
// Données SYNTHÉTIQUES. Deno : deno test --no-lock --no-check -A <ce fichier>
// Node : node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --test <ce fichier>
/* eslint-disable @typescript-eslint/no-explicit-any -- lecture libre des sorties d'outils dans les assertions */
// deno-lint-ignore-file no-explicit-any
import * as na from 'node:assert/strict';
import {
  accordCreation, createurProjet, executerProjetBilan, executerProjetChoisir, hypothesesPremierBilan, inseeDeIdu, lecteurEtatCore,
  type EtudeLue, type ProjetResume, QUESTION_PROJET, resoudreProjet, resumeGraphe,
} from './projet-contexte.ts';
import { calculerBilanUnique, chargeFonciereMaximale } from '../../_shared/finance/bilan/mod.ts';
import { traiterRequete } from '../../projet-core-v1/handler.ts';
import { fauxClient, nouvelleBase } from '../../projet-core-v1/tests/faux-client.ts';
import { lireProjet } from '../../_shared/projet/depot.ts';

const ASCAIN: ProjetResume = { id: '00000000-0000-4000-8000-00000000a5c1', nom: 'Les Palombes', commune_nom: 'Ascain', commune_insee: '64065', parcelles_idu: ['64065000AB0001'], statut: 'brouillon', maj_le: '2026-11-28T10:00:00Z' };
const STCLOUD: ProjetResume = { id: '00000000-0000-4000-8000-0000005c1d00', nom: 'Résidence du Parc', commune_nom: 'Saint-Cloud', commune_insee: '92064', parcelles_idu: ['92064000AC0030'], statut: 'brouillon', maj_le: '2026-11-20T10:00:00Z' };
const LYON: ProjetResume = { id: '00000000-0000-4000-8000-0000000017e0', nom: 'Confluence lot 3', commune_nom: 'Lyon', commune_insee: '69123', parcelles_idu: [], statut: 'brouillon', maj_le: '2026-11-10T10:00:00Z' };

Deno.test('T1.7 — résolution : le cas réel (adresse à Saint-Cloud, Ascain actif) donne UNE question avec les projets', () => {
  const r = resoudreProjet({ rattacheId: ASCAIN.id, projets: [ASCAIN, LYON], message: 'Fais-moi l’étude du 6 parc de la Bérengère à Saint-Cloud.' });
  na.equal(r.etat, 'ambigu');
  na.equal(r.question, QUESTION_PROJET);
  na.equal(QUESTION_PROJET, 'De quel projet parlez-vous ?');
  na.deepEqual(r.choix!.map((c) => c.nom), ['Les Palombes', 'Confluence lot 3']);
  // Même cas, signalé par la parcelle ouverte dans la page (chaîne promoteur) au lieu du message.
  const p = resoudreProjet({ rattacheId: ASCAIN.id, projets: [ASCAIN, STCLOUD], message: 'Lance l’étude de faisabilité.', lieu: { idu: '92064000AC0030' } });
  na.equal(p.etat, 'ambigu');
  na.equal(p.choix![0].nom, 'Les Palombes');
  na.ok(p.choix!.some((c) => c.nom === 'Résidence du Parc'));
});

Deno.test('T1.7 — résolution : projet nommé, rattachement stable, parcelle de la page, aucun projet', () => {
  // « Reprends le projet de Saint-Cloud » retrouve le projet par sa commune (ou son nom).
  const r = resoudreProjet({ rattacheId: ASCAIN.id, projets: [ASCAIN, STCLOUD], message: 'Reprends le projet de Saint-Cloud.' });
  na.equal(r.etat, 'designe'); na.equal(r.projet!.id, STCLOUD.id); na.match(r.raison, /rattacher avant d’agir/);
  na.equal(resoudreProjet({ rattacheId: null, projets: [ASCAIN, STCLOUD], message: 'Où en est la résidence du parc ?' }).projet!.id, STCLOUD.id);
  // Rattaché, rien ne le contredit.
  const s = resoudreProjet({ rattacheId: ASCAIN.id, projets: [ASCAIN, STCLOUD], message: 'Ajoute un étage au bâtiment A.', lieu: { insee: '64065' } });
  na.equal(s.etat, 'rattache'); na.equal(s.projet!.id, ASCAIN.id);
  // Non rattaché, la parcelle de la page désigne le projet de sa commune.
  na.equal(resoudreProjet({ rattacheId: null, projets: [ASCAIN, STCLOUD], message: 'Et la marge ?', lieu: { idu: '64065000AB0001' } }).projet!.id, ASCAIN.id);
  // « mon projet » sans dire lequel, plusieurs projets → question ; un seul projet → celui-là.
  na.equal(resoudreProjet({ rattacheId: null, projets: [ASCAIN, STCLOUD], message: 'Montre-moi mon projet.' }).etat, 'ambigu');
  na.equal(resoudreProjet({ rattacheId: null, projets: [ASCAIN], message: 'Montre-moi mon projet.' }).etat, 'designe');
  // Nouveau terrain sans projet nommé : pas de question forcée, création proposée.
  na.equal(resoudreProjet({ rattacheId: null, projets: [ASCAIN], message: 'J’ai trouvé un terrain de 2 400 m², que construire ?' }).etat, 'non_rattache');
  na.equal(resoudreProjet({ rattacheId: null, projets: [], message: 'Montre-moi mon projet.' }).etat, 'aucun_projet');
  na.equal(inseeDeIdu('92064000AC0030'), '92064');
  na.equal(inseeDeIdu('FICTIF'), null);
});

Deno.test('T1.7 — projet_choisir : rattacher (projet de l’utilisateur seulement), chercher, créer sur demande seulement', async () => {
  let rattache: string | null = null;
  let crees = 0;
  const deps = {
    listerProjets: () => Promise.resolve([ASCAIN, STCLOUD]),
    rattacher: (id: string) => { rattache = id; return Promise.resolve(); },
    creer: (c: { nom: string }) => { crees++; return Promise.resolve({ projet: { ...LYON, id: '00000000-0000-4000-8000-00000000c0de', nom: c.nom }, version: { id: 'v1', n: 1 } }); },
  };
  const ok = await executerProjetChoisir({ projet_id: STCLOUD.id }, deps, { texteRecu: 'le premier' });
  na.equal(ok.status, 'ok'); na.equal(rattache, STCLOUD.id);
  const autre = await executerProjetChoisir({ projet_id: '00000000-0000-4000-8000-0000000000ff' }, deps, { texteRecu: 'oui' });
  na.equal(autre.status, 'error'); na.equal(rattache, STCLOUD.id, 'un projet hors de la liste RLS n’est jamais rattaché');
  const r = await executerProjetChoisir({ recherche: 'saint cloud' }, deps, { texteRecu: '' });
  na.deepEqual((r.data as any).projets.map((p: ProjetResume) => p.id), [STCLOUD.id]);
  // Création : refusée si le message de l'utilisateur ne la demande pas (le modèle seul ne crée rien).
  const refus = await executerProjetChoisir({ creer: { nom: 'Saint-Cloud — Bérengère' } }, deps, { texteRecu: 'Fais l’étude du 6 parc de la Bérengère' });
  na.equal(refus.status, 'confirmation_requise'); na.equal(crees, 0);
  const cree = await executerProjetChoisir({ creer: { nom: 'Saint-Cloud — Bérengère', commune_insee: '92064' } }, deps, { texteRecu: 'Un nouveau projet.' });
  na.equal(cree.status, 'ok'); na.equal(crees, 1); na.equal(rattache, '00000000-0000-4000-8000-00000000c0de');
  na.ok(accordCreation('oui, crée-le')); na.ok(!accordCreation('le 6 parc de la Bérengère'));
});

Deno.test('T1.7 — création par le MÊME code que l’Edge projet-core-v1 (handler, version 1 validée, propriétaire)', async () => {
  const base = nouvelleBase();
  const U = 'aaaaaaaa-0000-4000-8000-000000000001';
  const client = fauxClient(base, U);
  const creer = createurProjet(client, U, traiterRequete as never);
  const r = await creer({ nom: 'Opération synthétique', communeNom: 'Saint-Cloud', communeInsee: '92064', parcellesIdu: ['92064000AC0030'] });
  na.equal(r.projet.nom, 'Opération synthétique');
  na.equal(r.projet.commune_insee, '92064');
  na.equal(r.version.n, 1);
  const relu = await lireProjet(client, r.projet.id);
  na.equal(relu?.['name'], 'Opération synthétique');
  // Refus de projet-core-v1 (INSEE invalide) → erreur explicite, rien d'inventé.
  await na.rejects(() => creer({ nom: 'X', communeInsee: 'ABCDE' }), /communeInsee/);
});

const ETUDE: EtudeLue = { id: '00000000-0000-4000-8000-0000e70de000', titre: 'Étude synthétique', maj_le: '2026-11-29T09:00:00Z', projet_id: ASCAIN.id, bilan: {}, foncier: { surface_m2: 2400, prix_foncier: null }, marche: { prix_m2_neuf: 5200 } };
const depsBilan = (etude: EtudeLue | null, prep: Record<string, unknown> | null = { sdp_estimee_m2: 3100 }) => {
  const appels: string[] = [];
  return {
    appels,
    deps: {
      etudeRecente: (p: string | null) => { appels.push(`recente:${p}`); return Promise.resolve(etude); },
      etudeParId: (id: string) => { appels.push(`id:${id}`); return Promise.resolve(etude && etude.id === id ? etude : null); },
      preparation: () => Promise.resolve(prep),
    },
  };
};

Deno.test('T1.7 — projet_bilan : bilan ENREGISTRÉ de l’étude la plus récente (pas de renvoi vers une page)', async () => {
  const enreg = { ...ETUDE, bilan: { ca_previsionnel: 9800000, prix_revient_total: 8200000, marge_nette: 1600000, taux_marge_nette_pct: 16.3, done: true } };
  const { deps, appels } = depsBilan(enreg);
  const r = await executerProjetBilan({}, deps, { projetId: ASCAIN.id });
  na.equal(r.status, 'ok');
  na.equal((r.data as any).nature, 'bilan enregistré');
  na.equal((r.data as any).marge_nette_eur, 1600000);
  na.deepEqual(appels, [`recente:${ASCAIN.id}`], 'étude la plus récente, du projet d’abord');
  na.ok(!/page/i.test(r.message ?? ''));
  // Étude demandée par identifiant d'un autre propriétaire (le lecteur filtre par user_id) → introuvable.
  const autre = await executerProjetBilan({ etude: '00000000-0000-4000-8000-0000000000ff' }, deps, { projetId: null });
  na.equal(autre.status, 'error');
});

Deno.test('T1.7 — projet_bilan : PREMIER bilan du moteur unique, à rebours si le foncier est inconnu, hypothèses marquées, UNE question', async () => {
  const { deps } = depsBilan(ETUDE);
  const r = await executerProjetBilan({}, deps, { projetId: ASCAIN.id });
  na.equal(r.status, 'ok');
  const d = r.data as any;
  na.equal(d.sens, 'à rebours (foncier inconnu)');
  na.equal(d.question_unique, 'Quel prix d’acquisition du terrain retenez-vous ?');
  // Les montants sont EXACTEMENT ceux du moteur (aucun calcul hors moteur).
  const h = hypothesesPremierBilan({}, ETUDE, { sdp_estimee_m2: 3100 });
  const inv = chargeFonciereMaximale(h.entrees!);
  na.equal(d.charge_fonciere_max_ht_eur, inv.chargeFonciereMax);
  na.ok(typeof d.charge_fonciere_max_ht_eur === 'number' && d.charge_fonciere_max_ht_eur > 0);
  na.equal(d.marge_cible_source, 'défaut du moteur');
  // Hypothèses marquées par provenance.
  const prov = Object.fromEntries(d.hypotheses.map((x: any) => [x.cle, x.provenance]));
  // BILAN-2 (règle changée) : SHAB = SDP × 0,85 [H] du moteur de bilan (était 0,82 « coefficient de l'existant »).
  na.deepEqual(prov, { sdp_m2: '3d-preparee', prix_vente_eur_m2: 'etude', surface_vendue_m2: 'defaut-moteur', terrain_m2: 'etude' });
  na.equal(d.hypotheses.find((x: any) => x.cle === 'surface_vendue_m2').valeur, 2635);
  na.ok(d.hypotheses_moteur_par_defaut.some((x: any) => /travaux/i.test(x.libelle)));
  // Foncier donné par l'utilisateur → bilan à l'endroit, mêmes montants que le moteur.
  const r2 = await executerProjetBilan({ hypotheses: { prix_foncier_eur: 1500000 } }, deps, { projetId: null });
  const d2 = r2.data as any;
  na.equal(d2.sens, 'à l’endroit (foncier connu)');
  const h2 = hypothesesPremierBilan({ prix_foncier_eur: 1500000 }, ETUDE, { sdp_estimee_m2: 3100 });
  na.equal(d2.indicateurs.marge_nette_eur.valeur, calculerBilanUnique(h2.entrees!).indicateurs.margeNette.valeur);
  na.equal(d2.hypotheses.find((x: any) => x.cle === 'prix_foncier_eur').provenance, 'utilisateur');
});

Deno.test('T1.7 — projet_bilan : donnée indispensable absente → UNE question, aucun montant', async () => {
  const { deps } = depsBilan({ ...ETUDE, marche: {} }, null);
  const r = await executerProjetBilan({}, deps, { projetId: null });
  na.equal(r.status, 'incomplet');
  na.equal((r.data as any).question_unique, 'Quelle surface de plancher (SDP, en m²) visez-vous ?');
  na.deepEqual((r.data as any).manques, ['surface de plancher (SDP)', 'prix de vente au m²']);
  na.equal((r.data as any).indicateurs, undefined);
  na.match(r.message ?? '', /UNE seule question/);
  const sansEtude = await executerProjetBilan({ hypotheses: { sdp_m2: 2000 } }, depsBilan(null, null).deps, { projetId: null });
  na.equal((sansEtude.data as any).question_unique, 'À quel prix de vente au m² (TTC) voulez-vous partir ?');
});

Deno.test('T1.7 — état du Project Core : rien n’est lu pour un projet ambigu ; version, graphe résumé et v_jobs sinon', async () => {
  const lus: string[] = [];
  const core = (id: string) => { lus.push(id); return Promise.resolve({ projet: { id, name: 'Les Palombes', statut: 'brouillon' }, version: { id: 'v3', n: 3 }, graphe: { schemaVersion: '1.0', buildings: [{ id: 'b1', name: 'Bâtiment A' }], scenarios: [{ id: 's-b', name: 'Variante B' }] }, jobs: [{ id: 'j1', job_type: 'rendu', statut: 'en_cours', progression: 40, etape: 'rendu des vues' }] }); };
  const amb = await lecteurEtatCore({ projets: () => Promise.resolve([ASCAIN, STCLOUD]), rattache: () => Promise.resolve(ASCAIN.id), core, message: 'Étudie le 12 rue Royale.', lieu: {} })();
  na.equal(amb.resolution.etat, 'ambigu'); na.deepEqual(lus, []);
  const ok = await lecteurEtatCore({ projets: () => Promise.resolve([ASCAIN]), rattache: () => Promise.resolve(ASCAIN.id), core, message: 'Où en est le rendu ?', lieu: {} })();
  na.equal(ok.resolution.etat, 'rattache');
  na.deepEqual(ok.graphe?.noms_batiments, ['Bâtiment A']);
  na.deepEqual(ok.graphe?.variantes, [{ id: 's-b', nom: 'Variante B' }]);
  na.deepEqual(ok.jobs![0], { id: 'j1', type: 'rendu', sous_type: null, statut: 'en_cours', progression: 40, etape: 'rendu des vues', erreur: null, resultat_present: null, maj_le: null });
  na.equal(resumeGraphe(null), null);
});
