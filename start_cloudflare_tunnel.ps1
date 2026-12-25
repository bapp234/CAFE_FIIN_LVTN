<#
.SYNOPSIS
    Khởi động hệ thống Cà Phê Fiin chạy Local SQL + Backend .NET 10 phát qua Cloudflare Quick Tunnel (0đ, HTTPS thật)
    và tự động đồng bộ biến BACKEND_API_URL lên GitHub Actions để deploy lại 2 trang Cloudflare Pages.

.DESCRIPTION
    Kiến trúc khi chạy script này (dùng để giải thích lúc bảo vệ):
      [Trình duyệt / Điện thoại / VNPay]
          | HTTPS (Cloudflare Pages: fiincoffee-admin.pages.dev & fiincoffee-storefront.pages.dev)
          v
      [Cloudflare Edge Tunnel: https://<random>.trycloudflare.com]
          | Mã hóa đầu cuối về máy chủ cục bộ (không cần mở port router)
          v
      [ASP.NET Core .NET 10 Backend: http://localhost:5107]
          | Dapper + Stored Procedures
          v
      [SQL Server Local: CoffeeShopDB]
#>
param(
    [int]$BackendPort = 5107,
    [string]$GithubRepo = "bapp234/CAFE_FIIN_LVTN",
    [string]$AdminOrigin = "https://fiincoffee-admin.pages.dev",
    [string]$StorefrontOrigin = "https://fiincoffee-storefront.pages.dev",
    [switch]$SkipGithubSync,
    [switch]$StayAlive
)

$ErrorActionPreference = "Stop"
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8

# 1. Tìm file thực thi cloudflared (kể cả khi vừa cài xong chưa nạp lại PATH)
$cfExe = (Get-Command cloudflared -ErrorAction SilentlyContinue).Source
if (-not $cfExe) {
    $candidates = @(
        "C:\Program Files (x86)\cloudflared\cloudflared.exe",
        "C:\Program Files\cloudflared\cloudflared.exe",
        "$env:LOCALAPPDATA\Microsoft\WinGet\Links\cloudflared.exe"
    )
    $cfExe = $candidates | Where-Object { Test-Path $_ } | Select-Object -First 1
}
if (-not $cfExe) {
    throw "Chưa tìm thấy cloudflared. Hãy cài bằng lệnh: winget install --id Cloudflare.cloudflared -e"
}

$scriptRoot = Split-Path -Parent $MyInvocation.MyCommand.Path
$apiProjDir = Join-Path $scriptRoot "backend\FiinCoffee.Api"
$logDir = Join-Path $scriptRoot ".tunnel-logs"
New-Item -ItemType Directory -Path $logDir -Force | Out-Null
$cfErrLog = Join-Path $logDir "cloudflared.log"
$apiOutLog = Join-Path $logDir "backend.out.log"
$apiErrLog = Join-Path $logDir "backend.err.log"

# Dọn tiến trình cloudflared/FiinCoffee.Api cũ (nếu đang chạy từ phiên trước) để tránh trùng cổng 5107
Get-Process -Name "cloudflared", "FiinCoffee.Api" -ErrorAction SilentlyContinue | Stop-Process -Force -ErrorAction SilentlyContinue
Start-Sleep -Milliseconds 500
Remove-Item $cfErrLog, $apiOutLog, $apiErrLog -ErrorAction SilentlyContinue

# 2. Mở Cloudflare Quick Tunnel trỏ về http://localhost:5107 trước để lấy URL HTTPS công khai
Write-Host "[1/4] Đang khởi tạo Cloudflare Tunnel (HTTPS công khai)..." -ForegroundColor Cyan
$cfProc = Start-Process -FilePath $cfExe `
    -ArgumentList @("tunnel", "--url", "http://localhost:$BackendPort", "--no-autoupdate") `
    -RedirectStandardError $cfErrLog `
    -PassThru -WindowStyle Hidden

$tunnelUrl = $null
for ($i = 0; $i -lt 30; $i++) {
    Start-Sleep -Seconds 1
    if (Test-Path $cfErrLog) {
        $content = Get-Content $cfErrLog -Raw -ErrorAction SilentlyContinue
        if ($content -match "https://[a-z0-9.-]+\.trycloudflare\.com") {
            $tunnelUrl = $Matches[0]
            break
        }
    }
}
if (-not $tunnelUrl) {
    throw "Không lấy được link trycloudflare.com sau 30 giây. Xem log tại: $cfErrLog"
}
Write-Host "      -> Tunnel HTTPS: $tunnelUrl" -ForegroundColor Green

# 3. Khởi động Backend .NET 10 với cấu hình Cross-Site Cookie + CORS chuẩn cho Cloudflare Pages + VNPay
#    - Auth__CrossSiteCookies=true: Bắt buộc bật SameSite=None; Secure vì Frontend (*.pages.dev)
#      và Backend (*.trycloudflare.com) khác domain.
#    - Cors__AllowedOriginsCsv: Cho phép trình duyệt/điện thoại gửi Cookie xác thực từ 2 trang Cloudflare Pages.
#    - VnPay__ReturnUrl / FrontendReturnUrl: Trỏ tự động về Tunnel & Storefront hiện tại.
Write-Host "[2/4] Đang khởi động Backend .NET 10 tại http://localhost:$BackendPort ..." -ForegroundColor Cyan
$env:ASPNETCORE_URLS = "http://0.0.0.0:$BackendPort"
$env:ASPNETCORE_ENVIRONMENT = "Development"
$env:Auth__CrossSiteCookies = "true"
$env:Cors__AllowedOriginsCsv = "http://localhost:4200,https://localhost:4200,http://127.0.0.1:4299,http://localhost:4299,$AdminOrigin,$StorefrontOrigin"
$env:EmailSettings__FrontendBaseUrl = $StorefrontOrigin
$env:EmailSettings__AdminBaseUrl = $AdminOrigin
$env:VnPay__ReturnUrl = "$tunnelUrl/api/v1/payments/vnpay-return"
$env:VnPay__FrontendReturnUrl = "$StorefrontOrigin/tai-khoan"

$apiDll = Join-Path $apiProjDir "bin\Debug\net10.0\FiinCoffee.Api.dll"
if (-not (Test-Path $apiDll)) {
    Write-Host "      -> Chưa có bản build Debug, đang chạy dotnet build..." -ForegroundColor Yellow
    dotnet build (Join-Path $apiProjDir "FiinCoffee.Api.csproj") --no-restore -v minimal
    if ($LASTEXITCODE -ne 0) { throw "dotnet build thất bại." }
}

$apiProc = Start-Process -FilePath "dotnet" `
    -ArgumentList @("exec", $apiDll) `
    -WorkingDirectory $apiProjDir `
    -RedirectStandardOutput $apiOutLog `
    -RedirectStandardError $apiErrLog `
    -PassThru -WindowStyle Hidden

# Chờ Backend sẵn sàng và kiểm tra endpoint /api/v1/health qua chính URL Tunnel công khai
$healthy = $false
for ($i = 0; $i -lt 20; $i++) {
    Start-Sleep -Seconds 1
    try {
        $resp = Invoke-RestMethod -Uri "http://localhost:$BackendPort/api/v1/health" -TimeoutSec 3
        if ($resp) { $healthy = $true; break }
    } catch { }
}
if (-not $healthy) {
    throw "Backend không phản hồi /api/v1/health sau 20 giây. Xem log tại: $apiErrLog"
}
Write-Host "      -> Backend Local + SQL Server đã sẵn sàng (PID=$($apiProc.Id), Tunnel PID=$($cfProc.Id))" -ForegroundColor Green

# 4. Tự động cập nhật biến BACKEND_API_URL trên GitHub Actions và kích hoạt deploy 2 trang Cloudflare Pages
if (-not $SkipGithubSync) {
    $ghExe = (Get-Command gh -ErrorAction SilentlyContinue).Source
    if ($ghExe) {
        Write-Host "[3/4] Đang cập nhật BACKEND_API_URL trên GitHub ($GithubRepo)..." -ForegroundColor Cyan
        & $ghExe variable set BACKEND_API_URL --body $tunnelUrl --repo $GithubRepo
        if ($LASTEXITCODE -ne 0) { throw "Không thể cập nhật biến BACKEND_API_URL trên GitHub." }

        Write-Host "[4/4] Đang kích hoạt CI/CD deploy lại Admin & Storefront lên Cloudflare Pages..." -ForegroundColor Cyan
        & $ghExe workflow run "deploy-admin-cloudflare.yml" --repo $GithubRepo
        & $ghExe workflow run "deploy-storefront-cloudflare.yml" --repo $GithubRepo
    } else {
        Write-Warning "Không tìm thấy GitHub CLI (gh). Hãy tự cập nhật BACKEND_API_URL = $tunnelUrl trên GitHub."
    }
}

Write-Host ""
Write-Host "========================================================================" -ForegroundColor Yellow
Write-Host " HE THONG CA PHE FIIN DA SAN SANG (CLOUDFLARE TUNNEL + LOCAL SQL)" -ForegroundColor Green
Write-Host " - Backend Public (Tunnel): $tunnelUrl"
Write-Host " - Admin Portal (Web/App) : $AdminOrigin"
Write-Host " - Customer Storefront    : $StorefrontOrigin"
Write-Host " - VNPay IPN URL          : $tunnelUrl/api/v1/payments/vnpay-ipn"
Write-Host " - VNPay Return URL       : $tunnelUrl/api/v1/payments/vnpay-return"
Write-Host " - POS Desktop (Local)    : http://localhost:$BackendPort"
Write-Host " - Logs                   : $logDir"
Write-Host "========================================================================" -ForegroundColor Yellow
Write-Host "Luu y: Khong tat may/sleep trong luc demo. Muon dung toan bo, chay:"
Write-Host "  Stop-Process -Name cloudflared, FiinCoffee.Api -Force"

if ($StayAlive) {
    Write-Host "Dang giu phien Tunnel + Backend song (nhan Ctrl+C de dung)..." -ForegroundColor Cyan
    try {
        while (-not $cfProc.HasExited -and -not $apiProc.HasExited) {
            Start-Sleep -Seconds 5
        }
    } finally {
        if (-not $cfProc.HasExited) { Stop-Process -Id $cfProc.Id -Force -ErrorAction SilentlyContinue }
        if (-not $apiProc.HasExited) { Stop-Process -Id $apiProc.Id -Force -ErrorAction SilentlyContinue }
    }
}
