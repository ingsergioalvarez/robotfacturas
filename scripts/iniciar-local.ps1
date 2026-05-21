# Inicia backend y frontend en ventanas separadas (Windows, sin Docker).
$root = Split-Path -Parent $PSScriptRoot

Write-Host "Robot Pago - desarrollo local (Windows)" -ForegroundColor Cyan
Write-Host "MySQL debe estar corriendo y backend/.env configurado." -ForegroundColor Yellow
Write-Host ""

Start-Process powershell -ArgumentList @(
  '-NoExit', '-Command',
  "Set-Location '$root\backend'; Write-Host '=== Backend (puerto 3001) ===' -ForegroundColor Green; npm run dev"
)

Start-Sleep -Seconds 2

Start-Process powershell -ArgumentList @(
  '-NoExit', '-Command',
  "Set-Location '$root\frontend'; Write-Host '=== Frontend (puerto 5173) ===' -ForegroundColor Green; npm run dev"
)

Write-Host "Ventanas abiertas. Frontend: http://localhost:5173" -ForegroundColor Green
