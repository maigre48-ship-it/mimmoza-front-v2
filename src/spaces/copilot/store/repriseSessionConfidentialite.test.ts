// MISSION-CHAT-3 — revue de confidentialité et de robustesse de la reprise de session (tests ajoutés ; les tests de
// MISSION-CHAT-1 restent tels quels dans repriseSession.test.ts).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  CLE_ACCUEIL, CLE_NOUVELLE, CLE_STOCKAGE_REPRISE, DUREE_REPRISE_MS,
  dunAutreCompte, lireBrouillon, lireEtat, noterBrouillon, noterConversation, oublierConversation,
  poserGardeReprise, propositionReprise, purgerSiEtranger, texteApresChangement, type AuthReprise, type Stockage,
} from './repriseSession';

const A = 'utilisateur-a', B = 'utilisateur-b';
const C1 = '11111111-1111-4111-8111-111111111111';
const T0 = 1_800_000_000_000;
const lire = (f: string) => readFileSync(new URL(f, import.meta.url), 'utf8');

function memoire(): Stockage & { m: Map<string, string> } {
  const m = new Map<string, string>();
  return { m, getItem: (k) => m.get(k) ?? null, setItem: (k, v) => { m.set(k, v); }, removeItem: (k) => { m.delete(k); } };
}
/** Stockage plein : la lecture marche, toute écriture lève (QuotaExceededError). */
function plein(depart?: string): Stockage & { m: Map<string, string> } {
  const s = memoire();
  if (depart) s.m.set(CLE_STOCKAGE_REPRISE, depart);
  return { ...s, setItem: () => { throw new DOMException('quota', 'QuotaExceededError'); } };
}
/** Stockage interdit (mode privé strict, réglage d'entreprise) : tout lève. */
const interdit: Stockage = {
  getItem: () => { throw new Error('SecurityError'); },
  setItem: () => { throw new Error('SecurityError'); },
  removeItem: () => { throw new Error('SecurityError'); },
};

test('déconnexion ou session expirée : plus rien de A ne reste dans le navigateur', () => {
  const s = memoire();
  noterBrouillon(s, A, CLE_ACCUEIL, 'secret de A', T0);
  noterConversation(s, A, C1, T0);
  assert.ok(s.m.get(CLE_STOCKAGE_REPRISE)!.includes('secret de A'), 'avant : le texte est dans le stockage');
  assert.equal(purgerSiEtranger(s, null, T0 + 1), true);
  assert.equal(s.m.has(CLE_STOCKAGE_REPRISE), false, 'personne de connecté → enregistrement retiré');
  assert.equal(purgerSiEtranger(s, null, T0 + 2), false, 'rien à retirer la seconde fois');
});

test('autre compte reconnu : l’enregistrement de A est retiré AVANT toute écriture de B', () => {
  const s = memoire();
  noterBrouillon(s, A, CLE_ACCUEIL, 'secret de A', T0);
  assert.equal(purgerSiEtranger(s, B, T0 + 1), true);
  assert.equal(s.m.has(CLE_STOCKAGE_REPRISE), false);
  assert.equal([...s.m.values()].join('').includes('secret de A'), false);
  assert.equal(lireBrouillon(s, B, CLE_ACCUEIL, T0 + 2), '');
  assert.equal(lireEtat(s, B, T0 + 2).derniere, null);
});

test('même compte : rien n’est retiré ; tout périmé ou illisible → retiré', () => {
  const s = memoire();
  noterBrouillon(s, A, CLE_ACCUEIL, 'à moi', T0);
  assert.equal(purgerSiEtranger(s, A, T0 + 1000), false);
  assert.equal(lireBrouillon(s, A, CLE_ACCUEIL, T0 + 1000), 'à moi');
  assert.equal(purgerSiEtranger(s, A, T0 + DUREE_REPRISE_MS + 1), true, 'tout a plus de 7 jours');
  assert.equal(s.m.has(CLE_STOCKAGE_REPRISE), false);
  s.m.set(CLE_STOCKAGE_REPRISE, '{pas du json');
  assert.equal(purgerSiEtranger(s, A, T0), true, 'illisible : retiré, même pour le compte connecté');
  s.m.set(CLE_STOCKAGE_REPRISE, JSON.stringify({ v: 1, brouillons: { accueil: { texte: 'sans propriétaire', le: T0 } } }));
  assert.equal(purgerSiEtranger(s, A, T0), true, 'sans propriétaire : retiré');
});

