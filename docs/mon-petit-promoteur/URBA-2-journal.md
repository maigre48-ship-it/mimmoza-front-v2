# URBA-2 « amener l'urbanisme de 85 % à 100 % » — journal

Suite d'URBA-1 (lu en premier : `docs/mon-petit-promoteur/URBA-1-journal.md`). Demande d'Albé le 02/12 à 11 h 07 :
« ok la suite pour atteindre 100 % ». Site : branche `urba-1` (worktree `C:\Users\maigr\Dev\mimmoza-front-v2-urba`).
Studio : branche `urba-1` créée sur `mpp-integration-4` (c1a3ba7). Rien n'est poussé, déployé ni appliqué en base. Aucun
appel au modèle. L'interrupteur `COPILOT_SYNTHESE_URBANISME` reste ÉTEINT (golden éteint inchangé, sans régénération).

## 0. Fil de l'eau (UTC, 02/12/2026)

- 10:08 PC joint. Le proxy de la VM et celui du conteneur refusent toujours GPU, API Carto, Géorisques. En revanche,
  l'outil de LECTURE WEB du conteneur (résumé d'une page par un petit modèle, pas la réponse brute) atteint API Carto,
  l'API du GPU, Géorisques et la Géoplateforme : il a servi à VÉRIFIER les 6 IDU, les zones et quelques attributs réels
  (§ 2), jamais à collecter les réponses brutes.
- 10:12-10:35 Vérifications réelles (IDU, zone, document, SUP, historique GPU, Géorisques, BD TOPO) ; écriture de
  `scripts/urbanisme/collecter-reel.mjs`, déposé dans le worktree à 10:35 pour qu'Albé puisse le lancer tout de suite.
- 10:35-11:05 Modules purs URBA-2 (graphiques, procédures, OAP, gabarit, voirie, enveloppe, versStudio, compléments,
  rejeu), lecture ciblée sortie de plu-reglement-v1 dans un module partagé, contrat d'échange (site et Studio), tests.
- 11:05-11:50 Tests (§ 6). Trois corrections faites pendant les essais : OAP (le sommaire ne doit pas être pris pour la
  section, mots entiers), nature « continuités écologiques » (coquille réelle « constinuités » dans le libellé de Paris),
  extraction PDF sous Node (pdfjs-dist 6 attend `DOMMatrix`, et `destroy` est sur la tâche de chargement).
- 11:44 Commit Studio. ⚠ Le premier essai d'`update-ref` sur le montage a laissé DEUX verrous VIDES dans
  `C:\Users\maigr\Dev\mimmozia-studio\.git` (suppression et déplacement refusés depuis la VM) : à retirer par Albé (§ 9).
  La branche a ensuite été écrite sans verrou (fichier de référence créé directement), contrôle SHA-1 fait.
- 11:55 Les fichiers réels ne sont PAS encore collectés (`C:\Users\maigr\Dev\_urba-reel` absent à 11:54) : le rejeu a été
  validé de bout en bout dans la VM sur un dossier fabriqué (extraits réels + PDF généré, § 3.3). Résultats réels : § 3.4.

## 1. Ce qui a été fait, point par point

