# DOSSIER-BANQUE-1 — dossier de financement bancaire et brochure commerciale (journal)

Date : 03/12/2026. Branche `dossier-banque-1`, créée depuis `mpp-integration-5` (tête c1f5803f), clone de travail de la VM
`~/work/front-dossier`. Rien poussé, rien déployé, aucune migration, aucun secret, aucun paquet installé, aucun appel réseau
payant. `supabase/functions/copilot-chat/` n'est PAS modifié (contrainte de taille) ; aucun fichier existant modifié hormis
`CopilotMessage.tsx` (3 ajouts, § 4).

## 1. Ce qui est livré

Deux documents générés **dans le navigateur** (PDF et Word), sans serveur supplémentaire, depuis les données **déjà
produites par Mimmoza dans la conversation** :

1. **Dossier de financement** (comité de crédit promoteur) — 12 sections, chaque chiffre avec sa source, données absentes
   écrites « non renseignée », jamais estimées ;
2. **Brochure commerciale** (acquéreurs) — programme, localisation, typologies, prix indicatifs SEULEMENT s'ils viennent de
   l'utilisateur, visuels réels du projet (sinon emplacement prévu), mentions légales d'usage.

Point d'entrée : sous la **dernière réponse** du chat, une ligne « Dossier banque PDF · Word — Brochure PDF · Word »,
affichée seulement si la conversation contient au moins une synthèse d'urbanisme, une étude de marché ou un bilan
(`projetExploitable`). Choix : c'est l'endroit où la réponse finale est affichée et où vivent déjà les exports de la
réponse (barre « Exporter PDF / Excel / Word / PowerPoint ») ; le dossier porte sur toute la conversation (jusqu'au message
affiché), pas sur un seul message, d'où « dernière réponse seulement » (pas de boutons répétés sous chaque message).

## 2. Sources des données (aucune nouvelle donnée, aucun recalcul)

