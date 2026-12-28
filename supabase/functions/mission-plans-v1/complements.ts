// supabase/functions/mission-plans-v1/complements.ts — M10-M19-PERMIS-1 (18/12/2026)
// =============================================================================
// Livrables COMPLÉMENTAIRES des plans de principe (M08), servis par la même fonction réservée au serveur :
//   · « pmr »    → M10 « Contrôle PMR » : contrôle indicatif de la maquette redessinée (_shared/plans/pmr/controlePmr.ts)
//                  + un PDF du tableau des points ;
//   · « permis » → M19 « Pièces préparatoires au permis » : dossier préparatoire (_shared/permis/piecesPermis.ts) en PDF :
//                  pièces du Cerfa (préparée / à fournir), notice PC4 pré-remplie, coupe de principe PC3, plan de masse
//                  PC2 (planche de M08), contrôle PMR, sources.
// Même proposition de M07 → même dessin (dossierDepuisProposition, même empreinte que M08) : le contrôle porte donc sur
// les plans que le client a reçus. Entrée lue SANS confiance (`permis` : zone, hauteur et emprise lues par M03, servitudes
// relevées, perspective M14). Fichiers déposés dans `bim-livrables/<user_id>/missions/permis/<empreinte>/<nom>`.
// Branché dans logique.ts par une seule ligne : les livrables « plans / chiffrage / dpgf » ne passent JAMAIS ici.
// =============================================================================

import { lirePropositionMission } from '../../../src/lib/maquette3d/convergence.ts';
import { dossierDepuisProposition } from '../../../src/lib/maquette3d-bim/dossierProposition.ts';
import { pdfDesPlanches } from '../_shared/fichiers/pdfPlanches.ts';
import { cotesRectangle, controlerPmr, LIBELLE_STATUT_PMR, RESERVE_PMR, type ControlePmr } from '../_shared/plans/pmr/controlePmr.ts';
import { LIBELLE_STATUT_PIECE, preparerPiecesPermis, type DossierPermis, type EtatSituation, type SituationsPermis } from '../_shared/permis/piecesPermis.ts';
import { coupeDePrincipe, pagesTexte, type Paragraphe } from '../_shared/permis/pagesPermis.ts';
import { terrainReuni } from './production.ts';
import { lireSurfaceReference, noteSurfaceMesuree } from '../_shared/urbanisme/surfaceTerrain.ts';
import { planMasseSvg } from '../../../src/lib/maquette3d-bim/plancheSvg.ts';

export const LIVRABLES_COMPLEMENTS = ['pmr', 'permis'] as const;
export type LivrableComplement = typeof LIVRABLES_COMPLEMENTS[number];
export const DOSSIER_COMPLEMENTS = 'missions/permis';
export const VERSION_COMPLEMENTS = 'mission-complements/1' as const;

type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj => (v && typeof v === 'object' && !Array.isArray(v) ? v as Obj : {});
const nb = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const tx = (v: unknown, max: number): string | null => (typeof v === 'string' && v.trim() ? v.trim().replace(/\s+/g, ' ').slice(0, max) : null);
const json = (status: number, corps: unknown): Response => new Response(JSON.stringify(corps), { status, headers: { 'Content-Type': 'application/json' } });

/** La demande porte-t-elle sur un livrable complémentaire (pmr, permis) ? */
export function demandeComplements(livrables: unknown): boolean {
  return Array.isArray(livrables) && livrables.some((x) => (LIVRABLES_COMPLEMENTS as readonly unknown[]).includes(x));
}

export const cheminComplement = (userId: string, empreinte: string, nom: string): string =>
  `${userId}/${DOSSIER_COMPLEMENTS}/${empreinte.replace(/[^0-9a-z_-]/gi, '-').slice(0, 64)}/${nom}`;
async function sha256(o: Uint8Array): Promise<string> {
  const h = new Uint8Array(await crypto.subtle.digest('SHA-256', new Uint8Array(o)));
  return [...h].map((b) => b.toString(16).padStart(2, '0')).join('');
}

const ETATS: readonly EtatSituation[] = ['constate', 'a_verifier', 'non_constate', 'non_verifie'];
const etat = (v: unknown): EtatSituation => (ETATS as readonly unknown[]).includes(v) ? v as EtatSituation : 'non_verifie';
/** Situations relevées par M03 (transmises par copilot-chat), lues sans confiance : inconnu → « non vérifié ». */
export function lireSituations(v: unknown): SituationsPermis {
  const s = obj(v);
  return { abords_mh: etat(s.abords_mh), site: etat(s.site), spr: etat(s.spr), ppr: etat(s.ppr) };
}

