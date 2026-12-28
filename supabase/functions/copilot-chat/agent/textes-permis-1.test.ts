// supabase/functions/copilot-chat/agent/textes-permis-1.test.ts — TEXTES-PERMIS-1 (28/12/2026) : corrections de TEXTE
// constatées sur la mission 82270369 (Ascain, 17 modules). Entrées SYNTHÉTIQUES reproduisant Ascain : règles LUES
// 40 % (art. UC 9 → 939 m²) et 7 m (art. UC 10) ; plafonds CALCULÉS par M03 : 887 m² (reculs) et 6 m (prospect (H − 3)
// avec 3 m de recul). Aucun calcul ne change : seuls les libellés « lu » / « calculé » et les répétitions.
// Node : node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --import ./scripts/crochets-tests.mjs --test <ce fichier>
import assert from 'node:assert/strict';
import test from 'node:test';
import type { CodeModule } from '../../_shared/billing/catalogue.ts';
import type { ContexteExecution, ResultatModule } from '../../_shared/mission-carte/execution.ts';
import { noteCouvertures, texteCouvertures, type DecisionCouverture } from '../../_shared/mission-carte/couverture.ts';
import { preparerPiecesPermis, type EntreePiecesPermis } from '../../_shared/permis/piecesPermis.ts';
import { coupeDePrincipe } from '../../_shared/permis/pagesPermis.ts';
import { propositionEssai, USER_ESSAI } from '../../_shared/permis/__fixtures__/propositionEssai.ts';
import { VERSION_CHIFFRES } from '../../_shared/urbanisme/chiffres.ts';
import { libelleHauteurCoupe, lireUrbanismePermis, paragraphesPermis } from '../../mission-plans-v1/complements.ts';
import type { ControlePmr } from '../../_shared/plans/pmr/controlePmr.ts';
import { traiterPlans } from '../../mission-plans-v1/logique.ts';
import { produireLivrables } from '../../mission-plans-v1/production.ts';
import { executeurM19, limitanteDeM03, urbanismePermisDeM03, type ProduireComplements } from './mission-m10-m19.ts';

// ── Données M03 d'Ascain (forme de `donnees` livrées par M03, interrupteur COPILOT_URBA_CHIFFRES allumé) ─────────────
const source = (article: string, page: number, extrait: string) => ({ document: 'PLU d’Ascain — règlement', article, page, extrait, lien: null });
const LIMITE_HAUTEUR = 'Prospect sur limites séparatives « (H - 3) » avec 3 m de recul (Article UC 7, p. 27)';
const LIMITE_EMPRISE = 'Reculs : 5 m sur la façade sur rue (voie communale) ; 3 m sur les autres limites';
const M03_ASCAIN: Record<string, unknown> = {
  zone: 'UC', hauteur_max_m: 6, emprise_max_m2: 887, surface_terrain_m2: 2349, niveaux: 2,
  limites: [
    `L'emprise bâtie est plafonnée à 887 m² par la règle « ${LIMITE_EMPRISE} » (autres plafonds : Emprise au sol maximale 40 % (Article UC 9, p. 28) → 939 m²).`,
    `La hauteur est plafonnée à 6 m par « ${LIMITE_HAUTEUR} » (autre plafond : Hauteur maximale 7 m (Article UC 10, p. 28) → 7 m).`,
  ],
  chiffres: {
    version: VERSION_CHIFFRES, non_chiffres: [], mention: 'indicatif',
    hauteur_max_m: { valeur: 7, reference: 'egout_ou_acrotere', mesure_citee: 'à l’égout du toit ou à l’acrotère', source: source('Article UC 10', 28, 'Hauteur maximale 7 m'), origine: 'regle_extraite', reserves: [] },
    emprise_max_pct: { valeur: 40, source: source('Article UC 9', 28, 'Emprise au sol maximale 40 %'), origine: 'regle_extraite', reserves: [] },
    niveaux_max: null, recul_voie_m: null, recul_limites_m: null, cos: null, pleine_terre_pct: null,
  },
};

