// supabase/functions/_shared/mission-carte/uniteLectures.test.ts
// MULTI-PARCELLES-2 — modules PURS : références mêlées lues comme une liste, zonage vu avant le devis, union des
// risques par parcelle, relevé des prescriptions / servitudes par parcelle. Parcelles et communes FICTIVES (99101),
// réponses d'outils FICTIVES. Aucun réseau.
//   node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --test supabase/functions/_shared/mission-carte/uniteLectures.test.ts
import assert from 'node:assert/strict';
import test from 'node:test';
import { lireReferencesCadastrales } from './unite-fonciere.ts';
import { markdownContraintes, markdownZonageAvantDevis, noteZonageAvantDevis, releveContraintes, lireReleveContraintes, unionRisques, zonageAvantDevis } from './unite-lectures.ts';
import { idu } from './__fixtures__/unite-fonciere-fictive.ts';

const lues = (t: string) => lireReferencesCadastrales(t).map((x) => (x.forme === 'idu' ? x.idu : `${x.section}${x.numero}@${x.commune}${x.departement ? `/${x.departement}` : ''}`));
const A = idu(1), B = idu(2), C = idu(3);
const z = (i: string, zone: string | null, document: string | null = 'DOC_FICTIF', lu = true) => ({ idu: i, zone, document, lu });

test('références mêlées : plusieurs sections dans une phrase, lues comme une liste (commune partagée)', () => {
  assert.deepEqual(lues('AI 2 et AK 14 à Ascain'), ['AI0002@ascain', 'AK0014@ascain']);
  assert.deepEqual(lues('AI 2, AI 3 et AK 14 à Ascain (64)'), ['AI0002@ascain/64', 'AI0003@ascain/64', 'AK0014@ascain/64']);
  assert.deepEqual(lues('section AI n° 2, 3 et section AK n° 14 à Ascain (64)'), ['AI0002@ascain/64', 'AI0003@ascain/64', 'AK0014@ascain/64']);
  assert.deepEqual(lues('Mission sur les parcelles AI 2, 3 et AK 14, 15 à Ascain 64310'), ['AI0002@ascain/64', 'AI0003@ascain/64', 'AK0014@ascain/64', 'AK0015@ascain/64']);
  assert.deepEqual(lues('parcelles cadastrées section AI n° 2 et section AK numéro 14, commune de Ascain'), ['AI0002@ascain', 'AK0014@ascain']);
  assert.deepEqual(lues('AI n°2 ; AK n°14 ; 0B 7 à Saint-Jean-de-Luz (64)'), ['AI0002@saint-jean-de-luz/64', 'AK0014@saint-jean-de-luz/64', '0B0007@saint-jean-de-luz/64']);
  assert.deepEqual(lues('parcelles A 12 et B 14 à Ascain'), ['0A0012@ascain', '0B0014@ascain']);
  assert.deepEqual(lues('AI 2 et AI 2 et AK 14 à Ascain'), ['AI0002@ascain', 'AK0014@ascain'], 'doublon retiré');
});

test('références mêlées : identifiants IDU et « parcelle AK 14 à Ascain » dans la même phrase', () => {
  assert.deepEqual(lues('64065000AI0002 et parcelle AK 14 à Ascain'), ['64065000AI0002', 'AK0014@ascain']);
  assert.deepEqual(lues('64065000AI0002, 64065000AI0003'), ['64065000AI0002', '64065000AI0003'], 'IDU seuls : comme avant');
});

test('références mêlées : rien n’est deviné — adresses, voies, mots courants, liste sans commune', () => {
  assert.deepEqual(lues('12 rue de la Mairie, 64310 Ascain'), []);
  assert.deepEqual(lues('12 rue de la Paix et 14 rue Neuve à Ascain'), []);
  assert.deepEqual(lues('RD 918 et RN 10 à Ascain'), [], 'abréviations de voies');
  assert.deepEqual(lues('le 2 et la 14 à Ascain'), []);
  assert.deepEqual(lues('AI 2 et AK 14'), [], 'sans commune : aucune référence');
  assert.deepEqual(lues('A 12 et B 14 à Ascain'), [], 'lettres seules sans « parcelles » : non lues');
  assert.deepEqual(lues('AI 2 et AK 14 à 3 km de Ascain'), []);
  // Formes de MULTI-PARCELLES-1 : résultat inchangé.
  assert.deepEqual(lues('section AI n° 2, 3 et 5 à Ascain (64)'), ['AI0002@ascain/64', 'AI0003@ascain/64', 'AI0005@ascain/64']);
  assert.deepEqual(lues('parcelles AI 12 et 13 à Ascain 64310'), ['AI0012@ascain/64', 'AI0013@ascain/64']);
  assert.deepEqual(lues('section AI n° 2 à Ascain'), ['AI0002@ascain']);
});

