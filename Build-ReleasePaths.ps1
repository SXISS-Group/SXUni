# Dot-source before a release build. Normalize source paths in Cargo release output.
$crateCache = if ($env:CARGO_HOME) { $env:CARGO_HOME } else { Join-Path $env:USERPROFILE '.cargo' }
$rustupRoot = if ($env:RUSTUP_HOME) { $env:RUSTUP_HOME } else { Join-Path $env:USERPROFILE '.rustup' }
$remaps = [ordered]@{}
$remaps[$env:USERPROFILE] = '/build/profile'
$remaps[$crateCache] = '/build/cargo'
$remaps[$rustupRoot] = '/build/rustup'
$remaps[$PSScriptRoot] = '/build/sxuni'
if ($env:CARGO_TARGET_DIR) {
    $remaps[[IO.Path]::GetFullPath($env:CARGO_TARGET_DIR)] = '/build/target'
}

$separator = [string][char]31
[string[]]$rustFlags = if ($env:CARGO_ENCODED_RUSTFLAGS) {
    @($env:CARGO_ENCODED_RUSTFLAGS.Split($separator))
} elseif ($env:RUSTFLAGS) {
    @($env:RUSTFLAGS -split ' ' | Where-Object { $_ })
} else { @() }
foreach ($entry in $remaps.GetEnumerator()) {
    $from = [IO.Path]::GetFullPath($entry.Key)
    foreach ($prefix in @($from, $from.Replace('\', '/')) | Select-Object -Unique) {
        $rustFlags += "--remap-path-prefix=$prefix=$($entry.Value)"
    }
}
$env:CARGO_ENCODED_RUSTFLAGS = $rustFlags -join $separator
$env:CARGO_PROFILE_RELEASE_DEBUG = '0'
$env:CARGO_PROFILE_RELEASE_STRIP = 'debuginfo'
