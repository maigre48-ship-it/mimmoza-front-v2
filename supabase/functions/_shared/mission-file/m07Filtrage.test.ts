// M07-FILTRAGE-1 — sorties du moteur transmises au client selon les modules ACHETÉS (COPILOT_M07_LIVRABLES_ACHETES).
// Sans réseau, sans base, sans modèle : chaîne M07 en tâche de fond (exécutant pris dans construireMissionDeFond),
// moteur SIMULÉ (sortie réelle figée de PARCOURS-MOTEUR-1 ; détail par lot SYNTHÉTIQUE pour exercer la DPGF détaillée).
//   node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --test supabase/functions/_shared/mission-file/m07Filtrage.test.ts
import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { moduleMission, prixModuleHT, jetonsDepuisEur, type CodeModule, type GrilleMission } from '../billing/catalogue.ts';
import { LIBELLE_M07_MOTEUR, grilleM07 } from '../billing/grille-m07.ts';
import { validerMessageBlocs, type Bloc } from '../conversation/blocs.ts';
import type { ResultatModule } from '../mission-carte/execution.ts';
import { blocSuiviMoteur, INTITULE_DOSSIER_PROJET_FILTRE, type TravailMoteurLu } from '../moteur/fileMoteur.ts';
import {
  CHEMIN_M07_ETEINT_AVANT, ENV_M07, MOTEUR_FIGE, SEL_M07, chaineM07, instantaneM07, moteurAvecLotsSynthetiques,
} from './__outils__/instantaneM07Filtrage.ts';
import {
  INTERRUPTEUR_M07_LIVRABLES_ACHETES, MENTION_DETAIL_DPGF, achatsM07, acheteDansDevis, acheteSurPort, filtrerResultatM07,
  filtrerComplementM07,
  filtrerTexteM07, livrablesM07Filtres, offreLivrable,
} from './livrablesM07.ts';
import type { ExecuteurLong } from './tranche.ts';
// TESTS-ROUGES-1 : fins de ligne Windows (CRLF, conversion de Git) neutralisées À LA LECTURE ; ce qui est vérifié ne change pas.
const sansCR = (s: string): string => s.replace(/\r\n/g, '\n');

const AVANT = sansCR(readFileSync(CHEMIN_M07_ETEINT_AVANT, 'utf8'));
const avec = (v: string | undefined) => (k: string) => (k === INTERRUPTEUR_M07_LIVRABLES_ACHETES ? v : ENV_M07[k]);
const ALLUME = avec('actif');
const ETEINT = avec(undefined);
/** Grille d'ESSAI : 2026-12-c avec M08, M09 et M12b ouverts (« bientôt » → « disponible ») ; AUCUN prix changé. */
const OUVERTS: readonly CodeModule[] = ['M08', 'M09', 'M12b'];
const GRILLE_ESSAI: GrilleMission = { ...grilleM07(), modules: grilleM07().modules.map((m) => (OUVERTS.includes(m.code) ? { ...m, statutOffre: 'disponible' as const } : m)) };
const SEL_M08: CodeModule[] = [...SEL_M07, 'M08'];
const SEL_SANS_DPGF: CodeModule[] = [...SEL_M07, 'M08', 'M09'];
const SEL_PACK: CodeModule[] = [...SEL_M07, 'M08', 'M09', 'M12b'];
const RE_PLANS = /\bplans\b|\bplanches?\b|\bDXF\b/i;
const RE_IFC = /\bIFC\b/;
const RE_LOTS = /\bLots?\s+\d{2}\b|\b18 lots\b|Σ des \d+ lots|SYNTHÉTIQUE/;
const jsonDe = (x: unknown) => JSON.stringify(x);
type Chaine = Awaited<ReturnType<typeof chaineM07>>;
const blocsM07 = (r: Chaine) => r.emission_m07.flatMap((e) => e.blocs as Bloc[]);
const visible = (r: Chaine) => jsonDe({ e: r.emission_m07, d: r.donnees_m07, r: r.recapitulatif });
const textes = (r: Chaine) => blocsM07(r).filter((b) => b.type === 'texte').map((b) => (b as { markdown: string }).markdown);
const synthese = (r: Chaine) => blocsM07(r).find((b) => b.type === 'synthese_financiere') as unknown as { repartitionCouts: { cle: string; libelle: string; montant: { valeur: number } }[]; avertissements: string[] };
function valides(r: Chaine) {
  for (const blocs of [blocsM07(r), r.recapitulatif]) {
    const v = validerMessageBlocs({ version: 1, blocs: JSON.parse(jsonDe(blocs)) });
    assert.ok(v.ok && v.message!.blocs.every((b) => b.type !== 'bloc_invalide'), jsonDe(v.erreurs));
  }
}
function propositions(r: Chaine): string[] {
  return textes(r).filter((m) => /non compris dans votre commande/.test(m));
}
function propositionLue(md: string, code: CodeModule) {
  const m = moduleMission(code)!;
  const prix = prixModuleHT(m);
  assert.ok(md.includes(`module ${code} « ${m.libelle} » : ${prix} € HT (${String(jetonsDepuisEur(prix)).replace(/\B(?=(\d{3})+(?!\d))/g, ' ')} jetons)`), md);
}

