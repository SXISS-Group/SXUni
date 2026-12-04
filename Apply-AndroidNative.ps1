param([string]$ProjectRoot = $PSScriptRoot)
$ErrorActionPreference = "Stop"
$Utf8NoBom = [System.Text.UTF8Encoding]::new($false)

$AndroidMain = Join-Path $ProjectRoot "src-tauri\gen\android\app\src\main"
if (-not (Test-Path $AndroidMain)) {
    Write-Host "[AndroidNative] Папка gen\android ещё не создана — применится при запуске Build-Android.ps1." -ForegroundColor Yellow
    exit 0
}

$MainActFile = Get-ChildItem -Path "$AndroidMain\java" -Filter "MainActivity.kt" -Recurse | Select-Object -First 1
if (-not $MainActFile) {
    Write-Error "[AndroidNative] Не найден MainActivity.kt в $AndroidMain\java"
    exit 1
}

$OrigKt = [System.IO.File]::ReadAllText($MainActFile.FullName, $Utf8NoBom)
$PkgLine = ($OrigKt -split "`n" | Where-Object { $_.Trim().StartsWith("package ") } | Select-Object -First 1)
$PkgName = if ($PkgLine) { $PkgLine.Trim().Substring(8).Trim() } else { "com.sxgroup.sxuni" }
$TargetJavaDir = $MainActFile.Directory.FullName

# 1. Копируем все Kotlin-файлы с подстановкой реального имени пакета
$KtFiles = Get-ChildItem -Path (Join-Path $ProjectRoot "android_native\kotlin") -Filter "*.kt"
foreach ($kf in $KtFiles) {
    $code = [System.IO.File]::ReadAllText($kf.FullName, $Utf8NoBom).Replace("__PKG__", $PkgName)
    [System.IO.File]::WriteAllText((Join-Path $TargetJavaDir $kf.Name), $code, $Utf8NoBom)
}

# 2. Копируем все XML-ресурсы (drawable, layout, xml, values)
foreach ($sub in @("drawable", "layout", "xml", "values")) {
    $srcDir = Join-Path $ProjectRoot "android_native\res\$sub"
    $dstDir = Join-Path $AndroidMain "res\$sub"
    New-Item -ItemType Directory -Force -Path $dstDir | Out-Null
    Get-ChildItem -Path $srcDir -Filter "*.xml" | ForEach-Object {
        Copy-Item $_.FullName (Join-Path $dstDir $_.Name) -Force
    }
}

# 3. Идемпотентно патчим AndroidManifest.xml (права + ресиверы уведомлений и 3 виджетов)
$ManifestPath = Join-Path $AndroidMain "AndroidManifest.xml"
$Manifest = [System.IO.File]::ReadAllText($ManifestPath, $Utf8NoBom)

$Perms = @(
    "android.permission.INTERNET",
    "android.permission.REQUEST_INSTALL_PACKAGES",
    "android.permission.ACCESS_NETWORK_STATE",
    "android.permission.ACCESS_WIFI_STATE",
    "android.permission.CHANGE_WIFI_MULTICAST_STATE",
    "android.permission.VIBRATE",
    "android.permission.POST_NOTIFICATIONS",
    "android.permission.SCHEDULE_EXACT_ALARM",
    "android.permission.RECEIVE_BOOT_COMPLETED",
    "android.permission.READ_CALENDAR",
    "android.permission.POST_PROMOTED_NOTIFICATIONS"
)

foreach ($perm in $Perms) {
    if (-not $Manifest.Contains($perm)) {
        $Manifest = $Manifest.Replace(
            "<application",
            "    <uses-permission android:name=`"$perm`" />`n    <application"
        )
    }
}

if (-not $Manifest.Contains("usesCleartextTraffic")) {
    $Manifest = $Manifest.Replace("<application", "<application`n        android:usesCleartextTraffic=`"true`"")
}
if (-not $Manifest.Contains("hardwareAccelerated")) {
    $Manifest = $Manifest.Replace("<application", "<application`n        android:hardwareAccelerated=`"true`"")
}

# Убираем старый блок ресиверов SXUni v3, если уже вставлялся
$Manifest = [regex]::Replace($Manifest, "(?s)\s*<!-- SXUNI_V3_NATIVE_START -->.*?<!-- SXUNI_V3_NATIVE_END -->", "")

$ReceiversBlock = @"
        <!-- SXUNI_V3_NATIVE_START -->
        <service
            android:name=".ScheduleRefreshJob"
            android:permission="android.permission.BIND_JOB_SERVICE"
            android:exported="true" />

        <receiver
            android:name=".LessonAlarmReceiver"
            android:exported="false" />

        <receiver
            android:name=".BootReceiver"
            android:exported="true">
            <intent-filter>
                <action android:name="android.intent.action.BOOT_COMPLETED" />
                <action android:name="android.intent.action.TIME_SET" />
                <action android:name="android.intent.action.TIMEZONE_CHANGED" />
            </intent-filter>
        </receiver>

        <receiver
            android:name=".NextLessonWidgetProvider"
            android:label="@string/widget_next_lesson_label"
            android:exported="true">
            <intent-filter>
                <action android:name="android.appwidget.action.APPWIDGET_UPDATE" />
            </intent-filter>
            <meta-data
                android:name="android.appwidget.provider"
                android:resource="@xml/widget_next_lesson_info" />
        </receiver>

        <receiver
            android:name=".AkriyaSummaryWidgetProvider"
            android:label="@string/widget_akriya_label"
            android:exported="true">
            <intent-filter>
                <action android:name="android.appwidget.action.APPWIDGET_UPDATE" />
            </intent-filter>
            <meta-data
                android:name="android.appwidget.provider"
                android:resource="@xml/widget_akriya_summary_info" />
        </receiver>

        <receiver
            android:name=".DayTimerWidgetProvider"
            android:label="@string/widget_day_timer_label"
            android:exported="true">
            <intent-filter>
                <action android:name="android.appwidget.action.APPWIDGET_UPDATE" />
            </intent-filter>
            <meta-data
                android:name="android.appwidget.provider"
                android:resource="@xml/widget_day_timer_info" />
        </receiver>
        <!-- SXUNI_V3_NATIVE_END -->
"@

$Manifest = $Manifest.Replace("</application>", "$ReceiversBlock`n    </application>")
[System.IO.File]::WriteAllText($ManifestPath, $Manifest, $Utf8NoBom)

Write-Host "[AndroidNative] Kotlin-модули, будильники, вибро и 3 виджета применены (пакет: $PkgName)!" -ForegroundColor Green