| Donnée du dossier | Lue dans | Remarque |
|---|---|---|
| Parcelle (référence, commune, INSEE, surface) | sortie de l'outil `synthese_urbanisme`, `data.parcelle` | source affichée : « Cadastre, via la synthèse d'urbanisme du … » |
| Règles (article et page), statut global, enveloppe, points non résolus | bloc `contraintes_reglementaires` (`data.bloc_affichage`, construit par `_shared/urbanisme/bloc.ts`, revalidé par `validerBloc`) ou bloc d'un message | statut toujours « à vérifier par un professionnel » ; aucune valeur « conforme » possible |
| Risques (Géorisques, Mérimée, servitudes) | `regles`/`risques` du même bloc (`_shared/urbanisme/risques.ts`) | source + date de chaque ligne ; « non vérifié » → donnée manquante |
| Marché (DVF neuf / ancien, sources datées) | bloc `etude_marche` : sortie `get_dvf_comparables` adaptée par `rendu/adaptateurs/marche.ts`, ou bloc d'un message ; mise en forme par `documentDepuisBloc` (MARCHE-1/2) | indicateurs « données jusqu'au … », neuf absent « non estimé » |
| Programme (SDP, SHAB = SDP × 0,85 [H], logements, LLS) | sortie de `calculer_bilan_financier` en mode programme (`_shared/finance/chatBilan.ts` → `bilan/programme.ts`, BILAN-2) : `data.programme`, `hypotheses_detail` | 0,85 = `DEFAUTS_PROGRAMME.ratioShabSdp` |
| Bilan (recettes HT/TTC, postes, totaux par nature, résultat, marge, seuil, sensibilités, hypothèses, réserves) | même sortie : `recettes_detail`, `postes`, `totaux_sections_eur`, `scenarios`, `hypotheses_moteur_par_defaut`, `reserves` | montants du moteur unique arrondis une fois (BILAN-2) ; commercialisation 5 % et TA 5 % + 2,5 % [H] viennent du moteur |
| Bilan partiel | même outil, `status: 'partial'` (`missing`, `question_unique`) | AUCUN montant repris |
| Repli bilan | bloc `synthese_financiere` (ex. `projet_bilan`) | synthèse seule, détail « non renseigné » |
| Planning | `hypotheses_moteur_par_defaut` (durées) | durées [H] ; calendrier daté « non renseigné » |
| Visuels | blocs `galerie_images` et `galerie_variantes` (fichiers réels des seaux du projet) | nature dite (« rendu du projet » / « image d'inspiration — non contractuelle ») |

Espace banque existant : `src/spaces/banque/` n'existe pas dans `mpp-integration-5` ; `banque-committee-report-v1` est une
fonction serveur de décision SmartScore sur un dossier banquier persistant (décision, motifs, conditions, alertes, risques).
Elle n'est ni appelée ni modifiée ; son découpage a inspiré la section « Points de vigilance ».

Sources lisibles : `sourceLisible` retire des textes du moteur les noms de fichiers, constantes et outils internes
(« défaut du moteur (BilanPromoteurPage.tsx, DEFAULT_ASSUMPTIONS …) » → « [H] valeur par défaut du bilan Mimmoza ») et
garde les références réglementaires (CGI, BOFiP). `sansConforme` remplace le mot « conforme » (« avis conforme de l'ABF »
→ « accord de l'ABF »).

## 3. Plan des deux documents

**Dossier de financement** — en-tête (titre, édition, statut du dossier) puis :
1. Synthèse de l'opération (tableau Indicateur / Valeur / Source : commune, parcelle, terrain, zone, SDP, SHAB, logements,
   CA TTC / HT, coût total, résultat, marge, prix DVF ancien / neuf ; question en attente du moteur) ;
2. Présentation de l'opération et de la parcelle ; 3. Synthèse d'urbanisme (statut, règles avec article et page, enveloppe
   indicative, points non résolus, sources) ; 4. Risques (source et date par ligne, rappel ERP) ; 5. Étude de marché
   (indicateurs datés, neuf / ancien, prix retenu au bilan, avertissements, sources) ; 6. Programme ; 7. Bilan promoteur
   (recettes, postes avec formule, total, coûts par nature, résultat, ligne de contrôle Σ postes = coût total) ;
   8. Sensibilités (4 scénarios du moteur) ; 9. Planning prévisionnel ; 10. Hypothèses et provenance ([H]) ;
   11. Points de vigilance (calculés : résultats négatifs, marge < cible, risques constatés, règles à vérifier, neuf absent…) ;
   12. Données manquantes (manques du projet + pièces bancaires non produites par Mimmoza : maîtrise foncière, permis,
   pré-commercialisation, GFA, références du promoteur, date de démarrage) ; mention.

**Brochure** — Le programme ; Localisation ; Typologies et prix ; Visuels (6 au plus, sinon un emplacement prévu) ;
Contact ; Mentions légales (non contractuel, surfaces indicatives, prix hors frais de notaire, images d'inspiration,
ERP art. L. 125-5 C. env., VEFA art. L. 261-1 s. CCH). Aucun chiffre interne (marge, coûts).

## 4. Fichiers

Nouveaux (tous dans `src/spaces/copilot/`) :

| Fichier | Rôle |
|---|---|
| `rendu/export/documentExport.ts` | modèle GÉNÉRIQUE pur (sections, paragraphes, puces, tableaux, encadrés, visuels), formats, `sourceLisible`, `sansConforme` |
| `rendu/export/donneesProjet.ts` | collecte PURE des données du projet dans la conversation (`donneesProjetDepuisConversation`, `bilanDepuisSortie`, `projetExploitable`) |
| `rendu/export/dossierBanque.ts` | assemblage PUR du dossier de financement (`dossierBanqueDepuisProjet`, `controleTotaux`) |
| `rendu/export/brochure.ts` | assemblage PUR de la brochure (`brochureDepuisProjet`) |
| `rendu/export/documentExportPdf.ts` | rendu PDF (jsPDF + autotable, charte et mécanique de `etudeMarchePdf.ts`) |
| `rendu/export/documentExportWord.ts` | rendu Word (docx, charte de `etudeMarcheWord.ts`), images `ImageRun` |
| `rendu/export/exporterDossierProjet.ts` | téléchargement navigateur ; lit les visuels (URL signée → canevas → JPEG) ; bibliothèques chargées au clic |
| `rendu/export/dossierBanque.test.ts` | 8 tests (§ 5) |
| `components/DocumentsProjet.tsx` | boutons « Dossier banque » / « Brochure » (PDF / Word) |

`etudeMarche*.ts` ne sont pas modifiés : le rendu générique reprend leur mécanique (mêmes couleurs, `textePdf`,
autotable, pied de page paginé, tableaux docx) plutôt que de les refactorer.

Fichier existant modifié : `src/spaces/copilot/components/CopilotMessage.tsx`.

AVANT (l. 108-110) :
```tsx
const ParcelDecisionDossier = lazy(() =>
  import('../dossier/ParcelDecisionDossier').then((m) => ({ default: m.ParcelDecisionDossier })),
);
```
APRÈS :
```tsx
const ParcelDecisionDossier = lazy(() =>
  import('../dossier/ParcelDecisionDossier').then((m) => ({ default: m.ParcelDecisionDossier })),
);
// DOSSIER-BANQUE-1 : dossier banque et brochure (PDF / Word) sous la dernière réponse, chargés à l'affichage.
const DocumentsProjet = lazy(() => import('./DocumentsProjet').then((m) => ({ default: m.DocumentsProjet })));
```

AVANT (l. 151) :
```tsx
  const [exporting, setExporting] = useState<'pdf' | 'xlsx' | 'docx' | 'pptx' | null>(null);
```
APRÈS :
```tsx
  // DOSSIER-BANQUE-1 : conversation jusqu'à ce message ; boutons du dossier seulement sous la dernière réponse.
  const messagesProjet = useMemo(() => { const i = messages.findIndex((m) => m.id === message.id); return i < 0 ? [] : messages.slice(0, i + 1); }, [messages, message.id]);
  const estDerniereReponse = useMemo(() => [...messages].reverse().find((m) => m.role === 'assistant')?.id === message.id, [messages, message.id]);
  const [exporting, setExporting] = useState<'pdf' | 'xlsx' | 'docx' | 'pptx' | null>(null);
```

AVANT (fin de la barre « Exporter », l. 424-426) :
```tsx
          {exportError && <span role="alert">{exportError}</span>}
        </div>
      )}
```
APRÈS :
```tsx
          {exportError && <span role="alert">{exportError}</span>}
        </div>
      )}
      {message.status === 'complete' && estDerniereReponse && <CopilotRenderBoundary label="Documents du projet"><Suspense fallback={null}>
        <DocumentsProjet messages={messagesProjet} />
      </Suspense></CopilotRenderBoundary>}
```

## 5. Tests et contrôles (exécutés dans la VM)

`src/spaces/copilot/rendu/export/dossierBanque.test.ts` — **8 / 8** :
1. `sourceLisible` retire fichiers, constantes, outils internes ; garde [H] et les références réglementaires ;
2. collecte : urbanisme, marché, bilan complet, 2 visuels ; un bilan partiel postérieur ne remplace pas le complet ;
3. projet SYNTHÉTIQUE complet (bilan = VRAIE sortie de `calculateChatBilan`, SDP 1 200 m², 5 200 €/m², foncier 900 000 €,
   1 900 €/m² SDP ; DVF fictif `villeMoyenneFictive`) : toute valeur renseignée a une source ; SHAB = 1 020 m² « SDP × 0,85 [H] » ;
   commercialisation « 5 % CA [H] » et poste « 5 % × CA HT » ; TA « 5 % » et « 2,5 % » [H] et formule du poste ;
   règle « Article UB 10, p. 29 / lue au règlement — à vérifier » ; jamais « conforme » ; aucun nom interne ;
4. Σ postes = coût total ; CA − coût = résultat ; Σ sections = coût total ; total du tableau = montant du moteur ;
   4 scénarios, vigilance « 3 scénario(s) sur 4 … négatif » ;
5. projet INCOMPLET (bilan partiel sans prix) : aucun montant en euros dans tout le document, chaque manque listé
   (urbanisme, risques, marché, prix de vente, sensibilités, planning, parcelle), SHAB 680 m² « SDP × 0,85 [H] » ;
6. brochure : prix utilisateur « 5 200 € par m² habitable (TTC, base à confirmer) », visuels réels marqués,
   emplacement sans image sinon, mentions légales, ni marge ni coût ;
7. PDF (≥ 4 pages, `%PDF-`) et Word (toutes les sections) ; image PNG intégrée (PDF et `word/media/`), le visuel non
   résolu garde son emplacement ;
8. interface : `DocumentsProjet.tsx` et son branchement dans `CopilotMessage.tsx` (lecture du source).

Non-régression : `etudeMarche.test.ts`, `rendu.test.ts`, `integration2.test.ts`, `configurateur.test.ts`,
`rapportExport.test.ts` : **48 / 48** ; `studio3d/vis85Integration`, `vis45ChatUnique`, `missionPreparation3D` (lisent
`CopilotMessage.tsx`) : **33 / 33**. Aucun test existant modifié.

tsc : nouveaux fichiers + test avec `tsconfig.app.json` étendu (`noUnusedLocals`, `noUnusedParameters`, types `node`) :
**rc 0** ; `CopilotMessage.tsx` (et ses dépendances) avec `tsconfig.app.json` : **rc 0, 0 erreur**. Configurations
temporaires retirées. ESLint : **non exécuté** (coupé à 170 s deux fois dans la VM) — à lancer sous Windows (§ 6).
Contrôle visuel : PDF de l'aperçu (projet synthétique) lu par `pdftotext` : 8 pages, accents et « € » corrects. Aucun
essai dans un vrai navigateur (lecture des visuels du stockage) : à faire par Albé.

Commande exacte (VM ; sous Windows, sans `ESBUILD_MODULE`) :
```
ESBUILD_MODULE=$HOME/work/vc/node_modules/esbuild/lib/main.js node --import ./scripts/crochets-tests.mjs --test src/spaces/copilot/rendu/export/dossierBanque.test.ts
```

## 6. Commandes PowerShell pour Albé

```powershell
cd C:\Users\maigr\Dev\mimmoza-front-v2
git log --oneline -3 dossier-banque-1
git worktree add ..\mimmoza-front-v2-dossier dossier-banque-1
cd ..\mimmoza-front-v2-dossier
cmd /c mklink /J node_modules ..\mimmoza-front-v2\node_modules
node --import ./scripts/crochets-tests.mjs --test src/spaces/copilot/rendu/export/dossierBanque.test.ts
node --import ./scripts/crochets-tests.mjs --test src/spaces/copilot/rendu/export/etudeMarche.test.ts src/spaces/copilot/rendu/rendu.test.ts
npx eslint src/spaces/copilot/rendu/export src/spaces/copilot/components/DocumentsProjet.tsx src/spaces/copilot/components/CopilotMessage.tsx
npx tsc -p tsconfig.app.json --noEmit
npm test
npm run dev
```
Essai manuel : une conversation avec synthèse d'urbanisme + étude de marché + bilan (« bilan pour 1 200 m² de SDP,
5 200 €/m², terrain 900 000 € ») ; sous la dernière réponse : « Dossier banque PDF », « Word », « Brochure PDF », « Word ».

