// tests/parcours/banc-elargi.test.ts — PARCOURS-BANC-4
// Jeu ÉLARGI du banc « Parcours complet » (tests/parcours/fixtures/parcelles-elargies.json : Paris 11e, Marseille 4e,
// Ladapeyre au RNU, Riguepeu en carte communale, Saint-Pierre-des-Corps en zone inondable, Castelnau-le-Lez), noté
// PAR PARCELLE. Planchers (tests/parcours/planchers-elargis.json) : chaque parcelle à sa mesure, jamais abaissés ;
// planchers communs = mesure de mpp-integration-18, planchers par branche en plus (le plus haut des deux, bloc par bloc).
// Le jeu de référence (banc.test.ts, planchers.json) n'est pas touché.
// Aucun réseau (fetch global interdit pendant le banc), aucun modèle, aucune base.
// Lancement (racine du dépôt) :
//   node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs \
//        --import ./scripts/crochets-tests.mjs --test tests/parcours/banc-elargi.test.ts
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import { lancerBanc, FIXTURES, RACINE, MODES, type ModeBanc, type ResultatBanc } from '../../scripts/parcours/banc.ts';
import type { VersionGrille } from '../../scripts/parcours/banc-grille.ts';

type Planchers = { total: number; blocs: Record<string, number> };
type ParCas = Record<string, Planchers>;
type Fichier = { communs: Record<ModeBanc, ParCas>; par_branche?: Record<string, Record<ModeBanc, ParCas>> };
// PARCOURS-BANC-5 (GRILLE À VALIDER PAR ALBÉ) : planchers d'avant = grille v4, vérifiés AVEC ELLE ; grille v5 : `grille_v5`.
// PARCOURS-BANC-7 (GRILLE v6 À VALIDER PAR ALBÉ) : grille v6 : `grille_v6` (par branche seulement).
const fichierV4 = JSON.parse(readFileSync(join(RACINE, 'tests', 'parcours', 'planchers-elargis.json'), 'utf8')) as Fichier & { grille_v5?: { par_branche?: Fichier['par_branche'] }; grille_v6?: { par_branche?: Fichier['par_branche'] } };
const fichiers: Record<VersionGrille, Fichier | null> = { v4: fichierV4, v5: fichierV4.grille_v5 ? { communs: {} as Fichier['communs'], par_branche: fichierV4.grille_v5.par_branche } : null,
  v6: fichierV4.grille_v6 ? { communs: {} as Fichier['communs'], par_branche: fichierV4.grille_v6.par_branche } : null };
