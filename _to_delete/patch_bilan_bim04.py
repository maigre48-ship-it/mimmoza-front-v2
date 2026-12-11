import sys
p = 'src/spaces/promoteur/bilan-promoteur/BilanPromoteurPage.tsx'
s = open(p, encoding='utf-8').read()
def rep(a, b):
    global s
    n = s.count(a)
    assert n == 1, (n, a[:90])
    s = s.replace(a, b)

rep('import { useSynchroModeleStudio } from "./useSynchroModeleStudio";\n',
    'import { useSynchroModeleStudio } from "./useSynchroModeleStudio";\n'
    '// BIM-04 : coût des travaux tiré du chiffrage du modèle 3D (Studio), prioritaire sur le ratio quand il existe.\n'
    'import { BandeauChiffrageTravaux } from "./BandeauChiffrageTravaux";\n'
    'import { useChiffrageModele } from "../../../lib/bim/useChiffrageModele";\n'
    'import { assumptionsAvecChiffrage, lignesTravauxBilan, notesTravauxModele, sourceTravaux } from "../../../lib/bim/chiffrageVersBilan";\n')

rep('  const synchro = useSynchroModeleStudio(studyId);\n',
    '  const synchro = useSynchroModeleStudio(studyId);\n'
    '  // BIM-04 — chiffrage du modèle relié à l\'étude (même canal que le métré), mis à jour par empreinte.\n'
    '  const chiffrageModele = useChiffrageModele(studyId, studioBimLink?.studyId === studyId ? studioBimLink.projectId : (synchro.metre?.architectureId ?? null));\n')

rep('''  // ── Computed ──────────────────────────────────────────────────────────────
  const computed = useMemo(() => {
    // Moteur unique (computeProForma) via la synthèse pure partagée avec le canal temps réel.
    const synthese = calculerSyntheseBilan({ ass, sdpM2''',
'''  // BIM-04 — priorité : chiffrage du modèle > ratio (sauf « Revenir au ratio » ou mode réhabilitation).
  const sourceTravauxBilan = sourceTravaux({ cout: chiffrageModele.cout, choix: chiffrageModele.choix, rehabMode: ass.rehabMode });
  const coutModele = sourceTravauxBilan === "modele" ? chiffrageModele.cout : null;
  // Hypothèses passées au moteur unique : identiques à `ass` sans chiffrage du modèle.
  const assMoteur = useMemo(() => (coutModele ? assumptionsAvecChiffrage(ass, coutModele) : ass), [ass, coutModele]);

  // ── Computed ──────────────────────────────────────────────────────────────
  const computed = useMemo(() => {
    // Moteur unique (computeProForma) via la synthèse pure partagée avec le canal temps réel.
    const synthese = calculerSyntheseBilan({ ass: assMoteur, sdpM2''')

rep('    const pfTotalTravaux = pf.totalTravaux + ass.terrassementEur + parkingCost;\n',
    '    const pfTotalTravaux = pf.totalTravaux + assMoteur.terrassementEur + parkingCost;\n')

rep('''    if (pf.useRehab) {
      lines.push({ section: "C) TRAVAUX", label: "🔧 Travaux réhabilitation (simulation)"''',
'''    if (coutModele) {
      for (const l of lignesTravauxBilan(coutModele)) lines.push({ section: "C) TRAVAUX", ...l });
    } else if (pf.useRehab) {
      lines.push({ section: "C) TRAVAUX", label: "🔧 Travaux réhabilitation (simulation)"''')

rep('''    lines.push({ section: "C) TRAVAUX", label: "VRD / raccordements", valueEur: pf.vrd, hint: `${ass.vrdPct.toFixed(1)}% travaux` });
    if (ass.terrassementEur > 0) lines.push({ section: "C) TRAVAUX", label: "Terrassement / nivellement", valueEur: ass.terrassementEur, hint: terrassementHint || "Massing 3D" });''',
'''    if (!coutModele || pf.vrd > 0) lines.push({ section: "C) TRAVAUX", label: "VRD / raccordements", valueEur: pf.vrd, hint: `${assMoteur.vrdPct.toFixed(1)}% travaux${coutModele ? " · hors chiffrage du modèle" : ""}` });
    if (assMoteur.terrassementEur > 0) lines.push({ section: "C) TRAVAUX", label: "Terrassement / nivellement", valueEur: assMoteur.terrassementEur, hint: terrassementHint || "Massing 3D" });''')

