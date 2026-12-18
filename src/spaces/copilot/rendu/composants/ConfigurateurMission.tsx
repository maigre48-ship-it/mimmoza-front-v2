// src/spaces/copilot/rendu/composants/ConfigurateurMission.tsx
// =============================================================================
// CONFIG-1 — Configurateur de mission à la carte, DANS le fil du chat (pas de nouvel écran, pas de route).
// Modules à cocher par groupe, dépendances (« Exige », « Remplaçable », « Conseillé »), prix de chaque module en
// jetons. Les prix et le total sont CALCULÉS PAR LE CODE (catalogue validé + `calculerDevisMission`), jamais lus dans
// le bloc ni écrits par le modèle ; le serveur les recalcule à la validation. « Valider la mission » ouvre une
// confirmation explicite ; seule la confirmation envoie la validation au chat. Aucun débit n'a lieu avant.
// Accessible au clavier (cases et boutons natifs, focus déplacé sur la confirmation, Échap pour revenir), annonces
// polies des ajouts / retraits de dépendances, jetons `--mpp-*` (via les variables `--mzr-*` de rendu.css), mobile :
// liste verticale, total collé en bas du bloc.
// CONFIG-M07-FRONT-1 : toutes les fonctions du configurateur reçoivent la GRILLE DU BLOC (`grilleDuBloc`, version +
// empreinte envoyées par le serveur) : 2026-12-c-m07 (M07 ouvert, interrupteur serveur COPILOT_MISSION_M07) si le bloc la
// désigne exactement, sinon la grille active — un bloc de la grille active s'affiche alors à l'identique.
// FILM-L5-1 (lot L5) : grille 2026-12-f (M07 + M15) reconnue ; quand M15 est coché et que le bloc propose des scénarios
// (`scenariosFilm`, envoyés par le serveur seulement interrupteur COPILOT_MISSION_FILM allumé), le CHOIX D'UN SCÉNARIO est
// obligatoire (celui par défaut est pré-choisi) et part avec la validation. Bloc sans scénarios : affichage d'avant.
// FILM-PONT-ATELIER-1 (D-FM-2) : quand M15 est coché et que le bloc propose des versions de l'Atelier 3D (`versionsAtelier`,
// serveur, interrupteur COPILOT_MISSION_FILM), le CHOIX DE LA VERSION À FILMER est obligatoire (la plus récente
// pré-choisie) et part avec la validation. M15 « impossible ici » faute de version : consigne vers l'Atelier sous la raison.
// Bloc sans versions : affichage d'avant.
// IMAGES-MISSION-1 : grille 2026-12-g (M07 + M14) reconnue ; quand M14 est coché et que le bloc propose des vues
// (`vuesImages`, envoyées par le serveur seulement interrupteur COPILOT_MISSION_IMAGES allumé), le CHOIX DE 1 À 6 VUES du
// catalogue est obligatoire ; le prix de M14 est PAR VUE (quantité = nombre de vues) et les vues partent avec la
// validation. Bloc sans vues : affichage et devis d'avant, à l'identique.
// PARCOURS-INTEGRATION-6 : entrée « Maquette produite par M07 (à venir) » (clé `va1-m07`, serveur, interrupteur
// COPILOT_M07_VERSION_ATELIER) montrée SEULEMENT si M07 est coché (`versionsAtelierVisibles`) ; bloc sans elle : d'avant.
// MULTI-PARCELLES-UI-2 : quand le bloc porte `choixUnite` (serveur, interrupteur COPILOT_MISSION_MULTI_PARCELLES : unité à
// cheval sur plusieurs zones du PLU, parcelles non contiguës…), un CHOIX EXPLICITE est obligatoire avant « Valider la
// mission » : « traiter séparément » (une demande de devis pré-remplie par groupe, ce devis-ci n'est pas validé) ou
// « continuer sur la parcelle de référence » (case à cocher reprenant la réserve « à valider par un professionnel »).
// Le message de validation, le devis et la facturation ne changent pas. Bloc sans `choixUnite` : affichage d'avant.
// CARTE-FONCIER-1 : quand le bloc porte `foncier` (serveur, interrupteur COPILOT_CARTE_PRIX_FONCIER), la confirmation
// montre, à côté du prix de vente, le champ « Prix d'acquisition du foncier (€ HT, facultatif) » PRÉREMPLI avec le prix cité
// dans la conversation ; il part avec la validation (bilan M13 coché). Bloc sans `foncier` : affichage d'avant.
// CARTE-PROGRAMME-1 : quand le bloc porte `programmeSouhaite` (serveur, interrupteur COPILOT_CARTE_PROGRAMME), la
// confirmation montre « Nombre de logements souhaité (facultatif) » (M06 coché) et « Marge cible (% du CA HT, facultatif) »
// (M13 coché), PRÉREMPLIS avec les valeurs citées dans la conversation ; ils partent avec la validation (la surface moyenne
// citée accompagne le nombre de logements). Bloc sans `programmeSouhaite` : affichage d'avant.
// =============================================================================
import { useContext, useEffect, useId, useMemo, useRef, useState } from 'react';
import type { BlocConfigurateurMission, PrixFoncierDevis, ValeurPreremplieDevis } from '@shared/conversation/blocs';
import { MENTION_PROFESSIONNEL, eurDepuisJetons, jetonsDepuisEur, sommeModulesPackHT, type CodeModule } from '@shared/billing/catalogue';
import {
  basculerModule, consigneModuleImpossible, devisDeSelection, estCodeModule, etatOffre, grilleAJour, grilleDuBloc, messageValidation, modulesParGroupe,
  decimalFr, eurosGroupes, logementsSouhaitesNet, margeCibleNet, phrasePrerequis, prixFoncierNet, prixModuleJetons as prixModuleJetonsDeGrille, prixSaisiNet, scenarioFilmParDefaut, scenarioFilmRequis, selectionDuPack,
  versionAtelierParDefaut, versionAtelierRequise, versionsAtelierVisibles, CLE_VERSION_ATELIER_M07,
  VUES_IMAGES_DEVIS_MAX, vuesImagesParDefaut, vuesImagesRequises,
} from '@shared/mission-carte/configurateur';
import { PHRASE_MOTIF_CHOIX, choixUniteValide, demandeDuGroupe, enumerer, type VoieUnite } from '@shared/mission-carte/choix-unite';
import { useRendu } from '../contexte';
// MISSION-ECARTS-1 : validation de CE configurateur relue dans le fil (rechargement) → affiché validé, total réservé.
import { ValidationsMissionDuFil } from '../validationsMission';
// MISSION-UX-1 (D-FPA-2) : bouton « Ouvrir l'Atelier 3D » sous la consigne (seulement là où elle est montrée).
import { LIBELLE_OUVRIR_ATELIER, demanderOuvertureAtelier } from '../ouvrirAtelier';
import { TitreBloc } from './communs';
import './configurateur.css';

