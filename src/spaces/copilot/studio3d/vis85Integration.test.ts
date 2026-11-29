// npx tsx --test src/spaces/copilot/studio3d/vis85Integration.test.ts
// VIS-85 (28/11/2026) — LOT D'INTÉGRATION côté site : branchements de VIS-83 (variantes de façade, configurateur).
//  1. Les outils `variantes_facade` et `configurateur_lot` rendent une carte de commande transmise au Studio.
//  2. Compte rendu « Variante X retenue » → trace « Habiller le projet » rangée (fichier joint ou stockage partagé).
//  3. Cartes du chat : lecture, un bouton = une commande ; câblage dans CopilotMessage.
// Chaque test échoue sans son branchement.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import {
  lettreVarianteRetenue, lireCarteCommande, OUTIL_CONFIGURATEUR_LOT, OUTIL_VARIANTES_FACADE, recevoirCompteRendu, reinitialiserCommandesSite, varianteDuCompteRendu,
  type DepsPontSite, type TraceStudio,
} from './pontCommandesSite.ts';
import type { ChargeCompteRendu, StockageSimple } from '../../promoteur/shared/echangeStudio/pontCommandesStudio.ts';
import { CLE_VARIANTE_RETENUE, matieresVarianteDesTraces, NOM_FICHIER_VARIANTE } from '../../../lib/variantes/varianteFacade.ts';
import { boutonsConfigurateur, boutonsVariantes } from '../../../lib/variantes/cartesVis83.ts';
import { habillageDesTraces } from '../../../lib/studio/habillageProjet.ts';
import { demandeDuBouton, lireCartesVis83 } from './vis83Chat.ts';

const ici = path.dirname(fileURLToPath(import.meta.url));
const CONV = '11111111-2222-3333-4444-555555555555';
const PROJET = `mzchat-${CONV}`;
const V = { format: 'mimmozia.variante-facade-retenue', v: 1, variante: 'B', style_facade: 'neo_basque', matieres: { menuiseries: 'av-aluminium-blanc', toiture: 'av-ardoise' }, resume: 'façade néo-basque ; menuiseries aluminium blanc, toiture ardoise', empreinte_modele: 'mb1-0000abcd', le: '2026-11-28T10:00:00.000Z' };
const octetsV = (v: unknown = V): ArrayBuffer => new TextEncoder().encode(JSON.stringify(v)).buffer as ArrayBuffer;
const memoire = (init: Record<string, string> = {}): StockageSimple => { const d = new Map(Object.entries(init)); return { getItem: (k) => d.get(k) ?? null, setItem: (k, v) => { d.set(k, v); } }; };
const compteRendu = (requeteId: string, extra: Partial<ChargeCompteRendu> = {}): ChargeCompteRendu => ({
  requeteId, projetId: PROJET, statut: 'fait', message: 'Variante B retenue : néo-basque.', commandeId: 'variantes-facade', libelle: 'Variantes de façade',
  origine: { conversationId: CONV, messageId: 'msg-base-1', appelId: 'toolu_v' }, fichiers: [], surfaces: null, termineLe: Date.parse('2026-11-28T10:00:05Z'), ...extra,
});
const fichierV = (v: unknown = V) => ({ nom: NOM_FICHIER_VARIANTE, mime: 'application/json', format: 'autre' as const, octets: octetsV(v), taille: 10 });
function deps(stockage: StockageSimple | null = null) {
  const ranges: TraceStudio[] = [];
  const deposes: string[] = [];
  const d = {
    ranger: (t: TraceStudio) => { ranges.push(t); },
    deposer: async (f: { nom: string; format: string }) => { deposes.push(f.nom); return { nom: f.nom, format: f.format, url: `https://x/${f.nom}`, chemin: `u/${f.nom}`, note: null }; },
    messages: () => [], conversationCourante: () => CONV, stockage,
  };
  return { ranges, deposes, d: d as unknown as DepsPontSite };
}
const sortie = (data: Record<string, unknown>) => ({ status: 'ok', data: { carte: 'commande-studio', phrase: null, emis_le: 1, ...data } });
const TC_VARIANTES = { id: 'toolu_v', name: 'variantes_facade', status: 'complete', output: sortie({ commande: { id: 'variantes-facade', params: { action: 'comparer', demande: 'bois et zinc et néo-basque côte à côte' } }, libelle: 'Variantes de façade', variantes_facade: { styles: ['contemporain_bois_zinc', 'neo_basque'], mode: 'cote', matieres: {} } }) };
const TC_CONFIG = { id: 'toolu_c', name: 'configurateur_lot', status: 'complete', output: sortie({ commande: { id: 'configurateur-lot', params: { lot: 'A305', action: 'choisir' } }, libelle: 'Finitions du lot A305', configurateur_lot: { lot: 'A305', choix: { sol: 'parquet foncé', cuisine: 'chêne' }, action: 'choisir' } }) };

