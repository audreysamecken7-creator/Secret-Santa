# Lance l'environnement de test local du Secret Santa (Windows / PowerShell).
#   - Mailpit (boîte mail de test)  : http://localhost:8025
#   - API backend                   : http://localhost:3000
#   - Site                          : http://localhost:5173
# Usage : clic droit > "Exécuter avec PowerShell", ou  .\demarrer-local.ps1
$root = $PSScriptRoot
$mailpit = Join-Path $root '.dev\mailpit\mailpit.exe'
if (-not (Test-Path $mailpit)) {
  New-Item -ItemType Directory -Force (Split-Path $mailpit) | Out-Null
  Invoke-WebRequest 'https://github.com/axllent/mailpit/releases/latest/download/mailpit-windows-amd64.zip' -OutFile "$mailpit.zip"
  Expand-Archive "$mailpit.zip" (Split-Path $mailpit) -Force
}
if (-not (Test-Path (Join-Path $root 'backend\node_modules'))) { Push-Location (Join-Path $root 'backend'); npm install; Pop-Location }
if (-not (Test-Path (Join-Path $root 'frontend\node_modules'))) { Push-Location (Join-Path $root 'frontend'); npm install; Pop-Location }
if (-not (Test-Path (Join-Path $root 'backend\.env'))) { Write-Host 'backend\.env manquant : copier backend\.env.example et le compléter (voir README).' -ForegroundColor Red; exit 1 }

Start-Process $mailpit -WindowStyle Minimized
Start-Process powershell -ArgumentList '-NoExit', '-Command', "Set-Location '$root\backend'; npm run dev"
Start-Process powershell -ArgumentList '-NoExit', '-Command', "Set-Location '$root\frontend'; npm run dev"
Start-Sleep -Seconds 4
Start-Process 'http://localhost:8025'
Start-Process 'http://localhost:5173'
