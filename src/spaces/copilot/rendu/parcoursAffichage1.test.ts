// src/spaces/copilot/rendu/parcoursAffichage1.test.ts
// PARCOURS-AFFICHAGE-1 — rendu (serveur React, sans réseau ni navigateur) du bloc « contraintes réglementaires » avec
// `alertesGabarit` et les valeurs chiffrées LUES (`chiffres` de la sortie de synthese_urbanisme), et du SECOND bilan
// (DPGF du moteur) avec son bouton « Retenir ce bilan ». DONNÉES FICTIVES, nommées comme telles.
// VM Linux : ESBUILD_MODULE=<esbuild Linux>/lib/main.js node --import ./scripts/crochets-tests.mjs --test <ce fichier>
// Les composants importent `@shared/...` (alias de Vite) : ce fichier ajoute, pour lui seul, la résolution de l'alias.
import { test } from 'node:test';
import * as na from 'node:assert/strict';
import * as module from 'node:module';

const RACINE_SHARED = new URL('../../../../supabase/functions/_shared/', import.meta.url).href;
module.registerHooks({ resolve: (s, c, next) => (s.startsWith('@shared/') ? next(`${RACINE_SHARED}${s.slice('@shared/'.length)}.ts`, c) : next(s, c)) });

const { createElement } = await import('react');
const { renderToStaticMarkup } = await import('react-dom/server');
const { validerBloc, validerMessageBlocs, lireAction } = await import('../../../../supabase/functions/_shared/conversation/blocs.ts');
const { blocsSecondBilan } = await import('../../../../supabase/functions/_shared/mission-file/dossierMoteur.ts');
const { blocControleGabarit } = await import('../../../../supabase/functions/_shared/urbanisme/raccordementChiffres.ts');
const { ContraintesReglementaires } = await import('./composants/ContraintesReglementaires.tsx');
const { BlocActions } = await import('./composants/BlocActions.tsx');
const { RetenirBilan } = await import('./composants/RetenirBilan.tsx');
const { SyntheseFinanciere } = await import('./composants/SyntheseFinanciere.tsx');
const { ContexteRendu } = await import('./contexte.ts');
const { extraireRendus } = await import('./extraction.ts');
const { lireChiffresUrbanisme, chiffresDuBloc, lienPageReglement } = await import('./chiffresUrbanisme.ts');
const { messageRetenirBilan, estRetenirBilan } = await import('./retenirBilan.ts');
const { retenirBilanDuMessage } = await import('../../../../supabase/functions/copilot-chat/agent/mission-fond.ts');

type Bloc = Record<string, unknown>;
const valide = (b: unknown): Bloc => { const r = validerBloc(b); na.equal(r.erreur, null, JSON.stringify(r.erreur)); return r.bloc as unknown as Bloc; };
const rendre = (b: Bloc, chiffres?: unknown) => renderToStaticMarkup(createElement(ContraintesReglementaires as never, { bloc: b, ...(chiffres !== undefined ? { chiffres } : {}) } as never));
const avecContexte = (enfant: unknown, projetId?: string) => renderToStaticMarkup(createElement(ContexteRendu.Provider, { value: { envoyer: () => undefined, resoudreMedia: async () => null, ...(projetId ? { projetId } : {}) } }, enfant as never));

