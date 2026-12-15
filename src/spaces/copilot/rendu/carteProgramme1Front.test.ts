// src/spaces/copilot/rendu/carteProgramme1Front.test.ts
// CARTE-PROGRAMME-1 — champs « Nombre de logements souhaité (facultatif) » et « Marge cible (% du CA HT, facultatif) » de
// la confirmation du configurateur, PRÉREMPLIS avec les valeurs citées dans la conversation (bloc `programmeSouhaite`
// envoyé par le serveur, interrupteur COPILOT_CARTE_PROGRAMME). Rendu serveur React, sans réseau ni navigateur. La
// confirmation n'apparaissant qu'après un clic, les champs sont rendus seuls (composants exportés) ; le rendu du
// configurateur SANS `programmeSouhaite` reste celui d'avant.
// Lancement : node --import ./scripts/crochets-tests.mjs --test src/spaces/copilot/rendu/carteProgramme1Front.test.ts
import { test } from 'node:test';
import * as na from 'node:assert/strict';
import * as module from 'node:module';

const RACINE_SHARED = new URL('../../../../supabase/functions/_shared/', import.meta.url).href;
module.registerHooks({
  resolve: (s, c, next) => (s.startsWith('@shared/') ? next(`${RACINE_SHARED}${s.slice('@shared/'.length)}.ts`, c)
    : s.endsWith('.css') ? { url: 'data:text/javascript,', shortCircuit: true }
    : next(s, c)),
});

const { createElement } = await import('react');
const { renderToStaticMarkup } = await import('react-dom/server');
const { validerMessageBlocs } = await import('../../../../supabase/functions/_shared/conversation/blocs.ts');
const { blocConfigurateur, devisDeSelection, lireValidation, logementsSouhaitesNet, margeCibleNet, messageValidation, selectionDuPack } = await import('../../../../supabase/functions/_shared/mission-carte/configurateur.ts');
const { ChampLogementsSouhaites, ChampMargeCible, ConfigurateurMission } = await import('./composants/ConfigurateurMission.tsx');
const { ContexteRendu } = await import('./contexte.ts');