const entree = (urbanisme: EntreePiecesPermis['urbanisme']): EntreePiecesPermis => ({
  titre: 'Ascain — essai', commune: 'Ascain', parcelles: ['64065000AI0002'],
  bilan: { logements: 12, niveaux: 2, hauteur_egout_m: 5.4, emprise_m2: 605, emprise_pct: 24.3, surface_parcelle_m2: 2490, sdp_approchee_m2: 1093, shab_m2: 855, recul_min_mesure_m: 5.82 },
  urbanisme,
  situations: { abords_mh: 'non_constate', site: 'non_constate', spr: 'non_constate', ppr: 'non_constate' },
  pmr: { conformes: 9, non_conformes: 0, non_controlables: 6, points_non_conformes: [] },
  perspective: false,
});
const notice = (d: ReturnType<typeof preparerPiecesPermis>) => Object.fromEntries(d.notice.map((l) => [l.libelle, l.valeur]));

test('M03 → M19 : plafonds calculés et règles LUES transmis séparément (aucun calcul nouveau)', () => {
  assert.equal(limitanteDeM03(M03_ASCAIN.limites, 'hauteur', 6), LIMITE_HAUTEUR);
  assert.equal(limitanteDeM03(M03_ASCAIN.limites, 'emprise', 887), LIMITE_EMPRISE);
  assert.equal(limitanteDeM03(M03_ASCAIN.limites, 'hauteur', 7), null, 'phrase d’un autre plafond : ignorée');
  assert.equal(limitanteDeM03(['texte libre'], 'hauteur', 6), null);
  const u = urbanismePermisDeM03(M03_ASCAIN);
  assert.deepEqual(u, {
    zone: 'UC', hauteur_max_m: 6, emprise_max_m2: 887,
    regle_hauteur: { valeur_m: 7, mesure: 'à l’égout du toit ou à l’acrotère', reference: 'Article UC 10, p. 28' },
    regle_emprise: { pct: 40, m2: 939, reference: 'Article UC 9, p. 28' },
    hauteur_limitante: LIMITE_HAUTEUR, emprise_limitante: LIMITE_EMPRISE,
  });
  // Sans valeurs lues (interrupteur des chiffres éteint, limites absentes) : seuls les plafonds, comme avant.
  assert.deepEqual(urbanismePermisDeM03({ zone: 'UC', hauteur_max_m: 6, emprise_max_m2: 887 }), { zone: 'UC', hauteur_max_m: 6, emprise_max_m2: 887 });
});

test('notice PC4 (Ascain) : « règle lue au PLU » ≠ « plafond calculé par Mimmoza »', () => {
  const n = notice(preparerPiecesPermis(entree(lireUrbanismePermis(urbanismePermisDeM03(M03_ASCAIN), null))));
  assert.equal(n['Emprise au sol'], `605 m² (24,3 % du terrain) ; règle lue au PLU : 40 % du terrain, soit 939 m² (Article UC 9, p. 28) ; plafond calculé par Mimmoza : 887 m² — reculs : 5 m sur la façade sur rue (voie communale) ; 3 m sur les autres limites`);
  assert.equal(n['Hauteur'], `R+1, environ 5,40 m à l’égout (hauteur d’étage de référence) ; règle lue au PLU : 7 m (à l’égout du toit ou à l’acrotère) (Article UC 10, p. 28) ; plafond calculé par Mimmoza : 6 m — prospect sur limites séparatives « (H - 3) » avec 3 m de recul (Article UC 7, p. 27)`);
  for (const v of Object.values(n)) assert.doesNotMatch(v, /lu au PLU : (887|6 m)/);
});

test('notice PC4 : valeur lue absente → jamais « lu » ; plafond égal à la règle → dit une fois', () => {
  const sansLu = notice(preparerPiecesPermis(entree({ zone: 'UC', hauteur_max_m: 6, emprise_max_m2: 887 })));
  assert.doesNotMatch(sansLu['Emprise au sol'], /\blue?\b au PLU/);
  assert.doesNotMatch(sansLu['Hauteur'], /\blue?\b au PLU/);
  assert.match(sansLu['Emprise au sol'], /plafond calculé par Mimmoza : 887 m² \(synthèse d’urbanisme, règles combinées\) ; valeur calculée, ce n’est pas la règle écrite du PLU/);
  assert.match(sansLu['Hauteur'], /plafond calculé par Mimmoza : 6 m/);
  const egal = notice(preparerPiecesPermis(entree({ zone: 'UC', hauteur_max_m: 7, emprise_max_m2: 939, regle_hauteur: { valeur_m: 7, mesure: null, reference: 'Article UC 10, p. 28' }, regle_emprise: { pct: 40, m2: 939, reference: null } })));
  assert.match(egal['Hauteur'], /règle lue au PLU : 7 m \(Article UC 10, p\. 28\) — c’est aussi le plafond retenu par Mimmoza$/);
  assert.match(egal['Emprise au sol'], /règle lue au PLU : 40 % du terrain, soit 939 m² — c’est aussi le plafond retenu par Mimmoza$/);
  const rien = notice(preparerPiecesPermis(entree({ zone: null, hauteur_max_m: null, emprise_max_m2: null })));
  assert.match(rien['Hauteur'], /maximum du PLU non lu$/);
});

