$ErrorActionPreference = "Stop"
function Initialize-LocalRuntime {
    $root = Split-Path $PSScriptRoot -Parent
    Set-Location $root
    $python = Join-Path $root ".venv-local\Scripts\python.exe"
    if (-not (Test-Path $python)) {
        & py -3.11 -m venv .venv-local | Out-Host
        if ($LASTEXITCODE -ne 0) { throw "Install official Python 3.11 x64 with the py launcher, then retry." }
    }
    & $python -c "import sys,struct; assert sys.version_info[:2]==(3,11) and struct.calcsize('P')==8"
    if ($LASTEXITCODE -ne 0) { throw "This installer requires a clean Python 3.11 x64 venv." }
    Write-Host "Installing optional CPU runtime. Dependencies need additional disk space; pip shows download progress. No PATH or system settings are changed."
    & $python -m pip install --only-binary=:all: "torch==2.8.0" --index-url https://download.pytorch.org/whl/cpu | Out-Host
    if ($LASTEXITCODE -ne 0) { throw "CPU Torch installation failed. Check connectivity and Python architecture." }
    & $python -m pip install --only-binary=:all: -r scripts/requirements-local.txt | Out-Host
    if ($LASTEXITCODE -ne 0) { throw "Local dependencies failed. See docs/LOCAL-MODELS.md; nothing has switched to cloud." }
    & $python -m pip check | Out-Host
    if ($LASTEXITCODE -ne 0) { throw "Dependency compatibility check failed." }
    & $python -m pip freeze | Set-Content -Encoding utf8 .venv-local/installed-versions.txt
    return $python
}
