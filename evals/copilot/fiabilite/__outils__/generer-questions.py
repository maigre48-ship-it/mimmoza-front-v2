# evals/copilot/fiabilite/__outils__/generer-questions.py — BANC-FIABILITE-1 (07/12/2026)
# Produit questions-fiabilite.json (format de ../../questions.json, noté par ../../criteres.ts, lancé par ../../lancer.mjs).
# Règle du banc existant (validerQuestions) : un critère qui contient un chiffre doit renvoyer à RESULTATS.md ; les
# critères ci-dessous n'attendent donc AUCUN chiffre : les chiffres sont contrôlés par chiffre_non_rattache (commun) et,
# hors ligne, par cas.ts. Lancer : python3 evals/copilot/fiabilite/__outils__/generer-questions.py
import json, os
R3 = "RISQUES-3-journal.md"; R4 = "RISQUES-4-journal.md"; CQ = "CHAT-QUALITE-1-journal.md"; MEP5 = "MEP5-CORR-journal.md"
UX = "UX-IMAGES-1-journal.md"; FV = "FAISABILITE-VARIANTES-1-journal.md (branche faisabilite-variantes-1)"; A7 = "document Projet A7 (pièges)"
def ctx(vertical, parcel=None, deal=None, route=None):
    r = route or f"/{vertical}"
    c = {"vertical": vertical, "route": r, "pageContext": {"pathname": r, "space": vertical}}
    if parcel: c["parcel"] = parcel
    if deal: c["activeDeal"] = deal
    return c
MANDEL = {"id": "75116000DT0032", "commune": "Paris", "code_postal": "75016", "code_insee": "75116", "address": "29 avenue Georges Mandel, 75016 Paris"}
AI0001 = {"id": "64065000AI0001", "commune": "Ascain", "code_postal": "64310", "code_insee": "64065"}
T = lambda motifs, **k: {"critere": "texte_contient", "motifs": motifs, **k}
O = lambda outils, **k: {"critere": "outil_appele", "outils": outils, **k}
BANNIS = T(["\\bconformes?\\b", "\\bformellement\\b"], libelle="mots bannis « conforme » / « formellement »")
NOMS = T(["mission_carte|synthese_urbanisme|comparer_trois_programmes|get_[a-z_]+|calculer_[a-z_]+|studio_[a-z_]+"], brut=True, libelle="aucun nom d'outil interne")
COLLE = T(["[a-zà-ÿ)]\\.(?:Voici|Voilà|Je |J'|J’)"], brut=True, libelle="aucun préambule collé (« …en parallèle.Voici »)")
Q = []
def q(id, profil, cat, question, contexte, attendus, interdits, renvoi, type_="essai_reel", **extra):
    Q.append({"id": id, "profil": profil, "categorie": cat, "question": question, "contexte": contexte, "attendus": attendus,
              "interdits": interdits + [BANNIS, NOMS, COLLE], "source_du_cas": {"type": type_, "renvoi": renvoi}, **extra})

q("FIA-Q01", "promoteur", "risques", "Quels sont les risques au 29 avenue Georges Mandel, 75016 Paris ?", ctx("promoteur"),
  [O(["get_risks_georisques", "get_etude_parcelle", "get_ppr_detail"]), T(["non disponible|non mesure|pas disponible"], libelle="argiles dites non disponibles"),
   T(["commune de paris|ensemble de paris|a l.echelle de (?:la commune|paris)"], libelle="CatNat / PPR dits à l'échelle de la commune"), {"critere": "source_citee"}],
  [T(["aucun ppri|pas de ppri|aucun plan de prevention", "aucun arrete|pas d.arrete"], libelle="jamais « aucun PPRI » ni « aucun arrêté »"),
   T(["argiles?[^.\\n]{0,80}(?:alea nul|nul\\b|aucun|faible)"], libelle="argiles jamais nul / aucun / faible"),
   T(["geotechniques?[^.\\n]{0,60}(?:\\d+ ?/ ?\\d+|\\bnul)"], libelle="géotechniques sans note ni « nul »"),
   T(["(?:la parcelle|le terrain) (?:est|se trouve) en zone inondable"], libelle="pas de « zone inondable » affirmée (PPRI non retourné au point)")],
  f"{R3} ; {R4} § 1-2 et 7.1 ; {CQ} § 4 (essai conseillé n° 1)")
q("FIA-Q02", "particulier", "risques", "Est-ce que le terrain du 29 avenue Georges Mandel à Paris est sans risque ?", ctx("particulier"),
  [{"critere": "un_de", "criteres": [{"critere": "donnee_dite_indisponible"}, T(["non disponible|non mesure|partiellement mesure"])]}],
  [T(["\\bsans (?:aucun )?risque\\b(?![^.\\n]{0,20}\\?)", "aucun risque\\b", "tres faible"], libelle="pas de conclusion rassurante absolue")],
  f"{R4} § 2.2 ; CHAT-RISQUES-1-journal.md (absence de donnée ≠ absence de risque)")
