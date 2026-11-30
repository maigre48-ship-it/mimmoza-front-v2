// BIM-10 — livrables BIM conservés, éditeur de mes prix, parcours (à faire / fait / à refaire, plans), TVA 0 %.
import assert from 'node:assert/strict';
import test from 'node:test';
import { cheminLivrable, derniersParSorte, dossierVersion, fichiersACopier, lireCopies, lireDossierVersion, livrablesDepuisListe, noterCopie, prefixeConversation, sorteDuFichier, tailleTexte } from './livrablesBim.ts';
import { bordereauCsv, lignesEditeur, lireGrillePubliee, lireMesPrix, ecrireMesPrix, prixPourStudio, saisirPrix } from './prixUtilisateurBim.ts';
import { commandeBim, lirePrixCsv, validerReglagesBim } from './commandesBim.ts';
import { chiffrageAJour, empreinteModeleCourante, etapeBimParcours, etapePlans } from '../../spaces/copilot/studio3d/bim/parcoursBim.ts';

const memoire = () => { const d = new Map<string, string>(); return { getItem: (k: string) => d.get(k) ?? null, setItem: (k: string, v: string) => { d.set(k, v); } }; };

test('livrables : sortes, chemins par utilisateur et conversation, versions datées, liste triée', () => {
  assert.equal(sorteDuFichier('projet.ifc'), 'ifc');
  assert.equal(sorteDuFichier('DPGF-projet.xlsx'), 'dpgf');
  assert.equal(sorteDuFichier('planche-A3.pdf', 'Plans d’architecte'), 'plan-pdf');
  assert.equal(sorteDuFichier('niveaux.dxf', 'Plans d’architecte'), 'plan-dxf');
  assert.equal(sorteDuFichier('fiche-finitions.pdf', 'Configurateur'), null, 'une fiche de finitions n’est pas un livrable BIM');
  const v = dossierVersion(new Date('2026-11-29T20:15:07.000Z'), 'chf:ab12cd34ef56gh');
  assert.equal(v, '20261129-201507-chf-ab12cd34');
  assert.deepEqual(lireDossierVersion(v), { date: '2026-11-29T20:15:07.000Z', empreinte: 'chf-ab12cd34' });
  assert.equal(cheminLivrable('u-1', 'c/../x', v, 'Résumé été.ifc'), `u-1/bim/c-x/${v}/Resume-ete.ifc`);
  const pre = prefixeConversation('u-1', 'c1');
  const l = livrablesDepuisListe(pre, [
    { version: '20261128-100000-sans-empreinte', fichiers: [{ name: 'a.ifc', metadata: { size: 2048 } }] },
    { version: v, fichiers: [{ name: 'plans.pdf', metadata: { size: 3_500_000 } }, { name: 'dpgf.xlsx' }, { name: 'b.ifc' }, { name: '.emptyFolderPlaceholder' }] },
  ]);
  assert.deepEqual(l.map((x) => x.nom), ['b.ifc', 'dpgf.xlsx', 'plans.pdf', 'a.ifc']);
  assert.equal(l[0]!.chemin, `${pre}/${v}/b.ifc`); assert.equal(l[3]!.empreinte, null);
  assert.equal(derniersParSorte(l).ifc?.nom, 'b.ifc');
  assert.match(tailleTexte(3_500_000), /3,3 Mo/); assert.equal(tailleTexte(2048), '2 Ko'); assert.equal(tailleTexte(null), '—');
});

test('livrables : chaque fichier d’un compte rendu réussi n’est copié qu’une fois', () => {
  const s = memoire();
  const suivis = [
    { requeteId: 'r1', libelle: 'Produire la maquette BIM (IFC)', etat: 'fait', fichiers: [{ nom: 'p.ifc', url: 'blob:x', chemin: null }] },
    { requeteId: 'r2', libelle: 'Plans d’architecte', etat: 'fait', fichiers: [{ nom: 'plans.pdf', url: 'https://signe', chemin: 'u/plans/c/r2/plans.pdf' }, { nom: 'image.png', url: 'blob:y', chemin: null }] },
    { requeteId: 'r3', libelle: 'Télécharger un livrable BIM', etat: 'echec', fichiers: [{ nom: 'q.ifc', url: 'blob:z', chemin: null }] },
  ];
  const a = fichiersACopier(suivis, lireCopies(s));
  assert.deepEqual(a.map((x) => x.cle), ['r1/p.ifc', 'r2/plans.pdf']);
  noterCopie(s, 'r1/p.ifc');
  assert.deepEqual(fichiersACopier(suivis, lireCopies(s)).map((x) => x.cle), ['r2/plans.pdf']);
});