const fichier = fichierV4;
// Branche DES PLANCHERS (PARCOURS-BANC-7) : BANC_BRANCHE choisit les planchers, jamais le code mesuré (celui de la copie
// où le test tourne) ; voir banc.test.ts et le journal PARCOURS-BANC-7 § 5.
function brancheMesuree(): string | null {
  if (process.env.BANC_BRANCHE) return process.env.BANC_BRANCHE;
  try {
    const b = execFileSync('git', ['rev-parse', '--abbrev-ref', 'HEAD'], { cwd: RACINE, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
    return b && b !== 'HEAD' ? b : null;
  } catch { return null; }
}
const BRANCHE = brancheMesuree();
function plancher(mode: ModeBanc, cas: string, g: VersionGrille = 'v4'): Planchers | null {
  const f = fichiers[g];
  if (!f) return null;
  const commun = f.communs[mode]?.[cas];
  const propre = BRANCHE ? f.par_branche?.[BRANCHE]?.[mode]?.[cas] : undefined;
  if (!commun && !propre) return null;
  const blocs: Record<string, number> = { ...(commun?.blocs ?? {}) };
  for (const [k, v] of Object.entries(propre?.blocs ?? {})) blocs[k] = Math.max(blocs[k] ?? 0, v);
  return { total: Math.max(commun?.total ?? 0, propre?.total ?? 0), blocs };
}

type Cas = { cle: string; idu: string; dvf?: boolean; adresse_reelle: string | null; choix: string; sources: Record<string, string> };
const jeu = JSON.parse(readFileSync(join(FIXTURES, 'parcelles-elargies.json'), 'utf8')) as { cas: Cas[] };

const appelsReseau: string[] = [];
const fetchOrigine = globalThis.fetch;
const resultats = new Map<ModeBanc, ResultatBanc>();
async function banc(mode: ModeBanc): Promise<ResultatBanc> {
  if (resultats.has(mode)) return resultats.get(mode)!;
  globalThis.fetch = (async (u: unknown) => { appelsReseau.push(String(u)); throw new Error('réseau interdit dans le banc'); }) as typeof fetch;
  try { resultats.set(mode, await lancerBanc({ mode, jeu: 'elargi' })); } finally { globalThis.fetch = fetchOrigine; }
  return resultats.get(mode)!;
}

test('jeu élargi : 4 à 6 parcelles réelles, choisies et sourcées', () => {
  assert.ok(jeu.cas.length >= 4 && jeu.cas.length <= 6, `${jeu.cas.length} parcelles`);
  assert.equal(new Set(jeu.cas.map((c) => c.idu)).size, jeu.cas.length, 'identifiants distincts');
  for (const c of jeu.cas) {
    assert.ok(c.choix && c.sources.contenance && c.sources.dvf && c.sources.urbanisme && c.sources.adresse, `${c.cle} : choix et sources`);
    if (c.dvf === false) assert.match(c.sources.dvf, /NON REJOUABLE/, `${c.cle} : DVF absent dit`);
  }
});

for (const mode of MODES) {
  test(`[${mode}] jeu élargi : aucun appel réseau, aucun marché inventé`, async () => {
    const r = await banc(mode);
    assert.deepEqual(appelsReseau, []);
    for (const m of r.missions) {
      const c = jeu.cas.find((x) => x.cle === m.cas)!;
      if (c.dvf === false) assert.notEqual(m.etapes.find((e) => e.code === 'M05')?.note, 'reussi', `${m.cas} : M05 sans DVF figé`);
      if (m.statutMission === 'en_attente_saisie') assert.ok(m.question, `${m.cas} : mission en attente sans question`);
      if (m.reponseSimulee) assert.ok(!/prix/i.test(m.reponseSimulee.champ), `${m.cas} : prix simulé`);
    }
  });

  test(`[${mode}] jeu élargi : chaque parcelle au-dessus de son plancher${BRANCHE && fichier.par_branche?.[BRANCHE] ? ` (planchers de ${BRANCHE})` : ''}`, async () => {
    const r = await banc(mode);
    for (const c of jeu.cas) {
      const p = plancher(mode, c.cle);
      assert.ok(p, `${c.cle} : aucun plancher (une nouvelle parcelle reçoit un plancher égal à sa mesure)`);
      const s = r.scoresParGrille.v4.parCas[c.cle];
      assert.ok(s.total >= p!.total, `${c.cle} : score ${s.total} < plancher ${p!.total}`);
      for (const b of s.blocs) assert.ok(b.points >= (p!.blocs[b.code] ?? 0), `${c.cle} ${b.code} : ${b.points} < plancher ${p!.blocs[b.code]} (${b.detail})`);
      // Grilles v5 et v6 (PARCOURS-BANC-7) : planchers par branche seulement (grille_v5, grille_v6), quand ils existent.
      for (const g of ['v5', 'v6'] as const) {
        const p5 = plancher(mode, c.cle, g);
        if (!p5) continue;
        const s5 = r.scoresParGrille[g].parCas[c.cle];
        assert.ok(s5.total >= p5.total, `${c.cle} grille ${g} : score ${s5.total} < plancher ${p5.total}`);
        for (const b of s5.blocs) assert.ok(b.points >= (p5.blocs[b.code] ?? 0), `${c.cle} grille ${g} ${b.code} : ${b.points} < plancher ${p5.blocs[b.code]} (${b.detail})`);
      }
    }
  });
}
