param([switch]$AcceptDownloads, [switch]$AcceptUnverifiedArgosMetadata, [ValidateSet("base","small")][string]$WhisperModel = "base", [string[]]$SourceLanguages = @("en","fa"))
$ErrorActionPreference = "Stop"
Set-Location (Split-Path $PSScriptRoot -Parent)
if (-not $AcceptDownloads -or -not $AcceptUnverifiedArgosMetadata) {
    Write-Host "No download started. Review docs/LOCAL-MODELS.md: CPU Python runtime + Whisper base ~148 MB (small ~486 MB), Argos en-fa/fa-en (publisher license/size/hash unverified), additional dependencies."
    Write-Host "Opt in with -AcceptDownloads -AcceptUnverifiedArgosMetadata. Python 3.11 x64 is required."
    exit 1
}
. "$PSScriptRoot\local-runtime.ps1"
$python = Initialize-LocalRuntime
& $python scripts/download-models.py --whisper $WhisperModel --argos --sources ($SourceLanguages -join ",") --accept-downloads --accept-unverified-argos-metadata
if ($LASTEXITCODE -ne 0) { throw "Local model setup failed; no automatic cloud fallback or system changes occurred." }
Write-Host "Assets installed. npm run doctor; npm run dev; Settings > Check installed models > Run local inference self-test."
if ($WhisperModel -eq "small") { Write-Host "Set LOCAL_WHISPER_MODEL=models/whisper-small in optional .env before restarting." }
