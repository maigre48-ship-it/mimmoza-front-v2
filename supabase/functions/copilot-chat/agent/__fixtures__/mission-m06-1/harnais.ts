// supabase/functions/copilot-chat/agent/__fixtures__/mission-m06-1/harnais.ts
// =============================================================================
// MISSION-M06-1 — rejoue la mission à la carte RÉELLE (executeursReels + prealablesReels + executerMission, port de
// facturation en mémoire) sur les fixtures RÉELLES copiées de parcours-banc-4 (cas.json, urbanisme/, georisques/).
// Le code est chargé depuis `racine` (import dynamique) : le même harnais rejoue la branche ET le code d'avant
// (7b779372, extrait par `git archive`) pour figer `eteint-avant.json`. Aucun réseau, aucun modèle, aucune dépense.
// Outils simulés : comme le banc parcours-banc-4 (outilsSimules) ; DVF non rejoué ici (M05 hors devis).
// Jamais importé par index.ts (absent de la copie déployée).
// =============================================================================
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj => (v && typeof v === 'object' && !Array.isArray(v) ? v as Obj : {});
export const ICI = dirname(fileURLToPath(import.meta.url));
const lire = (f: string): Obj => JSON.parse(readFileSync(join(ICI, f), 'utf8')) as Obj;
export const INSTANT = Date.parse('2026-12-10T08:00:00Z');
export const SELECTION = ['M01', 'M03', 'M04', 'M06', 'M13'] as const;

export interface Cas { cle: string; idu: string; insee: string; commune: string; contenance_m2: number | null; point: { lat: number; lon: number } | null; adresse_reelle: string | null; adresse_rejeu: string | null; jeu: string; section: string | null; numero: string | null }
export const CAS = (): Cas[] => (lire('cas.json').cas as Cas[]);

export function outils(c: Cas, transformer: (s: Obj) => Obj = (s) => s): (nom: string, input: Obj) => Promise<{ status: string; source?: string; message?: string; data?: Obj }> {
  return async (nom) => {
    if (nom === 'get_parcelle_depuis_adresse') {
      return { status: 'ok', source: 'fixture parcours-banc-4 (cas.json)', data: {
        adresse: { libelle: c.adresse_reelle ?? c.adresse_rejeu ?? c.idu, commune: c.commune },
        parcelle: { idu: c.idu, contenance_m2: c.contenance_m2, section: c.section, numero: c.numero },
        a_utiliser_ensuite: { lat: c.point?.lat ?? null, lng: c.point?.lon ?? null, code_insee: c.insee },
      } };
    }
    if (nom === 'synthese_urbanisme') {
      const s = transformer(obj(lire(`urbanisme/${c.idu}.json`).synthese));
      const { blocContraintes } = await import(pathToFileURL(join(RACINE_COURANTE.v, 'supabase/functions/_shared/urbanisme/bloc.ts')).href);
      return { status: 'ok', source: 'fixture parcours-banc-4 (synthèse figée)', data: { ...s, summary: s.message_statut, bloc_affichage: blocContraintes(s as never) } };
    }
    if (nom === 'get_risks_georisques') {
      // Même mise en forme que le banc parcours-banc-4 (outilsSimules).
      const g = obj(lire(`georisques/${c.idu}.json`).reponses);
      const rep = (k: string) => obj(obj(g[k]).reponse);
      const sis = (rep('zonage_sismique').data as Obj[] | undefined)?.find((x) => x.code_insee === c.insee) ?? (rep('zonage_sismique').data as Obj[] | undefined)?.[0];
      const radon = (rep('radon').data as Obj[] | undefined)?.[0];
      return { status: 'ok', source: 'fixture parcours-banc-4 (Géorisques)', data: { point_origine: 'cadastre', categories: [], faits: { seisme: { zone: sis?.zone_sismicite ?? null }, radon: { classe_potentiel: radon?.classe_potentiel ?? null } } } };
    }
    return { status: 'error', source: 'harnais', message: `outil « ${nom} » non rejoué dans ce test (aucune donnée inventée)` };
  };
}