test('VIS-85 · A.d — les outils variantes_facade et configurateur_lot rendent une carte de commande transmise au Studio', () => {
  assert.equal(OUTIL_VARIANTES_FACADE, 'variantes_facade');
  assert.equal(OUTIL_CONFIGURATEUR_LOT, 'configurateur_lot');
  const v = lireCarteCommande(TC_VARIANTES);
  assert.equal(v?.commande?.id, 'variantes-facade');
  assert.equal(v?.libelle, 'Variantes de façade');
  const c = lireCarteCommande(TC_CONFIG);
  assert.equal(c?.commande?.id, 'configurateur-lot');
  assert.equal(c?.commande?.params.lot, 'A305');
  // Un autre outil qui rendrait la même forme n'est toujours pas transmis ; un appel en cours non plus.
  assert.equal(lireCarteCommande({ ...TC_VARIANTES, name: 'outil_inconnu' }), null);
  assert.equal(lireCarteCommande({ ...TC_VARIANTES, status: 'running' }), null);
});

test('VIS-85 · A.d — « Variante B retenue » : la trace de la variante est rangée (fichier joint), le JSON n’est pas déposé', async () => {
  reinitialiserCommandesSite();
  const { ranges, deposes, d } = deps();
  const suivi = await recevoirCompteRendu(compteRendu('req-var-0001', { fichiers: [fichierV()] }), d, new Set());
  assert.equal(suivi?.etat, 'fait');
  assert.deepEqual(deposes, [], 'le JSON de transport n’est pas un document déposé');
  assert.deepEqual(suivi?.fichiers, [], 'ni listé dans la carte');
  assert.equal(ranges.length, 2, 'compte rendu + variante');
  assert.equal(ranges[0]!.params.origine, 'studio');
  const t = ranges[1]!;
  assert.equal(t.messageId, 'msg-base-1');
  assert.equal(t.outcome, 'done');
  assert.match(t.message, /^Variante B retenue dans le Studio — style de façade/);
  assert.deepEqual((t.params.variante_facade as { variante: string; matieres: unknown }).matieres, V.matieres);
  // La trace est lue par les chemins existants : style (VIS-71) et matières par zone (VIS-83).
  assert.equal(habillageDesTraces([t.params]).styleFacade?.id, 'neo_basque');
  assert.deepEqual(matieresVarianteDesTraces([t.params])?.matieres, V.matieres);
});

test('VIS-85 · A.d — sans fichier joint : variante lue dans le stockage partagé avec le Studio', async () => {
  reinitialiserCommandesSite();
  const { ranges, d } = deps(memoire({ [`${CLE_VARIANTE_RETENUE}:${PROJET}`]: JSON.stringify(V) }));
  await recevoirCompteRendu(compteRendu('req-var-0002'), d, new Set());
  assert.equal(ranges.length, 2);
  assert.equal((ranges[1]!.params.variante_facade as { variante: string }).variante, 'B');
});

test('VIS-85 · A.d — jamais de variante devinée : autre commande, échec, lettre différente, phrase sans « retenue », aucune source', async () => {
  const s = memoire({ [`${CLE_VARIANTE_RETENUE}:${PROJET}`]: JSON.stringify(V) });
  assert.equal(varianteDuCompteRendu(compteRendu('r1', { commandeId: 'grille-vente' }), s), null);
  assert.equal(varianteDuCompteRendu(compteRendu('r2', { statut: 'echec' }), s), null);
  assert.equal(varianteDuCompteRendu(compteRendu('r3', { message: 'Variante C retenue.' }), s), null, 'la variante du stockage (B) n’est pas celle du compte rendu (C)');
  assert.equal(varianteDuCompteRendu(compteRendu('r4', { message: 'Variantes A et B affichées côte à côte.' }), s), null);
  assert.equal(varianteDuCompteRendu(compteRendu('r5'), null), null);
  assert.equal(varianteDuCompteRendu(compteRendu('r6'), s)?.variante, 'B');
  assert.equal(lettreVarianteRetenue('Variante d retenue'), 'D');
  assert.equal(lettreVarianteRetenue('Variante E retenue'), null);
  reinitialiserCommandesSite();
  const { ranges, d } = deps(s);
  await recevoirCompteRendu(compteRendu('req-var-0003', { message: 'Variantes A et B affichées côte à côte.' }), d, new Set());
  assert.equal(ranges.length, 1, 'seul le compte rendu est rangé');
});

