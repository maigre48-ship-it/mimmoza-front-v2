// supabase/functions/copilot-chat/agent/urbanisme.ts
// =============================================================
// URBA-1 — outil `synthese_urbanisme` : la synthèse d'urbanisme complète d'une parcelle, depuis le chat.
// Derrière l'interrupteur COPILOT_SYNTHESE_URBANISME=actif (ÉTEINT par défaut) : éteint, l'outil n'est ni dans TOOLS,
// ni proposé, ni exécuté — golden, registre et prompt système inchangés (même patron que COPILOT_MISSION_CARTE).
//
// L'outil n'appelle AUCUNE source lui-même : index.ts lui injecte les exécuteurs EXISTANTS (zonage et prescriptions
// GPU, règlement écrit lu au GPU, servitudes, Géorisques, PPR, Mérimée, contour cadastral) et le CALCUL, fait par la
// fonction Edge plu-reglement-v1 (action « synthese », modules purs _shared/urbanisme/*) : extraction des règles avec
// article/page/document, fiche SUP et risques datés, enveloppe indicative et règles limitantes, points non résolus,
// statut global jamais « conforme ». Contrainte de taille (02/12) : la source de copilot-chat approche la limite de
// 5 Mo du déploiement — ce module n'importe QUE des types (effacés), les modules de calcul restent hors de son graphe.
// =============================================================
import type { EntreeSynthese, SyntheseUrbanisme } from '../../_shared/urbanisme/synthese.ts';
import type { SortieOutil } from '../../_shared/urbanisme/risques.ts';
import type { Geometrie } from '../../_shared/urbanisme/enveloppe.ts';

export const INTERRUPTEUR_URBANISME = 'COPILOT_SYNTHESE_URBANISME';
export const OUTIL_URBANISME = 'synthese_urbanisme';

/**
 * PARCOURS-INTEGRATION-2 — interrupteur COPILOT_URBA_CHIFFRES (ÉTEINT par défaut). Éteint : le champ `chiffres` de la
 * synthèse (URBA-CHIFFRES-1) est RETIRÉ de la sortie de l'outil — le modèle, M03 et la mission voient exactement ce
 * qu'ils voyaient avant. Allumé : `chiffres` est transmis, avec une consigne courte (citer, questionner).
 */
export const INTERRUPTEUR_URBA_CHIFFRES = 'COPILOT_URBA_CHIFFRES';
export function urbaChiffresActif(lire: (k: string) => string | undefined = (k) => (typeof Deno !== 'undefined' ? Deno.env.get(k) : undefined)): boolean {
  return lire(INTERRUPTEUR_URBA_CHIFFRES) === 'actif';
}
export const CONSIGNE_CHIFFRES =
  " Chiffres d'urbanisme (`chiffres`) : cite chaque valeur avec son article et sa page ; pour chaque entrée de " +
  "`chiffres.non_chiffres`, ne suppose aucune valeur et questionne l'utilisateur (ex. hauteur indiquée au document graphique).";

/** SEULE la valeur exacte « actif » allume l'outil. */
export function urbanismeActif(lire: (k: string) => string | undefined): boolean {
  return lire(INTERRUPTEUR_URBANISME) === 'actif';
}

