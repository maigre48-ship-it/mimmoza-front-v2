// supabase/functions/import-plans-v1/tests/import-plans-corrections.test.ts
// RELECTURE-PLANS-2 — corrections VALIDÉES par l'utilisateur après la relecture visuelle d'un plan, écrites dans une
// NOUVELLE version du projet (les précédentes restent), avec la provenance « corrigé par l'utilisateur après relecture
// Sonnet ». DXF FICTIF généré ici ; paquet du Studio réel ; faux client en mémoire de projet-core-v1. Aucun réseau.
// Node : node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --test <ce fichier>
/* eslint-disable @typescript-eslint/no-explicit-any -- lecture libre des sorties dans les assertions */
// deno-lint-ignore-file no-explicit-any
import * as na from 'node:assert/strict';
import * as paquet from '../../_shared/importPlans/importPlans.mjs';
import { ENTETE_RELECTURE, type ModuleImportPlans, traiterImportPlans } from '../handler.ts';
import { traiterRequete as traiterProjetCore } from '../../projet-core-v1/handler.ts';
import { fauxClient, nouvelleBase, type BaseFactice } from '../../projet-core-v1/tests/faux-client.ts';
import { grapheDeVersion } from '../../_shared/projet/depot.ts';
import { validerCartePlan } from '../../../../src/spaces/copilot/rendu/cartePlan.ts';
import { correctionsPourProjet, planResumeDeNiveau } from '../../../../src/spaces/copilot/rendu/relecturePlan.ts';
import type { RelectureValidee } from '../../_shared/plans/relecture.ts';

const UID = '0a0a0a0a-0000-4000-8000-000000000001';
const CONV = '0c0c0c0c-0000-4000-8000-000000000002';
const CHEMIN = `${UID}/${CONV}/20261203-101500-plan-rdc.dxf`;

/** DXF ASCII FICTIF : RDC 12 × 8 m, une cloison, deux pièces étiquetées. */
function dxfSynthetique(): Uint8Array {
  const L: string[] = [];
  const p = (...xs: (string | number)[]) => { L.push(...xs.map(String)); };
  p(0, 'SECTION', 2, 'HEADER', 9, '$ACADVER', 1, 'AC1015', 9, '$INSUNITS', 70, 6, 0, 'ENDSEC');
  p(0, 'SECTION', 2, 'TABLES', 0, 'TABLE', 2, 'LAYER', 70, 3);
  for (const n of ['A-MUR', 'A-CLOISON', 'A-TEXTE', 'A-COTATION']) p(0, 'LAYER', 2, n, 70, 0, 62, 7, 6, 'CONTINUOUS');
  p(0, 'ENDTAB', 0, 'ENDSEC', 0, 'SECTION', 2, 'ENTITIES');
  const rect = (c: string, x0: number, y0: number, x1: number, y1: number) => { p(0, 'LWPOLYLINE', 8, c, 90, 4, 70, 1); for (const [x, y] of [[x0, y0], [x1, y0], [x1, y1], [x0, y1]]) p(10, x!, 20, y!); };
  rect('A-MUR', 0, 0, 12, 0.2); rect('A-MUR', 0, 7.8, 12, 8); rect('A-MUR', 0, 0.2, 0.2, 7.8); rect('A-MUR', 11.8, 0.2, 12, 7.8);
  rect('A-CLOISON', 6.95, 0.2, 7.05, 7.8);
  const texte = (x: number, y: number, h: number, t: string) => p(0, 'TEXT', 8, 'A-TEXTE', 10, x, 20, y, 40, h, 1, t);
  texte(3, 4, 0.3, 'Séjour 51,60 m²'); texte(9, 4, 0.3, 'Chambre 35,90 m²'); texte(4, -1.5, 0.5, 'PLAN DU REZ-DE-CHAUSSEE');
  p(0, 'LINE', 8, 'A-COTATION', 10, 0, 20, -0.8, 11, 12, 21, -0.8); texte(5.8, -0.7, 0.25, '12,00');
  p(0, 'ENDSEC', 0, 'EOF');
  return new TextEncoder().encode(L.join('\n') + '\n');
}