test('zonage avant le devis : une zone, plusieurs zones (parcelles par zone), incomplet, non lu', () => {
  const une = zonageAvantDevis([A, B], [z(A, 'UC'), z(B, 'UC')], { date: '2026-12-12T09:00:00.000Z' });
  assert.equal(une.cas, 'une_zone');
  assert.deepEqual(une.groupes, [{ zone: 'UC', document: null, parcelles: [A, B] }]);
  const mdUne = markdownZonageAvantDevis(une, { reference: A, unSeulTenant: true });
  assert.match(mdUne, /lu avant le devis/);
  assert.match(mdUne, /consulté le 12\/12\/2026/);
  assert.match(mdUne, /même zone \(\*\*UC\*\*\) : l’urbanisme, le programme et le bilan seront calculés sur l’ensemble/);
  assert.match(markdownZonageAvantDevis(une, { reference: A, unSeulTenant: false }), /ne forment pas un seul tenant exploitable/);

  const deux = zonageAvantDevis([A, B, C], [z(A, 'UC'), z(B, 'N'), z(C, 'UC')]);
  assert.equal(deux.cas, 'plusieurs_zones');
  assert.deepEqual(deux.groupes.map((g) => `${g.zone}:${g.parcelles.join('+')}`), [`UC:${A}+${C}`, `N:${B}`]);
  const md = markdownZonageAvantDevis(deux, { reference: A, unSeulTenant: true });
  assert.match(md, /Unité à cheval sur 2 zones du PLU/);
  assert.match(md, /À choisir AVANT de valider \(rien n’est débité avant votre validation\)/);
  assert.match(md, new RegExp(`Traiter séparément\\*\\* : une mission par zone — zone UC : ${A}, ${C} ; zone N : ${B}`));
  assert.match(md, new RegExp(`Continuer sur la parcelle de référence\\*\\* \`${A}\` \\(zone UC\\)`));
  assert.match(md, /à valider par un professionnel/);
  assert.match(md, /aucune règle de répartition/);
  assert.doesNotMatch(md, /\bconforme\b/i);
  assert.match(noteZonageAvantDevis(deux, A), /À CHEVAL SUR 2 ZONES/);

  // Même code de zone, deux documents d'urbanisme : deux groupes (jamais fusionnés).
  const docs = zonageAvantDevis([A, B], [z(A, 'UC', 'DOC_1'), z(B, 'UC', 'DOC_2')]);
  assert.equal(docs.cas, 'plusieurs_zones');
  assert.match(markdownZonageAvantDevis(docs, { reference: A, unSeulTenant: true }), /UC \(document DOC_1\)/);

  const inc = zonageAvantDevis([A, B], [z(A, 'UC'), z(B, null, null, false)]);
  assert.equal(inc.cas, 'incomplet');
  assert.deepEqual(inc.non_lues, [B]);
  assert.match(markdownZonageAvantDevis(inc, { reference: A, unSeulTenant: true }), /Zone \*\*non lue\*\* pour `99101000ZY0002` : elle n’est jamais supposée identique/);
  assert.equal(zonageAvantDevis([A, B], [z(A, 'UC')]).cas, 'incomplet', 'parcelle absente de la réponse : non lue');
  assert.equal(zonageAvantDevis([A, B], [z(A, 'UC'), z(B, null, null, true)]).cas, 'incomplet', 'aucune zone publiée : jamais « même zone »');

  const non = zonageAvantDevis([A, B], [], { motif: 'synthèse d’urbanisme indisponible sur ce serveur' });
  assert.equal(non.cas, 'non_lu');
  const mdNon = markdownZonageAvantDevis(non, { reference: A, unSeulTenant: true });
  assert.match(mdNon, /NON lu avant le devis/);
  assert.match(mdNon, /APRÈS la validation/);
  assert.match(noteZonageAvantDevis(non, A), /n’a PAS pu être lu avant le devis/);
});

const fiche = (cats: [string, string][], faits: Record<string, unknown> = {}, point = 'cadastre') => ({ status: 'ok', source: 'risk-study (FICTIF)', data: { point_origine: point, categories: cats.map(([nom, niveau]) => ({ nom, niveau_risque: niveau, criteres_mesures: 5, criteres_total: 6 })), faits } });