| Point du lot | Fait | Fichiers |
|---|---|---|
| Collecte réelle (PC) | Script Node sans paquet : cadastre, API Carto GPU (au point et sur le contour), API GPU (historique, détails, PDF du règlement et des OAP), Géorisques (13 points d'accès, dont le rapport à l'adresse), BD TOPO (voies), parcelles voisines, Mérimée. Manifeste avec URL, date, source, statut HTTP, taille, SHA-256. 6 parcelles vérifiées. | `scripts/urbanisme/collecter-reel.mjs` |
| Rejeu hors ligne | Réponses brutes → entrée de la synthèse par les MÊMES fonctions que les fonctions Edge (choix de pièce, lecture ciblée de plu-reglement-v1, catégorie SUP, Mérimée) ; texte des PDF par pdfjs-dist (déjà installé) mis en cache ; synthèse JSON + document Markdown + bilan. | `_shared/urbanisme/rejeu.ts`, `scripts/urbanisme/essai-reel-urba.ts`, `_shared/documents/lectureReglementPages.ts` |
| 1. Valeur des règles graphiques | Valeur lue SEULEMENT si `libelle` ou `txt` l'écrit (hauteur en m, R+n, recul, pleine terre ; cote NGF citée, jamais convertie) ; sinon « reporté au document graphique, valeur à lire sur le plan » + pièce graphique publiée (lien). Emplacement réservé (n°, bénéficiaire, objet si écrits), EBC, linéaire commercial, OAP, patrimoine/continuités. Valeurs lues prises dans l'enveloppe (jamais pour relever une hauteur). | `_shared/urbanisme/graphiques.ts` ; `gpu-parcelle-v1` relaie désormais `txt`, `nomfic`, `urlfic` |
| 1. Zonage PPR rouge / bleu | Géorisques ne publie pas le zonage réglementaire (vérifié : aucune couche de zonage réglementaire dans le WFS Géorisques, l'API ne donne que périmètre et statut). Lu dans les assiettes de SUP **PM1** (PPRN/PPRI) et **PM3** (PPRT) du GPU quand le nom de l'assiette l'écrit (« Zone rouge », « zone R1 »…) ; sinon « couleur de zone à lire sur la carte réglementaire du PPR ». Rapport Géorisques à l'adresse : inondation « Risque Existant » → PPRI « à vérifier ». | `_shared/urbanisme/risques.ts` ; `servitudes-gpu-v1` relaie `nom_assiette` |
| 2. OAP | Périmètres d'OAP publiés sur la parcelle (prescriptions, informations) ; pièce OAP du document (détails GPU) ; si la pièce est lue : pages de l'OAP nommée et orientations principales citées MOT POUR MOT avec leur page ; sinon titre + lien + point non résolu. Aucun périmètre : la pièce est signalée (OAP thématiques), jamais « aucune OAP ». | `_shared/urbanisme/oap.ts` |
| 3. Procédures | Liste OFFICIELLE du GPU (`/api/document?partition=`) + détails (`typeproc`, `typeproc_title`) : version en vigueur, historique par version, version publiée non approuvée ou non en vigueur → « procédure publiée en cours », décalage entre la version du zonage au point et la version en vigueur. Limite écrite : une procédure prescrite non publiée n'y figure pas. | `_shared/urbanisme/procedures.ts` |
| 4. Enveloppe plus juste | Façade sur rue identifiée (axe BD TOPO parallèle à moins de demi-chaussée + 8 m, extérieur ; sentiers, souterrains, fictifs exclus) ; largeur de voie entre alignements estimée au cadastre (parcelle d'en face), sinon chaussée BD TOPO dite MINORANTE ; reculs PAR ARÊTE (voie sur la façade, limites ailleurs) ; hauteur relative à la voie (« H ≤ L », « H ≤ L + 2 m », « H ≤ 1,5 L », forme rédigée) quand la règle est écrite ; bandes de constructibilité (épannelage) avec emprise et niveaux par bande ; au-delà d'une bande sans hauteur lue : NON compté. Polygone de l'emprise en WGS 84. Sans compléments : calcul d'URBA-1 inchangé (test). | `_shared/urbanisme/voirie.ts`, `gabarit.ts`, `enveloppe.ts` |
| 5. Studio | Champ FACULTATIF `enveloppe` (type `EnveloppeV2`) du contrat `mimmoza-projet-v2`, identique dans les deux dépôts ; la synthèse produit `enveloppe_studio` ; `projetDepuisPromoteur` le transmet. Studio : `src/core/foncier/enveloppeReglementaire.ts` contrôle les bâtiments (hors reculs, emprise totale, hauteur, niveaux, bandes) et contraint une variante. | site : `mimmozaProjetV2.ts`, `projetPromoteur.ts`, `_shared/urbanisme/versStudio.ts` ; Studio : `mimmozaProjetV2.ts`, `src/core/foncier/enveloppeReglementaire.ts` |
| Chat (production) | `plu-reglement-v1` action « synthese » interroge les compléments (historique et détails GPU, BD TOPO, parcelles voisines, rapport Géorisques ; 6 s par source, échec → « non vérifié ») puis calcule. **copilot-chat : aucun nouvel appel, aucun nouveau module.** | `plu-reglement-v1/index.ts`, `_shared/urbanisme/complements.ts` |
| Honnêteté | Jamais « conforme » (test sur le document et le contrôle Studio : « aucun dépassement détecté ») ; enveloppe Studio refusée par le contrat si elle se dit autre chose qu'« estime » / indicative ; statut « insuffisant » → pas d'enveloppe Studio. | — |

## 2. Collecte réelle — les 6 parcelles (vérifiées le 02/12/2026)

IDU et zone vérifiés dans l'API Carto (cadastre au point, `gpu/zone-urba`, `gpu/document`, `gpu/municipality`) et l'API
du GPU. Le point est À L'INTÉRIEUR de la parcelle (c'est lui qui a donné l'IDU).

| Clé | Cas exigé | IDU | Point (lon, lat) | Vérifié |
|---|---|---|---|---|
| `ascain-uc` | Ascain, zone UC, PPRI et ABF | **64065000AP0350** (1 487 m²) | -1.6245, 43.3468 | Zone **UC**, PLU 64065_PLU_20230204 ; 3 assiettes **AC1** (Pont sur la Nivelle, Maison Earle, Église de l'Assomption) ; rapport Géorisques : inondation « Risque Existant » à l'adresse ; GASPAR ne cite AUCUN PPR pour Ascain (risques : inondation, crue torrentielle, séisme, feu de forêt, rupture de barrage, TMD) → le « PPRI » sera « à vérifier », pas « constaté » ; aucune prescription graphique au point |
| `paris-ug` | Grande ville, PLU complexe | **75111000BL0012** (184 m², Paris 11e) | 2.3790, 48.8590 | Zone **UG**, PLU bioclimatique 75056_PLU_20260616 ; prescription « Hauteur plafond » (typepsc 39, `txt` vide : valeur au plan) |
| `lyon-plui` | PLUi intercommunal | **69383000EM0156** (4 696 m², Lyon 3e) | 4.8590, 45.7605 | Zone **UPr1**, PLU-H de la Métropole de Lyon 200046977_PLUI_20261103 ; 20 versions publiées depuis 2021 (historique GPU) |
| `ladapeyre-rnu` | Commune au RNU | **23102000AW0034** (4 850 m²) | 2.05, 46.25 | `is_rnu: true`, aucun document au point |
| `riguepeu-cc` | Carte communale | **323430000D0002** (5 208 m²) | 0.3308, 43.6602 | Document **CC** 32343_CC_20161219 en vigueur (DU_32343), un secteur de carte communale couvre le point |
| `saint-cloud` | Saint-Cloud | **92064000AH0545** (2 191 m²) | 2.2193, 48.8448 | Zone **UA**, PLU 92064_PLU_20120705 (règlement aussi publié sur saintcloud.fr, champ `urlfic`) |

Pour une AUTRE parcelle : Albé lit l'IDU sur cadastre.gouv.fr ou le Géoportail (clic sur la parcelle → « Identifiant »,
14 caractères : INSEE 5 + préfixe 3 + section 2 + numéro 4), ou lance le script avec `--lon --lat` : il lit l'IDU au
point et le compare (`idu_au_point` du manifeste).

Constat utile : `georisques.gouv.fr/api/v1/ppr` et `api/v2/gaspar/ppr` ont répondu « client_error » à l'outil de lecture
(probablement point d'accès retiré pour v1, jeton requis pour v2) : la collecte enregistre leur statut HTTP. Si v2 exige un
jeton, `ppr-detail-v1` est lui aussi touché EN PRODUCTION — à vérifier dans ses journaux.

## 3. Rejeu hors ligne

### 3.1 Chaîne
```
_urba-reel\<idu>\manifest.json + *.json + *.pdf  (collecte sur le PC)
  └─ essai-reel-urba.ts : PDF → pages (pdfjs-dist, cache <nom>.pages.json)
       └─ _shared/urbanisme/rejeu.ts : entreeDepuisDossier
            ├─ zonage / prescriptions : mise en forme de gpu-parcelle-v1
            ├─ servitudes : servitudes-gpu-v1/logique.ts (categorieServitude)
            ├─ règlement : gpuReglement.ts (pièce) + lectureReglementPages.ts (= code de plu-reglement-v1)
            ├─ Mérimée : patrimoine-merimee-v1/logique.ts (normaliserLigne), abords 500 m
            └─ compléments : historique et détails GPU, BD TOPO, voisines, OAP lues, rapport Géorisques
       └─ construireSynthese → synthese.json, synthese.md, essai-reel-bilan.md
```
Écarts assumés (écrits dans chaque `synthese.md`) : `risques-v1` et `ppr-detail-v1` ne sont pas rejoués eux-mêmes (leur
code est dans leur `index.ts`) — leurs champs utiles sont lus dans les réponses brutes ; un règlement en plusieurs pièces :
le chat demande laquelle lire, le rejeu prend la première du classement et le dit.

### 3.2 Lecture ciblée partagée
Le cœur de `actionGpu` (après la lecture des pages en cache) est DÉPLACÉ tel quel dans
`_shared/documents/lectureReglementPages.ts` ; `plu-reglement-v1` l'appelle (§ 4.1). Même module pour le rejeu.

### 3.3 Essai mécanique dans la VM (données FABRIQUÉES, pas un résultat réel)
Dossier fabriqué à partir des extraits réels d'Ascain et Ladapeyre (`fixtures/reel-20261202.ts`) et d'un PDF GÉNÉRÉ
(jsPDF) contenant le texte réel de la zone UC : `essai-reel-urba.ts` lit le PDF, choisit `64065_reglement_20230204.pdf`,
lit la zone UC (statut `pret`), extrait hauteur 7 m (UC 10), emprise 40 % (UC 9), retrait 3 m (UC 7), pleine terre 35 %
(UC 13), stationnement 2 places (UC 12), calcule une enveloppe partielle, lit l'historique GPU, constate AC1, argiles,
sismicité, radon ; Ladapeyre → RNU, insuffisant. Les numéros de page sont ceux du PDF fabriqué (sans valeur).

### 3.4 Résultats réels
**Non disponibles à la fin du lot** : `C:\Users\maigr\Dev\_urba-reel` n'existait pas à 11:54 UTC. Commandes § 10.1 puis
§ 10.2 ; le rejeu écrit `C:\Users\maigr\Dev\_urba-reel\essai-reel-bilan.md` (une ligne par parcelle) et, par parcelle,
`synthese.md` (document complet) et `synthese.json`. Un agent relancé exploitera ces fichiers (ils sont lisibles depuis la VM).

## 4. Blocs AVANT → APRÈS (fichiers existants)

### 4.1 `supabase/functions/plu-reglement-v1/index.ts`
AVANT (imports) :
```ts
import {
  assemblerTexte, estimerTokensTexte, listeArticles, plagesLisibles, resumeChapitres, selectionnerPages, semblerScanne,
  titresArticles,
} from '../_shared/documents/lectureCiblee.ts';
…
import { decouperCodeZone, enteteDecoupage } from '../_shared/documents/reglementIndices.ts';
import { joindreDispositionsCommunes, type ChampsDispositionsCommunes } from '../_shared/documents/dispositionsCommunes.ts';
…
import { blocContraintes } from '../_shared/urbanisme/bloc.ts';
```
APRÈS :
```ts
// URBA-2 : la lecture ciblée des pages (scanné, PLUi à indices, chapitre, dispositions communes) est dans un module PUR
// partagé avec le rejeu hors ligne (scripts/urbanisme/essai-reel-urba.ts).
import { lectureDepuisPages } from '../_shared/documents/lectureReglementPages.ts';
…
import { blocContraintes } from '../_shared/urbanisme/bloc.ts';
// URBA-2 : compléments (versions et procédures publiées, pièces, voirie BD TOPO, parcelles voisines, rapport Géorisques).
import { collecterComplements } from '../_shared/urbanisme/complements.ts';
```
AVANT (fin d'`actionGpu`, 88 lignes, + fonction locale `avecDispositionsCommunes`) :
```ts
  const pages = await lirePages(c);
  if (semblerScanne(pages)) {
    return { ...base, statut: 'zonage_seul', source, nb_pages: c.nb_pages, message: 'Règlement publié sous forme scannée …' };
  }
  const sel = selectionnerPages(pages, codeZone, maxCar);
  … (pages demandées, PLUi à indices, chapitre trop long, zone non repérée, PLU classique)
}
```
APRÈS (même code, déplacé TEL QUEL dans `_shared/documents/lectureReglementPages.ts`) :
```ts
  const pages = await lirePages(c);
  const demandees = Array.isArray(body.pages) ? (body.pages as unknown[]).map(Number) : [];
  return lectureDepuisPages({
    pages, codeZone, zone, maxCar, base, source, nbPages: c.nb_pages, fichier: { nom: f.nom, url: f.url },
    autresPieces: fichiers.filter((x) => x.url !== f.url).map((x) => x.nom), demandees,
    avertir: (m) => console.warn(`[plu-reglement] ${m}`),
  });
}
```
AVANT (action « synthese ») :
```ts
function actionSynthese(body: Record<string, unknown>): Record<string, unknown> {
  const e = body.entree as EntreeSynthese | undefined;
  if (!e || typeof e !== 'object' || typeof e.dateConsultation !== 'string' || !e.point) return { statut: 'erreur', message: 'entree de synthèse incomplète' };
  const synthese = construireSynthese(e);
  return { statut: 'pret', synthese, bloc: blocContraintes(synthese) };
}
…
      : body.action === 'synthese' ? actionSynthese(body)
```
APRÈS :
```ts
async function actionSynthese(body: Record<string, unknown>): Promise<Record<string, unknown>> {
  const e = body.entree as EntreeSynthese | undefined;
  if (!e || typeof e !== 'object' || typeof e.dateConsultation !== 'string' || !e.point) return { statut: 'erreur', message: 'entree de synthèse incomplète' };
  let entree = e;
  if (body.enrichir !== false && !e.complements && typeof e.point.lat === 'number' && typeof e.point.lon === 'number') {
    const doc = (e.reglement?.document ?? {}) as Record<string, unknown>;
    const zones = ((e.zonage?.data as Record<string, unknown> | undefined)?.zones ?? []) as Array<Record<string, unknown>>;
    const idurba = typeof doc.idurba === 'string' ? doc.idurba : typeof zones[0]?.document_urbanisme === 'string' ? zones[0].document_urbanisme as string : null;
    const insee = idurba ? /^(\d[0-9AB]\d{3}|\d{9})_/.exec(idurba)?.[1] ?? null : null;
    const partition = typeof doc.partition === 'string' ? doc.partition : insee ? `DU_${insee}` : null;
    const complements = await collecterComplements({
      fetch, partition, gpuId: typeof doc.gpu_id === 'string' ? doc.gpu_id : null, lon: e.point.lon, lat: e.point.lat, geometrie: e.parcelle?.geometrie ?? null,
    }).catch(() => null);
    if (complements) entree = { ...e, complements };
  }
  const synthese = construireSynthese(entree);
  return { statut: 'pret', synthese, bloc: blocContraintes(synthese) };
}
…
      : body.action === 'synthese' ? await actionSynthese(body)
```

### 4.2 `supabase/functions/_shared/urbanisme/synthese.ts`
AVANT :
```ts
import { calculerEnveloppe, type Enveloppe, type Geometrie } from './enveloppe.ts';

export const VERSION_SYNTHESE = 'urba-1' as const;
…
export interface ContrainteGraphique { nature: string; libelle: string; portee: string | null; codes: string | null; source: string }
…
  const graphiques: ContrainteGraphique[] = prescriptions.slice(0, 30).map((p) => {
    const libelle = txt(p.libelle) ?? 'Prescription sans libellé';
    return { nature: natureDePrescription(libelle), libelle, portee: txt(p.portee), codes: …, source: "Géoportail de l'urbanisme (prescriptions) via API Carto IGN" };
  });
  for (const g of graphiques) nonResolues.push({ sujet: `${g.nature} : ${g.libelle}`, raison: 'contrainte reportée au document graphique : emprise exacte et valeur à lire sur le plan', … });
…
  const enveloppe = regles.length ? calculerEnveloppe({ regles, surface_m2: e.parcelle?.surface_m2 ?? null, geometrie: e.parcelle?.geometrie ?? null }) : null;
…
  return {
    version: VERSION_SYNTHESE,
    …
    sources, mention: MENTION_LEGALE,
  };
```
APRÈS :
```ts
import { calculerEnveloppe, type Enveloppe, type Geometrie } from './enveloppe.ts';
import { lirePrescriptions, natureDePrescription as natureGraphique, piecesGraphiques, valeursPourCalcul, type ContrainteGraphique } from './graphiques.ts';
import { lireProcedures, type ProceduresDocument } from './procedures.ts';
import { oapApplicables, type OapApplicable } from './oap.ts';
import { extraireGabarit, type Gabarit } from './gabarit.ts';
import { identifierVoirie, type Voirie } from './voirie.ts';
import { enveloppeEchange, type EnveloppeEchange } from './versStudio.ts';

export type { ContrainteGraphique } from './graphiques.ts';
export const VERSION_SYNTHESE = 'urba-2' as const;
…   (SyntheseUrbanisme + procedures, oap, voirie, gabarit, enveloppe_studio ; EntreeSynthese + complements?: ComplementsUrbanisme)
  const graphiques: ContrainteGraphique[] = lirePrescriptions(prescriptions.slice(0, 30), plans);
  for (const g of graphiques) {
    nonResolues.push({ sujet: `${g.nature} : ${g.libelle}`, raison: g.statut === 'valeur_lue' ? `valeur lue dans les attributs du GPU (…) ; emprise exacte à lire sur le plan` : g.renvoi, … });
  }
…
  const procedures = lireProcedures(cx.documents_partition, cx.details_document, txt(zones[0]?.document_urbanisme));
  if (regime !== 'rnu') for (const a of procedures.alertes) nonResolues.push({ sujet: 'Procédure ou version du document', raison: a, … });
  const oap = oapApplicables({ perimetres: [...prescriptions, ...informations], pieces: piecesDoc, textes: cx.oap_textes });
  const voirie = identifierVoirie({ geometrie: e.parcelle?.geometrie ?? null, troncons: cx.troncons ?? null, voisines: cx.parcelles_voisines ?? null, idu: e.point.idu });
  const enveloppe = regles.length ? calculerEnveloppe({ regles, surface_m2: …, geometrie: …, voirie, gabarit, graphiques: valeursPourCalcul(graphiques) }) : null;
…
  const synthese: SyntheseUrbanisme = { version: VERSION_SYNTHESE, …, procedures, oap: oap.oap, voirie, gabarit, enveloppe_studio: null };
  synthese.enveloppe_studio = enveloppeEchange(synthese);
  return synthese;
```
`natureDePrescription` reste exporté (délègue à `graphiques.ts`). `documentMarkdown` : section 1 + versions et procédures,
section 3 + colonnes « Valeur » et « Où la lire » + sous-section OAP, section 5 + façade, hauteur sur voie, bandes. Les
titres « ## 1. » à « ## 7. » sont inchangés.

### 4.3 `supabase/functions/_shared/urbanisme/enveloppe.ts`
AVANT :
```ts
export function anneauMetres(g: Geometrie | null | undefined): Vec2[] | null {
  if (!g) return null;
  … projeter chaque anneau, garder le plus grand
}
…
export function calculerEnveloppe(p: { regles: readonly RegleExtraite[]; surface_m2: number | null; geometrie: Geometrie | null; hauteurEtageM?: number }): Enveloppe {
…
    else {
      const env = retraitParDemiPlans(anneau, recul);
      emprise.push({ regle: `Reculs : ${recul} m sur tout le pourtour (…)`, … });
      hypotheses.push(`Façade sur rue non identifiée : le recul le plus fort (${recul} m) est appliqué sur tout le pourtour — …`);
    }
```
APRÈS :
```ts
export function anneauMetres(g: Geometrie | null | undefined): Vec2[] | null {
  return anneauEtRepere(g)?.anneau ?? null;
}
export function anneauEtRepere(g): { anneau; lon0; lat0; kx; ky } | null { … même projection, repère rendu }
export function retraitParAretes(poly, distances): Vec2[] { … distance PAR ARÊTE, même méthode prudente }
export function couperDemiPlan(poly, f): Vec2[] { … }
…
export interface EntreeEnveloppe { regles; surface_m2; geometrie; hauteurEtageM?; voirie?: Voirie | null; gabarit?: Gabarit | null; graphiques?: … }
export function calculerEnveloppe(p: EntreeEnveloppe): Enveloppe {
…
    else if (fac) {                       // façade sur rue identifiée
      const distances = anneau.map((_, i) => (aretesFacade.has(i) ? rv?.valeur ?? 0 : rl?.valeur ?? 0));
      env = retraitParAretes(anneau, distances);
      …
    } else { … comportement d'URBA-1 inchangé (recul le plus fort sur tout le pourtour) }
…   + hauteur graphique, hauteur relative à la voie, bandes (épannelage), polygone WGS 84
```
`Enveloppe` reçoit `facade`, `reculs`, `bandes`, `hauteur_voie`, `polygone` (sans compléments : `facade: null`, `bandes: []`,
`reculs.mode: 'pourtour'` ; valeurs d'URBA-1 identiques, test « sans compléments »).

### 4.4 `supabase/functions/_shared/urbanisme/risques.ts`
AVANT :
```ts
  mentionsReglement?: ReadonlyArray<{ texte: string; page: number | null }>;
  dateConsultation: string;
}
…
  // Mentions du règlement (ex. secteur inondable indicé) : un PPRI non vu par GASPAR au point devient « à vérifier ».
```
APRÈS :
```ts
  mentionsReglement?: ReadonlyArray<{ texte: string; page: number | null }>;
  dateConsultation: string;
  /** URBA-2 — réponse brute de Géorisques « resultats_rapport_risque » (statut du risque À L'ADRESSE), facultative. */
  rapportGeorisques?: unknown;
}
export function zonePprEcrite(texte: string): string | null { … « Zone rouge », « zone R1 », « Zone bleue B2 » … }
…
  // URBA-2 — zonage réglementaire publié en SUP (PM1 / PM3) sur la parcelle : constaté, avec la zone si elle est écrite.
  for (const s of sups.filter((x) => /^PM[13]$/i.test(String(x.categorie ?? '')))) { … }
  // URBA-2 — rapport Géorisques à l'adresse : inondation signalée au point → au moins « à vérifier ».
  …
  // Mentions du règlement (ex. secteur inondable indicé) : un PPRI non vu par GASPAR au point devient « à vérifier ».
```

### 4.5 `supabase/functions/gpu-parcelle-v1/index.ts`
AVANT :
```ts
        typepsc: s(p.typepsc),
        stypepsc: s(p.stypepsc),
        enjeu_probable: enjeuDe(lib),
…
    return { libelle: s(p.libelle), typeinf: s(p.typeinf), stypeinf: s(p.stypeinf) };
```
APRÈS :
```ts
        typepsc: s(p.typepsc),
        stypepsc: s(p.stypepsc),
        // URBA-2 : texte et pièce publiés (la VALEUR d'une hauteur ou d'un recul n'est lue que s'ils l'écrivent).
        txt: s(p.txt),
        nomfic: s(p.nomfic),
        urlfic: s(p.urlfic),
        enjeu_probable: enjeuDe(lib),
…
    return { libelle: s(p.libelle), typeinf: s(p.typeinf), stypeinf: s(p.stypeinf), txt: s(p.txt) };   // URBA-2 : txt (titre d'OAP…)
```

### 4.6 `supabase/functions/servitudes-gpu-v1/index.ts`
AVANT :
```ts
  PM3: 'Plan de prévention des risques miniers',
…
        type_assiette: prop(p, ['typeass', 'type']) ?? null,
```
APRÈS :
```ts
  // URBA-2 : PM3 = plans de prévention des risques TECHNOLOGIQUES (nomenclature CNIG ; jeux data.gouv.fr « Assiettes des
  // servitudes de la catégorie PM3 - Plan de prévention des risques technologiques »). L'ancien libellé (« miniers ») était faux.
  PM3: 'Plan de prévention des risques technologiques (PPRT)',
…
        type_assiette: prop(p, ['typeass', 'type']) ?? null,
        // URBA-2 : nom de l'assiette (porte parfois la zone réglementaire d'un PPR : « Zone rouge », « zone R1 »).
        nom_assiette: prop(p, ['nomass']) ?? null,
```
(Le libellé de PM2, « Risques technologiques / installations classées (PPRt) », semble lui aussi inexact — PM2 désigne
les servitudes autour des installations classées — NON modifié faute de vérification ; à confirmer.)

### 4.7 `supabase/functions/copilot-chat/agent/reponse-blocs.ts` (seule modification dans copilot-chat)
AVANT :
```ts
 * URBA-1 : bloc « contraintes réglementaires » de la sortie de synthese_urbanisme (version urba-1 seulement). Le bloc
…
  if (s.status !== 'ok' || d.version !== 'urba-1') return null;
```
APRÈS :
```ts
 * URBA-1 : bloc « contraintes réglementaires » de la sortie de synthese_urbanisme (versions urba-1 et urba-2). Le bloc
…
  if (s.status !== 'ok' || (d.version !== 'urba-1' && d.version !== 'urba-2')) return null;
```

### 4.8 `src/spaces/copilot/utils/exportCopilotPdf.ts`
AVANT :
```ts
  const annexeUrba = dUrba && dUrba.version === 'urba-1'
```
APRÈS :
```ts
  // URBA-2 : la synthèse porte la version « urba-2 » (champs ajoutés, tous facultatifs) ; une synthèse « urba-1 » déjà
  // enregistrée dans une conversation reste exportée.
  const annexeUrba = dUrba && (dUrba.version === 'urba-2' || (dUrba.version as string) === 'urba-1')
```

### 4.9 Contrat `mimmozaProjetV2.ts` (site `src/spaces/promoteur/shared/echangeStudio/` = Studio `src/core/echange/`, identiques)
AVANT :
```ts
  readonly rendu?: RenduV2;
}
…
  projet: [… 'omissions', 'brief', 'rendu'],
…
  rendu: ['vues', 'ambiance', 'saison'],
…
  verifier(o['rendu'], CLES['rendu']!, 'rendu.');
…
      ...(o['rendu'] === null || o['rendu'] === undefined ? {} : { rendu: renduProjet(o['rendu']) }),
```
APRÈS :
```ts
  readonly rendu?: RenduV2;
  /** URBA-2 — enveloppe réglementaire indicative ; FACULTATIVE (absente : copie validée identique à celle d'avant le lot). */
  readonly enveloppe?: EnveloppeV2;
}
…   (+ interfaces BandeEnveloppeV2, EnveloppeV2 ; + fonction enveloppeProjet : nature « estime », indicatif: true, bornes)
  projet: [… 'omissions', 'brief', 'rendu', 'enveloppe'],
…
  rendu: ['vues', 'ambiance', 'saison'],
  enveloppe: ['nature', 'calculeLe', 'zone', 'statut', 'emprise', 'empriseMaxM2', 'hauteurMaxM', 'niveauxMax', 'reculs', 'facade', 'bandes', 'sources', 'avertissements', 'indicatif'],
…
  verifier(o['rendu'], CLES['rendu']!, 'rendu.');
  verifier(o['enveloppe'], CLES['enveloppe']!, 'enveloppe.');
…
      ...(o['rendu'] === null || o['rendu'] === undefined ? {} : { rendu: renduProjet(o['rendu']) }),
      // URBA-2 : facultative, posée SEULEMENT si présente (même règle).
      ...(o['enveloppe'] === null || o['enveloppe'] === undefined ? {} : { enveloppe: enveloppeProjet(o['enveloppe']) }),
```
L'enveloppe n'entre PAS dans l'empreinte de contenu (comme `brief`, `rendu` et le contrôle : elle est recalculée).
Le manifeste des copies `docs/copies-studio/EMPREINTES.json` a été RÉÉCRIT par le script du Studio
(`node scripts/synchroniser-copies-site.mjs`, lancé depuis une extraction du Studio à 988056b : « 1 écart » en vérification
— ce fichier —, puis « 0 écrit, 0 écart ») : `commitStudio` 988056b…, empreinte du contrat 6b2afd52…, 84 600 octets.

### 4.10 `src/spaces/promoteur/shared/echangeStudio/projetPromoteur.ts`
AVANT :
```ts
  readonly logementsVises: number | null;
}
…
    extensionsV1: base?.extensionsV1 ?? { implantation: null, compositionArchitecture: null, volumeAiles: null },
  });
}
```
APRÈS :
```ts
  readonly logementsVises: number | null;
  /** URBA-2 — enveloppe réglementaire indicative (synthèse d'urbanisme, champ `enveloppe_studio`) ; facultative. */
  readonly enveloppe?: EnveloppeV2 | null;
}
…
    extensionsV1: base?.extensionsV1 ?? { implantation: null, compositionArchitecture: null, volumeAiles: null },
    // URBA-2 : l'enveloppe fournie, sinon celle de la base ; absente → champ omis (copie identique à avant le lot).
    ...((e.enveloppe ?? base?.enveloppe) ? { enveloppe: e.enveloppe ?? base?.enveloppe } : {}),
  });
}
```

### 4.11 Nouveaux fichiers
Site : `scripts/urbanisme/collecter-reel.mjs`, `scripts/urbanisme/essai-reel-urba.ts`,
`supabase/functions/_shared/urbanisme/{graphiques,procedures,oap,gabarit,voirie,versStudio,complements,rejeu}.ts` et leurs
tests, `enveloppe-urba2.test.ts`, `fixtures/reel-20261202.ts`, `_shared/documents/lectureReglementPages.ts` (+ test),
`src/spaces/promoteur/shared/echangeStudio/enveloppeStudio.test.ts`, ce journal.
Studio : `src/core/foncier/enveloppeReglementaire.ts`, `tests/enveloppeReglementaire.test.ts`.

## 5. Taille ajoutée
- **copilot-chat** (graphe des imports non « type » depuis `index.ts`, script d'URBA-1) : 187 fichiers avant et après ;
  **+5 407 octets** : contrat `mimmozaProjetV2.ts` +5 378 (le contrat est déjà dans le graphe de copilot-chat ; l'enveloppe
  y est exigée par le lot), `reponse-blocs.ts` +29. Aucun module de calcul URBA-2 dans ce graphe (types seulement).
  Graphe ≈ 4 783 000 octets (avant : 4 777 852).
- **plu-reglement-v1** : 14 → 22 fichiers, 256 279 → 332 105 octets (+75,8 Ko : graphiques, procédures, OAP, gabarit,
  voirie, versStudio, compléments, lecture ciblée partagée).

## 6. Tests exacts (VM Linux, Node 22.23.5 ; Deno absent → adaptateur ; aucune commande coupée n'est comptée)
`$S = ./supabase/functions/copilot-chat/__outils__/deno-node.mjs` ; Deno : `node --experimental-transform-types --no-warnings --import $S --test <f>` ;
front : `node --import ./scripts/crochets-tests.mjs --test <f>` ; un processus par fichier, ≤ 84 s par appel, un fichier
coupé relancé EN ENTIER (les tâches de fond sont tuées entre deux appels dans cette VM).

| Suite | Résultat |
|---|---|
| NOUVEAUX Deno : `graphiques` / `procedures` / `oap` / `gabarit` / `voirie` / `enveloppe-urba2` / `rejeu` / `lectureReglementPages` | **4/4 / 4/4 / 4/4 / 4/4 / 4/4 / 6/6 / 4/4 / 2/2** (32) |
| NOUVEAU front : `echangeStudio/enveloppeStudio.test.ts` | **3/3** |
| NOUVEAU Studio (vitest 2.1.9) : `tests/enveloppeReglementaire.test.ts` ; existant `tests/echangeMimmozaL3.test.ts` | **7/7 ; 19/19** (vitest affiche ensuite « [runner] arrêté avec le code 1 » : greffon du `vite.config.ts`, après les tests réussis) |
| Golden ÉTEINT `registre-golden` (sans régénération) / `mission-carte-golden` | **17/17 / 11/11** |
| Golden urbanisme ALLUMÉ `urbanisme-golden` (sans régénération : description de l'outil inchangée) | **11/11** |
| `agent/urbanisme` (1 test modifié, § 7) / `reponse-blocs` / `conversation/blocs` | 5/5 / 7/7 / 12/12 |
| URBA-1 inchangés : `regles` / `document` / `risques` / `enveloppe` / `synthese` | 8/8 / 4/4 / 3/3 / 3/3 / 4/4 |
| **Suite Deno complète : 161 fichiers** (les 150 d'URBA-1, les 8 nouveaux, `gpu-parcelle-v1/logique`, `servitudes-gpu-v1/index` et `/logique`) | **1 261 réussis / 11 échecs** = les 11 anciens d'environnement (PGlite : `contrat-sql`, `extension-sql`, `studio-sql`, `studio`, `vis04/10/14/18b/19-temoins-sql`, `conception-c9` n° 18 ; `unpdf` : `extractionPdf`) |
| **npm test : 198 fichiers** (liste de `scripts/lancer-tests.mjs`), copie locale d'exceljs/docx/jspdf (montage lent) | **1 445 / 0** : 1 429 / 13 au premier passage → 12 dans les 9 fichiers `studio3d` connus (esbuild Windows) relancés avec l'esbuild Linux (`ESBUILD_MODULE`) : 70/70 ; 1 dans `copiesStudio` (manifeste périmé, corrigé par le script du Studio, § 4.9) : 3/3. Dont `apiResultModel.urbanisme` 2/2 (après § 4.8), `mimmozaProjetV2` 13/13, `echangePromoteur` 11/11, `controleContratL3` 9/9, `controleR2SondesL3` 6/6 |
| tsc `copilot-chat/index.ts` (config commitée) | **rc 0, 0 erreur** (35 s) |
| tsc serveur strict `noUnused*` (28 fichiers URBA-2, dont tests, plu-reglement-v1, gpu-parcelle-v1, servitudes-gpu-v1, rejeu, essai) | **0 erreur dans le code d'URBA-2** ; 5 d'environnement ou anciennes : `npm:unpdf` absent, `Deno.serve` absent des déclarations minimales (×3), `normStr` inutilisé dans servitudes-gpu-v1 (déjà là) |
| tsc front (`tsconfig.app.json` sur les 5 fichiers front touchés ou nouveaux) | **rc 0** |
| tsc Studio (`tsconfig.app.json` strict, `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`) sur le contrat, `foncier/enveloppeReglementaire.ts` et son test | **rc 0** ; `tsc -b` complet du Studio NON lancé (dépasse le temps d'un appel ; commande § 10.3) |
| ESLint (config du dépôt, copie locale des paquets) sur les 32 fichiers .ts/.mjs nouveaux ou modifiés | **15 erreurs, toutes ANCIENNES** (comparées aux mêmes fichiers à la base 5c861172 : `no-explicit-any` ×14 et `normStr` inutilisé, dans gpu-parcelle-v1 et servitudes-gpu-v1) ; **0 nouvelle**, 0 avertissement |
| Rejeu de bout en bout `essai-reel-urba.ts` sur un dossier FABRIQUÉ (§ 3.3) | rc 0 ; zone UC lue, 5 règles, enveloppe, historique GPU, AC1 |

Non lancés : `deno test` / `deno check` réels (Deno absent), `npm test`, `tsc -b` et vitest complet sous Windows, essai
navigateur, **collecte et rejeu RÉELS** (fichiers non encore collectés).

## 7. Tests existants modifiés
1. `supabase/functions/copilot-chat/agent/urbanisme.test.ts`, test n° 3 — **règle changée** (version de la synthèse) :
   AVANT `na.equal(d.version, 'urba-1');` APRÈS `na.equal(d.version, 'urba-2');`.
Aucun autre test modifié. Golden éteint et `registre.json` non régénérés ; golden allumé non régénéré.

## 8. Ce qui reste, et estimation
- **Validation réelle** : lancer § 10.1 puis § 10.2, puis relire les 6 `synthese.md` (comparaison à une lecture humaine du
  règlement : c'est le seul moyen de chiffrer le taux d'erreur de l'extraction).
- Valeur des règles graphiques quand elle n'est écrite QUE sur le plan (cas de Paris) : aucune source publique ne la donne
  en donnée ; la synthèse le dit et pointe la pièce. Lire le PDF du plan (vectoriel) serait un autre lot.
- PPR : couleur de zone lue seulement si l'assiette PM1/PM3 l'écrit ; GASPAR v2 semble exiger un jeton (à vérifier).
- OAP dans le chat : titre et lien (la pièce n'est lue qu'au rejeu ; la lire dans la fonction Edge demande le cache PDF).
- Procédures prescrites non publiées : invisibles (limite de la source, écrite).
- Studio : le contrôle et la contrainte existent et sont testés ; leur affichage dans l'interface 3D (bouton, alerte) et
  l'envoi de `enveloppe_studio` par le parcours du chat (`projetChat.ts` / `chargeVoirEn3D.ts`) restent à brancher.
- ProjectGraph v2 (`project-graph.v2.schema.json`) : enveloppe NON ajoutée (le lot préférait le contrat `mimmozaProjetV2`).

**Estimation honnête : ≈ 93 %** (URBA-1 : 85 %). Fonctionnellement, tous les points demandés existent et sont testés sur
données réelles partielles ; il manque la preuve sur les 6 parcelles réelles complètes (qui révélera des écarts de
lecture, notamment sur Paris et Lyon) et le branchement visuel du Studio. Après la collecte et une passe de corrections :
≈ 97 %. Les 100 % stricts ne sont pas atteignables avec les seules sources publiques (valeurs graphiques non publiées en
donnée, procédures non publiées).

## 9. Commits, restes, verrous
| Dépôt | Branche | Commit | Worktree |
|---|---|---|---|
| Site | `urba-1` (suite de 5c861172) | commit URBA-2 « URBA-2 : urbanisme vers 100 % … » (code, tests, journal ; `git log -1 urba-1`) ; index du worktree reconstruit, `git status` propre | `C:\Users\maigr\Dev\mimmoza-front-v2-urba` |
| Studio | `urba-1` (nouvelle, sur c1a3ba7 `mpp-integration-4`) | **988056b** | **à créer par Albé** (§ 10.0) : l'arbre du Studio fait 2,5 Go (textures) — trop lourd à écrire depuis la VM |

**⚠ Verrous à retirer (Studio)** : `C:\Users\maigr\Dev\mimmozia-studio\.git\packed-refs.lock` et
`C:\Users\maigr\Dev\mimmozia-studio\.git\refs\heads\urba-1.lock` (VIDES, laissés par un `git update-ref` raté depuis la VM
à 11:44 ; la VM n'a le droit ni de supprimer ni de déplacer). Tant qu'ils sont là, toute commande git qui écrit une
référence dans ce dépôt échoue (« File exists »). Commande § 10.0, quand aucun git ne tourne.
Site : un contrôle `git write-tree` sur l'index du worktree a laissé `worktrees\mimmoza-front-v2-urba\index.lock` (vide) ;
il a été DÉPLACÉ aussitôt en `C:\Users\maigr\Dev\mimmoza-front-v2\.git\stale-urba2-worktree-index.lock` (inoffensif,
à supprimer à la main, comme les autres `stale-*` du même dossier).
Rien poussé, rien déployé, aucune migration, aucune écriture en base, aucun appel au modèle. Worktrees `-taille`,
`-marche`, `-meubles`, `-dvf` non touchés. Restes d'URBA-1 toujours valables (`mimmoza-front-v2\.git\objects\maintenance.lock`,
verrou de création du worktree). Dans la VM : `/tmp/urba`, `/tmp/studio-urba`, `/tmp/studio-git`, `$HOME/urba2` (non commités).

## 10. Commandes PowerShell pour Albé
### 10.0 Une fois : verrous, worktree du Studio, jonctions, .env
```powershell
# Verrous VIDES laissés par la VM (vérifier qu'aucun git ne tourne : fermer VS Code / GitHub Desktop sur ce dépôt)
Remove-Item C:\Users\maigr\Dev\mimmozia-studio\.git\packed-refs.lock, C:\Users\maigr\Dev\mimmozia-studio\.git\refs\heads\urba-1.lock
# Worktree du Studio sur la branche urba-1 (commit 988056b)
git -C C:\Users\maigr\Dev\mimmozia-studio worktree add C:\Users\maigr\Dev\mimmozia-studio-urba urba-1
cmd /c mklink /J C:\Users\maigr\Dev\mimmozia-studio-urba\node_modules C:\Users\maigr\Dev\mimmozia-studio\node_modules
Copy-Item C:\Users\maigr\Dev\mimmozia-studio\.env C:\Users\maigr\Dev\mimmozia-studio-urba\.env
# Site : jonction node_modules du worktree (si elle manque)
if (-not (Test-Path C:\Users\maigr\Dev\mimmoza-front-v2-urba\node_modules)) { cmd /c mklink /J C:\Users\maigr\Dev\mimmoza-front-v2-urba\node_modules C:\Users\maigr\Dev\mimmoza-front-v2\node_modules }
```
### 10.1 Collecte réelle (PC, ≈ 2 à 6 min, données publiques)
```powershell
cd C:\Users\maigr\Dev\mimmoza-front-v2-urba
node scripts/urbanisme/collecter-reel.mjs
# → C:\Users\maigr\Dev\_urba-reel\<idu>\ (manifest.json, réponses JSON, PDF) + collecte-bilan.json
# Une seule parcelle : node scripts/urbanisme/collecter-reel.mjs --seulement saint-cloud
# Autre parcelle     : node scripts/urbanisme/collecter-reel.mjs --idu 64065000AP0350 --lon -1.6245 --lat 43.3468 --cle essai
```
### 10.2 Rejeu hors ligne (PC)
```powershell
cd C:\Users\maigr\Dev\mimmoza-front-v2-urba
$S = "./supabase/functions/copilot-chat/__outils__/deno-node.mjs"
node --experimental-transform-types --no-warnings --import $S scripts/urbanisme/essai-reel-urba.ts
# → C:\Users\maigr\Dev\_urba-reel\essai-reel-bilan.md et, par parcelle, synthese.md / synthese.json
# Sous-secteur connu : … essai-reel-urba.ts --seulement 64065000AP0350 --zone UCa
```
### 10.3 Tests
```powershell
cd C:\Users\maigr\Dev\mimmoza-front-v2-urba
$S = "./supabase/functions/copilot-chat/__outils__/deno-node.mjs"
foreach ($f in "graphiques","procedures","oap","gabarit","voirie","enveloppe-urba2","rejeu","regles","document","risques","enveloppe","synthese") { node --experimental-transform-types --no-warnings --import $S --test "supabase/functions/_shared/urbanisme/$f.test.ts" }
foreach ($f in "supabase/functions/_shared/documents/lectureReglementPages.test.ts","supabase/functions/copilot-chat/agent/urbanisme.test.ts","supabase/functions/copilot-chat/urbanisme-golden.test.ts","supabase/functions/copilot-chat/registre-golden.test.ts","supabase/functions/copilot-chat/agent/reponse-blocs.test.ts") { node --experimental-transform-types --no-warnings --import $S --test $f }
node --import ./scripts/crochets-tests.mjs --test src/spaces/promoteur/shared/echangeStudio/enveloppeStudio.test.ts src/spaces/promoteur/shared/echangeStudio/mimmozaProjetV2.test.ts src/lib/copiesStudio/copiesStudio.test.ts
npm test
node node_modules/typescript/bin/tsc -p supabase/functions/copilot-chat/__outils__/tsc/tsconfig.index.json
cd C:\Users\maigr\Dev\mimmozia-studio-urba
npx vitest run tests/enveloppeReglementaire.test.ts tests/echangeMimmozaL3.test.ts
npx tsc -b
```
Note : `mimmozaProjetV2.test.ts` compare le contrat du site à `C:\Users\maigr\Dev\mimmozia-studio\src\core\echange\` (le
dossier PRINCIPAL du Studio, branche `mpp-projectgraph`), pas au worktree `-urba` : ce test échouera tant que le
dossier principal n'est pas sur une branche qui contient 988056b. Contrôle direct :
```powershell
Get-FileHash C:\Users\maigr\Dev\mimmoza-front-v2-urba\src\spaces\promoteur\shared\echangeStudio\mimmozaProjetV2.ts, C:\Users\maigr\Dev\mimmozia-studio-urba\src\core\echange\mimmozaProjetV2.ts
```

## 11. Récapitulatif pour Codex (autonome)
```
LOT URBA-2 — urbanisme de Mimmoza de 85 % à ≈ 93 % (suite d'URBA-1). Rien poussé / déployé / appliqué en base, aucun appel
au modèle, interrupteur COPILOT_SYNTHESE_URBANISME toujours éteint.

DÉPÔTS
- Site mimmoza-front-v2, branche urba-1 (après 5c861172), worktree C:\Users\maigr\Dev\mimmoza-front-v2-urba.
- Studio mimmozia-studio, branche urba-1 = 988056b (sur c1a3ba7 mpp-integration-4). Worktree C:\Users\maigr\Dev\mimmozia-studio-urba
  À CRÉER (git worktree add …). ⚠ Retirer d'abord deux verrous VIDES : mimmozia-studio\.git\packed-refs.lock et
  mimmozia-studio\.git\refs\heads\urba-1.lock.

CE QUI EXISTE
- scripts/urbanisme/collecter-reel.mjs (Node sans paquet, à lancer sur le PC) : réponses brutes GPU / API Carto / API GPU
  (historique, détails, PDF règlement et OAP) / Géorisques / BD TOPO / cadastre voisin / Mérimée pour 6 parcelles vérifiées
  (Ascain UC 64065000AP0350, Paris UG 75111000BL0012, Lyon PLU-H UPr1 69383000EM0156, Ladapeyre RNU 23102000AW0034,
  Riguepeu CC 323430000D0002, Saint-Cloud UA 92064000AH0545) → C:\Users\maigr\Dev\_urba-reel\<idu>\ + manifest.json.
- scripts/urbanisme/essai-reel-urba.ts + _shared/urbanisme/rejeu.ts : rejeu hors ligne par les mêmes fonctions que les Edge
  (lecture ciblée déplacée dans _shared/documents/lectureReglementPages.ts, utilisée aussi par plu-reglement-v1) ;
  PDF lus par pdfjs-dist (DOMMatrix minimal si absent) → synthese.json, synthese.md, essai-reel-bilan.md.
- _shared/urbanisme/graphiques.ts (valeur des prescriptions SEULEMENT si libelle/txt l'écrit, sinon « valeur à lire sur le
  plan » + pièce graphique), procedures.ts (liste officielle GPU : en vigueur, historique, publiées non approuvées, décalage),
  oap.ts (contenu cité de l'OAP nommée, sinon titre + lien), gabarit.ts (bandes de constructibilité, H ≤ coef × L + ajout),
  voirie.ts (façade sur rue BD TOPO, largeur entre alignements au cadastre ou chaussée minorante), enveloppe.ts (reculs par
  arête, hauteur sur voie, épannelage, polygone WGS 84), risques.ts (zone PPR écrite dans les SUP PM1/PM3, rapport Géorisques
  à l'adresse), versStudio.ts (enveloppe_studio), complements.ts (interrogés par plu-reglement-v1, jamais par copilot-chat).
- Synthèse version 'urba-2' (champs ajoutés facultatifs : procedures, oap, voirie, gabarit, enveloppe_studio).
- gpu-parcelle-v1 relaie txt/nomfic/urlfic ; servitudes-gpu-v1 relaie nom_assiette, libellé PM3 corrigé (PPRT).
- Contrat mimmoza-projet-v2 (identique site/Studio) : champ FACULTATIF enveloppe (EnveloppeV2, nature 'estime', indicatif) ;
  projetDepuisPromoteur le transmet ; EMPREINTES.json réécrit par le script du Studio.
- Studio src/core/foncier/enveloppeReglementaire.ts : controlerEnveloppe (hors reculs, emprise totale, hauteur, niveaux,
  bandes ; jamais « conforme ») et contraindreVariante.
- Taille : copilot-chat +5 407 octets (contrat +5 378, reponse-blocs +29) ; plu-reglement-v1 +75,8 Ko.

TESTS (VM) : nouveaux 32 Deno + 3 front + 7 Studio verts ; Deno 161 fichiers 1 261 / 11 (anciens d'environnement) ;
npm test 198 fichiers 1 445 / 0 (après esbuild Linux pour studio3d) ; golden éteint 17/17 et allumé 11/11 sans
régénération ; tsc index.ts 0 ; tsc serveur/front/Studio des fichiers touchés 0 ; ESLint 0 nouvelle erreur.
Test existant modifié : copilot-chat/agent/urbanisme.test.ts (version 'urba-2').

À FAIRE : lancer la collecte puis le rejeu (journal § 10), relire les 6 synthese.md et corriger ; brancher l'affichage
des dépassements dans le Studio et l'envoi de enveloppe_studio depuis le parcours du chat ; vérifier GASPAR v2 (jeton ?)
et le libellé SUP PM2 ; ProjectGraph v2 non touché ; npm test, tsc -b, vitest sous Windows.
```
