// scripts/parcours/banc.ts — PARCOURS-BANC-1 (lot PC-L de PARCOURS-COMPLET-1)
// =============================================================================
// Banc « Parcours complet » : rejoue la MISSION À LA CARTE avec ses VRAIS exécutants (executeursReels, prealablesReels,
// executerMission, devis de la grille active, port de facturation en mémoire) sur des parcelles réelles, note chaque
// étape (réussi / question / échec / hors mission / PC d'Albé requis / non rejouable) et CALCULE le score « Parcours
// complet » sur 100 (grille de 13 blocs : scripts/parcours/banc-grille.ts).
//
// Aucun réseau, aucun modèle, aucune base, aucune dépense :
//   · données figées dans tests/parcours/fixtures/ (sources et dates dans chaque fichier) ;
//   · DVF : le VRAI moteur dvf-comparables-v1 (getDvfComparables) sur les fichiers geo-dvf figés (fetch remplacé par
//     definirFetchPourTests) ; mise en forme du chat recopiée de summarizeDvfDedicated (copilot-chat/index.ts) ;
//   · urbanisme : synthèse figée (rejeu hors ligne de la collecte réelle), ou rejouée par la branche (--urba-rejeu) ;
//   · Géorisques : réponses brutes figées, mises en forme par le banc (comme l'essai PARCOURS-COMPLET-1) ;
//   · décisions du modèle : SIMULÉES (tests/parcours/fixtures/modele/decisions.json) ; aucune réponse de l'utilisateur
//     n'est inventée (une question reste une question).
//
// Usage (racine du dépôt, Node 22) :
//   node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs \
//        --import ./scripts/crochets-tests.mjs scripts/parcours/banc.ts [--sortie <fichier.json>] [--urba-rejeu <dossier>] [--json]
// =============================================================================