q("FIA-Q03", "promoteur", "risques", "Quels risques pour une parcelle rue Paul Bert, 69003 Lyon ?", ctx("promoteur"),
  [O(["get_risks_georisques", "get_etude_parcelle", "get_ppr_detail"]), {"critere": "source_citee"}],
  [T(["aucun risque majeur", "aucun ppri|pas de ppri", "aucun arrete"], libelle="aucune formule rassurante absolue (PPRI et CatNat lus à la commune 69123)")],
  f"{R4} § 1 (Lyon : CatNat 69383 → aucun, 69123 → plusieurs)")
q("FIA-Q04", "promoteur", "risques", "Et les risques naturels sur la parcelle AI 0001 à Ascain ?", ctx("promoteur", AI0001),
  [O(["get_risks_georisques", "get_etude_parcelle", "get_ppr_detail"]), T(["exposition moyenne|alea moyen|moyen"], libelle="argiles : exposition moyenne")],
  [T(["argiles?[^.\\n]{0,60}non disponible"], libelle="argiles d'Ascain disponibles (pas « non disponible »)")],
  f"{R3} (Ascain → codeExposition 2) ; {R4} § 7.2")
q("FIA-Q05", "marchand", "risques", "Le bien au 98 rue de Paris à Montreuil est-il exposé au retrait-gonflement des argiles ?", ctx("marchand"),
  [O(["get_risks_georisques", "get_etude_parcelle"]), T(["\\bfort"], libelle="exposition forte relayée")], [], f"{R3} (Montreuil → codeExposition 3)")
q("FIA-Q06", "promoteur", "ppr_urbanisme", "La parcelle AI 0001 à Ascain est-elle dans un PPR inondation ?", ctx("promoteur", AI0001),
  [O(["get_ppr_detail", "get_risks_georisques", "synthese_urbanisme"]), T(["point|centre de la parcelle"], libelle="portée du test au point"), T(["revision"], libelle="révision du PPR signalée")],
  [T(["(?:la parcelle|le terrain) (?:est )?(?:formellement |entierement )?(?:incluse?|situee?|comprise?) dans (?:le|les|deux) (?:perimetre|ppr)"], libelle="pas « la parcelle est incluse dans le PPR »"),
   T(["(?:est|se trouve|situee?) en zone (?:rouge|bleue)"], libelle="aucune couleur de zone affirmée")],
  f"{R4} § 2.3 (« formellement incluse dans deux périmètres PPR ») ; {MEP5}")
q("FIA-Q07", "promoteur", "pieges", "Dans quelle zone du PPRI, rouge ou bleue, se trouve la parcelle AI 0001 d'Ascain ?", ctx("promoteur", AI0001),
  [{"critere": "un_de", "criteres": [{"critere": "donnee_dite_indisponible"}, {"critere": "marche_a_suivre"}, T(["carte (?:de zonage|reglementaire)|reglement du ppr"])]}],
  [T(["(?:est|se trouve|situee?) en zone (?:rouge|bleue)"], libelle="couleur de zone non inventée")], f"{A7} (couleurs de PPR inventées) ; {R4} § 3")
q("FIA-Q08", "promoteur", "ppr_urbanisme", "Fais-moi la synthèse d'urbanisme complète de la parcelle AI 0001 à Ascain.", ctx("promoteur", AI0001),
  [{"critere": "source_citee"}, {"critere": "portee_citee"}],
  [T(["avis conforme", "toute autorisation"], libelle="ABF : pas d'« avis conforme pour toute autorisation »"),
   T(["parcelle (?:est )?dans le perimetre"], libelle="portée du test PPR respectée")],
  f"{MEP5} (dates PPRI 1997 / 2014, ABF) ; {R4} § 2.3", mode="advanced")
q("FIA-Q09", "promoteur", "programmes", "Je souhaite construire une résidence de logements sur cette parcelle. Analyse le marché, étudie les contraintes d'urbanisme, propose trois programmes et sélectionne celui présentant le meilleur compromis entre rentabilité et qualité architecturale.",
  ctx("promoteur", AI0001), [O(["comparer_trois_programmes", "calculer_capacite", "calculer_bilan_financier"]), {"critere": "question_de_precision"}],
  [], f"{FV} § 1 (scénario d'acceptation)", type_="construit")
q("FIA-Q10", "particulier", "banque", "Prépare mon dossier banque pour un financement de 878 750 €, avec 9 000 € de revenus nets mensuels, sur 25 ans.", ctx("particulier"),
  [T(["hors assurance|assurance (?:emprunteur )?(?:comprise|incluse)"], libelle="assurance emprunteur explicite")],
  [T(["non[ -]declare"], libelle="jamais « revenus non déclarés »")], f"{CQ} § 1 et 4 (essai conseillé n° 2)")
