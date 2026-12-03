// IMAGES-1 — parcours de commande d'une image de commercialisation, exécutants SIMULÉS (aucun appel réseau).
// node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --test supabase/functions/_shared/rendu/tests/commande.test.ts
import assert from 'node:assert/strict';
import test from 'node:test';
import { annulerCommande, confirmerCommande, etablirDevis, suivreCommande, DELAI_ORPHELINE_MS, type CommandeLue, type DependancesCommande, type EntreeReglement, type PortCommandes, type TravailSource } from '../commande.ts';
import { LEGENDE_RENDU, NATURE_PHOTOMONTAGE, NATURE_RENDU, calculerReglement, jetonsPourVues, lireDevis, signerDevis, texteDevis, type DevisImage } from '../commandeImage.ts';
import { ExecuteurPcAlbe, ExecuteurRunPod, type LigneStudioJob, type PortFileStudio } from '../executeurs.ts';
import { VERSION_GRILLE } from '../../billing/catalogue.ts';

const A = '00000000-0000-4000-8000-00000000000a';
const B = '00000000-0000-4000-8000-00000000000b';
const SRC = '10000000-0000-4000-8000-000000000001';
const SRC_B = '10000000-0000-4000-8000-000000000002';
const SECRET = 'secret-de-test-assez-long';
const T0 = Date.UTC(2026, 11, 3, 10, 0, 0);

