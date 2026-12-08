# BRANCHEMENTS-CHAT-1 — La chaîne des rendus et la DPGF pilotées par le chat, derrière `COPILOT_CHAINE_RENDUS` (journal, 08/12/2026)

Dépôt `mimmoza-front-v2`, branche **`branchements-chat-1`** partie de **`mpp-integration-15` (`a61e9c5b`)**.
Studio (`mimmozia-studio`) : **non touché**. Travail dans un clone `--shared` de la VM (`/tmp/bc1-site`, supprimé à la fin),
branche renvoyée par `git fetch`. Aucun push, aucun déploiement, aucune migration, aucun secret posé, aucun paquet installé,
aucun golden régénéré (`MAJ_GOLDEN` non défini), **aucun test existant modifié**. Copies de travail Windows non touchées.

## 0. En bref

Un nouvel interrupteur **`COPILOT_CHAINE_RENDUS`**, **ÉTEINT par défaut** (seule la valeur exacte « actif » l'allume, même
patron que `COPILOT_BILAN_MARCHAND` et `COPILOT_VARIANTES_PROGRAMME`). Éteint : **comportement STRICTEMENT identique à avant**
— outils, registre et prompt système égaux aux goldens à l'octet (tests « éteint »), lancements de rendu identiques (même
options, même fiche, mêmes données, même message : test de bout en bout), `calculer_bilan_financier` inchangé.

Allumé :
| # | Branchement | Ce que l'utilisateur peut demander au chat | Outil(s) | Ce qui part vers le Studio / la machine de rendu |
|---|---|---|---|---|
| 1 | **Film** | « Valider et lancer le film » (carte Scénario), « quelle séquence partira avec le film ? » | `studio_lancer_rendu` (inchangé côté modèle), `studio_etat_chaine` | `options.sequence_film` (« mimmoza.sequence-film » v1, FILM-1 › `preparerFilm`) **seulement si** la séquence suit EXACTEMENT le scénario validé ; `options.version_plans` |
| 2 | **DPGF → bilan** | « fais le bilan avec la DPGF de la maquette », « la DPGF est-elle dans le bilan ? » | `calculer_bilan_financier` (mode programme, `sdp_m2`), `studio_etat_chaine` | rien vers le Studio : le poste travaux du bilan vient des lots de la DPGF transmise par la PAGE (contexte `travauxDpgf`), jamais de l'entrée du modèle |
| 3 | **Version des plans** (pd1) | « quelle version des plans pour le film / la visite / les images ? », puis tout lancement de rendu | `studio_etat_chaine`, `studio_lancer_rendu` | `options.version_plans` = version « pd1-… » du DERNIER dossier de plans d'architecte de la conversation |
| 4 | **Plan de visite** | « le plan de visite sera-t-il utilisé ? », puis lancement d'une visite 360° | `studio_etat_chaine`, `studio_lancer_rendu` | `options.plan_visite` (« mimmozia.plan-visite-valide » v1) pour une visite 360° ; plan d'une autre version que les plans : **RIEN N'EST LANCÉ** |

Commandes Studio (`studio_jobs.options`, migration c2 en production) utilisées : `version_plans`, `sequence_film`,
`plan_visite`. `version_maquette` n'est jamais envoyée (le site ne la calcule pas ; la machine de rendu la recalcule et la
préfère — SITE-CHAINE-1 § 0.4). Repli gardé : base qui refuse ces clés → un seul nouvel essai SANS elles, et c'est DIT.

**Facturation** : aucune vente ouverte, grille inchangée. Les rendus restent à 0 jeton ; `studio_etat_chaine` est une lecture
sans débit (`sansDebit`, `jetonsMimmoza: 0` dans le registre) ; le bilan DPGF est un calcul pur. Le verrou IMAGES-4 n'est pas touché.

## 1. Journaux lus (sur toutes les branches)
- `SITE-CHAINE-1-journal.md` § 7 (dans `mpp-integration-15`) : dépôt `tracesPlans`, bloc dans `lancerRendu`, repli, note, séquence.
- `SITE-CHAINE-2-journal.md` § 2.3 (dans `mpp-integration-15`) : transport du plan de visite Studio → site.
- `PONT-VISITE-1-journal.md` § 5.1 : **commit `74111249c`, branche `c2-pont-visite-1`, PAS dans `mpp-integration-15`**
  (ni SITE-CHAINE-3/4/5). Conséquence, § 6 D1.
- `FILM-1-journal.md` § 6, `BIM-CHIFFRAGE-1` § 6, `BIM-CHIFFRAGE-3` § 6 (DPGF → bilan du chat).
- `INTEGRATION-15-journal.md`, `PLAN-MISE-EN-PRODUCTION-15.md` (référence des chiffres : 1 761 / 16, goldens, banc, copie 3 177 812 o).

## 2. Fichiers

### 2.1 Nouveaux
| Fichier | Rôle |
|---|---|
| `supabase/functions/copilot-chat/agent/chaine-rendus.ts` | Interrupteur, outil `studio_etat_chaine` (lecture), consigne, `chaineDuTravail` (version des plans, plan de visite, séquence), `sequenceDuFilm`, `planVisiteDesTraces` (même règle que PONT-VISITE-1), `travauxDpgfDuContexte` + `complementDpgf` (DPGF → bilan). Règles et textes : ceux de `src/lib/studio/chaineRendus` (aucune règle recopiée). |
| `supabase/functions/copilot-chat/agent/branchements-chat-1-chaine.test.ts` | 12 tests (pur + bout en bout de `studio_lancer_rendu` sur base en mémoire, éteint et allumé). |
| `supabase/functions/copilot-chat/branchements-chat-1-eteint.test.ts` | 2 tests : outils / prompt / registre = goldens, outil absent. |
| `supabase/functions/copilot-chat/branchements-chat-1-allume.test.ts` | 5 tests : outils / prompt / registre = goldens éteints + exactement les ajouts. |
| `docs/mon-petit-promoteur/BRANCHEMENTS-CHAT-1-journal.md` | Ce journal. |