test('coupe PC3 : même ligne (6 m), libellé « calculée » ; « lue » seulement pour la valeur lue', () => {
  const u = lireUrbanismePermis(urbanismePermisDeM03(M03_ASCAIN), null);
  assert.equal(libelleHauteurCoupe(u), 'hauteur maximale calculée par Mimmoza : 6,00 m (règle lue au PLU : 7,00 m)');
  assert.equal(libelleHauteurCoupe(lireUrbanismePermis({ hauteur_max_m: 7, regle_hauteur: { valeur_m: 7 } }, null)), 'hauteur maximale lue au PLU : 7,00 m');
  assert.equal(libelleHauteurCoupe(lireUrbanismePermis({ hauteur_max_m: 6 }, null)), 'hauteur maximale calculée par Mimmoza : 6,00 m');
  assert.equal(libelleHauteurCoupe(lireUrbanismePermis({}, null)), undefined);
  const coupe = coupeDePrincipe({ titre: 'Ascain', niveaux: [{ libelle: 'RDC', altitude_m: 0, hauteur_etage_m: 2.7 }, { libelle: 'R+1', altitude_m: 2.7, hauteur_etage_m: 2.7 }], profondeur_m: 12, hauteur_max_plu_m: u.hauteur_max_m, libelle_hauteur_max: libelleHauteurCoupe(u), pied: 'pied', numero: 4 });
  assert.match(coupe, /hauteur maximale calculée par Mimmoza : 6,00 m \(règle lue au PLU : 7,00 m\)/);
  assert.doesNotMatch(coupe, /lue au PLU : 6/);
  // Lecture sans confiance : pourcentage hors bornes ignoré ; repli hauteur de la maquette dit « retenue par la maquette ».
  assert.equal(lireUrbanismePermis({ regle_emprise: { pct: 140 } }, null).regle_emprise, null);
  assert.equal(lireUrbanismePermis({}, 7).hauteur_limitante, 'Hauteur retenue par la maquette proposée (M07)');
});

test('architecte : une seule occurrence complète (plus dans « À signaler »), mention personne morale gardée', () => {
  const d = preparerPiecesPermis(entree({ zone: 'UC', hauteur_max_m: 6, emprise_max_m2: 887 }));
  assert.equal(d.architecte.obligatoire, true);
  assert.equal(d.alertes.filter((a) => /R\.431-2/.test(a)).length, 0);
  // PDF : le paragraphe « Recours à l’architecte » est la seule occurrence, en rouge (style « alerte ») quand obligatoire.
  const pmr = { points: [], compte: { conforme: 0, non_conforme: 0, non_controlable: 0 } } as unknown as ControlePmr;
  const pdf = paragraphesPermis(d, pmr).filter((p) => /R\.431-2/.test(p.texte));
  assert.deepEqual(pdf.map((p) => p.style), ['alerte']);
  assert.match(pdf[0].texte, /personne morale/);
  assert.match(d.architecte.texte, /^Recours à l’architecte OBLIGATOIRE : surface de plancher approchée 1 093 m², au-delà de 150 m² \(code de l’urbanisme, art\. R\.431-2\)\. Pour une personne morale .*loi n° 77-2 du 3 janvier 1977, art\. 3 et 4\)\.$/);
});