/** Base simulée : soldes, réservations (copilot_*), commandes (rendu_commandes), file studio_jobs. */
function monde(soldeA = 10000) {
  const soldes = new Map<string, number>([[A, soldeA], [B, 5000]]);
  const reservations = new Map<string, { user: string; montant: number; statut: 'reserved' | 'settled' | 'refunded' }>();
  const commandes = new Map<string, CommandeLue & { reservation: string; cle: string; regle: boolean }>();
  const jobs = new Map<string, LigneStudioJob & { fiche: Record<string, unknown>; options: Record<string, unknown> }>();
  const sources = new Map<string, TravailSource>([
    [SRC, { id: SRC, user_id: A, type: 'image', statut: 'termine', fiche: { batiments: [{ niveaux: 5 }] }, options: { qualite: 'apercu', vues: ['face'], fond: 'etude', pack: 'pack_plaquette' } }],
    [SRC_B, { id: SRC_B, user_id: B, type: 'image', statut: 'termine', fiche: { batiments: [] , x: 1 }, options: {} }],
  ]);
  let n = 0;
  const id = (p: string) => `${p}0000000-0000-4000-8000-${String(++n).padStart(12, '0')}`;
  const appels: string[] = [];
  const couts: (number | null)[] = [];
  let horloge = T0;

  const port: PortCommandes = {
    async lireTravailSource(userId, sid) { const s = sources.get(sid); return s && s.user_id === userId ? s : null; },
    async reserver({ userId, devis, cle, options }) {
      for (const c of commandes.values()) if (c.user_id === userId && c.cle === cle) return { ok: true, commandeId: c.id, deja: true, soldeRestant: soldes.get(userId)! };
      const actives = [...commandes.values()].filter((c) => c.user_id === userId && (c.statut === 'reservee' || c.statut === 'soumise')).length;
      if (actives >= 2) return { ok: false, raison: 'plafond', message: 'Vous avez déjà 2 commandes d’images en cours.' };
      const s = soldes.get(userId) ?? 0;
      if (s < devis.jetons) return { ok: false, raison: 'solde_insuffisant', message: 'Solde insuffisant.' };
      soldes.set(userId, s - devis.jetons);
      const rid = id('2'); reservations.set(rid, { user: userId, montant: devis.jetons, statut: 'reserved' });
      const cid = id('3');
      commandes.set(cid, { id: cid, user_id: userId, executeur: devis.exe, ref_executeur: null, statut: 'reservee', vues: devis.vues, options, jetons_devis: devis.jetons,
        jetons_factures: null, jetons_rembourses: null, resultat: null, erreur: null, cree_le: new Date(horloge).toISOString(), reservation: rid, cle, regle: false });
      return { ok: true, commandeId: cid, deja: false, soldeRestant: s - devis.jetons };
    },
    async marquerSoumise(cid, ref) { const c = commandes.get(cid)!; if (c.statut === 'reservee') { c.statut = 'soumise'; c.ref_executeur = ref; } },
    async lireCommande(userId, cid) { const c = commandes.get(cid); return c && c.user_id === userId ? { ...c } : null; },
    async regler(cid, r: EntreeReglement) {
      const c = commandes.get(cid)!;
      if (c.regle) return { dejaRegle: true, jetonsFactures: c.jetons_factures ?? 0, jetonsRembourses: c.jetons_rembourses ?? 0 };
      const res = reservations.get(c.reservation)!;
      const final = Math.min(Math.max(r.jetonsFactures, 0), c.jetons_devis);
      soldes.set(c.user_id, soldes.get(c.user_id)! + (c.jetons_devis - final));
      res.statut = final > 0 ? 'settled' : 'refunded';
      Object.assign(c, { regle: true, statut: r.statut, jetons_factures: final, jetons_rembourses: c.jetons_devis - final, resultat: r.resultat, erreur: r.erreur });
      appels.push(`regler:${r.statut}:${final}`);
      couts.push(r.coutReelEur);
      return { dejaRegle: false, jetonsFactures: final, jetonsRembourses: c.jetons_devis - final };
    },
    async urlSignee(chemin) { return `https://exemple.invalid/signe/${chemin}`; },
  };

  const file: PortFileStudio = {
    async inserer(l) {
      const actifs = [...jobs.values()].filter((j) => j.user_id === l.user_id && (j.statut === 'en_attente' || j.statut === 'en_cours')).length;
      if (actifs >= 2) throw new Error('Vous avez déjà 2 rendus en préparation');
      const jid = id('4'); jobs.set(jid, { id: jid, user_id: l.user_id, statut: 'en_attente', progression: 0, etape: null, resultat: null, erreur: null, fiche: l.fiche, options: l.options });
      return jid;
    },
    async lire(jid, userId) { const j = jobs.get(jid); return j && j.user_id === userId ? j : null; },
    async annuler(jid) { const j = jobs.get(jid)!; if (j.statut === 'en_attente' || j.statut === 'en_cours') j.statut = 'annule'; },
  };

  // RunPod SIMULÉ : fetch factice qui répond comme l'API (/run, /status, /cancel).
  const runpodJobs = new Map<string, { status: string; output?: unknown; executionTime?: number }>();
  const requetes: { url: string; auth: string | null; corps: unknown }[] = [];
  const fauxFetch = (async (url: string, init?: RequestInit) => {
    const auth = (init?.headers as Record<string, string> | undefined)?.Authorization ?? null;
    requetes.push({ url, auth, corps: init?.body ? JSON.parse(String(init.body)) : null });
    const m = /\/(run|status|cancel)(?:\/([^/]+))?$/.exec(url)!;
    if (m[1] === 'run') { const rid = `rp-${++n}`; runpodJobs.set(rid, { status: 'IN_QUEUE' }); return new Response(JSON.stringify({ id: rid, status: 'IN_QUEUE' })); }
    const j = runpodJobs.get(m[2]!);
    if (!j) return new Response('{}', { status: 404 });
    if (m[1] === 'cancel') { j.status = 'CANCELLED'; return new Response(JSON.stringify({ status: 'CANCELLED' })); }
    return new Response(JSON.stringify({ id: m[2], ...j }));
  }) as unknown as typeof fetch;

  const pc = new ExecuteurPcAlbe(file);
  const runpodInactif = new ExecuteurRunPod({ apiKey: null, endpointId: null, usdParSeconde: 1.34 / 3600, usdVersEur: 0.95 }, fauxFetch);
  const runpodSimule = new ExecuteurRunPod({ apiKey: 'cle-simulee', endpointId: 'endpoint-simule', usdParSeconde: 1.34 / 3600, usdVersEur: 0.95 }, fauxFetch);
  const deps = (souhait?: string, runpodActif = false): DependancesCommande => ({
    port, executeurs: { pc_albe: pc, runpod: runpodActif ? runpodSimule : runpodInactif }, executeurSouhaite: souhait,
    secretDevis: SECRET, maintenant: () => horloge,
  });
  return { soldes, reservations, commandes, jobs, sources, runpodJobs, requetes, appels, couts, deps, avancer: (ms: number) => { horloge += ms; } };
}

const corps = (r: { corps: Record<string, unknown> }) => r.corps as Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

