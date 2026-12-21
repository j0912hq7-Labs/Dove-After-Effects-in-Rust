# Host-independent signature check only. No SDK redistributions and no Mac link.
# Requires pre-existing isolated CARGO_HOME and CARGO_TARGET_DIR with locked dependencies.
$ErrorActionPreference='Stop'
if(-not $env:CARGO_HOME -or -not $env:CARGO_TARGET_DIR){throw 'Set isolated CARGO_HOME and CARGO_TARGET_DIR first.'}
if(-not [IO.Path]::IsPathFullyQualified($env:CARGO_TARGET_DIR)){throw 'Use an absolute target directory.'}
$work=Join-Path $env:CARGO_TARGET_DIR 'mac-signatures'
$registry=Join-Path $env:CARGO_HOME 'registry/src'
$native=Split-Path -Parent $PSScriptRoot
$bindings=Get-ChildItem -LiteralPath $registry -Directory | ForEach-Object {
    $path=Join-Path $_.FullName 'after-effects-sys-0.4.0/bindings_macos.rs'
    if(Test-Path -LiteralPath $path -PathType Leaf){$path}
}
if(@($bindings).Count -ne 1){throw 'Expected exactly one cached after-effects-sys 0.4.0 binding.'}
New-Item -ItemType Directory -Force -Path $work | Out-Null
$sys=Join-Path $work 'libafter_effects_sys.rmeta'
rustc --edition=2021 --crate-name after_effects_sys --crate-type rlib --emit=metadata -A warnings $bindings -o $sys
if($LASTEXITCODE -ne 0){throw 'Cannot check generated macOS declarations.'}
$manifest=Join-Path $native 'Cargo.toml'
$build=cargo build --lib --frozen --jobs 1 --manifest-path $manifest --message-format json
if($LASTEXITCODE -ne 0){throw 'Cannot build native dependency metadata.'}
$files=$build | ConvertFrom-Json | Where-Object reason -eq 'compiler-artifact' |
    ForEach-Object {$_.filenames} | Where-Object {$_ -match '\.(rlib|dll|dylib|so)$'}
$parameters=@('--edition=2024','--crate-name','dove_native_preview','--crate-type','rlib','--emit=metadata')
foreach($dir in ($files | ForEach-Object {[IO.Path]::GetDirectoryName($_)} | Select-Object -Unique)){
    $parameters+=@('-L',('dependency='+$dir))
}
foreach($name in @('serde','serde_json','sha2','tempfile')){
    $path=$files | Where-Object {[IO.Path]::GetFileName($_) -like ('lib'+$name+'-*.rlib')} | Select-Object -Last 1
    if(-not $path){throw "Missing $name metadata."}
    $parameters+=@('--extern',($name+'='+$path))
}
$parameters+=@('--extern',('after_effects_sys='+$sys),'-o',(Join-Path $work 'libdove_native_preview.rmeta'),(Join-Path $native 'src/lib.rs'))
rustc @parameters
if($LASTEXITCODE -ne 0){throw 'macOS declaration type check failed.'}
Write-Output 'Mac SDK declaration type check passed with host std. No Apple target link or execution.'
