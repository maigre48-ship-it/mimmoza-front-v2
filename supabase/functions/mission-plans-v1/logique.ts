// supabase/functions/mission-plans-v1/logique.ts — PLANS-MOTEUR-2 (17/12/2026)
// =============================================================================
// Traitement HTTP de mission-plans-v1 (dépendances injectées : testable sans réseau ni base).
//
// RÉSERVÉE AU SERVEUR : seul un appel portant une CLÉ DE SERVICE (`Authorization: Bearer <clé>`, contrôle à temps
// constant de _shared/auth/appelant.ts) est servi ; copilot-chat l'appelle au moment de M08 / M12a / M12b, au nom du
// propriétaire de la mission (user_id). verify_jwt = false dans config.toml : le contrôle est DANS LE CODE (les clés
// `sb_secret_…` ne sont pas des JWT).
//
// Entrée (POST JSON) : { user_id: uuid, proposition: <m07-maquette/1>, livrables: ('plans'|'chiffrage'|'dpgf')[], emis_le }
//   M09-M11-BIM-1 : + 'ifc' (COPILOT_MISSION_M09_IFC=actif) et 'structure' (COPILOT_MISSION_M11_STRUCTURE=actif) ;
//   interrupteurs éteints : ignorés, comme avant.
// Sortie : { ok: true, resultat: { …production sans les octets…, fichiers: [{ livrable, nature, nom, libelle, chemin,
//            octets, sha256, niveau? }] } } — fichiers déposés dans `bim-livrables/<user_id>/missions/plans-maquette/
//            <empreinte>/<nom>` (même maquette → même chemin : redemander écrase à l'identique) ;
//          { ok: false, raison } avec 401 (appelant), 400 (entrée), 422 (refus motivé : parcelles non contiguës ou non réunissables — PLANS-MULTI-1 : contiguës, elles sont réunies —, > 40
//            logements…), 502 (dépôt impossible).
// =============================================================================

import { produireLivrables, LIVRABLES_BIM, LIVRABLES_DEMANDABLES, MIME, type LivrableBim, type LivrableDemande, type NatureFichier } from './production.ts';
import { lireEnv, valeurInterrupteur, type Lire } from '../_shared/config/interrupteurs.ts';

// M09-M11-BIM-1 : livrables `ifc` (M09) et `structure` (M11) acceptés SEULEMENT interrupteur allumé (valeur « actif »,
// secret individuel ou liste COPILOT_INTERRUPTEURS) ; éteints, ils sont ignorés comme avant (« livrables absents »).
export const INTERRUPTEUR_M09_IFC = 'COPILOT_MISSION_M09_IFC';
export const INTERRUPTEUR_M11_STRUCTURE = 'COPILOT_MISSION_M11_STRUCTURE';
const INTERRUPTEUR_BIM: Readonly<Record<LivrableBim, string>> = { ifc: INTERRUPTEUR_M09_IFC, structure: INTERRUPTEUR_M11_STRUCTURE };
// PLANS-ORIENTATION-1 : plans de niveau redressés selon l'axe des façades (flèche du nord tournée) SEULEMENT interrupteur
// allumé ; éteint : planches identiques à l'octet (testé). Mise en page seulement : chiffrage et DPGF inchangés.
export const INTERRUPTEUR_PLANS_REDRESSES = 'COPILOT_PLANS_REDRESSES';
// PLANCHES-FORMAT-1 : planches posées sur une feuille ISO A (A3 → A2 → A1 ; 1/100 sinon 1/200), format écrit dans le
// cartouche et le livrable, SEULEMENT interrupteur allumé ; éteint : fichiers identiques à l'octet (testé).
export const INTERRUPTEUR_PLANCHES_FORMAT_ISO = 'COPILOT_PLANCHES_FORMAT_ISO';
// BAREME-UNIQUE-2 : quantitatif d'un collectif au périmètre du barème (postes de la grille sans règle de métré) SEULEMENT
// interrupteur allumé ; éteint : chiffrage, DPGF et fichiers identiques à l'octet (testé). Même nom que côté copilot-chat.
export const INTERRUPTEUR_BAREME_ALIGNE = 'COPILOT_BAREME_ALIGNE';
// M10-M19-PERMIS-1 : livrables « pmr » (M10) et « permis » (M19), traités à part (complements.ts).
import { demandeComplements, traiterComplements } from './complements.ts';