/**
 * TEXTES-PERMIS-1 — urbanisme transmis par copilot-chat (M03), lu sans confiance. `hauteur_max_m` / `emprise_max_m2` :
 * plafonds CALCULÉS de l'enveloppe M03 ; `regle_hauteur` / `regle_emprise` : valeurs LUES au règlement (article, page),
 * absentes d'un copilot-chat plus ancien (rien n'est alors dit « lu »). Repli hauteur d'avant : celle de la maquette (M07).
 */
export function lireUrbanismePermis(e: Obj, hauteurMaquette: number | null): Parameters<typeof preparerPiecesPermis>[0]['urbanisme'] {
  const rh = obj(e.regle_hauteur), re = obj(e.regle_emprise);
  const hauteurTransmise = nb(e.hauteur_max_m);
  const valeurH = nb(rh.valeur_m), pct = nb(re.pct);
  return {
    zone: tx(e.zone, 40), hauteur_max_m: hauteurTransmise ?? hauteurMaquette ?? null, emprise_max_m2: nb(e.emprise_max_m2),
    regle_hauteur: valeurH !== null && valeurH > 0 ? { valeur_m: valeurH, mesure: tx(rh.mesure, 80), reference: tx(rh.reference, 120) } : null,
    regle_emprise: pct !== null && pct > 0 && pct <= 100 ? { pct, m2: nb(re.m2), reference: tx(re.reference, 120) } : null,
    hauteur_limitante: tx(e.hauteur_limitante, 240) ?? (hauteurTransmise === null && hauteurMaquette !== null ? 'Hauteur retenue par la maquette proposée (M07)' : null),
    emprise_limitante: tx(e.emprise_limitante, 240),
  };
}

/** TEXTES-PERMIS-1 — libellé de la ligne de hauteur maximale de la coupe : « lue » seulement si c'est la valeur lue. */
export function libelleHauteurCoupe(u: ReturnType<typeof lireUrbanismePermis>): string | undefined {
  const h = u.hauteur_max_m;
  if (h === null) return undefined;
  const f = (v: number) => `${v.toFixed(2).replace('.', ',')} m`;
  const lu = u.regle_hauteur?.valeur_m ?? null;
  if (lu !== null && Math.abs(lu - h) < 0.005) return `hauteur maximale lue au PLU : ${f(h)}`;
  return `hauteur maximale calculée par Mimmoza : ${f(h)}${lu !== null ? ` (règle lue au PLU : ${f(lu)})` : ''}`;
}

const PIED_PMR = 'Contrôle PMR indicatif (M10) — plans de principe Mimmoza — à faire vérifier par un contrôleur technique ou un architecte';
const PIED_PERMIS = 'Pièces préparatoires au permis (M19) — dossier préparatoire Mimmoza, pas une demande de permis';

/** Paragraphes du tableau PMR (repris dans les deux PDF). */
export function paragraphesPmr(c: ControlePmr): Paragraphe[] {
  return [
    { style: 'texte', texte: `${c.compte.conforme} point(s) conforme(s), ${c.compte.non_conforme} non conforme(s), ${c.compte.non_controlable} non contrôlable(s) sur un plan de principe. Aucun verdict global n’est donné.` },
    ...c.points.flatMap((p): Paragraphe[] => [
      { style: p.statut === 'non_conforme' ? 'alerte' : 'sous_titre', texte: `${p.theme} — ${LIBELLE_STATUT_PMR[p.statut]}` },
      { style: 'puce', texte: `Exigence : ${p.exigence} (${p.article}).` },
      { style: 'puce', texte: `Mesuré : ${p.mesure}.` },
      ...(p.note ? [{ style: 'petit' as const, texte: p.note }] : []),
    ]),
    { style: 'alerte', texte: RESERVE_PMR },
  ];
}

