param([string]$ProjectRoot = $PSScriptRoot)
Add-Type -AssemblyName System.Drawing

$IconsDir = Join-Path $ProjectRoot "src-tauri\icons"
New-Item -ItemType Directory -Force -Path $IconsDir | Out-Null

# Обновляем иконки из custom_media если скрипт есть
$CustomMediaScript = Join-Path $ProjectRoot "Update-CustomMedia.ps1"
if (Test-Path $CustomMediaScript) {
    & $CustomMediaScript -ProjectRoot $ProjectRoot
}

# Генерируем HD icon.ico (256x256 PNG внутри ICO для чёткого вида на рабочем столе и в установщике)
$Src256 = Join-Path $IconsDir "128x128@2x.png"
if (Test-Path $Src256) {
    $pngBytes = [System.IO.File]::ReadAllBytes($Src256)
    $ms = New-Object System.IO.MemoryStream
    $bw = New-Object System.IO.BinaryWriter($ms)
    $bw.Write([UInt16]0); $bw.Write([UInt16]1); $bw.Write([UInt16]1)
    $bw.Write([byte]0); $bw.Write([byte]0); $bw.Write([byte]0); $bw.Write([byte]0) # 0 = 256px в спецификации ICO
    $bw.Write([UInt16]1); $bw.Write([UInt16]32)
    $bw.Write([UInt32]$pngBytes.Length); $bw.Write([UInt32]22)
    $bw.Write($pngBytes); $bw.Flush()
    [System.IO.File]::WriteAllBytes((Join-Path $IconsDir "icon.ico"), $ms.ToArray())
    $bw.Close()
}

# 1) Боковой баннер установщика (164 x 314 BMP) — Lavender Liquid Glass
$w = 164; $h = 314
$bmp = New-Object System.Drawing.Bitmap($w, $h, [System.Drawing.Imaging.PixelFormat]::Format24bppRgb)
$g = [System.Drawing.Graphics]::FromImage($bmp)
$g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::AntiAlias
$g.TextRenderingHint = [System.Drawing.Text.TextRenderingHint]::ClearTypeGridFit

$bgRect = New-Object System.Drawing.Rectangle(0, 0, $w, $h)
$bgBrush = New-Object System.Drawing.Drawing2D.LinearGradientBrush(
    $bgRect,
    [System.Drawing.Color]::FromArgb(255, 16, 12, 32),
    [System.Drawing.Color]::FromArgb(255, 9, 8, 15),
    75.0
)
$g.FillRectangle($bgBrush, $bgRect)

# Мягкое лавандовое свечение (сферы)
$orb1 = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(55, 184, 146, 255))
$orb2 = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(35, 139, 92, 246))
$g.FillEllipse($orb1, -35, -30, 170, 170)
$g.FillEllipse($orb2, 40, 175, 160, 160)

# Стеклянная карточка внутри сайдбара
$glassRect = New-Object System.Drawing.Rectangle(14, 24, 136, 155)
$glassBrush = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(42, 196, 181, 253))
$glassPen = New-Object System.Drawing.Pen([System.Drawing.Color]::FromArgb(130, 184, 146, 255), 1.5)
$g.FillRectangle($glassBrush, $glassRect)
$g.DrawRectangle($glassPen, $glassRect)

# Иконка приложения внутри стеклянной карточки (если есть 128x128.png)
$IconPng = Join-Path $IconsDir "128x128.png"
if (Test-Path $IconPng) {
    $ic = [System.Drawing.Image]::FromFile($IconPng)
    $g.DrawImage($ic, 50, 42, 64, 64)
    $ic.Dispose()
}

$sfCenter = New-Object System.Drawing.StringFormat
$sfCenter.Alignment = [System.Drawing.StringAlignment]::Center

$fontTitle = New-Object System.Drawing.Font("Segoe UI", 18, [System.Drawing.FontStyle]::Bold)
$fontSub = New-Object System.Drawing.Font("Segoe UI", 8.5, [System.Drawing.FontStyle]::Bold)
$fontDesc = New-Object System.Drawing.Font("Segoe UI", 8, [System.Drawing.FontStyle]::Regular)

$brushWhite = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(255, 245, 243, 255))
$brushLav = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(255, 184, 146, 255))
$brushMuted = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(255, 167, 158, 199))

$g.DrawString("SXUni", $fontTitle, $brushWhite, (New-Object System.Drawing.RectangleF(0, 115, $w, 34)), $sfCenter)
$g.DrawString("SX-GROUP", $fontSub, $brushLav, (New-Object System.Drawing.RectangleF(0, 148, $w, 20)), $sfCenter)

$g.DrawString("Быстрое оффлайн`nрасписание вузов`nи колледжей России", $fontDesc, $brushMuted, ([System.Drawing.RectangleF]::new(12, 200, ($w - 24), 65)), $sfCenter)

$accentLine = New-Object System.Drawing.Pen([System.Drawing.Color]::FromArgb(180, 184, 146, 255), 2)
$g.DrawLine($accentLine, 42, 272, 122, 272)
$version = (Get-Content -Raw (Join-Path $ProjectRoot "package.json") | ConvertFrom-Json).version
$g.DrawString("v$version", $fontDesc, $brushLav, (New-Object System.Drawing.RectangleF(0, 282, $w, 20)), $sfCenter)

$bmp.Save((Join-Path $IconsDir "installer-sidebar.bmp"), [System.Drawing.Imaging.ImageFormat]::Bmp)
$g.Dispose(); $bmp.Dispose()

# 2) Верхний баннер установщика (150 x 57 BMP)
$hw = 150; $hh = 57
$hbmp = New-Object System.Drawing.Bitmap($hw, $hh, [System.Drawing.Imaging.PixelFormat]::Format24bppRgb)
$hg = [System.Drawing.Graphics]::FromImage($hbmp)
$hg.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::AntiAlias
$hg.TextRenderingHint = [System.Drawing.Text.TextRenderingHint]::ClearTypeGridFit

$hRect = New-Object System.Drawing.Rectangle(0, 0, $hw, $hh)
$hBg = New-Object System.Drawing.Drawing2D.LinearGradientBrush(
    $hRect,
    [System.Drawing.Color]::FromArgb(255, 15, 12, 28),
    [System.Drawing.Color]::FromArgb(255, 36, 24, 66),
    0.0
)
$hg.FillRectangle($hBg, $hRect)
$hFont1 = New-Object System.Drawing.Font("Segoe UI", 13, [System.Drawing.FontStyle]::Bold)
$hFont2 = New-Object System.Drawing.Font("Segoe UI", 7.5, [System.Drawing.FontStyle]::Bold)
$hg.DrawString("SXUni", $hFont1, $brushWhite, 16, 10)
$hg.DrawString("SX-GROUP", $hFont2, $brushLav, 18, 34)

if (Test-Path $IconPng) {
    $ic2 = [System.Drawing.Image]::FromFile($IconPng)
    $hg.DrawImage($ic2, 102, 10, 36, 36)
    $ic2.Dispose()
}

$hbmp.Save((Join-Path $IconsDir "installer-header.bmp"), [System.Drawing.Imaging.ImageFormat]::Bmp)
$hg.Dispose(); $hbmp.Dispose()

Write-Host "[InstallerAssets] Сгенерированы лавандовые баннеры NSIS и HD icon.ico!" -ForegroundColor Green
