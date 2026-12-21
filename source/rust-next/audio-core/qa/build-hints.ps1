[CmdletBinding()]
param([string]$Target=$env:CARGO_TARGET_DIR,[switch]$VerifyOnly)
$ErrorActionPreference='Stop'
$src=[IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..'))
if(!$Target){$Target=Join-Path ([IO.Path]::GetTempPath()) 'DoveAudioRust'}
$dir=[IO.Path]::GetFullPath((Join-Path $Target 'audio-hints'))
$dst=[IO.Path]::GetFullPath((Join-Path $src '..\Dove\wasm\audio-hints.wasm'))
if(!(Test-Path -LiteralPath $dir)){New-Item -ItemType Directory -Path $dir -Force|Out-Null}
function Invoke-DoveHintRust {
    & rustc @args
    if ($LASTEXITCODE -ne 0) {throw "rustc failed with status $LASTEXITCODE"}
}
Push-Location -LiteralPath (Join-Path $src 'hints')
try {
    & rustfmt --check --edition 2021 lib.rs
    if ($LASTEXITCODE -ne 0) {throw 'Rust formatting failed'}
    $test=Join-Path $dir 'hint-tests.exe'
    Invoke-DoveHintRust lib.rs --edition 2021 --test -C codegen-units=1 -C strip=debuginfo -o $test
    & $test --test-threads=1
    if ($LASTEXITCODE -ne 0){throw 'Hint unit tests failed'}
    $wasm=Join-Path $dir 'audio-hints.wasm'
    Invoke-DoveHintRust lib.rs --crate-name dove_audio_hints --edition 2021 --crate-type cdylib --target wasm32-unknown-unknown -O -C codegen-units=1 -C panic=abort -C strip=symbols -C link-arg=--max-memory=4194304 -o $wasm
    $hash=(Get-FileHash -LiteralPath $wasm -Algorithm SHA256).Hash.ToLowerInvariant()
    $adapter=Join-Path $src '..\Dove\js\audio-hints.js'
    if(Test-Path -LiteralPath $adapter){
        $text=[IO.File]::ReadAllText($adapter)
        if(!$text.Contains($hash)){throw "Hint module does not match the adapter. Check the toolchain and model before accepting SHA256 $hash"}
    }
    $different=(!(Test-Path -LiteralPath $dst)) -or (Get-FileHash -LiteralPath $dst -Algorithm SHA256).Hash.ToLowerInvariant() -ne $hash
    if($different -and $VerifyOnly){throw 'Hint module differs from checked-in artifact'}
    if($different){Copy-Item -LiteralPath $wasm -Destination $dst}
    Write-Output "audio-hints.wasm SHA256 $hash"
} finally {Pop-Location}
