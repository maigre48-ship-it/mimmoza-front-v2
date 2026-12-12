// src/spaces/copilot/rendu/choixUniteFront.test.ts
// MULTI-PARCELLES-UI-2 — rendu (serveur React, sans réseau ni navigateur ni modèle) du configurateur de mission avec le
// bloc RÉEL de l'outil `mission_carte` quand l'unité est à cheval sur deux zones ou non contiguë (cadastre et zonage
// FICTIFS, commune 99101) : un choix explicite est exigé avant « Valider la mission ». Bloc sans `choixUnite` : rendu d'avant.
// Les états après clic (bouton réactivé une fois la réserve cochée, demande écrite dans la saisie) sont vérifiés dans un
// navigateur par le script des captures (jour-12-12/multi-parcelles-ui-2/_outils/shot-choix.mjs).
// Lancement : node --import ./scripts/crochets-tests.mjs --test src/spaces/copilot/rendu/choixUniteFront.test.ts
import { test } from 'node:test';
import * as na from 'node:assert/strict';
import * as module from 'node:module';
import { readFileSync } from 'node:fs';

const RACINE_SHARED = new URL('../../../../supabase/functions/_shared/', import.meta.url).href;
module.registerHooks({
  resolve: (s, c, next) => (s.startsWith('@shared/') ? next(`${RACINE_SHARED}${s.slice('@shared/'.length)}.ts`, c)
    : s.endsWith('.css') ? { url: 'data:text/javascript,', shortCircuit: true }
    : next(s, c)),
});
// @ts-expect-error -- adaptateur .mjs sans déclaration de types (effet de bord seulement : Deno.*, npm:/jsr:/https:).
await import('../../../../supabase/functions/copilot-chat/__outils__/deno-node.mjs');

const { createElement } = await import('react');
const { renderToStaticMarkup } = await import('react-dom/server');
const { validerMessageBlocs } = await import('../../../../supabase/functions/_shared/conversation/blocs.ts');
const { BaseFictive } = await import('../../../../supabase/functions/_shared/mission-carte/__outils__/baseFictive.ts');
const { cadastreFictif, idu } = await import('../../../../supabase/functions/_shared/mission-carte/__fixtures__/unite-fonciere-fictive.ts');
const { choixUniteValide, demandeDuGroupe } = await import('../../../../supabase/functions/_shared/mission-carte/unite-recap-lisible.ts');
const { executerOutilMissionCarte } = await import('../../../../supabase/functions/copilot-chat/agent/mission-carte.ts');
const { dependancesReelles } = await import('../../../../supabase/functions/copilot-chat/agent/mission-carte-reels.ts');
const { ConfigurateurMission } = await import('./composants/ConfigurateurMission.tsx');
const { ContexteRendu } = await import('./contexte.ts');

