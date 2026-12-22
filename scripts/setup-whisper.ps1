param([switch]$AcceptDownloads, [ValidateSet("base","small")][string]$Model = "base")
$ErrorActionPreference = "Stop"
Set-Location (Split-Path $PSScriptRoot -Parent)
if (-not $AcceptDownloads) {
    Write-Host "Optional Python runtime + multilingual Whisper (MIT model card): base ~148 MB, small ~486 MB, plus Python dependencies."
    Write-Host "Review docs/LOCAL-MODELS.md, then pass -AcceptDownloads. No download has started."
    exit 1
}
. "$PSScriptRoot\local-runtime.ps1"
$python = Initialize-LocalRuntime
& $python scripts/download-models.py --whisper $Model --accept-downloads
if ($LASTEXITCODE -ne 0) { throw "Whisper download / SHA256 verification failed." }
Write-Host "Whisper assets installed, inference NOT yet verified. Use Settings > Run local inference self-test."
if ($Model -eq "small") { Write-Host "Set LOCAL_WHISPER_MODEL=models/whisper-small in optional .env, then restart the server." }
