param([string]$ProjectRoot = $PSScriptRoot)
Add-Type -AssemblyName System.Drawing

$MediaDir = Join-Path $ProjectRoot "custom_media"
$IconsDir = Join-Path $ProjectRoot "src-tauri\icons"
$PublicDir = Join-Path $ProjectRoot "public"
$AndroidRes = Join-Path $ProjectRoot "src-tauri\gen\android\app\src\main\res"
$Utf8NoBom = [System.Text.UTF8Encoding]::new($false)

New-Item -ItemType Directory -Force -Path $MediaDir | Out-Null
New-Item -ItemType Directory -Force -Path $IconsDir | Out-Null
New-Item -ItemType Directory -Force -Path $PublicDir | Out-Null

function Get-EdgeColorHex([string]$SourcePath) {
    $img = [System.Drawing.Bitmap]::FromFile($SourcePath)
    try {
        $w = $img.Width
        $h = $img.Height
        $pts = @(
            @(2, 2),
            @([Math]::Max(0, $w - 3), 2),
            @(2, [Math]::Max(0, $h - 3)),
            @([Math]::Max(0, $w - 3), [Math]::Max(0, $h - 3))
        )
        $rSum = 0; $gSum = 0; $bSum = 0; $cnt = 0
        foreach ($p in $pts) {
            $c = $img.GetPixel($p[0], $p[1])
            if ($c.A -gt 200) {
                $rSum += $c.R; $gSum += $c.G; $bSum += $c.B; $cnt++
            }
        }
        if ($cnt -eq 0) { return "#09080F" }
        $r = [int]($rSum / $cnt)
        $g = [int]($gSum / $cnt)
        $b = [int]($bSum / $cnt)
        return ("#{0:X2}{1:X2}{2:X2}" -f $r, $g, $b)
    } finally {
        $img.Dispose()
    }
}

function Save-ResizedSquarePng([string]$SourcePath, [string]$DestPath, [int]$Size, [double]$PaddingRatio = 0.0, [string]$BgHex = "") {
    $src = [System.Drawing.Image]::FromFile($SourcePath)
    $bmp = New-Object System.Drawing.Bitmap($Size, $Size)
    $g = [System.Drawing.Graphics]::FromImage($bmp)
    $g.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
    $g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::AntiAlias
    $g.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::HighQuality

    if ($BgHex -ne "") {
        $g.Clear([System.Drawing.ColorTranslator]::FromHtml($BgHex))
    } else {
        $g.Clear([System.Drawing.Color]::Transparent)
    }

    $minSide = [Math]::Min($src.Width, $src.Height)
    $srcX = [int](($src.Width - $minSide) / 2)
    $srcY = [int](($src.Height - $minSide) / 2)
    $pad = [int]($Size * $PaddingRatio)
    $innerSize = $Size - ($pad * 2)

    $destRect = [System.Drawing.Rectangle]::new($pad, $pad, $innerSize, $innerSize)
    $srcRect = [System.Drawing.Rectangle]::new($srcX, $srcY, $minSide, $minSide)

    $g.DrawImage($src, $destRect, $srcRect, [System.Drawing.GraphicsUnit]::Pixel)
    $bmp.Save($DestPath, [System.Drawing.Imaging.ImageFormat]::Png)
    $g.Dispose(); $bmp.Dispose(); $src.Dispose()
}

function Save-RoundPng([string]$SourcePath, [string]$DestPath, [int]$Size) {
    $src = [System.Drawing.Image]::FromFile($SourcePath)
    $bmp = New-Object System.Drawing.Bitmap($Size, $Size)
    $g = [System.Drawing.Graphics]::FromImage($bmp)
    $g.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
    $g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::AntiAlias
    $g.Clear([System.Drawing.Color]::Transparent)

    $path = New-Object System.Drawing.Drawing2D.GraphicsPath
    $path.AddEllipse(0, 0, $Size, $Size)
    $g.SetClip($path)

    $minSide = [Math]::Min($src.Width, $src.Height)
    $srcX = [int](($src.Width - $minSide) / 2)
    $srcY = [int](($src.Height - $minSide) / 2)
    $destRect = [System.Drawing.Rectangle]::new(0, 0, $Size, $Size)
    $srcRect = [System.Drawing.Rectangle]::new($srcX, $srcY, $minSide, $minSide)
    $g.DrawImage($src, $destRect, $srcRect, [System.Drawing.GraphicsUnit]::Pixel)

    $bmp.Save($DestPath, [System.Drawing.Imaging.ImageFormat]::Png)
    $path.Dispose(); $g.Dispose(); $bmp.Dispose(); $src.Dispose()
}

