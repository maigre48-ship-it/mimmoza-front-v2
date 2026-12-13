// supabase/functions/_shared/mission-carte/recapitulatif.ts
// CONFIG-1 — Blocs du chat après l'exécution : progression réelle (statuts du port), résultats montrés, livrables
// livrés, récapitulatif des débits et remboursements (§ 1.7, § 5.6 points 5 à 7). Module pur.
import type { DevisMission } from '../billing/mission.ts';
import { eurDepuisJetons, type CodeModule } from '../billing/catalogue.ts';
import type { Bloc, EtapeTache, Livrable, StatutEtape, TypeLivrable } from '../conversation/blocs.ts';
import type { RapportExecution } from './execution.ts';

const ETAPE: Readonly<Record<string, StatutEtape>> = {
  devis: 'en_attente', en_attente: 'en_attente', en_cours: 'en_cours', attente_utilisateur: 'attente_utilisateur',
  livre: 'termine', echec: 'echec', rembourse: 'echec', retire: 'annule', annule: 'annule',
};
// MISSION-CARTE-2 : M17 / M18 prêts pour leurs exécutants (branches dossier-banque-1 / brochure-2), types déjà au contrat.
const TYPE_LIVRABLE: Partial<Record<CodeModule, TypeLivrable>> = { M05: 'etude_marche', M06: 'faisabilite', M13: 'bilan', M17: 'dossier_banque', M18: 'brochure' };
/**
 * MISSION-CARTE-3 : les documents M17 / M18 sont générés DANS LE NAVIGATEUR (boutons « Dossier banque » / « Brochure ») ;
 * leur carte porte le préfixe des documents du navigateur (= PREFIXE_DOCUMENT_NAVIGATEUR de copilot-chat/agent/
 * reponse-blocs.ts, égalité testée) : un clic renvoie aux boutons au lieu de chercher un fichier qui n'existe pas.
 */
export const PREFIXE_DOCUMENT_NAVIGATEUR_MISSION = 'document-navigateur:';
const DOCUMENTS_NAVIGATEUR: Partial<Record<CodeModule, true>> = { M17: true, M18: true };
const j = (n: number) => `${n} jetons (${String(eurDepuisJetons(n)).replace('.', ',')} € HT)`;