## 7. Branchement chat restant à faire (NON fait : `copilot-chat/` hors périmètre)

1. Livrables : `TypeLivrable` contient déjà `dossier_banque` et `brochure` (`_shared/conversation/blocs.ts`). Dans
   `copilot-chat/agent/reponse-blocs.ts`, quand la conversation porte un bilan complet (`calculer_bilan_financier`
   `status: 'ok'`, `mode: 'programme'`), ajouter à la `grille_livrables` deux livrables `{ type: 'dossier_banque',
   statut: 'pret', format: 'PDF / Word' }` et `{ type: 'brochure', … }` ; côté front, `GrilleLivrables.tsx` appellerait
   `exporterDossierProjet(nature, format, messages)` (mêmes fonctions ; aucun calcul serveur).
2. Consigne du modèle (une phrase) : « Pour un dossier banque ou une brochure, ne rédige pas le document : indique les
   boutons « Dossier banque » et « Brochure » sous la réponse. »
3. Tenir le budget de taille de `copilot-chat` : seul un ajout de quelques lignes dans `reponse-blocs.ts`, aucun import du
   front.

## 8. Limites connues

- Typologies, adresse commerciale, quartier, contact, maîtrise foncière, permis, pré-commercialisation, GFA : non
  produits par Mimmoza → toujours « non renseignés ».
