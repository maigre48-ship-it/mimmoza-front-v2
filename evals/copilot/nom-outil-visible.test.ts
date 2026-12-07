// evals/copilot/nom-outil-visible.test.ts — FIABILITE-CORR-1 (07/12/2026), défaut 9 (cas FIA-U04 du banc de fiabilité).
// Le critère nom_outil_visible du banc historique ne détectait ni « mission_carte » (défaut de production UX-IMAGES-1)
// ni « synthese_urbanisme » : préfixes écrits à la main. Les noms sont désormais dérivés du registre. Échoue sur l'ancien code.
// Lancer : node --experimental-transform-types --no-warnings --test evals/copilot/nom-outil-visible.test.ts
import { test } from 'node:test';
import * as na from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { CONSTATS, NOMS_OUTILS_REGISTRE, nomsOutilsVisibles, type ReponseEnregistree } from './criteres.ts';

const rep = (texte: string): ReponseEnregistree => ({ id: 'x', texte, outils: [], jetons: null, duree_ms: null });
const constat = (texte: string) => CONSTATS.nom_outil_visible(rep(texte), { critere: 'nom_outil_visible' } as never, undefined as never);

test('défauts de production : « mission_carte » et « synthese_urbanisme » détectés', () => {
  na.equal(constat('mission_carte · En cours…').present, true);
  na.deepEqual(constat('Appel de synthese_urbanisme terminé').details, ['synthese_urbanisme']);
  na.equal(constat('get_risks_georisques puis calculer_bilan_financier').present, true); // l'ancien périmètre reste couvert
});

test('libellés français, mots ordinaires et identifiants hors registre : rien n’est relevé', () => {
  for (const t of ['Mission à la carte · En cours…', 'Synthèse d’urbanisme', 'La parcelle AI 0001, zone UC.', 'page_size=10', 'code_insee 64065']) {
    na.equal(constat(t).present, false, t);
  }
});

test('registre : dérivé du code (pas d’une liste à la main) — tout outil déclaré par copilot-chat est détecté', () => {
  // Même lecture que evals/copilot/fiabilite/cas.ts (nomsOutilsDeclares) : `name: '…'` et `const OUTIL_… = '…'`.
  const dossier = fileURLToPath(new URL('../../supabase/functions/copilot-chat/', import.meta.url));
  const noms = new Set<string>();
  const parcourir = (d: string) => {
    for (const n of readdirSync(d)) {
      const p = join(d, n);
      if (statSync(p).isDirectory()) { if (!/^(__|node_modules)/.test(n)) parcourir(p); continue; }
      if (!/\.ts$/.test(n) || /\.test\.ts$/.test(n)) continue;
      const src = readFileSync(p, 'utf8');
      for (const m of src.matchAll(/\bname:\s*['"]([a-z][a-z0-9]*_[a-z0-9_]+)['"]/g)) noms.add(m[1]);
      for (const m of src.matchAll(/\bconst OUTIL_[A-Z0-9_]+\s*=\s*['"]([a-z][a-z0-9]*_[a-z0-9_]+)['"]/g)) noms.add(m[1]);
    }
  };
  parcourir(dossier);
  na.ok(noms.size > 50, `${noms.size} noms lus`);
  const manquants = [...noms].filter((n) => nomsOutilsVisibles(`étape ${n} terminée`).length === 0);
  na.deepEqual(manquants, []);
  na.ok(NOMS_OUTILS_REGISTRE.has('mission_carte') && NOMS_OUTILS_REGISTRE.has('synthese_urbanisme'));
});