export function blocsDuRapport(devis: DevisMission, rapport: RapportExecution, o: { fictif: boolean; missionId: string }): Bloc[] {
  const prefixe = o.fictif ? '[SIMULATION — DONNÉES FICTIVES] ' : '';
  if (rapport.statut === 'refusee' || !rapport.bilan) {
    return [{ type: 'texte', markdown: `${prefixe}**Mission non lancée.** ${rapport.raison ?? ''} Aucun jeton n’est débité.`, resume: 'Mission non lancée, aucun débit.' }];
  }
  const b = rapport.bilan;
  const libelle = new Map(devis.lignes.map((l) => [l.code, l.libelle]));
  // Décision n° 52 : le client lit le libellé du module, sans son code (« M01 ») ; le devis garde les codes.
  const nom = (code: string) => libelle.get(code as CodeModule) || code;
  const etapes: EtapeTache[] = b.lignes.map((l) => ({
    id: `${o.missionId}-${l.code}`, libelle: nom(l.code).slice(0, 120), statut: ETAPE[l.statut] ?? 'en_attente',
    ...(l.raison ? { detail: l.raison.slice(0, 600) } : {}),
  }));
  const livres: Livrable[] = b.lignes.filter((l) => l.statut === 'livre').map((l) => ({
    id: DOCUMENTS_NAVIGATEUR[l.code] ? `${PREFIXE_DOCUMENT_NAVIGATEUR_MISSION}${TYPE_LIVRABLE[l.code]}:${o.missionId}` : `${o.missionId}-${l.code}`,
    ...(DOCUMENTS_NAVIGATEUR[l.code] ? { format: 'PDF / Word' } : {}),
    type: TYPE_LIVRABLE[l.code] ?? 'document', titre: `${libelle.get(l.code) ?? l.code}${o.fictif ? ' (FICTIF)' : ''}`.slice(0, 120),
    statut: 'pret', versionSource: null, ...(o.fictif ? { info: 'Données fictives — démonstration' } : {}),
  }));
  const debits = b.lignes.filter((l) => l.jetonsDebites > 0).map((l) => `- ${nom(l.code)} : ${j(l.jetonsDebites)} débités${l.statut === 'livre' ? '' : ` — ${l.raison ?? ''}`}`);
  const rembourses = b.lignes.filter((l) => l.jetonsRembourses > 0).map((l) => `- ${nom(l.code)} : ${j(l.jetonsRembourses)} remboursés — ${l.raison ?? ''}`);
  const recap = [
    `${prefixe}### Récapitulatif de la mission`,
    `Devis : ${j(devis.total_jetons)} réservés. Débité : ${j(b.totalDebite)}. Rendu à la clôture : ${j(b.rendu)}.`,
    o.fictif ? '_Simulation : aucun jeton n’a été réellement réservé ni débité sur votre compte._' : '',
    debits.length ? `**Débités (module par module, au livrable)**\n${debits.join('\n')}` : '',
    rembourses.length ? `**Remboursés**\n${rembourses.join('\n')}` : '',
    b.perteAbsorbee > 0 ? `Dépassement absorbé par Mimmoza : ${j(b.perteAbsorbee)} (jamais facturé).` : '',
    devis.regle_remboursement,
  ].filter(Boolean).join('\n\n');
  const resultats = rapport.emissions.flatMap((e) => e.blocs);
  // BANQUE-DECLENCHEMENT-1 (phase 2) : mission en attente d'une donnée de l'utilisateur — rien n'est clos ni rendu.
  if (rapport.statut === 'en_attente_saisie' && rapport.saisie) {
    const attendus = (rapport.enAttente ?? []).map((c) => nom(c));
    const attente = [
      `${prefixe}### Mission en attente de votre réponse`,
      `**${rapport.saisie.question}**`,
      rapport.saisie.explication,
      attendus.length ? `En attente (non démarrés, rien n’est débité) : ${attendus.join(', ')}. Ils reprendront dès votre réponse, dans cette conversation.` : '',
      `Débité à ce stade : ${j(b.totalDebite)} sur ${j(devis.total_jetons)} réservés. Le reste de la réservation reste bloqué jusqu’à la reprise ; sans réponse sous 72 heures, la mission est close et les modules non démarrés sont remboursés.`,
      debits.length ? `**Débités (module par module, au livrable)**\n${debits.join('\n')}` : '',
      rembourses.length ? `**Remboursés**\n${rembourses.join('\n')}` : '',
    ].filter(Boolean).join('\n\n');
    return [
      { type: 'progression_taches', titre: `${prefixe}Avancement de la mission`.slice(0, 120), origine: 'gestionnaire_taches', etapes: etapes.slice(0, 20) },
      ...resultats,
      ...(livres.length ? [{ type: 'grille_livrables' as const, titre: `${prefixe}Livrables`.slice(0, 120), livrables: livres.slice(0, 24) }] : []),
      { type: 'texte', markdown: attente, resume: `Mission en attente : ${rapport.saisie.question}`.slice(0, 300) },
      // Phase 3 : champ de saisie sur la carte (action « repondre_mission », lue par le serveur ; pas de projet requis).
      {
        type: 'action' as const,
        resume: 'Répondre à la question de la mission',
        actions: [{
          action: 'repondre_mission' as const, objet: { type: 'mission' as const, id: o.missionId }, libelle: 'Envoyer ma réponse',
          contexte: {
            champ: rapport.saisie.champ,
            saisie: rapport.saisie.champ === 'prix_vente_neuf_ht_m2' ? 'prix_ht_m2' : 'texte',
            question: rapport.saisie.question.slice(0, 500),
            // PARCOURS-MISSION-1 (PC-C) : exemple et libellé du champ de la carte pour la hauteur / les niveaux saisis.
            ...(rapport.saisie.champ === 'hauteur_ou_niveaux' ? { exemple: 'ex. 12 m ; 4 niveaux ; R+3', libelle_champ: 'Hauteur (m) ou nombre de niveaux' } : {}),
          },
        }],
      },
    ];
  }
  return [
    { type: 'progression_taches', titre: `${prefixe}Avancement de la mission`.slice(0, 120), origine: 'gestionnaire_taches', etapes: etapes.slice(0, 20) },
    ...resultats,
    ...(livres.length ? [{ type: 'grille_livrables' as const, titre: `${prefixe}Livrables`.slice(0, 120), livrables: livres.slice(0, 24) }] : []),
    { type: 'texte', markdown: recap, resume: `Mission close : ${b.totalDebite} jetons débités, ${b.totalRembourse} remboursés.` },
  ];
}
