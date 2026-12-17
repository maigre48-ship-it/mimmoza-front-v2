#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
RECETTE-SITE-1 — recette « navigateur » du site Mimmoza, en LECTURE SEULE.

Ce que fait le script (aucune écriture en base : pas d'inscription, pas de commande, pas de connexion) :
  · ouvre chaque page publique, fait une capture, relève les erreurs console (pageerror + console.error),
    les requêtes en échec (4xx/5xx et requêtes avortées) et le temps de chargement ;
  · sur /visite/demo?vue=maquette : attend la maquette 3D (canvas), bascule en vue BIM, relève le total HT
    et les lots, ouvre « Images & film pro » et lance « Télécharger la maquette (.glb) » (export local,
    rien n'est envoyé), vérifie que le lien maquette.glb apparaît et que le fichier commence par « glTF » ;
  · pour les pages protégées : vérifie seulement la redirection vers /connexion (ou /admin/login).

Dépendances : Python 3 + playwright (déjà présents) et un Chrome/Chromium.
Le site doit tourner (par exemple `npx vite --port 5174 --host 127.0.0.1`), ou passer --base https://….

Exemples :
  python scripts/recette/recette-site.py
  python scripts/recette/recette-site.py --base http://127.0.0.1:5174 --captures ./recette-captures
  python scripts/recette/recette-site.py --chrome "C:/Program Files/Google/Chrome/Application/chrome.exe"
  python scripts/recette/recette-site.py --seulement maquette-demo

Sortie : un tableau Markdown sur la sortie standard et resultats.json dans le dossier des captures.
Code de sortie : 0 si aucune page n'est KO, 1 sinon.
"""
from __future__ import annotations

import argparse
import asyncio
import json
import os
import re
import shutil
import sys
import time
from dataclasses import dataclass, field, asdict
from typing import Optional
from urllib.parse import urlparse

from playwright.async_api import async_playwright, Page, TimeoutError as PWTimeout

# ─────────────────────────────── pages ───────────────────────────────

@dataclass
class Cas:
    nom: str
    chemin: str
    genre: str = "publique"          # publique | protegee | admin | maquette | bientot
    texte_attendu: Optional[str] = None  # expression régulière cherchée dans le texte de la page
    attente_ms: int = 2500

CAS: list[Cas] = [
    Cas("connexion-accueil", "/", texte_attendu=r"(?i)connex|mot de passe|e-?mail"),
    Cas("decouvrir", "/decouvrir"),
    Cas("tarifs", "/tarifs", texte_attendu=r"(?i)€|tarif|formule"),
    Cas("api-publique", "/api"),
    Cas("aide", "/aide"),
    Cas("securite", "/securite"),
    Cas("cgv", "/cgv"),
    Cas("cgu", "/cgu"),
    Cas("mentions-legales", "/mentions-legales"),
    Cas("confidentialite", "/politique-confidentialite"),
    Cas("inscription (affichage seul)", "/inscription"),
    Cas("visite-demo-360", "/visite/demo"),
    Cas("maquette-demo", "/visite/demo?vue=maquette", genre="maquette"),
    Cas("maquette-3d", "/maquette-3d", texte_attendu=r"(?i)plan"),
    Cas("banque", "/banque", genre="bientot", texte_attendu=r"(?i)bient[oô]t disponible"),
    Cas("banque-sous-page", "/banque/dossier", genre="bientot", texte_attendu=r"(?i)bient[oô]t disponible"),
    Cas("page-inconnue-404", "/page-qui-n-existe-pas", texte_attendu=r"(?i)404|introuvable|n.existe pas"),
    Cas("accueil-connecte", "/accueil", genre="protegee"),
    Cas("mimmozia", "/mimmozia", genre="protegee"),
    Cas("dashboard", "/dashboard", genre="protegee"),
    Cas("promoteur", "/promoteur", genre="protegee"),
    Cas("marchand-de-bien", "/marchand-de-bien", genre="protegee"),
    Cas("rehabilitation", "/rehabilitation", genre="protegee"),
    Cas("apporteur", "/apporteur", genre="protegee"),
    Cas("compte", "/compte", genre="protegee"),
    Cas("jetons", "/jetons", genre="protegee"),
    Cas("abonnement", "/abonnement", genre="protegee"),
    Cas("admin", "/admin", genre="admin"),
    Cas("admin-utilisateurs", "/admin/utilisateurs", genre="admin"),
]

# Bruits connus qui ne sont pas des régressions (rechargement à chaud de Vite, extensions…)
BRUITS = [
    re.compile(r"\[vite\]"),
    re.compile(r"Download the React DevTools"),
]

@dataclass
class Resultat:
    nom: str
    url: str
    statut: str = "?"
    url_finale: str = ""
    duree_s: float = 0.0
    erreurs_console: list[str] = field(default_factory=list)
    erreurs_page: list[str] = field(default_factory=list)
    requetes_echec: list[str] = field(default_factory=list)
    reseau_bloque: list[str] = field(default_factory=list)   # hôtes injoignables depuis la machine de recette
    avertissements: list[str] = field(default_factory=list)
    constats: list[str] = field(default_factory=list)
    capture: str = ""


def bruit(t: str) -> bool:
    return any(r.search(t) for r in BRUITS)


# Échecs dus au réseau de la machine de recette (pare-feu, mandataire), pas au site.
RESEAU = re.compile(r"ERR_TUNNEL_CONNECTION_FAILED|ERR_PROXY_CONNECTION_FAILED|ERR_NAME_NOT_RESOLVED|ERR_INTERNET_DISCONNECTED")

def reseau(t: str) -> bool:
    return bool(RESEAU.search(t or ""))


async def attendre_contenu(page: Page, r: Resultat, delai_ms: int = 45000) -> None:
    """Attend la fin des écrans « Chargement… » (première compilation de Vite, garde de session, Suspense)."""
    t0 = time.monotonic()
    while (time.monotonic() - t0) * 1000 < delai_ms:
        t = await page.inner_text("body", timeout=60000)
        # On retire le bandeau cookies puis on regarde s'il reste autre chose qu'un écran d'attente.
        t = re.sub(r"(?s)Mimmoza n.utilise ni cookie.*?En savoir plus", "", t).replace("J'ai compris", "")
        t = re.sub(r"Chargement(…|\.\.\.)?|Vérification de votre accès…?", "", t).strip()
        if len(t) > 15:
            return
        await page.wait_for_timeout(500)
    r.constats.append(f"toujours « Chargement… » après {delai_ms // 1000} s")


async def fermer_bandeau_cookies(page: Page) -> None:
    """« J'ai compris » : enregistré dans le navigateur seulement (aucune écriture serveur)."""
    b = page.get_by_role("button", name="J'ai compris")
    for _ in range(10):          # le bandeau apparaît parfois après quelques secondes
        if await b.count():
            break
        await page.wait_for_timeout(500)
    if await b.count():
        try:
            await b.first.click(timeout=3000)
        except Exception:  # noqa: BLE001
            pass


def court(t: str, n: int = 240) -> str:
    t = " ".join(t.split())
    return t if len(t) <= n else t[: n - 1] + "…"

# ─────────────────────────────── recette d'une page ───────────────────────────────

async def recetter(contexte, base: str, cas: Cas, dossier: str) -> Resultat:
    url = base.rstrip("/") + cas.chemin
    r = Resultat(cas.nom, url)
    page: Page = await contexte.new_page()

    page.on("console", lambda m: (r.erreurs_console.append(court(m.text)) if m.type == "error" and not bruit(m.text) and not reseau(m.text)
                                  else r.avertissements.append(court(m.text)) if m.type == "warning" and not bruit(m.text) else None))
    page.on("pageerror", lambda e: r.erreurs_page.append(court(str(e))))

    def sur_reponse(resp):
        if resp.status >= 400:
            r.requetes_echec.append(f"{resp.status} {resp.request.method} {court(resp.url, 160)}")
    page.on("response", sur_reponse)

    def sur_echec(req):
        err = req.failure or ""
        if reseau(err):
            r.reseau_bloque.append(f"{req.method} {court(req.url, 120)}")
            return
        # Les avortements volontaires (navigation, HMR) ne sont pas des régressions.
        if "ERR_ABORTED" in err and urlparse(req.url).hostname in ("127.0.0.1", "localhost"):
            return
        r.requetes_echec.append(f"ÉCHEC {req.method} {court(req.url, 160)} ({err})")
    page.on("requestfailed", sur_echec)

    t0 = time.monotonic()
    try:
        await page.goto(url, wait_until="load", timeout=60000)
        try:
            await page.wait_for_load_state("networkidle", timeout=15000)
        except PWTimeout:
            r.constats.append("réseau jamais au repos en 15 s (sondage ou flux continu)")
        if cas.genre not in ("protegee", "admin", "maquette"):
            await attendre_contenu(page, r)
        r.duree_s = round(time.monotonic() - t0, 2)
        await fermer_bandeau_cookies(page)
        await page.wait_for_timeout(cas.attente_ms)
        r.url_finale = page.url
        texte = "" if cas.genre == "maquette" else await page.inner_text("body", timeout=60000)

        if cas.genre in ("protegee", "admin"):
            cible = "/admin/login" if cas.genre == "admin" else "/connexion"
            chemin_final = urlparse(page.url).path
            if chemin_final.startswith(cible) or (cas.genre == "admin" and chemin_final.startswith("/connexion")):
                r.statut = "OK"
                r.constats.append(f"redirigée vers {urlparse(page.url).path}{'?' + urlparse(page.url).query if urlparse(page.url).query else ''}")
            else:
                r.statut = "KO"
                r.constats.append(f"PAS de redirection vers la connexion (reste sur {chemin_final})")
        elif cas.genre == "maquette":
            await recetter_maquette(page, r, dossier)
        else:
            r.statut = "OK"
            if cas.texte_attendu and not re.search(cas.texte_attendu, texte):
                r.statut = "KO"
                r.constats.append(f"texte attendu absent : /{cas.texte_attendu}/")
            if len(texte.strip()) < 20:
                r.statut = "KO"
                r.constats.append("page quasi vide (écran blanc ?)")
        if r.erreurs_page:
            r.statut = "KO" if r.statut == "OK" and cas.genre != "maquette" else r.statut
    except Exception as e:  # noqa: BLE001
        r.statut = "KO"
        r.constats.append(f"exception : {court(str(e))}")
    finally:
        nom_fichier = re.sub(r"[^a-z0-9-]+", "-", cas.nom.lower()).strip("-") + ".png"
        r.capture = os.path.join(dossier, nom_fichier)
        try:
            await page.screenshot(path=r.capture, full_page=False)
        except Exception as e:  # noqa: BLE001
            r.constats.append(f"capture impossible : {court(str(e))}")
        await page.close()
    if r.statut == "OK" and (r.erreurs_console or r.requetes_echec):
        r.statut = "OK*"   # fonctionne, mais avec des erreurs à regarder
    return r


async def recetter_maquette(page: Page, r: Resultat, dossier: str) -> None:
    ok = True
    # 1. vue 3D
    try:
        await page.wait_for_selector("canvas", timeout=60000)
        await page.wait_for_timeout(4000)
        r.constats.append("vue 3D : canvas affiché")
    except PWTimeout:
        r.constats.append("vue 3D : AUCUN canvas en 30 s")
        r.statut = "KO"
        return
    await fermer_bandeau_cookies(page)
    bandeau = await page.get_by_role("button", name="J'ai compris").count()
    if bandeau:
        r.constats.append("bandeau cookies toujours affiché")
    titre = await page.title()
    texte = await page.inner_text("body", timeout=60000)
    m = re.search(r"Maison R\+1[^\n]*|Ascain[^\n]*", texte)
    r.constats.append(f"titre onglet « {titre} » ; maquette : « {m.group(0) if m else 'titre non trouvé'} »")
    await page.screenshot(path=os.path.join(dossier, "maquette-demo-3d.png"))

    # 2. vue BIM
    bouton_bim = page.locator("button.bim3d-bascule")
    if await bouton_bim.count() == 0:
        r.constats.append("vue BIM : bouton « Maquette / BIM » introuvable")
        ok = False
    else:
        await bouton_bim.first.click()
        try:
            await page.wait_for_selector(".bim3d-panneau .bim3d-total", timeout=15000)
            total = court(await page.inner_text(".bim3d-panneau .bim3d-total"), 300)
            lots = await page.locator(".bim3d-legende li").all_inner_texts()
            r.constats.append(f"vue BIM : {total}")
            r.constats.append(f"vue BIM : {len(lots)} lots — " + " | ".join(court(l, 70) for l in lots[:30]))
            await page.wait_for_timeout(1500)
            await page.screenshot(path=os.path.join(dossier, "maquette-demo-bim.png"))
            # DPGF complète, si le bouton existe
            dpgf = page.get_by_role("button", name=re.compile("DPGF", re.I))
            if await dpgf.count():
                await dpgf.first.click()
                try:
                    await page.get_by_role("dialog", name="DPGF complète de la maquette").wait_for(state="attached", timeout=30000)
                    tt = await page.get_by_role("dialog").first.inner_text()
                    m2 = re.search(r"Total HT\s*([\d\s\u202f\u00a0,]+€)", tt)
                    if m2:
                        r.constats.append("DPGF : Total HT " + " ".join(m2.group(1).split()))
                    r.constats.append("DPGF complète : s'ouvre")
                    await page.screenshot(path=os.path.join(dossier, "maquette-demo-dpgf.png"))
                    await page.locator("[aria-label='Fermer la DPGF']").first.click()
                    await page.wait_for_timeout(500)
                except PWTimeout:
                    r.constats.append("DPGF complète : ne s'ouvre pas")
                    ok = False
            await page.locator("[aria-label='Revenir à la maquette']").first.click()
            await page.wait_for_timeout(800)
        except PWTimeout:
            r.constats.append("vue BIM : panneau du chiffrage absent en 15 s")
            ok = False

    # 3. Images & film pro → export .glb (local, aucune écriture serveur)
    pro = page.get_by_role("button", name=re.compile("Images & film pro"))
    if await pro.count() == 0:
        r.constats.append("« Images & film pro » : bouton introuvable")
        ok = False
    else:
        await fermer_bandeau_cookies(page)
        if await page.get_by_role("dialog").count():
            await page.keyboard.press("Escape")
        await pro.first.click(timeout=60000)
        await page.wait_for_timeout(1500)
        tele = page.get_by_role("button", name=re.compile(r"Télécharger la maquette \(\.glb\)"))
        if await tele.count() == 0:
            r.constats.append("export .glb : bouton « Télécharger la maquette (.glb) » introuvable")
            ok = False
        else:
            t0 = time.monotonic()
            await tele.first.scroll_into_view_if_needed()
            await tele.first.click(timeout=60000)
            try:
                await page.wait_for_selector("a[download='maquette.glb'], .m3d-pro-erreur", timeout=60000)
                if await page.locator(".m3d-pro-erreur").count():
                    r.constats.append("export .glb : ERREUR « " + court(await page.inner_text(".m3d-pro-erreur")) + " »")
                    ok = False
                else:
                    info = await page.evaluate("""async () => {
                        const a = document.querySelector("a[download='maquette.glb']");
                        const b = await (await fetch(a.href)).arrayBuffer();
                        const tete = new TextDecoder().decode(new Uint8Array(b, 0, 4));
                        const j = document.querySelector("a[download='maquette-complete.json']");
                        const jt = j ? (await (await fetch(j.href)).text()).length : -1;
                        const res = document.querySelector(".m3d-pro-fichiers small");
                        return { octets: b.byteLength, tete, json: jt, resume: res ? res.textContent : "" };
                    }""")
                    duree = round(time.monotonic() - t0, 1)
                    valide = info["tete"] == "glTF" and info["octets"] > 1000
                    n = lambda x: f"{x:,}".replace(",", " ")
                    r.constats.append(f"export .glb : {'OK' if valide else 'FICHIER INVALIDE'} — {n(info['octets'])} octets, en-tête « {info['tete']} », "
                                      f"JSON {n(info['json'])} car., {duree} s ; résumé : {court(info['resume'] or '', 160)}")
                    ok = ok and valide
                await page.screenshot(path=os.path.join(dossier, "maquette-demo-pro-glb.png"))
            except PWTimeout:
                r.constats.append("export .glb : rien en 60 s (ni lien ni erreur)")
                ok = False
    r.statut = "OK" if ok and not r.erreurs_page else "KO"

# ─────────────────────────────── principal ───────────────────────────────

def trouver_chrome(donne: Optional[str]) -> Optional[str]:
    if donne:
        return donne
    for c in ("/usr/bin/google-chrome", "/usr/bin/chromium", "/usr/bin/chromium-browser",
              r"C:\Program Files\Google\Chrome\Application\chrome.exe",
              r"C:\Program Files (x86)\Google\Chrome\Application\chrome.exe"):
        if os.path.exists(c):
            return c
    return shutil.which("chrome") or None


def tableau(res: list[Resultat]) -> str:
    lignes = ["| Page | Statut | Chargement | Erreurs console / page | Requêtes en échec | Constats | Capture |",
              "|---|---|---|---|---|---|---|"]
    for r in res:
        err = "; ".join(r.erreurs_page + r.erreurs_console) or "—"
        if r.reseau_bloque:
            err += f" (+{len(r.reseau_bloque)} requête(s) bloquée(s) par le réseau de la machine de recette)"
        req = "; ".join(r.requetes_echec) or "—"
        lignes.append(f"| `{urlparse(r.url).path}{'?' + urlparse(r.url).query if urlparse(r.url).query else ''}` | {r.statut} | {r.duree_s} s | "
                      f"{court(err, 400).replace('|', '/')} | {court(req, 400).replace('|', '/')} | {court(' ; '.join(r.constats), 500).replace('|', '/')} | {os.path.basename(r.capture)} |")
    return "\n".join(lignes)


async def principal() -> int:
    ap = argparse.ArgumentParser(description="Recette navigateur du site Mimmoza (lecture seule).")
    ap.add_argument("--base", default="http://127.0.0.1:5174")
    ap.add_argument("--captures", default=os.path.join(os.getcwd(), "recette-captures"))
    ap.add_argument("--chrome", default=None, help="chemin de Chrome (sinon recherche automatique, sinon Chromium de playwright)")
    ap.add_argument("--seulement", default=None, help="noms de cas séparés par des virgules")
    ap.add_argument("--visible", action="store_true", help="navigateur visible")
    a = ap.parse_args()

    os.makedirs(a.captures, exist_ok=True)
    cas = CAS if not a.seulement else [c for c in CAS if c.nom in a.seulement.split(",")]
    chrome = trouver_chrome(a.chrome)
    resultats: list[Resultat] = []
    async with async_playwright() as p:
        nav = await p.chromium.launch(
            executable_path=chrome, headless=not a.visible,
            # Rendu WebGL logiciel sur les serveurs Linux sans carte graphique ; ailleurs, la carte graphique du poste.
            args=(["--use-gl=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"]
                  if sys.platform.startswith("linux") else ["--ignore-gpu-blocklist"]))
        for c in cas:
            # Contexte neuf par page : aucune session, aucun stockage partagé (pages protégées vues « déconnecté »).
            ctx = await nav.new_context(viewport={"width": 1440, "height": 900}, locale="fr-FR", accept_downloads=True)
            r = await recetter(ctx, a.base, c, a.captures)
            await ctx.close()
            if r.statut == "KO" and any("Target crashed" in x or "Timeout" in x for x in r.constats):
                # Machine chargée : une seconde chance avant de conclure.
                print(f"[...] {c.chemin} : nouvel essai (onglet planté ou trop lent)", file=sys.stderr, flush=True)
                ctx = await nav.new_context(viewport={"width": 1440, "height": 900}, locale="fr-FR", accept_downloads=True)
                r2 = await recetter(ctx, a.base, c, a.captures)
                await ctx.close()
                r2.constats.insert(0, "2e essai (1er : " + court(" ; ".join(r.constats), 160) + ")")
                r = r2
            resultats.append(r)
            print(f"[{r.statut:3}] {c.chemin}  ({r.duree_s} s)  {court(' ; '.join(r.constats), 200)}", file=sys.stderr, flush=True)
        await nav.close()

    with open(os.path.join(a.captures, "resultats.json"), "w", encoding="utf-8") as f:
        json.dump([asdict(r) for r in resultats], f, ensure_ascii=False, indent=1)
    print(tableau(resultats))
    return 1 if any(r.statut == "KO" for r in resultats) else 0


if __name__ == "__main__":
    # Console Windows (PowerShell) : accents, « » et … sans erreur d'encodage.
    for flux in (sys.stdout, sys.stderr):
        try:
            flux.reconfigure(encoding="utf-8")
        except Exception:  # noqa: BLE001
            pass
    sys.exit(asyncio.run(principal()))