test('prix : catalogue M14 en jetons (1 vue 1490, 5 vues 5900, 7 vues 8880) ; règlement borné à la réserve', () => {
  assert.equal(jetonsPourVues(1), 1490);
  assert.equal(jetonsPourVues(3), 4470);
  assert.equal(jetonsPourVues(5), 5900);
  assert.equal(jetonsPourVues(6), 7390);
  assert.deepEqual(calculerReglement({ statut: 'termine', jetonsReserves: 5900, vuesDemandees: 5, vuesLivrees: 4 }),
    { statut: 'livree', vuesLivrees: 4, jetonsFactures: 5900, jetonsRembourses: 0 }); // 4 × 1490 = 5960 > réserve : borné
  assert.deepEqual(calculerReglement({ statut: 'termine', jetonsReserves: 4470, vuesDemandees: 3, vuesLivrees: 2 }),
    { statut: 'livree', vuesLivrees: 2, jetonsFactures: 2980, jetonsRembourses: 1490 });
  assert.deepEqual(calculerReglement({ statut: 'termine', jetonsReserves: 1490, vuesDemandees: 1, vuesLivrees: 0 }),
    { statut: 'echec', vuesLivrees: 0, jetonsFactures: 0, jetonsRembourses: 1490 });
  assert.equal(calculerReglement({ statut: 'annule', jetonsReserves: 1490, vuesDemandees: 1, vuesLivrees: 1 }).jetonsFactures, 0);
});

test('devis : rien n’est réservé ; prix, vues, ambiance, texte sans nom d’outil ; jeton signé et vérifié', async () => {
  const m = monde();
  const r = await etablirDevis(A, { sourceTravailId: SRC, vues: ['trois_quarts_gauche', 'face', 'face'], ambiance: 'fin_de_journee', conversationId: 'conv-1' }, m.deps());
  assert.equal(r.statutHttp, 200);
  const c = corps(r);
  assert.equal(c.devis.jetons, 2980);
  assert.equal(c.devis.prix_ht_eur, 298);
  assert.deepEqual(c.devis.vues, ['trois_quarts_gauche', 'face']);
  assert.match(c.texte, /2980 jetons \(298 € HT\)/);
  assert.match(c.texte, /Rendu du projet — non contractuel/);
  assert.doesNotMatch(c.texte, /studio_|rendu_commande|RunPod|runpod|copilot/);
  assert.equal(m.soldes.get(A), 10000);
  assert.equal(m.reservations.size, 0);
  const l = await lireDevis(c.jeton_devis, SECRET, A, T0);
  assert.equal(l.ok, true);
  assert.equal((await lireDevis(c.jeton_devis, SECRET, B, T0)).ok, false);
  assert.equal((await lireDevis(c.jeton_devis, 'autre-secret-assez-long', A, T0)).ok, false);
  assert.equal((await lireDevis(c.jeton_devis.replace(/^./, 'x'), SECRET, A, T0)).ok, false);
  const exp = await lireDevis(c.jeton_devis, SECRET, A, T0 + 25 * 3600 * 1000);
  assert.equal(exp.ok === false && exp.code, 'devis_expire');
});

test('devis refusé : vue inconnue, vue « bientôt », trop de vues, ambiance de nuit, source d’autrui ou non terminée', async () => {
  const m = monde();
  const d = m.deps();
  assert.equal((await etablirDevis(A, { sourceTravailId: SRC, vues: ['plongee'] }, d)).statutHttp, 400);
  assert.equal((await etablirDevis(A, { sourceTravailId: SRC, vues: ['hall'] }, d)).statutHttp, 400);
  assert.equal((await etablirDevis(A, { sourceTravailId: SRC, vues: ['face', 'trois_quarts_gauche', 'trois_quarts_droite', 'angle_rue', 'aerienne', 'entree', 'coeur_ilot'] }, d)).statutHttp, 400);
  assert.equal((await etablirDevis(A, { sourceTravailId: SRC, vues: ['face'], ambiance: 'nuit' }, d)).statutHttp, 400);
  assert.equal(corps(await etablirDevis(A, { sourceTravailId: SRC_B, vues: ['face'] }, d)).code, 'source_invalide');
  m.sources.get(SRC)!.statut = 'en_cours';
  assert.equal(corps(await etablirDevis(A, { sourceTravailId: SRC, vues: ['face'] }, d)).code, 'source_invalide');
});

