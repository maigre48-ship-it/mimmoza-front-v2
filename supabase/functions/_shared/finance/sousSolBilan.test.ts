// CHIFFRAGE-2 — stationnement en sous-sol COMPTÉ au bilan programme du chat (interrupteur COPILOT_CHIFFRAGE_SOUS_SOL,
// éteint par défaut). Chiffres d'entrée FICTIFS.
//   node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --test supabase/functions/_shared/finance/sousSolBilan.test.ts
import assert from 'node:assert/strict';
import test from 'node:test';
import { calculateChatBilan, optionsBilanChat, type ComplementProgramme } from './chatBilan.ts';
import { COUT_PLACE_SOUS_SOL, type ControleCoutTravaux } from './controleCoutTravaux.ts';
import { INTERRUPTEUR_CHIFFRAGE_SOUS_SOL, MENTION_SOUS_SOL, chiffrageSousSolActif, placesSousSol, sousSolACompter, type SousSolCompte } from './sousSolBilan.ts';
import { bilanProgramme } from './bilan/programme.ts';
import { complementDpgf, travauxDpgfDuContexte } from '../../copilot-chat/agent/chaine-rendus.ts';

const ENTREE = { sdp_m2: 1190, prix_vente_m2_eur: 4804, foncier_eur: 400_000, places_sous_sol: 16 };
type Poste = { label: string; montant_eur: number };
type Sortie = { status: string; message: string; data: Record<string, unknown> & { postes: Poste[]; resultat_eur: number; cout_total_eur: number; marge_sur_ca_pct: number; hypotheses: string[]; scenarios: { cout_total_eur: number }[]; sous_sol_compte?: SousSolCompte; controle_cout?: ControleCoutTravaux } };
const bilan = (input: Record<string, unknown>, c: ComplementProgramme | null = null, o = {}) => calculateChatBilan(input, c, o) as unknown as Sortie;
const figer = (v: unknown) => JSON.parse(JSON.stringify(v));
const ON = { sousSol: true };

test('interrupteur : seule la valeur exacte « actif » allume (secret individuel ou liste COPILOT_INTERRUPTEURS)', () => {
  assert.equal(INTERRUPTEUR_CHIFFRAGE_SOUS_SOL, 'COPILOT_CHIFFRAGE_SOUS_SOL');
  assert.equal(chiffrageSousSolActif(() => undefined), false);
  assert.equal(chiffrageSousSolActif((k) => (k === INTERRUPTEUR_CHIFFRAGE_SOUS_SOL ? 'oui' : undefined)), false);
  assert.equal(chiffrageSousSolActif((k) => (k === INTERRUPTEUR_CHIFFRAGE_SOUS_SOL ? 'actif' : undefined)), true);
  assert.equal(chiffrageSousSolActif((k) => (k === 'COPILOT_INTERRUPTEURS' ? 'COPILOT_X, COPILOT_CHIFFRAGE_SOUS_SOL' : undefined)), true);
  assert.deepEqual(optionsBilanChat(() => undefined), {});
  assert.deepEqual(optionsBilanChat((k) => (k === INTERRUPTEUR_CHIFFRAGE_SOUS_SOL ? 'actif' : undefined)), { sousSol: true });
});

test('places lues sans confiance ; DPGF → rien', () => {
  for (const v of [undefined, null, 0, -3, 2.5, '16', Number.NaN, 10_001]) assert.equal(placesSousSol(v), null, String(v));
  assert.equal(placesSousSol(16), 16);
  assert.equal(sousSolACompter(16, true), null);
  const s = sousSolACompter(16, false)!;
  assert.equal(s.montant_eur, 16 * COUT_PLACE_SOUS_SOL.central);
  assert.equal(s.montant_eur, 400_000);
  assert.deepEqual(s.fourchette_eur, { bas: 288_000, haut: 608_000 });
  assert.match(s.source, /^\[H\] 16 place\(s\) en sous-sol × 25 000 € HT par place — hypothèse Mimmoza à valider/);
  assert.equal(s.mention, MENTION_SOUS_SOL);
  assert.match(s.phrase, /COMPTÉ dans le bilan : 16 place\(s\) × 25 000 € HT = 400 000 € HT/);
});

test('éteint (défaut, option absente ou false) : sortie STRICTEMENT identique à avant', () => {
  const { places_sous_sol: _p, ...sansPlaces } = ENTREE;
  // Seule différence admise : l'entrée recopiée telle quelle dans `chiffres_entree`.
  const sansEntree = (s: Sortie) => { const { chiffres_entree: _e, ...data } = figer(s).data; return { ...figer(s), data }; };
  assert.deepEqual(sansEntree(bilan(ENTREE, null, {})), sansEntree(bilan(sansPlaces, null, {})));
  assert.deepEqual(figer(bilan(ENTREE, null, { sousSol: false })), figer(bilan(ENTREE, null, {})));
  assert.equal(bilan(ENTREE).data.sous_sol_compte, undefined);
});