$IconCustom = Join-Path $MediaDir "icon.png"
$AkriyaCustom = Join-Path $MediaDir "akriya.png"

if (-not (Test-Path $IconCustom)) {
    Write-Error "Не найден файл $IconCustom — положи туда свою PNG-иконку."
    exit 1
}

# Иконки Desktop / Web
Save-ResizedSquarePng $IconCustom "$IconsDir\32x32.png" 32 0.0
Save-ResizedSquarePng $IconCustom "$IconsDir\128x128.png" 128 0.0
Save-ResizedSquarePng $IconCustom "$IconsDir\128x128@2x.png" 256 0.0
Save-ResizedSquarePng $IconCustom "$IconsDir\icon.png" 512 0.0
Save-ResizedSquarePng $IconCustom "$PublicDir\app-icon.png" 128 0.0
if (Test-Path $AkriyaCustom) {
    Save-ResizedSquarePng $AkriyaCustom "$PublicDir\akriya-avatar.png" 256 0.0
}

# HD icon.ico (256px)
$pngBytes = [System.IO.File]::ReadAllBytes("$IconsDir\128x128@2x.png")
$ms = New-Object System.IO.MemoryStream
$bw = New-Object System.IO.BinaryWriter($ms)
$bw.Write([UInt16]0); $bw.Write([UInt16]1); $bw.Write([UInt16]1)
$bw.Write([byte]0); $bw.Write([byte]0); $bw.Write([byte]0); $bw.Write([byte]0)
$bw.Write([UInt16]1); $bw.Write([UInt16]32)
$bw.Write([UInt32]$pngBytes.Length); $bw.Write([UInt32]22)
$bw.Write($pngBytes); $bw.Flush()
[System.IO.File]::WriteAllBytes("$IconsDir\icon.ico", $ms.ToArray())
$bw.Close()

# Android mipmap + адаптивная иконка без рамок
if (Test-Path $AndroidRes) {
    $EdgeHex = Get-EdgeColorHex $IconCustom

    $Densities = @(
        @{ dir = "mipmap-mdpi";    icon = 48;  fg = 108 },
        @{ dir = "mipmap-hdpi";    icon = 72;  fg = 162 },
        @{ dir = "mipmap-xhdpi";   icon = 96;  fg = 216 },
        @{ dir = "mipmap-xxhdpi";  icon = 144; fg = 324 },
        @{ dir = "mipmap-xxxhdpi"; icon = 192; fg = 432 }
    )

    foreach ($d in $Densities) {
        $dirPath = Join-Path $AndroidRes $d.dir
        New-Item -ItemType Directory -Force -Path $dirPath | Out-Null
        Save-ResizedSquarePng $IconCustom (Join-Path $dirPath "ic_launcher.png") $d.icon 0.0
        Save-RoundPng $IconCustom (Join-Path $dirPath "ic_launcher_round.png") $d.icon
        # 0.08 — картинка занимает 84% холста (91dp из 108dp), полностью закрывая круглую маску 72dp без рамок
        Save-ResizedSquarePng $IconCustom (Join-Path $dirPath "ic_launcher_foreground.png") $d.fg 0.08 $EdgeHex
    }

    $ValuesDir = Join-Path $AndroidRes "values"
    New-Item -ItemType Directory -Force -Path $ValuesDir | Out-Null
    $BgXml = "<?xml version=`"1.0`" encoding=`"utf-8`"?><resources><color name=`"ic_launcher_background`">$EdgeHex</color></resources>"
    [System.IO.File]::WriteAllText((Join-Path $ValuesDir "ic_launcher_background.xml"), $BgXml, $Utf8NoBom)

    $AnyDpiDir = Join-Path $AndroidRes "mipmap-anydpi-v26"
    New-Item -ItemType Directory -Force -Path $AnyDpiDir | Out-Null
    $AdaptiveXml = @"
<?xml version="1.0" encoding="utf-8"?>
<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">
    <background android:drawable="@color/ic_launcher_background" />
    <foreground android:drawable="@mipmap/ic_launcher_foreground" />
</adaptive-icon>
"@
    [System.IO.File]::WriteAllText((Join-Path $AnyDpiDir "ic_launcher.xml"), $AdaptiveXml, $Utf8NoBom)
    [System.IO.File]::WriteAllText((Join-Path $AnyDpiDir "ic_launcher_round.xml"), $AdaptiveXml, $Utf8NoBom)

    Write-Host "[CustomMedia] Android-иконка обновлена без рамок (фон под края: $EdgeHex)!" -ForegroundColor Green
} else {
    Write-Host "[CustomMedia] Иконка ПК обновлена." -ForegroundColor Green
}