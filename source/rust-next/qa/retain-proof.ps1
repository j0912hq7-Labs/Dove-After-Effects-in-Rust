# Move no files. Release only the old staging PNG duplicates AFTER full byte
# verification of both archived copies. No recursive cleanup or wildcard writes.
param([ValidateSet('check','retain','release')][string]$Mode='check')
$ErrorActionPreference='Stop'
$homeSource='C:\DoveLab\RN20261219\ae501\pending\images\71519ccc'
$homeBackup='D:\DoveLab\RN20261219\preserved\ae501\71519ccc'
$proofRoot='E:\德芙开发\3.3开发记录\2026-10-29-dove33-implementation\continuation\20261219-rust\ae501'
$manifest=Join-Path $proofRoot 'sessions\71519ccc\dials8\checksums.json'
function Test-DoveRealFolder([string]$Root){
    $it=Get-Item -LiteralPath $Root -Force
    if(!$it.PSIsContainer -or $it.FullName -ne $Root){throw "unexpected folder $Root"}
    do { if($it.Attributes -band [IO.FileAttributes]::ReparsePoint){throw "redirect $Root"}; $it=$it.Parent }while($it)
}
function Test-DoveFlatFile([string]$Root,[string]$Name,$row){
    $file=Get-Item -LiteralPath (Join-Path $Root $Name) -Force
    if($file.PSIsContainer -or $file.DirectoryName -ne $Root -or $file.Length -ne $row.bytes -or ($file.Attributes -band [IO.FileAttributes]::ReparsePoint)){throw "unexpected file $Name"}
    if((Get-FileHash -LiteralPath $file.FullName -Algorithm SHA256).Hash -ne $row.sha256){throw "hash $Name"}
}
$record=Get-Content -Raw -LiteralPath $manifest -Encoding UTF8 | ConvertFrom-Json
if($record.version -ne '71519ccc' -or $record.tag -ne 'dials8' -or $record.id -ne 'ae501'){throw 'manifest'}
$table=@($record.table|Where-Object { $_.file -cmatch '^images/71519ccc/[a-zA-Z0-9_-]+\.png$' })
if($table.Count -ne 2945 -or @($table.file | Sort-Object -Unique).Count -ne 2945){throw 'count'}
$archive=Join-Path $proofRoot 'images\71519ccc'
Test-DoveRealFolder $homeSource
Test-DoveRealFolder $archive
if($Mode -eq 'retain'){
    Test-DoveRealFolder 'D:\DoveLab\RN20261219'
    if((Get-PSDrive -Name D).Free -lt 42GB){throw 'backup room'}
    [void][IO.Directory]::CreateDirectory($homeBackup)
}
if($Mode -ne 'check'){Test-DoveRealFolder $homeBackup}
$count=0
$labConfig='C:\DoveLab\RN20261219\ae501\cep-stage.json'
if((Get-Content $labConfig -Raw -Encoding UTF8|ConvertFrom-Json).content -eq $record.version){throw 'active'}
foreach($row in $table){
  $name=[IO.Path]::GetFileName($row.file)
  if($row.sha256 -notmatch '^[a-f0-9]{64}$'){throw 'proof'}
  $file=Join-Path $homeSource $name
  if(!(Test-Path -LiteralPath $file -PathType Leaf)){if($Mode -eq 'release'){continue};throw "staging missing $name"}
  Test-DoveFlatFile $homeSource $name $row
  Test-DoveFlatFile $archive $name $row
  if($Mode -eq 'retain' -and !(Test-Path -LiteralPath (Join-Path $homeBackup $name))){
    if(($count % 100 -eq 0) -and (Get-PSDrive -Name D).Free -lt 32GB){throw 'disk threshold'}
    [IO.File]::Copy($file,(Join-Path $homeBackup $name),$false)
  }
  if($Mode -ne 'check'){Test-DoveFlatFile $homeBackup $name $row}
  if($Mode -eq 'release'){
    $item=Get-Item -LiteralPath $file
    if($item.DirectoryName -ne $homeSource -or $item.Name -ne $name -or $item.PSIsContainer){throw 'path changed'}
    Remove-Item -LiteralPath $item.FullName -ErrorAction Stop
  }
  $count++
  if($count % 500 -eq 0){"$Mode verified $count"}
}
"$Mode complete $count"
