// deno test --no-lock --no-check --node-modules-dir=none -A supabase/functions/copilot-chat/agent/bim16-chat.test.ts
// BIM-16 — « tout piloté par le chat » : demandes naturelles → outil `bim_cout_travaux` proposé (bonne intention),
// bonne action, bonne commande du pont (validée), coût annoncé, carte avec l'action suivante ; branchement dans index.ts.
import * as na from 'node:assert/strict';
const assertEquals = (a: unknown, b: unknown, m?: string) => na.deepStrictEqual(a, b, m);
const assert = (v: unknown, m?: string) => na.ok(v, m);
import { bimPertinent, executerOutilBimTravaux, OUTIL_BIM_TRAVAUX, OUTIL_BIM_TRAVAUX_DEF } from './bim-travaux.ts';
import { entreeCatalogue, validerCommandeChat } from '../../../../src/spaces/promoteur/shared/echangeStudio/pontCommandesStudio.ts';
import { PHRASE_COUT_BIM } from '../../../../src/lib/bim/commandesBim.ts';

type Data = { carte: string; commande?: { id: string; params: Record<string, unknown> } | null; bim: { action: string; lots?: string[]; isoler?: boolean } };
const env = (t: string) => ({ texteRecu: t, maintenant: () => 1_000 });
/** Sans action du modèle : la phrase REÇUE décide (chemin de secours sans IA). */
const tour = (t: string) => executerOutilBimTravaux({ demande: t }, env(t));

const CAS: readonly { phrase: string; action: string; commande: { id: string; params: Record<string, unknown> } | null; lots?: string[] }[] = [
  { phrase: 'chiffre-moi le projet', action: 'chiffrer-lots', commande: { id: 'bim-chiffrer', params: { niveau: 'lot' } } },
  { phrase: 'passe en DPGF', action: 'chiffrer-dpgf', commande: { id: 'bim-chiffrer', params: { niveau: 'dpgf' } } },
  { phrase: 'montre-moi le lot plomberie', action: 'voir-maquette', commande: null, lots: ['14'] },
  { phrase: 'mets mon prix de béton à 180 €/m³', action: 'prix-ouvrage', commande: { id: 'bim-prix-ouvrage', params: { ouvrage: 'beton', prix: 180, unite: 'm3' } } },
  { phrase: 'génère les plans pour le permis', action: 'plans', commande: { id: 'bim-plans', params: { planches: 'garde,masse,niveaux,coupes,facades,toiture' } } },
  { phrase: 'est-ce que c’est PMR ?', action: 'controle-pmr', commande: { id: 'bim-controle-pmr', params: {} } },
  { phrase: 'passe en dalle épaisse', action: 'structure', commande: { id: 'bim-structure', params: { systeme: 'dalle-epaisse' } } },
  { phrase: 'exporte l’IFC', action: 'telecharger-ifc', commande: { id: 'bim-telecharger', params: { fichier: 'ifc' } } },
  { phrase: 'exporte la DPGF en Excel', action: 'telecharger-dpgf', commande: { id: 'bim-telecharger', params: { fichier: 'dpgf-xlsx' } } },
  { phrase: 'j’ai modifié le programme, régénère le BIM et les plans', action: 'regenerer', commande: { id: 'bim-regenerer', params: { plans: true } } },
  { phrase: 'montre-moi les voisins et le relief dans la vue 3D', action: 'contexte-reel', commande: { id: 'contexte-reel', params: { voisins: true, relief: true } } },
  { phrase: 'fais la notice d’accessibilité en PDF', action: 'plans', commande: { id: 'bim-plans', params: { planches: 'accessibilite', formats: 'pdf' } } },
  { phrase: 'les plans de niveaux en PNG et DXF au 1/50', action: 'plans', commande: { id: 'bim-plans', params: { planches: 'niveaux', formats: 'dxf,png', echelle: '50' } } },
];

Deno.test('BIM-16 — demandes naturelles : outil proposé, bonne action, bonne commande, coût annoncé', () => {
  for (const c of CAS) {
    assert(bimPertinent([c.phrase]), `outil non proposé pour « ${c.phrase} »`);
    const r = tour(c.phrase);
    assertEquals(r.status, 'ok', `${c.phrase} : ${r.message}`);
    const d = r.data as unknown as Data;
    assertEquals(d.bim.action, c.action, c.phrase);
    if (c.commande) {
      assertEquals(d.carte, 'commande-studio', c.phrase);
      assertEquals(d.commande, c.commande, c.phrase);
      assert(validerCommandeChat(c.commande.id, c.commande.params).ok, `${c.phrase} : commande invalide pour le pont`);
    } else {
      assertEquals(d.carte, 'bim-maquette', c.phrase);
      assertEquals(d.bim.lots, c.lots, c.phrase);
    }
    assert(r.message!.includes(PHRASE_COUT_BIM), `${c.phrase} : coût non annoncé`);
  }
});

Deno.test('BIM-16 — « seulement l’électricité » : lots isolés ; refus motivés sans envoi', () => {
  const d = tour('montre-moi seulement l’électricité sur la maquette').data as unknown as Data;
  assertEquals(d.bim, { action: 'voir-maquette', lots: ['16'], isoler: true });
  const sansPrix = executerOutilBimTravaux({ action: 'prix-ouvrage', ouvrage: 'béton' }, env('change le prix du béton'));
  assertEquals(sansPrix.status, 'error');
  const structure = executerOutilBimTravaux({ action: 'structure', systeme: 'poteaux-poutres' }, env('structure en poteaux'));
  assertEquals(structure.status, 'error');
  // Phrases hors BIM : l'outil n'est pas proposé.
  for (const t of ['quel est le statut du lot 12 ?', 'bonjour', 'trouve-moi un terrain à Bayonne']) assert(!bimPertinent([t]), t);
});

Deno.test('BIM-16 — catalogue du pont et déclaration de l’outil', () => {
  for (const id of ['bim-controle-pmr', 'bim-plans', 'bim-prix-ouvrage', 'bim-structure', 'bim-regenerer', 'contexte-reel']) assert(entreeCatalogue(id), id);
  const p = OUTIL_BIM_TRAVAUX_DEF.input_schema.properties as Record<string, { enum?: string[] }>;
  for (const a of ['controle-pmr', 'plans', 'prix-ouvrage', 'structure', 'regenerer', 'contexte-reel']) assert(p.action!.enum!.includes(a), a);
  for (const k of ['planches', 'formats', 'ouvrage', 'prix_unitaire', 'systeme', 'voisins', 'relief', 'isoler']) assert(k in p, k);
  assert(OUTIL_BIM_TRAVAUX_DEF.description.includes(PHRASE_COUT_BIM));
});

Deno.test('BIM-16 — branchement dans index.ts (outil proposé quand le tour en parle)', async () => {
  const src = await Deno.readTextFile(new URL('../index.ts', import.meta.url));
  assert(src.includes('bimPertinent([userText'), 'bimPertinent non appelé sur le message reçu');
  assert(src.includes(`case OUTIL_BIM_TRAVAUX:`) && OUTIL_BIM_TRAVAUX === 'bim_cout_travaux');
});