type Bloc = Record<string, unknown> & { type: string };
const T0 = Date.UTC(2026, 11, 12, 9, 0, 0);
const U = '00000000-0000-4000-8000-00000000eeef';
const texte = (html: string) => html.replace(/<[^>]+>/g, ' ').replace(/&#x27;/g, '\'').replace(/&quot;/g, '"').replace(/&amp;/g, '&').replace(/\s+/g, ' ');
const rendre = (b: Bloc, preRemplir?: (t: string) => void) => renderToStaticMarkup(createElement(ContexteRendu.Provider,
  { value: { envoyer: () => undefined, ...(preRemplir ? { preRemplir } : {}), resoudreMedia: async () => null } }, createElement(ConfigurateurMission as never, { bloc: b } as never)));

async function blocReel(adresse: string, zones: Record<string, string> = {}, multiParcelles = true): Promise<Bloc> {
  const db = new BaseFictive({ soldes: { [U]: 2000 }, maintenant: () => T0 });
  const executer = (nom: string, input: Record<string, unknown>) => Promise.resolve(nom === 'synthese_urbanisme' && input.lecture === 'zones_parcelles'
    ? { status: 'ok' as const, data: { kind: 'zones_parcelles_v1', date_consultation: '2026-12-12T09:00:00Z', zones: (input.parcelles_unite as string[]).map((i) => ({ idu: i, zone: zones[i] ?? 'UC', document: '99101_PLU_FICTIF', lu: true })) } }
    : { status: 'error' as const, message: `outil inattendu ${nom}` });
  const deps = { maintenant: () => T0, nouvelId: () => 'mc-front-mpu2', ...dependancesReelles({ userId: U, admin: () => db, executer, auth: { userId: U, authHeader: 'Bearer FICTIF' }, ctx: {}, services: { urbanisme: true, risques: true, dvf: true }, chercherCadastre: cadastreFictif(), multiParcelles, recapLisible: true }) };
  const s = await executerOutilMissionCarte({ operation: 'proposer', adresse }, {}, deps);
  const r = validerMessageBlocs(JSON.parse(JSON.stringify(s.data!.mimmoza_blocs)));
  na.ok(r.ok && !r.erreurs.length, JSON.stringify(r.erreurs));
  return r.message!.blocs.find((b) => b.type === 'configurateur_mission') as unknown as Bloc;
}
const TROIS = `${idu(1)}, ${idu(2)} et ${idu(3)}`;

test('une seule zone, un seul tenant (et interrupteur éteint) : aucun choix, rendu d’avant, bouton actif', async () => {
  const html = rendre(await blocReel(TROIS));
  na.doesNotMatch(html, /mzr-config__choix-unite|Votre choix avant de valider/);
  na.match(html, /<button type="button" class="mzr-bouton mzr-bouton--principal">Valider la mission<\/button>/, 'bouton actif');
  const eteint = await blocReel(TROIS, { [idu(2)]: 'N' }, false);
  na.equal('choixUnite' in eteint, false);
  na.equal(rendre(eteint), html, 'interrupteur éteint : même rendu qu’un bloc sans choix');
});

test('à cheval sur deux zones : choix obligatoire, « Valider la mission » inactif tant que rien n’est choisi', async () => {
  const b = await blocReel(TROIS, { [idu(2)]: 'N' });
  const html = rendre(b, () => undefined);
  const t = texte(html);
  na.match(t, /Votre choix avant de valider \(obligatoire\)/);
  na.match(t, /Vos parcelles sont dans des zones différentes du PLU : l’urbanisme, le programme et le bilan ne peuvent pas être calculés sur l’ensemble\. Rien n’est réservé ni débité avant votre validation\./);
  na.match(t, /Traiter séparément : une demande de devis par groupe de parcelles/);
  na.match(t, /Continuer sur la parcelle de référence ZY 1 \(zone UC\)/);
  na.match(t, /Faites ce choix pour pouvoir valider la mission\./);
  na.equal((html.match(/type="radio"/g) ?? []).length, 2);
  na.doesNotMatch(html, /type="radio"[^>]*checked/, 'aucune voie pré-choisie');
  na.doesNotMatch(t, /Je comprends que/, 'la réserve n’apparaît qu’après le choix « continuer »');
  na.match(html, /<button type="button" class="mzr-bouton mzr-bouton--principal" disabled="">\s*Valider la mission/);
  na.doesNotMatch(t, /\bconforme\b/i);
});

test('parcelles non contiguës : même choix, groupes par terrain', async () => {
  const b = await blocReel(`${idu(1)}, ${idu(2)} et ${idu(4)}`);
  const t = texte(rendre(b, () => undefined));
  na.match(t, /Vos parcelles ne se touchent pas toutes : /);
  na.match(t, /Continuer sur la parcelle de référence ZY 1 \(zone UC\)/);
  na.deepEqual((b.choixUnite as { groupes: { libelle: string }[] }).groupes.map((g) => g.libelle), ['Terrain 1', 'Terrain 2']);
});

test('règle du bouton (pure) : seul « continuer » + réserve cochée valide ; « traiter séparément » ne valide jamais ce devis', async () => {
  const c = (await blocReel(TROIS, { [idu(2)]: 'N' })).choixUnite as never;
  na.equal(choixUniteValide(undefined, null, false), true);
  na.equal(choixUniteValide(c, null, false), false);
  na.equal(choixUniteValide(c, null, true), false);
  na.equal(choixUniteValide(c, 'separer', true), false);
  na.equal(choixUniteValide(c, 'continuer', false), false);
  na.equal(choixUniteValide(c, 'continuer', true), true);
  const sansGroupe = { motif: 'contours_non_raccordables', reference: { idu: idu(1), nom: 'ZY 1' }, groupes: [] } as never;
  na.equal(choixUniteValide(sansGroupe, null, false), false);
  na.equal(choixUniteValide(sansGroupe, null, true), true, 'rien à séparer : seule la réserve est demandée');
  const t = texte(rendre({ ...(await blocReel(TROIS)), choixUnite: sansGroupe }));
  na.doesNotMatch(t, /Traiter séparément/);
  na.match(t, /Je comprends que l’urbanisme, le programme et le bilan ne porteront que sur la parcelle ZY 1 ; les autres parcelles ne sont pas comptées\. Résultat à valider par un professionnel\./);
  na.match(demandeDuGroupe([idu(2)]), /sur la parcelle 99101000ZY0002\. Affiche le devis\./);
});

test('branchement : la règle entre dans `peutValider` ; la validation envoyée ne change pas ; la saisie du chat est pré-remplie sans envoi', () => {
  const src = readFileSync(new URL('./composants/ConfigurateurMission.tsx', import.meta.url), 'utf8');
  na.match(src, /const choixOk = choixUniteValide\(choixU, voieUnite, reserveAcceptee\);/);
  na.match(src, /&& \(!versionRequise \|\| versionChoisie !== null\) && vuesOk && choixOk;/);
  na.match(src, /ctx\.preRemplir\(demandeDuGroupe\(choixU\.groupes\[i\]\.parcelles\.map\(\(p\) => p\.idu\)\)\);/);
  const envoi = src.slice(src.indexOf('const confirmer = () => {'), src.indexOf('setPhase(\'envoyee\');'));
  na.doesNotMatch(envoi, /choixU|voieUnite|reserveAcceptee/, 'le message de validation (donc le devis et la facturation) est inchangé');
  const message = readFileSync(new URL('../components/CopilotMessage.tsx', import.meta.url), 'utf8');
  na.match(message, /<RenduRiche rendus=\{rendus\.rendus\} envoyer=\{onSend\} preRemplir=\{preRemplir\} \/>/);
  na.match(message, /onRemplirSaisie\(\(\) => texte\)/);
});