test('garde : purge à l’ouverture du site et à chaque changement de session (autre onglet compris)', async () => {
  const s = memoire();
  noterBrouillon(s, A, CLE_ACCUEIL, 'secret de A', T0);
  let suite: (e: string, session: { user?: { id?: string } | null } | null) => void = () => {};
  const auth: AuthReprise = {
    getSession: async () => ({ data: { session: { user: { id: A } } } }),
    onAuthStateChange: (f) => { suite = f; return {}; },
  };
  poserGardeReprise(auth, () => s, () => T0 + 10);
  await Promise.resolve(); await Promise.resolve();
  assert.equal(lireBrouillon(s, A, CLE_ACCUEIL, T0 + 10), 'secret de A', 'A est toujours connecté : gardé');
  suite('TOKEN_REFRESHED', { user: { id: A } });
  assert.equal(s.m.has(CLE_STOCKAGE_REPRISE), true, 'jeton rafraîchi : gardé');
  suite('SIGNED_IN', { user: { id: B } });
  assert.equal(s.m.has(CLE_STOCKAGE_REPRISE), false, 'B se connecte (ici ou dans un autre onglet) : retiré');
  noterBrouillon(s, B, CLE_ACCUEIL, 'texte de B', T0 + 20);
  suite('SIGNED_OUT', null);
  assert.equal(s.m.has(CLE_STOCKAGE_REPRISE), false, 'B se déconnecte : retiré');
});

test('garde : session absente à l’ouverture (expirée) → retiré ; client ou stockage en panne → aucune erreur', async () => {
  const s = memoire();
  noterBrouillon(s, A, CLE_ACCUEIL, 'secret de A', T0);
  poserGardeReprise({ getSession: async () => ({ data: { session: null } }), onAuthStateChange: () => ({}) }, () => s, () => T0);
  await Promise.resolve(); await Promise.resolve();
  assert.equal(s.m.has(CLE_STOCKAGE_REPRISE), false);
  assert.doesNotThrow(() => poserGardeReprise({ getSession: () => { throw new Error('client absent'); }, onAuthStateChange: () => ({}) }, () => s, () => T0));
  assert.doesNotThrow(() => poserGardeReprise({ getSession: () => Promise.reject(new Error('réseau')), onAuthStateChange: (f) => { f('SIGNED_OUT', null); return {}; } }, () => { throw new Error('SecurityError'); }, () => T0));
  await Promise.resolve(); await Promise.resolve();
});

test('stockage interdit : aucune fonction ne lève, tout se comporte comme « rien de conservé »', () => {
  assert.doesNotThrow(() => noterBrouillon(interdit, A, CLE_ACCUEIL, 'texte', T0));
  assert.doesNotThrow(() => noterConversation(interdit, A, C1, T0));
  assert.doesNotThrow(() => oublierConversation(interdit, A, T0));
  assert.equal(lireBrouillon(interdit, A, CLE_ACCUEIL, T0), '');
  assert.equal(lireEtat(interdit, A, T0).derniere, null);
  assert.equal(purgerSiEtranger(interdit, null, T0), false);
  assert.equal(purgerSiEtranger(null, A, T0), false);
  assert.equal(propositionReprise(lireEtat(interdit, A, T0), [{ id: C1, title: 't' }], null), null);
});

test('stockage plein : l’écriture échoue en silence, ce qui était déjà conservé reste lisible', () => {
  const s0 = memoire();
  noterBrouillon(s0, A, CLE_ACCUEIL, 'ancien brouillon', T0);
  const s = plein(s0.m.get(CLE_STOCKAGE_REPRISE));
  assert.doesNotThrow(() => noterBrouillon(s, A, CLE_ACCUEIL, 'nouveau texte beaucoup plus long', T0 + 1));
  assert.doesNotThrow(() => noterConversation(s, A, C1, T0 + 1));
  assert.equal(lireBrouillon(s, A, CLE_ACCUEIL, T0 + 2), 'ancien brouillon');
  assert.equal(purgerSiEtranger(s, B, T0 + 3), true, 'retirer reste possible quand le stockage est plein');
  assert.equal(s.m.has(CLE_STOCKAGE_REPRISE), false);
});

test('champ déjà rempli : un brouillon stocké n’y est jamais restauré (montage, ou compte reconnu tardivement)', () => {
  assert.equal(texteApresChangement(null, 'je tape déjà', 'vieux brouillon'), 'je tape déjà');
  assert.equal(texteApresChangement(null, '   ', 'vieux brouillon'), 'vieux brouillon', 'des espaces seuls ne comptent pas comme rempli');
  assert.equal(texteApresChangement(CLE_NOUVELLE, 'je tape encore', ''), 'je tape encore');
});