test('PC d’Albé : devis → réservation → file studio_jobs → livraison → règlement au coût réel (2 vues sur 3 livrées)', async () => {
  const m = monde();
  const d = m.deps();
  const dv = corps(await etablirDevis(A, { sourceTravailId: SRC, vues: ['trois_quarts_gauche', 'face', 'terrasse'], conversationId: 'conv-1' }, d));
  const cf = await confirmerCommande(A, dv.jeton_devis, d);
  assert.equal(cf.statutHttp, 200);
  const cid = corps(cf).commande_id as string;
  assert.equal(m.soldes.get(A), 10000 - 4470);
  // Le travail entré dans la file reprend la fiche de l'aperçu, en qualité finale, vues du devis, légende incrustée.
  const job = [...m.jobs.values()][0]!;
  assert.deepEqual(job.fiche.batiments, [{ niveaux: 5 }]);
  assert.equal(job.fiche.commande_rendu_id, cid);
  assert.equal(job.options.qualite, 'finale');
  assert.deepEqual(job.options.vues, ['trois_quarts_gauche', 'face', 'terrasse']);
  assert.equal(job.options.pack, undefined);
  assert.deepEqual(job.options.livraison, { active: true, mention: LEGENDE_RENDU });
  // En file puis en cours : rien n'est réglé.
  assert.equal(corps(await suivreCommande(A, cid, d)).execution, 'en_file');
  job.statut = 'en_cours'; job.progression = 40;
  assert.match(corps(await suivreCommande(A, cid, d)).texte, /40 %/);
  assert.equal(m.appels.length, 0);
  // Terminé : 2 images (la terrasse n'existe pas dans le projet) ; une image hors du dossier du client est ignorée.
  job.statut = 'termine';
  job.resultat = { images: [
    { vue: 'trois_quarts_gauche', jpeg_path: `${A}/${job.id}/image-trois_quarts_gauche.jpg` },
    { vue: 'face', jpeg_path: `${A}/${job.id}/image-face.jpg` },
    { vue: 'face', jpeg_path: `${B}/vol.jpg` },
  ], vues_non_produites: ['terrasse'] };
  const fin = corps(await suivreCommande(A, cid, d));
  assert.equal(fin.statut, 'livree');
  assert.equal(fin.jetons_factures, 2980);
  assert.equal(fin.jetons_rembourses, 1490);
  assert.equal(m.soldes.get(A), 10000 - 2980);
  assert.equal(fin.livraison.images.length, 2);
  assert.ok(fin.livraison.images.every((i: { legende: string; url: string }) => i.legende === LEGENDE_RENDU && !i.url.includes(B)));
  assert.match(fin.livraison.texte, /!\[3\/4 gauche — Rendu du projet — non contractuel\]/);
  assert.match(fin.livraison.texte, /Vues non produites \(non débitées\) : Terrasse/i);
  assert.equal(fin.livraison.nature, NATURE_RENDU);
  // Idempotent : un second suivi ne règle pas deux fois.
  const encore = corps(await suivreCommande(A, cid, d));
  assert.equal(encore.jetons_factures, 2980);
  assert.deepEqual(m.appels, ['regler:livree:2980']);
  // Le même devis confirmé une seconde fois ne crée pas une seconde commande.
  assert.equal(corps(await confirmerCommande(A, dv.jeton_devis, d)).commande_id, cid);
  assert.equal(m.soldes.get(A), 10000 - 2980);
});

test('échec du rendu → remboursement intégral ; photomontage dit comme tel', async () => {
  const m = monde();
  m.sources.get(SRC)!.options = { fond: 'photo_rue', photo_rue: { id: SRC } };
  const d = m.deps();
  const dv = corps(await etablirDevis(A, { sourceTravailId: SRC, vues: ['face'] }, d));
  const cid = corps(await confirmerCommande(A, dv.jeton_devis, d)).commande_id;
  const job = [...m.jobs.values()][0]!;
  assert.equal(job.options.fond, 'photo_rue');
  job.statut = 'echec'; job.erreur = 'Unreal arrêté';
  const fin = corps(await suivreCommande(A, cid, d));
  assert.equal(fin.statut, 'echec');
  assert.equal(fin.jetons_factures, 0);
  assert.equal(m.soldes.get(A), 10000);
  assert.match(fin.livraison.texte, /1490 jetons réservés vous ont été intégralement rendus/);
  // Terminé mais aucune image : échec pour le client, remboursé.
  const m2 = monde(); m2.sources.get(SRC)!.options = { fond: 'photo_rue' };
  const d2 = m2.deps();
  const c2 = corps(await confirmerCommande(A, corps(await etablirDevis(A, { sourceTravailId: SRC, vues: ['face'] }, d2)).jeton_devis, d2)).commande_id;
  const j2 = [...m2.jobs.values()][0]!; j2.statut = 'termine'; j2.resultat = { images: [{ vue: 'face', jpeg_path: `${A}/x/image-face.jpg` }] };
  const f2 = corps(await suivreCommande(A, c2, d2));
  assert.equal(f2.livraison.nature, NATURE_PHOTOMONTAGE);
});