const jetons = (n: number) => `${n.toLocaleString('fr-FR')} jetons`;
const euros = (n: number) => `${eurDepuisJetons(n).toLocaleString('fr-FR', { maximumFractionDigits: 2 })} € HT`;
const BADGE: Readonly<Record<string, string>> = { bientot: 'Bientôt', impossible: 'Impossible ici', retire: 'Retiré' };
/** Date d'enregistrement d'une version de l'Atelier (fuseau de Paris, format fixe) ; '' si absente ou illisible. */
const dateVersion = (iso: string | null): string => {
  const t = iso ? Date.parse(iso) : NaN;
  return Number.isFinite(t) ? `enregistrée le ${new Date(t).toLocaleDateString('fr-FR', { timeZone: 'Europe/Paris' })}` : '';
};
/** CARTE-FONCIER-1 : origine du prix prérempli, dite sous le champ. */
const ORIGINE_PRIX_FONCIER: Readonly<Record<string, string>> = {
  message: 'prérempli d’après votre message', outil: 'prérempli d’après la conversation', validation: 'repris de votre validation précédente',
};
/** CARTE-FONCIER-1 : valeur de départ du champ (« 100 000 ») ; vide sans prix prérempli. */
const valeurInitialePrixFoncier = (p: PrixFoncierDevis | undefined): string => (p && p.valeurEur !== null ? eurosGroupes(p.valeurEur) : '');

/**
 * CARTE-FONCIER-1 — champ « Prix d'acquisition du foncier (€ HT, facultatif) » de la confirmation, à côté du prix de vente.
 * Exporté pour être rendu seul par les tests (la confirmation n'apparaît qu'après un clic).
 */
export function ChampPrixFoncier({ id, valeur, origine, invalide, onChange }: {
  id: string; valeur: string; origine: PrixFoncierDevis['origine']; invalide: boolean; onChange: (v: string) => void;
}) {
  return (
    <p className="mzr-secondaire">
      <label htmlFor={`${id}-foncier`}>Prix d’acquisition du foncier (€ HT, facultatif) : </label>
      <input id={`${id}-foncier`} className="mzr-champ" inputMode="numeric" value={valeur} placeholder="ex. 100 000"
        aria-describedby={`${id}-foncier-aide`} maxLength={16} onChange={(e) => onChange(e.currentTarget.value)} /> € HT
      <span id={`${id}-foncier-aide`} className="mzr-secondaire" role={invalide ? 'alert' : undefined}>
        {invalide ? ' Montant entre 1 000 € et 1 000 000 000 € HT, ou laissez vide.'
          : ` ${origine && valeur.trim() ? `${ORIGINE_PRIX_FONCIER[origine] ?? 'prérempli'} ; ` : ''}le bilan le prend comme foncier et le compare à la charge foncière admissible. Vide : le bilan calcule seulement la charge foncière admissible.`}
      </span>
    </p>
  );
}

/** CARTE-PROGRAMME-1 : valeur de départ d'un champ prérempli (« 12 », « 10 ») ; vide sans valeur. */
const valeurInitiale = (p: ValeurPreremplieDevis | undefined): string => (p && p.valeur !== null ? decimalFr(p.valeur) : '');

/**
 * CARTE-PROGRAMME-1 — champ « Nombre de logements souhaité (facultatif) » de la confirmation (M06 coché). Exporté pour
 * être rendu seul par les tests (la confirmation n'apparaît qu'après un clic).
 */
