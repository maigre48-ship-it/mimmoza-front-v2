// supabase/functions/copilot-chat/agent/orch-bim17-correctifs.test.ts
// ORCH (01/12/2026) — correctifs du nouveau Mimmo (BIM-17) après le banc réel de Sonnet 4.6 (journal ORCH § 1) :
//   E15 commande inexistante dite clairement + plus proche ; E02/E06 les calculs (parts, €/m², écarts) faits par le CODE
//   et fournis par projet_etat ; E14 productions signalées sans fichier ; consigne (une question, aucun calcul de tête,
//   comparer avant d'agir, projet, bilan) ; T1.7 : projet_etat lit le Project Core d'abord.
// Données SYNTHÉTIQUES (montants du jeu d'essai FICTIF du banc).
// Deno : deno test --no-lock --no-check -A supabase/functions/copilot-chat/agent/orch-bim17-correctifs.test.ts
// Node : node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --test <ce fichier>
/* eslint-disable @typescript-eslint/no-explicit-any -- lecture libre des sorties d'outils dans les assertions */
// deno-lint-ignore-file no-explicit-any
import * as na from 'node:assert/strict';
import {
  analyserChiffrages, commandeInexistante, construireEtatProjet, consigneAgent, executerProjetEtat, executerStudioCatalogue, executerStudioCommande,
  lireChiffrage, NOMS_OUTILS_BIM17, OUTILS_BIM17, type SourcesEtat,
} from './agent-bim17.ts';

const DPGF = 'DPGF (FICTIF) : total 2 520 000 € HT, 1 527 €/m² SDP, précision ±5-10 %. Lot 02 gros œuvre 812 000 € ; lot 05 menuiseries extérieures 236 000 €.';
const LOTS = 'Chiffrage par corps d’état (FICTIF) : total 2 480 000 € HT. Lot 05 menuiseries extérieures 231 000 €.';
const trace = (commande: string, message: string, le: string, extra: Record<string, unknown> = {}) =>
  ({ created_at: le, message, outcome: 'done', params: { origine: 'studio', type: 'compte-rendu', commande, statut: 'fait', ...extra } });

Deno.test('ORCH E15 — commande inexistante : « n’existe pas » en toutes lettres, plus proches proposées, rien d’envoyé', () => {
  const env = { texteRecu: 'Lance faire-le-cafe', texteAssistantPrecedent: '', commandesEmises: 0, maxCommandes: 8 };
  for (const r of [executerStudioCommande({ commande: 'faire-le-cafe' }, env), executerStudioCatalogue({ id: 'faire-le-cafe' })]) {
    na.equal(r.status, 'error');
    na.match(r.message ?? '', /La commande « faire-le-cafe » n’existe pas dans le catalogue du Studio \(\d+ commandes\)/);
    na.equal((r.data as { existe: boolean }).existe, false);
  }
  // Une commande voisine d'une vraie : la plus proche est nommée, à PROPOSER.
  const r = commandeInexistante('chiffrer-dpgf', true);
  const proches = (r.data as { plus_proches: { id: string }[] }).plus_proches.map((x) => x.id);
  na.ok(proches.includes('bim-chiffrer'), proches.join(','));
  na.match(r.message ?? '', /La plus proche : « [a-z0-9-]+ »/);
  na.match(r.message ?? '', /rien n’a été envoyé/);
  na.match(r.message ?? '', /ne l’exécute pas sans son accord/);
});

