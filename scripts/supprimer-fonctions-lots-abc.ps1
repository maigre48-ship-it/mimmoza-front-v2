<#
=============================================================================
NETTOYAGE-FN-1 (19/12/2026) — suppression des fonctions Edge « sûres » des lots A/B/C
(décision d'Albé du 07/12, AUDIT-PROD-1 / SECURITE-NETTOYAGE-1 ; rappel SECU-AUDIT-2 du 18/12).

29 fonctions sur 34. Les 5 autres (banque-market-v1, banque-operation-enrich-v1, banque-smartscore-v1,
smartscore-report-v1, smartscore-enriched-v2) ont été CORRIGÉES ET REDÉPLOYÉES le 18/12 : elles ne sont PAS
dans ce script (décision à reprendre par Albé, voir docs/mon-petit-promoteur/NETTOYAGE-FN-1.md).

Preuves (19/12, production en lecture seule) : 0 appel en 7 jours (journaux function_edge_logs + edge_logs,
12/12 12 h → 19/12 12 h UTC), 0 tâche cron.job, 0 fonction SQL / webhook, 0 appel dans src/, supabase/functions/,
scripts/, vercel.json (mep-59 61cd179f), aucun nom construit dynamiquement.

PAR DÉFAUT : SIMULATION. Rien n'est supprimé tant que -Executer n'est pas donné.

Usage (PowerShell 7, depuis le dépôt) :
  Set-Location C:\Users\maigr\Dev\mimmoza-front-v2
  pwsh -File .\scripts\supprimer-fonctions-lots-abc.ps1                  # simulation : affiche seulement
  pwsh -File .\scripts\supprimer-fonctions-lots-abc.ps1 -Executer        # sauvegarde + confirmation + suppression
  pwsh -File .\scripts\supprimer-fonctions-lots-abc.ps1 -Executer -APartirDe smartscore-v2   # reprise après un arrêt
  pwsh -File .\scripts\supprimer-fonctions-lots-abc.ps1 -Restaurer promoteur-v1             # retour arrière d'UNE fonction

Pour chaque fonction, en mode -Executer :
  1. sauvegarde du code RÉELLEMENT déployé (npx supabase functions download … --use-api) dans
     C:\Users\maigr\Dev\_mimmoza-agents\sauvegarde-fonctions\<horodatage>\<fonction>\ (hors du dépôt) ;
  2. puis, une fois TOUTES les sauvegardes vérifiées, confirmation (taper SUPPRIMER 29) ;
  3. npx supabase functions delete <nom> --project-ref fwvrqngbafqdaekbdfnm --yes, une par une.
Arrêt à la PREMIÈRE erreur. Journal horodaté : C:\Users\maigr\Dev\_mimmoza-agents\sauvegarde-fonctions\<horodatage>\journal.txt

Retour arrière (redéployer depuis le SHA où la fonction existait encore) :
  origin/main = ba209ba431a0ca3ff160ed07b7d1725a13854ce8 (MEP 57) contient les 29 dossiers.
    git -C C:\Users\maigr\Dev\mimmoza-front-v2 worktree add --detach C:\Users\maigr\Dev\_mimmoza-agents\restauration-fn ba209ba431a0ca3ff160ed07b7d1725a13854ce8
    Set-Location C:\Users\maigr\Dev\_mimmoza-agents\restauration-fn
    npx supabase functions deploy <nom> --project-ref fwvrqngbafqdaekbdfnm
    #   (auth-bridge seulement : ajouter --no-verify-jwt ; toutes les autres sont en verify_jwt = true)
    Set-Location C:\Users\maigr\Dev\mimmoza-front-v2
    git worktree remove C:\Users\maigr\Dev\_mimmoza-agents\restauration-fn
  -Restaurer <nom> fait exactement cela. Le code du dépôt peut différer du code déployé le 07/08/2026
  (Mimmoza_backend) : la sauvegarde de l'étape 1 est la copie exacte de ce qui tournait.

Pré-requis : npx supabase login fait. Ce script n'a PAS pu être exécuté par un interpréteur PowerShell
lors de sa rédaction : lancer d'abord la simulation.
=============================================================================
#>
[CmdletBinding(DefaultParameterSetName = 'Supprimer')]
param(
  [Parameter(ParameterSetName = 'Supprimer')]
  [switch]$Executer,

  [Parameter(ParameterSetName = 'Supprimer')]
  [switch]$Simulation,          # explicite, sans effet : la simulation est le mode par défaut

  [Parameter(ParameterSetName = 'Supprimer')]
  [string]$APartirDe,

  [Parameter(Mandatory = $true, ParameterSetName = 'Restaurer')]
  [string]$Restaurer
)

$ErrorActionPreference = 'Stop'
Set-StrictMode -Version Latest

$Projet      = 'fwvrqngbafqdaekbdfnm'
$Depot       = 'C:\Users\maigr\Dev\mimmoza-front-v2'
$ShaRetour   = 'ba209ba431a0ca3ff160ed07b7d1725a13854ce8'   # origin/main (MEP 57) : les 29 dossiers y existent
$Horodatage  = Get-Date -Format 'yyyy-MM-dd_HH-mm-ss'
$Racine      = "C:\Users\maigr\Dev\_mimmoza-agents\sauvegarde-fonctions\$Horodatage"
$Journal     = Join-Path $Racine 'journal.txt'

# Liste FIGÉE des fonctions « sûres » (NETTOYAGE-FN-1, 19/12/2026). Ne rien ajouter sans nouvelle vérification.
$Sures = @(
  # lot A
  'auth-bridge', 'apiKeyAuth', 'copilot-errors', 'copilot-supabaseAdmin',
  # lot B (sans les 3 banque-* redéployées le 18/12)
  'bpe-score-v1', 'dossier-terrain-v1', 'market-study-v2', 'market-trends-v1', 'parcelle-from-id',
  'plu-extract-article-v1', 'plu-faisabilite-summary-v1', 'plu-get-rules-for-zone', 'plu-rules-by-zone-v1',
  'plu-rules-engine-v1', 'promoteur-from-parcelle', 'promoteur-from-parcelle-v3', 'promoteur-v1',
  'smartscore-agent-v2', 'smartscore-manual-v1', 'smartscore-report-v2', 'smartscore-terrain-v1',
  'smartscore-ultra-v1', 'smartscore-unified-v1', 'smartscore-v2', 'stream-estate-test', 'transport-score-v1',
  # lot C (sans smartscore-enriched-v2 redéployée le 18/12)
  'plu-upload', 'plu-ingest-from-storage', 'plu-ingest-rulesets'
)
if ($Sures.Count -ne 29) { throw "Liste figée altérée : $($Sures.Count) noms au lieu de 29." }
# verify_jwt = false en production (list_edge_functions du 19/12) ; toutes les autres : true.
$SansVerificationJwt = @('auth-bridge')

function Ecrire([string]$Texte, [string]$Couleur = 'Gray') {
  $ligne = "$(Get-Date -Format 'yyyy-MM-dd HH:mm:ss')  $Texte"
  Write-Host $ligne -ForegroundColor $Couleur
  if (Test-Path (Split-Path $Journal)) { Add-Content -Encoding UTF8 -Path $Journal -Value $ligne }
}

function Verifier-Npx([string]$Etape) {
  if ($LASTEXITCODE -ne 0) {
    Ecrire "ÉCHEC : $Etape (code $LASTEXITCODE). ARRÊT : rien d'autre n'est fait." 'Red'
    throw "$Etape : échec (code $LASTEXITCODE)."
  }
}

# ---------------------------------------------------------------- retour arrière
if ($PSCmdlet.ParameterSetName -eq 'Restaurer') {
  if ($Sures -notcontains $Restaurer) { throw "$Restaurer ne fait pas partie des 29 fonctions de ce script." }
  $Arbre = 'C:\Users\maigr\Dev\_mimmoza-agents\restauration-fn'
  New-Item -ItemType Directory -Force (Split-Path $Journal) | Out-Null
  Ecrire "Restauration de $Restaurer depuis $ShaRetour" 'Cyan'
  if (-not (Test-Path $Arbre)) {
    git -C $Depot worktree add --detach $Arbre $ShaRetour
    Verifier-Npx "git worktree add $ShaRetour"
  }
  $options = @('--project-ref', $Projet)
  if ($SansVerificationJwt -contains $Restaurer) { $options += '--no-verify-jwt' }
  Push-Location $Arbre
  try {
    Ecrire "npx supabase functions deploy $Restaurer $($options -join ' ')" 'Cyan'
    npx supabase functions deploy $Restaurer @options
    Verifier-Npx "deploy $Restaurer"
  } finally { Pop-Location }
  git -C $Depot worktree remove $Arbre
  Ecrire "Restauration terminée : vérifier dans Supabase (Edge Functions) que $Restaurer est ACTIVE." 'Green'
  return
}

# ---------------------------------------------------------------- sélection (reprise éventuelle)
$liste = $Sures
if ($APartirDe) {
  $i = [Array]::IndexOf($Sures, $APartirDe)
  if ($i -lt 0) { throw "-APartirDe $APartirDe : nom absent de la liste." }
  $liste = $Sures[$i..($Sures.Count - 1)]
}

# ---------------------------------------------------------------- simulation (défaut)
if (-not $Executer) {
  Write-Host "SIMULATION (aucune action) : $($liste.Count) fonction(s) seraient sauvegardées puis supprimées :" -ForegroundColor Cyan
  foreach ($nom in $liste) {
    Write-Host "  npx supabase functions download $nom --project-ref $Projet --use-api   (dans $Racine\$nom)"
    Write-Host "  npx supabase functions delete $nom --project-ref $Projet --yes"
  }
  Write-Host "`nPour exécuter réellement : pwsh -File .\scripts\supprimer-fonctions-lots-abc.ps1 -Executer" -ForegroundColor Yellow
  return
}

# ---------------------------------------------------------------- exécution réelle
New-Item -ItemType Directory -Force $Racine | Out-Null
Ecrire "NETTOYAGE-FN-1 : début, $($liste.Count) fonction(s), projet $Projet" 'Cyan'

# 1. Sauvegardes (toutes, avant toute suppression)
foreach ($nom in $liste) {
  $dossier = Join-Path $Racine $nom
  New-Item -ItemType Directory -Force $dossier | Out-Null
  Ecrire "Sauvegarde de $nom" 'Cyan'
  Push-Location $dossier
  try {
    npx supabase functions download $nom --project-ref $Projet --use-api
    Verifier-Npx "download $nom"
  } finally { Pop-Location }
  $code = Join-Path $dossier "supabase\functions\$nom"
  $sources = @(Get-ChildItem -Recurse -File -Path $code -Include *.ts, *.tsx, *.js -ErrorAction SilentlyContinue)
  if ($sources.Count -eq 0) {
    Ecrire "Sauvegarde ABSENTE ou vide pour $nom ($code). ARRÊT avant toute suppression." 'Red'
    throw "Sauvegarde vide : $nom"
  }
  $empreintes = foreach ($f in @(Get-ChildItem -Recurse -File -Path (Join-Path $dossier 'supabase'))) {
    "$((Get-FileHash -Algorithm SHA256 $f.FullName).Hash)  $($f.FullName.Substring($dossier.Length + 1))"
  }
  $empreintes | Set-Content -Encoding UTF8 (Join-Path $dossier 'SAUVEGARDE.txt')
  Ecrire "  OK : $($sources.Count) fichier(s) source" 'Green'
}

# 2. Confirmation
$attendu = "SUPPRIMER $($liste.Count)"
$reponse = Read-Host "Sauvegardes vérifiées. Taper exactement « $attendu » pour supprimer en PRODUCTION"
if ($reponse -ne $attendu) { Ecrire 'Abandon : rien n''a été supprimé.' 'Yellow'; return }
Ecrire "Confirmation reçue ($attendu)" 'Yellow'

# 3. Suppressions, une par une, arrêt à la première erreur
$faites = 0
foreach ($nom in $liste) {
  Ecrire "Suppression de $nom : npx supabase functions delete $nom --project-ref $Projet --yes" 'Yellow'
  npx supabase functions delete $nom --project-ref $Projet --yes
  Verifier-Npx "delete $nom (reprendre ensuite avec -APartirDe $nom après vérification)"
  $faites++
  Ecrire "  supprimée ($faites/$($liste.Count))" 'Green'
}
Ecrire "Terminé : $faites fonction(s) supprimée(s). Sauvegardes et journal : $Racine" 'Green'
Ecrire "Retour arrière d'une fonction : pwsh -File $Depot\scripts\supprimer-fonctions-lots-abc.ps1 -Restaurer <nom>" 'Cyan'
