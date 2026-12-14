// supabase/functions/_shared/dvf/lectureCommuneGeoDvf.ts
// =============================================================================
// NEUF-CARREZ-1 (14/12/2026) — lecture des fichiers geo-dvf COMMUNAUX (un par année), sortie de
// dvf-comparables-v1/handler.ts (`lireLignesDvf`, MARCHE-1 / MARCHE-2) SANS changement de comportement, pour être
// réutilisée par l'étude de marché (complément « neuf » par la surface Carrez, _shared/marche/neufCarrez.ts) au lieu
// d'une nouvelle requête. `fetchFn` et la date du jour sont injectés (tests hors réseau).
// Source : https://files.data.gouv.fr/geo-dvf/latest/csv/<année>/communes/<dép>/<commune>.csv — Licence Ouverte 2.0.
// =============================================================================

export const DVF_CSV_BASE = "https://files.data.gouv.fr/geo-dvf/latest/csv";

/** CSV geo-dvf (sans guillemets, vérifié) → lignes (même découpage que dvf-comparables-v1 depuis MARCHE-1). */
export function parseCSV(csvText: string): Array<Record<string, string>> {
  const lines = csvText.split("\n").filter((l) => l.trim());
  if (lines.length < 2) return [];
  const headers = lines[0].split(",").map((h) => h.trim());
  const rows: Array<Record<string, string>> = [];
  for (let i = 1; i < lines.length; i++) {
    const values = lines[i].split(",");
    const row: Record<string, string> = {};
    for (let j = 0; j < headers.length; j++) row[headers[j]] = (values[j] ?? "").trim();
    rows.push(row);
  }
  return rows;
}

export interface LectureCommuneGeoDvf {
  rows: Array<Record<string, string>>;
  anneesLues: number[];
  /** 404 : millésime sans aucune vente (ou non publié). */
  anneesVides: number[];
  /** Panne réelle (HTTP ≠ 404, délai, réseau). */
  anneesEchouees: string[];
}

/**
 * Lit les fichiers geo-dvf de la commune (un par année) couvrant au moins `moisMin` mois avant aujourd'hui.
 * MARCHE-2 : la période du moteur part de la DERNIÈRE date des données (DVF publiée avec ~6 à 12 mois de retard) :
 * on lit 12 mois de plus que demandé, sinon le début de la période tomberait dans un millésime non lu.
 * Lève seulement si AUCUN millésime n'a pu être lu et qu'au moins un a échoué (panne de la source).
 */
export async function lireLignesGeoDvfCommune(
  dvfCode: string,
  moisMin: number,
  deps: { fetchFn?: typeof fetch; aujourdhui?: Date } = {},
): Promise<LectureCommuneGeoDvf> {
  const fetchFn = deps.fetchFn ?? ((...a: Parameters<typeof fetch>) => fetch(...a));
  const maintenant = deps.aujourdhui ? new Date(deps.aujourdhui.getTime()) : new Date();
  const dep = dvfCode.slice(0, 2);
  const dateLimit = new Date(maintenant.getTime());
  dateLimit.setMonth(dateLimit.getMonth() - Math.max(moisMin, 1) - 12);
  const currentYear = maintenant.getFullYear();
  const startYear = Math.max(2014, dateLimit.getFullYear());
  const years: number[] = [];
  for (let y = currentYear; y >= startYear; y--) years.push(y);

  let allRows: Array<Record<string, string>> = [];
  const anneesLues: number[] = [];
  const anneesVides: number[] = [];      // 404 : millésime sans aucune vente
  const anneesEchouees: string[] = [];   // panne réelle

  for (const year of years) {
    const url = `${DVF_CSV_BASE}/${year}/communes/${dep}/${dvfCode}.csv`;
    try {
      const resp = await fetchFn(url, { signal: AbortSignal.timeout(12000) });
      if (resp.ok) {
        const txt = await resp.text();
        allRows = allRows.concat(parseCSV(txt));
        anneesLues.push(year);
      } else if (resp.status === 404) {
        anneesVides.push(year);
      } else {
        anneesEchouees.push(`${year}:HTTP ${resp.status}`);
      }
    } catch (e) {
      anneesEchouees.push(`${year}:${e instanceof Error ? e.name : "erreur"}`);
    }
  }

  console.log(
    `[dvf] ${dvfCode} — lues : ${anneesLues.join(", ") || "aucune"}` +
    `${anneesVides.length ? ` · sans donnée : ${anneesVides.join(", ")}` : ""}` +
    `${anneesEchouees.length ? ` · ÉCHECS : ${anneesEchouees.join(", ")}` : ""}` +
    ` · lignes : ${allRows.length}`,
  );

  if (anneesLues.length === 0 && anneesEchouees.length > 0) {
    throw new Error(`source geo-dvf injoignable pour ${dvfCode} (${anneesEchouees.join(", ")})`);
  }
  return { rows: allRows, anneesLues, anneesVides, anneesEchouees };
}