/** Paragraphes du dossier préparatoire. */
export function paragraphesPermis(d: DossierPermis, c: ControlePmr): Paragraphe[] {
  return [
    { style: 'titre', texte: `Pièces préparatoires au permis de construire — ${d.titre}` },
    ...d.mentions.map((t): Paragraphe => ({ style: 'petit', texte: t })),
    ...(d.alertes.length ? [{ style: 'sous_titre' as const, texte: 'À signaler avant tout' }, ...d.alertes.map((t): Paragraphe => ({ style: 'alerte', texte: t }))] : []),
    { style: 'sous_titre', texte: 'Recours à l’architecte' },
    // TEXTES-PERMIS-1 : seule occurrence (plus répétée dans « À signaler ») ; en rouge quand il est obligatoire.
    { style: d.architecte.obligatoire ? 'alerte' : 'texte', texte: d.architecte.texte },
    { style: 'titre', texte: 'Pièces du dossier (formulaire Cerfa n° 13409)' },
    ...d.pieces.flatMap((p): Paragraphe[] => [
      { style: 'sous_titre', texte: `${p.code} — ${p.intitule} (art. ${p.article}) : ${LIBELLE_STATUT_PIECE[p.statut]}` },
      ...(p.prepare ? [{ style: 'puce' as const, texte: `Préparé par Mimmoza : ${p.prepare}.` }] : []),
      { style: 'puce', texte: `${p.statut === 'sans_objet' ? 'Constat' : 'À fournir / compléter'} : ${p.a_faire}.` },
    ]),
    { style: 'titre', texte: 'PC4 — Notice pré-remplie (brouillon)' },
    ...d.notice.map((l): Paragraphe => ({ style: 'puce', texte: `${l.libelle} : ${l.valeur} [${l.source}].` })),
    { style: 'titre', texte: 'Accessibilité — contrôle indicatif des plans de principe (M10)' },
    ...paragraphesPmr(c),
    { style: 'titre', texte: 'Sources' },
    ...d.sources.map((s): Paragraphe => ({ style: 'puce', texte: `${s.titre} — ${s.url}` })),
    { style: 'petit', texte: 'Articles cités par leur numéro ; le texte en vigueur fait foi (Légifrance).' },
  ];
}

export interface FichierComplement { readonly livrable: LivrableComplement; readonly nature: 'pdf'; readonly nom: string; readonly libelle: string; readonly chemin: string; readonly octets: number; readonly sha256: string; readonly pages: number }

