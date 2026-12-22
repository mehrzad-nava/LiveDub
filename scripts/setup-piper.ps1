param([switch]$AcceptModelLicense, [ValidateSet("fa_IR-amir-medium","en_US-lessac-medium")][string]$Voice="fa_IR-amir-medium")
$ErrorActionPreference = "Stop"
Set-Location (Split-Path $PSScriptRoot -Parent)
if (-not $AcceptModelLicense) {
    Write-Host "Optional Piper setup downloads the GPL-3.0 Piper runtime and the chosen voice (Persian amir ~63.5 MB; English lessac size/terms: review its upstream MODEL_CARD). Python packages need additional disk space."
    Write-Host "Source: https://github.com/OHF-Voice/piper1-gpl"
    Write-Host "Voice card: https://huggingface.co/rhasspy/piper-voices/blob/main/fa/fa_IR/amir/medium/MODEL_CARD"
    throw "Review licenses, then run this script with -AcceptModelLicense to opt in."
}
py -3.11 -m venv .venv
if ($LASTEXITCODE -ne 0) { throw "Install official Python 3.11 x64 with the py launcher first." }
$python = Join-Path (Get-Location) ".venv\Scripts\python.exe"
& $python -m pip install "piper-tts==1.8.0"
if ($LASTEXITCODE -ne 0) { throw "Piper installation failed. No fallback has been enabled." }
New-Item -ItemType Directory -Force models | Out-Null
Push-Location models
try {
    & $python -m piper.download_voices $Voice
    if ($LASTEXITCODE -ne 0) { throw "Voice download failed." }
} finally { Pop-Location }
Write-Host "Installed. Add these server-only settings to .env, without requiring any Groq key for standalone vNext Piper:"
Write-Host "PIPER_PYTHON=.venv/Scripts/python.exe"
if ($Voice -like "fa_*") { Write-Host "PIPER_FA_MODEL=models/$Voice.onnx" } else { Write-Host "PIPER_EN_MODEL=models/$Voice.onnx" }
Write-Host "Run npm run doctor, then restart npm run dev."