rep('''    lines.push({ section: "C) TRAVAUX", label: "Aménagements extérieurs", valueEur: pf.ext, hint: `${ass.extPct.toFixed(1)}% travaux` });
    lines.push({ section: "C) TRAVAUX", label: "Aléas travaux", valueEur: pf.aleas, hint: `${ass.contingencyPct.toFixed(1)}% travaux` });''',
'''    if (!coutModele || pf.ext > 0) lines.push({ section: "C) TRAVAUX", label: "Aménagements extérieurs", valueEur: pf.ext, hint: `${assMoteur.extPct.toFixed(1)}% travaux${coutModele ? " · hors chiffrage du modèle" : ""}` });
    lines.push({ section: "C) TRAVAUX", label: "Aléas travaux", valueEur: pf.aleas, hint: `${assMoteur.contingencyPct.toFixed(1)}% travaux${coutModele ? " · aléas du chiffrage" : ""}` });''')

rep('''    if (pf.useRehab) notes.push(`Mode Réhabilitation''', '''    if (coutModele) notes.push(...notesTravauxModele(coutModele));
    if (pf.useRehab && !coutModele) notes.push(`Mode Réhabilitation''')

rep('''    if (massing && !ass.rehabMode) notes.push(`Massing 3D connecté''', '''    if (massing && !ass.rehabMode && !coutModele) notes.push(`Massing 3D connecté''')
rep('''    if (regionInfo.factor !== 1) notes.push(`Coefficient régional''', '''    if (regionInfo.factor !== 1 && !coutModele) notes.push(`Coefficient régional''')

rep('''  }, [ass, sdpEstimatedM2, surfaceVendableM2, nbLogementsEffectif, terrassementHint, massing, derivedCosts, programmeMix, footprintParkingsM2, regionInfo, levelsCount, sdpSource, sdpProgrammeValue]);''',
'''  }, [ass, assMoteur, coutModele, sdpEstimatedM2, surfaceVendableM2, nbLogementsEffectif, terrassementHint, massing, derivedCosts, programmeMix, footprintParkingsM2, regionInfo, levelsCount, sdpSource, sdpProgrammeValue]);''')

rep('''    const pfA = computeProForma(ass, sdpEstimatedM2, surfaceVendableM2, massing, 1.05, regionInfo.factor, levelsCount);
    const pfB = computeProForma({ ...ass, salePriceEurM2Hab: ass.salePriceEurM2Hab * 0.95 }, sdpEstimatedM2, surfaceVendableM2, massing, 1, regionInfo.factor, levelsCount);
    const terr = ass.terrassementEur;''',
'''    const pfA = computeProForma(assMoteur, sdpEstimatedM2, surfaceVendableM2, massing, 1.05, regionInfo.factor, levelsCount);
    const pfB = computeProForma({ ...assMoteur, salePriceEurM2Hab: ass.salePriceEurM2Hab * 0.95 }, sdpEstimatedM2, surfaceVendableM2, massing, 1, regionInfo.factor, levelsCount);
    const terr = assMoteur.terrassementEur;''')
rep('''  }, [ass, sdpEstimatedM2, surfaceVendableM2, computed.marge, computed.margePct, massing, regionInfo, levelsCount]);''',
'''  }, [ass, assMoteur, sdpEstimatedM2, surfaceVendableM2, computed.marge, computed.margePct, massing, regionInfo, levelsCount]);''')

rep('''      ass, sdpEstimatedM2, surfaceVendableM2, massing,
      regionFactor: regionInfo.factor, levelsCount,
      terrassementEur: ass.terrassementEur,''',
'''      ass: assMoteur, sdpEstimatedM2, surfaceVendableM2, massing,
      regionFactor: regionInfo.factor, levelsCount,
      terrassementEur: assMoteur.terrassementEur,''')

rep('''coutTravauxM2: ass.rehabMode ? undefined : (ass.worksCostEurM2Sdp > 0 ? ass.worksCostEurM2Sdp : undefined)''',
'''coutTravauxM2: coutModele ? (coutModele.parM2SDP ?? undefined) : ass.rehabMode ? undefined : (ass.worksCostEurM2Sdp > 0 ? ass.worksCostEurM2Sdp : undefined)''')

rep('''            <BandeauSynchroModele modeleActif''', '''            <BandeauChiffrageTravaux cout={chiffrageModele.cout} source={sourceTravauxBilan} rehab={ass.rehabMode} onChoisir={chiffrageModele.choisir} />
            <BandeauSynchroModele modeleActif''')
open(p, 'w', encoding='utf-8').write(s)
print('patch ok')