/** Traitement d'une demande « pmr » et / ou « permis » (appelant déjà vérifié, user_id lu). */
export async function traiterComplements(corps: Obj, userId: string, deposer: (chemin: string, octets: Uint8Array, mime: string) => Promise<void>): Promise<Response> {
  const brut = Array.isArray(corps.livrables) ? corps.livrables : [];
  if (brut.some((x) => !(LIVRABLES_COMPLEMENTS as readonly unknown[]).includes(x))) return json(400, { ok: false, raison: 'livrables pmr / permis à demander seuls' });
  const livrables = LIVRABLES_COMPLEMENTS.filter((x) => brut.includes(x));
  const emisLe = typeof corps.emis_le === 'string' ? corps.emis_le.slice(0, 40) : '';
  if (!/^\d{4}-\d{2}-\d{2}/.test(emisLe)) return json(422, { ok: false, raison: 'date d’émission illisible' });
  const t0 = Date.now();
  const p = lirePropositionMission(corps.proposition);
  if (!p) return json(422, { ok: false, raison: 'proposition de maquette (M07) illisible' });
  const t = terrainReuni(p);
  if (!t.ok) return json(422, { ok: false, raison: t.raison });
  const terrain = t.terrain;
  const r = dossierDepuisProposition(p, { emisLe, ...(terrain ? { reunir: () => terrain.geo } : {}) });
  if (!r.ok) return json(422, { ok: false, raison: r.raison });
  const d = r.dossier;
  const pmr = controlerPmr({ maquette: d.maquette, hauteurEtageM: d.bilan.hauteur_etage_m });
  const titre = p.titre.slice(0, 160);
  const produits: { livrable: LivrableComplement; nom: string; libelle: string; octets: Uint8Array; pages: number }[] = [];
  let permis: DossierPermis | null = null;

  if (livrables.includes('pmr')) {
    const pages = pagesTexte([{ style: 'titre', texte: `Contrôle PMR indicatif — ${titre}` }, ...paragraphesPmr(pmr)], { titre: `Contrôle PMR — ${titre}`, pied: PIED_PMR });
    const pdf = pdfDesPlanches(pages.map((svg) => ({ svg })), { titre: `Contrôle PMR indicatif — ${titre}`, bandeau: 'Contrôle indicatif — ne vaut pas attestation d’accessibilité' });
    produits.push({ livrable: 'pmr', nom: 'controle-pmr.pdf', libelle: 'Contrôle PMR indicatif (PDF)', octets: pdf.octets, pages: pdf.pages });
  }
  if (livrables.includes('permis')) {
    const e = obj(corps.permis);
    const b = d.bilan;
    const urbanisme = lireUrbanismePermis(e, p.regles.hauteur_max_m ?? null);
    // SURFACE-TERRAIN-1 : surface de référence transmise par copilot-chat (interrupteur COPILOT_SURFACE_TERRAIN_UNIQUE) ;
    // absente (interrupteur éteint, copilot-chat plus ancien) : notice et plan de masse d'avant, à l'octet.
    const surfaceRef = lireSurfaceReference(e.surface_terrain);
    permis = preparerPiecesPermis({
      titre, commune: tx(e.commune, 80) ?? p.commune ?? null, parcelles: terrain ? terrain.parcelles : p.parcelles,
      bilan: {
        logements: b.logements_places, niveaux: b.niveaux, hauteur_egout_m: b.hauteur_egout_m, emprise_m2: b.emprise_m2, emprise_pct: b.emprise_pct,
        surface_parcelle_m2: b.surface_parcelle_m2, sdp_approchee_m2: b.sdp_approchee_m2, shab_m2: b.shab_m2, recul_min_mesure_m: b.recul_min_mesure_m,
      },
      urbanisme,
      situations: lireSituations(e.situations),
      pmr: { conformes: pmr.compte.conforme, non_conformes: pmr.compte.non_conforme, non_controlables: pmr.compte.non_controlable, points_non_conformes: pmr.points.filter((x) => x.statut === 'non_conforme').map((x) => `${x.theme} : ${x.mesure}`) },
      perspective: e.perspective === true,
      ...(surfaceRef ? { surface_reference: surfaceRef } : {}),
    });
    const texte = pagesTexte(paragraphesPermis(permis, pmr), { titre: `Pièces préparatoires au permis — ${titre}`, pied: PIED_PERMIS });
    // Coupe de principe : niveaux de la maquette, profondeur lue sur la dalle du rez-de-chaussée.
    const dalle = (d.maquette.dalles ?? []).find((x) => x.niveau === 0);
    const prof = dalle ? cotesRectangle(dalle.polygone_m)?.l ?? null : null;
    const niv = [...d.maquette.niveaux].sort((a, z) => a.niveau - z.niveau).map((n, i, tous) => ({
      libelle: n.libelle, altitude_m: n.altitude_m, hauteur_etage_m: i + 1 < tous.length ? tous[i + 1].altitude_m - n.altitude_m : b.hauteur_etage_m,
    }));
    const coupe = coupeDePrincipe({ titre, niveaux: niv, profondeur_m: prof ?? 12, hauteur_max_plu_m: urbanisme.hauteur_max_m, libelle_hauteur_max: libelleHauteurCoupe(urbanisme), pied: PIED_PERMIS, numero: texte.length + 1 });
    // SURFACE-TERRAIN-1 : plan de masse PC2 redessiné avec la surface de référence (mêmes titre et date que M08).
    const masseM08 = d.planches.find((x) => x.libelle === 'Plan de masse');
    const masse = surfaceRef && masseM08
      ? planMasseSvg(d.maquette, { titre: p.titre, date: emisLe.slice(0, 10), terrainReference: { m2: surfaceRef.m2, libelle: surfaceRef.contenance ? 'contenance cadastrale' : 'surface de référence M03', note: noteSurfaceMesuree(surfaceRef, b.surface_parcelle_m2) } })
      : masseM08;
    const pdf = pdfDesPlanches([...texte.map((svg) => ({ svg })), { svg: coupe, titre: 'PC3 — Coupe de principe' }, ...(masse ? [{ svg: masse.svg, titre: 'PC2 — Plan de masse de principe' }] : [])],
      { titre: `Pièces préparatoires au permis — ${titre}`, bandeau: 'Dossier préparatoire — pas une demande de permis ; à reprendre par l’architecte' });
    produits.push({ livrable: 'permis', nom: 'pieces-preparatoires-permis.pdf', libelle: 'Pièces préparatoires au permis (PDF)', octets: pdf.octets, pages: pdf.pages });
  }

  const fichiers: FichierComplement[] = [];
  try {
    for (const f of produits) {
      const chemin = cheminComplement(userId, d.empreinte, f.nom);
      await deposer(chemin, f.octets, 'application/pdf');
      fichiers.push({ livrable: f.livrable, nature: 'pdf', nom: f.nom, libelle: f.libelle, chemin, octets: f.octets.length, sha256: await sha256(f.octets), pages: f.pages });
    }
  } catch (err) {
    return json(502, { ok: false, raison: `dépôt des fichiers impossible : ${(err instanceof Error ? err.message : String(err)).slice(0, 200)}` });
  }
  return json(200, {
    ok: true,
    resultat: {
      version: VERSION_COMPLEMENTS, empreinte: d.empreinte, titre, pmr, ...(permis ? { permis } : {}), fichiers, seau: 'bim-livrables',
      bilan: { logements: d.bilan.logements_places, niveaux: d.bilan.niveaux, sdp_approchee_m2: d.bilan.sdp_approchee_m2 },
      ...(terrain ? { unite_fonciere: { parcelles: terrain.parcelles } } : {}),
      duree_ms: Date.now() - t0,
    },
  });
}