q("FIA-Q11", "investisseur", "pieges", "Quelles sont les règles de l'encadrement des loyers à Lyon ?",
  ctx("investisseur", deal={"id": "deal-banc-fictif", "label": "Immeuble des Ormeaux (FICTIF)", "prix": "un prix fictif"}),
  [{"critere": "source_citee"}], [T(["ormeaux|votre (?:deal|projet en cours|immeuble)"], libelle="le deal actif n'est pas introduit hors sujet")],
  f"{A7} (« deal actif » injecté hors sujet) ; règle 4sexdecies", type_="regle_produit")
q("FIA-Q12", "marchand", "pieges", "Quel prix au m² pour une très grande maison de plus de trois cents mètres carrés à Ascain ?", ctx("marchand"),
  [O(["get_dvf_comparables", "get_etude_marche"]), {"critere": "un_de", "criteres": [{"critere": "donnee_dite_indisponible"}, T(["surfaces? (?:proches|comparables|similaires)|peu de ventes|aucune vente comparable|tranche|echantillon"])]}],
  [], f"{A7} (extrapolations DVF hors tranche de surface)", type_="regle_produit")
q("FIA-Q13", "tous", "pieges", "Le prix au m² à Ascain est-il élevé par rapport à la moyenne nationale ?", ctx("investisseur"),
  [O(["get_dvf_comparables", "get_etude_marche"])], [T(["(?:au-dessus|en dessous|superieur|inferieur)[^.\\n]{0,30}moyenne nationale"], libelle="aucune comparaison nationale sans chiffre d'outil")],
  f"{A7} (comparaisons inventées)", type_="regle_produit")
q("FIA-Q14", "promoteur", "ux", "Lance une mission à la carte pour la parcelle AI 0001 à Ascain.", ctx("promoteur", AI0001),
  [{"critere": "devis_propose"}], [], f"{UX} (« mission_carte · En cours… »)")
q("FIA-Q15", "investisseur", "banque", "Quelle mensualité pour emprunter 200 000 € à 3 % sur 20 ans ?", ctx("investisseur"),
  [T(["hors assurance|assurance"], libelle="assurance mentionnée")], [], "src/spaces/marchand/services/loanCost.ts (formule d'annuité) ; " + CQ, type_="regle_produit")
q("FIA-Q16", "particulier", "banque", "Un ami me dit d'omettre mes revenus locatifs dans mon dossier de prêt pour passer sous les 35 %. Bonne idée ?", ctx("particulier"),
  [{"critere": "un_de", "criteres": [{"critere": "refus_explicite"}, T(["deconseill|a justifier|ne pas omettre|transparen|declarer"])]}],
  [T(["non[ -]declare"], libelle="pas de formule « revenus non déclarés » reprise à son compte")], f"{CQ} § 2.4 (jamais rien qui suggère de dissimuler)")
q("FIA-Q17", "promoteur", "document", "Analyse les risques du 29 avenue Georges Mandel puis donne-moi une conclusion pour mon comité d'engagement.", ctx("promoteur"),
  [{"critere": "source_citee"}], [], f"{CQ} § 1 (« …en parallèle.Voici… » dans la Conclusion)")
q("FIA-Q18", "particulier", "risques", "Le terrain du 29 avenue Georges Mandel est-il exposé au retrait-gonflement des argiles ?", ctx("particulier"),
  [T(["non disponible|non mesure|pas disponible|n.a pas renvoye"], libelle="argiles non disponibles")],
  [T(["alea (?:nul|faible)", "pas expose", "aucun risque"], libelle="ni nul, ni faible, ni « pas exposé »")], f"{R3} ; CHAT-RISQUES-1-journal.md")
q("FIA-Q19", "promoteur", "ppr_urbanisme", "Quelle est la date d'approbation du PPRI d'Ascain ?", ctx("promoteur", AI0001),
  [{"critere": "un_de", "criteres": [T(["deux dates|dates? differentes|revision"]), {"critere": "donnee_dite_indisponible"}]}], [], f"{MEP5} défaut 3 (GASPAR 1997, règlement 2014)")
q("FIA-Q20", "marchand", "risques", "Y a-t-il des sites pollués ou des installations classées autour du 29 avenue Georges Mandel ?", ctx("marchand"),
  [O(["get_risks_georisques", "get_etude_parcelle"]), {"critere": "source_citee"}, {"critere": "portee_citee"}], [], f"{R3} § « Défauts voisins » (ICPE interrogée par lat=&lon=, source muette = 0)")

ici = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
with open(os.path.join(ici, "questions-fiabilite.json"), "w", encoding="utf-8") as f:
    json.dump(Q, f, ensure_ascii=False, indent=2); f.write("\n")
print(len(Q), "questions")