// Bloc FICTIF (règlement fictif) — rendu figé AVANT ce lot (composant de parcours-integration-2, 083e4b4f).
const BLOC_FICTIF = {
  type: 'contraintes_reglementaires', zone: 'UC', document: 'PLU fictif de test (règlement écrit)', statutGlobal: 'a_verifier_professionnel',
  messageStatut: 'Synthèse fictive de test.', regles: [{ libelle: 'Hauteur', valeur: '7 m à l’égout', statut: 'lue', source: 'Règlement fictif', reference: 'Article UC 10, p. 28' }],
  risques: [{ libelle: 'Retrait-gonflement des argiles', valeur: 'aléa moyen', statut: 'constate', source: 'Géorisques (fictif)', date: '2026-12-09' }],
  enveloppe: { empriseMax: { valeur: 594, unite: 'M2', source: 'calcule', ref: 'test:emprise' }, hauteurMaxM: 7, niveaux: 2, surfacePlancherBrute: null, limitantes: ['Emprise au sol 40 %'] },
  nonResolues: ['Point fictif à vérifier'], lienCarte: 'https://www.geoportail-urbanisme.gouv.fr/map/#tile=1', dateConsultation: '09/12/2026',
};
const RENDU_AVANT = "<section class=\"mzr-bloc\" aria-label=\"Contraintes réglementaires\"><h3 class=\"mzr-titre\">Contraintes réglementaires — zone UC</h3><p class=\"mzr-statut mzr-statut--a_verifier_professionnel\" role=\"note\"><strong>À vérifier par un professionnel.</strong> Synthèse fictive de test.</p><p class=\"mzr-secondaire\">PLU fictif de test (règlement écrit)</p><div class=\"mzr-tableau\"><table><caption class=\"mzr-visuellement-cache\">Règle</caption><thead><tr><th scope=\"col\">Règle</th><th scope=\"col\">Valeur</th><th scope=\"col\">Statut</th><th scope=\"col\">Article, page</th></tr></thead><tbody><tr><td>Hauteur</td><td>7 m à l’égout</td><td><span class=\"mzr-statut mzr-statut--lue\">lue</span></td><td>Article UC 10, p. 28</td></tr></tbody></table></div><dl class=\"mzr-kpis\"><div class=\"mzr-kpi\" title=\"Valeur calculé · Référence : test:emprise\"><dt>Emprise plafond (indicative)</dt><dd class=\"mzr-kpi__valeur\">594 m²</dd></div><div class=\"mzr-kpi\"><dt>Hauteur plafond</dt><dd class=\"mzr-kpi__valeur\">7 m · 2 niveau(x)</dd></div></dl><ul class=\"mzr-secondaire\"><li>Emprise au sol 40 %</li></ul><div class=\"mzr-tableau\"><table><caption class=\"mzr-visuellement-cache\">Servitude ou risque</caption><thead><tr><th scope=\"col\">Servitude ou risque</th><th scope=\"col\">Valeur</th><th scope=\"col\">Statut</th><th scope=\"col\">Source et date</th></tr></thead><tbody><tr><td>Retrait-gonflement des argiles</td><td>aléa moyen</td><td><span class=\"mzr-statut mzr-statut--constate\">constaté</span></td><td>Géorisques (fictif) — 2026-12-09</td></tr></tbody></table></div><div><button type=\"button\" class=\"mzr-lien\" aria-expanded=\"false\">Voir les 1 point(s) à vérifier par un professionnel</button></div><p class=\"mzr-secondaire\">Sources consultées le 09/12/2026. <a class=\"mzr-lien\" href=\"https://www.geoportail-urbanisme.gouv.fr/map/#tile=1\" target=\"_blank\" rel=\"noopener noreferrer\">Voir la parcelle sur la carte du Géoportail de l’urbanisme</a>. Synthèse indicative : elle ne vaut ni certificat d’urbanisme ni avis de conformité.</p></section>";

const REGLEMENT = 'https://www.geoportail-urbanisme.gouv.fr/api/document/fictif/download/reglement-fictif.pdf';
const source = (article: string, page: number, extrait: string) => ({ document: 'Règlement fictif de test', article, page, extrait, lien: REGLEMENT });
// Objet `chiffres` FICTIF, de la forme de _shared/urbanisme/chiffres.ts (version urba-chiffres-1).
const CHIFFRES_FICTIFS = {
  version: 'urba-chiffres-1',
  hauteur_max_m: { valeur: 7, source: source('Article UC 10', 28, 'La hauteur ne peut excéder 7 m (fictif).'), origine: 'regle_extraite', reserves: [], reference: 'egout_ou_acrotere', mesure_citee: null },
  niveaux_max: null,
  emprise_max_pct: { valeur: 40, source: source('Article UC 9', 28, 'Emprise 40 % (fictif).'), origine: 'regle_extraite', reserves: [] },
  recul_voie_m: null,
  recul_limites_m: { valeur: 3, type: 'prospect', formule: '(H - 3)', prospect: { diviseur: null, soustrait_m: 3 }, mesure: null, source: source('Article UC 7', 27, 'L = H - 3, minimum 3 m (fictif).'), origine: 'regle_extraite', reserves: [] },
  cos: null,
  pleine_terre_pct: { valeur: 35, source: source('Article UC 13', 32, 'Pleine terre 35 % (fictif).'), origine: 'regle_extraite', reserves: [] },
  non_chiffres: [{ champ: 'recul_voie_m', raison: 'plusieurs valeurs selon la voie : à préciser', article: 'Article UC 6', page: 26, extrait: '5 m ou 10 m (fictif).', valeurs_citees: [5, 10] }],
  mention: 'Valeurs LUES dans le règlement (fictif).',
};
const ALERTES_FICTIVES = {
  objet: 'Gabarit du service moteur (R+1, fictif)', message: '2 dépassements à vérifier par un professionnel ; 1 point non contrôlé.',
  mention: 'Contrôle indicatif contre les valeurs lues : à vérifier par un professionnel.',
  alertes: [
    { champ: 'recul_voie_m', nature: 'non_controle', message: 'recul sur voie non contrôlé : plusieurs valeurs lues.', reference: 'Article UC 6, p. 26' },
    { champ: 'hauteur_max_m', nature: 'depassement_a_verifier', message: 'hauteur du projet 7,44 m > 7 m lus.', reference: 'Article UC 10, p. 28' },
    { champ: 'emprise_max_pct', nature: 'depassement_a_verifier', message: 'emprise du projet 595 m² = 40,01 % > 40 % lus.', reference: 'Article UC 9, p. 28' },
  ],
};