### 2.2 Existants modifiés (AVANT → APRÈS)

**1. `supabase/functions/copilot-chat/agent/studio.ts`** (7 endroits)

a) Imports — AVANT :
```ts
import { LIBELLES_PARTIE_CATALOGUE, PARTIES_CATALOGUE, lireMatieresBrief, matiereAutorisee, type MatieresBrief, type PartieCatalogue } from '../../../../src/spaces/copilot/studio3d/matieresParPartie.ts';
```
APRÈS :
```ts
import { LIBELLES_PARTIE_CATALOGUE, PARTIES_CATALOGUE, lireMatieresBrief, matiereAutorisee, type MatieresBrief, type PartieCatalogue } from '../../../../src/spaces/copilot/studio3d/matieresParPartie.ts';
// BRANCHEMENTS-CHAT-1 — chaîne des rendus (version des plans, plan de visite, séquence du film), interrupteur COPILOT_CHAINE_RENDUS.
import { aDesClesChaine, chaineDuTravail, NOTE_CHAINE_NON_TRANSMISE, sansOptionsChaine, type ChaineTravail } from './chaine-rendus.ts';
import type { TraceLue } from '../../../../src/lib/studio/chaineRendus/optionsChaine.ts';
```

b) `DepotStudio` (fin de l'interface) — AVANT :
```ts
  sortiesModele?(userId: string, conversationId: string): Promise<unknown[]>;
}

export interface EnvStudio {
```
APRÈS :
```ts
  sortiesModele?(userId: string, conversationId: string): Promise<unknown[]>;
  /**
   * BRANCHEMENTS-CHAT-1 — traces du Studio de la conversation pour UNE commande (`copilot_action_runs`, origine studio,
   * `params.commande`), plus récentes d'abord : compte rendu des plans d'architecte (version « pd1-… »), plan de visite
   * validé (PONT-VISITE-1). null : lecture impossible. Facultatif (anciens dépôts, tests).
   */
  tracesCommandeStudio?(userId: string, conversationId: string, commande: string, limite: number): Promise<TraceLue[] | null>;
}

export interface EnvStudio {
```

c) `EnvStudio` (fin de l'interface) — AVANT :
```ts
  /** VIS-46 — lecture des scénarios de la conversation (facultatif : anciens dépôts, tests). */
  depotFilms?: DepotFilms | null;
}
```
APRÈS :
```ts
  /** VIS-46 — lecture des scénarios de la conversation (facultatif : anciens dépôts, tests). */
  depotFilms?: DepotFilms | null;
  /**
   * BRANCHEMENTS-CHAT-1 — COPILOT_CHAINE_RENDUS=actif (lu par index.ts) : version des plans, plan de visite et séquence du
   * film jointes aux travaux lancés par le chat. Absent (défaut) : lancement STRICTEMENT identique à avant.
   */
  chaineRendus?: boolean;
}
```

d) `lancerRendu`, temps 2 — AVANT :
```ts
    let dessinRetrouve: ModeleBatiment | null = null;
    let prepLancee: PreparationLue | null = null;
```
APRÈS :
```ts
    let dessinRetrouve: ModeleBatiment | null = null;
    let prepLancee: PreparationLue | null = null;
    // BRANCHEMENTS-CHAT-1 : bâtiment dessiné du rendu (séquence du film) ; lu seulement si l'interrupteur est allumé.
    let modeleChaine: ModeleBatiment | null = null;
```
et AVANT :
```ts
      if (!f.ok) return erreur(`${f.erreur} RIEN N’A ÉTÉ LANCÉ.`);
      fiche = f.valeur;
      prepLancee = prep;
```
APRÈS :
```ts
      if (!f.ok) return erreur(`${f.erreur} RIEN N’A ÉTÉ LANCÉ.`);
      fiche = f.valeur;
      prepLancee = prep;
      if (env.chaineRendus && !avecExtension) modeleChaine = modeleDevis ?? dessinRetrouve ?? lireProjetEnVigueur(prep.entree, j.c)?.modele ?? null;
```

