// npx tsx --test src/lib/revue/vis85Revue.test.ts
// VIS-85 (28/11/2026) — LOT D'INTÉGRATION côté site : branchement de la revue client (VIS-84).
//  1. Route publique /revue/:jeton (hors authentification).
//  2. Bouton « Commentaires et relecture » du panneau film / images de l'Espace 3D → RevueDuRendu → RevueMedia.
//  3. Dégradation propre tant que la migration 20261128230000 n'est pas appliquée et que revue-media-v1 n'est pas déployée.
//  4. En-tête x-revue-jeton : même nom partout (client du relecteur, RLS, fonction Edge, CORS de la fonction).
// Chaque test échoue sans son branchement.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { depotSupabase, EN_TETE_JETON, ErreurRevue, type ContexteRevue } from './depot.ts';
import { LIBELLE_BOUTON_REVUE, mediasDuPanneau } from './mediasPanneau.ts';
import { lienRelecture, mediasDuResultat } from './modele.ts';

const racine = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const lire = (f: string): string => readFileSync(path.join(racine, f), 'utf8');
const JETON = 'a'.repeat(48);
const ACTIVEE = /La revue n'est pas encore activée sur ce projet\./;

/** Client Supabase factice : chaque appel répond l'erreur donnée (base SANS la migration de la revue). */
function clientSansMigration(erreurs: { rpc: { code: string; message: string }; table: { code: string; message: string } }) {
  const requete = (reponse: unknown) => {
    const q: Record<string, unknown> = { then: (ok: (v: unknown) => unknown) => Promise.resolve(reponse).then(ok) };
    for (const m of ['select', 'eq', 'order', 'limit', 'insert', 'update', 'single']) q[m] = () => q;
    return q;
  };
  return {
    rpc: () => Promise.resolve({ data: null, error: erreurs.rpc }),
    from: () => requete({ data: null, error: erreurs.table }),
    auth: { getUser: () => Promise.resolve({ data: { user: { id: 'u1' } } }) },
    storage: { from: () => ({ createSignedUrl: () => Promise.resolve({ data: null }) }) },
  };
}
const POSTGREST = { rpc: { code: 'PGRST202', message: 'Could not find the function public.revue_lien_info without parameters in the schema cache' }, table: { code: 'PGRST205', message: "Could not find the table 'public.revue_commentaires' in the schema cache" } };
const POSTGRES = { rpc: { code: '42883', message: 'function public.revue_lien_info() does not exist' }, table: { code: '42P01', message: 'relation "public.revue_commentaires" does not exist' } };
const CTX: ContexteRevue = { jobId: 'j1', support: 'image', visiteId: null, role: 'relecteur', lienId: 'l1', libelleLien: null, peutCommenter: true, userId: null, expireLe: null };

test('VIS-85 · B — migration non appliquée : le relecteur lit « pas encore activée », jamais une erreur technique', async () => {
  for (const e of [POSTGREST, POSTGRES]) {
    const d = depotSupabase({ client: clientSansMigration(e) as never, mode: { type: 'relecteur', jeton: JETON } });
    await assert.rejects(d.contexte(), (x: unknown) => x instanceof ErreurRevue && ACTIVEE.test(x.message));
    await assert.rejects(d.lister('j1'), (x: unknown) => x instanceof ErreurRevue && ACTIVEE.test(x.message));
    await assert.rejects(d.ajouter({ jobId: 'j1', support: 'image', parentId: null, ancrage: null, texte: 't', auteur: 'a' }, CTX), ACTIVEE);
  }
});

test('VIS-85 · B — migration non appliquée : le propriétaire aussi (commentaires, lien de relecture)', async () => {
  const d = depotSupabase({ client: clientSansMigration(POSTGREST) as never, mode: { type: 'proprietaire' }, jobId: 'j1' });
  await assert.rejects(d.lister('j1'), ACTIVEE);
  await assert.rejects(d.creerLien!('j1', 'Client', 'client', 7), ACTIVEE);
  await assert.rejects(d.liens!('j1'), ACTIVEE);
});

test('VIS-85 · B — revue-media-v1 non déployée (404) : message clair pour le relecteur', async () => {
  const avant = globalThis.fetch;
  const appels: { url: string; entetes: Record<string, string> }[] = [];
  globalThis.fetch = (async (url: unknown, init?: { headers?: Record<string, string> }) => { appels.push({ url: String(url), entetes: init?.headers ?? {} }); return new Response('Not Found', { status: 404 }); }) as typeof fetch;
  try {
    const d = depotSupabase({ client: clientSansMigration(POSTGREST) as never, mode: { type: 'relecteur', jeton: JETON }, urlFonctions: 'https://x.supabase.co/functions/v1/', cleAnon: 'cle' });
    await assert.rejects(d.medias!(CTX), (x: unknown) => x instanceof ErreurRevue && /pas encore activée \(service de fichiers non déployé\)/.test(x.message));
    assert.equal(appels[0]!.url, 'https://x.supabase.co/functions/v1/revue-media-v1');
    assert.equal(appels[0]!.entetes[EN_TETE_JETON], JETON, 'le jeton voyage dans l’en-tête');
  } finally { globalThis.fetch = avant; }
});