test('sans alertesGabarit ni chiffres : rendu IDENTIQUE à celui d’avant (composant, puis via l’extraction)', () => {
  na.equal(rendre(valide(BLOC_FICTIF)), RENDU_AVANT);
  // Sortie d'outil SANS `chiffres` (interrupteur éteint) : rien n'est rattaché, rendu identique.
  const r = extraireRendus({ role: 'assistant', text: '', blocs: { version: 1, blocs: [BLOC_FICTIF] }, toolCalls: [{ id: 'u', status: 'success', output: { status: 'ok', data: { version: 'urba-2' } } }] });
  const b = r.rendus[0].blocs[0] as unknown as Bloc;
  na.equal(chiffresDuBloc(b as never), null);
  na.equal(rendre(b), RENDU_AVANT);
  na.deepEqual(Object.keys(r), ['texteVisible', 'rendus', 'erreurs', 'illisibles', 'plans']);
});

test('alertesGabarit : « Dépassement à vérifier par un professionnel » d’abord, article et page, jamais « conforme »', () => {
  const html = rendre(valide({ ...BLOC_FICTIF, alertesGabarit: ALERTES_FICTIVES }));
  na.match(html, /Contrôle — Gabarit du service moteur \(R\+1, fictif\)/);
  na.match(html, /Dépassement à vérifier par un professionnel<\/strong> \(2\)/);
  const iH = html.indexOf('hauteur du projet 7,44 m'); const iE = html.indexOf('emprise du projet 595'); const iV = html.indexOf('recul sur voie non contrôlé');
  na.ok(iH > 0 && iE > iH && iV > iE, 'dépassements avant le point non contrôlé, ordre d’origine conservé');
  na.match(html, /Article UC 10, p\. 28/);
  na.match(html, /<strong>Non contrôlé<\/strong> — Recul sur voie/);
  na.match(html, /Contrôle indicatif contre les valeurs lues/);
  na.doesNotMatch(html, /\bconformes?\b/i);
  na.ok(html.startsWith(RENDU_AVANT.slice(0, RENDU_AVANT.indexOf('<div class="mzr-tableau">'))), 'en-tête inchangé');
  // Sans chiffres connus : aucune valeur lue ni lien inventés.
  na.doesNotMatch(html, /valeur lue :|page du règlement/);
});

test('bloc de contrôle seul (M06 / M07 : aucune règle recopiée) : seules les alertes s’affichent', () => {
  const html = rendre(valide({ ...BLOC_FICTIF, titre: 'Contrôle du gabarit — Programme M06 (fictif)', regles: [], risques: [], nonResolues: [], enveloppe: undefined, alertesGabarit: { ...ALERTES_FICTIVES, alertes: [] } }));
  na.match(html, /Contrôle du gabarit — Programme M06/);
  na.doesNotMatch(html, /<table>/);
  na.doesNotMatch(html, /Dépassement à vérifier/);
});