e) `lancerRendu`, avant l'insertion — AVANT :
```ts
      fiche.scenario_film = sc;
    }
    let t: TravailLu;
    try {
      // VIS-10 : image en qualité finale ⇒ livraison commerciale demandée (drapeau VUES_VIS_INT2_ACTIVES ; aperçu, plans seuls : rien).
      try {
        t = await env.depot.insererTravail(uid, { conversation_id: j.c, type: j.t, fiche, options: optionsTravail });
      } catch (e) {
```
APRÈS :
```ts
      fiche.scenario_film = sc;
    }
    // BRANCHEMENTS-CHAT-1 (interrupteur COPILOT_CHAINE_RENDUS) — version des plans, plan de visite (visite 360°), séquence du
    // film (scénario validé) jointes au travail ; plan ou séquence d'une autre version que les plans : refus AVANT insertion.
    const notesChaine: string[] = [];
    let chaine: ChaineTravail | null = null;
    if (env.chaineRendus) {
      const ch = await chaineDuTravail({ type: j.t, userId: uid, conversationId: j.c, depot: env.depot, modele: modeleChaine,
        scenario: j.sf && estObj(fiche.scenario_film) ? fiche.scenario_film as unknown as ScenarioFilm : null, empreinteScenario: j.sf ?? null });
      if (!ch.ok) return erreur(`${ch.message} RIEN N’A ÉTÉ LANCÉ.`);
      notesChaine.push(...ch.notes);
      chaine = ch.resume;
      if (Object.keys(ch.cles).length) {
        const avec = { ...optionsTravail, ...ch.cles };
        if ((await env.depot.typeRenduAutorise(j.t, avec)) !== false) optionsTravail = avec;
        else { notesChaine.push(NOTE_CHAINE_NON_TRANSMISE); chaine = null; }
      }
    }
    // Éteint : exactement l'insertion d'avant. Allumé : base qui refuse encore ces clés → un seul nouvel essai SANS elles, dit.
    const insererTravail = async (): Promise<TravailLu> => {
      try {
        return await env.depot.insererTravail(uid, { conversation_id: j.c, type: j.t, fiche, options: optionsTravail });
      } catch (e) {
        if (!(env.chaineRendus && aDesClesChaine(optionsTravail) && /Options du travail invalides/.test(e instanceof Error ? e.message : String(e)))) throw e;
        optionsTravail = sansOptionsChaine(optionsTravail); notesChaine.push(NOTE_CHAINE_NON_TRANSMISE); chaine = null;
        return await env.depot.insererTravail(uid, { conversation_id: j.c, type: j.t, fiche, options: optionsTravail });
      }
    };
    let t: TravailLu;
    try {
      // VIS-10 : image en qualité finale ⇒ livraison commerciale demandée (drapeau VUES_VIS_INT2_ACTIVES ; aperçu, plans seuls : rien).
      try {
        t = await insererTravail();
      } catch (e) {
```
et dans le repli du scénario (VIS-46) — AVANT :
```ts
        optionsTravail = sans; noteScenario = AVERTISSEMENT_SCENARIO_SANS_MIGRATION;
        t = await env.depot.insererTravail(uid, { conversation_id: j.c, type: j.t, fiche, options: optionsTravail });
      }
```
APRÈS :
```ts
        optionsTravail = sans; noteScenario = AVERTISSEMENT_SCENARIO_SANS_MIGRATION;
        t = await insererTravail();
      }
```
(Éteint : `insererTravail()` fait exactement l'appel d'avant et relance la même erreur.)

f) Résultat du lancement — AVANT :
```ts
        ...(j.sf ? { scenario_transmis: !noteScenario, ...(noteScenario ? { avertissement_scenario: noteScenario } : {}) } : {}) },
      message: (estObj(fiche.dessin_attendu) ? `AVERTISSEMENT À DIRE EN PREMIER : ${NOTE_DESSIN_INTROUVABLE} ` : '') + (dessinRetrouve ? `${NOTE_DESSIN_DU_FIL} ` : '') +
        (noteScenario ? `${noteScenario} ` : '') +
```
APRÈS :
```ts
        ...(j.sf ? { scenario_transmis: !noteScenario, ...(noteScenario ? { avertissement_scenario: noteScenario } : {}) } : {}),
        ...(env.chaineRendus ? { chaine: { version_plans: chaine?.versionPlans ?? null, plan_visite: chaine?.planVisite ? chaine.planVisite.points.length : null, sequence_film: chaine?.sequence ?? false, notes: notesChaine } } : {}) },
      message: (estObj(fiche.dessin_attendu) ? `AVERTISSEMENT À DIRE EN PREMIER : ${NOTE_DESSIN_INTROUVABLE} ` : '') + (dessinRetrouve ? `${NOTE_DESSIN_DU_FIL} ` : '') +
        (noteScenario ? `${noteScenario} ` : '') +
        (chaine?.versionPlans ? `Version des plans transmise (${chaine.versionPlans}) : la machine de rendu compare la maquette à cette version avant tout calcul. ` : '') +
        (chaine?.planVisite ? 'Plan de visite validé dans le Studio transmis à la visite. ' : '') +
        (chaine?.sequence ? 'Séquence du film (poses de caméra calculées sur le bâtiment dessiné) transmise avec le scénario validé. ' : '') +
        (notesChaine.length ? `${notesChaine.join(' ')} ` : '') +
```

g) Dépôt Supabase (`depotStudioSupabase`, juste avant `causeEchec`) — AVANT :
```ts
    async causeEchec(jobId) {
```
APRÈS :
```ts
    async tracesCommandeStudio(userId, conversationId, commande, limite) {
      try {
        const { data, error } = await admin.from('copilot_action_runs').select('message, params, created_at')
          .eq('user_id', userId).eq('conversation_id', conversationId).eq('params->>origine', 'studio').eq('params->>commande', commande)
          .order('created_at', { ascending: false }).limit(limite);
        if (error || !Array.isArray(data)) return null;
        return data.map((l: { message?: unknown; params?: unknown; created_at?: unknown }) => ({
          message: typeof l.message === 'string' ? l.message : null,
          params: l.params && typeof l.params === 'object' && !Array.isArray(l.params) ? l.params as Record<string, unknown> : null,
          createdAt: typeof l.created_at === 'string' ? l.created_at : null,
        }));
      } catch { return null; }
    },
    async causeEchec(jobId) {
```
(Appelé seulement quand l'interrupteur est allumé. Lecture par le client service_role, filtrée par `user_id` du JWT, comme `habillageTraces`.)

**2. `supabase/functions/copilot-chat/index.ts`** (7 endroits)

a) Imports — AVANT :
```ts
import { bilanMarchandActif, consigneBilanMarchand, executerOutilBilanMarchand, OUTIL_BILAN_MARCHAND, outilsBilanMarchand } from './agent/bilan-marchand.ts';
```
APRÈS :
```ts
import { bilanMarchandActif, consigneBilanMarchand, executerOutilBilanMarchand, OUTIL_BILAN_MARCHAND, outilsBilanMarchand } from './agent/bilan-marchand.ts';
// BRANCHEMENTS-CHAT-1 : chaîne des rendus (film, DPGF → bilan, version des plans, plan de visite), derrière
// COPILOT_CHAINE_RENDUS=actif (éteint : TOOLS, golden, registre, prompt et lancements inchangés).
import { chainePertinente, chaineRendusActif, complementDpgf, consigneChaineRendus, executerEtatChaine, OUTIL_ETAT_CHAINE, outilsChaineRendus, travauxDpgfDuContexte } from './agent/chaine-rendus.ts';
```