test('VIS-85 · A.d — cartes du chat : lecture des sorties, un bouton = une commande du pont', () => {
  const v = lireCartesVis83(TC_VARIANTES);
  assert.deepEqual(v?.variantes?.styles, ['contemporain_bois_zinc', 'neo_basque']);
  assert.equal(v?.configurateur, null);
  const c = lireCartesVis83(TC_CONFIG);
  assert.equal(c?.configurateur?.lot, 'A305');
  assert.equal(lireCartesVis83({ ...TC_VARIANTES, status: 'running' }), null);
  assert.equal(lireCartesVis83({ ...TC_VARIANTES, output: { status: 'error', message: 'x' } }), null);
  assert.equal(lireCartesVis83({ ...TC_VARIANTES, name: 'grille_vente' }), null);
  const b = boutonsVariantes(v!.variantes!, 'toolu_v').find((x) => x.params.action === 'retenir' && x.params.variante === 'B')!;
  const d = demandeDuBouton(b, CONV, 'msg-base-1')!;
  assert.equal(d.projetId, PROJET);
  assert.equal(d.appelId, 'toolu_v:retenir-B');
  assert.deepEqual(d.commande, { id: 'variantes-facade', params: { action: 'retenir', variante: 'B' } });
  const pdf = boutonsConfigurateur(c!.configurateur!, 'toolu_c').find((x) => x.params.action === 'pdf')!;
  assert.deepEqual(demandeDuBouton(pdf, CONV, 'msg-base-1')!.commande, { id: 'configurateur-lot', params: { lot: 'A305', action: 'pdf' } });
  // Réponse non persistée ou pas de conversation : rien n'est envoyé (le compte rendu ne pourrait pas se rattacher).
  assert.equal(demandeDuBouton(b, CONV, 'local-123'), null);
  assert.equal(demandeDuBouton(b, null, 'msg-base-1'), null);
});

test('VIS-85 · A.d — câblage : CopilotMessage rend les cartes VIS-83 avant la carte de commande générique', () => {
  const msg = readFileSync(path.join(ici, '../components/CopilotMessage.tsx'), 'utf8');
  const iVis83 = msg.indexOf('if (lireCartesVis83(tc)) return <CartesVis83Chat key={tc.id} tc={tc} messageId={message.id} conversationId={conversationId} />;');
  const iCmd = msg.indexOf('{ const cmd = lireCarteCommande(tc); if (cmd) return <CarteCommandeStudio');
  assert.ok(iVis83 > 0, 'cartes VIS-83 rendues');
  assert.ok(iCmd > iVis83, 'avant la carte de commande générique (sinon la carte VIS-83 ne s’afficherait jamais)');
  const carte = readFileSync(path.join(ici, 'CartesVis83Chat.tsx'), 'utf8');
  assert.match(carte, /<CarteVariantesFacade carte=\{cartes\.variantes\} appelId=\{tc\.id\} envoyer=\{envoyer\} \/>/);
  assert.match(carte, /<CarteFinitionsLot carte=\{cartes\.configurateur\} appelId=\{tc\.id\} envoyer=\{envoyer\} \/>/);
  assert.match(carte, /void envoyerCommandeStudio\(d\)/);
  // Lisibilité dans .jarvis-dossier (color: inherit !important) : encre explicite, bouton actif #dbeafe / #1e3a8a.
  const ui = readFileSync(path.join(ici, '../../../lib/variantes/CartesVis83.tsx'), 'utf8');
  assert.ok(ui.includes("'#dbeafe'") && ui.includes("'#1e3a8a'") && ui.includes("background: '#ffffff', color: ENCRE"));
});