test('éteint (variable absente, ou autre valeur que « actif ») : instantané identique à l’octet près à eteint-avant.json', async () => {
  assert.ok(JSON.stringify(await instantaneM07({ lire: ETEINT }), null, 1) + '\n' === AVANT, 'sortie différente de eteint-avant.json');
  for (const v of ['oui', '1', 'ACTIF', 'true']) {
    assert.ok(JSON.stringify(await instantaneM07({ lire: avec(v) }), null, 1) + '\n' === AVANT, `valeur « ${v} »`);
  }
  // Le bloc de contexte, appelé comme index.ts le fait interrupteur éteint, est lui aussi inchangé.
  assert.equal((JSON.parse(AVANT) as { suivi_moteur: string }).suivi_moteur, (await instantaneM07({ lire: ETEINT, suivi: (t) => blocSuiviMoteur(t) })).suivi_moteur);
});

test('éteint : l’exécutant M07 est rendu TEL QUEL (même objet) ; allumé : seul finaliser est enveloppé', () => {
  const ex: ExecuteurLong = { enfiler: () => Promise.resolve({ travailId: 't' }), lire: () => Promise.resolve(null), finaliser: () => Promise.resolve({ blocs: [], artefacts: ['a'] }) };
  assert.equal(livrablesM07Filtres(ex, ETEINT, () => false), ex);
  assert.equal(livrablesM07Filtres(ex, avec('oui'), () => false), ex);
  const f = livrablesM07Filtres(ex, ALLUME, () => false);
  assert.notEqual(f, ex);
  assert.equal(f.enfiler, ex.enfiler);
  assert.equal(f.lire, ex.lire);
});