export function ChampLogementsSouhaites({ id, valeur, origine, surfaceMoyenneM2, invalide, onChange }: {
  id: string; valeur: string; origine: ValeurPreremplieDevis['origine']; surfaceMoyenneM2: number | null; invalide: boolean; onChange: (v: string) => void;
}) {
  return (
    <p className="mzr-secondaire">
      <label htmlFor={`${id}-logements`}>Nombre de logements souhaité (facultatif) : </label>
      <input id={`${id}-logements`} className="mzr-champ" inputMode="numeric" value={valeur} placeholder="ex. 12"
        aria-describedby={`${id}-logements-aide`} maxLength={4} onChange={(e) => onChange(e.currentTarget.value)} /> logements
      <span id={`${id}-logements-aide`} className="mzr-secondaire" role={invalide ? 'alert' : undefined}>
        {invalide ? ' Nombre entier de 1 à 999, ou laissez vide.'
          : ` ${origine && valeur.trim() ? `${ORIGINE_PRIX_FONCIER[origine] ?? 'prérempli'} ; ` : ''}surface moyenne ${surfaceMoyenneM2 !== null ? `${decimalFr(surfaceMoyenneM2)} m² habitables (d’après la conversation)` : '62 m² habitables (valeur par défaut)'}. Le programme (M06) retient ce nombre s’il tient dans l’enveloppe constructible, sinon il le dit et propose le plafond ; le bilan et la maquette sont calculés sur le programme retenu. Vide : le plafond théorique est retenu.`}
      </span>
    </p>
  );
}

/** CARTE-PROGRAMME-1 — champ « Marge cible (% du CA HT, facultatif) » de la confirmation (M13 coché). Exporté pour les tests. */
export function ChampMargeCible({ id, valeur, origine, invalide, onChange }: {
  id: string; valeur: string; origine: ValeurPreremplieDevis['origine']; invalide: boolean; onChange: (v: string) => void;
}) {
  return (
    <p className="mzr-secondaire">
      <label htmlFor={`${id}-marge`}>Marge cible (% du CA HT, facultatif) : </label>
      <input id={`${id}-marge`} className="mzr-champ" inputMode="decimal" value={valeur} placeholder="ex. 10"
        aria-describedby={`${id}-marge-aide`} maxLength={6} onChange={(e) => onChange(e.currentTarget.value)} /> %
      <span id={`${id}-marge-aide`} className="mzr-secondaire" role={invalide ? 'alert' : undefined}>
        {invalide ? ' Marge entre 0,5 et 60 % du CA HT, ou laissez vide.'
          : ` ${origine && valeur.trim() ? `${ORIGINE_PRIX_FONCIER[origine] ?? 'prérempli'} ; ` : ''}le bilan calcule la charge foncière admissible avec cette marge. Vide : 18 % du CA HT, valeur par défaut du moteur de bilan (dite dans le bilan).`}
      </span>
    </p>
  );
}

const ORIGINE_SCENARIO: Readonly<Record<string, string>> = {
  carte: 'Scénario proposé dans cette conversation', message: 'Scénario que vous avez envoyé', standard: 'Scénario standard du chat',
};