test('allumé : poste « Stationnements » de 400 000 € ajouté ; coût total et résultat bougent d’autant (hors effets induits)', () => {
  const off = bilan(ENTREE, null, {}), on = bilan(ENTREE, null, ON);
  assert.equal(on.status, 'ok');
  const p = on.data.postes.find((x) => x.label === 'Stationnements');
  assert.ok(p, 'poste Stationnements présent');
  assert.equal(p!.montant_eur, 400_000);
  assert.ok(!off.data.postes.some((x) => x.label === 'Stationnements'));
  // Le coût total augmente au moins du poste (frais financiers éventuels en plus) ; le résultat baisse d'autant.
  assert.ok(on.data.cout_total_eur - off.data.cout_total_eur >= 400_000);
  assert.ok(on.data.resultat_eur < off.data.resultat_eur);
  assert.ok(on.data.marge_sur_ca_pct < off.data.marge_sur_ca_pct);
  assert.equal(on.data.sous_sol_compte!.montant_eur, 400_000);
  assert.ok(on.data.hypotheses.some((h) => h.startsWith('Stationnements (forfait) : 400000 € HT — [H] 16 place(s) en sous-sol')));
  assert.match(on.message, /^STATIONNEMENT EN SOUS-SOL : dis « sous_sol_compte\.phrase »/);
  // Scénario « travaux +10 % » : le stationnement est rejoué avec les autres travaux.
  assert.ok(on.data.scenarios[2].cout_total_eur > off.data.scenarios[2].cout_total_eur);
});

test('allumé sans place, ou avec DPGF de la maquette : rien n’est ajouté', () => {
  const { places_sous_sol: _p, ...sansPlaces } = ENTREE;
  assert.deepEqual(figer(bilan(sansPlaces, null, ON)), figer(bilan(sansPlaces, null, {})));
  assert.deepEqual(figer(bilan({ ...ENTREE, places_sous_sol: 0 }, null, ON)), figer(bilan({ ...ENTREE, places_sous_sol: 0 }, null, {})));
  const DPGF = {
    lots: [{ code: '01', libelle: 'VRD', montantHT: 96_000 }, { code: '03', libelle: 'Gros œuvre', montantHT: 1_180_000 }, { code: '13', libelle: 'Plomberie', montantHT: 334_000 }],
    totalLotsHT: 1_610_000, source: 'DPGF FICTIVE d’essai', aleasTaux: 0.05, lignesARenseigner: 0, complet: true,
  };
  const c = complementDpgf(travauxDpgfDuContexte(DPGF as never)!);
  assert.deepEqual(figer(bilan(ENTREE, c, ON)), figer(bilan(ENTREE, c, {})));
});

test('avec le contrôle du coût : le sous-sol est dit « compté », plus de marge « avec sous-sol » à part', () => {
  const ctrl = bilan(ENTREE, null, { controleCout: true }).data.controle_cout!;
  assert.equal(ctrl.sous_sol!.compte_dans_bilan, false);
  assert.ok(ctrl.marge?.avec_sous_sol);
  const les2 = bilan(ENTREE, null, { controleCout: true, sousSol: true });
  const c2 = les2.data.controle_cout!;
  assert.equal(c2.sous_sol!.compte_dans_bilan, true);
  assert.equal(c2.marge?.avec_sous_sol, undefined);
  assert.ok(c2.ventilation.some((l) => l.cle === 'travaux.stationnements' && l.montant_eur === 400_000));
  // Le contrôle seul estimait la marge en ajoutant le sous-sol AU RATIO (VRD, aléas, honoraires en % le suivent) : plus
  // prudent que le poste direct compté ici (forfait sans % induits). La marge comptée est entre les deux.
  assert.ok(les2.data.marge_sur_ca_pct < ctrl.marge!.actuelle_pct);
  assert.ok(les2.data.marge_sur_ca_pct > ctrl.marge!.avec_sous_sol!.marge_sur_ca_pct);
});

test('moteur : stationnementsEur absent → entrées et bilan identiques ; présent → poste et hypothèse', () => {
  const p = { sdpM2: 1000, prixVenteEurM2: 5000, foncierEur: 500_000 };
  assert.deepEqual(figer(bilanProgramme({ ...p, stationnementsEur: undefined })), figer(bilanProgramme(p)));
  assert.deepEqual(figer(bilanProgramme({ ...p, stationnementsEur: 0 })), figer(bilanProgramme(p)));
  const r = bilanProgramme({ ...p, stationnementsEur: 250_000 });
  assert.equal(r.bilan!.postes.find((x) => x.cle === 'travaux.stationnements')!.montant_eur, 250_000);
  assert.ok(r.hypotheses.some((h) => h.cle === 'stationnementsEur' && h.valeur === 250_000));
});