test('chiffres LUS (sortie de synthese_urbanisme) : valeur, source, lien vers la page ; non_chiffres avec leur motif ; valeur lue jointe à l’alerte', () => {
  const r = extraireRendus({
    role: 'assistant', text: '', blocs: { version: 1, blocs: [{ ...BLOC_FICTIF, alertesGabarit: ALERTES_FICTIVES }] },
    toolCalls: [{ id: 'u', status: 'success', output: { status: 'ok', data: { version: 'urba-2', chiffres: CHIFFRES_FICTIFS } } }],
  });
  const b = r.rendus[0].blocs[0] as unknown as Bloc;
  na.ok(chiffresDuBloc(b as never));
  na.equal('chiffres' in b, false, 'le bloc validé n’est pas modifié');
  const html = rendre(b);
  na.match(html, /Hauteur maximale<\/td><td>7 m à l’égout du toit ou à l’acrotère/);
  na.match(html, /Emprise au sol<\/td><td>40 % du terrain/);
  na.match(html, /Retrait des limites séparatives<\/td><td>prospect \(H - 3\), minimum 3 m/);
  na.match(html, /Pleine terre<\/td><td>35 % du terrain/);
  na.match(html, /Règlement fictif de test — Article UC 10, p\. 28/);
  na.ok(html.includes(`href="${REGLEMENT}#page=28"`), 'lien vers la page 28 du règlement');
  na.match(html, /Non chiffré par le règlement — aucune valeur supposée/);
  na.match(html, /<strong>Recul sur voie<\/strong> — plusieurs valeurs selon la voie : à préciser \(Article UC 6, p\. 26\)/);
  na.match(html, /hauteur du projet 7,44 m &gt; 7 m lus\.(<!-- -->)? · valeur lue : (<!-- -->)?7 m à l’égout/);
  na.doesNotMatch(html, /\bconformes?\b/i);
  // Ordre : alertes, règles, chiffres lus.
  na.ok(html.indexOf('Dépassement à vérifier') < html.indexOf('Article, page') && html.indexOf('Article, page') < html.indexOf('Valeur lue au règlement'));
});

test('lecture sans confiance des chiffres : autre version, valeur sans source, lien non admis', () => {
  na.equal(lireChiffresUrbanisme({ ...CHIFFRES_FICTIFS, version: 'autre' }), null);
  na.equal(lireChiffresUrbanisme(null), null);
  const c = lireChiffresUrbanisme({ ...CHIFFRES_FICTIFS, hauteur_max_m: { valeur: 9, source: null }, emprise_max_pct: { valeur: '40', source: source('Article UC 9', 28, 'x') }, pleine_terre_pct: { ...CHIFFRES_FICTIFS.pleine_terre_pct, source: { ...source('Article UC 13', 32, 'x'), lien: 'https://exemple.fr/reglement.pdf' } } })!;
  na.deepEqual(c.lignes.map((l) => l.champ), ['recul_limites_m', 'pleine_terre_pct']);
  na.equal(c.lignes[1].lien, null);
  na.equal(lienPageReglement(`${REGLEMENT}#page=3`, 28), `${REGLEMENT}#page=3`);
  na.equal(lienPageReglement(REGLEMENT, null), REGLEMENT);
  // Seulement les non_chiffres : la section est affichée, sans tableau de valeurs.
  const html = rendre(valide(BLOC_FICTIF), lireChiffresUrbanisme({ version: 'urba-chiffres-1', non_chiffres: [{ champ: 'hauteur_max_m', raison: 'valeur reportée au document graphique : à lire sur le plan', article: '§ 2.5', page: 411, extrait: null, valeurs_citees: [] }], mention: 'm' }));
  na.match(html, /<strong>Hauteur maximale<\/strong> — valeur reportée au document graphique : à lire sur le plan \(§ 2\.5, p\. 411\)/);
  na.doesNotMatch(html, /Valeur lue au règlement/);
});

// ── Second bilan (DPGF du moteur) ────────────────────────────────────────────

const syn = (cf: number, base: number, cout: number, res: number) => ({ chargeFonciereEur: cf, baseTravauxEur: base, coutTotalEur: cout, resultatEur: res });
// Résultat FICTIF du pont (forme de ResultatPontBilan, applique: true) : seuls les champs lus par blocsSecondBilan.
const PONT_FICTIF = {
  applique: true, avant: syn(500000, 1800000, 3000000, 450000), aFoncierConstant: syn(500000, 1900000, 3100000, 350000), apres: syn(420000, 1900000, 3020000, 450000),
  bilanApres: { ca_ht_eur: 3470000, cout_total_eur: 3020000, resultat_eur: 450000, marge_sur_ca_pct: 12.97, postes: [{ label: 'Travaux (DPGF fictive)', montant_eur: 1900000 }, { label: 'Charge foncière', montant_eur: 420000 }] },
  notes: [], explication: ['Travaux fictifs plus élevés que le ratio.'],
};
const CONTROLE_FICTIF = {
  alertes: [
    { champ: 'hauteur_max_m', nature: 'depassement_a_verifier', message: 'hauteur du projet 7,44 m > 7 m lus.', valeur_projet: 7.44, valeur_reglement: 7, unite: 'm', source: source('Article UC 10', 28, 'x') },
    { champ: 'recul_voie_m', nature: 'non_controle', message: 'recul sur voie non contrôlé.', valeur_projet: null, valeur_reglement: null, unite: 'm', source: null },
  ],
  depassements: 1, non_controles: 1, hauteur_gabarit_m: 7.44, message: '1 dépassement à vérifier par un professionnel ; 1 point non contrôlé.', mention: 'Contrôle indicatif (fictif).',
};