b) `TOOLS` — AVANT :
```ts
  ...outilsVariantesProgramme((k) => Deno.env.get(k)),
  // CONFIG-1 : mission à la carte — AUCUN outil ajouté quand COPILOT_MISSION_CARTE n'est pas « actif ».
```
APRÈS :
```ts
  ...outilsVariantesProgramme((k) => Deno.env.get(k)),
  // BRANCHEMENTS-CHAT-1 : état de la chaîne des rendus — AUCUN outil ajouté quand COPILOT_CHAINE_RENDUS n'est pas « actif ».
  // (Avant les commandes d'images et la mission à la carte : mission-carte-interrupteur.test.ts exige outilsMissionCarte en dernier.)
  ...outilsChaineRendus((k) => Deno.env.get(k)),
  // CONFIG-1 : mission à la carte — AUCUN outil ajouté quand COPILOT_MISSION_CARTE n'est pas « actif ».
```

c) Aiguillage avant le `switch` d'exécution — AVANT :
```ts
  if (name === OUTIL_BILAN_MARCHAND && bilanMarchandActif((k) => Deno.env.get(k))) return executerOutilBilanMarchand(input) as ToolResult;
  switch (name) {
```
APRÈS :
```ts
  if (name === OUTIL_BILAN_MARCHAND && bilanMarchandActif((k) => Deno.env.get(k))) return executerOutilBilanMarchand(input) as ToolResult;
  // BRANCHEMENTS-CHAT-1 (interrupteur COPILOT_CHAINE_RENDUS) : état de la chaîne (lecture, aucun débit) ; DPGF de la
  // maquette lue dans le CONTEXTE de la page (jamais dans l'entrée du modèle) → poste travaux du bilan programme.
  if (chaineRendusActif((k) => Deno.env.get(k))) {
    const dpgf = travauxDpgfDuContexte((ctx as unknown as Record<string, unknown>).travauxDpgf);
    if (name === OUTIL_ETAT_CHAINE) {
      const e = envStudio(ctx, auth);
      return await executerEtatChaine(input, { userId: e.userId, conversationId: e.conversationId, depot: e.depot, travauxDpgf: dpgf }) as ToolResult;
    }
    if (name === 'calculer_bilan_financier' && dpgf && input.sdp_m2 !== undefined && input.sdp_m2 !== null) return calculateChatBilan(input, complementDpgf(dpgf)) as ToolResult;
  }
  switch (name) {
```

d) `envStudio` — AVANT :
```ts
    ...(commandeImagesActive((k) => Deno.env.get(k)) ? { commandeImages: true } : {}),
  };
}
```
APRÈS :
```ts
    ...(commandeImagesActive((k) => Deno.env.get(k)) ? { commandeImages: true } : {}),
    // BRANCHEMENTS-CHAT-1 : chaîne des rendus allumée → version des plans, plan de visite, séquence du film jointes au travail.
    ...(chaineRendusActif((k) => Deno.env.get(k)) ? { chaineRendus: true } : {}),
  };
}
```

e) Prompt système, règle 4sexvicies — AVANT :
```ts
… ou lire le bloc rentabilite du snapshot investisseur/marchand. " + consigneBilanMarchand((k) => Deno.env.get(k)) + "Pour un nouveau bilan, …
```
APRÈS :
```ts
… ou lire le bloc rentabilite du snapshot investisseur/marchand. " + consigneBilanMarchand((k) => Deno.env.get(k)) + consigneChaineRendus((k) => Deno.env.get(k)) + "Pour un nouveau bilan, …
```
(Éteint : `consigneChaineRendus` rend `''`. Allumé, la phrase ajoutée est :
« Quand la page transmet la DPGF de la maquette, calculer_bilan_financier (mode programme, avec sdp_m2) en tire SEUL le poste
travaux par corps d'état : ne passe ni travaux_eur ni cout_travaux_eur_m2_sdp, et dis les notes travaux_dpgf (total partiel
tant que des lignes sont à renseigner). Pour savoir quelle version des plans, quel plan de visite ou quelle séquence partira
avec un rendu, appelle studio_etat_chaine. »)

f) Filtre des outils par vertical — AVANT :
```ts
    .filter((tool) => agentDisponible(ctx.vertical) || tool.name !== OUTIL_VARIANTES_PROGRAMME)
    .filter((tool) => !outilHorsChat(tool.name, ctx.route));
```
APRÈS :
```ts
    .filter((tool) => agentDisponible(ctx.vertical) || tool.name !== OUTIL_VARIANTES_PROGRAMME)
    // BRANCHEMENTS-CHAT-1 : état de la chaîne des rendus, réservé au vertical promoteur (et à l'interrupteur, via TOOLS).
    .filter((tool) => agentDisponible(ctx.vertical) || tool.name !== OUTIL_ETAT_CHAINE)
    .filter((tool) => !outilHorsChat(tool.name, ctx.route));
```