test('VIS-85 · B — médias du panneau : mêmes clés d’ancrage que la page du relecteur, rien sans adresse', () => {
  const film = { video_path: 'u/j/film.mp4', poster_path: 'u/j/poster.jpg' };
  assert.deepEqual(mediasDuPanneau('film', film, { film: { url: 'https://s/film', urlPoster: 'https://s/poster' } }),
    [{ cle: 'film', libelle: 'Film', chemin: 'u/j/film.mp4', poster: 'u/j/poster.jpg', url: 'https://s/film', urlPoster: 'https://s/poster' }]);
  const images = { images: [{ vue: 'face', libelle: 'Face', jpeg_path: 'u/j/image-face.jpg' }, { vue: 'aerienne', libelle: 'Aérienne', jpeg_path: 'u/j/image-aerienne.jpg' }] };
  const m = mediasDuPanneau('image', images, { face: { url: 'https://s/face' } });
  assert.deepEqual(m.map((x) => x.cle), ['face'], 'la vue sans adresse signée est écartée');
  assert.equal(m[0]!.urlPoster, null);
  assert.deepEqual(m.map((x) => x.cle), mediasDuResultat('image', images).filter((x) => x.cle === 'face').map((x) => x.cle));
  assert.deepEqual(mediasDuPanneau('film', null, {}), []);
  assert.equal(LIBELLE_BOUTON_REVUE, 'Commentaires et relecture');
});

test('VIS-85 · B — route publique /revue/:jeton, hors authentification, à côté de la visite publique', () => {
  const app = lire('src/App.tsx');
  assert.match(app, /const PageRevue = differer\(\(\) => import\("\.\/spaces\/revue\/PageRevue"\), "default"\);/);
  const iVisite = app.indexOf('<Route path="/visite/:visiteId" element={<VisitePage />} />');
  const iRevue = app.indexOf('<Route path="/revue/:jeton" element={<PageRevue />} />');
  const iLogin = app.indexOf('<Route path="/login"');
  assert.ok(iVisite > 0 && iRevue > iVisite && iRevue < iLogin, 'dans le bloc PUBLIC, entre la visite et les alias de connexion');
  // Le lien partagé par le propriétaire mène bien à cette route.
  assert.equal(lienRelecture('https://mimmoza.fr/', JETON, 'film', null), `https://mimmoza.fr/revue/${JETON}`);
  assert.equal(lienRelecture('https://mimmoza.fr', JETON, 'visite360', 'v-1'), `https://mimmoza.fr/visite/v-1?revue=${JETON}`);
});

test('VIS-85 · B — panneau film / images de l’Espace 3D : un bouton par action ouvre la revue du rendu', () => {
  const p = lire('src/spaces/copilot/studio3d/FilmVisitePanel.tsx');
  assert.match(p, /import RevueDuRendu from '@\/spaces\/revue\/RevueDuRendu';/);
  assert.equal(p.match(/\{LIBELLE_BOUTON_REVUE\}<\/button>/g)?.length, 2, 'un bouton sous le film, un sous les images');
  assert.match(p, /setRevueOuverte\(\{ jobId: lecteur\.id, support: 'film', medias: mediasDuPanneau\('film', lecteur\.resultat,/);
  assert.match(p, /setRevueOuverte\(\{ jobId: visionneuse\.id, support: 'image', medias: mediasDuPanneau\('image', visionneuse\.resultat,/);
  assert.match(p, /\{revueOuverte && <RevueDuRendu jobId=\{revueOuverte\.jobId\} support=\{revueOuverte\.support\} medias=\{revueOuverte\.medias\} onFermer=/);
  const r = lire('src/spaces/revue/RevueDuRendu.tsx');
  assert.match(r, /useRevue\(\{ mode: MODE, support, jobId \}, true\)/);
  assert.match(r, /<RevueMedia revue=\{revue\} support=\{support\} medias=\{medias\}/);
  // Lisibilité : encre explicite (jamais héritée), bouton actif #dbeafe / #1e3a8a.
  const css = lire('src/spaces/revue/revue.css');
  assert.match(css, /\.rv-superposition \.rv-fermer-revue[^}]*color: #0f172a !important/);
  assert.match(css, /background: #dbeafe !important; color: #1e3a8a !important/);
});

test('VIS-85 · B — en-tête x-revue-jeton : même nom dans le client du relecteur, la RLS, la fonction Edge et son CORS', () => {
  assert.equal(EN_TETE_JETON, 'x-revue-jeton');
  assert.ok(lire('src/spaces/revue/useRevue.ts').includes('global: { headers: { "x-revue-jeton": o.mode.jeton } }'));
  assert.ok(lire('supabase/migrations/20261128230000_vis84_revue_collaborative.sql').includes("->>'x-revue-jeton'"));
  const fn = lire('supabase/functions/revue-media-v1/index.ts');
  assert.ok(fn.includes("req.headers.get('x-revue-jeton')"));
  assert.match(fn, /'Access-Control-Allow-Headers': '[^']*x-revue-jeton[^']*'/);
});