// ── Chaîne complète du chat (mission-plans-v1 en mémoire) ────────────────────────────────────────────────────────
const enMemoire: ProduireComplements = async (d) => {
  const r = await traiterPlans(new Request('https://x/functions/v1/mission-plans-v1', {
    method: 'POST', headers: { authorization: 'Bearer cle' },
    body: JSON.stringify({ user_id: d.userId, proposition: d.proposition, livrables: d.livrables, emis_le: d.emisLe, ...(d.permis ? { permis: d.permis } : {}) }),
  }), { estService: () => true, deposer: async () => undefined });
  const j = await r.json() as { ok: boolean; resultat?: unknown; raison?: string };
  return j.ok ? { ok: true, resultat: j.resultat } : { ok: false, raison: j.raison ?? '?' };
};

test('M19 dans le chat (Ascain) : notice lue / calculée, architecte une seule fois', async () => {
  const proposition = propositionEssai();
  const p0 = produireLivrables({ proposition, livrables: ['plans'], emisLe: '2026-12-28' });
  if (!p0.ok) throw new Error(p0.raison);
  const livre = (donnees: Record<string, unknown>): ResultatModule => ({ blocs: [], artefacts: ['fictif'], donnees });
  const livres = new Map<CodeModule, ResultatModule>([
    ['M03', livre(M03_ASCAIN)], ['M07', livre({ maquette_3d: { proposition } })],
    ['M08', livre({ plans: { travail_id: `maquette:${p0.production.empreinte}`, planches: 3, source: 'maquette_proposee' } })], ['M10', livre({ pmr: {} })],
  ]);
  const ctx = { ligne: {} as never, livres, montrerPartiel: async () => undefined } as ContexteExecution;
  const r = await executeurM19({ userId: USER_ESSAI, produire: enMemoire, horloge: () => Date.UTC(2026, 11, 28, 10) })(ctx);
  const t = r.blocs.filter((b) => b.type === 'texte').map((b) => (b as { markdown: string }).markdown).join('\n');
  assert.equal(t.match(/R\.431-2/g)?.length, 1, 'architecte cité une seule fois');
  assert.match(t, /\*\*Recours à l’architecte\*\* — \*\*OBLIGATOIRE\*\* : surface de plancher approchée .*personne morale.*loi n° 77-2/);
  assert.match(t, /- Emprise au sol : [^\n]*règle lue au PLU : 40 % du terrain, soit 939 m² \(Article UC 9, p\. 28\) ; plafond calculé par Mimmoza : 887 m² — reculs/);
  assert.match(t, /- Hauteur : [^\n]*règle lue au PLU : 7 m \(à l’égout du toit ou à l’acrotère\) \(Article UC 10, p\. 28\) ; plafond calculé par Mimmoza : 6 m — prospect sur limites séparatives « \(H - 3\) » avec 3 m de recul/);
  assert.doesNotMatch(t, /lu au PLU : (887|6 m)/);
});

// ── Récapitulatif : couverture des sources ─────────────────────────────────────────────────────────────────────
const decision = (o: Partial<DecisionCouverture> = {}): DecisionCouverture => ({
  code: 'M04', mesures: 1, attendus: 9, pourcent: 11, sourcesEnPanne: ['Géorisques'], detailPanne: [], issue: 'rembourse', constatLe: '28/12 à 10:42', relanceJusquau: null, ...o,
});

test('couverture des sources : relance gratuite promise seulement si les relances sont en vigueur', () => {
  const nom = () => 'Risques';
  const eteint = texteCouvertures([decision()], nom);
  assert.match(eteint, /Règle : un module livré avec moins de 50 % de ses critères mesurés parce qu’une source était injoignable est remboursé ; relancez le module plus tard\.$/);
  assert.doesNotMatch(eteint, /refacturée|gratuit/);
  const allume = texteCouvertures([decision({ relanceJusquau: '04/01' })], nom);
  assert.match(allume, /est remboursé ; une relance réussie dans les 7 jours n’est pas refacturée\.$/);
  assert.match(texteCouvertures([decision()], nom, true), /n’est pas refacturée\.$/, 'paramètre explicite');
  assert.doesNotMatch(noteCouvertures([decision()]), /gratuit\b(?! jusqu)/);
  assert.match(noteCouvertures([decision()]), /propose de relancer le module plus tard \(ne promets pas de relance gratuite\)/);
  assert.match(noteCouvertures([decision({ relanceJusquau: '04/01' })]), /plus tard \(gratuit jusqu’au 04\/01\)/);
});
