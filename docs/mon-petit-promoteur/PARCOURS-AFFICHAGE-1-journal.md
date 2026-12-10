# PARCOURS-AFFICHAGE-1 — journal (09/12/2026)

Branche `parcours-affichage-1`, créée depuis `parcours-integration-2` (083e4b4f). C'est une PROPOSITION : pas de push,
aucun déploiement, aucune dépense, aucune branche existante modifiée, dossier principal du site laissé sur `main`.
Périmètre : composants d'affichage du front (`src/spaces/copilot/rendu/**`) et tests nouveaux. Aucun fichier `supabase/**`
modifié. Aucune assertion existante modifiée.

| Commit | Contenu |
|---|---|
| `75321846` | affichage (contraintes réglementaires, second bilan) + 7 tests de rendu |
| (ce commit) | ce journal |

## 1. Contraintes réglementaires : alertes de gabarit, chiffres lus, non chiffrés

### Ce que le contrat transporte (constat, `_shared/conversation/blocs.ts`, inchangé)

- `alertesGabarit` (facultatif) : `{ objet, message, alertes: [{ champ, nature, message, reference? }], mention }`. Il n'y a
  PAS de champ séparé « valeur du projet », « valeur lue », ni de lien dans une alerte : les deux valeurs sont écrites dans
  `message` (« hauteur du projet 7,44 m > 7 m lus ») et l'article / la page dans `reference`.
- `chiffres` ne fait PAS partie du bloc (le validateur refuserait la clé). Il arrive au navigateur dans la sortie publique
  de l'outil `synthese_urbanisme` (`data.chiffres`, interrupteur `COPILOT_URBA_CHIFFRES=actif`), dans le MÊME message que
  le bloc. Les données M03 / M06 / M07 (`donnees.chiffres`, `donnees.controle_gabarit`) n'arrivent pas au navigateur.

### Raccordement choisi (sans toucher au contrat)

`rendu/chiffresUrbanisme.ts` (nouveau, pur) :
- `lireChiffresUrbanisme` : lecture SANS confiance (version `urba-chiffres-1` seulement ; valeur sans nombre ou sans source
  → non affichée ; jamais de valeur fabriquée). Lignes : hauteur (avec sa référence de mesure), niveaux, emprise, recul sur
  voie, retrait des limites (fixe, prospect avec formule et minimum, implantation sur limite), pleine terre, COS. Chaque
  ligne : document, article, page, extrait (infobulle), réserves.