const texte = (html: string) => html.replace(/<[^>]+>/g, ' ').replace(/&#x27;/g, '\'').replace(/&quot;/g, '"').replace(/&amp;/g, '&').replace(/\s+/g, ' ');
const rendre = (b: unknown) => renderToStaticMarkup(createElement(ContexteRendu.Provider,
  { value: { envoyer: () => undefined, resoudreMedia: async () => null } }, createElement(ConfigurateurMission as never, { bloc: b } as never)));
const base = blocConfigurateur({ missionId: 'mc-cp1-front', titre: 'Votre dossier pour Ascain, parcelles AI0001 et AI0002', adresse: 'Ascain, parcelles AI0001 et AI0002', selection: selectionDuPack('faisabilite') });
const vide = { valeur: null, origine: null };
const PS = { logements: { valeur: 12, origine: 'message' }, surfaceMoyenneM2: vide, margeCiblePct: { valeur: 10, origine: 'outil' } };

test('bloc avec `programmeSouhaite` : accepté par le validateur des blocs ; valeurs mal formées refusées', () => {
  for (const ps of [PS, { logements: vide, surfaceMoyenneM2: vide, margeCiblePct: vide }, { ...PS, surfaceMoyenneM2: { valeur: 62.5, origine: 'message' } }]) {
    const r = validerMessageBlocs({ version: 1, blocs: [{ ...base, programmeSouhaite: ps }] });
    na.ok(r.ok && !r.erreurs.length, JSON.stringify(r.erreurs));
  }
  for (const ps of [{ ...PS, logements: { valeur: 0, origine: 'message' } }, { ...PS, logements: { valeur: 12.5, origine: 'message' } }, { ...PS, margeCiblePct: { valeur: 10, origine: null } },
    { ...PS, margeCiblePct: { valeur: 90, origine: 'outil' } }, { ...PS, x: 1 }, { logements: PS.logements, margeCiblePct: PS.margeCiblePct }]) {
    const r = validerMessageBlocs({ version: 1, blocs: [{ ...base, programmeSouhaite: ps }] });
    na.ok(r.erreurs.length > 0, JSON.stringify(ps));
  }
});

test('champs de la confirmation : libellés, valeurs préremplies « 12 » et « 10 », origine et règle dites ; saisie invalide signalée', () => {
  const lg = renderToStaticMarkup(createElement(ChampLogementsSouhaites, { id: 'x', valeur: '12', origine: 'message', surfaceMoyenneM2: null, invalide: false, onChange: () => undefined }));
  na.match(lg, /value="12"/);
  na.match(texte(lg), /Nombre de logements souhaité \(facultatif\) :/);
  na.match(texte(lg), /prérempli d’après votre message ; surface moyenne 62 m² habitables \(valeur par défaut\)\. Le programme \(M06\) retient ce nombre s’il tient dans l’enveloppe constructible, sinon il le dit et propose le plafond/);
  const lg70 = texte(renderToStaticMarkup(createElement(ChampLogementsSouhaites, { id: 'x', valeur: '12', origine: 'message', surfaceMoyenneM2: 70, invalide: false, onChange: () => undefined })));
  na.match(lg70, /surface moyenne 70 m² habitables \(d’après la conversation\)/);
  const mc = renderToStaticMarkup(createElement(ChampMargeCible, { id: 'x', valeur: '10', origine: 'outil', invalide: false, onChange: () => undefined }));
  na.match(mc, /value="10"/);
  na.match(texte(mc), /Marge cible \(% du CA HT, facultatif\) :/);
  na.match(texte(mc), /prérempli d’après la conversation ; le bilan calcule la charge foncière admissible avec cette marge\. Vide : 18 % du CA HT, valeur par défaut du moteur de bilan/);
  const mcVide = texte(renderToStaticMarkup(createElement(ChampMargeCible, { id: 'x', valeur: '', origine: null, invalide: false, onChange: () => undefined })));
  na.doesNotMatch(mcVide, /prérempli/);
  const faux = renderToStaticMarkup(createElement(ChampLogementsSouhaites, { id: 'x', valeur: '0', origine: null, surfaceMoyenneM2: null, invalide: true, onChange: () => undefined }));
  na.match(faux, /role="alert"/);
  na.match(texte(faux), /Nombre entier de 1 à 999, ou laissez vide/);
  na.match(texte(renderToStaticMarkup(createElement(ChampMargeCible, { id: 'x', valeur: '90', origine: null, invalide: true, onChange: () => undefined }))), /Marge entre 0,5 et 60 % du CA HT, ou laissez vide/);
});

test('validation : logements, surface moyenne et marge partent avec la validation et reviennent au serveur ; champs vidés → message d’avant', () => {
  const d = devisDeSelection(base.selection, { maintenant: Date.UTC(2026, 11, 15) });
  const v = { missionId: base.missionId, selection: d.lignes.map((l) => l.code), totalJetons: d.total_jetons, versionGrille: d.version_grille, empreinteCatalogue: d.empreinte_catalogue, adresse: base.adresse! };
  const avec = messageValidation({ ...v, logementsSouhaites: logementsSouhaitesNet('12'), surfaceMoyenneM2: 70, margeCiblePct: margeCibleNet('10') }, 'p1');
  na.match(avec, /Nombre de logements souhaité : 12 \(surface moyenne 70 m² SHAB\)\. Marge cible : 10 % du CA HT\./);
  const lu = lireValidation(avec)!;
  na.deepEqual([lu.logementsSouhaites, lu.surfaceMoyenneM2, lu.margeCiblePct], [12, 70, 10]);
  const sans = messageValidation(v, 'p1');
  na.equal(messageValidation({ ...v, logementsSouhaites: logementsSouhaitesNet(''), margeCiblePct: margeCibleNet('') }, 'p1'), sans, 'champs vidés : message identique à avant');
  na.equal(messageValidation({ ...v, surfaceMoyenneM2: 70 }, 'p1'), sans, 'surface seule (sans nombre de logements) : rien de transmis');
  na.doesNotMatch(sans, /logements_souhaites|marge_cible_pct|surface_moyenne_m2/);
  na.equal(lireValidation(sans)!.logementsSouhaites, undefined);
});

test('configurateur : rendu identique avec ou sans `programmeSouhaite` tant que la confirmation n’est pas ouverte', () => {
  na.equal(rendre({ ...base, programmeSouhaite: PS }), rendre(base));
  na.doesNotMatch(texte(rendre(base)), /Nombre de logements souhaité|Marge cible/);
});