export const SEAU_PLANS = 'bim-livrables' as const;
export const DOSSIER_PLANS = 'missions/plans-maquette';
const RE_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export interface DependancesPlans {
  /** Appel porteur d'une clé de service ? */
  readonly estService: (req: Request) => boolean;
  /** Dépose un fichier (upsert) dans le seau des livrables ; lève en cas d'échec. */
  readonly deposer: (chemin: string, octets: Uint8Array, mime: string) => Promise<void>;
  /** M09-M11-BIM-1 : lecture des interrupteurs (défaut : environnement de la fonction). */
  readonly lire?: Lire;
}

const json = (status: number, corps: unknown): Response => new Response(JSON.stringify(corps), { status, headers: { 'Content-Type': 'application/json' } });

export async function sha256Hex(o: Uint8Array): Promise<string> {
  const h = new Uint8Array(await crypto.subtle.digest('SHA-256', new Uint8Array(o)));
  return [...h].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** Chemin d'un fichier dans le seau (dossier du propriétaire en tête : règle de lecture du seau). */
/** Dossier d'une maquette : son empreinte (« fnv1a32:5a68f8a2 ») sans caractère réservé (« fnv1a32-5a68f8a2 »). */
export const dossierEmpreinte = (empreinte: string): string => empreinte.replace(/[^0-9a-z_-]/gi, '-').slice(0, 64);
export const cheminFichier = (userId: string, empreinte: string, nom: string): string => `${userId}/${DOSSIER_PLANS}/${dossierEmpreinte(empreinte)}/${nom}`;

export async function traiterPlans(req: Request, d: DependancesPlans): Promise<Response> {
  if (req.method !== 'POST') return json(405, { ok: false, raison: 'méthode non permise' });
  if (!d.estService(req)) return json(401, { ok: false, raison: 'appel réservé au serveur' });
  let corps: Record<string, unknown>;
  try {
    const c = await req.json();
    if (!c || typeof c !== 'object' || Array.isArray(c)) throw new Error('objet attendu');
    corps = c as Record<string, unknown>;
  } catch {
    return json(400, { ok: false, raison: 'corps JSON illisible' });
  }
  const userId = typeof corps.user_id === 'string' && RE_UUID.test(corps.user_id) ? corps.user_id.toLowerCase() : null;
  if (!userId) return json(400, { ok: false, raison: 'user_id absent ou illisible' });
  if (demandeComplements(corps.livrables)) return await traiterComplements(corps, userId, d.deposer);
  const lire = d.lire ?? lireEnv;
  const bimOuverts = LIVRABLES_BIM.filter((x) => valeurInterrupteur(lire, INTERRUPTEUR_BIM[x]) === 'actif');
  const livrables = (Array.isArray(corps.livrables) ? corps.livrables : []).filter((x): x is LivrableDemande | LivrableBim => (LIVRABLES_DEMANDABLES as readonly unknown[]).includes(x) || (bimOuverts as readonly unknown[]).includes(x));
  if (!livrables.length) return json(400, { ok: false, raison: 'livrables absents' });
  const emisLe = typeof corps.emis_le === 'string' ? corps.emis_le.slice(0, 40) : '';
  const t0 = Date.now();
  const redresser = valeurInterrupteur(lire, INTERRUPTEUR_PLANS_REDRESSES) === 'actif';
  const formatIso = valeurInterrupteur(lire, INTERRUPTEUR_PLANCHES_FORMAT_ISO) === 'actif';
  const aligne = valeurInterrupteur(lire, INTERRUPTEUR_BAREME_ALIGNE) === 'actif';
  const r = produireLivrables({ proposition: corps.proposition, livrables, emisLe, ...(redresser ? { redresserPlans: true } : {}), ...(formatIso ? { formatIso: true } : {}), ...(aligne ? { baremeAligne: true } : {}) });
  if (!r.ok) return json(422, { ok: false, raison: r.raison });
  const p = r.production;
  const fichiers: { livrable: string; nature: NatureFichier; nom: string; libelle: string; chemin: string; octets: number; sha256: string; niveau?: number }[] = [];
  try {
    for (const f of p.fichiers) {
      const chemin = cheminFichier(userId, p.empreinte, f.nom);
      await d.deposer(chemin, f.octets, MIME[f.nature]);
      fichiers.push({ livrable: f.livrable, nature: f.nature, nom: f.nom, libelle: f.libelle, chemin, octets: f.octets.length, sha256: await sha256Hex(f.octets), ...(f.niveau !== undefined ? { niveau: f.niveau } : {}) });
    }
  } catch (e) {
    return json(502, { ok: false, raison: `dépôt des fichiers impossible : ${(e instanceof Error ? e.message : String(e)).slice(0, 200)}` });
  }
  const { fichiers: _octets, ...reste } = p;
  return json(200, { ok: true, resultat: { ...reste, fichiers, seau: SEAU_PLANS, duree_ms: Date.now() - t0 } });
}
