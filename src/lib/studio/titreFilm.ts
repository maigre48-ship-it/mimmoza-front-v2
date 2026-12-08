// src/lib/studio/titreFilm.ts
// =============================================================================
// FILM-EDITEUR-1 (08/12/2026) — titre d'un scénario de film accordé EN DIRECT dans l'éditeur de la carte « Scénario du
// film » (site), quand l'utilisateur change la durée d'un plan (donc la durée totale) ou le format.
//
// `titreAccorde` est une COPIE À L'IDENTIQUE de la règle serveur FILM-TITRE-1
// (supabase/functions/copilot-chat/agent/studio-films.ts, non modifié) : seuls la durée et le format ÉCRITS dans le titre
// sont remplacés par ceux du scénario ; un titre sans durée ni format ne change jamais ; un titre déjà juste ressort
// identique (même objet) ; un résultat de plus de TITRE_MAX caractères garde le titre d'origine.
// La concordance (même code, mêmes résultats) est garantie par src/lib/studio/titreFilm.test.ts.
// ⚠️ Toute modification de la règle doit être faite DES DEUX CÔTÉS (le test de concordance échoue sinon).
// =============================================================================
import { TITRE_MAX, type ScenarioFilm } from './scenarioFilm.ts';

const secondes = (x: number): string => `${String(x).replace('.', ',')} s`;
/** Durée écrite dans un titre (« de 20 s », « 45 secondes », « 1 min ») ; le nombre n'est jamais pris dans « 9:16 ». */
const RE_DUREE_TITRE = /(?<![\d:.,])(\d+(?:[.,]\d+)?)\s*(secondes?|sec|s|minutes?|min)(?![\p{L}\d])/u;
/** Format écrit dans un titre (« 9:16 », « 16:9 », « 1:1 »). */
const RE_FORMAT_TITRE = /(?<![\d:])(16:9|9:16|1:1)(?![\d:])/;

/** PUR — copie à l'identique de `titreAccorde` (serveur, FILM-TITRE-1). */
export function titreAccorde(s: ScenarioFilm): ScenarioFilm {
  let titre = s.titre;
  const d = RE_DUREE_TITRE.exec(titre);
  if (d) {
    const enMinutes = /^min/.test(d[2]);
    const annonce = Number(d[1].replace(',', '.')) * (enMinutes ? 60 : 1);
    if (Math.abs(annonce - s.duree_s) > 0.05) {
      const juste = enMinutes && s.duree_s % 60 === 0 ? `${s.duree_s / 60} min` : secondes(s.duree_s);
      titre = titre.slice(0, d.index) + juste + titre.slice(d.index + d[0].length);
    }
  }
  const f = RE_FORMAT_TITRE.exec(titre);
  if (f && f[1] !== s.format) titre = titre.slice(0, f.index) + s.format + titre.slice(f.index + f[1].length);
  return titre === s.titre || titre.length > TITRE_MAX ? s : { ...s, titre };
}

/**
 * PUR — FILM-EDITEUR-1 : scénario retouché dans l'éditeur, titre accordé en direct.
 *   · `recu`  : le scénario reçu du serveur (même onglet) ; `avant` : le scénario affiché avant la retouche ;
 *     `apres` : le scénario retouché (durée, format, plan…).
 *   · Tant que le titre affiché est celui que la règle tire du titre REÇU (titre non retouché à la main), on repart du
 *     titre reçu : un aller-retour (20 s → 30 s → 20 s, 9:16 → 16:9 → 9:16, 1 min → 65 s → 1 min) rend exactement le
 *     titre reçu, et la carte redevient « non retouchée ».
 *   · Sinon (titre changé par ailleurs), on repart du titre affiché, avec la même règle.
 * Dans les deux cas : la règle serveur seule (titreAccorde) ; titre sans durée ni format = jamais modifié.
 */
export function titreEnDirect(recu: ScenarioFilm | undefined, avant: ScenarioFilm, apres: ScenarioFilm): ScenarioFilm {
  const derive = recu !== undefined && avant.titre === titreAccorde({ ...avant, titre: recu.titre }).titre;
  const base = derive && apres.titre === avant.titre ? recu.titre : apres.titre;
  const r = titreAccorde(base === apres.titre ? apres : { ...apres, titre: base });
  return r.titre === apres.titre ? apres : { ...apres, titre: r.titre };
}