export const OUTIL_URBANISME_DEF = {
  name: OUTIL_URBANISME,
  description:
    "SYNTHÈSE D'URBANISME COMPLÈTE d'une parcelle, assemblée PAR LE CODE à partir des sources publiques : document " +
    "applicable (PLU, PLUi, POS, carte communale, RNU) et sa date ; règles du règlement écrit (hauteur, niveaux, emprise, " +
    "reculs sur voie et limites, pleine terre, stationnement) chacune avec SA VALEUR, SON ARTICLE, SA PAGE, son document et " +
    "son lien, y compris sous-secteurs (« En secteur UCa »), règles par bande, règles alternatives, renvois au document " +
    "graphique et aux OAP ; prescriptions reportées au plan (emplacements réservés, hauteurs, reculs graphiques) ; " +
    "servitudes d'utilité publique et risques (PPRI, PPRN, PPRT, argiles, sismicité, radon, abords de monuments " +
    "historiques / ABF, sols pollués) avec source et date ; enveloppe constructible INDICATIVE calculée par le code et la " +
    "règle qui la limite ; liste des points NON RÉSOLUS ; statut global. " +
    "À utiliser quand l'utilisateur veut l'urbanisme complet d'un terrain, une synthèse ou une note d'urbanisme, ou ce " +
    "qu'il peut construire au plus. " +
    "⚠️ RÈGLES ABSOLUES : (1) ne dis JAMAIS qu'un projet ou un terrain est « conforme » — le statut global vaut au mieux " +
    "« indicatif » ; (2) si statut_global vaut « a_verifier_professionnel » ou « insuffisant », dis « à vérifier par un " +
    "professionnel » et cite les points non résolus ; (3) RNU, carte communale, règlement non lu ou scanné : aucune règle " +
    "chiffrée, ne conclus rien sur la constructibilité ; (4) cite pour chaque règle l'article et la page ; (5) ne recopie " +
    "aucune valeur qui n'est pas dans le résultat ; (6) l'enveloppe est un plafond théorique sous hypothèses, pas un projet. " +
    "La réponse s'exporte en PDF et en Word depuis le chat (boutons d'export du message).",
  input_schema: {
    type: 'object' as const,
    properties: {
      parcel_id: { type: 'string' },
      cadastral_ref: { type: 'string', description: 'Identifiant cadastral IDU (14 caractères).' },
      lat: { type: 'number', description: 'Latitude du point (prioritaire).' },
      lng: { type: 'number', description: 'Longitude du point.' },
      zone_code: { type: 'string', description: 'Sous-secteur indiqué par l’utilisateur s’il diffère de la zone du point (ex. « UCa »).' },
    },
  },
  available_in_modes: ['advanced', 'report'] as Array<'quick' | 'advanced' | 'report'>,
};

/** Liste ajoutée à TOOLS : vide si l'interrupteur est éteint. */
export function outilsUrbanisme(lire: (k: string) => string | undefined): typeof OUTIL_URBANISME_DEF[] {
  return urbanismeActif(lire) ? [OUTIL_URBANISME_DEF] : [];
}

const RE_URBANISME = /\b(urbanisme|PLUi?|r[èe]glement (?:du |de la )?(?:PLU|zone)|constructibilit[ée]|constructible|zonage|servitudes?|PPRI|PPRN|PPRT|ABF|monuments? historiques?|enveloppe constructible|gabarit|emprise au sol|hauteur max|recul|prospect|carte communale|RNU|note d.urbanisme|synth[èe]se d.urbanisme|ce que je peux construire|combien (?:je peux|on peut) construire)\b/i;
/** Le tour parle d'urbanisme. Toujours faux si l'interrupteur est éteint. */
export function urbanismePertinent(textes: readonly string[], lire: (k: string) => string | undefined): boolean {
  if (!urbanismeActif(lire)) return false;
  return textes.some((t) => typeof t === 'string' && RE_URBANISME.test(t));
}

export interface SourcesUrbanisme {
  /** Point précis (coordonnées) et IDU ; null si la parcelle n'est pas localisée. */
  point(): Promise<{ lat: number; lon: number; idu: string | null } | { echec: string }>;
  zonage(): Promise<SortieOutil>;
  prescriptions(): Promise<SortieOutil>;
  reglement(lat: number, lon: number, zone: string | null): Promise<Record<string, unknown> | null>;
  servitudes(): Promise<SortieOutil>;
  risques(): Promise<SortieOutil>;
  ppr(): Promise<SortieOutil>;
  monuments(): Promise<SortieOutil>;
  parcelle(idu: string | null): Promise<{ surface_m2: number | null; geometrie: Geometrie | null } | null>;
  /** Calcul de la synthèse (plu-reglement-v1, action « synthese ») : synthèse et bloc du chat déjà construits. */
  synthetiser(entree: EntreeSynthese): Promise<{ synthese: SyntheseUrbanisme; bloc: unknown } | { erreur: string }>;
}

