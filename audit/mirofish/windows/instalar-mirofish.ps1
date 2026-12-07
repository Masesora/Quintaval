# Quintaval · instalador de MiroFish para Windows
# Instala lo que falte (Git, Node.js, Python 3.12, uv), descarga MiroFish,
# abre el archivo de configuración para que pegues tus claves y lo arranca.
# Tus claves solo se guardan en tu ordenador, en MiroFish\.env.

$ErrorActionPreference = "Continue"   # los programas externos escriben avisos por stderr; los fallos se comprueban a mano
$Base = Join-Path $env:USERPROFILE "Documents\Quintaval-MiroFish"
$Repo = Join-Path $Base "MiroFish"
Set-Location $Base

function Refresh-Path {
  $env:Path = [Environment]::GetEnvironmentVariable("Path", "Machine") + ";" + [Environment]::GetEnvironmentVariable("Path", "User") + ";" + (Join-Path $env:USERPROFILE ".local\bin")
}
function Need($cmd, $id, $name) {
  if (Get-Command $cmd -ErrorAction SilentlyContinue) { Write-Host "OK  $name ya instalado" -ForegroundColor Green; return }
  Write-Host ">>  Instalando $name..." -ForegroundColor Cyan
  winget install -e --id $id --accept-package-agreements --accept-source-agreements --silent
  Refresh-Path
  if (-not (Get-Command $cmd -ErrorAction SilentlyContinue)) { throw "No se pudo instalar $name. Cierra esta ventana y vuelve a abrir el instalador." }
}

Write-Host "`n=== 1/4 · Programas necesarios ===`n" -ForegroundColor Yellow
if (-not (Get-Command winget -ErrorAction SilentlyContinue)) { throw "Falta winget (App Installer de Microsoft Store). Instálalo y vuelve a empezar." }
Refresh-Path
Need git  "Git.Git"             "Git"
Need node "OpenJS.NodeJS.LTS"   "Node.js"
Need uv   "astral-sh.uv"        "uv"
$py = $null
try { $py = (& uv python find 3.12 2>$null) } catch { $py = $null }
if (-not $py) { Write-Host ">>  Instalando Python 3.12 con uv..." -ForegroundColor Cyan; uv python install 3.12 }
Write-Host "OK  Python 3.12 disponible" -ForegroundColor Green

Write-Host "`n=== 2/4 · Descargando MiroFish ===`n" -ForegroundColor Yellow
if (-not (Test-Path $Repo)) { git clone https://github.com/666ghj/MiroFish.git $Repo; if (-not (Test-Path $Repo)) { throw "No se pudo descargar MiroFish (git clone)." } } else { Write-Host "OK  MiroFish ya descargado" -ForegroundColor Green }
Set-Location $Repo

Write-Host "`n=== 3/4 · Tus claves ===`n" -ForegroundColor Yellow
$envFile = Join-Path $Repo ".env"
if (-not (Test-Path $envFile)) { Copy-Item (Join-Path $Base "env.ejemplo") $envFile }
do {
  Write-Host "Se abre el Bloc de notas con la configuración." -ForegroundColor White
  Write-Host "Pega tu clave de Anthropic detrás de LLM_API_KEY= y tu clave de Zep detrás de ZEP_API_KEY=." -ForegroundColor White
  Write-Host "Guarda (Ctrl+G o Ctrl+S) y CIERRA el Bloc de notas para continuar." -ForegroundColor White
  Start-Process notepad.exe $envFile -Wait
  $cfg = Get-Content $envFile -Raw
  $ok = ($cfg -match "(?m)^LLM_API_KEY=\S+") -and ($cfg -match "(?m)^ZEP_API_KEY=\S+")
  if (-not $ok) { Write-Host "`nFalta alguna de las dos claves. Vuelve a intentarlo.`n" -ForegroundColor Red }
} until ($ok)
Write-Host "OK  Claves guardadas en tu ordenador" -ForegroundColor Green

Write-Host "`n=== 4/4 · Instalando dependencias de MiroFish (unos minutos) ===`n" -ForegroundColor Yellow
npm run setup:all
if ($LASTEXITCODE -ne 0) { throw "Falló la instalación de dependencias (npm run setup:all)." }

Write-Host "`nListo. Arrancando MiroFish..." -ForegroundColor Green
Start-Process powershell -ArgumentList "-NoExit", "-Command", "Set-Location '$Repo'; npm run dev"
Start-Sleep -Seconds 25
Start-Process "http://localhost:3000"
Write-Host "`nSe ha abierto MiroFish en el navegador (http://localhost:3000)." -ForegroundColor Green
Write-Host "Sube semilla-quintaval.md y pega el escenario 1 de escenarios.md (carpeta Quintaval-MiroFish)." -ForegroundColor Green
Write-Host "Para volver a arrancarlo otro día: doble clic en ARRANCAR-MiroFish.bat" -ForegroundColor Green
