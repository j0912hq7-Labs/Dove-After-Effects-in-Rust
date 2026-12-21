[CmdletBinding()]
param([string]$Target=$env:CARGO_TARGET_DIR)
$ErrorActionPreference='Stop'
$src=[IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..\..'))
$env:CARGO_TARGET_DIR=[IO.Path]::GetFullPath($Target)
$env:CARGO_NET_OFFLINE='true'
$env:CARGO_BUILD_JOBS=2
$env:RUST_TEST_THREADS=2
$ext=if($IsWindows){'.exe'}else{''}
$binary=Join-Path $Target ('weak-v1'+$ext)
$tests=Join-Path $Target ('weak-v1-tests'+$ext)
Push-Location -LiteralPath $src
try{
    & cargo build --offline --release --locked --lib
    if($LASTEXITCODE){throw 'library'}
    $lib=Join-Path $Target 'release\libdove_audio.rlib'
    $rust=Join-Path $PSScriptRoot 'extra.rs'
    & rustfmt --edition 2024 --check $rust
    if($LASTEXITCODE){throw 'format'}
    & rustc --edition 2024 -D warnings -C panic=abort -C opt-level=3 --extern "dove_audio=$lib" $rust -o $binary
    if($LASTEXITCODE){throw 'study'}
    $testlib=Join-Path $Target 'libdove_audio_test.rlib'
    & rustc --crate-name dove_audio --edition 2024 --crate-type rlib -C opt-level=2 '.\src\lib.rs' -o $testlib
    if($LASTEXITCODE){throw 'test library'}
    & rustc --edition 2024 --test --extern "dove_audio=$testlib" $rust -o $tests
    if($LASTEXITCODE){throw 'test build'}
    & $tests
    if($LASTEXITCODE){throw 'tests'}
    Get-FileHash -LiteralPath $binary
} finally {Pop-Location}