export interface ResultatOutilUrbanisme { status: 'ok' | 'not_found' | 'error'; source: string; data?: Record<string, unknown>; message?: string }

const CONSIGNES =
  "Présente la synthèse sans rien ajouter : statut global d'abord (jamais « conforme »), puis les règles avec article et " +
  "page, les servitudes et risques avec source et date, l'enveloppe indicative avec la règle qui la limite et ses " +
  "hypothèses, enfin les points non résolus « à vérifier par un professionnel ». Une valeur absente du résultat n'existe " +
  "pas pour toi. Rappelle que la réponse s'exporte en PDF ou en Word.";

/** Exécute l'outil. `maintenant` injecté (tests). Une source en échec n'empêche jamais la synthèse : elle devient « non vérifiée ». */
export async function executerSyntheseUrbanisme(input: Record<string, unknown>, sources: SourcesUrbanisme, maintenant: Date, o: { readonly chiffres?: boolean } = {}): Promise<ResultatOutilUrbanisme> {
  const point = await sources.point();
  if ('echec' in point) return { status: 'not_found', source: 'synthese_urbanisme', message: `${point.echec} Aucune synthèse d'urbanisme sans parcelle localisée : n'avance aucune règle.` };
  const zoneUtilisateur = typeof input.zone_code === 'string' && input.zone_code.trim() ? input.zone_code.trim() : null;
  const enErreur = (e: unknown): SortieOutil => ({ status: 'error', message: e instanceof Error ? e.message : String(e) });
  const [zonage, prescriptions, reglement, servitudes, risques, ppr, monuments, parcelle] = await Promise.all([
    sources.zonage().catch(enErreur), sources.prescriptions().catch(enErreur),
    sources.reglement(point.lat, point.lon, zoneUtilisateur).catch((e) => ({ statut: 'erreur', message: enErreur(e).message })),
    sources.servitudes().catch(enErreur), sources.risques().catch(enErreur), sources.ppr().catch(enErreur), sources.monuments().catch(enErreur),
    sources.parcelle(point.idu).catch(() => null),
  ]);
  const entree: EntreeSynthese = {
    dateConsultation: maintenant.toISOString(), point: { lat: point.lat, lon: point.lon, idu: point.idu },
    zonage, prescriptions, reglement: reglement as Record<string, unknown> | null, servitudes, risques, ppr, monuments, parcelle, zoneUtilisateur,
  };
  const calcul = await sources.synthetiser(entree).catch((e) => ({ erreur: e instanceof Error ? e.message : String(e) }));
  if ('erreur' in calcul) return { status: 'error', source: 'synthese_urbanisme', message: `Synthèse d'urbanisme non calculée (${calcul.erreur}). N'avance aucune règle ni aucune conclusion ; propose de réessayer.` };
  // PARCOURS-INTEGRATION-2 : `chiffres` seulement avec l'interrupteur COPILOT_URBA_CHIFFRES (sinon sortie d'avant).
  const avecChiffres = (o.chiffres ?? urbaChiffresActif()) && !!calcul.synthese.chiffres;
  const { chiffres: _chiffres, ...sansChiffres } = calcul.synthese;
  const s = avecChiffres ? calcul.synthese : sansChiffres as SyntheseUrbanisme;
  return {
    status: 'ok', source: 'synthese_urbanisme — Géoportail de l’urbanisme, Géorisques, Mérimée (assemblage par le code, URBA-1)',
    data: { ...s, summary: s.message_statut, consignes: avecChiffres ? CONSIGNES + CONSIGNE_CHIFFRES : CONSIGNES, bloc_affichage: calcul.bloc },
  };
}