async function projetAvecV1(base: BaseFactice): Promise<string> {
  const r = await traiterProjetCore(new Request('https://local/projet-core-v1/projets', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ nom: 'Projet FICTIF relecture' }) }),
    { db: fauxClient(base, UID), userId: UID, maintenant: () => new Date('2026-12-03T10:00:00Z') });
  const j: any = await r.json();
  na.equal(r.status, 201, JSON.stringify(j));
  return j.projet.id;
}
const deps = (base: BaseFactice, projetId: string | null) => ({
  userId: UID, db: fauxClient(base, UID),
  telecharger: async (c: string) => (c === CHEMIN ? dxfSynthetique() : null),
  compterPagesPdf: async () => 1,
  module: paquet as unknown as ModuleImportPlans,
  projetDeConversation: async (c: string) => (c === CONV ? projetId : null),
  accepterV2: true,
  maintenant: () => new Date('2026-12-03T10:15:00Z'),
});
const requete = (corps: unknown, valide = true) => new Request('https://local/import-plans-v1', {
  method: 'POST', headers: { 'Content-Type': 'application/json', ...(valide ? { [ENTETE_RELECTURE]: 'validee' } : {}) }, body: JSON.stringify(corps),
});

/** Relecture SIMULÉE (forme de relire-plan-v1) sur la carte lue : surface du séjour et pièce manquante. */
function relectureFictive(ids: { sejour: string; chambre: string }): RelectureValidee {
  return {
    version: 'relecture-plans-1', lisible: true, remarque: null, rejetees: [],
    pieces: [
      { id: ids.sejour, pieceId: ids.sejour, nomActuel: 'Séjour', verdict: 'surface_a_corriger', nomVu: null, surfaceVueM2: 49.8, texteLu: 'Séjour 49,80 m²', justification: 'Étiquette au centre du séjour.' },
      { id: ids.chambre, pieceId: ids.chambre, nomActuel: 'Chambre', verdict: 'nom_a_corriger', nomVu: 'Chambre 1', texteLu: 'Chambre 1', justification: 'Étiquette à droite.' },
    ],
    ajouts: [{ id: 'manquante-1', pieceId: null, nomActuel: null, verdict: 'piece_manquante', nomVu: 'Cellier', surfaceVueM2: 3.2, texteLu: 'Cellier 3,20 m²', justification: 'Petite pièce en bas à gauche.' }],
  };
}

