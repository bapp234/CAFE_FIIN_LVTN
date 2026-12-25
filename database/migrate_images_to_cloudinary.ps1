<#
.SYNOPSIS
    Di trú toàn bộ ảnh từ wwwroot/assets/images/ lên Cloudinary CDN (idempotent) và cập nhật URL trong CoffeeShopDB.
    Đọc khóa tự động từ dotnet user-secrets của FiinCoffee.Api (không lưu secret trong Git).
#>
param(
    [string]$CloudName = "",
    [string]$ApiKey = "",
    [string]$ApiSecret = "",
    [string]$RootFolder = "fiin",
    [string]$SqlServer = "localhost",
    [string]$Database = "CoffeeShopDB"
)

$ErrorActionPreference = "Stop"
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8

$scriptRoot = Split-Path -Parent $MyInvocation.MyCommand.Path
$srcRoot = Split-Path -Parent $scriptRoot
$apiProjDir = Join-Path $srcRoot "backend\FiinCoffee.Api"
$wwwrootImages = Join-Path $apiProjDir "wwwroot\assets\images"

# 1. Đọc khóa từ dotnet user-secrets nếu không truyền tham số
if (-not $CloudName -or -not $ApiKey -or -not $ApiSecret) {
    $secretsRaw = dotnet user-secrets list --project (Join-Path $apiProjDir "FiinCoffee.Api.csproj") 2>$null
    foreach ($line in $secretsRaw) {
        if ($line -match '^Storage:Cloudinary:CloudName\s*=\s*(.+)$' -and -not $CloudName) { $CloudName = $Matches[1].Trim() }
        if ($line -match '^Storage:Cloudinary:ApiKey\s*=\s*(.+)$' -and -not $ApiKey) { $ApiKey = $Matches[1].Trim() }
        if ($line -match '^Storage:Cloudinary:ApiSecret\s*=\s*(.+)$' -and -not $ApiSecret) { $ApiSecret = $Matches[1].Trim() }
    }
}

if (-not $CloudName -or -not $ApiKey -or -not $ApiSecret) {
    throw "Thiếu Storage:Cloudinary (CloudName, ApiKey, ApiSecret). Hãy nạp bằng dotnet user-secrets trước."
}

if (-not (Test-Path $wwwrootImages)) {
    throw "Không tìm thấy thư mục ảnh nguồn: $wwwrootImages"
}

function Get-CloudinarySignature {
    param([hashtable]$Params, [string]$Secret)
    $sortedKeys = $Params.Keys | Sort-Object
    $pairs = foreach ($k in $sortedKeys) { "$k=$($Params[$k])" }
    $payload = ($pairs -join "&") + $Secret
    $sha1 = [System.Security.Cryptography.SHA1]::Create()
    $bytes = $sha1.ComputeHash([System.Text.Encoding]::UTF8.GetBytes($payload))
    return ([BitConverter]::ToString($bytes) -replace '-', '').ToLowerInvariant()
}

$files = Get-ChildItem -Path $wwwrootImages -Recurse -File | Where-Object {
    $_.Extension -in @('.png', '.jpg', '.jpeg', '.webp', '.gif')
} | Sort-Object FullName

Write-Host "Tìm thấy $($files.Count) ảnh trong wwwroot/assets/images. Bắt đầu upload lên Cloudinary ($CloudName)..." -ForegroundColor Cyan

