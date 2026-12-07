<#
=============================================================================
SÉCURITÉ-NETTOYAGE-1 (07/12/2026) — suppression des Edge Functions des lots A, B et C (34 fonctions)
de l'audit AUDIT-PROD-1 (décision d'Albé du 07/12). Le lot D (7 fonctions) n'est PAS concerné.

Ce script ne fait RIEN tout seul : c'est Albé qui le lance, un lot à la fois.
Pour chaque lot :
  1. SAUVEGARDE du code réellement déployé de chaque fonction (npx supabase functions download),
     chacune dans son propre dossier, HORS du dépôt :
       C:\Users\maigr\Dev\_mimmoza-agents\sauvegarde-fonctions\<date>\<fonction>\supabase\functions\...
  2. VÉRIFICATION : le dossier de la fonction existe et contient au moins un fichier .ts ; un fichier
     SAUVEGARDE.txt (nom, date, verify_jwt d'origine, empreintes SHA-256) est écrit à côté.
  3. Confirmation : taper SUPPRIMER.
  4. SUPPRESSION une par une (npx supabase functions delete … --yes), sortie NON redirigée.
Arrêt au PREMIER échec (sauvegarde ou suppression) : rien d'autre n'est supprimé.

Usage (PowerShell, depuis n'importe quel dossier) :
  powershell -ExecutionPolicy Bypass -File C:\Users\maigr\Dev\mimmoza-front-v2\docs\mon-petit-promoteur\suppression-fonctions-lots-ABC.ps1 -Lot A -SauvegardeSeulement
  powershell -ExecutionPolicy Bypass -File C:\Users\maigr\Dev\mimmoza-front-v2\docs\mon-petit-promoteur\suppression-fonctions-lots-ABC.ps1 -Lot A
  (puis 24 h d'observation, puis -Lot B, puis -Lot C)

Retour arrière d'UNE fonction (redéploiement) :
  ... -File ...\suppression-fonctions-lots-ABC.ps1 -Restaurer smartscore-report-v1 -Depuis Sauvegarde -Date 2026-12-08
  ... -File ...\suppression-fonctions-lots-ABC.ps1 -Restaurer smartscore-report-v1 -Depuis Depot
  --no-verify-jwt est ajouté automatiquement pour les 3 fonctions qui l'avaient (auth-bridge,
  smartscore-report-v1, smartscore-enriched-v2) ; toutes les autres étaient en verify_jwt = true.

Pré-requis : être connecté à la CLI (npx supabase login). La CLI 3.x demande une confirmation pour
`functions delete` : --yes y répond. --project-ref est encore accepté en 3.x (remplacé par --remote en 4.x).
=============================================================================
#>
[CmdletBinding(DefaultParameterSetName = 'Lot')]
param(
  [Parameter(Mandatory = $true, ParameterSetName = 'Lot')]
  [ValidateSet('A', 'B', 'C')]
  [string]$Lot,

  [Parameter(ParameterSetName = 'Lot')]
  [switch]$SauvegardeSeulement,

  [Parameter(Mandatory = $true, ParameterSetName = 'Restaurer')]
  [string]$Restaurer,

  [Parameter(Mandatory = $true, ParameterSetName = 'Restaurer')]
  [ValidateSet('Sauvegarde', 'Depot')]
  [string]$Depuis,

  [string]$Date = (Get-Date -Format 'yyyy-MM-dd')
)

$ErrorActionPreference = 'Stop'
$Projet = 'fwvrqngbafqdaekbdfnm'
$Racine = "C:\Users\maigr\Dev\_mimmoza-agents\sauvegarde-fonctions\$Date"
$Depot  = 'C:\Users\maigr\Dev\mimmoza-front-v2'

# Listes revérifiées le 07/12/2026 : aucun appel dans le site (main 3a1bc1c5), le Studio (main), les tâches
# planifiées (cron.job), mimmoza-plu-parser, mimmoza-bpe-api, ni dans copilot_tool_calls (sources des outils du chat).
$Lots = [ordered]@{
  A = @('auth-bridge', 'apiKeyAuth', 'copilot-errors', 'copilot-supabaseAdmin')
  B = @('banque-market-v1', 'banque-operation-enrich-v1', 'banque-smartscore-v1', 'bpe-score-v1', 'dossier-terrain-v1',
        'market-study-v2', 'market-trends-v1', 'parcelle-from-id', 'plu-extract-article-v1', 'plu-faisabilite-summary-v1',
        'plu-get-rules-for-zone', 'plu-rules-by-zone-v1', 'plu-rules-engine-v1', 'promoteur-from-parcelle',
        'promoteur-from-parcelle-v3', 'promoteur-v1', 'smartscore-agent-v2', 'smartscore-manual-v1', 'smartscore-report-v1',
        'smartscore-report-v2', 'smartscore-terrain-v1', 'smartscore-ultra-v1', 'smartscore-unified-v1', 'smartscore-v2',
        'stream-estate-test', 'transport-score-v1')
  C = @('plu-upload', 'plu-ingest-from-storage', 'plu-ingest-rulesets', 'smartscore-enriched-v2')
}
# verify_jwt = false en production (list_edge_functions du 07/12) — toutes les autres : true.
$SansVerificationJwt = @('auth-bridge', 'smartscore-report-v1', 'smartscore-enriched-v2')

function Test-Npx([string]$Etape) {
  if ($LASTEXITCODE -ne 0) { throw "$Etape : échec (code $LASTEXITCODE). Arrêt : rien d'autre n'est fait." }
}

function Sauvegarder-Fonction([string]$Nom) {
  $dossier = Join-Path $Racine $Nom
  New-Item -ItemType Directory -Force $dossier | Out-Null
  Write-Host "`n=== Sauvegarde de $Nom dans $dossier" -ForegroundColor Cyan
  Push-Location $dossier
  try {
    # La CLI écrit dans .\supabase\functions\<nom> (et .\supabase\functions\_shared) du dossier courant.
    npx supabase functions download $Nom --project-ref $Projet --use-api
    Test-Npx "download $Nom"
  } finally { Pop-Location }
  $code = Join-Path $dossier "supabase\functions\$Nom"
  $fichiers = @(Get-ChildItem -Recurse -File -Path (Join-Path $dossier 'supabase\functions') -ErrorAction SilentlyContinue)
  $ts = @(Get-ChildItem -Recurse -File -Path $code -Include *.ts, *.tsx, *.js -ErrorAction SilentlyContinue)
  if (-not (Test-Path $code) -or $ts.Count -eq 0) { throw "Sauvegarde ABSENTE ou vide pour $Nom ($code). Arrêt avant toute suppression." }
  $jwt = if ($SansVerificationJwt -contains $Nom) { 'false' } else { 'true' }
  $lignes = @("fonction: $Nom", "projet: $Projet", "sauvegarde: $(Get-Date -Format s)", "verify_jwt_origine: $jwt", "fichiers: $($fichiers.Count)")
  foreach ($f in $fichiers) { $lignes += "$((Get-FileHash -Algorithm SHA256 $f.FullName).Hash)  $($f.FullName.Substring($dossier.Length + 1))" }
  $lignes | Set-Content -Encoding UTF8 (Join-Path $dossier 'SAUVEGARDE.txt')
  Write-Host "    OK : $($fichiers.Count) fichier(s), verify_jwt d'origine = $jwt" -ForegroundColor Green
}

function Supprimer-Fonction([string]$Nom) {
  $preuve = Join-Path $Racine "$Nom\SAUVEGARDE.txt"
  if (-not (Test-Path $preuve)) { throw "Pas de sauvegarde vérifiée pour $Nom ($preuve) : suppression refusée." }
  Write-Host "`n=== Suppression de $Nom" -ForegroundColor Yellow
  npx supabase functions delete $Nom --project-ref $Projet --yes
  Test-Npx "delete $Nom"
}

function Restaurer-Fonction([string]$Nom, [string]$Source) {
  $tous = $Lots.Values | ForEach-Object { $_ }
  if ($tous -notcontains $Nom) { throw "$Nom ne fait pas partie des lots A, B, C." }
  $options = @('--project-ref', $Projet, '--yes')
  if ($SansVerificationJwt -contains $Nom) { $options += '--no-verify-jwt' }
  if ($Source -eq 'Sauvegarde') {
    $dossier = Join-Path $Racine $Nom
    if (-not (Test-Path (Join-Path $dossier "supabase\functions\$Nom"))) { throw "Sauvegarde introuvable : $dossier (préciser -Date AAAA-MM-JJ)." }
    $config = Join-Path $dossier 'supabase\config.toml'
    if (-not (Test-Path $config)) {
      $jwt = if ($SansVerificationJwt -contains $Nom) { 'false' } else { 'true' }
      @('project_id = "restauration"', '', "[functions.$Nom]", "verify_jwt = $jwt") | Set-Content -Encoding UTF8 $config
    }
    Push-Location $dossier
  } else {
    Push-Location $Depot   # code de main : peut différer du code déployé (fonctions déployées par Mimmoza_backend le 07/08)
  }
  try {
    Write-Host "`n=== Redéploiement de $Nom depuis $Source : npx supabase functions deploy $Nom $($options -join ' ')" -ForegroundColor Cyan
    npx supabase functions deploy $Nom @options
    Test-Npx "deploy $Nom"
  } finally { Pop-Location }
}

if ($PSCmdlet.ParameterSetName -eq 'Restaurer') {
  Restaurer-Fonction $Restaurer $Depuis
  Write-Host "`nRestauration terminée : vérifier dans le tableau de bord Supabase (Edge Functions) que $Restaurer est ACTIVE." -ForegroundColor Green
  return
}

$liste = $Lots[$Lot]
Write-Host "Lot $Lot : $($liste.Count) fonction(s) : $($liste -join ', ')" -ForegroundColor Cyan
Write-Host "Sauvegardes dans : $Racine"
New-Item -ItemType Directory -Force $Racine | Out-Null

foreach ($nom in $liste) { Sauvegarder-Fonction $nom }
Write-Host "`nToutes les sauvegardes du lot $Lot sont vérifiées." -ForegroundColor Green
if ($SauvegardeSeulement) { Write-Host 'Mode -SauvegardeSeulement : aucune suppression.'; return }

$ok = Read-Host "Taper SUPPRIMER pour supprimer les $($liste.Count) fonction(s) du lot $Lot en production"
if ($ok -ne 'SUPPRIMER') { Write-Host 'Abandon : rien n''a été supprimé.'; return }

foreach ($nom in $liste) { Supprimer-Fonction $nom }
Write-Host "`nLot $Lot supprimé ($($liste.Count) fonction(s)). Observer 24 h (aucun 404 sur ces noms) avant le lot suivant." -ForegroundColor Green