g) Outils proposés au tour — AVANT :
```ts
    ...(programmesAuTour ? OUTILS_TROIS_PROGRAMMES : []),
  ]);
```
APRÈS :
```ts
    ...(programmesAuTour ? OUTILS_TROIS_PROGRAMMES : []),
    // BRANCHEMENTS-CHAT-1 : version des plans, plan de visite, séquence, DPGF (interrupteur COPILOT_CHAINE_RENDUS ; éteint, jamais proposé).
    ...(chaineRendusActif((k) => Deno.env.get(k)) && agentDisponible(ctx.vertical) && (studioAuTour || chainePertinente([userText, texteAssistantPrecedent])) ? [OUTIL_ETAT_CHAINE] : []),
  ]);
```

**3. `supabase/functions/_shared/finance/chatBilan.ts`** (ajout ADDITIF ; sans complément, `p` EST `p0` : sortie identique)

a) Imports — AVANT :
```ts
import { bilanProgramme, estIleDeFrance, type EntreesProgramme, type ProvenanceProgramme } from './bilan/programme.ts';
```
APRÈS :
```ts
import { bilanProgramme, estIleDeFrance, type EntreesProgramme, type ProvenanceProgramme } from './bilan/programme.ts';
import type { LotTravaux } from './bilan/types.ts';
```
b) Signature — AVANT :
```ts
/** BILAN-2 — mode programme : tous les montants sortent du moteur unique (bilan/programme.ts). */
export function calculerBilanProgramme(input: Record<string, unknown>) {
```
APRÈS (précédé de l'interface `ComplementProgramme` et de `avecComplementProgramme`, 26 lignes, voir le fichier) :
```ts
/** BILAN-2 — mode programme : tous les montants sortent du moteur unique (bilan/programme.ts). */
export function calculerBilanProgramme(input: Record<string, unknown>, complement: ComplementProgramme | null = null) {
```
c) Entrées du moteur — AVANT :
```ts
  const p: EntreesProgramme = {
…
    provenances, sources: coutSource ? { coutTravauxEurM2Sdp: coutSource } : {},
  };
  if (p.foncierEur === null) {
```
APRÈS :
```ts
  const p0: EntreesProgramme = {
…
    provenances, sources: coutSource ? { coutTravauxEurM2Sdp: coutSource } : {},
  };
  // BRANCHEMENTS-CHAT-1 : sans complément, `p` EST `p0` (même objet).
  const p = avecComplementProgramme(p0, complement);
  const travauxDpgf = p !== p0 && complement ? { travaux_dpgf: { corps_etat: complement.travauxParLot.lots.length, source: complement.travauxParLot.source, notes: [...(complement.notes ?? [])] } } : {};
  if (p.foncierEur === null) {
```
d) Sorties `partial` et `ok` : `...travauxDpgf` ajouté en fin de `data` (objet vide sans complément).
e) `calculateChatBilan(input)` → `calculateChatBilan(input, complement: ComplementProgramme | null = null)`, qui passe le
complément à `calculerBilanProgramme` (le mode déclaré l'ignore).

**4. `supabase/functions/_shared/registre/meta-copilot.ts`** — `META_INTERRUPTEURS`, AVANT (fin) :
```ts
  comparer_trois_programmes: construire({ … }),
};
```
APRÈS :
```ts
  comparer_trois_programmes: construire({ … }),
  // BRANCHEMENTS-CHAT-1 — COPILOT_CHAINE_RENDUS=actif : état de la chaîne des rendus (version des plans, plan de visite,
  // séquence du film, DPGF du bilan) ; lecture des traces du Studio de la conversation, aucun débit.
  studio_etat_chaine: construire({
    famille: 'rendu', gabarit: 'lecture', session: true, sansDebit: true, lit: ['rendus', 'traces-studio'],
    note: 'BRANCHEMENTS-CHAT-1 : lecture seule (copilot_action_runs du Studio, contexte DPGF de la page) ; derrière COPILOT_CHAINE_RENDUS, éteint par défaut',
  }),
};
```
(`META_INTERRUPTEURS` n'entre dans le registre que si l'outil est dans TOOLS : éteint, `registre.json` inchangé.)

**5. `supabase/functions/copilot-chat/agent/reponse-blocs.ts`** — AVANT :
```ts
  calculer_bilan_marchand: 'Calcul du bilan marchand',
```
APRÈS :
```ts
  calculer_bilan_marchand: 'Calcul du bilan marchand',
  studio_etat_chaine: 'Lecture de la chaîne des rendus',
```

## 3. Règles retenues (prises sans question)
1. **Séquence du film : jamais celle d'un autre scénario.** `preparerFilm` (FILM-1) remet l'ordre en alternance, retire des
   plans et redistribue la durée ; la séquence n'est jointe que si `empreinteScenario(f.scenario)` = empreinte signée du devis.
   **Constat mesuré** (maison hexagonale d'Ascain, 3 scénarios proposés par VIS-46) : la préparation modifie les TROIS
   scénarios (ex. « Visite intérieure lumineuse » : 7 plans → 5, durées redistribuées ; « Format réseaux 9:16 de 20 s » :
   20 s → 30 s). **Aujourd'hui la séquence n'est donc jamais jointe** ; le chat le dit (« Séquence du film non jointe : sa
   préparation aurait modifié le scénario validé… ; la machine de rendu suit le scénario validé tel quel »). Le film part
   avec `version_plans` et le scénario (comportement VIS-46 inchangé). Décision D2.
2. **Version des plans** : le DERNIER dossier de plans d'architecte réussi décide (règle `versionPlansConnue` du site) ; un
   dossier plus récent sans version efface la précédente. Sans version : rien n'est joint, « Version non vérifiée : … » DIT.
3. **Plan de visite** : visite 360° seulement ; le DERNIER compte rendu « montrer-plan-visite » réussi décide (règle de
   PONT-VISITE-1, recopiée en 15 lignes dans `chaine-rendus.ts` faute de `memoirePlanVisite.ts` dans la base) ; plan
   illisible jamais envoyé ; autre version que les plans → **RIEN N'EST LANCÉ** (la machine le refuserait avant tout calcul).
4. **Refus de la base** : contrôle `typeRenduAutorise` faux → rien de joint ; insertion refusée « Options du travail
   invalides » → un seul nouvel essai sans les clés ; les deux cas DITS (`NOTE_CHAINE_NON_TRANSMISE`).
5. **DPGF** : lue dans le CONTEXTE de la page (`travauxDpgf`), jamais dans l'entrée du modèle ; lecture sans confiance ;
   **`totalLotsHT` obligatoire** = somme des lots, sinon refusée (le contexte peut être réduit par `sanitizeContext` :
   une liste tronquée ne doit jamais sous-estimer les travaux en silence) ; taux d'aléas de la DPGF seulement si
   l'utilisateur n'en a pas donné ; « n ligne(s) à renseigner : PARTIEL » dit. Seulement en mode programme (`sdp_m2`).
6. **`version_maquette`** jamais envoyée (SITE-CHAINE-1 § 0.4).

## 4. Tests (VM Linux, Node 22.23.5 ; `MAJ_GOLDEN` non défini ; une commande coupée n'est jamais comptée)
| Suite | Résultat |
|---|---|
| Serveur : **249** fichiers `supabase/functions/**/*.test.ts` (246 + 3 nouveaux), un processus par fichier | **1 780 réussis, 16 échecs** = les 16 d'environnement connus (PGlite ×10 : contrat-sql, extension-sql, studio-sql, studio, vis04/10/14/18b/19-temoins-sql, conception-c9 n° 18 ; extractionPdf ; agent-action-envoyer-v1 ; interior-architect-v1 ×4). 1 780 = 1 761 + 19 nouveaux |
| Goldens SANS régénération | registre-golden **17/17**, urbanisme **11/11**, mission-carte **11/11**, registre-integration **4/4**, faisabilité allumée **10/10** ; `git status` : aucun golden modifié |
| Nouveaux | `branchements-chat-1-eteint` **2/2**, `branchements-chat-1-allume` **5/5**, `agent/branchements-chat-1-chaine` **12/12** |
| N° 14 / allègement | integration14-marchand 5/5, -eteint 2/2, -budget-travaux 5/5, allegement-deploiement 4/4, taille-deploiement 5/5, mission-carte-interrupteur 3/3 |
| Banc de fiabilité | « **67 cas — 63 vert(s), 1 rouge(s), 3 non testable(s)** », seul rouge **FIA-A06** ; « **0 régression(s)**, 0 amélioration(s) » ; `fiabilite.test.ts` **5/5** |
| tsc `copilot-chat/__outils__/tsc/tsconfig.index.json` | **0 erreur** (aucune sortie, code 0) |

Contenu des 19 tests : interrupteur (seul « actif ») ; éteint = goldens à l'octet (outils 3 modes, prompt 6 variantes,
registre) ; allumé = goldens + exactement l'outil (même schéma) + exactement la phrase (une fois, 6 variantes) + une entrée de
registre (version suffixée `+studio_etat_chaine`, lecture, 0 jeton) ; aiguillage avant le `switch` sans `case` nouveau ;
**film éteint de bout en bout : options, fiche, données et message identiques avec ou sans traces de plans** ; visite éteinte :
plan rangé non joint ; film allumé : version du DERNIER dossier jointe, séquence seulement si elle suit le scénario ;
visite allumée : plan joint / autre version → rien lancé ; aucun dossier → « Version non vérifiée » ; base qui refuse (contrôle
et insertion) → repli dit ; le dernier « montrer-plan-visite » décide ; `studio_etat_chaine` ; DPGF (lecture sans confiance,
liste tronquée refusée, bilan avec lots en provenance « outil », aléas DPGF, partiel dit, aléas utilisateur gardés, sans
complément identique).

Rencontré en route : `mission-carte-interrupteur.test.ts` (test existant, NON modifié) exige `...outilsMissionCarte(…)` en
DERNIER dans `TOOLS` ; l'outil a donc été placé juste après `outilsVariantesProgramme` (première mesure : 1 779 / 17, puis
1 780 / 16 après ce déplacement, suite complète relancée).

