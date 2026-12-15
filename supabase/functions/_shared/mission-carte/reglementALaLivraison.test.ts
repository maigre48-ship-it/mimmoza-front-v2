// supabase/functions/_shared/mission-carte/reglementALaLivraison.test.ts
// MISSION-IMAGES-1 — moteur de mission : un module réglé HORS mission, à la livraison (ReglementALaLivraison) n'est jamais
// débité ni marqué visible ; son bouton est montré ; la ligne est rendue à la clôture ; les autres modules sont inchangés.
// node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --test supabase/functions/_shared/mission-carte/reglementALaLivraison.test.ts
import assert from 'node:assert/strict';
import test from 'node:test';
import type { CodeModule } from '../billing/catalogue.ts';
import { devisDeSelection } from './configurateur.ts';
import { PortFacturationMemoire, ReglementALaLivraison, executerMission, type Executeurs } from './execution.ts';
import { executeursFictifs } from './simulation.ts';

const T0 = Date.UTC(2026, 11, 15, 21, 0, 0);
const SEL: CodeModule[] = ['M01', 'M03', 'M04'];

test('ReglementALaLivraison : aucun débit, aucun « visible », bouton montré, ligne rendue, données dans aLaLivraison', async () => {
  const d = devisDeSelection(SEL, { maintenant: T0 });
  const port = new PortFacturationMemoire(5000, () => T0);
  const bouton = { type: 'texte' as const, markdown: 'À lancer depuis la maquette', resume: 'bon' };
  const executeurs: Executeurs = {
    ...executeursFictifs(),
    M04: async () => { throw new ReglementALaLivraison({ raison: 'Réglé hors de la mission, à la livraison', blocs: [bouton], donnees: { rendu_maquette: { bon: 'bon1.x.y' } } }); },
  };
  const r = await executerMission({ devis: d, validation: { missionId: 'mc-r', selection: SEL, totalJetons: d.total_jetons, versionGrille: d.version_grille, empreinteCatalogue: d.empreinte_catalogue }, executeurs, port, maintenant: T0 });
  assert.equal(r.statut, 'terminee');
  const m04 = port.etat('M04')!;
  assert.deepEqual([m04.statut, m04.jetonsDebites, m04.resultatVisibleLe], ['rembourse', 0, null]);
  assert.match(m04.raison ?? '', /hors de la mission/);
  assert.equal(port.operations.some((o) => o.code === 'M04' && (o.op === 'debiter' || o.op === 'marquerVisible')), false);
  assert.deepEqual(r.emissions.find((e) => e.code === 'M04')?.blocs, [bouton]);
  assert.deepEqual(r.aLaLivraison, { M04: { rendu_maquette: { bon: 'bon1.x.y' } } });
  const prixM04 = d.lignes.find((l) => l.code === 'M04')!.prix_jetons;
  assert.equal(r.bilan!.totalDebite, d.total_jetons - prixM04, 'les autres modules : débit d’avant');
  assert.equal(port.soldeRestant, 5000 - (d.total_jetons - prixM04), 'M04 rendu à la clôture');
});

test('sans module réglé à la livraison : rapport d’avant (aucune clé aLaLivraison)', async () => {
  const d = devisDeSelection(SEL, { maintenant: T0 });
  const port = new PortFacturationMemoire(5000, () => T0);
  const r = await executerMission({ devis: d, validation: { missionId: 'mc-r2', selection: SEL, totalJetons: d.total_jetons, versionGrille: d.version_grille, empreinteCatalogue: d.empreinte_catalogue }, executeurs: executeursFictifs(), port, maintenant: T0 });
  assert.equal('aLaLivraison' in r, false);
});
