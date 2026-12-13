// supabase/functions/_shared/mission-carte/finitions-affichage-1-codes.test.ts
// FINITIONS-AFFICHAGE-1, décision n° 52 — le client lit le libellé des modules sans leur code (« M01 ») dans l'avancement,
// le récapitulatif des débits et des remboursements, la liste « En attente » et la colonne « Module et source » de M17.
// Le devis garde ses codes ; les identifiants techniques (id des étapes et des livrables) aussi. Aucun réseau, aucun modèle.
//   node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --test <ce fichier>
import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { devisDeSelection, selectionDuPack } from './configurateur.ts';
import { blocsDuRapport } from './recapitulatif.ts';
import type { EtatLigne, RapportExecution } from './execution.ts';

const T0 = Date.UTC(2026, 11, 13, 10, 0, 0);
const RE_CODE = /\bM\d{2}[ab]?\b/;

function rapport(statut: RapportExecution['statut'], lignes: EtatLigne[], extra: Partial<RapportExecution> = {}): RapportExecution {
  const totalDebite = lignes.reduce((s, l) => s + l.jetonsDebites, 0);
  const totalRembourse = lignes.reduce((s, l) => s + l.jetonsRembourses, 0);
  return { statut, raison: null, emissions: [], journal: [], bilan: { lignes, totalDebite, totalRembourse, perteAbsorbee: 0, reserve: totalDebite + totalRembourse, rendu: totalRembourse }, ...extra } as RapportExecution;
}
const ligne = (code: string, statut: string, debit: number, rembourse = 0, raison: string | null = null) =>
  ({ code, statut, prixJetons: debit + rembourse, jetonsDebites: debit, jetonsRembourses: rembourse, resultatVisibleLe: null, raison, regle: true }) as unknown as EtatLigne;

test('avancement et récapitulatif : libellés sans code ; id des étapes inchangés', () => {
  const sel = selectionDuPack('faisabilite');
  const devis = devisDeSelection(sel, { maintenant: T0 });
  const lignes = devis.lignes.map((l, i) => ligne(l.code, i === devis.lignes.length - 1 ? 'rembourse' : 'livre', i === devis.lignes.length - 1 ? 0 : l.prix_jetons, i === devis.lignes.length - 1 ? l.prix_jetons : 0, i === devis.lignes.length - 1 ? 'panne (essai)' : null));
  const blocs = blocsDuRapport(devis, rapport('terminee', lignes), { fictif: false, missionId: 'mc-fa1' }) as unknown as Array<Record<string, any>>;
  const prog = blocs.find((b) => b.type === 'progression_taches')!;
  for (const [i, e] of (prog.etapes as Array<{ id: string; libelle: string }>).entries()) {
    assert.equal(e.libelle, devis.lignes[i].libelle, e.libelle);
    assert.ok(!RE_CODE.test(e.libelle), e.libelle);
    assert.equal(e.id, `mc-fa1-${devis.lignes[i].code}`);
  }
  const recap = blocs.find((b) => b.type === 'texte' && /Récapitulatif de la mission/.test(b.markdown))!.markdown as string;
  assert.ok(!RE_CODE.test(recap), recap);
  assert.match(recap, /\n- Identification foncière et cadastre : \d+ jetons \(/);
  assert.match(recap, /\*\*Remboursés\*\*\n- [^\n]+ : \d+ jetons \([^)]*\) remboursés — panne \(essai\)/);
});

test('mission en attente : la liste « En attente » donne les libellés sans code', () => {
  const sel = selectionDuPack('faisabilite');
  const devis = devisDeSelection(sel, { maintenant: T0 });
  const lignes = devis.lignes.map((l) => ligne(l.code, l.code === 'M01' ? 'livre' : 'en_attente', l.code === 'M01' ? l.prix_jetons : 0));
  const enAttente = devis.lignes.filter((l) => l.code !== 'M01').map((l) => l.code);
  const r = rapport('en_attente_saisie', lignes, { enAttente, saisie: { code: 'M06', champ: 'hauteur_ou_niveaux', question: 'Quelle hauteur ?', explication: 'Essai.' } } as never);
  const blocs = blocsDuRapport(devis, r, { fictif: false, missionId: 'mc-fa1' }) as unknown as Array<Record<string, any>>;
  const md = blocs.find((b) => b.type === 'texte' && /En attente/.test(b.markdown))!.markdown as string;
  const attendus = devis.lignes.filter((l) => l.code !== 'M01').map((l) => l.libelle).join(', ');
  assert.ok(md.includes(`En attente (non démarrés, rien n’est débité) : ${attendus}.`), md);
  assert.ok(!RE_CODE.test(md), md);
});

test('le devis garde ses codes (il n’est pas touché) ; M17 n’écrit plus « M01 — … » dans la colonne « Module et source »', () => {
  const devis = devisDeSelection(selectionDuPack('faisabilite'), { maintenant: T0 });
  assert.ok(devis.lignes.every((l) => RE_CODE.test(l.code)));
  const src = readFileSync(new URL('../../copilot-chat/agent/mission-carte-documents.ts', import.meta.url), 'utf8');
  assert.ok(!/'M\d{2} — /.test(src), 'source de colonne écrite avec un code');
  assert.match(src, /`\$\{nomModule\('M01'\)\} — cadastre`/);
});