- Lien : seulement les liens admis par le contrat (`lienPublicAdmis` : Géoportail de l'urbanisme, Géorisques) ;
  `#page=N` ajouté quand la page est connue et que le lien n'a pas déjà d'ancre.
- `chiffresDesSorties` + `associerChiffres` / `chiffresDuBloc` : les chiffres de la sortie d'outil sont rattachés
  (WeakMap) aux blocs « contraintes réglementaires » du même message par `extraction.ts`. Le bloc validé n'est pas modifié
  et la forme de `RendusMessage` non plus (testé : mêmes clés).
- `alertesAffichables` : dépassements d'abord (ordre d'origine conservé), puis non contrôlés, puis informations ; la
  valeur LUE du même champ et son lien sont joints quand les chiffres du message sont connus (sinon rien n'est ajouté).

### `ContraintesReglementaires.tsx` (AVANT → APRÈS)

AVANT
```tsx
export function ContraintesReglementaires({ bloc }: { bloc: BlocContraintesReglementaires }) {
  const [ouverts, setOuverts] = useState(false);
  const env = bloc.enveloppe;
  …
      <p className="mzr-secondaire">{bloc.document}</p>
      <Tableau titre="Règle" lignes={bloc.regles} colonneDate={false} />
      {env && (
```
APRÈS
```tsx
export function ContraintesReglementaires({ bloc, chiffres }: { bloc: BlocContraintesReglementaires; chiffres?: ChiffresAffiches | null }) {
  const [ouverts, setOuverts] = useState(false);
  const env = bloc.enveloppe;
  const lus = chiffres !== undefined ? chiffres : chiffresDuBloc(bloc);
  …
      <p className="mzr-secondaire">{bloc.document}</p>
      {bloc.alertesGabarit && <AlertesGabarit a={bloc.alertesGabarit} chiffres={lus} />}
      <Tableau titre="Règle" lignes={bloc.regles} colonneDate={false} />
      {lus && <ChiffresLus c={lus} />}
      {env && (
```
- `AlertesGabarit` : « Contrôle — {objet} », message, puis « **Dépassement à vérifier par un professionnel** (N) » et la
  liste courte (grandeur — message · valeur lue : … · Article …, p. … · lien « page du règlement » si connu), puis
  « Non contrôlé » / « Information », puis la mention. Jamais « conforme » (testé sur le rendu).
- `ChiffresLus` : tableau « Valeur lue au règlement | Valeur | Source (article, page) » + lien « page du règlement » ;
  « Non chiffré par le règlement — aucune valeur supposée » : grandeur — motif (article, page).
- Bloc de contrôle de M06 / M07 (`blocControleGabarit` : aucune règle recopiée) : seules les alertes s'affichent.

Rendu (données FICTIVES du test), interrupteur allumé, chat :
```
Contraintes réglementaires — zone UC
À vérifier par un professionnel. …
Contrôle — Gabarit du service moteur (R+1, fictif)
  Dépassement à vérifier par un professionnel (2)
  • Hauteur maximale — hauteur du projet 7,44 m > 7 m lus. · valeur lue : 7 m à l’égout du toit ou à l’acrotère · Article UC 10, p. 28 · page du règlement
  • Emprise au sol — emprise du projet 595 m² = 40,01 % > 40 % lus. · valeur lue : 40 % du terrain · Article UC 9, p. 28 · page du règlement
  • Non contrôlé — Recul sur voie : recul sur voie non contrôlé : plusieurs valeurs lues. · Article UC 6, p. 26
[tableau des règles, inchangé]
Valeur lue au règlement | Valeur | Source (article, page)
Hauteur maximale | 7 m à l’égout du toit ou à l’acrotère | Règlement fictif de test — Article UC 10, p. 28 · page du règlement
Emprise au sol | 40 % du terrain | … — Article UC 9, p. 28
Retrait des limites séparatives | prospect (H - 3), minimum 3 m | … — Article UC 7, p. 27
Pleine terre | 35 % du terrain | … — Article UC 13, p. 32
Non chiffré par le règlement — aucune valeur supposée
  • Recul sur voie — plusieurs valeurs selon la voie : à préciser (Article UC 6, p. 26)
```

## 2. Second bilan (DPGF du moteur) et « Retenir ce bilan »

Constat (blocs de `blocsSecondBilan`, dossierMoteur.ts) : `synthese_financiere` (composant existant, avertissement
« Gabarit du moteur : N dépassement(s) … » déjà affiché), `texte` (Markdown, contrôle compris), `action` (bouton), puis le
bloc de contrôle `contraintes_reglementaires` (alertes, rendu ci-dessus). Tout s'affiche.

Défaut trouvé : le bouton « Retenir ce bilan » passait par la barre d'actions générique, qui MASQUE toute action non locale
quand le message n'a pas de projet (`actionDisponible` exige `projetId`). Or le serveur (`retenirBilanDuMessage`,
mission-fond.ts) ne lit que `contexte.retenir_bilan` et `contexte.mission`. Et après le clic, aucun état visible.

`BlocActions.tsx` (AVANT → APRÈS)