const RACINE_COURANTE = { v: '' };

export interface Rejeu { premier: Obj; final: Obj | null; journal: string[]; statut: string; saisie: Obj | null; m03: Obj | null; m06: Obj | null; blocsM03: string[]; blocsM06: string[] }

/** Rejoue un cas. `question` : option m06Question (absente = défaut de la branche, interrupteur lu dans l'environnement). */
export async function rejouer(racine: string, c: Cas, o: { question?: boolean; reponse?: string; synthese?: (s: Obj) => Obj } = {}): Promise<Rejeu> {
  RACINE_COURANTE.v = racine;
  const imp = (p: string) => import(pathToFileURL(join(racine, 'supabase/functions', p)).href);
  const reels = await imp('copilot-chat/agent/mission-carte-reels.ts');
  const ex = await imp('_shared/mission-carte/execution.ts');
  const { calculerDevisMission } = await imp('_shared/billing/mission.ts');
  const appeler = outils(c, o.synthese);
  const adresse = c.adresse_reelle ?? c.adresse_rejeu ?? c.idu;
  const q = o.question !== undefined ? { m06Question: o.question } : {};
  const devis = calculerDevisMission(SELECTION.map((code) => ({ code })), { maintenant: INSTANT });
  const rendus = new Map<string, Obj>();
  const bruts = reels.executeursReels({ appeler, adresse, urbaChiffres: false, plafondSaisi: false, ...q }) as Record<string, (x: unknown) => Promise<Obj>>;
  const executeurs = Object.fromEntries(Object.entries(bruts).map(([k, f]) => [k, async (x: unknown) => { const r = await f(x); rendus.set(k, r); return r; }]));
  const prealables = reels.prealablesReels(appeler, { urbaChiffres: false, ...q });
  const port = new ex.PortFacturationMemoire(5000, () => INSTANT);
  const commun = { devis, executeurs, port, maintenant: INSTANT, prealables };
  const validation = { missionId: `m06-${c.cle}`, selection: devis.lignes.map((l: Obj) => l.code), totalJetons: devis.total_jetons, versionGrille: devis.version_grille, empreinteCatalogue: devis.empreinte_catalogue, adresse };
  const r1 = await ex.executerMission({ ...commun, validation }) as Obj;
  let r: Obj = r1;
  let final: Obj | null = null;
  if (o.reponse !== undefined && r1.statut === 'en_attente_saisie') {
    const saisie = await imp('copilot-chat/agent/mission-carte-saisie.ts');
    const champ = String(obj(r1.saisie).champ);
    const valeur = saisie.valeurDuChamp(champ, o.reponse);
    if (valeur !== null) {
      const livres = new Map([...rendus].filter(([k]) => port.etat(k)?.statut === 'livre'));
      // Données de reprise relues comme en base (JSON).
      const saisies = JSON.parse(JSON.stringify({ [champ]: valeur }));
      r = await ex.reprendreMission({ ...commun, saisies, livres }) as Obj;
      final = r;
    }
  }
  const textes = (code: string) => ((obj(rendus.get(code)).blocs as Obj[] | undefined) ?? []).map((b) => String(b.markdown ?? b.type));
  const dl = obj(r.donneesLivrees);
  return {
    premier: { statut: r1.statut, journal: r1.journal, bilan: r1.bilan, saisie: r1.saisie ?? null, donneesLivrees: r1.donneesLivrees ?? null, emissions: r1.emissions },
    final: final ? { statut: final.statut, journal: final.journal, bilan: final.bilan, saisie: final.saisie ?? null, donneesLivrees: final.donneesLivrees ?? null, emissions: final.emissions } : null,
    journal: [...(r1.journal as string[]), ...(final ? final.journal as string[] : [])], statut: String(r.statut), saisie: (r.saisie as Obj | undefined) ?? null,
    m03: (dl.M03 as Obj | undefined) ?? null, m06: (dl.M06 as Obj | undefined) ?? null, blocsM03: textes('M03'), blocsM06: textes('M06'),
  };
}
