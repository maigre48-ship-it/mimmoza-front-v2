// supabase/functions/copilot-chat/agent/integration7-documents.test.ts
// INTEGRATION-7 (DOSSIER-BANQUE-1 § 7) — livrables « Dossier banque » et « Brochure » dans la grille de livrables du chat
// (mode composants, COPILOT_REPONSE_BLOCS=actif) depuis un bilan COMPLET du moteur unique ; jamais payants ; consigne
// et action d'un composant renvoient aux boutons existants sous la réponse. Données SYNTHÉTIQUES.
// Node : node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --test <ce fichier>
/* eslint-disable @typescript-eslint/no-explicit-any -- lecture libre des blocs dans les assertions */
// deno-lint-ignore-file no-explicit-any
import * as na from 'node:assert/strict';
import { composantsDeSortie, ComposantsDuTour, CONSIGNE_BLOCS, consigneAction, documentsDepuisBilan, offreAuModele, PREFIXE_DOCUMENT_NAVIGATEUR } from './reponse-blocs.ts';
import { encoderAction, lireAction, validerBloc } from '../../_shared/conversation/blocs.ts';

const PROJET = '00000000-0000-4000-8000-00000000a5c1';
const bilan = (o: Record<string, unknown> = {}) => ({
  status: 'ok', source: 'moteur-bilan-unique',
  data: { kind: 'chat_bilan_vente_v1', mode: 'programme', titre: 'Bilan FICTIF', recettes_eur: 6_240_000, cout_total_eur: 5_300_000, resultat_eur: 940_000, ...o },
});

Deno.test('bilan complet (mode programme) → grille « Documents du projet » : dossier banque + brochure, prêts, sans prix', () => {
  const blocs = composantsDeSortie('calculer_bilan_financier', bilan());
  na.equal(blocs.length, 1);
  const g: any = blocs[0];
  na.equal(validerBloc(g).erreur, null, 'bloc validé par le contrat');
  na.equal(g.type, 'grille_livrables');
  na.deepEqual(g.livrables.map((l: any) => [l.type, l.titre, l.statut, l.format]), [['dossier_banque', 'Dossier banque', 'pret', 'PDF / Word'], ['brochure', 'Brochure', 'pret', 'PDF / Word']]);
  na.ok(g.livrables.every((l: any) => l.id.startsWith(PREFIXE_DOCUMENT_NAVIGATEUR)));
  na.doesNotMatch(JSON.stringify(g), /jeton|€|prix/i, 'aucun prix : ces livrables ne sont pas payants');
  const offre = offreAuModele(new ComposantsDuTour().ajouter('calculer_bilan_financier', blocs));
  na.match(offre, /<!-- bloc:B1 --> → grille_livrables : 2 livrable\(s\) réel\(s\) : Dossier banque, Brochure/);
});

Deno.test('pas de documents sans bilan complet : autre mode, erreur, chiffre manquant, autre outil', () => {
  na.equal(documentsDepuisBilan(bilan({ mode: 'declare' })), null);
  na.equal(documentsDepuisBilan({ ...bilan(), status: 'error' }), null);
  na.equal(documentsDepuisBilan(bilan({ resultat_eur: null })), null);
  na.equal(documentsDepuisBilan(bilan({ kind: 'autre' })), null);
  na.deepEqual(composantsDeSortie('get_parcel_summary', bilan()), []);
});

Deno.test('consigne : boutons existants, ne pas rédiger le document ; clic sur la carte : aucun outil, renvoi aux boutons', () => {
  na.match(CONSIGNE_BLOCS, /Dossier banque et brochure : ne rédige pas le document ; indique les boutons « Dossier banque » et « Brochure »/);
  na.match(CONSIGNE_BLOCS, /aucun jeton débité/);
  const msg = encoderAction({ action: 'ouvrir_livrable', projetId: PROJET, objet: { type: 'livrable', id: `${PREFIXE_DOCUMENT_NAVIGATEUR}brochure` } }, 'Ouvrir — Brochure');
  const lu = lireAction(msg);
  na.ok(lu.action, 'action valide au contrat');
  const c = consigneAction(lu.action!, { nom: 'Projet', verifie: true });
  na.match(c, /n’appelle aucun outil/);
  na.match(c, /boutons « Dossier banque » et « Brochure »/);
  // Un livrable ordinaire garde sa consigne d'avant.
  const autre = lireAction(encoderAction({ action: 'ouvrir_livrable', projetId: PROJET, objet: { type: 'livrable', id: 'core:plan-1' } }, 'Ouvrir'));
  na.match(consigneAction(autre.action!, { nom: 'Projet', verifie: true }), /Retrouve ce livrable avec projet_etat/);
});
