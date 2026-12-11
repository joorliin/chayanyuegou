<#
  茶颜悦狗 · 一键公网
  ------------------------------------------------------------------
  作用：确认本机后端在跑 → 起 Cloudflare 隧道 → 打印公网地址，
        可选把地址自动写回小程序 config/couple.js。
  数据：始终留在 platform\.data，不经任何云端数据库。

  用法：
    pwsh -File scripts\tunnel.ps1                    只起隧道并打印地址
    pwsh -File scripts\tunnel.ps1 -SyncMiniProgram   顺带同步小程序接口地址
    pwsh -File scripts\tunnel.ps1 -NoServer          后端已在跑，只起隧道
    pwsh -File scripts\tunnel.ps1 -Protocol quic     QUIC 被拦时改 http2（默认已是 http2）

  退出：Stop-Process -Id <隧道PID> -Force
#>
[CmdletBinding()]
param(
  [int]$Port = 3100,
  [switch]$NoServer,
  [switch]$SyncMiniProgram,
  [ValidateSet('http2', 'quic')][string]$Protocol = 'http2',
  [int]$WaitSeconds = 60
)

$ErrorActionPreference = 'Stop'
try { [Console]::OutputEncoding = [System.Text.Encoding]::UTF8 } catch {}

$scriptDir   = $PSScriptRoot
$platformDir = Split-Path -Parent $scriptDir
$repoRoot    = Split-Path -Parent $platformDir
$distMain    = Join-Path $platformDir 'dist\server\main.js'
$cf          = Join-Path $platformDir 'bin\cloudflared.exe'
$serverLog   = Join-Path $platformDir '.server.log'
$serverErr   = Join-Path $platformDir '.server.err.log'
$tunnelLog   = Join-Path $platformDir '.tunnel.log'
$tunnelErr   = Join-Path $platformDir '.tunnel.err.log'

function Info($msg) { Write-Host "== $msg" -ForegroundColor Cyan }
function Ok($msg)   { Write-Host "   $msg" -ForegroundColor Green }
function Warn($msg) { Write-Host "   $msg" -ForegroundColor Yellow }

function Find-Node {
  $candidates = @($env:CHADOG_NODE, 'D:\nvm\v24.0.0\node.exe')
  foreach ($c in $candidates) {
    if ($c -and (Test-Path $c)) {
      try { $v = (& $c -v) -replace '^v', '' ; if ([version]$v -ge [version]'22.0.0') { return $c } } catch {}
    }
  }
  $cmd = Get-Command node -ErrorAction SilentlyContinue
  if ($cmd) {
    try { $v = (& $cmd.Source -v) -replace '^v', '' ; if ([version]$v -ge [version]'22.0.0') { return $cmd.Source } } catch {}
  }
  throw "找不到 Node 22 以上版本。装好后重跑，或先设 `$env:CHADOG_NODE='C:\path\to\node.exe'。"
}

function Test-Health([int]$p) {
  try {
    $r = Invoke-WebRequest -Uri "http://127.0.0.1:$p/couple/api/health" -UseBasicParsing -TimeoutSec 4
    return ($r.StatusCode -eq 200)
  } catch { return $false }
}

# ---------- 1. 后端 ----------
$serverPid = $null
if (-not $NoServer -and -not (Test-Health $Port)) {
  if (-not (Test-Path $distMain)) { throw "还没构建：先在 platform 目录执行 npm run build。" }
  $node = Find-Node
  Info "启动后端：$node"
  Remove-Item $serverLog, $serverErr -Force -ErrorAction SilentlyContinue
  $sp = Start-Process -FilePath $node -ArgumentList 'dist/server/main.js' `
        -WorkingDirectory $platformDir -RedirectStandardOutput $serverLog `
        -RedirectStandardError $serverErr -PassThru -WindowStyle Hidden
  $serverPid = $sp.Id
  $ready = $false
  for ($i = 0; $i -lt 40; $i++) {
    Start-Sleep -Milliseconds 600
    if (Test-Health $Port) { $ready = $true; break }
    if ($sp.HasExited) { break }
  }
  if (-not $ready) { throw "后端没起来，看 platform\.server.log 和 .server.err.log。" }
  Ok "后端已就绪（PID $serverPid）: http://127.0.0.1:$Port/couple/"
}
elseif (Test-Health $Port) {
  Ok "后端已在运行，端口 $Port 健康。"
}
else {
  Warn "跳过后端启动（-NoServer），后面隧道可能连不上。"
}

