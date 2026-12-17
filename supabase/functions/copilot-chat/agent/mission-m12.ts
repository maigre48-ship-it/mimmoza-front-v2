// supabase/functions/copilot-chat/agent/mission-m12.ts
// =============================================================================
// MISSION-EXECUTANTS-1 — exécutants de M12a « Chiffrage par corps d'état » et de M12b « DPGF » dans la mission à la carte.
// -----------------------------------------------------------------------------
// INTERRUPTEUR : COPILOT_MISSION_M12=actif (ÉTEINT par défaut : exécutants non branchés, rien ne change).
// Aucun nouveau calcul : les deux modules lisent le chiffrage du travail `dossier-projet` de M07
// (_shared/mission-file/livrablesMoteur.ts ; grille de prix du Studio, total HT HORS aléas, aléas dits à part).
//   M12a : montants par lot (corps d'état), SANS fichier. Ce sont les totaux par lot de la DPGF du moteur — pas un
//          second chiffrage « au ratio par lot ».
//   M12b : les mêmes montants par lot + le classeur de la DPGF (XLSX) déposé par le moteur.
// Pannes AVANT tout affichage (→ module remboursé) : chiffrage absent, détail par lot absent, Σ lots ≠ total HT (à 1 €),
// et pour M12b classeur XLSX absent. Estimation, jamais un prix d'entreprise : à valider par un économiste.
// =============================================================================

import { MENTION_PROFESSIONNEL } from '../../_shared/billing/catalogue.ts';
import type { Bloc, DocumentProjet } from '../../_shared/conversation/blocs.ts';
import { PanneModule, type Executeur, type ResultatModule } from '../../_shared/mission-carte/execution.ts';
import { SEAU_LIVRABLES, artefactFichier, eurHT, livrablesMoteurDeM07, taille, totauxParLot, type LivrablesMoteur } from '../../_shared/mission-file/livrablesMoteur.ts';

import { coutDepuisChiffrage, effetSurBilanM13 } from './mission-m13-chiffrage.ts';

export { INTERRUPTEUR_MISSION_M12 } from '../../_shared/mission-file/livrablesMoteur.ts';

type Chiffrage = NonNullable<LivrablesMoteur['chiffrage']>;

function chiffrageDe(l: LivrablesMoteur, code: 'M12a' | 'M12b'): Chiffrage {
  if (!l.chiffrage) throw new PanneModule(`${code} : le service moteur n’a transmis aucun chiffrage pour cette maquette`);
  const t = totauxParLot(l.chiffrage);
  if (!t.ok) throw new PanneModule(`${code} : chiffrage du moteur inutilisable — ${t.raison}`.slice(0, 400));
  return l.chiffrage;
}

/** Tableau des montants par lot (total HT hors aléas, aléas à part, postes non chiffrés dits). Pur. */
export function tableauCorpsEtat(ch: Chiffrage): string {
  const lots = ch.corps_etat.filter((x) => x.montant_ht !== 0);
  const pct = (v: number) => `${(Math.round((v / ch.total_ht) * 1000) / 10).toFixed(1).replace('.', ',')} %`;
  return [
    '| Lot | Corps d’état | Montant | Part |\n|---|---|---|---|',
    ...lots.map((x) => `| ${x.lot} | ${x.libelle.replace(/\|/g, '/')} | ${eurHT(x.montant_ht)} | ${pct(x.montant_ht)} |`),
    `| | **Total travaux (hors aléas)** | **${eurHT(ch.total_ht)}** | 100,0 % |`,
    ch.aleas_ht !== null ? `| | Aléas (comptés à part) | ${eurHT(ch.aleas_ht)} | |` : '',
    ch.non_chiffres.length ? `\n**Non chiffré par le moteur**\n${ch.non_chiffres.map((x) => `- ${x}`).join('\n')}` : '',
    `\nNiveau du chiffrage : ${ch.niveau}${ch.precision ? ` ; précision annoncée par le moteur : ${ch.precision}` : ' ; précision non transmise par le moteur'}.`,
  ].filter(Boolean).join('\n');
}

const MENTION = `Estimation tirée de la grille de prix Mimmoza appliquée aux quantités de la maquette : ce n’est ni un devis d’entreprise ni un prix de marché consulté. _${MENTION_PROFESSIONNEL}_`;
const donnees = (l: LivrablesMoteur, ch: Chiffrage) => ({ travail_id: l.travail_id, niveau: ch.niveau, total_ht: ch.total_ht, aleas_ht: ch.aleas_ht, precision: ch.precision, corps_etat: ch.corps_etat });