test('M07 seul (49 €) : ni planches, ni IFC, ni détail de DPGF ; total et second bilan gardés ; 3 propositions d’achat aux prix LUS dans la grille', async () => {
  for (const resultat of [MOTEUR_FIGE, moteurAvecLotsSynthetiques()]) {
    const off = await chaineM07({ lire: ETEINT, resultat });
    const on = await chaineM07({ lire: ALLUME, resultat });
    assert.equal(on.statut, 'terminee');
    valides(on);
    // Avant : tout était transmis (constat).
    assert.match(visible(off), /IFC 4 relu valide, plans PDF \+ DXF, DPGF 18 lots/);
    // Après : plus rien des livrables non achetés, dans les blocs, les données et le récapitulatif.
    // LIMITE (constat, hors périmètre : `_shared/billing/grille-m07.ts`) : le LIBELLÉ de M07 dans la grille 2026-12-c
    // (« Conception 3D, plans, IFC et DPGF par le moteur ») reste affiché par le récapitulatif ; à corriger dans la grille
    // avant d'allumer l'interrupteur (décision D-MF-1 du journal). Il est retiré ici de la recherche.
    assert.ok(visible(on).includes(LIBELLE_M07_MOTEUR));
    // Tout ce qui est transmis, SAUF les propositions d'achat (blocs « non compris » et `livrables_m07`).
    const sansOffre = (b: Bloc) => !(b.type === 'texte' && /non compris dans votre commande/.test(b.markdown));
    const donnees = Object.fromEntries(Object.entries(on.donnees_m07 as Record<string, unknown>).filter(([k]) => k !== 'livrables_m07'));
    const vis = jsonDe({ e: blocsM07(on).filter(sansOffre), d: donnees, r: on.recapitulatif.filter(sansOffre) }).split(LIBELLE_M07_MOTEUR).join('')
      .replace(/Plans? de prévention/g, ''); // risques de M03 (récapitulatif), sans rapport avec les plans du moteur
    assert.ok(!RE_IFC.test(vis), 'IFC');
    assert.ok(!RE_PLANS.test(vis), 'plans');
    assert.ok(!RE_LOTS.test(vis), 'détail par lot');
    // Total de la DPGF et second bilan : inchangés.
    assert.equal((on.donnees_m07 as { dossier_projet: { total_ht: number } }).dossier_projet.total_ht, 2048570);
    assert.equal('lots' in (on.donnees_m07 as { dossier_projet: Record<string, unknown> }).dossier_projet, false);
    assert.deepEqual((on.donnees_m07 as { second_bilan: unknown }).second_bilan, (off.donnees_m07 as { second_bilan: unknown }).second_bilan);
    assert.match(textes(on).join('\n'), /\| Base travaux \| 2 201 500 € \| 2 048 570 € \| 2 048 570 € \|/);
    assert.ok(synthese(on).avertissements.includes(MENTION_DETAIL_DPGF));
    assert.ok(textes(on).some((m) => m.includes(MENTION_DETAIL_DPGF)));
    // Facturation identique (le filtrage ne touche ni au devis ni aux débits).
    assert.deepEqual(on.bilan, off.bilan);
    assert.deepEqual(on.devis, off.devis);
    // Une proposition par livrable retiré, prix lus dans le catalogue (aucun prix écrit dans le code du filtre).
    const p = propositions(on);
    assert.equal(p.length, 3);
    propositionLue(p[0], 'M08'); propositionLue(p[1], 'M09'); propositionLue(p[2], 'M12b');
    const nc = (on.donnees_m07 as { livrables_m07: { compris: string[]; non_compris: { module: string; prix_ht_eur: number }[] } }).livrables_m07;
    assert.deepEqual(nc.compris, ['maquette', 'total_dpgf']);
    assert.deepEqual(nc.non_compris.map((x) => x.module), ['M08', 'M09', 'M12b']);
    assert.deepEqual(nc.non_compris.map((x) => x.prix_ht_eur), ['M08', 'M09', 'M12b'].map((c) => prixModuleHT(moduleMission(c)!)));
  }
});

test('M07 + M08 : planches montrées ; IFC et détail de DPGF retirés, 2 propositions (M09, M12b)', async () => {
  const on = await chaineM07({ lire: ALLUME, resultat: MOTEUR_FIGE, selection: SEL_M08, grille: GRILLE_ESSAI });
  assert.deepEqual(on.devis.indisponibles, []);
  assert.ok(on.devis.lignes.includes('M08'));
  valides(on);
  const md = textes(on).join('\n');
  assert.match(md, /plans PDF \+ DXF/);
  assert.doesNotMatch(md, /IFC 4 relu valide/);
  assert.doesNotMatch(md, /18 lots/);
  const p = propositions(on);
  assert.equal(p.length, 2);
  propositionLue(p[0], 'M09'); propositionLue(p[1], 'M12b');
  assert.deepEqual((on.donnees_m07 as { livrables_m07: { compris: string[] } }).livrables_m07.compris, ['maquette', 'plans', 'total_dpgf']);
});

test('pack complet (M07 + M08 + M09 + M12b) : sortie de M07 IDENTIQUE à l’interrupteur éteint (tout est acheté)', async () => {
  for (const resultat of [MOTEUR_FIGE, moteurAvecLotsSynthetiques()]) {
    const off = await chaineM07({ lire: ETEINT, resultat, selection: SEL_PACK, grille: GRILLE_ESSAI });
    const on = await chaineM07({ lire: ALLUME, resultat, selection: SEL_PACK, grille: GRILLE_ESSAI });
    assert.deepEqual(on.devis.indisponibles, []);
    assert.equal(jsonDe(on), jsonDe(off));
    assert.equal(propositions(on).length, 0);
    assert.match(textes(on).join('\n'), /IFC 4 relu valide, plans PDF \+ DXF, DPGF 18 lots/);
  }
});