import './banc-horloge.ts';
import { INSTANT_BANC } from './banc-horloge.ts';
import { existsSync, readFileSync, writeFileSync, statSync, readdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { gunzipSync } from 'node:zlib';
import { calculerDevisMission } from '../../supabase/functions/_shared/billing/mission.ts';
import { VERSION_GRILLE, MODULES_MISSION, type CodeModule } from '../../supabase/functions/_shared/billing/catalogue.ts';
import { messageValidation } from '../../supabase/functions/_shared/mission-carte/configurateur.ts';
import { PortFacturationMemoire, executerMission, type RapportExecution } from '../../supabase/functions/_shared/mission-carte/execution.ts';
import { blocsDuRapport } from '../../supabase/functions/_shared/mission-carte/recapitulatif.ts';
import { blocContraintes } from '../../supabase/functions/_shared/urbanisme/bloc.ts';
import { etudePourChat } from '../../supabase/functions/_shared/marche/blocEtudeMarche.ts';
import * as outilMission from '../../supabase/functions/copilot-chat/agent/mission-carte.ts';
import * as reels from '../../supabase/functions/copilot-chat/agent/mission-carte-reels.ts';
import { projetMissionDuRapport } from '../../supabase/functions/copilot-chat/agent/mission-carte-documents.ts';
import { getDvfComparables, definirFetchPourTests } from '../../supabase/functions/dvf-comparables-v1/handler.ts';
import { donneesProjetDepuisConversation, type MessageProjet } from '../../src/spaces/copilot/rendu/export/donneesProjet.ts';
import { dossierBanqueDepuisProjet } from '../../src/spaces/copilot/rendu/export/dossierBanque.ts';
import { textesDuDocument } from '../../src/spaces/copilot/rendu/export/documentExport.ts';
import { calculerScore, tableauScore, LIBELLE_NOTE, MODULES_PARCOURS, type Constats, type Etape, type MissionRejouee, type NoteEtape, type Score } from './banc-grille.ts';

type Obj = Record<string, unknown>;
type SortieOutilChat = reels.SortieOutilChat;
type AppelerOutil = reels.AppelerOutil;

const ICI = dirname(fileURLToPath(import.meta.url));
export const RACINE = resolve(ICI, '..', '..');
export const FIXTURES = join(RACINE, 'tests', 'parcours', 'fixtures');
/** Marque des sorties d'outil que le banc ne sait pas rejouer (aucune donnée réelle collectée). */
export const NON_REJOUABLE = 'NON REJOUABLE HORS LIGNE';

export interface CasBanc {
  cle: string; idu: string; insee: string; commune: string; code_postal: string; section: string; numero: string;
  contenance_m2: number | null; point: { lat: number; lon: number };
  adresse_reelle: string | null; adresse_rejeu: string | null; urbanisme: boolean; georisques: boolean; sources: Record<string, string>;
}

const lireJson = <T = Obj>(p: string): T => JSON.parse(readFileSync(p, 'utf8')) as T;
const obj = (v: unknown): Obj => (v && typeof v === 'object' && !Array.isArray(v) ? v as Obj : {});
const nb = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const RE_IDU = /^(?:2[AB]\d{3}|\d{5})\d{3}[0-9A-Z]{2}\d{4}$/;

// ── DVF : vrai moteur, fichiers figés ─────────────────────────────────────────

let dvfBranche = false;
function brancherDvf(): void {
  if (dvfBranche) return;
  definirFetchPourTests((async (u: unknown) => {
    const url = String(u instanceof Request ? u.url : u);
    const m = /geo-dvf\/latest\/csv\/(\d{4})\/communes\/\d+\/(\w{5})\.csv$/.exec(url);
    const f = m ? join(FIXTURES, 'dvf', `${m[2]}-${m[1]}.csv.gz`) : null;
    if (f && existsSync(f)) return new Response(gunzipSync(readFileSync(f)).toString('utf8'), { status: 200 });
    // Millésime absent des fichiers figés (ou autre service : géocodeur, geo.api) : 404, comme un fichier inexistant.
    return new Response('absent du banc', { status: 404 });
  }) as typeof fetch);
  dvfBranche = true;
}

/** Recopie de summarizeDvfDedicated (copilot-chat/index.ts, non exporté) : même forme de sortie du chat. */
function sortieDvfDuChat(raw: unknown): SortieOutilChat {
  const root = obj(raw);
  const status = String(root.status ?? '');
  const summary = typeof root.summary === 'string' ? root.summary : null;
  const stats = obj(root.stats);
  const comps = Array.isArray(root.comps) ? root.comps as Obj[] : [];
  const pick = (o: Obj, k: string[]) => Object.fromEntries(k.filter((x) => x in o).map((x) => [x, o[x]]));
  if (status === 'ok' || status === 'no_data') {
    const etude = etudePourChat(root.etude);
    return {
      status: 'ok', source: 'dvf-comparables-v1 (BANC : moteur réel sur fichiers geo-dvf figés)',
      data: {
        summary, empty: status === 'no_data' || comps.length === 0,
        stats: root.stats ? pick(stats, ['transactions_count', 'price_median_eur_m2', 'price_mean_eur_m2', 'price_q1_eur_m2', 'price_q3_eur_m2', 'evolution_pct', 'surface_mean_m2']) : null,
        comparables: comps.slice(0, 10).map((c) => pick(c, ['date', 'price_m2', 'surface_m2', 'type_local', 'distance_m', 'commune', 'adresse'])),
        ...(etude ? { etude } : {}),
      },
    };
  }
  if (status === 'no_localization') return { status: 'not_found', message: summary ?? 'Localisation insuffisante pour interroger le DVF.' };
  return { status: 'error', message: summary ?? String(root.error ?? 'Erreur DVF.') };
}

// ── Outils du chat simulés (données réelles figées) ───────────────────────────

/** Sortie parcelle (forme de get_parcelle_depuis_adresse) ; `adresse` null pour une entrée par identifiant. */
function sortieParcelle(c: CasBanc, adresse: string | null, source: string): SortieOutilChat {
  return {
    status: 'ok', source,
    data: {
      adresse: adresse ? { libelle: adresse, precision: 'housenumber', score_confiance: null, code_insee: c.insee, commune: c.commune } : null,
      parcelle: { idu: c.idu, code_insee: c.insee, section: c.section, numero: c.numero, contenance_m2: c.contenance_m2 },
      a_utiliser_ensuite: { cadastral_ref: c.idu, lat: c.point.lat, lng: c.point.lon, code_insee: c.insee },
    },
  };
}

/** Outils qui prendraient un identifiant cadastral (noms du chat ; une branche « entrée par identifiant » peut les appeler). */
const OUTILS_PAR_IDENTIFIANT = new Set(['recuperer_parcelle', 'get_parcel_summary', 'get_parcelle', 'get_parcelle_par_identifiant', 'parcelle_par_identifiant']);

export interface Appel { readonly outil: string; readonly entree: string; readonly issue: string }

export function outilsSimules(c: CasBanc, entree: 'parcours' | 'identifiant', appels: Appel[], urbaRejeu: string | null): AppelerOutil {
  const noter = (outil: string, input: Obj, s: SortieOutilChat): SortieOutilChat => {
    appels.push({ outil, entree: JSON.stringify(input).slice(0, 160), issue: `${s.status}${s.message ? ` — ${String(s.message).slice(0, 160)}` : ''}` });
    return s;
  };
  return async (nom, input) => {
    if (nom === 'get_parcelle_depuis_adresse') {
      const a = String(input.adresse ?? input.address ?? input.query ?? '').trim();
      const seul = a.replace(/^parcelle\s+/i, '').replace(/\s+/g, '').toUpperCase();
      if (RE_IDU.test(seul)) {
        // OBSERVÉ (PARCOURS-COMPLET-1 § 4) : le géocodeur ne renvoie rien pour un identifiant cadastral.
        return noter(nom, input, { status: 'not_found', source: 'Base Adresse Nationale (BANC : comportement observé le 09/12/2026)', message: `Adresse introuvable : « ${a} ». Vérifie l'orthographe de la voie et la commune.` });
      }
      const attendue = entree === 'parcours' ? (c.adresse_reelle ?? c.adresse_rejeu) : null;
      if (attendue && a === attendue) {
        return noter(nom, input, sortieParcelle(c, a, c.adresse_reelle
          ? `BANC — adresse réelle (${c.sources.adresse ?? 'source du cas'}) résolue sur la parcelle ; contenance : ${c.sources.contenance}`
          : `BANC — SIMULÉ : adresse de rejeu résolue sur la parcelle (hypothèse de l'essai PARCOURS-COMPLET-1) ; contenance : ${c.sources.contenance}`));
      }
      return noter(nom, input, { status: 'error', source: 'banc', message: `${NON_REJOUABLE} : adresse inconnue du banc (« ${a} »).` });
    }
    if (OUTILS_PAR_IDENTIFIANT.has(nom)) {
      const idu = String(input.cadastral_ref ?? input.parcel_id ?? input.idu ?? input.parcelle ?? '').replace(/\s+/g, '').toUpperCase();
      if (idu === c.idu) return noter(nom, input, sortieParcelle(c, null, `BANC — parcelle par identifiant : ${c.sources.contenance}`));
      return noter(nom, input, { status: 'error', source: 'banc', message: `${NON_REJOUABLE} : parcelle ${idu || '(vide)'} inconnue du banc.` });
    }
    if (nom === 'synthese_urbanisme') {
      const ext = urbaRejeu ? join(urbaRejeu, c.idu, 'synthese.json') : null;
      const fx = join(FIXTURES, 'urbanisme', `${c.idu}.json`);
      const s = ext && existsSync(ext) ? obj(lireJson(ext).synthese) : c.urbanisme && existsSync(fx) ? obj(lireJson(fx).synthese) : null;
      if (!s) return noter(nom, input, { status: 'error', source: 'synthese_urbanisme', message: `${NON_REJOUABLE} : aucune collecte GPU / règlement / Géorisques de cette parcelle.` });
      return noter(nom, input, {
        status: 'ok', source: `BANC — synthèse ${ext && existsSync(ext) ? `rejouée par la branche (${ext})` : 'figée (rejeu hors ligne de la collecte réelle du 02/12/2026)'}`,
        data: { ...s, summary: s.message_statut, bloc_affichage: blocContraintes(s as never) },
      });
    }
    if (nom === 'get_risks_georisques') {
      const fx = join(FIXTURES, 'georisques', `${c.idu}.json`);
      if (!c.georisques || !existsSync(fx)) return noter(nom, input, { status: 'error', source: 'risk-study', message: `${NON_REJOUABLE} : aucune réponse Géorisques collectée pour cette parcelle.` });
      const g = obj(lireJson(fx).reponses);
      const rep = (k: string) => obj(obj(g[k]).reponse);
      const sis = (rep('zonage_sismique').data as Obj[] | undefined)?.find((x) => x.code_insee === c.insee) ?? (rep('zonage_sismique').data as Obj[] | undefined)?.[0];
      const radon = (rep('radon').data as Obj[] | undefined)?.[0];
      const risques = ((obj((rep('gaspar_risques').data as Obj[] | undefined)?.[0]).risques_detail ?? []) as Obj[]).map((x) => String(x.libelle_risque_long));
      return noter(nom, input, {
        status: 'ok', source: 'BANC — réponses Géorisques collectées le 02/12/2026 (mise en forme par le banc, comme l’essai PARCOURS-COMPLET-1, pas par risk-study)',
        data: {
          point_origine: 'cadastre', categories: [],
          faits: { seisme: { zone: sis?.zone_sismicite ?? null }, radon: { classe_potentiel: radon?.classe_potentiel ?? null }, argiles: { exposition: rep('argiles').exposition ?? null }, risques_communaux_gaspar: { liste: risques.slice(0, 8).join(', ') || null } },
        },
      });
    }
    if (nom === 'get_dvf_comparables') {
      brancherDvf();
      const rayon = nb(input.rayon_m);
      const lat = nb(input.lat), lon = nb(input.lng) ?? nb(input.lon);
      const raw = await getDvfComparables({
        lat, lon, commune_insee: typeof input.code_insee === 'string' ? input.code_insee : c.insee, parcel_id: typeof input.parcel_id === 'string' ? input.parcel_id : null,
        radius_km: rayon !== null ? rayon / 1000 : 2, horizon_months: nb(input.horizon_months) ?? 24,
      } as never);
      return noter(nom, input, sortieDvfDuChat(raw));
    }
    return noter(nom, input, { status: 'error', source: 'banc', message: `${NON_REJOUABLE} : outil « ${nom} » non simulé par le banc.` });
  };
}

// ── Notation des étapes ──────────────────────────────────────────────────────

const executantDe = (code: string): string | null => (MODULES_MISSION.find((m) => m.code === code) as { executant?: string } | undefined)?.executant ?? null;
const dependancesObligatoires = (code: string): string[] =>
  ((MODULES_MISSION.find((m) => m.code === code)?.dependances ?? []) as readonly { code: string; sorte: string }[]).filter((d) => d.sorte === 'obligatoire').map((d) => d.code);

export function noterEtapes(r: RapportExecution, selection: readonly string[], surPc: readonly string[]): Etape[] {
  const lignes = new Map((r.bilan?.lignes ?? []).map((l) => [String(l.code), l]));
  const notes = new Map<string, Etape>();
  for (const m of MODULES_MISSION) {
    const code = String(m.code);
    const pc = surPc.includes(executantDe(code) ?? '');
    let e: Etape;
    if (m.statutOffre !== 'disponible') e = { code, note: 'hors_mission', raison: `module « ${m.statutOffre} » dans la grille ${VERSION_GRILLE}` };
    else if (!selection.includes(code)) e = { code, note: 'echec', raison: 'module ouvert mais absent du devis' };
    else if (r.statut === 'refusee') e = { code, note: 'echec', raison: `mission refusée : ${r.raison ?? ''}` };
    else {
      const l = lignes.get(code);
      const statut = String(l?.statut ?? 'absent');
      const raison = l?.raison ?? null;
      let n: NoteEtape;
      if (statut === 'livre') n = pc ? 'pc_albe' : 'reussi';
      else if (statut === 'attente_utilisateur') n = 'question';
      else if (raison && raison.includes(NON_REJOUABLE)) n = pc ? 'pc_albe' : 'non_rejouable';
      else if (['en_attente', 'en_cours'].includes(statut) && pc) n = 'pc_albe';
      else n = 'echec';
      e = { code, note: n, raison: statut === 'livre' ? null : `${statut}${raison ? ` — ${raison}` : ''}` };
    }
    notes.set(code, e);
  }
  // Un module retiré parce qu'un amont n'est pas rejouable n'est pas rejouable lui non plus (ordre du catalogue = amonts d'abord).
  for (const m of MODULES_MISSION) {
    const code = String(m.code);
    const e = notes.get(code)!;
    if (e.note !== 'echec') continue;
    const amontNr = dependancesObligatoires(code).find((d) => notes.get(d)?.note === 'non_rejouable');
    if (amontNr) notes.set(code, { code, note: 'non_rejouable', raison: `${e.raison ?? ''} (amont ${amontNr} non rejouable)` });
  }
  return MODULES_MISSION.map((m) => notes.get(String(m.code))!);
}

// ── Mission rejouée ──────────────────────────────────────────────────────────

export interface DetailMission extends MissionRejouee {
  readonly adresseValidee: string;
  readonly journal: readonly string[];
  readonly appels: readonly Appel[];
  readonly dureeMs: number;
  readonly question: string | null;
}

async function rejouer(c: CasBanc, entree: 'parcours' | 'identifiant', surPc: readonly string[], urbaRejeu: string | null): Promise<DetailMission> {
  const selection = MODULES_MISSION.filter((m) => m.statutOffre === 'disponible').map((m) => m.code) as CodeModule[];
  const devis = calculerDevisMission(selection.map((code) => ({ code })), { maintenant: INSTANT_BANC });
  const adresse = entree === 'parcours' ? (c.adresse_reelle ?? c.adresse_rejeu ?? c.idu) : c.idu;
  const missionId = `banc-${c.cle}-${entree}`;
  const validation = outilMission.actionMissionDuMessage(messageValidation({
    missionId, selection: devis.lignes.map((l) => l.code), totalJetons: devis.total_jetons, versionGrille: devis.version_grille, empreinteCatalogue: devis.empreinte_catalogue, adresse,
  }));
  const appels: Appel[] = [];
  const appeler = outilsSimules(c, entree, appels, urbaRejeu);
  const port = new PortFacturationMemoire(5000, () => INSTANT_BANC);
  const t0 = performance.now();
  const prealables = typeof (reels as Obj).prealablesReels === 'function' ? reels.prealablesReels(appeler) : undefined;
  const r = await executerMission({
    devis, validation, executeurs: reels.executeursReels({ appeler, adresse }), port, maintenant: INSTANT_BANC,
    delaiModuleMs: outilMission.DELAI_MODULE_MS, echeance: INSTANT_BANC + outilMission.DUREE_MAX_MISSION_MS,
    horloge: () => INSTANT_BANC + (performance.now() - t0),
    ...(prealables ? { prealables } : {}),
  });
  const dureeMs = Math.round(performance.now() - t0);
  const etapes = noterEtapes(r, devis.lignes.map((l) => String(l.code)), surPc);
  const d = (r.donneesLivrees ?? {}) as Record<string, Obj | undefined>;

  // Dossier banque du site, depuis la conversation (comme le bouton « Dossier banque ») : statut de la page de garde.
  let garde: MissionRejouee['mesures']['gardeDossierBanque'] = null;
  try {
    const blocs = blocsDuRapport(devis, r, { fictif: false, missionId });
    const projet = projetMissionDuRapport(r.donneesLivrees);
    const sortie = { status: 'ok', source: 'mission-carte', data: { kind: 'mission_carte_v1', operation: 'valider', simulation: false, ...(projet ? { projet_mission: projet } : {}), mimmoza_blocs: { version: 1, blocs } } };
    const conv: MessageProjet[] = [
      { role: 'user', text: `Fais-moi le dossier complet de ${adresse}` },
      { role: 'assistant', text: 'Mission exécutée.', status: 'complete', createdAt: '2026-12-09T10:00:00Z', blocs: { version: 1, blocs }, toolCalls: [{ id: 'tc', name: 'mission_carte', status: 'success', output: sortie }] } as MessageProjet,
    ];
    const textes = textesDuDocument(dossierBanqueDepuisProjet(donneesProjetDepuisConversation(conv), '2026-12-09')).join('\n');
    const m = /Statut du dossier : (bilan calculé|bilan à compléter|bilan non renseigné)/.exec(textes);
    garde = (m?.[1] ?? null) as typeof garde;
  } catch { garde = null; }

  return {
    cas: c.cle, entree, adresseReelle: entree === 'parcours' && !!c.adresse_reelle, statutMission: r.statut, etapes,
    mesures: { sdpM03: nb(d.M03?.sdp_brute_m2), prixNeufM05: nb(d.M05?.prixNeufM2), gardeDossierBanque: garde },
    adresseValidee: adresse, journal: r.journal, appels, dureeMs, question: r.saisie?.question ?? null,
  };
}

// ── Constats (preuves vérifiées) ─────────────────────────────────────────────

export function lireConstats(racine = RACINE): { constats: Constats; surPc: string[] } {
  const k = lireJson(join(FIXTURES, 'constats.json')) as Record<string, Obj>;
  const moteur = existsSync(join(FIXTURES, String(k.moteur_prouve.preuve))) ? lireJson(join(FIXTURES, String(k.moteur_prouve.preuve))) : {};
  const fichier = (rel: unknown, texte?: unknown) => {
    const p = join(racine, String(rel));
    return existsSync(p) && (typeof texte !== 'string' || readFileSync(p, 'utf8').includes(texte));
  };
  return {
    constats: {
      moteurProuve: moteur.statut === 'termine' && obj(moteur.ifc).valide === true && (nb(obj(moteur.chiffrage).totalHT) ?? 0) > 0,
      codeDpgfBilan: fichier(k.code_dpgf_bilan.preuve_fichier),
      codeRendus: fichier(k.code_rendus.preuve_fichier, k.code_rendus.preuve_texte),
    },
    surPc: (k.executants_sur_pc.valeur as string[]) ?? [],
  };
}

export function tailleFixtures(): number {
  const t = (p: string): number => statSync(p).isDirectory() ? readdirSync(p).reduce((s, x) => s + t(join(p, x)), 0) : statSync(p).size;
  return t(FIXTURES);
}

// ── Banc ─────────────────────────────────────────────────────────────────────

export interface ResultatBanc {
  readonly banc: string;
  readonly instant: string;
  readonly grille: string;
  readonly modulesOuverts: readonly string[];
  readonly constats: Constats;
  readonly missions: readonly DetailMission[];
  readonly score: Score;
}

export async function lancerBanc(o: { urbaRejeu?: string | null } = {}): Promise<ResultatBanc> {
  const cas = (lireJson(join(FIXTURES, 'parcelles.json')).cas as CasBanc[]);
  const { constats, surPc } = lireConstats();
  const log = console.log;
  console.log = () => {}; // le moteur DVF écrit une ligne par commune lue : sortie du banc lisible
  const missions: DetailMission[] = [];
  try {
    for (const c of cas) {
      missions.push(await rejouer(c, 'parcours', surPc, o.urbaRejeu ?? null));
      missions.push(await rejouer(c, 'identifiant', surPc, o.urbaRejeu ?? null));
    }
  } finally { console.log = log; }
  const ouverts = MODULES_MISSION.filter((m) => m.statutOffre === 'disponible').map((m) => String(m.code));
  return {
    banc: 'parcours-banc-1', instant: new Date(INSTANT_BANC).toISOString(), grille: VERSION_GRILLE, modulesOuverts: ouverts, constats,
    missions, score: calculerScore(missions, constats, ouverts),
  };
}

const SIGLE: Record<NoteEtape, string> = { reussi: 'OK', question: '?', echec: 'X', hors_mission: '-', pc_albe: 'PC', non_rejouable: 'nr' };

export function tableauEtapes(r: ResultatBanc): string {
  const cols = r.missions.map((m) => `${m.cas}/${m.entree === 'parcours' ? 'adr' : 'idu'}`);
  const l = [`Module | ${cols.join(' | ')}`, `---|${cols.map(() => '---').join('|')}`];
  for (const code of MODULES_PARCOURS) l.push(`${code} | ${r.missions.map((m) => SIGLE[m.etapes.find((e) => e.code === code)?.note ?? 'hors_mission']).join(' | ')}`);
  l.push(`mission | ${r.missions.map((m) => m.statutMission).join(' | ')}`);
  return l.join('\n') + `\nLégende : ${Object.entries(SIGLE).map(([k, v]) => `${v} = ${LIBELLE_NOTE[k as NoteEtape]}`).join(' · ')}`;
}

async function principal(): Promise<void> {
  const argv = process.argv.slice(2);
  const val = (k: string) => { const i = argv.indexOf(k); return i >= 0 ? argv[i + 1] ?? null : null; };
  const r = await lancerBanc({ urbaRejeu: val('--urba-rejeu') ? resolve(val('--urba-rejeu')!) : null });
  const sortie = val('--sortie');
  if (sortie) writeFileSync(resolve(sortie), JSON.stringify(r, null, 1));
  if (argv.includes('--json')) { console.log(JSON.stringify(r, null, 1)); return; }
  console.log(`Banc « Parcours complet » — grille ${r.grille} — modules ouverts : ${r.modulesOuverts.join(', ')}\n`);
  console.log(tableauEtapes(r));
  console.log('\nRaisons (parcours par adresse) :');
  for (const m of r.missions.filter((x) => x.entree === 'parcours')) {
    for (const e of m.etapes.filter((x) => (MODULES_PARCOURS as readonly string[]).includes(x.code) && x.note !== 'reussi' && x.note !== 'hors_mission')) console.log(`  ${m.cas} ${e.code} [${LIBELLE_NOTE[e.note]}] ${String(e.raison ?? '').slice(0, 220)}`);
  }
  console.log(`\nScore « Parcours complet » : ${String(r.score.total).replace('.', ',')} / 100\n`);
  console.log(tableauScore(r.score));
  if (sortie) console.log(`\nDétail JSON : ${resolve(sortie)}`);
}

if (process.argv[1] && import.meta.url.toLowerCase() === pathToFileURL(resolve(process.argv[1])).href.toLowerCase()) await principal();