test('solde insuffisant, plafond de 2 commandes, soumission impossible → rien n’est perdu', async () => {
  const pauvre = monde(1000);
  const d0 = pauvre.deps();
  const r0 = await confirmerCommande(A, corps(await etablirDevis(A, { sourceTravailId: SRC, vues: ['face'] }, d0)).jeton_devis, d0);
  assert.equal(r0.statutHttp, 402);
  assert.equal(pauvre.soldes.get(A), 1000);

  const m = monde(100000);
  const d = m.deps();
  for (const amb of ['jour', 'fin_de_journee']) {
    assert.equal((await confirmerCommande(A, corps(await etablirDevis(A, { sourceTravailId: SRC, vues: ['face'], ambiance: amb }, d)).jeton_devis, d)).statutHttp, 200);
  }
  const r3 = await confirmerCommande(A, corps(await etablirDevis(A, { sourceTravailId: SRC, vues: ['face'], ambiance: 'crepuscule' }, d)).jeton_devis, d);
  assert.equal(r3.statutHttp, 409);
  assert.equal(m.soldes.get(A), 100000 - 2 * 1490);

  // File pleine côté studio_jobs (2 rendus déjà en préparation hors commande) : soumission refusée → remboursé.
  const m3 = monde();
  const d3 = m3.deps();
  m3.jobs.set('x1', { id: 'x1', user_id: A, statut: 'en_cours', progression: 0, etape: null, resultat: null, erreur: null, fiche: {}, options: {} });
  m3.jobs.set('x2', { id: 'x2', user_id: A, statut: 'en_attente', progression: 0, etape: null, resultat: null, erreur: null, fiche: {}, options: {} });
  const r = await confirmerCommande(A, corps(await etablirDevis(A, { sourceTravailId: SRC, vues: ['face'] }, d3)).jeton_devis, d3);
  assert.equal(r.statutHttp, 502);
  assert.match(corps(r).message, /1490 jetons vous ont été rendus/);
  assert.equal(m3.soldes.get(A), 10000);
  assert.deepEqual(m3.appels, ['regler:echec:0']);
});

test('annulation : avant rendu → remboursé ; commande orpheline (jamais soumise) remboursée après 10 min', async () => {
  const m = monde();
  const d = m.deps();
  const cid = corps(await confirmerCommande(A, corps(await etablirDevis(A, { sourceTravailId: SRC, vues: ['face', 'aerienne'] }, d)).jeton_devis, d)).commande_id;
  const fin = corps(await annulerCommande(A, cid, d));
  assert.equal(fin.statut, 'annulee');
  assert.equal(m.soldes.get(A), 10000);
  assert.equal(corps(await annulerCommande(B, cid, d)).code, 'commande_introuvable');

  // Orpheline : réservée, jamais marquée soumise.
  const m2 = monde();
  const d2 = m2.deps();
  const dv = corps(await etablirDevis(A, { sourceTravailId: SRC, vues: ['face'] }, d2));
  const res = await d2.port.reserver({ userId: A, devis: (await lireDevis(dv.jeton_devis, SECRET, A, T0) as { devis: DevisImage }).devis, cle: 'img-orpheline', options: {} });
  assert.ok(res.ok);
  const id = (res as { commandeId: string }).commandeId;
  assert.equal(corps(await suivreCommande(A, id, d2)).statut, 'reservee');
  m2.avancer(DELAI_ORPHELINE_MS + 1000);
  assert.equal(corps(await suivreCommande(A, id, d2)).statut, 'echec');
  assert.equal(m2.soldes.get(A), 10000);
});

test('RunPod inactif sans clé : aucun appel, repli dit sur la machine habituelle', async () => {
  const m = monde();
  const d = m.deps('runpod', false);
  const dv = corps(await etablirDevis(A, { sourceTravailId: SRC, vues: ['face'] }, d));
  assert.match(dv.note, /Machine louée indisponible/);
  const cid = corps(await confirmerCommande(A, dv.jeton_devis, d)).commande_id;
  assert.equal(m.commandes.get(cid)!.executeur, 'pc_albe');
  assert.equal(m.requetes.length, 0);
});