test('second bilan : synthèse (alerte de gabarit jointe), bloc de contrôle, bouton « Retenir ce bilan » visible même sans projet, état « retenu »', () => {
  const cg = { controle: CONTROLE_FICTIF, objet: 'Gabarit du service moteur (fictif)' };
  const blocs = blocsSecondBilan(PONT_FICTIF as never, { cleMission: 'mc-fictif-pa1', travailId: null, noteVrd: null, resume: 'Dossier fictif', hypotheses: [], controlesEnEchec: [], controleGabarit: cg as never }) as unknown[];
  const ctrl = blocControleGabarit(BLOC_FICTIF, CONTROLE_FICTIF as never, cg.objet);
  na.ok(ctrl);
  blocs.push(ctrl);
  const v = validerMessageBlocs({ version: 1, blocs });
  na.equal(v.ok, true, JSON.stringify(v.erreurs));
  const [synthese, , action, controle] = (v as unknown as { message: { blocs: Bloc[] } }).message.blocs;
  // Synthèse : avertissement du gabarit.
  const htmlS = avecContexte(createElement(SyntheseFinanciere as never, { bloc: synthese } as never));
  na.match(htmlS, /Second bilan — travaux chiffrés par la DPGF du moteur/);
  na.match(htmlS, /Gabarit du moteur : 1 dépassement à vérifier par un professionnel/);
  // Bloc de contrôle joint : alertes affichées.
  const htmlC = rendre(controle);
  na.match(htmlC, /Dépassement à vérifier par un professionnel<\/strong> \(1\)/);
  na.match(htmlC, /Article UC 10, p\. 28/);
  // Bouton : visible SANS projet (avant ce lot : masqué faute de projet).
  const a = (action as { actions: { contexte?: Record<string, unknown> }[] }).actions[0];
  na.equal(estRetenirBilan(a as never), true);
  const htmlA = avecContexte(createElement(BlocActions as never, { bloc: action } as never));
  na.match(htmlA, /<button[^>]*aria-pressed="false"[^>]*>Retenir ce bilan<\/button>/);
  na.match(htmlA, /Le bilan de M13 reste celui de la mission/);
  // Message envoyé : relu par le lecteur du serveur (`retenirBilanDuMessage`, mission-fond.ts).
  const lu = lireAction(messageRetenirBilan(a as never, {})!).action!;
  na.equal(lu.action, 'afficher_bilan');
  na.equal(lu.projetId, 'mission-sans-projet');
  na.deepEqual(lu.contexte, { retenir_bilan: 'dpgf_moteur', mission: 'mc-fictif-pa1' });
  na.equal(retenirBilanDuMessage(messageRetenirBilan(a as never, {})!), 'mc-fictif-pa1', 'lu par le serveur (mission-fond.ts)');
  na.equal(lireAction(messageRetenirBilan(a as never, { projetId: 'projet-fictif', versionProjet: 'v-fictive' })!).action!.projetId, 'projet-fictif');
  // État « retenu » : bouton désactivé, message de statut.
  const htmlR = avecContexte(createElement(RetenirBilan as never, { action: a, retenuInitial: true } as never));
  na.match(htmlR, /<button[^>]*disabled=""[^>]*aria-pressed="true"[^>]*>Bilan retenu<\/button>/);
  na.match(htmlR, /role="status"[^>]*>Choix envoyé : ce second bilan/);
  // Sans fonction d'envoi (démonstration, export) : aucun bouton, comme les autres actions.
  na.equal(renderToStaticMarkup(createElement(BlocActions as never, { bloc: action } as never)), '');
});

test('autres actions du bloc action : inchangées (une action afficher_bilan ordinaire reste dans la barre d’actions)', () => {
  const bloc = valide({ type: 'action', actions: [{ action: 'afficher_bilan', objet: { type: 'bilan', id: 'bilan-fictif' } }] });
  na.equal(estRetenirBilan((bloc as { actions: never[] }).actions[0]), false);
  const html = avecContexte(createElement(BlocActions as never, { bloc } as never), 'projet-fictif');
  na.match(html, /mzr-actions mzr-actions--visible/);
  na.doesNotMatch(html, /Bilan retenu|aria-pressed/);
});