AVANT
```tsx
  const autres = bloc.actions.filter((a) => a.action !== 'repondre_mission');
  return (
    <>
      {reponses.map((a) => <ReponseMission … />)}
```
APRÈS
```tsx
  const retenir = bloc.actions.filter((a) => a.action !== 'repondre_mission' && estRetenirBilan(a));
  const autres = bloc.actions.filter((a) => a.action !== 'repondre_mission' && !estRetenirBilan(a));
  return (
    <>
      {reponses.map((a) => <ReponseMission … />)}
      {retenir.map((a) => <RetenirBilan key={`retenir:${a.objet.id}`} action={a} />)}
```
- `retenirBilan.ts` (pur) : même message qu'avant quand le projet est connu (action `afficher_bilan`, libellé « Retenir
  ce bilan », `versionProjet` si connue) ; sans projet, repli `mission-sans-projet` — même convention que
  `reponseMission.ts` (le serveur ne s'en sert pas). Relu par le VRAI lecteur du serveur dans le test.
- `RetenirBilan.tsx` : bouton « Retenir ce bilan » + « Le bilan de M13 reste celui de la mission tant que vous ne
  retenez pas celui-ci. » ; après le clic : bouton désactivé « Bilan retenu » (`aria-pressed`) et statut « Choix envoyé :
  ce second bilan (travaux de la DPGF du moteur) devient le bilan de référence de la mission ; la réponse suivante le
  confirme. » Sans fonction d'envoi (démo, export) : rien, comme les autres actions.
- Une action `afficher_bilan` ordinaire reste dans la barre d'actions (testé).

## 3. Tests

Lancés dans la copie (`/tmp/pa2`, `ESBUILD_MODULE=/opt/cowork-node-tools/node_modules/esbuild/lib/main.js node --import
./scripts/crochets-tests.mjs --test <fichier>`), un fichier par appel.

Nouveau : `src/spaces/copilot/rendu/parcoursAffichage1.test.ts` — **7/7** (rendu serveur React, données FICTIVES) :
1. sans `alertesGabarit` ni `chiffres` : rendu IDENTIQUE, caractère pour caractère, à celui du composant d'avant
   (figé depuis 083e4b4f), directement et via `extraireRendus` (sortie d'outil sans `chiffres`) ; clés de `RendusMessage`
   inchangées ;
2. alertes : « Dépassement à vérifier par un professionnel (2) » d'abord, article et page, aucun « conforme », en-tête
   inchangé, aucune valeur lue ni lien inventés sans chiffres ;
3. bloc de contrôle seul (M06 / M07) : alertes seules, aucun tableau ;
4. chiffres lus via l'extraction : valeurs, sources, lien `#page=28`, non chiffrés avec motif, valeur lue jointe à
   l'alerte, ordre alertes → règles → chiffres ; bloc validé non modifié ;
5. lecture sans confiance : autre version → rien ; valeur sans source ou non numérique → non affichée ; lien hors
   Géoportail / Géorisques → retiré ; seulement des non chiffrés (cas Lyon « document graphique ») ;
6. second bilan RÉEL (`blocsSecondBilan` + `blocControleGabarit`, entrées fictives) validé par `validerMessageBlocs` :
   avertissement du gabarit dans la synthèse, alertes du bloc de contrôle, bouton visible SANS projet, message relu par
   `retenirBilanDuMessage` (mission-fond.ts) → `mc-fictif-pa1`, état « Bilan retenu » désactivé ;
7. autre action `afficher_bilan` : inchangée.

Note : les composants importent `@shared/…` (alias de Vite, inconnu des crochets) ; le test ajoute pour lui seul la
résolution de l'alias (`module.registerHooks`), sans toucher à `scripts/crochets-tests*.mjs`.

Existants, SANS modification (tous passés) : `rendu.test.ts` 19, `integration2.test.ts` 6, `export/etudeMarche.test.ts` 7,
`configurateur.test.ts` 6, `configurateurPrix.test.ts` 3, `livrablesMission.test.ts` 2, `reponseMission.test.ts` 3,
`_shared/conversation/blocs.test.ts` 12 (lanceur deno-node).
Non lancé : `cartePlanMasse.test.ts` (module `import-plans-v1` hors de la copie partielle ; aucun fichier qu'il lit n'a changé).

tsc ciblé (`tsconfig.app.json` : strict, alias `@shared`) sur les 6 fichiers modifiés / créés + le test : **0 erreur** dans
le front ; seules erreurs : `Cannot find name 'Deno'` dans deux fichiers serveur tirés par le test (environnement, préexistant).

Captures : NON produites. La VM n'a pas de navigateur ; le poste de travail en nuage a Chrome, mais aucune voie de
transfert des fichiers sans écrire dans `C:\Users\maigr\Dev` (interdit hors de la branche). Le rendu HTML exact est
vérifié par les tests (rendu serveur React) ; l'extrait de rendu § 1 en est tiré.

## 4. Limites

- Valeur du projet / valeur lue séparées et lien d'une ALERTE : absents du contrat. Dans le chat (outil
  `synthese_urbanisme`), la valeur lue et le lien sont joints depuis `chiffres` du même message. Pour les blocs de contrôle
  des missions M06 / M07, seuls le message (qui contient les deux valeurs) et la référence s'affichent, sans lien.
  Pour aller plus loin (lot serveur, `supabase/**`) : ajouter à `AlerteGabaritAffichee` `valeurProjet`, `valeurLue`,
  `unite`, `lien` (alimentés par `alertesAffichees` depuis `AlerteGabarit.valeur_projet / valeur_reglement / source`), ou
  un champ `chiffres` validé dans le bloc. Le composant les lirait sans autre changement de forme.
- Rattachement des chiffres : au(x) bloc(s) « contraintes réglementaires » du même message ; deux synthèses de deux
  parcelles dans UN même message recevraient les chiffres de la première sortie lisible (cas non observé).
- État « retenu » : local au message affiché (perdu au rechargement) ; la confirmation durable est la réponse du chat. Un
  état persistant demanderait au serveur d'envoyer `bilanRetenu` (pont de la mission) dans un bloc.
- Changement de comportement assumé : le bouton « Retenir ce bilan » s'affiche désormais aussi sans projet connu
  (repli `mission-sans-projet`, comme `repondre_mission`). Avec projet : message identique à celui d'avant.

## Récapitulatif pour Codex

```
Dépôt mimmoza-front-v2, branche PROPOSÉE `parcours-affichage-1` (depuis `parcours-integration-2` 083e4b4f ; pas de push,
aucun déploiement). Front seulement (src/spaces/copilot/rendu/**), aucun fichier supabase/** modifié.

Fait :
1. ContraintesReglementaires.tsx affiche `alertesGabarit` (champ facultatif du bloc « contraintes_reglementaires ») :
   « Contrôle — {objet} », liste « Dépassement à vérifier par un professionnel (N) » (message, valeur lue si connue,
   article / page, lien « page du règlement » si connu), puis non contrôlés / informations, mention. Jamais « conforme ».
2. Il affiche aussi les valeurs chiffrées LUES (`data.chiffres` de la sortie de l'outil synthese_urbanisme, version
   urba-chiffres-1 ; interrupteur serveur COPILOT_URBA_CHIFFRES=actif) avec document, article, page et lien
   (#page=N, liens Géoportail / Géorisques seulement), et les `non_chiffres` avec leur motif. Rattachement par
   rendu/extraction.ts → rendu/chiffresUrbanisme.ts (WeakMap ; bloc et RendusMessage inchangés).
3. Second bilan (DPGF du moteur) : bouton « Retenir ce bilan » rendu par composants/RetenirBilan.tsx (rendu/retenirBilan.ts) ;
   visible même sans projet (repli « mission-sans-projet », comme reponseMission.ts) ; après clic : « Bilan retenu »
   désactivé + statut. Message relu par retenirBilanDuMessage (serveur) dans le test.
4. Sans alertesGabarit ni chiffres : rendu identique au caractère près (test).

Tests : src/spaces/copilot/rendu/parcoursAffichage1.test.ts 7/7 ; existants inchangés et passés : rendu 19,
integration2 6, etudeMarche 7, configurateur 6, configurateurPrix 3, livrablesMission 2, reponseMission 3, blocs 12.
Lancer (Windows) : node --import ./scripts/crochets-tests.mjs --test src/spaces/copilot/rendu/parcoursAffichage1.test.ts

Limites : une alerte du contrat n'a ni valeur du projet / valeur lue séparées ni lien (à ajouter côté serveur dans
AlerteGabaritAffichee si voulu) ; pour les blocs de contrôle M06 / M07, la valeur lue et le lien ne s'affichent donc pas.
État « retenu » local (perdu au rechargement). Captures non produites (pas de navigateur dans la VM).
Journal : docs/mon-petit-promoteur/PARCOURS-AFFICHAGE-1-journal.md
```
