// supabase/functions/copilot-chat/agent/urbanisme.test.ts
// URBA-1 — outil synthese_urbanisme : interrupteur, pertinence, exécution avec sources INJECTÉES (FICTIVES, aucun réseau,
// aucun modèle), bloc « contraintes réglementaires » construit par le code.
import * as na from 'node:assert/strict';
import { executerSyntheseUrbanisme, OUTIL_URBANISME, OUTIL_URBANISME_DEF, outilsUrbanisme, urbanismeActif, urbanismePertinent, type SourcesUrbanisme } from './urbanisme.ts';
import { composantsDeSortie, contraintesDepuisSynthese } from './reponse-blocs.ts';
import { FICTIF, pagesAscainUC, rectangle, texteMarque } from '../../_shared/urbanisme/fixtures/jeux.ts';
// Calcul fait par plu-reglement-v1 (action « synthese ») en production : mêmes modules purs, appelés directement ici.
import { construireSynthese } from '../../_shared/urbanisme/synthese.ts';
import { blocContraintes } from '../../_shared/urbanisme/bloc.ts';

const allume = (k: string) => (k === 'COPILOT_SYNTHESE_URBANISME' ? 'actif' : undefined);
const eteint = () => undefined;
const MAINTENANT = new Date('2026-12-02T08:00:00.000Z');

function sources(p: Partial<SourcesUrbanisme> = {}): SourcesUrbanisme {
  return {
    point: () => Promise.resolve({ lat: 43.35, lon: -1.62, idu: '64065000AB0001' }),
    zonage: () => Promise.resolve(FICTIF.zonage('UC', '64065_PLU_20170712')),
    prescriptions: () => Promise.resolve(FICTIF.prescriptions([])),
    reglement: () => Promise.resolve(FICTIF.reglementLu(texteMarque(pagesAscainUC()), { zone: 'UC', idurba: '64065_PLU_20170712', du_type: 'PLU', date: '2017-07-12', url: 'https://www.geoportail-urbanisme.gouv.fr/api/document/fictif/files/r.pdf' })),
    servitudes: () => Promise.resolve(FICTIF.servitudes([])),
    risques: () => Promise.resolve(FICTIF.risques({ argiles: { niveau_alea: 'Faible' } })),
    ppr: () => Promise.resolve(FICTIF.ppr([])),
    monuments: () => Promise.resolve(FICTIF.monuments(false, null)),
    parcelle: () => Promise.resolve({ surface_m2: 1200, geometrie: rectangle(43.35, -1.62, 40, 30) }),
    synthetiser: (e) => { const synthese = construireSynthese(e); return Promise.resolve({ synthese, bloc: blocContraintes(synthese) }); },
    ...p,
  };
}

Deno.test('interrupteur : seule la valeur exacte « actif » allume ; éteint, aucun outil et jamais pertinent', () => {
  na.equal(urbanismeActif(eteint), false);
  na.equal(urbanismeActif((k) => (k === 'COPILOT_SYNTHESE_URBANISME' ? 'oui' : undefined)), false);
  na.deepEqual(outilsUrbanisme(eteint), []);
  na.equal(urbanismePertinent(['Quelle est la hauteur max au PLU ?'], eteint), false);
  na.deepEqual(outilsUrbanisme(allume).map((o) => o.name), [OUTIL_URBANISME]);
  na.equal(urbanismePertinent(['Fais-moi la synthèse d’urbanisme de la parcelle'], allume), true);
  na.equal(urbanismePertinent(['Quel temps fait-il ?'], allume), false);
  na.deepEqual(OUTIL_URBANISME_DEF.available_in_modes, ['advanced', 'report']);
  na.match(OUTIL_URBANISME_DEF.description, /ne dis JAMAIS qu'un projet ou un terrain est « conforme »/);
});

Deno.test('exécution : synthèse urba-1 avec date de consultation injectée, consignes, statut jamais « conforme »', async () => {
  const r = await executerSyntheseUrbanisme({}, sources(), MAINTENANT);
  na.equal(r.status, 'ok');
  const d = r.data!;
  na.equal(d.version, 'urba-2'); na.equal(d.date_consultation, '2026-12-02T08:00:00.000Z');
  na.ok(['indicatif', 'a_verifier_professionnel', 'insuffisant'].includes(String(d.statut_global)));
  na.match(String(d.consignes), /jamais « conforme »/);
});

Deno.test('parcelle non localisée → not_found, aucune règle avancée ; source en panne → « non vérifié », jamais une erreur globale', async () => {
  const nf = await executerSyntheseUrbanisme({}, sources({ point: () => Promise.resolve({ echec: 'Parcelle non localisée (FICTIF).' }) }), MAINTENANT);
  na.equal(nf.status, 'not_found'); na.match(nf.message!, /n'avance aucune règle/);
  const panne = await executerSyntheseUrbanisme({}, sources({ risques: () => Promise.reject(new Error('Géorisques injoignable (FICTIF)')), reglement: () => Promise.reject(new Error('GPU injoignable (FICTIF)')) }), MAINTENANT);
  na.equal(panne.status, 'ok');
  const risques = panne.data!.risques as Array<{ sujet: string; statut: string }>;
  na.equal(risques.find((x) => x.sujet === 'radon')!.statut, 'non_verifie');
  na.equal(panne.data!.statut_global, 'insuffisant');                  // règlement non lu
  const calcul = await executerSyntheseUrbanisme({}, sources({ synthetiser: () => Promise.resolve({ erreur: 'plu-reglement-v1 injoignable (FICTIF)' }) }), MAINTENANT);
  na.equal(calcul.status, 'error'); na.match(calcul.message!, /N'avance aucune règle/);
});

Deno.test('zone_code de l’utilisateur (sous-secteur) : prise en compte pour choisir la valeur (Ascain UCa → 9 m)', async () => {
  const r = await executerSyntheseUrbanisme({ zone_code: 'UCa' }, sources(), MAINTENANT);
  const h = (r.data!.regles as Array<{ cle: string; valeur: number | null }>).find((x) => x.cle === 'hauteur_max_m')!;
  na.equal(h.valeur, 9);
});

Deno.test('bloc « contraintes réglementaires » construit par le code et validé ; rien pour une autre sortie', async () => {
  const r = await executerSyntheseUrbanisme({}, sources(), MAINTENANT);
  const b = contraintesDepuisSynthese(r);
  na.ok(b && b.type === 'contraintes_reglementaires');
  const blocs = composantsDeSortie('synthese_urbanisme', r);
  na.equal(blocs.length, 1);
  na.equal(contraintesDepuisSynthese({ status: 'ok', data: { version: 'autre' } }), null);
  // Bloc reçu altéré (lien arbitraire) : refusé par le contrat, jamais affiché.
  const altere = JSON.parse(JSON.stringify(r)); altere.data.bloc_affichage.lienCarte = 'https://exemple.invalid/carte';
  na.equal(contraintesDepuisSynthese(altere), null);
  na.equal(composantsDeSortie('get_parcel_plu', r).length, 0);
});