test('risques : union par parcelle — identique partout, risque sur UNE seule parcelle nommé, niveaux différents jamais fusionnés', () => {
  const memes = unionRisques([{ idu: A, sortie: fiche([['Naturels', 'faible']], { seisme: { zone: 3 } }) }, { idu: B, sortie: fiche([['Naturels', 'faible']], { seisme: { zone: 3 } }) }], { mention: 'À valider par un professionnel.' });
  assert.equal(memes.differences, 0);
  assert.match(memes.markdown, /\| Naturels \| faible \| 5 \/ 6 \| les 2 parcelles \|/);
  assert.match(memes.markdown, /- seisme : zone = 3 — les 2 parcelles/);
  assert.match(memes.markdown, /Lecture identique sur les 2 parcelles lues/);

  const u = unionRisques([
    { idu: A, sortie: fiche([['Naturels', 'faible']], { seisme: { zone: 3 } }) },
    { idu: B, sortie: fiche([['Naturels', 'fort'], ['Technologiques', 'moyen']], { seisme: { zone: 3 }, inondation: { alea: 'fort (FICTIF)' } }) },
  ], { mention: 'À valider par un professionnel.' });
  assert.equal(u.differences, 4);
  assert.match(u.markdown, /\| Naturels \| faible \| 5 \/ 6 \| \*\*`99101000ZY0001` seulement\*\* \|/);
  assert.match(u.markdown, /\| Naturels \| fort \| 5 \/ 6 \| \*\*`99101000ZY0002` seulement\*\* \|/);
  assert.match(u.markdown, /\| Technologiques \| moyen \| 5 \/ 6 \| \*\*`99101000ZY0002` seulement\*\* \|/);
  assert.match(u.markdown, /\| Technologiques \| catégorie non rendue par la source \| — \| `99101000ZY0001` \|/);
  assert.match(u.markdown, /- inondation : alea = fort \(FICTIF\) — \*\*`99101000ZY0002` seulement\*\*/);
  assert.match(u.markdown, /- seisme : zone = 3 — les 2 parcelles/);
  assert.match(u.markdown, /4 lignes ne valent que pour une partie de l’unité/);
  assert.deepEqual(u.lues, [A, B]);
  assert.doesNotMatch(u.markdown, /\bconforme\b/i);
});

test('risques : parcelle non lue dite « non lue » (jamais « sans risque ») ; mesure à la commune dite ; tout vide signalé', () => {
  const u = unionRisques([
    { idu: A, sortie: fiche([['Naturels', 'faible']]) },
    { idu: B, sortie: { status: 'error', message: 'Géorisques en panne (FICTIF)' } },
    { idu: C, sortie: fiche([['Naturels', 'faible']], {}, 'commune') },
  ], { mention: 'À valider par un professionnel.' });
  assert.deepEqual(u.lues, [A, C]);
  assert.deepEqual(u.non_lues, [{ idu: B, motif: 'Géorisques en panne (FICTIF)' }]);
  assert.match(u.markdown, /\*\*Risques NON lus\*\* : `99101000ZY0002` \(Géorisques en panne \(FICTIF\)\)/);
  assert.match(u.markdown, /ni « sûre » ni « risquée »/);
  assert.match(u.markdown, /\| Naturels \| faible \| 5 \/ 6 \| les 2 parcelles lues \|/);
  assert.match(u.markdown, /Mesure à la commune \(aucun point cadastral vérifié\) — ne vaut pas test à la parcelle : `99101000ZY0003`/);
  assert.match(u.resume, /2 parcelles sur 3.*1 non lue/);
  assert.equal(unionRisques([{ idu: A, sortie: fiche([]) }, { idu: B, sortie: null }], { mention: '' }).vide, true);
});

test('prescriptions et servitudes : relevé par parcelle, ligne hors parcelle de référence signalée, lecture en échec « non lue »', () => {
  const presc = (l: string[]) => ({ status: 'ok', data: { prescriptions: l.map((libelle) => ({ libelle, typepsc: '05', stypepsc: '00' })) } });
  const sup = (l: [string, string][]) => ({ status: 'ok', data: { servitudes: l.map(([categorie, nom]) => ({ categorie, nom })) } });
  const r = releveContraintes([
    { idu: A, prescriptions: presc(['Espace boisé classé (FICTIF)']), servitudes: sup([['AC1', 'Église (FICTIF) — abords']]) },
    { idu: B, prescriptions: presc(['Espace boisé classé (FICTIF)', 'Emplacement réservé n° 4 (FICTIF)']), servitudes: sup([]) },
    { idu: C, prescriptions: null, servitudes: { status: 'error', message: 'panne (FICTIF)' } },
  ], A);
  assert.deepEqual(r.lignes.map((l) => `${l.nature}:${l.libelle}:${l.parcelles.length}`), ['prescription:Espace boisé classé (FICTIF):2', 'servitude:AC1 — Église (FICTIF) — abords:1', 'prescription:Emplacement réservé n° 4 (FICTIF):1']);
  assert.equal(r.hors_reference, 1);
  assert.deepEqual(r.non_lues, [{ idu: C, quoi: 'prescriptions' }, { idu: C, quoi: 'servitudes' }]);
  assert.deepEqual(lireReleveContraintes(JSON.parse(JSON.stringify(r))), r, 'le relevé traverse la sortie d’outil sans perte');
  assert.equal(lireReleveContraintes(undefined), null);
  const md = markdownContraintes(r, { parcelles: [A, B, C], reference: A });
  assert.match(md, /\| Prescription \(PLU\) \| Emplacement réservé n° 4 \(FICTIF\) \| \*\*`99101000ZY0002` seulement\*\* \|/);
  assert.match(md, /1 ligne relevée hors de la parcelle de référence/);
  assert.match(md, /\*\*Non lu\*\* : `99101000ZY0003` \(prescriptions, servitudes\) — ni présent ni absent/);
  const vide = releveContraintes([{ idu: A, prescriptions: presc([]), servitudes: sup([]) }, { idu: B, prescriptions: presc([]), servitudes: sup([]) }], A);
  assert.match(markdownContraintes(vide, { parcelles: [A, B], reference: A }), /une absence n’est pas une preuve/);
});
