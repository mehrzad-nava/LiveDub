param([switch]$AcceptDownloads, [switch]$AcceptUnverifiedArgosMetadata, [string[]]$SourceLanguages = @("en","fa"))
$ErrorActionPreference = "Stop"
Set-Location (Split-Path $PSScriptRoot -Parent)
if (-not $AcceptDownloads -or -not $AcceptUnverifiedArgosMetadata) {
    Write-Host "Argos code is MIT, but the Persian model archive's publisher license/size/hash metadata is unverified. Model files are not bundled."
    Write-Host "Review docs/LOCAL-MODELS.md and the upstream model terms. To explicitly opt in, pass both -AcceptDownloads and -AcceptUnverifiedArgosMetadata."
    exit 1
}
. "$PSScriptRoot\local-runtime.ps1"
$python = Initialize-LocalRuntime
& $python scripts/download-models.py --argos --sources ($SourceLanguages -join ",") --accept-downloads --accept-unverified-argos-metadata
if ($LASTEXITCODE -ne 0) { throw "Argos setup failed. Inspect the terminal message; no cloud fallback was enabled." }
Write-Host "Packages installed. Runtime reports actual installed/pivot directions; run the explicit local self-test."