- Bilan `projet_bilan` (premier bilan) : relu seulement via son bloc `synthese_financiere` (synthèse sans détail).
- Planning : durées par défaut du moteur, sans dates.
- Le symbole « Σ » des formules du moteur n'existe pas dans la police standard du PDF (retiré par `textePdf`).

## 9. Récapitulatif pour Codex

```
LOT DOSSIER-BANQUE-1 — Mimmoza (SaaS PropTech, front Vite/React, dépôt mimmoza-front-v2). Branche dossier-banque-1
(depuis mpp-integration-5 c1f5803f). Rien poussé ni déployé ; copilot-chat non modifié.
BUT : générer DANS LE NAVIGATEUR (PDF via jsPDF+jspdf-autotable, Word via docx) un « Dossier de financement » pour
comité de crédit promoteur et une « Brochure commerciale », à partir des données déjà produites dans la conversation du
chat, sans recalcul ni invention (donnée absente = « non renseignée » ; chaque chiffre avec sa source ; urbanisme
« à vérifier par un professionnel », jamais « conforme » ; hypothèses par défaut marquées [H]).
FICHIERS (src/spaces/copilot/) :
- rendu/export/documentExport.ts : modèle générique pur DocumentExport (sections/paragraphe/puces/tableau/encadre/visuel),
  sourceLisible (retire noms de fichiers/outils internes), sansConforme.
- rendu/export/donneesProjet.ts : donneesProjetDepuisConversation(messages) lit synthese_urbanisme (parcelle +
  bloc_affichage contraintes_reglementaires), get_dvf_comparables (bloc etude_marche via adaptateurs/marche.ts),
  calculer_bilan_financier mode programme (BILAN-2 : programme, postes, totaux, scénarios, hypothèses), blocs
  galerie_images / galerie_variantes / synthese_financiere ; bilanDepuisSortie ; projetExploitable.
- rendu/export/dossierBanque.ts : dossierBanqueDepuisProjet(d, date) → 12 sections (synthèse, parcelle, urbanisme,
  risques, marché, programme, bilan, sensibilités, planning, hypothèses, vigilance, manques) ; controleTotaux.
- rendu/export/brochure.ts : brochureDepuisProjet(d, date) (prix seulement si fournis par l'utilisateur, visuels réels
  sinon emplacement, mentions légales).
- rendu/export/documentExportPdf.ts, documentExportWord.ts : rendus (charte de etudeMarchePdf/Word).
- rendu/export/exporterDossierProjet.ts : téléchargement + lecture des visuels (URL signée → JPEG).
- components/DocumentsProjet.tsx + 3 ajouts dans components/CopilotMessage.tsx : boutons « Dossier banque PDF/Word » et
  « Brochure PDF/Word » sous la DERNIÈRE réponse, si la conversation a urbanisme, marché ou bilan.
TESTS : rendu/export/dossierBanque.test.ts (8/8) — projet synthétique complet (vraie sortie calculateChatBilan) et
incomplet ; SHAB = SDP × 0,85 [H] ; commercialisation 5 % et TA 5 % + 2,5 % [H] venus du moteur ; Σ postes = coût total ;
CA − coût = résultat ; aucun « conforme » ; aucun montant inventé ; PDF et Word générés. Non-régression 48/48 et 33/33.
tsc rc 0 (fichiers touchés). ESLint non exécuté (VM trop lente).
RESTE : branchement serveur (livrables dossier_banque / brochure dans copilot-chat/agent/reponse-blocs.ts + une phrase de
consigne) ; essai navigateur avec visuels réels ; ESLint et npm test sous Windows.
Commande test : node --import ./scripts/crochets-tests.mjs --test src/spaces/copilot/rendu/export/dossierBanque.test.ts
```