## 5. Taille de la copie compacte
`node scripts/preparer-deploiement.mjs copilot-chat` (Node 22.23.5, TypeScript 5.9.3) : sources 241 fichiers, 5 640 782 o →
**copie 222 fichiers, 3 243 310 o** (avant : 212 fichiers, 3 177 812 o ; **+65 498 o**, dont FILM-1 `preparerFilm` et ses
modules, `chaineRendus`) ; types effacés 236, gardés 3, resserrés 238, **0 repli**, 19 sources non envoyées ; `--verifier`
« **0 écart** » ; `taille-fonction --max 4000000` code 0 ; **marge 756 690 o**.

## 6. Décisions à prendre par Albé
- **D1 — Plan de visite : la moitié site n'est pas dans la base.** PONT-VISITE-1 (site `c2-pont-visite-1`, `74111249c`) n'est
  pas dans `mpp-integration-15` : `pontCommandesSite.ts` ne range pas encore la trace « plan-visite », et le catalogue du
  pont (`CATALOGUE_COMMANDES_CHAT`, copie Studio) n'a pas `montrer-plan-visite` (le catalogue complet l'a, `chat: false`).
  Le chat sait lire la trace (même forme que PONT-VISITE-1) mais **n'en trouvera aucune** tant que PONT-VISITE-1 n'est pas
  intégré. À décider : intégrer PONT-VISITE-1 (attention : il met `CHAINE_RENDUS_OPTIONS_ACTIVES = true` côté site, alors que
  FILM-VISITE-2 l'a gardé à `false` avec l'essai local — à réconcilier) ; côté Studio, la copie du pont avec
  `montrer-plan-visite` dans `CATALOGUE_COMMANDES_CHAT` (décrite par PONT-VISITE-1 § 3.1, non faite ici).
