[CmdletBinding()]
param([string]$Target=$env:CARGO_TARGET_DIR)
$ErrorActionPreference='Stop'
$src=[IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..'))
if(!$Target){$Target=Join-Path ([IO.Path]::GetTempPath()) 'DoveAudioRust'}
if($IsWindows -and $Target -match '[^\x00-\x7f]'){throw 'The Windows GNU linker needs an ASCII target path.'}
$env:CARGO_TARGET_DIR=[IO.Path]::GetFullPath($Target)
$env:CARGO_NET_OFFLINE='true'
$env:CARGO_BUILD_JOBS=2
$env:RUST_TEST_THREADS=2
function Invoke-AudioCargo {
    & cargo @args
    if ($LASTEXITCODE -ne 0) {throw "Cargo failed with status $LASTEXITCODE"}
}
Push-Location -LiteralPath $src
try{
    Invoke-AudioCargo fmt --all '--' --check
    Invoke-AudioCargo clippy --all-targets --all-features --offline --locked '--' -D warnings
    Invoke-AudioCargo test --all-targets --offline --locked
    Invoke-AudioCargo test --doc --offline --locked
    Invoke-AudioCargo build --release --offline --locked --bin audio-replay
    $oldFlags=$env:RUSTFLAGS
    try {
        $env:RUSTFLAGS='-C target-feature=+simd128 -C link-arg=--max-memory=100663296'
        Invoke-AudioCargo clippy --offline --locked --target wasm32-unknown-unknown --lib '--' -D warnings
        Invoke-AudioCargo build --release --offline --locked --target wasm32-unknown-unknown --lib
    } finally { $env:RUSTFLAGS=$oldFlags }
    $wasm=Join-Path $env:CARGO_TARGET_DIR 'wasm32-unknown-unknown\release\dove_audio.wasm'
    $dst=Join-Path $src '..\Dove\wasm'
    New-Item -ItemType Directory -Path $dst -Force|Out-Null
    $out=Join-Path $dst 'audio.wasm'
    if(!(Test-Path -LiteralPath $out) -or (Get-FileHash -LiteralPath $wasm).Hash -ne (Get-FileHash -LiteralPath $out).Hash){
        Copy-Item -LiteralPath $wasm -Destination $out
    }
    Get-FileHash -LiteralPath $out | Format-List Algorithm,Hash,Path
    & (Join-Path $PSScriptRoot 'build-hints.ps1') -Target $env:CARGO_TARGET_DIR
} finally {Pop-Location}