test('mes prix : tableau grille / fourchette / mon prix / écart, saisie, bordereau, remise à zéro', () => {
  const g = lireGrillePubliee(JSON.stringify({ format: 'mimmoza-grille-prix', version: 1, architectureId: 'mzchat-c1', empreinteChiffrage: 'e1', emisLe: 'x',
    grille: [{ ouvrage: 'ite-enduit', unite: 'm2', prixHT: 120, fourchette: [100, 140], source: 'grille' }, { ouvrage: 'peinture-murs-plafonds', unite: 'm2', prixHT: 18 }, { ouvrage: 'MAUVAIS', unite: 'm2', prixHT: 1 }],
    utilisateur: [{ ouvrage: 'ite-enduit', unite: 'm2', prixHT: 150 }] }));
  assert.ok(g); assert.equal(g!.grille.length, 2);
  assert.equal(lireGrillePubliee({ format: 'autre' }), null);
  let mes = { 'ite-enduit': { ouvrage: 'ite-enduit', unite: 'm2', prixHT: 150 } };
  const l = lignesEditeur(g!.grille, mes, [{ ouvrage: 'ite-enduit', designation: 'ITE enduit' }]);
  assert.equal(l[0]!.ouvrage, 'ite-enduit'); assert.equal(l[0]!.designation, 'ITE enduit');
  assert.ok(Math.abs(l[0]!.ecart! - 0.25) < 1e-9); assert.equal(l[0]!.horsFourchette, true); assert.equal(l[1]!.monPrix, null);
  const r = saisirPrix(mes, 'peinture-murs-plafonds', 'm2', '21,5 €');
  assert.ok(r.ok); if (r.ok) mes = r.mes as typeof mes;
  assert.equal(saisirPrix(mes, 'ite-enduit', 'm2', 'beaucoup').ok, false);
  const vide = saisirPrix(mes, 'ite-enduit', 'm2', '');
  assert.ok(vide.ok && !('ite-enduit' in vide.mes));
  const csv = bordereauCsv(mes);
  assert.equal(csv, 'ouvrage;unite;prix_ht\nite-enduit;m2;150\npeinture-murs-plafonds;m2;21,5');
  assert.equal(lirePrixCsv(csv).ok, true, 'le bordereau exporté se réimporte');
  const s = memoire(); ecrireMesPrix(s, 'a', mes); assert.deepEqual(lireMesPrix(s, 'a'), mes);
  // Envoi au Studio par bim-appliquer-prix : remplacement, et remise à zéro (retour à la grille).
  const c = commandeBim('appliquer-prix', {}, prixPourStudio(mes));
  assert.ok(c.ok); if (c.ok) { assert.equal(c.valeur.id, 'bim-appliquer-prix'); assert.equal(c.valeur.params.prix, '#remplacer\nite-enduit;m2;150\npeinture-murs-plafonds;m2;21.5'); }
  const z = commandeBim('appliquer-prix', {}, prixPourStudio({}));
  assert.ok(z.ok); if (z.ok) assert.equal(z.valeur.params.prix, '#remplacer');
  assert.equal(commandeBim('appliquer-prix', {}, '#remplacer\nfaux').ok, false);
});

test('TVA : 0, 5,5, 10 et 20 % admis partout de la même façon', () => {
  for (const t of [0, 5.5, 10, 20]) assert.ok(validerReglagesBim({ tvaPct: t }).ok, String(t));
  assert.equal(validerReglagesBim({ tvaPct: 19.6 }).ok, false);
  const c = commandeBim('chiffrer-lots', { tvaPct: 0 });
  assert.ok(c.ok); if (c.ok) assert.equal(c.valeur.params.tva, 0);
});

test('parcours : BIM à faire / fait / à refaire (empreintes), plans reliés au dossier', () => {
  const s = memoire();
  s.setItem('mimmoza.metre.v2.dernier', JSON.stringify({ format: 'mimmoza-metre', version: 2, architectureId: 'mzchat-c1', empreinte: 'aaaa1111' }));
  assert.equal(empreinteModeleCourante(s, 'mzchat-c1'), 'aaaa1111');
  assert.equal(empreinteModeleCourante(s, 'autre'), null);
  assert.equal(chiffrageAJour('aaaa1111+dessin-x', 'aaaa1111'), true);
  assert.equal(chiffrageAJour('bbbb2222', 'aaaa1111'), false);
  assert.equal(chiffrageAJour('bbbb2222', null), null);
  const cout = { totalHT: 1_000_000, libelleNiveau: 'Par corps d’état', precisionTexte: '±15 %' };
  assert.equal(etapeBimParcours(null, 'a_faire', null, null).statut, 'bloquee');
  assert.equal(etapeBimParcours(null, 'fait', null, null).statut, 'a_faire');
  assert.equal(etapeBimParcours(cout, 'fait', 'aaaa1111', 'aaaa1111').statut, 'fait');
  assert.equal(etapeBimParcours(cout, 'fait', 'aaaa1111', null).statut, 'fait', 'empreinte inconnue : rien n’est redemandé');
  const r = etapeBimParcours(cout, 'fait', 'bbbb2222', 'aaaa1111');
  assert.equal(r.statut, 'a_faire'); assert.equal(r.aRefaire, true); assert.match(r.resume, /mettre à jour/);
  assert.equal(etapePlans([], 'fait').statut, 'a_faire');
  const p = etapePlans(livrablesDepuisListe('u/bim/c', [{ version: '20261129-201507-x', fichiers: [{ name: 'plans.pdf' }, { name: 'plans.dxf' }] }]), 'fait');
  assert.equal(p.statut, 'fait'); assert.match(p.resume, /PDF \+ DXF/);
});