- **D2 — Séquence du film.** Elle n'est jamais jointe aujourd'hui (§ 3.1). Pour qu'elle parte : passer le scénario par
  `preparerFilm` AVANT la carte (FILM-1 § 6 points 2–3, `studio-films.ts`), pour que l'utilisateur valide le scénario
  préparé ; cela change les propositions de films (à mettre derrière ce même interrupteur). Ou accepter « séquence calculée par
  la machine de rendu ». Registre de certification photoréaliste (FILM-1 § 6.4) toujours absent côté Edge.
- **D3 — DPGF : le site doit l'envoyer.** Le serveur lit `contexte.travauxDpgf` mais AUCUNE page ne le remplit encore. Côté
  site (non fait, hors périmètre du chat) : là où le chiffrage est connu (`EcranBimCout.tsx` / `useBimConversation`),
  calculer `dpgfAvecSaisies(…)`, puis `setActiveCopilotContext({ travauxDpgf: { lots: lotsTravauxDepuisDpgf(d), totalLotsHT: somme des lots, source: sourceDpgf(d), aleasTaux: d.aleas.taux, lignesARenseigner: d.lignesARenseigner, complet: d.complet } })`
  et l'ajouter au corps envoyé par `copilotClient.ts` (comme `pageSnapshot`). Le contexte est fusionné avec le contexte
  enregistré de la conversation : une DPGF ancienne reste valable tant que la page n'en envoie pas une autre (à vider si le
  modèle change). La carte « Ouvrir la DPGF » (BIM-CHIFFRAGE-3 § 6.3) et le bilan « à rebours » (`projet-contexte.ts`) ne sont
  pas branchés.
- **D4 — Facturation** : rien d'ouvert ni de changé. Si la séquence ou le plan de visite rendent un jour le rendu plus
  coûteux (GPU), le prix passe par la grille et IMAGES-4, pas par ce lot.
- **D5 — Allumer** `COPILOT_CHAINE_RENDUS` après le déploiement de cette branche (commande § 7.3), seulement quand D1/D3 sont
  tranchées si tu veux voir le plan de visite et la DPGF agir ; la version des plans agit dès l'allumage.

## 7. Commandes PowerShell (Albé)

7.1 Vérifier la branche dans un worktree (aucun effet sur la production) :
```powershell
node --version
cd C:\Users\maigr\Dev\mimmoza-front-v2
git log --oneline -1 branchements-chat-1
git worktree list
git -c core.autocrlf=false worktree add ..\mimmoza-front-v2-bc1 branchements-chat-1
New-Item -ItemType Junction -Path ..\mimmoza-front-v2-bc1\node_modules -Target C:\Users\maigr\Dev\mimmoza-front-v2\node_modules
cd C:\Users\maigr\Dev\mimmoza-front-v2-bc1
if ($env:MAJ_GOLDEN) { Remove-Item Env:MAJ_GOLDEN }
$S = "./supabase/functions/copilot-chat/__outils__/deno-node.mjs"
node --experimental-transform-types --no-warnings --import $S --test supabase/functions/copilot-chat/registre-golden.test.ts supabase/functions/copilot-chat/urbanisme-golden.test.ts supabase/functions/copilot-chat/mission-carte-golden.test.ts supabase/functions/copilot-chat/registre-integration.test.ts supabase/functions/copilot-chat/faisabilite-variantes-allume.test.ts
node --experimental-transform-types --no-warnings --import $S --test supabase/functions/copilot-chat/branchements-chat-1-eteint.test.ts
node --experimental-transform-types --no-warnings --import $S --test supabase/functions/copilot-chat/branchements-chat-1-allume.test.ts
node --experimental-transform-types --no-warnings --import $S --test supabase/functions/copilot-chat/agent/branchements-chat-1-chaine.test.ts
node --experimental-transform-types --no-warnings --import $S --test supabase/functions/copilot-chat/agent/mission-carte-interrupteur.test.ts supabase/functions/copilot-chat/integration14-marchand.test.ts supabase/functions/copilot-chat/integration14-marchand-eteint.test.ts
node --experimental-transform-types --no-warnings --import $S --import ./evals/copilot/fiabilite/__outils__/capture-serve.mjs --import ./scripts/crochets-tests.mjs evals/copilot/fiabilite/banc-fiabilite.ts
node node_modules/typescript/bin/tsc -p supabase/functions/copilot-chat/__outils__/tsc/tsconfig.index.json
node scripts/preparer-deploiement.mjs copilot-chat
node scripts/taille-fonction.mjs copilot-chat --max 4000000
node scripts/preparer-deploiement.mjs copilot-chat --verifier
git status --short
```
Attendu : Node ≥ v22.18 ; goldens **17, 11, 11, 4, 10** ; **2/2**, **5/5**, **12/12** ; **3 + 5 + 2** ; banc « 67 cas — 63
vert(s), 1 rouge(s), 3 non testable(s) », seul rouge FIA-A06, « 0 régression(s) » ; tsc sans sortie ; copie « **222 fichiers,
≈ 3 243 310 octets** » ; `taille-fonction` sans ÉCHEC ; `--verifier` « 0 écart » ; `git status` vide.

7.2 Retirer le worktree :
```powershell
cd C:\Users\maigr\Dev\mimmoza-front-v2
cmd /c rmdir ..\mimmoza-front-v2-bc1\node_modules
git worktree remove ..\mimmoza-front-v2-bc1
```