# ---------- 2. 隧道 ----------
if (-not (Test-Path $cf)) { throw "缺少 cloudflared：$cf。重新下载 cloudflared-windows-amd64.exe 放到该路径。" }

Info "启动 Cloudflare 隧道（$Protocol）"
Get-Process cloudflared -ErrorAction SilentlyContinue | Stop-Process -Force -ErrorAction SilentlyContinue
Start-Sleep -Milliseconds 500
Remove-Item $tunnelLog, $tunnelErr -Force -ErrorAction SilentlyContinue

$tp = Start-Process -FilePath $cf `
      -ArgumentList @('tunnel', '--url', "http://localhost:$Port", '--no-autoupdate', '--protocol', $Protocol) `
      -RedirectStandardOutput $tunnelLog -RedirectStandardError $tunnelErr `
      -PassThru -WindowStyle Hidden

$url = $null
$rateLimited = $false
for ($i = 0; $i -lt $WaitSeconds; $i++) {
  Start-Sleep -Seconds 1
  $txt = ''
  foreach ($f in @($tunnelLog, $tunnelErr)) {
    if (Test-Path $f) {
      try { $txt += (Get-Content $f -Raw -Encoding UTF8 -ErrorAction SilentlyContinue) } catch {}
    }
  }
  $m = [regex]::Match($txt, 'https://[a-z0-9-]+\.trycloudflare\.com')
  if ($m.Success) { $url = $m.Value; break }
  if ($txt -match 'status 429') { $rateLimited = $true }
  if ($tp.HasExited) { break }
}

if (-not $url) {
  if ($rateLimited) {
    throw "Cloudflare 对当前出口 IP 临时限流（429）。等 3-10 分钟重跑本脚本；想彻底避免就用命名隧道（见 docs\PUBLISH-PUBLIC.md 方案 B）。"
  }
  throw "隧道没拿到地址。看 platform\.tunnel.log 和 .tunnel.err.log。"
}
Ok "隧道已建立（PID $($tp.Id)）"

# ---------- 3. 可选：写回小程序 ----------
if ($SyncMiniProgram) {
  $cfg = Join-Path $repoRoot 'config\couple.js'
  if (Test-Path $cfg) {
    $utf8 = New-Object System.Text.UTF8Encoding($false)
    $content = [System.IO.File]::ReadAllText($cfg, $utf8)
    $next = $content -replace 'public:\s*"[^"]*"', ('public: "' + $url + '/couple/api"')
    $next = $next -replace 'const current = "[^"]*"', 'const current = "public"'
    if ($next -ne $content) {
      [System.IO.File]::WriteAllText($cfg, $next, $utf8)
      Ok "已写回 config\couple.js → public 指向本次公网地址（current = public）"
      Warn "回微信开发者工具编译一次，小程序才会用新地址。"
    }
  }
}

# ---------- 4. 汇总 ----------
Write-Host ""
Write-Host "  公网地址（手机 / 微信里直接打开）" -ForegroundColor Green
Write-Host "  $url/couple/"
Write-Host ""
Write-Host "  管理后台"
Write-Host "  $url/couple/admin/"
Write-Host ""
Write-Host "  接口自检"
Write-Host "  $url/couple/api/health"
Write-Host ""
Write-Host "  数据目录：$platformDir\.data    （仍在本机，没有上云）"
Write-Host "  隧道 PID：$($tp.Id)"
if ($serverPid) { Write-Host "  后端 PID：$serverPid" } else { Write-Host "  后端 PID：复用已运行实例" }
Write-Host ""
Write-Host "  关掉公网入口：Stop-Process -Id $($tp.Id) -Force" -ForegroundColor DarkGray
Write-Host "  电脑休眠 / 关机后需重跑本脚本；quick 隧道每次域名会变。" -ForegroundColor DarkGray