/** Exécutant de M12a (pur : lit le résultat livré de M07). */
export const executeurM12a: Executeur = async (c) => {
  const l = livrablesMoteurDeM07(c, 'M12a');
  const ch = chiffrageDe(l, 'M12a');
  const md = [
    '### Chiffrage par corps d’état',
    `Montants par lot lus dans le chiffrage du service moteur pour la maquette produite par M07 (travail ${l.travail_id.slice(0, 8)}) : ce sont les totaux par lot de sa DPGF, sans le détail par ouvrage (module DPGF, M12b).`,
    `\n${tableauCorpsEtat(ch)}`,
    `\n${MENTION}`,
  ].join('\n');
  const blocs: Bloc[] = [{ type: 'texte', markdown: md.slice(0, 12_000), resume: `Chiffrage par corps d’état : ${eurHT(ch.total_ht)} hors aléas, ${ch.corps_etat.length} lots (service moteur).` }];
  return { blocs, artefacts: [`moteur:${l.travail_id}#chiffrage.parLot`], donnees: { chiffrage: donnees(l, ch) } } satisfies ResultatModule;
};

/** Exécutant de M12b (pur : lit le résultat livré de M07). */
export const executeurM12b: Executeur = async (c) => {
  const l = livrablesMoteurDeM07(c, 'M12b');
  const ch = chiffrageDe(l, 'M12b');
  const xlsx = l.dpgf?.fichiers ?? [];
  if (!xlsx.length) throw new PanneModule('M12b : le service moteur n’a déposé aucun classeur de DPGF (XLSX) pour cette maquette');
  const documents: DocumentProjet[] = xlsx.map((f, n) => ({
    id: `moteur:${l.travail_id}:xlsx:${n + 1}`, titre: `DPGF (classeur) — ${f.nom}`.slice(0, 120), format: 'XLSX', statut: 'pret',
    media: { seau: SEAU_LIVRABLES, chemin: f.chemin }, tailleOctets: f.octets, versionSource: l.version_id,
  }));
  const md = [
    '### DPGF (décomposition du prix global et forfaitaire)',
    `DPGF produite par le service moteur à partir de la maquette de M07 (travail ${l.travail_id.slice(0, 8)}). Le détail par ouvrage (quantités, prix unitaires) est dans le classeur ; récapitulatif par lot :`,
    `\n${tableauCorpsEtat(ch)}`,
    `\n**Classeur** : ${xlsx.map((f) => `${f.nom} (${taille(f.octets)})`).join(', ')}.`,
    `\n${MENTION}`,
  ].join('\n');
  const blocs: Bloc[] = [
    { type: 'texte', markdown: md.slice(0, 12_000), resume: `DPGF du service moteur : ${eurHT(ch.total_ht)} hors aléas, ${ch.corps_etat.length} lots, classeur XLSX.` },
    { type: 'liste_documents', titre: 'DPGF — fichier', documents },
  ];
  return {
    blocs, artefacts: xlsx.map(artefactFichier),
    donnees: { dpgf: { ...donnees(l, ch), fichiers: xlsx.map((f) => ({ format: 'XLSX', chemin: f.chemin, octets: f.octets })) } },
  } satisfies ResultatModule;
};

// CHIFFRAGE-1 (interrupteur COPILOT_MISSION_M13_CHIFFRAGE, éteint par défaut : ces enveloppes ne sont jamais construites).
// M13 est d'ordinaire livré AVANT le chiffrage (la maquette du moteur est longue) : à sa livraison, M12a (sinon M12b, si
// M12a ne l'a pas déjà fait) ajoute le bilan recalculé avec le chiffrage à la place du ratio, à côté de celui de M13,
// avec l'écart. Aucune panne nouvelle : sans M13 livré, ou si le rapprochement est refusé, le module est livré tel quel
// (avec la raison dite). Le bilan de M13 n'est jamais remplacé.
export const avecEffetBilan = (ex: Executeur, code: 'M12a' | 'M12b'): Executeur => async (c) => {
  const res = await ex(c);
  const k = coutDepuisChiffrage(new Map([...c.livres, [code, res]]));
  if (!k || k.code !== code) return res;
  const idu = (c.livres.get('M01')?.donnees as { idu?: unknown } | undefined)?.idu;
  const e = effetSurBilanM13(c.livres, k, typeof idu === 'string' && idu ? idu.slice(0, 20) : 'mission');
  return e ? { ...res, blocs: [...res.blocs, ...e.blocs], donnees: { ...res.donnees, ...e.donnees } } : res;
};
export const executeursM12AvecBilan = (): { M12a: Executeur; M12b: Executeur } => ({ M12a: avecEffetBilan(executeurM12a, 'M12a'), M12b: avecEffetBilan(executeurM12b, 'M12b') });