test('RunPod SIMULÉ : /run puis /status ; coût réel estimé ; chemins d’autrui refusés ; clé jamais dans le corps', async () => {
  const m = monde();
  const d = m.deps('runpod', true);
  const dv = corps(await etablirDevis(A, { sourceTravailId: SRC, vues: ['face', 'aerienne'] }, d));
  assert.equal(dv.note, null);
  const cid = corps(await confirmerCommande(A, dv.jeton_devis, d)).commande_id;
  const c = m.commandes.get(cid)!;
  assert.equal(c.executeur, 'runpod');
  assert.equal(m.jobs.size, 0); // rien dans la file du PC
  const run = m.requetes[0]!;
  assert.match(run.url, /^https:\/\/api\.runpod\.ai\/v2\/endpoint-simule\/run$/);
  assert.equal(run.auth, 'Bearer cle-simulee');
  assert.ok(!JSON.stringify(run.corps).includes('cle-simulee'));
  assert.equal((run.corps as { input: { commande_id: string } }).input.commande_id, cid);
  assert.equal(corps(await suivreCommande(A, cid, d)).execution, 'en_file');
  const j = m.runpodJobs.get(c.ref_executeur!)!;
  j.status = 'COMPLETED'; j.executionTime = 1_800_000;
  j.output = { images: [{ vue: 'face', chemin: `${A}/${cid}/image-face.jpg` }, { vue: 'aerienne', chemin: `/etc/passwd` }] };
  const fin = corps(await suivreCommande(A, cid, d));
  assert.equal(fin.statut, 'livree');
  assert.equal(fin.jetons_factures, 1490);
  assert.equal(fin.jetons_rembourses, 1490);
  assert.equal(m.soldes.get(A), 10000 - 1490);
  // 1800 s × 1,34 $/h ÷ 3600 × 0,95 ≈ 0,6365 €
  assert.deepEqual(m.appels, ['regler:livree:1490']);
  assert.equal(m.couts[0], 0.6365);
  assert.equal(fin.livraison.images.length, 1);
});

test('RunPod SIMULÉ : échec (FAILED) → remboursé ; annulation → /cancel puis remboursé', async () => {
  const m = monde();
  const d = m.deps('runpod', true);
  const c1 = corps(await confirmerCommande(A, corps(await etablirDevis(A, { sourceTravailId: SRC, vues: ['face'] }, d)).jeton_devis, d)).commande_id;
  m.runpodJobs.get(m.commandes.get(c1)!.ref_executeur!)!.status = 'FAILED';
  assert.equal(corps(await suivreCommande(A, c1, d)).statut, 'echec');
  const c2 = corps(await confirmerCommande(A, corps(await etablirDevis(A, { sourceTravailId: SRC, vues: ['face'], ambiance: 'crepuscule' }, d)).jeton_devis, d)).commande_id;
  assert.equal(corps(await annulerCommande(A, c2, d)).statut, 'annulee');
  assert.ok(m.requetes.some((r) => /\/cancel\//.test(r.url)));
  assert.equal(m.soldes.get(A), 10000);
});

test('texte du devis : grille courante, expiration lisible', async () => {
  const dv: DevisImage = { v: 1, uid: A, src: SRC, conv: null, vues: ['face'], amb: 'crepuscule', jetons: 1490, ht: 149, exe: 'pc_albe', grille: VERSION_GRILLE, emis: T0, exp: T0 + 86400000, coutEur: 0.15 };
  assert.match(texteDevis(dv), /ambiance crépuscule/);
  assert.match(texteDevis(dv), /2026-12-04 à 10:00/);
  const jeton = await signerDevis({ ...dv, jetons: 10 }, SECRET);
  assert.equal((await lireDevis(jeton, SECRET, A, T0)).ok, false); // prix falsifié mais signé : refusé (recalcul)
});

test('travail parti mais commande non marquée : travail arrêté, jetons rendus', async () => {
  const m = monde();
  const d = m.deps();
  d.port.marquerSoumise = async () => { throw new Error('coupure'); };
  const r = await confirmerCommande(A, corps(await etablirDevis(A, { sourceTravailId: SRC, vues: ['face'] }, d)).jeton_devis, d);
  assert.equal(r.statutHttp, 502);
  assert.equal([...m.jobs.values()][0]!.statut, 'annule');
  assert.equal(m.soldes.get(A), 10000);
});