export function ConfigurateurMission({ bloc }: { bloc: BlocConfigurateurMission }) {
  const ctx = useRendu();
  const id = useId();
  const impossibles = useMemo(() => bloc.impossibles ?? [], [bloc.impossibles]);
  // CONFIG-M07-FRONT-1 : grille désignée par le bloc (jamais choisie par le navigateur ; le serveur revérifie).
  const grille = useMemo(() => grilleDuBloc(bloc), [bloc]);
  const prixModuleJetons = (code: CodeModule) => prixModuleJetonsDeGrille(code, grille);
  const libelleModule = (code: string) => grille.modules.find((m) => m.code === code)?.libelle ?? code;
  // MISSION-ECARTS-1 (point 1) : validation de ce configurateur déjà présente dans le fil (même missionId) → sélection, vues
  // et total VALIDÉS, en lecture seule ; aucune : sélection du bloc, affichage d'avant.
  const validee = useContext(ValidationsMissionDuFil).get(bloc.missionId) ?? null;
  const [selection, setSelection] = useState<CodeModule[]>(() =>
    (validee ? validee.selection : bloc.selection).filter((c): c is CodeModule => estCodeModule(c) && etatOffre(c, impossibles, grille).etat === 'disponible'));
  const [annonce, setAnnonce] = useState<{ code: string; textes: string[] } | null>(null);
  const [phase, setPhase] = useState<'choix' | 'confirmation' | 'envoyee'>(validee || bloc.statut === 'validee' ? 'envoyee' : 'choix');
  // PARCOURS-MISSION-1 (PC-B, D-1) : prix de vente HT/m² du neuf, FACULTATIF, saisi par l'utilisateur (bilan M13 coché).
  const [prixSaisi, setPrixSaisi] = useState('');
  const prixVenteHtM2 = prixSaisiNet(prixSaisi);
  const prixInvalide = prixSaisi.trim() !== '' && prixVenteHtM2 === undefined;
  // CARTE-FONCIER-1 : prix d'acquisition du foncier (bloc sans `foncier` : rien, validation d'avant).
  const champFoncier = bloc.foncier;
  const [foncierSaisi, setFoncierSaisi] = useState(() => valeurInitialePrixFoncier(bloc.foncier));
  const prixAcquisitionEur = champFoncier ? prixFoncierNet(foncierSaisi) : undefined;
  const foncierInvalide = !!champFoncier && selection.includes('M13') && foncierSaisi.trim() !== '' && prixAcquisitionEur === undefined;
  // CARTE-PROGRAMME-1 : logements souhaités (M06) et marge cible (M13) ; bloc sans `programmeSouhaite` : rien, validation d'avant.
  const champsProgramme = bloc.programmeSouhaite;
  const [logementsSaisis, setLogementsSaisis] = useState(() => valeurInitiale(bloc.programmeSouhaite?.logements));
  const [margeSaisie, setMargeSaisie] = useState(() => valeurInitiale(bloc.programmeSouhaite?.margeCiblePct));
  const logementsSouhaites = champsProgramme && selection.includes('M06') ? logementsSouhaitesNet(logementsSaisis) : undefined;
  const margeCiblePct = champsProgramme && selection.includes('M13') ? margeCibleNet(margeSaisie) : undefined;
  const logementsInvalides = !!champsProgramme && selection.includes('M06') && logementsSaisis.trim() !== '' && logementsSouhaites === undefined;
  const margeInvalide = !!champsProgramme && selection.includes('M13') && margeSaisie.trim() !== '' && margeCiblePct === undefined;
  const surfaceMoyenneM2 = champsProgramme?.surfaceMoyenneM2.valeur ?? null;
  const confirmationRef = useRef<HTMLHeadingElement>(null);
  // Horloge figée à l'affichage : le devis affiché est un aperçu, le serveur recalcule et date le sien.
  const [maintenant] = useState(() => Date.now());
  // IMAGES-MISSION-1 : vues de M14 (obligatoires quand M14 est coché et que le bloc en propose) ; quantité = nombre de vues.
  const [vuesImages, setVuesImages] = useState<string[]>(() => validee?.vuesImages ? [...validee.vuesImages] : vuesImagesParDefaut(bloc));
  const imagesRequises = vuesImagesRequises(selection, bloc);
  const nbVues = imagesRequises ? vuesImages.length : 0;
  const devis = useMemo(() => devisDeSelection(selection, { maintenant, impossibles, grille, ...(nbVues > 0 ? { quantites: { M14: nbVues } } : {}) }),
    [selection, maintenant, impossibles, grille, nbVues]);
  const vuesOk = !imagesRequises || (vuesImages.length >= 1 && vuesImages.length <= VUES_IMAGES_DEVIS_MAX);
  const basculerVue = (v: string, coche: boolean) => setVuesImages((l) => {
    const ids = (bloc.vuesImages ?? []).map((x) => x.id);
    const n = coche ? (l.includes(v) || l.length >= VUES_IMAGES_DEVIS_MAX ? l : [...l, v]) : l.filter((x) => x !== v);
    return ids.filter((x) => n.includes(x));
  });
  const aJour = grilleAJour(bloc, grille);
  const lectureSeule = phase !== 'choix';
  // FILM-L5-1 : scénario du film (M15), obligatoire quand M15 est coché et que le bloc en propose.
  const [scenarioFilm, setScenarioFilm] = useState<string | null>(() => scenarioFilmParDefaut(bloc));
  const filmRequis = scenarioFilmRequis(selection, bloc);
  const scenarioChoisi = filmRequis ? bloc.scenariosFilm?.find((s) => s.empreinte === scenarioFilm) ?? null : null;
  const defautFilm = scenarioFilmParDefaut(bloc);
  // FILM-PONT-ATELIER-1 : version de l'Atelier 3D à filmer, obligatoire quand M15 est coché et que le bloc en propose.
  const [versionAtelier, setVersionAtelier] = useState<string | null>(() => versionAtelierParDefaut(bloc));
  const versionRequise = versionAtelierRequise(selection, bloc);
  // PARCOURS-INTEGRATION-6 : versions visibles pour la sélection (sans l'entrée « M07 (à venir) » si M07 n'est pas coché).
  const versionsVisibles = versionsAtelierVisibles(selection, bloc);
  const versionChoisie = versionRequise ? versionsVisibles.find((v) => v.cle === versionAtelier) ?? null : null;
  const versionM07 = versionChoisie?.cle === CLE_VERSION_ATELIER_M07;
  const defautVersion = versionAtelierParDefaut(bloc);
  // DÉCISION ALBÉ 11/12 (D-FPA-3) : une seule version pour M14 et M15 ; textes du film inchangés quand M15 est coché.
  const versionFilmee = selection.includes('M15');
  // MULTI-PARCELLES-UI-2 : choix explicite quand le calcul ne peut pas porter sur l'ensemble des parcelles (bloc sans
  // `choixUnite` : `choixOk` toujours vrai, rien n'est rendu de plus).
  const choixU = bloc.choixUnite;
  const separable = (choixU?.groupes.length ?? 0) > 1;
  const [voieUnite, setVoieUnite] = useState<VoieUnite>(null);
  const [reserveAcceptee, setReserveAcceptee] = useState(false);
  const [groupePrepare, setGroupePrepare] = useState<number | null>(null);
  const continuer = !!choixU && (separable ? voieUnite === 'continuer' : true);
  const choixOk = choixUniteValide(choixU, voieUnite, reserveAcceptee);
  const preparerGroupe = (i: number) => {
    if (!choixU || !ctx.preRemplir) return;
    ctx.preRemplir(demandeDuGroupe(choixU.groupes[i].parcelles.map((p) => p.idu)));
    setGroupePrepare(i);
  };
  // MISSION-ECARTS-1 : configurateur validé → le total CONFIRMÉ (celui que la validation a réservé), jamais un autre.
  const totalAffiche = validee ? validee.totalJetons : devis.total_jetons;
  const peutValider = aJour && !!ctx.envoyer && devis.lignes.length > 0 && devis.erreurs.length === 0 && (!filmRequis || scenarioChoisi !== null)
    && (!versionRequise || versionChoisie !== null) && vuesOk && choixOk;

  useEffect(() => { if (phase === 'confirmation') confirmationRef.current?.focus(); }, [phase]);

  const basculer = (code: CodeModule, coche: boolean) => {
    const r = basculerModule(selection, code, coche, impossibles, grille);
    if (r.refus) { setAnnonce({ code, textes: [r.refus] }); return; }
    setSelection(r.selection);
    setAnnonce(r.messages.length ? { code, textes: r.messages } : null);
  };
  const prendrePack = (code: string) => { setSelection(selectionDuPack(code)); setAnnonce(null); };
  const confirmer = () => {
    if (!peutValider || !ctx.envoyer || foncierInvalide || logementsInvalides || margeInvalide) return;
    ctx.envoyer(messageValidation({
      missionId: bloc.missionId, selection, totalJetons: devis.total_jetons,
      versionGrille: devis.version_grille, empreinteCatalogue: devis.empreinte_catalogue,
      // MISSION-CARTE-2 : l'adresse du configurateur accompagne la validation (elle ne change jamais le devis).
      ...(bloc.adresse ? { adresse: bloc.adresse } : {}),
      ...(selection.includes('M13') && prixVenteHtM2 !== undefined ? { prixVenteHtM2 } : {}),
      ...(champFoncier && selection.includes('M13') && prixAcquisitionEur !== undefined ? { prixAcquisitionEur } : {}),
      ...(logementsSouhaites !== undefined ? { logementsSouhaites, ...(surfaceMoyenneM2 !== null ? { surfaceMoyenneM2 } : {}) } : {}),
      ...(margeCiblePct !== undefined ? { margeCiblePct } : {}),
      ...(scenarioChoisi ? { scenarioFilm: scenarioChoisi.empreinte } : {}),
      ...(versionChoisie ? { versionAtelier: versionChoisie.cle } : {}),
      ...(imagesRequises && vuesImages.length ? { vuesImages } : {}),
    }, ctx.projetId));
    setPhase('envoyee');
  };

  return (
    <section className="mzr-bloc mzr-config" aria-labelledby={`${id}-titre`}>
      <TitreBloc><span id={`${id}-titre`}>{bloc.titre}</span></TitreBloc>
      {bloc.fictif && <p className="mzr-config__fictif" role="note">Données FICTIVES — démonstration : aucun jeton réel n’est débité.</p>}
      {bloc.adresse && <p className="mzr-secondaire">{bloc.adresse}</p>}
      {!aJour && <p className="mzr-config__alerte" role="alert">La grille de prix a changé depuis ce devis : demandez un nouveau devis à Mimmo.</p>}

      <div className="mzr-config__packs" role="group" aria-label="Packs">
        {grille.packs.filter((p) => p.statutOffre === 'disponible').map((p) => (
          <button key={p.code} type="button" className="mzr-bouton mzr-bouton--discret" disabled={lectureSeule} onClick={() => prendrePack(p.code)}>
            {p.libelle} : {jetons(jetonsDepuisEur(p.prixHT))} au lieu de {jetons(jetonsDepuisEur(sommeModulesPackHT(p)))}
          </button>
        ))}
      </div>

      {modulesParGroupe(grille).map((g) => (
        <fieldset key={g.groupe} className="mzr-config__groupe" disabled={lectureSeule}>
          <legend className="mzr-sous-titre">{g.libelle}</legend>
          <ul className="mzr-config__liste">
            {g.modules.map((m) => {
              const e = etatOffre(m.code, impossibles, grille);
              const coche = selection.includes(m.code);
              const pre = phrasePrerequis(m.code, grille);
              const idCase = `${id}-${m.code}`;
              const ligne = devis.lignes.find((l) => l.code === m.code);
              const consigne = e.etat === 'impossible' ? consigneModuleImpossible(m.code, e.raison) : null;
              return (
                <li key={m.code} className={`mzr-config__module mzr-config__module--${e.etat}`}>
                  <input id={idCase} type="checkbox" checked={coche} disabled={e.etat !== 'disponible'}
                    aria-describedby={`${idCase}-info`} onChange={(ev) => basculer(m.code, ev.currentTarget.checked)} />
                  <label htmlFor={idCase} className="mzr-config__libelle">{m.libelle}</label>
                  <span className="mzr-config__prix">
                    {e.etat === 'disponible' ? (m.prixHT === 0 ? 'inclus' : jetons(prixModuleJetons(m.code))) : <span className="mzr-config__badge">{BADGE[e.etat]}</span>}
                  </span>
                  <span id={`${idCase}-info`} className="mzr-config__info">
                    {e.etat !== 'disponible' && e.raison ? `${e.raison}. ` : ''}
                    {pre ?? ''}
                    {ligne?.origine === 'ajoute_dependance' ? ` · ${ligne.explication ?? ''}` : ''}
                    {m.mentionProfessionnel ? ' · À valider par un professionnel.' : ''}
                  </span>
                  {consigne && <span className="mzr-config__info mzr-config__consigne" role="note">{consigne}</span>}
                  {consigne && <button type="button" className="mzr-bouton mzr-bouton--discret mzr-config__atelier" onClick={() => demanderOuvertureAtelier(m.code)}>{LIBELLE_OUVRIR_ATELIER}</button>}
                  {annonce?.code === m.code && <span className="mzr-config__annonce">{annonce.textes.join(' ')}</span>}
                </li>
              );
            })}
          </ul>
        </fieldset>
      ))}

      {filmRequis && (
        <fieldset className="mzr-config__groupe mzr-config__scenarios" disabled={lectureSeule}>
          <legend className="mzr-sous-titre">Scénario du film (obligatoire)</legend>
          <ul className="mzr-config__liste">
            {bloc.scenariosFilm!.map((s) => {
              const idSc = `${id}-scenario-${s.empreinte}`;
              return (
                <li key={s.empreinte} className="mzr-config__scenario">
                  <input id={idSc} type="radio" name={`${id}-scenario`} checked={scenarioFilm === s.empreinte}
                    aria-describedby={`${idSc}-info`} onChange={() => setScenarioFilm(s.empreinte)} />
                  <label htmlFor={idSc} className="mzr-config__libelle">{s.titre}{s.empreinte === defautFilm ? ' (proposé par défaut)' : ''}</label>
                  <span className="mzr-config__prix">{s.dureeS} s</span>
                  <span id={`${idSc}-info`} className="mzr-config__info">{ORIGINE_SCENARIO[s.origine] ?? ''}</span>
                  <details className="mzr-config__info">
                    <summary>Voir les plans</summary>
                    <p className="mzr-secondaire" style={{ whiteSpace: 'pre-line', margin: '4px 0 0' }}>{s.resume}</p>
                  </details>
                </li>
              );
            })}
          </ul>
          {!scenarioChoisi && <p className="mzr-config__alerte" role="alert">Choisissez le scénario du film pour pouvoir valider la mission.</p>}
        </fieldset>
      )}

      {versionRequise && (
        <fieldset className="mzr-config__groupe mzr-config__versions" disabled={lectureSeule}>
          <legend className="mzr-sous-titre">{versionFilmee ? 'Version de l’Atelier 3D à filmer (obligatoire)' : 'Version de l’Atelier 3D à rendre en images (obligatoire)'}</legend>
          <ul className="mzr-config__liste">
            {versionsVisibles.map((v) => {
              const idV = `${id}-version-${v.cle}`;
              return (
                <li key={v.cle} className="mzr-config__scenario">
                  <input id={idV} type="radio" name={`${id}-version`} checked={versionAtelier === v.cle}
                    aria-describedby={`${idV}-info`} onChange={() => setVersionAtelier(v.cle)} />
                  <label htmlFor={idV} className="mzr-config__libelle">{v.libelle}{v.cle === defautVersion ? (v.cle === CLE_VERSION_ATELIER_M07 ? ' (proposée par défaut : aucune version enregistrée)' : ' (la plus récente, proposée par défaut)') : ''}</label>
                  <span id={`${idV}-info`} className="mzr-config__info">{v.cle === CLE_VERSION_ATELIER_M07 ? 'écrite par M07 à sa livraison' : dateVersion(v.creeLe)}</span>
                </li>
              );
            })}
          </ul>
          {!versionChoisie && <p className="mzr-config__alerte" role="alert">{versionFilmee ? 'Choisissez la version de l’Atelier 3D à filmer pour pouvoir valider la mission.' : 'Choisissez la version de l’Atelier 3D à rendre en images pour pouvoir valider la mission.'}</p>}
        </fieldset>
      )}

      {imagesRequises && (
        <fieldset className="mzr-config__groupe mzr-config__vues" disabled={lectureSeule}>
          <legend className="mzr-sous-titre">Vues des images (obligatoire, {VUES_IMAGES_DEVIS_MAX} au plus)</legend>
          <ul className="mzr-config__liste">
            {bloc.vuesImages!.map((v) => {
              const idV = `${id}-vue-${v.id}`;
              const coche = vuesImages.includes(v.id);
              return (
                <li key={v.id} className="mzr-config__module mzr-config__vue">
                  <input id={idV} type="checkbox" checked={coche} disabled={!coche && vuesImages.length >= VUES_IMAGES_DEVIS_MAX}
                    aria-describedby={v.condition ? `${idV}-info` : undefined} onChange={(e) => basculerVue(v.id, e.currentTarget.checked)} />
                  <label htmlFor={idV} className="mzr-config__libelle">{v.libelle}</label>
                  {v.condition && <span id={`${idV}-info`} className="mzr-config__info">Produite {v.condition} ; sinon refusée par la machine de rendu et remboursée.</span>}
                </li>
              );
            })}
          </ul>
          {!vuesOk && <p className="mzr-config__alerte" role="alert">Choisissez au moins une vue pour pouvoir valider la mission.</p>}
          <p className="mzr-secondaire">Prix par vue ; seules les vues livrées en définition finale sont débitées.</p>
        </fieldset>
      )}

      {choixU && phase !== 'envoyee' && (
        <fieldset className="mzr-config__groupe mzr-config__choix-unite" disabled={lectureSeule}>
          <legend className="mzr-sous-titre">Votre choix avant de valider (obligatoire)</legend>
          <p className="mzr-texte mzr-config__choix-motif">
            {PHRASE_MOTIF_CHOIX[choixU.motif]} : l’urbanisme, le programme et le bilan ne peuvent pas être calculés sur l’ensemble.
            Rien n’est réservé ni débité avant votre validation.
          </p>
          <ul className="mzr-config__liste">
            {separable && (
              <li className="mzr-config__module mzr-config__choix">
                <input id={`${id}-unite-separer`} type="radio" name={`${id}-unite`} checked={voieUnite === 'separer'}
                  aria-describedby={`${id}-unite-separer-info`} onChange={() => { setVoieUnite('separer'); setReserveAcceptee(false); }} />
                <label htmlFor={`${id}-unite-separer`} className="mzr-config__libelle">Traiter séparément : une demande de devis par groupe de parcelles</label>
                <span id={`${id}-unite-separer-info`} className="mzr-config__info">Ce devis-ci n’est pas validé. Chaque groupe reçoit son propre récapitulatif et son propre devis.</span>
                {voieUnite === 'separer' && (
                  <ul className="mzr-config__groupes-unite">
                    {choixU.groupes.map((g, i) => (
                      <li key={g.libelle}>
                        <span><strong>{g.libelle}</strong> : {g.parcelles.length > 1 ? 'parcelles' : 'parcelle'} {enumerer(g.parcelles.map((x) => x.nom))}</span>
                        {ctx.preRemplir
                          ? <button type="button" className="mzr-bouton mzr-bouton--discret" onClick={() => preparerGroupe(i)}>
                              {groupePrepare === i ? 'Demande préparée' : 'Préparer la demande'}<span className="mzr-visuellement-cache"> pour {g.libelle}</span>
                            </button>
                          : <span className="mzr-secondaire">Demande à écrire dans le chat : « {demandeDuGroupe(g.parcelles.map((x) => x.idu))} »</span>}
                      </li>
                    ))}
                  </ul>
                )}
              </li>
            )}
            <li className="mzr-config__module mzr-config__choix">
              {separable
                ? <input id={`${id}-unite-continuer`} type="radio" name={`${id}-unite`} checked={voieUnite === 'continuer'}
                    aria-describedby={`${id}-unite-continuer-info`} onChange={() => setVoieUnite('continuer')} />
                : <span aria-hidden="true" />}
              <label htmlFor={separable ? `${id}-unite-continuer` : `${id}-unite-reserve`} className="mzr-config__libelle">
                Continuer sur la parcelle de référence {choixU.reference.nom}{choixU.zoneReference ? ` (zone ${choixU.zoneReference})` : ''}
              </label>
              <span id={`${id}-unite-continuer-info`} className="mzr-config__info">La mission liste toutes vos parcelles ; ce devis reste celui affiché.</span>
              {continuer && (
                <span className="mzr-config__reserve">
                  <input id={`${id}-unite-reserve`} type="checkbox" checked={reserveAcceptee} onChange={(e) => setReserveAcceptee(e.currentTarget.checked)} />
                  <label htmlFor={`${id}-unite-reserve`}>
                    Je comprends que l’urbanisme, le programme et le bilan ne porteront que sur la parcelle {choixU.reference.nom} ; les autres
                    parcelles ne sont pas comptées. Résultat à valider par un professionnel.
                  </label>
                </span>
              )}
            </li>
          </ul>
          <p className="mzr-visuellement-cache" role="status">{groupePrepare !== null && voieUnite === 'separer' ? `Demande écrite dans la zone de saisie du chat pour ${choixU.groupes[groupePrepare].libelle} : relisez-la puis envoyez-la.` : ''}</p>
          {groupePrepare !== null && voieUnite === 'separer' && (
            <p className="mzr-secondaire">La demande de « {choixU.groupes[groupePrepare].libelle} » est écrite dans la zone de saisie du chat : relisez-la puis envoyez-la. Revenez ici pour préparer celle d’un autre groupe.</p>
          )}
          {!choixOk && phase === 'choix' && (
            <p className="mzr-config__alerte" role="note">
              {voieUnite === 'separer' ? 'Ce devis ne peut pas être validé tant que vous traitez les groupes séparément.'
                : continuer ? 'Cochez la case pour pouvoir valider la mission sur la parcelle de référence.'
                : 'Faites ce choix pour pouvoir valider la mission.'}
            </p>
          )}
        </fieldset>
      )}

      <p className="mzr-visuellement-cache" aria-live="polite">{annonce?.textes.join(' ') ?? ''}</p>

      <div className="mzr-config__total" aria-live="polite">
        <div>
          <strong>{validee ? 'Total réservé' : 'Total'} : {jetons(totalAffiche)}</strong> <span className="mzr-secondaire">({euros(totalAffiche)})</span>
          {devis.economie_jetons > 0 && <span className="mzr-secondaire"> · {devis.packs_appliques.map((p) => p.libelle).join(', ')} : {jetons(devis.economie_jetons)} d’économie</span>}
          {typeof bloc.soldeJetons === 'number' && <span className="mzr-secondaire"> · Solde : {jetons(bloc.soldeJetons)}{bloc.fictif ? ' (fictif)' : ''}</span>}
        </div>
        {phase === 'choix' && (
          <button type="button" className="mzr-bouton mzr-bouton--principal" disabled={!peutValider} onClick={() => setPhase('confirmation')}>
            Valider la mission
          </button>
        )}
      </div>
      {!ctx.envoyer && phase === 'choix' && <p className="mzr-secondaire">La validation se fait dans la conversation.</p>}

      {phase === 'confirmation' && (
        <div className="mzr-config__confirmation" role="region" aria-labelledby={`${id}-conf`}
          onKeyDown={(e) => { if (e.key === 'Escape') setPhase('choix'); }}>
          <h4 id={`${id}-conf`} ref={confirmationRef} tabIndex={-1} className="mzr-titre">Confirmer la mission ?</h4>
          <p className="mzr-texte">
            {devis.lignes.length} module(s) : {jetons(devis.total_jetons)} ({euros(devis.total_jetons)}) seront réservés.
            Chaque module est débité seulement quand il est livré ; le total ne dépasse jamais ce devis.
          </p>
          <ul className="mzr-config__recap">
            {devis.lignes.map((l) => <li key={l.code}>{libelleModule(l.code)} — {l.prix_jetons === 0 ? 'inclus' : jetons(l.prix_jetons)}</li>)}
          </ul>
          {versionChoisie && (versionM07
            ? <p className="mzr-texte">{versionFilmee ? 'Maquette filmée' : 'Maquette rendue en images'} : la maquette produite par M07 dans cette mission (elle devient une version de l’Atelier 3D à la livraison de M07 ; {versionFilmee ? 'le film attend' : 'les images attendent'} M07 ; si elle ne peut pas être enregistrée, {versionFilmee ? 'le film vous est remboursé' : 'les images vous sont remboursées'}).</p>
            : versionFilmee
            ? <p className="mzr-texte">Maquette filmée : {versionChoisie.libelle} (version enregistrée dans l’Atelier 3D ; une version enregistrée plus tard ne sera pas filmée).</p>
            : <p className="mzr-texte">Maquette rendue en images : {versionChoisie.libelle} (version enregistrée dans l’Atelier 3D ; une version enregistrée plus tard ne sera pas rendue).</p>)}
          {scenarioChoisi && <p className="mzr-texte">Scénario du film : « {scenarioChoisi.titre} » ({scenarioChoisi.dureeS} s). Film final livré en MP4 1080p (la 4K s’y ajoute seulement si la machine de rendu la produit), rendu sur le poste de production : s’il n’est pas livré sous 7 jours, il vous est remboursé.</p>}
          {imagesRequises && vuesImages.length > 0 && <p className="mzr-texte">Images : {vuesImages.length} vue(s) — {(bloc.vuesImages ?? []).filter((v) => vuesImages.includes(v.id)).map((v) => v.libelle).join(', ')}. Rendues en définition finale sur le poste de production (légende « Rendu du projet — non contractuel ») ; seules les vues livrées sont débitées, chaque vue non livrée sous 7 jours vous est remboursée.</p>}
          {choixU && <p className="mzr-texte">Plusieurs parcelles : vous continuez sur la parcelle de référence {choixU.reference.nom} ; l’urbanisme, le programme et le bilan ne porteront que sur elle, les autres parcelles ne sont pas comptées — à valider par un professionnel.</p>}
          <p className="mzr-secondaire">{devis.regle_remboursement}</p>
          {devis.mentions.length > 0 && <p className="mzr-secondaire">{MENTION_PROFESSIONNEL}</p>}
          {selection.includes('M13') && (
            <p className="mzr-secondaire">
              <label htmlFor={`${id}-prix`}>Votre prix de vente des logements neufs (facultatif) : </label>
              <input id={`${id}-prix`} className="mzr-champ" inputMode="numeric" value={prixSaisi} placeholder="ex. 5 200"
                aria-describedby={`${id}-prix-aide`} maxLength={12} onChange={(e) => setPrixSaisi(e.currentTarget.value)} /> € HT/m² habitable
              <span id={`${id}-prix-aide`} className="mzr-secondaire" role={prixInvalide ? 'alert' : undefined}>
                {prixInvalide ? ' Prix entre 1 000 et 50 000 € HT/m², ou laissez vide.' : ' Vide : le bilan prend le prix du neuf de l’étude DVF ; à défaut, un repère départemental (ECLN) présenté comme tel, ou une question vous est posée.'}
              </span>
            </p>
          )}
          {champFoncier && selection.includes('M13') && (
            <ChampPrixFoncier id={id} valeur={foncierSaisi} origine={champFoncier.origine} invalide={foncierInvalide} onChange={setFoncierSaisi} />
          )}
          {champsProgramme && selection.includes('M06') && (
            <ChampLogementsSouhaites id={id} valeur={logementsSaisis} origine={champsProgramme.logements.origine} surfaceMoyenneM2={surfaceMoyenneM2} invalide={logementsInvalides} onChange={setLogementsSaisis} />
          )}
          {champsProgramme && selection.includes('M13') && (
            <ChampMargeCible id={id} valeur={margeSaisie} origine={champsProgramme.margeCiblePct.origine} invalide={margeInvalide} onChange={setMargeSaisie} />
          )}
          <div className="mzr-outils">
            <button type="button" className="mzr-bouton mzr-bouton--principal" disabled={prixInvalide || foncierInvalide || logementsInvalides || margeInvalide} onClick={confirmer}>Confirmer et lancer</button>
            <button type="button" className="mzr-bouton mzr-bouton--discret" onClick={() => setPhase('choix')}>Revenir</button>
          </div>
        </div>
      )}
      {phase === 'envoyee' && <p className="mzr-secondaire" role="status">{validee
        ? `Mission validée : ${validee.selection.length} module(s), ${jetons(validee.totalJetons)} (${euros(validee.totalJetons)}) réservés — ${devis.lignes.map((l) => `${libelleModule(l.code)} ${l.prix_jetons === 0 ? 'inclus' : jetons(l.prix_jetons)}`).join(' · ')}.`
        : 'Mission validée : Mimmo exécute les modules un par un.'}</p>}
    </section>
  );
}
