<#
  茶颜悦狗 · 固定域名一键配置（Cloudflare 命名隧道）
  ------------------------------------------------------------------
  效果：拿到 https://<你的域名>/couple/ ，永久固定，不再随重启变化。
        数据仍在 platform\.data，不经云端数据库。

  前提（只需做一次）：
    1. 有一个域名，且 NS 已指向 Cloudflare（注册商后台改 nameserver）
    2. 域名在 Cloudflare 后台处于 Active 状态

  用法：
    powershell -NoProfile -ExecutionPolicy Bypass -File fixed-domain.ps1 -Domain tea.example.com

  第一次会打开浏览器让你授权 Cloudflare 账号（cloudflared tunnel login）。
#>
[CmdletBinding()]
param(
  [Parameter(Mandatory = $true)][string]$Domain,
  [string]$TunnelName = 'couple',
  [int]$Port = 3100,
  [switch]$NoSync
)

$ErrorActionPreference = 'Stop'
try { [Console]::OutputEncoding = [System.Text.Encoding]::UTF8 } catch {}

$scriptDir   = $PSScriptRoot
$platformDir = Split-Path -Parent $scriptDir
$repoRoot    = Split-Path -Parent $platformDir
$cf          = Join-Path $platformDir 'bin\cloudflared.exe'
$cfHome      = Join-Path $env:USERPROFILE '.cloudflared'
$configYml   = Join-Path $cfHome 'config.yml'
$log         = Join-Path $platformDir '.tunnel.log'
$errLog      = Join-Path $platformDir '.tunnel.err.log'

function Info($m) { Write-Host "== $m" -ForegroundColor Cyan }
function Ok($m)   { Write-Host "   $m" -ForegroundColor Green }
function Warn($m) { Write-Host "   $m" -ForegroundColor Yellow }

function Test-Health([int]$p) {
  try {
    $r = Invoke-WebRequest -Uri "http://127.0.0.1:$p/couple/api/health" -UseBasicParsing -TimeoutSec 4
    return ($r.StatusCode -eq 200)
  } catch { return $false }
}

if (-not (Test-Path $cf)) { throw "缺少 cloudflared：$cf" }
if (-not (Test-Health $Port)) { Warn "后端没在跑，先执行 tunnel.ps1 或 npm start，否则隧道会 502。" }

New-Item -ItemType Directory -Force -Path $cfHome | Out-Null

# ---------- 1. 登录 ----------
$cert = Join-Path $cfHome 'cert.pem'
if (-not (Test-Path $cert)) {
  Info "需要先授权 Cloudflare 账号（会打开浏览器，选你的域名所在账号）"
  & $cf tunnel login
  if (-not (Test-Path $cert)) { throw "登录未完成，没拿到 cert.pem。" }
}
Ok "Cloudflare 授权已存在"

# ---------- 2. 建/查隧道 ----------
$uuid = $null
try {
  $json = & $cf tunnel list --output json 2>$null | Out-String
  if ($json.Trim().StartsWith('[')) {
    $list = $json | ConvertFrom-Json
    $hit = $list | Where-Object { $_.name -eq $TunnelName }
    if ($hit) { $uuid = $hit.id; Ok "复用已有隧道 $TunnelName（$uuid）" }
  }
} catch {}

if (-not $uuid) {
  Info "创建隧道 $TunnelName"
  $out = & $cf tunnel create $TunnelName 2>&1 | Out-String
  $m = [regex]::Match($out, '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}')
  if (-not $m.Success) { throw "创建隧道失败：$out" }
  $uuid = $m.Value
  Ok "隧道 UUID = $uuid"
}

$credFile = Join-Path $cfHome "$uuid.json"
if (-not (Test-Path $credFile)) { throw "缺少凭证文件 $credFile" }

# ---------- 3. 绑定域名 ----------
Info "把 $Domain 指向隧道 $TunnelName"
try { & $cf tunnel route dns $TunnelName $Domain 2>&1 | Out-String | Write-Host } catch { Warn "DNS 绑定可能已存在，继续。" }

# ---------- 4. 写 config.yml ----------
$yml = @"
tunnel: $uuid
credentials-file: $credFile
no-autoupdate: true
protocol: http2

ingress:
  - hostname: $Domain
    service: http://localhost:$Port
  - service: http_status:404
"@
Set-Content -Path $configYml -Value $yml -Encoding UTF8
Ok "已写配置 $configYml"

# ---------- 5. 启动 ----------
Info "启动命名隧道"
Get-Process cloudflared -ErrorAction SilentlyContinue | Stop-Process -Force -ErrorAction SilentlyContinue
Start-Sleep -Milliseconds 500
Remove-Item $log, $errLog -Force -ErrorAction SilentlyContinue
$p = Start-Process -FilePath $cf -ArgumentList @('tunnel', '--config', $configYml, 'run', $TunnelName) `
      -RedirectStandardOutput $log -RedirectStandardError $errLog -PassThru -WindowStyle Hidden

$base = "https://$Domain"
$ok = $false
for ($i = 0; $i -lt 40; $i++) {
  Start-Sleep -Milliseconds 800
  try {
    $r = Invoke-WebRequest -Uri "$base/couple/api/health" -UseBasicParsing -TimeoutSec 6
    if ($r.StatusCode -eq 200) { $ok = $true; break }
  } catch {}
}

# ---------- 6. 同步小程序 ----------
if (-not $NoSync) {
  $cfg = Join-Path $repoRoot 'config\couple.js'
  if (Test-Path $cfg) {
    $utf8 = New-Object System.Text.UTF8Encoding($false)
    $content = [System.IO.File]::ReadAllText($cfg, $utf8)
    $next = $content -replace 'public:\s*"[^"]*"', ('public: "' + $base + '/couple/api"')
    $next = $next -replace 'const current = "[^"]*"', 'const current = "public"'
    if ($next -ne $content) {
      [System.IO.File]::WriteAllText($cfg, $next, $utf8)
      Ok "已写回 config\couple.js"
    }
  }
}

Write-Host ""
if ($ok) {
  Write-Host "  固定地址（永久不变）" -ForegroundColor Green
  Write-Host "  $base/couple/"
  Write-Host "  后台：$base/couple/admin/"
} else {
  Warn "隧道已启动，但 $base 还访问不通。"
  Warn "通常是 DNS 还没生效（等 1–5 分钟）或域名还未在 Cloudflare 激活。"
  Write-Host "  日志：$log / $errLog"
}
Write-Host ""
Write-Host "  隧道 PID：$($p.Id)"
Write-Host "  开机自启：& `"$cf`" service install   （管理员权限，然后 service start）"