test('second bilan avec DPGF NON achetée (M07 + M08 + M09) : calculé sur la DPGF, seul le total est montré + « détail par lot disponible avec le module DPGF »', async () => {
  const off = await chaineM07({ lire: ETEINT, resultat: moteurAvecLotsSynthetiques(), selection: SEL_SANS_DPGF, grille: GRILLE_ESSAI });
  const on = await chaineM07({ lire: ALLUME, resultat: moteurAvecLotsSynthetiques(), selection: SEL_SANS_DPGF, grille: GRILLE_ESSAI });
  valides(on);
  // Même bilan : charge foncière à rebours, résultat, base travaux.
  assert.deepEqual((on.donnees_m07 as { second_bilan: unknown }).second_bilan, (off.donnees_m07 as { second_bilan: unknown }).second_bilan);
  const so = synthese(off), sn = synthese(on);
  const lots = so.repartitionCouts.filter((p) => /^Lot \d{2} — /.test(p.libelle));
  assert.equal(lots.length, 18, 'avant : 18 postes de lot');
  const total = sn.repartitionCouts.filter((p) => p.cle === 'poste-dpgf-total');
  assert.equal(total.length, 1);
  assert.equal(total[0].montant.valeur, 2048570, 'total de la DPGF (= Σ des 18 lots)');
  assert.equal(sn.repartitionCouts.filter((p) => /^Lot /.test(p.libelle)).length, 0);
  assert.equal(sn.repartitionCouts.reduce((s, p) => s + p.montant.valeur, 0), so.repartitionCouts.reduce((s, p) => s + p.montant.valeur, 0), 'même coût total');
  assert.ok(sn.avertissements.includes(MENTION_DETAIL_DPGF));
  assert.ok(!sn.avertissements.some((a) => /\blot 0?1\b|Σ des 18 lots/i.test(a)));
  const md = textes(on)[0];
  assert.match(md, /\| Charge foncière admissible \| 167 076 € \| 167 076 € \| 494 046 € \|/);
  assert.match(md, /Travaux \(ratio\) −2 201 500 € ; VRD \/ raccordements −132 090 €/);
  assert.doesNotMatch(md, /Lot \d{2} — |SYNTHÉTIQUE|18 lots/);
  assert.match(md, /plans PDF \+ DXF/);
  assert.match(md, /IFC 4 relu valide/);
  assert.ok(md.includes(MENTION_DETAIL_DPGF));
  const p = propositions(on);
  assert.equal(p.length, 1);
  propositionLue(p[0], 'M12b');
  assert.match(p[0], /Le second bilan ci-dessus est calculé sur la DPGF du moteur, mais seul son total vous est montré/);
});

test('proposition : le pack qui ne contient que M07, M08, M09, M12b est LU dans la grille (prix du pack de la grille), sinon rien', () => {
  const g = grilleM07();
  assert.equal(offreLivrable('plans', g)!.packs.length, 0, 'grille active : aucun pack « dossier projet »');
  const codes: CodeModule[] = ['M07', 'M08', 'M09', 'M12b'];
  const somme = codes.reduce((s, c) => s + prixModuleHT(moduleMission(c)!), 0);
  const essai = { ...g, packs: [...g.packs, { code: 'dossier_projet', libelle: 'Pack d’essai', modules: codes.map((code) => ({ code, quantite: 1 })), prixHT: somme, statutOffre: 'bientot' as const }] } as unknown as GrilleMission;
  for (const l of ['plans', 'ifc', 'dpgf'] as const) {
    const o = offreLivrable(l, essai)!;
    assert.deepEqual(o.packs.map((p) => [p.code, p.prix_ht_eur, p.jetons]), [['dossier_projet', somme, jetonsDepuisEur(somme)]]);
  }
  const r = filtrerResultatM07({ blocs: [], artefacts: ['x'] }, achatsM07(() => false), essai);
  assert.match((r.blocs[0] as { markdown: string }).markdown, new RegExp(`pack « Pack d’essai » \\(M07, M08, M09, M12b\\) : ${String(somme).replace(/\B(?=(\d{3})+(?!\d))/g, ' ')} € HT`));
  // Le pack « Dossier banque » (qui contient M07 avec d'autres modules) n'est jamais proposé ici.
  assert.ok(!jsonDe(r).includes('Dossier banque'));
});