7.3 Interrupteur (SEULEMENT après le déploiement de `copilot-chat` contenant cette branche, avec ton accord ; aucun
redéploiement nécessaire pour poser ou retirer le secret) :
```powershell
npx supabase secrets set "COPILOT_CHAINE_RENDUS=actif" --project-ref fwvrqngbafqdaekbdfnm
npx supabase secrets list --project-ref fwvrqngbafqdaekbdfnm
```
Essai (connecté, conversation avec un projet en 3D et un dossier de plans d'architecte produit) : « quelle version des plans
partira avec le film ? » → « Version des plans : pd1-… » ; lancer une visite 360° → message « Version des plans transmise
(pd1-…) » ; dans Supabase, `studio_jobs.options->>'version_plans'` du travail = cette version.
Retour arrière (immédiat, sans redéploiement) :
```powershell
npx supabase secrets unset COPILOT_CHAINE_RENDUS --project-ref fwvrqngbafqdaekbdfnm
```

## 8. Ce qui reste
- D1 (PONT-VISITE-1 site + copie Studio du pont), D2 (séquence alignée sur le scénario), D3 (envoi de la DPGF par la page).
- La version des plans n'est vérifiée qu'au LANCEMENT (temps 2) ; le devis (temps 1) ne l'annonce pas encore (le chat peut
  la donner avec `studio_etat_chaine`).
- « Relancer » une visite en échec (site) garde ses anciennes options (PONT-VISITE-1 § 5.2) : non traité ici.
- Deno réel, navigateur, essai en production : non faits.

## 9. Récapitulatif pour Codex
Lot BRANCHEMENTS-CHAT-1 (08/12/2026), dépôt mimmoza-front-v2, branche branchements-chat-1 partie de mpp-integration-15
(a61e9c5b). Rien poussé, déployé ni migré ; aucun golden régénéré ; aucun test existant modifié ; Studio non touché.
But : brancher dans le chat (supabase/functions/copilot-chat) quatre chaînes déjà codées côté site/Studio, derrière le secret
COPILOT_CHAINE_RENDUS, ÉTEINT par défaut (seule la valeur « actif » allume ; patron de COPILOT_BILAN_MARCHAND).
Éteint : outils, registre, prompt et lancements strictement identiques à avant (tests à l'appui).
Allumé :
1) version des plans : studio_lancer_rendu (temps 2) lit les traces copilot_action_runs du Studio (params.origine=studio,
   commande=plans-architecte), prend la version « pd1-… » du DERNIER dossier (versionPlansConnue du site) et l'ajoute à
   options.version_plans de tout rendu ; sans version : rien, « Version non vérifiée » dit ;
2) plan de visite : pour une visite 360°, trace params.type=plan-visite de la requête du dernier compte rendu
   montrer-plan-visite (règle de PONT-VISITE-1) → options.plan_visite ; autre version que les plans : rien n'est lancé.
   ATTENTION : PONT-VISITE-1 (site 74111249c) n'est pas dans mpp-integration-15, donc aucune trace n'existe encore ;
3) film : séquence mimmoza.sequence-film calculée par FILM-1 preparerFilm sur le bâtiment dessiné, jointe dans
   options.sequence_film SEULEMENT si elle suit exactement le scénario validé (même empreinte) — mesuré : jamais le cas
   aujourd'hui (preparerFilm modifie les scénarios VIS-46), donc non jointe et c'est dit ;
4) DPGF → bilan : calculer_bilan_financier en mode programme (sdp_m2) prend travauxParLot (+ aléas de la DPGF si absents)
   depuis le CONTEXTE de la page travauxDpgf = { lots, totalLotsHT, source, aleasTaux, lignesARenseigner, complet }
   (lecture sans confiance, somme des lots = totalLotsHT sinon refusé) ; AUCUNE page ne l'envoie encore.
Repli : base qui refuse les clés → un seul nouvel essai sans elles, dit. Nouvel outil studio_etat_chaine (lecture, 0 jeton).
Fichiers : nouveau agent/chaine-rendus.ts ; modifiés agent/studio.ts (dépôt tracesCommandeStudio, EnvStudio.chaineRendus,
bloc chaîne + insererTravail avec repli dans lancerRendu, message), index.ts (import, TOOLS après outilsVariantesProgramme,
aiguillage avant le switch, envStudio, phrase dans la règle 4sexvicies, filtre vertical, outil proposé au tour),
_shared/finance/chatBilan.ts (paramètre complement facultatif), _shared/registre/meta-copilot.ts (META_INTERRUPTEURS),
agent/reponse-blocs.ts (libellé). Tests : branchements-chat-1-eteint (2), branchements-chat-1-allume (5),
agent/branchements-chat-1-chaine (12).
Résultats : suite serveur 249 fichiers 1 780 réussis / 16 échecs d'environnement connus ; goldens 17/11/11/4/10 sans
régénération ; banc 67 cas, 63 verts, seul rouge FIA-A06, 0 régression ; tsc copilot-chat 0 erreur ; copie compacte 222
fichiers, 3 243 310 o (+65 498 o), 0 repli, 0 écart, marge 756 690 o.
Décisions ouvertes : D1 intégrer PONT-VISITE-1 (et réconcilier CHAINE_RENDUS_OPTIONS_ACTIVES du site) + copie Studio du pont
avec montrer-plan-visite ; D2 séquence alignée sur le scénario (preparerFilm avant la carte) ; D3 la page doit envoyer
travauxDpgf (EcranBimCout / copilotClient) ; D4 aucune facturation ouverte ; D5 allumer après déploiement :
npx supabase secrets set "COPILOT_CHAINE_RENDUS=actif" --project-ref fwvrqngbafqdaekbdfnm (retrait : secrets unset).