Deno.test('RELECTURE-PLANS-2 — corrections validées → NOUVELLE version du projet, provenance dite, précédentes gardées', async () => {
  const base = nouvelleBase();
  const projetId = await projetAvecV1(base);
  // 1. Lecture initiale : version 2 ; la carte porte les identifiants de pièce.
  const r1 = await traiterImportPlans(requete({ pieces_jointes: [CHEMIN], conversation_id: CONV }, false), deps(base, projetId));
  const j1: any = await r1.json();
  na.equal(j1.enregistrement.enregistre, true, JSON.stringify(j1.enregistrement).slice(0, 300));
  na.equal(j1.enregistrement.version.n, 2);
  const carte = validerCartePlan(j1.mimmoza_plan)!;
  const niveau = carte.niveaux[0]!;
  const sejour = niveau.pieces.find((p) => p.nom === 'Séjour')!, chambre = niveau.pieces.find((p) => p.nom === 'Chambre')!;
  na.ok(sejour.id && chambre.id, 'identifiants de pièce dans la carte');
  // Le résumé envoyé à la relecture désigne les pièces par ces identifiants.
  na.deepEqual(planResumeDeNiveau(carte, niveau).pieces.map((p) => p.id), niveau.pieces.map((p) => p.id));

  // 2. L'utilisateur accepte la surface et la pièce manquante, refuse le renommage.
  const relecture = relectureFictive({ sejour: sejour.id!, chambre: chambre.id! });
  const corrections = correctionsPourProjet(niveau, relecture, { [sejour.id!]: 'accepte', [chambre.id!]: 'refuse', 'manquante-1': 'accepte' });
  na.equal(corrections.length, 2);
  const r2 = await traiterImportPlans(requete({ pieces_jointes: [CHEMIN], conversation_id: CONV, corrections, relecture: { modele: 'claude-sonnet-4-6', date: '2026-12-03T10:20:00Z' } }), deps(base, projetId));
  const j2: any = await r2.json();
  na.equal(r2.status, 200, JSON.stringify(j2).slice(0, 400));
  na.equal(j2.enregistrement.enregistre, true, JSON.stringify(j2.enregistrement).slice(0, 400));
  na.equal(j2.enregistrement.version.n, 3);
  na.equal(base.projet_versions.length, 3, 'les versions 1 et 2 restent');
  const v3: any = base.projet_versions.find((v: any) => v.n === 3);
  na.equal(v3.origine, 'utilisateur');
  na.match(v3.libelle, /^Plan corrigé après relecture/);
  na.match(v3.note, /Corrigé par l’utilisateur après relecture Sonnet : 2 corrections/);
  na.equal(j2.resultat.data.corrections.appliquees.length, 2);
  na.match(j2.resultat.message, /Enregistré comme version 3/);
  // Carte corrigée : surface ÉCRITE corrigée, pièce ajoutée sans contour, la chambre garde son nom.
  const c2 = validerCartePlan(j2.mimmoza_plan)!;
  const s2 = c2.niveaux[0]!.pieces.find((p) => p.id === sejour.id)!;
  na.equal(s2.surface, 49.8);
  na.equal(s2.nature, 'lu');
  const cel = c2.niveaux[0]!.pieces.find((p) => p.nom === 'Cellier')!;
  na.equal(cel.isolee, false);
  na.equal(cel.surface, 3.2);
  na.ok(c2.niveaux[0]!.pieces.some((p) => p.nom === 'Chambre'));
  // Graphe de la version 3 : provenance dans les valeurs et dans l'extension ; surface MESURÉE identique à la version 2.
  const db = fauxClient(base, UID);
  const g2: any = await grapheDeVersion(db, base.projet_versions.find((v: any) => v.n === 2) as any);
  const g3: any = await grapheDeVersion(db, v3);
  const ext2 = g2.extensions['x-mpp-import-plans'], ext3 = g3.extensions['x-mpp-import-plans'];
  const p2 = ext2.niveaux[0].pieces.find((p: any) => p.id === sejour.id), p3 = ext3.niveaux[0].pieces.find((p: any) => p.id === sejour.id);
  na.equal(p3.surfaceEcrite.valeur, 49.8);
  na.equal(p3.surfaceEcrite.nature, 'lu');
  na.match(p3.surfaceEcrite.source, /^corrigé par l’utilisateur après relecture Sonnet \(écrit sur le plan : « Séjour 49,80 m² »\)$/);
  na.deepEqual(p3.surfaceCalculee, p2.surfaceCalculee, 'la surface mesurée n’est pas modifiée');
  na.deepEqual(p3.contour, p2.contour, 'le contour n’est pas modifié');
  const cel3 = ext3.niveaux[0].pieces.find((p: any) => p.nom.valeur === 'Cellier');
  na.equal(cel3.contour, null);
  na.equal(cel3.surfaceCalculee.valeur, null);
  na.equal(ext3.corrections.appliquees.length, 2);
  na.equal(ext3.corrections.modele, 'claude-sonnet-4-6');
  na.equal(ext2.corrections, undefined);
  na.ok(ext3.incertitudes.some((i: any) => i.element === cel3.id && /à vérifier/.test(i.message)));
});

Deno.test('RELECTURE-PLANS-2 — sans l’en-tête de la relecture validée, les corrections sont ignorées (pas de version corrigée)', async () => {
  const base = nouvelleBase();
  const projetId = await projetAvecV1(base);
  const r = await traiterImportPlans(requete({ pieces_jointes: [CHEMIN], conversation_id: CONV, corrections: [{ niveauId: 'p1', pieceId: 'x', genre: 'nom', nom: 'Salon' }] }, false), deps(base, projetId));
  const j: any = await r.json();
  na.equal(r.status, 200);
  na.equal(j.resultat.data.corrections, undefined);
  const v: any = base.projet_versions.find((x: any) => x.n === 2);
  na.equal(v.origine, 'import', 'version d’import ordinaire, pas une version corrigée');
});

Deno.test('RELECTURE-PLANS-2 — corrections inapplicables : rien n’est enregistré, la raison est dite ; entrée invalide refusée', async () => {
  const base = nouvelleBase();
  const projetId = await projetAvecV1(base);
  const r = await traiterImportPlans(requete({ pieces_jointes: [CHEMIN], conversation_id: CONV, corrections: [{ niveauId: 'inconnu', pieceId: 'x', genre: 'nom', nom: 'Salon' }] }), deps(base, projetId));
  const j: any = await r.json();
  na.equal(r.status, 200);
  na.equal(j.enregistrement.enregistre, false);
  na.match(j.enregistrement.raison, /aucune correction applicable/);
  na.equal(base.projet_versions.length, 1);
  const mauvais = await traiterImportPlans(requete({ pieces_jointes: [CHEMIN], conversation_id: CONV, corrections: 'tout' }), deps(base, projetId));
  na.equal(mauvais.status, 400);
  const vide = await traiterImportPlans(requete({ pieces_jointes: [CHEMIN], conversation_id: CONV, corrections: [] }), deps(base, projetId));
  na.equal(vide.status, 400);
});
