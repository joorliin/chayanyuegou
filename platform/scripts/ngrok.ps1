<#
  茶颜悦狗 · ngrok 固定域名一键配置
  ------------------------------------------------------------------
  免费版 ngrok 可以绑定 1 个 Static Domain（固定不变），比 quick tunnel 稳。

  用法：
    powershell -NoProfile -ExecutionPolicy Bypass -File ngrok.ps1 -Token <你的authtoken>
    powershell -NoProfile -ExecutionPolicy Bypass -File ngrok.ps1 -Token <token> -Domain chayan-yuegou.ngrok-free.app

  拿 token：https://dashboard.ngrok.com/get-started/your-authtoken
  拿固定域名：https://dashboard.ngrok.com/domains → New Domain（免费 1 个）
#>
[CmdletBinding()]
param(
  [Parameter(Mandatory = $true)][string]$Token,
  [string]$Domain = '',
  [int]$Port = 3100,
  [switch]$NoSync
)

$ErrorActionPreference = 'Stop'
try { [Console]::OutputEncoding = [System.Text.Encoding]::UTF8 } catch {}

$scriptDir   = $PSScriptRoot
$platformDir = Split-Path -Parent $scriptDir
$repoRoot    = Split-Path -Parent $platformDir
$ngrok       = Join-Path $platformDir 'bin\ngrok.exe'
$log         = Join-Path $platformDir '.ngrok.log'
$errLog      = Join-Path $platformDir '.ngrok.err.log'

function Info($m) { Write-Host "== $m" -ForegroundColor Cyan }
function Ok($m)   { Write-Host "   $m" -ForegroundColor Green }
function Warn($m) { Write-Host "   $m" -ForegroundColor Yellow }

if (-not (Test-Path $ngrok)) { throw "缺少 ngrok.exe：$ngrok" }

function Test-Health([int]$p) {
  try {
    $r = Invoke-WebRequest -Uri "http://127.0.0.1:$p/couple/api/health" -UseBasicParsing -TimeoutSec 4
    return ($r.StatusCode -eq 200)
  } catch { return $false }
}
if (-not (Test-Health $Port)) { Warn "后端没在跑，ngrok 会把 502 透出去。先执行 tunnel.ps1。" }

Info "写入 authtoken"
& $ngrok config add-authtoken $Token | Out-Null
Ok "authtoken 已保存"

Info "启动 ngrok"
Get-Process ngrok -ErrorAction SilentlyContinue | Stop-Process -Force -ErrorAction SilentlyContinue
Start-Sleep -Milliseconds 400
Remove-Item $log, $errLog -Force -ErrorAction SilentlyContinue

$ngArgs = @('http', "$Port", '--log=stdout', '--log-format=logfmt')
if ($Domain) { $ngArgs += @('--url', $Domain) }
$p = Start-Process -FilePath $ngrok -ArgumentList $ngArgs `
      -RedirectStandardOutput $log -RedirectStandardError $errLog -PassThru -WindowStyle Hidden

$url = $null
for ($i = 0; $i -lt 40; $i++) {
  Start-Sleep -Milliseconds 700
  try {
    $api = Invoke-WebRequest -Uri 'http://127.0.0.1:4040/api/tunnels' -UseBasicParsing -TimeoutSec 3
    $j = $api.Content | ConvertFrom-Json
    $t = @($j.tunnels) | Where-Object { $_.public_url -like 'https://*' } | Select-Object -First 1
    if ($t) { $url = $t.public_url; break }
  } catch {}
  if ($p.HasExited) { break }
}

if (-not $url) {
  Warn "没拿到公网地址，看日志：$log / $errLog"
  if (Test-Path $errLog) { Get-Content $errLog -Tail 15 }
  throw "ngrok 启动失败。常见原因：token 无效、免费静态域名已被占用、或同时开了多个 ngrok 会话。"
}
Ok "公网地址：$url"

if (-not $NoSync) {
  $cfg = Join-Path $repoRoot 'config\couple.js'
  if (Test-Path $cfg) {
    $utf8 = New-Object System.Text.UTF8Encoding($false)
    $content = [System.IO.File]::ReadAllText($cfg, $utf8)
    $next = $content -replace 'public:\s*"[^"]*"', ('public: "' + $url + '/couple/api"')
    $next = $next -replace 'const current = "[^"]*"', 'const current = "public"'
    if ($next -ne $content) {
      [System.IO.File]::WriteAllText($cfg, $next, $utf8)
      Ok "已写回 config\couple.js → $url/couple/api"
    }
  }
}

Write-Host ""
Write-Host "  入口（手机 / 微信里打开）" -ForegroundColor Green
Write-Host "  $url/couple/"
Write-Host "  后台：$url/couple/admin/"
Write-Host ""
Write-Host "  ngrok PID：$($p.Id)    本地控制台：http://127.0.0.1:4040"
Write-Host "  小程序已加 ngrok-skip-browser-warning 头，可直接过浏览器提示页。" -ForegroundColor DarkGray