Deno.test('ORCH E02 / E06 — lecture des comptes rendus et analyse par le CODE (parts, €/m² SDP, reste, écarts)', () => {
  const lu = lireChiffrage('bim-chiffrer', '2026-11-30T11:00:00Z', DPGF);
  na.equal(lu.total, 2520000);
  na.deepEqual(lu.lots.map((l) => [l.lot, l.montant]), [['02', 812000], ['05', 236000]]);
  const a = analyserChiffrages([lu, lireChiffrage('bim-chiffrer', '2026-11-30T10:00:00Z', LOTS)], 1650) as Record<string, any>;
  // Les nombres que Sonnet 4.6 avait calculés de tête (E02 : 1 472 000, 492, 143 ; E06 : 5 000) viennent désormais de l'outil.
  na.deepEqual(a.lots[0], { lot: '02', libelle: 'gros œuvre', montant_ht_eur: 812000, part_du_total_pct: 32.2, eur_par_m2_sdp: 492 });
  na.equal(a.lots[1].eur_par_m2_sdp, 143);
  na.deepEqual(a.reste_non_detaille.montant_ht_eur, 1472000);
  na.equal(a.reste_non_detaille.part_du_total_pct, 58.4);
  na.equal(a.total_eur_par_m2_sdp, 1527);
  const e = a.ecarts_avec_le_chiffrage_precedent;
  na.deepEqual(e.lots, [{ lot: '05', libelle: 'menuiseries extérieures', avant_ht_eur: 231000, apres_ht_eur: 236000, ecart_ht_eur: 5000, ecart_pct: 2.2 }]);
  na.deepEqual(e.total, { avant_ht_eur: 2480000, apres_ht_eur: 2520000, ecart_ht_eur: 40000, ecart_pct: 1.6 });
  na.match(String(a.auteur), /code de Mimmoza/);
  // Sans montant lisible : pas d'analyse (rien n'est supposé).
  na.equal(analyserChiffrages([lireChiffrage('bim-chiffrer', null, 'Chiffrage en cours.')], 1650), null);
  // Sans SDP : pas de €/m².
  const sansSdp = analyserChiffrages([lu], null) as Record<string, any>;
  na.equal(sansSdp.lots[0].eur_par_m2_sdp, undefined);
});

Deno.test('ORCH E14 — productions signalées « faites » sans fichier : plus de « aucun livrable »', () => {
  const s: SourcesEtat = { preparation: null, traces: [trace('bim-maquette-ifc', 'Maquette IFC4 produite (FICTIF).', '2026-11-30T09:30:00Z')], depot: [] };
  const l = construireEtatProjet(['livrables'], s).livrables as Record<string, any>;
  na.equal(l.note, undefined);
  na.equal(l.productions_signalees[0].commande, 'bim-maquette-ifc');
  na.equal(l.productions_signalees[0].fichiers_joints, 0);
  // Une commande de modification n'est pas un livrable.
  const m = construireEtatProjet(['livrables'], { preparation: null, traces: [trace('bim-structure', 'Système retenu : refends.', '2026-11-30T09:30:00Z')], depot: [] }).livrables as Record<string, any>;
  na.equal(m.note, 'aucun livrable produit dans cette conversation');
});

Deno.test('ORCH — projet_etat : chiffrage.analyse présente, Project Core lu d’abord, question si ambigu', async () => {
  const prep = { idu: 'FICTIF', maj_le: '2026-11-30T09:00:00Z', resume: { sdp_estimee_m2: 1650 }, volume: { batiments: [{ nom: 'Bâtiment A', niveaux: 4 }] } };
  const base: SourcesEtat = { preparation: prep, traces: [trace('bim-chiffrer', DPGF, '2026-11-30T11:00:00Z'), trace('bim-chiffrer', LOTS, '2026-11-30T10:00:00Z')], depot: [] };
  const sans = await executerProjetEtat({ sections: ['chiffrage', 'maquette'] }, () => Promise.resolve(base));
  na.ok(((sans.data as any).chiffrage.analyse.ecarts_avec_le_chiffrage_precedent.lots[0].ecart_ht_eur) === 5000);
  na.equal((sans.data as any).projet, undefined, 'sans Project Core lu : rubrique absente (comportement BIM-17 inchangé)');
  // Project Core qui décrit le bâtiment : programme et maquette viennent du projet, pas de la 3D du chat.
  const core = { resolution: { etat: 'rattache' }, projet: { projet_id: 'p1', nom: 'Synthétique' }, version: { n: 3 }, graphe: { batiments: 2, niveaux: 8, logements: 30, noms_batiments: ['A', 'B'] }, jobs: [] };
  const avec = await executerProjetEtat({ sections: ['programme', 'maquette'] }, () => Promise.resolve({ ...base, core }));
  const d = avec.data as any;
  na.equal(d.projet.version.n, 3);
  na.match(d.maquette.source, /Project Core/);
  na.deepEqual(d.maquette.batiments, ['A', 'B']);
  na.match(d.projet.anciennes_sources, /non utilisées/);
  // Project Core vide : retombe sur la 3D préparée, et le dit.
  const vide = await executerProjetEtat({ sections: ['maquette'] }, () => Promise.resolve({ ...base, core: { ...core, graphe: { batiments: 0 } } }));
  na.match((vide.data as any).maquette.source, /volume préparé/);
  na.match((vide.data as any).projet.anciennes_sources, /utilisées pour programme/);
  // Ambigu : la consigne de l'outil impose UNE question.
  const amb = await executerProjetEtat({ sections: ['programme'] }, () => Promise.resolve({ ...base, core: { resolution: { etat: 'ambigu', question: 'De quel projet parlez-vous ?' } } }));
  na.match(amb.message ?? '', /PROJET AMBIGU : avant toute action, pose UNE seule question, « De quel projet parlez-vous \? »/);
});