test('compte qui change dans une page ouverte : ce qui est à l’écran appartient à l’ancien compte', () => {
  assert.equal(dunAutreCompte(null, A), false, 'premier compte reconnu : rien d’hérité');
  assert.equal(dunAutreCompte(A, A), false);
  assert.equal(dunAutreCompte(A, B), true);
  assert.equal(dunAutreCompte(A, null), true, 'déconnexion');
  // Ce que font les crochets dans ce cas : repartir d'un champ vide, donc le texte de A n'est jamais rendu ni noté pour B.
  assert.equal(texteApresChangement(null, '', lireBrouillon(memoire(), B, CLE_ACCUEIL, T0)), '');
});

test('crochets : purge à chaque session reconnue, texte et conversation de l’ancien compte jamais notés sous le nouveau', () => {
  const h = lire('../hooks/useRepriseSession.ts');
  assert.match(h, /const reconnu = \(u: string \| null\) => \{ purgerSiEtranger\(stockageLocal\(\), u, Date\.now\(\)\); if \(vivant\) setId\(u\); \};/);
  assert.match(h, /onAuthStateChange\(\(_e, session\) => reconnu\(session\?\.user\?\.id \?\? null\)\)/);
  assert.match(h, /const base = etranger \? '' : valeurCourante\.current;/);
  assert.match(h, /if \(etranger\) \{ proprietaire\.current = null; cleRestauree\.current = null; if \(valeurCourante\.current\) definir\(''\); \}/);
  assert.match(h, /if \(!utilisateur \|\| cleRestauree\.current !== cle \|\| proprietaire\.current !== utilisateur\) return;/);
  assert.match(h, /if \(sauter\.current\) \{ sauter\.current = false; return; \}/);
  assert.match(h, /if \(dunAutreCompte\(proprietaire\.current, utilisateur\)\) heritee\.current = vue\.current;/);
  assert.match(h, /if \(!conversationId \|\| conversationId === heritee\.current\) return;/);
  assert.match(h, /try \{ return window\.localStorage; \} catch \{ return null; \}/);
  assert.doesNotMatch(h, /sessionStorage|document\.cookie|console\.(log|info|debug)/);
});

test('garde posée au démarrage seulement interrupteur allumé ; éteint, le module n’est même pas chargé', () => {
  const app = lire('../../../App.tsx');
  assert.match(app, /if \(import\.meta\.env\.VITE_CHAT_REPRISE_SESSION === "actif"\) \{\s*void import\("\.\/spaces\/copilot\/store\/repriseSessionGarde"\)\.then\(\(m\) => m\.installerGardeRepriseSession\(\)\)/);
  assert.doesNotMatch(app, /^import .*repriseSession/m, 'aucun import statique');
  const g = lire('./repriseSessionGarde.ts');
  assert.match(g, /if \(posee\) return;/);
  assert.match(g, /poserGardeReprise\(supabase\.auth as unknown as AuthReprise, stockage, Date\.now\)/);
});

test('module pur : aucune écriture ailleurs que sous sa clé, aucun envoi, aucun journal', () => {
  const m = lire('./repriseSession.ts');
  const code = m.split('\n').filter((l) => !l.trim().startsWith('//') && !l.trim().startsWith('*') && !l.trim().startsWith('/*')).join('\n');
  assert.doesNotMatch(code, /fetch\(|XMLHttpRequest|sendBeacon|console\.|sessionStorage|document\./);
  for (const appel of code.match(/stockage\.(setItem|removeItem|getItem)\([^)]*/g) ?? []) assert.match(appel, /\(CLE_STOCKAGE_REPRISE/, appel);
});

test('bandeau : croix de fermeture d’au moins 24 × 24 px sur ordinateur, 44 px gardés sur téléphone, nom lisible', () => {
  const b = lire('../accueil/BandeauRepriseSession.tsx');
  const croix = b.match(/<button type="button" className="mzia-chip__x[^>]*>/)?.[0] ?? '';
  assert.match(croix, /className="mzia-chip__x mzia-chip__x--24"/);
  assert.match(croix, /aria-label="Ne plus proposer cette conversation"/);
  assert.doesNotMatch(croix, /minWidth|minHeight|\bwidth:|\bheight:/, 'aucune taille en style direct : elle écraserait les 44 px du téléphone');
  const css = lire('../MimmozIAPage.css');
  const regle = css.match(/\.mzia-chip__x--24 \{([^}]*)\}/)?.[1] ?? '';
  const px = (cle: string) => Number(regle.match(new RegExp(`${cle}: (\\d+)px`))?.[1] ?? 0);
  assert.ok(px('min-width') >= 24 && px('min-height') >= 24, regle);
  const telephone = css.indexOf('.mzia-chip__x { min-width:44px;min-height:44px');
  assert.ok(telephone > -1 && css.indexOf('.mzia-chip__x--24 {') < telephone, 'la règle du téléphone vient après, donc l’emporte');
});
