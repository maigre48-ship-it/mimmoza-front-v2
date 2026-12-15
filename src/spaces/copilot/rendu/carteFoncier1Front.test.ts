// src/spaces/copilot/rendu/carteFoncier1Front.test.ts
// CARTE-FONCIER-1 — champ « Prix d'acquisition du foncier (€ HT, facultatif) » de la confirmation du configurateur,
// PRÉREMPLI avec le prix cité dans la conversation (bloc `prixFoncier` envoyé par le serveur, interrupteur
// COPILOT_CARTE_PRIX_FONCIER). Rendu serveur React, sans réseau ni navigateur. La confirmation n'apparaissant qu'après un
// clic, le champ est rendu seul (composant exporté) ; le rendu du configurateur SANS `prixFoncier` reste celui d'avant.
// Lancement : node --import ./scripts/crochets-tests.mjs --test src/spaces/copilot/rendu/carteFoncier1Front.test.ts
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
const { blocConfigurateur, devisDeSelection, eurosGroupes, lireValidation, messageValidation, prixFoncierNet, selectionDuPack } = await import('../../../../supabase/functions/_shared/mission-carte/configurateur.ts');
const { ChampPrixFoncier, ConfigurateurMission } = await import('./composants/ConfigurateurMission.tsx');
const { ContexteRendu } = await import('./contexte.ts');

const texte = (html: string) => html.replace(/<[^>]+>/g, ' ').replace(/&#x27;/g, '\'').replace(/&quot;/g, '"').replace(/&amp;/g, '&').replace(/\s+/g, ' ');
const rendre = (b: unknown) => renderToStaticMarkup(createElement(ContexteRendu.Provider,
  { value: { envoyer: () => undefined, resoudreMedia: async () => null } }, createElement(ConfigurateurMission as never, { bloc: b } as never)));
const base = blocConfigurateur({ missionId: 'mc-cf1-front', titre: 'Votre dossier pour Ascain, parcelles AI0001 et AI0002', adresse: 'Ascain, parcelles AI0001 et AI0002', selection: selectionDuPack('faisabilite') });

test('bloc avec `prixFoncier` : accepté par le validateur des blocs ; valeurs mal formées refusées', () => {
  for (const pf of [{ valeurEur: 100000, origine: 'message' }, { valeurEur: null, origine: null }, { valeurEur: 250000, origine: 'validation' }]) {
    const r = validerMessageBlocs({ version: 1, blocs: [{ ...base, prixFoncier: pf }] });
    na.ok(r.ok && !r.erreurs.length, JSON.stringify(r.erreurs));
  }
  for (const pf of [{ valeurEur: 12, origine: 'message' }, { valeurEur: 100000, origine: null }, { valeurEur: 100000, origine: 'devine' }, { valeurEur: 100000, origine: 'message', x: 1 }]) {
    const r = validerMessageBlocs({ version: 1, blocs: [{ ...base, prixFoncier: pf }] });
    na.ok(r.erreurs.length > 0, JSON.stringify(pf));
  }
});

test('champ de la confirmation : libellé, valeur préremplie « 100 000 », origine dite ; montant invalide signalé', () => {
  const t = texte(renderToStaticMarkup(createElement(ChampPrixFoncier, { id: 'x', valeur: eurosGroupes(100000), origine: 'message', invalide: false, onChange: () => undefined })));
  na.match(t, /Prix d’acquisition du foncier \(€ HT, facultatif\) :/);
  na.match(renderToStaticMarkup(createElement(ChampPrixFoncier, { id: 'x', valeur: '100 000', origine: 'message', invalide: false, onChange: () => undefined })), /value="100 000"/);
  na.match(t, /prérempli d’après votre message ; le bilan le prend comme foncier et le compare à la charge foncière admissible/);
  const vide = texte(renderToStaticMarkup(createElement(ChampPrixFoncier, { id: 'x', valeur: '', origine: null, invalide: false, onChange: () => undefined })));
  na.doesNotMatch(vide, /prérempli/);
  na.match(vide, /Vide : le bilan calcule seulement la charge foncière admissible/);
  const faux = renderToStaticMarkup(createElement(ChampPrixFoncier, { id: 'x', valeur: '12', origine: null, invalide: true, onChange: () => undefined }));
  na.match(faux, /role="alert"/);
  na.match(texte(faux), /Montant entre 1 000 € et 1 000 000 000 € HT, ou laissez vide/);
});

test('validation : le prix (prérempli puis confirmé) part avec la validation et revient au serveur ; absent → message d’avant', () => {
  const d = devisDeSelection(base.selection, { maintenant: Date.UTC(2026, 11, 15) });
  const v = { missionId: base.missionId, selection: d.lignes.map((l) => l.code), totalJetons: d.total_jetons, versionGrille: d.version_grille, empreinteCatalogue: d.empreinte_catalogue, adresse: base.adresse! };
  const avec = messageValidation({ ...v, prixAcquisitionEur: prixFoncierNet('100 000') }, 'p1');
  na.match(avec, /Prix d’acquisition du foncier : 100 000 € HT\./);
  na.equal(lireValidation(avec)!.prixAcquisitionEur, 100000);
  const sans = messageValidation(v, 'p1');
  na.equal(messageValidation({ ...v, prixAcquisitionEur: prixFoncierNet('') }, 'p1'), sans, 'champ vidé : message identique à avant');
  na.doesNotMatch(sans, /prix_acquisition_eur|Prix d’acquisition/);
  na.equal(lireValidation(sans)!.prixAcquisitionEur, undefined);
});

test('configurateur : rendu identique avec ou sans `prixFoncier` tant que la confirmation n’est pas ouverte', () => {
  na.equal(rendre({ ...base, prixFoncier: { valeurEur: 100000, origine: 'message' } }), rendre(base));
  na.doesNotMatch(texte(rendre(base)), /Prix d’acquisition du foncier/);
});
