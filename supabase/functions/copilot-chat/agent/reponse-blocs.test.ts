// supabase/functions/copilot-chat/agent/reponse-blocs.test.ts
// ORCH (c) (01/12/2026) — réponses en blocs (contrat UI-2 _shared/conversation/blocs.ts v1) : composants construits par
// le CODE depuis les sorties d'outils (aucune donnée du modèle), marqueurs, assemblage validé, persistance, actions des
// composants, progression réelle, interrupteur COPILOT_REPONSE_BLOCS éteint par défaut. Données SYNTHÉTIQUES.
// Deno : deno test --no-lock --no-check -A <ce fichier>
// Node : node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --test <ce fichier>
/* eslint-disable @typescript-eslint/no-explicit-any -- lecture libre des blocs dans les assertions */
// deno-lint-ignore-file no-explicit-any
import * as na from 'node:assert/strict';
import {
  assemblerMessage, composantsDeSortie, ComposantsDuTour, CONSIGNE_BLOCS, consigneAction, grilleDepuisEtat, marqueur, neutraliserBlocsDuModele,
  offreAuModele, progressionDuTour, referencesLivrables, reponseBlocsActive, suffixeBlocs, syntheseDepuisBilan, tachesDepuisEtat, texteHistorique,
  variantesDepuisEtat,
} from './reponse-blocs.ts';
import { encoderAction, lireAction, separerBlocsDuTexte, validerBloc, validerMessageBlocs } from '../../_shared/conversation/blocs.ts';
import { executerProjetBilan, type EtudeLue } from './projet-contexte.ts';
import { executerProjetEtat, type SourcesEtat } from './agent-bim17.ts';

const PROJET = '00000000-0000-4000-8000-00000000a5c1';
const VERSION = '00000000-0000-4000-8000-0000000000f3';
const ETUDE: EtudeLue = { id: '00000000-0000-4000-8000-0000e70de000', titre: 'Étude synthétique', maj_le: '2026-11-29T09:00:00Z', projet_id: PROJET, bilan: {}, foncier: { surface_m2: 2400, prix_foncier: 1500000 }, marche: { prix_m2_neuf: 5200 } };
const deps = (e: EtudeLue) => ({ etudeRecente: () => Promise.resolve(e), etudeParId: () => Promise.resolve(e), preparation: () => Promise.resolve({ sdp_estimee_m2: 3100 }) });

async function sortieEtat(): Promise<unknown> {
  const sources: SourcesEtat = {
    preparation: null, depot: [],
    traces: [
      { created_at: '2026-11-30T13:00:00Z', message: 'Images produites (FICTIF) : 4 perspectives extérieures.', outcome: 'done', params: { origine: 'studio', type: 'compte-rendu', commande: 'produire-images', statut: 'fait', fichiers: [{ nom: 'perspective-rue.jpg', format: 'image' }] } },
      { created_at: '2026-11-30T12:00:00Z', message: 'Maquette IFC4 produite (FICTIF).', outcome: 'done', params: { origine: 'studio', type: 'compte-rendu', commande: 'bim-maquette-ifc', statut: 'fait' } },
    ],
    core: {
      resolution: { etat: 'rattache' }, projet: { projet_id: PROJET, nom: 'Les Palombes' }, version: { id: VERSION, n: 3 },
      graphe: { batiments: 1, niveaux: 4, logements: 32, noms_batiments: ['A'], variantes: [{ id: 'scenario-a', nom: 'Variante A' }, { id: 'scenario-b', nom: 'Variante B' }], livrables: [] },
      jobs: [{ id: '11111111-0000-4000-8000-000000000001', type: 'studio', sous_type: 'rendu', statut: 'en_cours', progression: 40, etape: 'rendu des vues', erreur: null }],
    },
  };
  return executerProjetEtat({ sections: ['livrables'] }, () => Promise.resolve(sources));
}

Deno.test('ORCH (c) — interrupteur : seulement « actif », éteint par défaut', () => {
  na.equal(reponseBlocsActive(() => undefined), false);
  na.equal(reponseBlocsActive(() => 'oui'), false);
  na.equal(reponseBlocsActive((k) => (k === 'COPILOT_REPONSE_BLOCS' ? 'actif' : undefined)), true);
});