$urlMap = @{}
$idx = 0
foreach ($f in $files) {
    $idx++
    $relSub = $f.FullName.Substring($wwwrootImages.Length + 1).Replace('\', '/')
    $oldUrl = "/assets/images/$relSub"
    $stem = [System.IO.Path]::ChangeExtension($relSub, $null).TrimEnd('.')
    $subFolder = ($relSub -split '/')[0].ToLowerInvariant()
    $assetFolder = "$RootFolder/$subFolder"
    $publicId = "$RootFolder/$stem"
    $timestamp = [DateTimeOffset]::UtcNow.ToUnixTimeSeconds().ToString()

    $sig = Get-CloudinarySignature -Params @{
        asset_folder = $assetFolder
        overwrite = "true"
        public_id = $publicId
        timestamp = $timestamp
    } -Secret $ApiSecret

    $endpoint = "https://api.cloudinary.com/v1_1/$CloudName/image/upload"
    $jsonText = & curl.exe -sS -X POST $endpoint `
        -F "file=@$($f.FullName)" `
        -F "api_key=$ApiKey" `
        -F "timestamp=$timestamp" `
        -F "asset_folder=$assetFolder" `
        -F "public_id=$publicId" `
        -F "overwrite=true" `
        -F "signature=$sig"

    if ($LASTEXITCODE -ne 0) {
        throw "Lỗi curl khi upload $oldUrl"
    }

    $parsed = $jsonText | ConvertFrom-Json
    if (-not $parsed.secure_url) {
        throw "Upload $oldUrl thất bại: $jsonText"
    }

    $optimizedUrl = $parsed.secure_url -replace '/image/upload/', '/image/upload/f_auto,q_auto/'
    $urlMap[$oldUrl] = $optimizedUrl
    Write-Host "  [$idx/$($files.Count)] $oldUrl -> OK" -ForegroundColor Green
}

# 2. Sinh câu lệnh SQL cập nhật toàn bộ bảng chứa ImageUrl trong 1 transaction
$sqlLines = New-Object System.Collections.Generic.List[string]
$sqlLines.Add("SET NOCOUNT ON;")
$sqlLines.Add("SET XACT_ABORT ON;")
$sqlLines.Add("SET ANSI_NULLS ON;")
$sqlLines.Add("SET QUOTED_IDENTIFIER ON;")
$sqlLines.Add("BEGIN TRAN;")

foreach ($kv in $urlMap.GetEnumerator()) {
    $oldEsc = $kv.Key.Replace("'", "''")
    $newEsc = $kv.Value.Replace("'", "''")
    $sqlLines.Add("UPDATE dbo.Products SET ImageUrl = N'$newEsc' WHERE ImageUrl = N'$oldEsc';")
    $sqlLines.Add("UPDATE dbo.CmsBanners SET ImageUrl = N'$newEsc' WHERE ImageUrl = N'$oldEsc';")
    $sqlLines.Add("UPDATE dbo.CmsBanners SET MobileImageUrl = N'$newEsc' WHERE MobileImageUrl = N'$oldEsc';")
    $sqlLines.Add("UPDATE dbo.CmsArticles SET ThumbnailUrl = N'$newEsc' WHERE ThumbnailUrl = N'$oldEsc';")
    $sqlLines.Add("UPDATE dbo.CmsPlacements SET ImageUrl = N'$newEsc' WHERE ImageUrl = N'$oldEsc';")
}

$sqlLines.Add("COMMIT TRAN;")
$sqlLines.Add("SELECT 'Products_Cloudinary' AS Metric, COUNT(*) AS Cnt FROM dbo.Products WHERE ImageUrl LIKE 'https://res.cloudinary.com/%'")
$sqlLines.Add("UNION ALL SELECT 'Banners_Cloudinary', COUNT(*) FROM dbo.CmsBanners WHERE ImageUrl LIKE 'https://res.cloudinary.com/%'")
$sqlLines.Add("UNION ALL SELECT 'Articles_Cloudinary', COUNT(*) FROM dbo.CmsArticles WHERE ThumbnailUrl LIKE 'https://res.cloudinary.com/%';")

$tmpSql = Join-Path $env:TEMP "fiin_migrate_cloudinary.sql"
[System.IO.File]::WriteAllText($tmpSql, ($sqlLines -join "`r`n"), [System.Text.UTF8Encoding]::new($false))

Write-Host "Đang cập nhật URL mới vào SQL Server ($SqlServer / $Database)..." -ForegroundColor Cyan
sqlcmd -S $SqlServer -d $Database -E -C -I -f 65001 -b -i $tmpSql
$sqlExit = $LASTEXITCODE
Remove-Item $tmpSql -ErrorAction SilentlyContinue
if ($sqlExit -ne 0) {
    throw "Cập nhật SQL thất bại (exit=$sqlExit)."
}

Write-Host "HOÀN TẤT DI TRÚ $($urlMap.Count) ẢNH LÊN CLOUDINARY CDN!" -ForegroundColor Yellow