test('texte : phrase par défaut du dossier, détail des lots, prédicats d’achat (devis, port)', () => {
  const a = achatsM07((c) => c === 'M09');
  const t = filtrerTexteM07('### Dossier projet du moteur\nMaquette, plans, IFC et DPGF produits par le service moteur.', a);
  assert.equal(t, '### Dossier projet du moteur\nMaquette, IFC et total de la DPGF produits par le service moteur.');
  const r: ResultatModule = { blocs: [{ type: 'texte', markdown: 'X', resume: 'y' }], artefacts: ['a'], donnees: { dossier_projet: { lots: 18, total_ht: 10 }, second_bilan: null } };
  const f = filtrerResultatM07(r, a);
  assert.deepEqual((f.donnees as { dossier_projet: unknown }).dossier_projet, { total_ht: 10 });
  assert.match((f.blocs.at(-1) as { markdown: string }).markdown, /Seul le total de la DPGF du moteur peut vous être montré/);
  assert.equal(filtrerResultatM07(r, achatsM07(() => true)), r, 'tout acheté : même objet');
  const devis = acheteDansDevis({ devis: { lignes: [{ code: 'M07' }, { code: 'M08' }] } });
  assert.deepEqual([devis('M08'), devis('M09')], [true, false]);
  assert.equal(acheteDansDevis(undefined)('M08'), false);
  const port = { etat: (c: CodeModule) => ({ M08: { statut: 'en_attente' }, M09: { statut: 'retire' }, M12b: { statut: 'annule' } } as Record<string, { statut: string }>)[c] };
  assert.deepEqual(['M08', 'M09', 'M12b', 'M10'].map((c) => acheteSurPort(port)(c as CodeModule)), [true, false, false, false]);
});

test('contexte du modèle : intitulé du travail « dossier projet » neutre allumé (index.ts), inchangé éteint', () => {
  const t = [{ id: 't', operation: 'dossier-projet', statut: 'termine' }] as unknown as TravailMoteurLu[];
  assert.match(blocSuiviMoteur(t), /dossier projet \(maquette, plans, IFC, DPGF\)/);
  const on = blocSuiviMoteur(t, { livrablesAchetes: true });
  assert.ok(on.includes(INTITULE_DOSSIER_PROJET_FILTRE));
  assert.doesNotMatch(on, /\(maquette, plans, IFC, DPGF\)/);
  const source = sansCR(readFileSync(new URL('../../copilot-chat/index.ts', import.meta.url), 'utf8'));
  assert.match(source, /m07LivrablesAchetesActif\(\(k\) => Deno\.env\.get\(k\)\) \? blocSuiviMoteur\(travaux, \{ livrablesAchetes: true \}\) : blocSuiviMoteur\(travaux\)/);
});

test('second bilan RECALCULÉ (méthode `recalculer` de SECOND-BILAN-RECALC-1, si présente) : filtré aussi, sans nouvelle proposition', async () => {
  const off = await chaineM07({ lire: ETEINT, resultat: moteurAvecLotsSynthetiques() });
  const blocs = blocsM07(off);
  const complement = { blocs, donnees: { second_bilan_recalcule: { lots: 18, resume: 'IFC 4 relu valide, plans PDF + DXF, DPGF 18 lots (total)' } }, le: '2026-12-11T10:00:00.000Z', declencheur: 'M13', journal: 'x' };
  const ex = {
    enfiler: () => Promise.resolve({ travailId: 't' }), lire: () => Promise.resolve(null), finaliser: () => Promise.resolve({ blocs: [], artefacts: ['a'] }),
    recalculer: () => Promise.resolve(complement),
  } as unknown as ExecuteurLong;
  assert.equal(livrablesM07Filtres(ex, ETEINT, () => false), ex, 'éteint : même objet, recalcul inchangé');
  const f = livrablesM07Filtres(ex, ALLUME, () => false) as unknown as { recalculer: () => Promise<typeof complement> };
  const c = await f.recalculer();
  assert.equal(c.le, complement.le);
  assert.equal(c.declencheur, 'M13');
  const vis = jsonDe(c);
  assert.doesNotMatch(vis, /Lot \d{2} — |18 lots|IFC|plans PDF|DXF/);
  assert.ok(!vis.includes('non compris dans votre commande'), 'pas de nouvelle proposition');
  assert.ok(!('livrables_m07' in c.donnees));
  assert.equal(filtrerComplementM07(null, achatsM07(() => false)), null);
  assert.equal(filtrerComplementM07(complement, achatsM07(() => true)), complement);
});