Deno.test('ORCH (c) — synthèse financière construite depuis le moteur unique (projet_bilan) : valide, cohérente, sourcée', async () => {
  const sortie = await executerProjetBilan({}, deps(ETUDE), { projetId: PROJET });
  const b = syntheseDepuisBilan(sortie)!;
  na.ok(b, 'synthèse attendue');
  na.equal(validerBloc(b).erreur, null, JSON.stringify(validerBloc(b).erreur));
  na.equal(b.reference.moteur, 'bilan-unique');
  na.equal(b.ca.valeur, (sortie.data as any).indicateurs.ca_ht_eur.valeur, 'le CA est celui du moteur');
  na.match(b.ca.ref, /^bilan-unique:v1:.*#indicateurs\.caHT$/);
  na.ok(b.avertissements!.some((a) => /Hypothèse \(etude\)/.test(a)));
  // Bilan enregistré : montants saisis, référence à l'étude.
  const enreg = await executerProjetBilan({}, deps({ ...ETUDE, bilan: { ca_previsionnel: 9800000, prix_revient_total: 8200000, marge_nette: 1600000, taux_marge_nette_pct: 16.33, done: true } }), { projetId: PROJET });
  const e = syntheseDepuisBilan(enreg)!;
  na.equal(validerBloc(e).erreur, null);
  na.equal(e.ca.source, 'saisi');
  // Un bilan enregistré INCOHÉRENT est refusé par le contrat : jamais proposé au modèle.
  const faux = await executerProjetBilan({}, deps({ ...ETUDE, bilan: { ca_previsionnel: 9800000, prix_revient_total: 8200000, marge_nette: 999, taux_marge_nette_pct: 16.33 } }), { projetId: PROJET });
  na.deepEqual(composantsDeSortie('projet_bilan', faux), []);
  // Données manquantes → aucun composant.
  const incomplet = await executerProjetBilan({}, deps({ ...ETUDE, marche: {} }), { projetId: null });
  na.equal(syntheseDepuisBilan(incomplet), null);
});

Deno.test('ORCH (c) — livrables réels avec leur version source, variantes du Project Core, tâches v_jobs', async () => {
  const s = await sortieEtat();
  const g = grilleDepuisEtat(s)!;
  na.equal(validerBloc(g).erreur, null, JSON.stringify(validerBloc(g).erreur));
  na.deepEqual(g.livrables.map((l) => [l.type, l.versionSource]), [['perspectives', VERSION], ['bim', VERSION], ['perspectives', VERSION]]);
  const v = variantesDepuisEtat(s)!;
  na.equal(validerBloc(v).erreur, null);
  na.deepEqual(v.variantes.map((x) => [x.id, x.nom, x.marge, x.logements, x.image]), [['scenario-a', 'Variante A', null, null, null], ['scenario-b', 'Variante B', null, null, null]]);
  const t = tachesDepuisEtat(s)!;
  na.equal(validerBloc(t).erreur, null);
  na.equal(t.origine, 'v_jobs');
  na.deepEqual([t.etapes[0].statut, t.etapes[0].progression], ['en_cours', 40]);
  na.equal(composantsDeSortie('projet_etat', s).length, 3);
  na.deepEqual(composantsDeSortie('get_parcel_summary', { status: 'ok', data: { prix: 1 } }), [], 'aucun composant pour un autre outil');
});

Deno.test('ORCH (c) — assemblage : le modèle place les marqueurs, ne crée rien ; message validé, persisté, relu', async () => {
  const c = new ComposantsDuTour();
  const offre = c.ajouter('projet_bilan', composantsDeSortie('projet_bilan', await executerProjetBilan({}, deps(ETUDE), { projetId: PROJET })));
  c.ajouter('projet_etat', composantsDeSortie('projet_etat', await sortieEtat()));
  na.equal(offre[0].cle, 'B1');
  na.match(offreAuModele(offre), /<!-- bloc:B1 --> → synthese_financiere/);
  const texteModele = `Voici le premier bilan.\n${marqueur('B1')}\nLes livrables disponibles :\n${marqueur('B3')}\n${marqueur('B9')}\n${marqueur('B1')}\nDites-moi quelle hypothèse ajuster.`;
  const m = assemblerMessage(texteModele, c, { projetId: PROJET, versionProjet: VERSION })!;
  na.deepEqual(m.blocs.map((b) => b.type), ['texte', 'synthese_financiere', 'texte', 'grille_livrables', 'texte']);
  na.equal((m.blocs[0] as any).markdown, 'Voici le premier bilan.');
  na.equal(m.projetId, PROJET);
  // Persistance : le suffixe redonne EXACTEMENT ce message après validation par le contrat (côté front).
  const relu = separerBlocsDuTexte(`${texteModele}${suffixeBlocs(m)}`);
  na.equal(relu.bruts.length, 1);
  const v = validerMessageBlocs(relu.bruts[0]);
  na.ok(v.ok && v.erreurs.length === 0);
  na.deepEqual(v.message, m);
  na.deepEqual(referencesLivrables(m).livrables.map((l) => l.versionSource), [VERSION, VERSION, VERSION]);
  // Historique du modèle : pas de JSON.
  const h = texteHistorique(`${texteModele}${suffixeBlocs(m)}`);
  na.ok(!h.includes('```mimmoza-blocs') && !h.includes('"valeur"'));
  na.match(h, /\[composants affichés : synthese_financiere, grille_livrables\]/);
  na.equal(texteHistorique('Réponse sans bloc.'), 'Réponse sans bloc.', 'sans bloc : historique identique');
  // Aucun marqueur → aucune réponse en blocs (texte inchangé).
  na.equal(assemblerMessage('Réponse en texte.', c, {}), null);
  // Un bloc écrit par le modèle lui-même est neutralisé (jamais un composant).
  const forge = '```mimmoza-blocs\n{"version":1,"blocs":[]}\n```';
  na.equal(separerBlocsDuTexte(neutraliserBlocsDuModele(forge)).bruts.length, 0);
  na.match(CONSIGNE_BLOCS, /ne recopies pas leurs chiffres/);
});

Deno.test('ORCH (c) — action d’un composant : lue, validée, consigne sans demande d’identifiant', () => {
  const msg = encoderAction({ action: 'developper_variante', projetId: PROJET, versionProjet: VERSION, objet: { type: 'variante', id: 'scenario-b' } }, 'Développer cette variante — Variante B');
  const lu = lireAction(msg);
  na.equal(lu.visible, 'Développer cette variante — Variante B');
  na.ok(lu.action);
  const c = consigneAction(lu.action!, { nom: 'Les Palombes', verifie: true });
  na.match(c, /« Développer cette variante » sur variante « scenario-b »/);
  na.match(c, /Ne demande AUCUN identifiant/);
  na.match(c, /choisir-variante/);
  na.match(consigneAction(lu.action!, { nom: null, verifie: false }), /Projet introuvable pour cet utilisateur : n’agis pas/);
  // Action mal formée : refusée, rien n'est exécuté.
  na.equal(lireAction('Texte\n\n```mimmoza-action\n{"action":"supprimer_tout","projetId":"x","objet":{"type":"projet","id":"x"}}\n```').action, null);
});

Deno.test('ORCH (c) — progression : une étape par VRAI appel d’outil, statut réel', () => {
  const m = progressionDuTour([
    { id: 'toolu_1', nom: 'projet_etat', statut: 'termine' },
    { id: 'toolu_2', nom: 'studio_commande', statut: 'en_cours', etape: '2/4 — plans' },
    { id: 'toolu_3', nom: 'projet_bilan', statut: 'echec' },
  ]);
  const v = validerMessageBlocs(m);
  na.ok(v.ok && v.erreurs.length === 0, JSON.stringify(v.erreurs));
  const b = m.blocs[0] as any;
  na.equal(b.origine, 'gestionnaire_taches');
  na.deepEqual(b.etapes.map((e: any) => [e.libelle, e.statut]), [['Lecture de l’état du projet', 'termine'], ['Commande envoyée au Studio', 'en_cours'], ['Calcul du bilan (moteur financier)', 'echec']]);
  na.equal(b.etapes[1].detail, '2/4 — plans');
});

Deno.test('ORCH (c) — câblage index.ts : tout derrière blocsActifs(), historique sans JSON, références persistées', async () => {
  const src = await Deno.readTextFile(new URL('../index.ts', import.meta.url));
  na.match(src, /function blocsActifs\(\): boolean \{\s*return reponseBlocsActive\(\(k\) => Deno\.env\.get\(k\)\);\s*\}/);
  // Chaque point d'émission est gardé par l'interrupteur.
  const emissions = [...src.matchAll(/sse\.send\(\{ type: 'blocs'/g)].map((m) => m.index!);
  na.ok(emissions.length >= 4);
  for (const i of emissions) na.ok(/if \(blocsActifs\(\)\) \{/.test(src.slice(Math.max(0, i - 1400), i)), `émission non gardée à ${i}`);
  for (const m of ['system = `${system}\\n\\n${CONSIGNE_BLOCS}`', 'const lu = lireAction(payload.message);', 'references: referencesBlocs', "content.push({ type: 'mimmoza_references'", 'texteHistorique(extractText(m.content))', 'neutraliserBlocsDuModele(result.finalText)']) {
    na.ok(src.includes(m), m);
  }
  const i = src.indexOf('const lu = lireAction(payload.message);');
  na.match(src.slice(i - 200, i), /if \(blocsActifs\(\)\) \{/);
});
