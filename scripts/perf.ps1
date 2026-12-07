# Pruebas de rendimiento de la fase 12C (T-PER-01..06).
#
# Recrea una base DESECHABLE `site_perf`, siembra 10 000 extintores y 100 000
# movimientos, levanta la API y mide los escenarios. Nunca usa `site`,
# `site_test` ni `site_e2e`.
#
# Uso:
#   ./scripts/perf.ps1
#   ./scripts/perf.ps1 -SkipBuild
#   ./scripts/perf.ps1 -ReuseDatabase -SkipBuild
param(
    [int]$Assets = 10000,
    [int]$Movements = 100000,
    [int]$Port = 3100,
    [switch]$SkipBuild,
    [switch]$ReuseDatabase
)
$ErrorActionPreference = 'Stop'

$root = Split-Path -Parent $PSScriptRoot
Set-Location $root

$container = 'site-mysql'
$adminPassword = 'PerfAdmin#2026!'
$databaseUrl = 'mysql://site:site@localhost:3307/site_perf'
$serverLog = Join-Path $root 'tmp-perf-server.log'
$serverErr = Join-Path $root 'tmp-perf-server.err.log'

function Write-Step([string]$Message) {
    Write-Host ">> $Message"
}

function Invoke-Native([scriptblock]$Action) {
    $previous = $ErrorActionPreference
    $ErrorActionPreference = 'Continue'
    try {
        & $Action
        $code = $LASTEXITCODE
    } finally {
        $ErrorActionPreference = $previous
    }
    if ($code -ne 0) {
        throw "El comando terminó con código $code"
    }
}

if (-not (Get-Command docker -ErrorAction SilentlyContinue)) {
    throw 'Docker no está disponible.'
}

$running = docker ps --filter "name=$container" --format '{{.Names}}'
if ($running -notcontains $container) {
    throw "El contenedor $container no está en ejecución."
}

if (-not $ReuseDatabase) {
    Write-Step "Recreando la base desechable site_perf ($Assets activos / $Movements movimientos)"
    docker exec $container mysql -uroot -proot -e "DROP DATABASE IF EXISTS site_perf; CREATE DATABASE site_perf CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci; GRANT ALL PRIVILEGES ON site_perf.* TO 'site'@'%'; FLUSH PRIVILEGES;"
    if ($LASTEXITCODE -ne 0) {
        throw 'No se pudo recrear site_perf.'
    }
}

$env:DATABASE_URL = $databaseUrl
$env:NODE_ENV = 'test'
$env:TZ = 'America/Lima'
$env:PORT = "$Port"
$env:CORS_ORIGINS = 'http://127.0.0.1:4200'
$env:RATE_LIMIT_LOGIN = '200'
$env:SEED_ADMIN_PASSWORD = $adminPassword
$env:PERF_ADMIN_PASSWORD = $adminPassword
$env:PERF_ASSETS = "$Assets"
$env:PERF_MOVEMENTS = "$Movements"

Set-Location backend

if (-not $ReuseDatabase) {
    Write-Step 'Aplicando migraciones y semilla base'
    Invoke-Native { npm run db:migrate }
    Invoke-Native { npm run db:seed }
    Write-Step 'Sembrando volumen sintético'
    Invoke-Native { npm run perf:seed }
}

if (-not $SkipBuild) {
    Write-Step 'Compilando backend'
    Invoke-Native { npm run build }
}

$existing = Get-NetTCPConnection -LocalPort $Port -State Listen -ErrorAction SilentlyContinue
if ($existing) {
    throw "El puerto $Port ya está en uso."
}

Write-Step "Levantando la API en el puerto $Port"
Remove-Item -Force $serverLog, $serverErr -ErrorAction SilentlyContinue
$server = Start-Process node -ArgumentList 'dist/src/main.js' -PassThru -NoNewWindow `
    -RedirectStandardOutput $serverLog -RedirectStandardError $serverErr

try {
    $health = "http://localhost:$Port/api/v1/health"
    $ready = $false
    for ($attempt = 0; $attempt -lt 60; $attempt++) {
        Start-Sleep -Milliseconds 500
        if ($server.HasExited) {
            throw 'La API terminó antes de estar lista.'
        }
        try {
            $response = Invoke-RestMethod -Uri $health -TimeoutSec 2 -ErrorAction Stop
            if ($response.status -eq 'ok') {
                $ready = $true
                break
            }
        } catch {
            # La API aún no responde; se reintenta.
        }
    }
    if (-not $ready) {
        throw 'La API no respondió en 30 segundos.'
    }

    $env:PERF_BASE_URL = "http://localhost:$Port/api/v1"
    Write-Step 'Midiendo T-PER-01..06'
    Invoke-Native { npm run perf:measure }
    Write-Step 'Revisando planes EXPLAIN'
    Invoke-Native { npm run perf:explain }
} finally {
    if (-not $server.HasExited) {
        Stop-Process -Id $server.Id -Force
    }
    Set-Location $root
    if (Test-Path $serverErr) {
        $errors = Get-Content $serverErr -Raw
        if ($errors -and $errors.Trim().Length -gt 0) {
            Write-Host '--- Errores de la API ---'
            Write-Host $errors
        }
    }
}