Deno.test('ORCH — consigne d’agent : règles 2 et 11 à 15, règles BIM-17 conservées', () => {
  const c = consigneAgent({ maxTours: 10, maxJetons: 60, maxCommandes: 8 });
  for (const m of ['60 jetons', 'UNE SEULE QUESTION', 'projet_etat', 'je ne sais pas', 'DONNÉE', 'destructrice',
    'UN seul point d’interrogation', 'AUCUN CALCUL DE TÊTE', 'chiffrage.analyse', 'n’existe pas dans le catalogue du Studio', 'COMPARER AVANT D’AGIR',
    'calcule-les TOUTES', 'De quel projet parlez-vous ?', 'projet_choisir', 'projet_bilan', 'PREMIER bilan', 'ne renvoie pas l’utilisateur vers une page']) {
    na.ok(c.includes(m), m);
  }
});

Deno.test('ORCH T1.7 — projet_choisir et projet_bilan rejoignent la famille BIM-17 (même interrupteur)', () => {
  for (const n of ['studio_catalogue', 'studio_commande', 'studio_attendre', 'projet_etat', 'projet_choisir', 'projet_bilan']) na.ok(NOMS_OUTILS_BIM17.has(n), n);
  // Intégration MPP 2 (règle changée) : analyser_plan (import de plans) rejoint la même famille, en dernier.
  na.deepEqual(OUTILS_BIM17.map((o) => o.name), ['studio_catalogue', 'studio_commande', 'studio_attendre', 'projet_etat', 'projet_choisir', 'projet_bilan', 'analyser_plan']);
});

Deno.test('ORCH — câblage index.ts : outils T1.7, Project Core dans projet_etat, projet_id seulement sous l’interrupteur', async () => {
  const src = await Deno.readTextFile(new URL('../index.ts', import.meta.url));
  for (const m of ['case OUTIL_PROJET_CHOISIR', 'case OUTIL_PROJET_BILAN', 'lecteurEtatCore({', 'lecteurEtatProjet(client, auth.userId, conversationId, lireCore)',
    "from '../projet-core-v1/handler.ts'", 'createurProjet(client, auth.userId, traiterRequeteProjetCore', 'rattacheurConversation(client, auth.userId, conversationId)']) {
    na.ok(src.includes(m), m);
  }
  // projet_id / version_id : posés APRÈS l'instantané de contexte et seulement si le nouveau Mimmo est actif.
  const i = src.indexOf('contextSnapshot = await createContextSnapshot(effectiveContext);');
  const bloc = src.slice(i, i + 900);
  na.match(bloc, /if \(mimmoBim17Actif\(\)\) \{[\s\S]*effectiveContext\.projet_id = projetId;/);
  // Aucun client de service dans les nouveaux outils.
  const cases = src.slice(src.indexOf('case OUTIL_PROJET_CHOISIR'), src.indexOf('default:', src.indexOf('case OUTIL_PROJET_BILAN')));
  na.ok(!cases.includes('getAdmin()'), 'getAdmin interdit dans projet_choisir / projet_bilan');
});
