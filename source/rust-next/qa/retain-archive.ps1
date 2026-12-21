# This can only address a named, completed test run, never arbitrary files.
param([ValidateSet('retain','release','audit','consolidate')][string]$Mode='retain',
 [ValidateSet('1684170f','aac7bada','cef97d98','7fac62c0','3b8a358c')][string]$Revision)
$ErrorActionPreference='Stop'
$sets=@{'1684170f'=@('alpha-speed6',649);'aac7bada'=@('silk-bpc',901);'cef97d98'=@('studio1',1102);'7fac62c0'=@('dial-legacy',309);'3b8a358c'=@('four',261)}
if(!$Revision -or !$sets.ContainsKey($Revision)){ throw 'not archived' }
$definition=$sets[$Revision]
$work='C:\DoveLab\RN20261219\ae501'
$archive='E:\德芙开发\3.3开发记录\2026-10-29-dove33-implementation\continuation\20261219-rust\ae501'
$sameVolume=($Revision -in @('aac7bada','cef97d98','7fac62c0','3b8a358c'))
if($Mode -eq 'consolidate' -and $Revision -notin @('cef97d98','7fac62c0','3b8a358c')){throw 'unsupported'}
$labBackup=if($sameVolume){'C:\DoveLab\RN20261219'}else{'D:\DoveLab\RN20261219'}
$store=Join-Path $labBackup 'preserved\ae501\png-sha256'
$session=Join-Path $archive ("sessions\"+$Revision+"\"+$definition[0])
$manifest=Join-Path $session 'checksums.json'
$src=Join-Path $work ('pending\images\'+$Revision)
$proof=Join-Path $archive ('images\'+$Revision)
$receipt=Join-Path $session ("retained-images-"+$Mode+".json")
function Test-DoveFolderIdentity([string]$Dir){
 $d=Get-Item -LiteralPath $Dir -Force
 if(!$d.PSIsContainer -or $d.FullName -ne $Dir){throw 'unexpected destination'}
 do {if($d.Attributes -band [IO.FileAttributes]::ReparsePoint){throw "link $Dir"};$d=$d.Parent}while($d)
}
function Confirm-DoveReceiptFile([string]$Root,[string]$Name,$row) {
 $f=Get-Item -LiteralPath (Join-Path $Root $Name) -Force
 if($f.PSIsContainer -or $f.DirectoryName -ne $Root -or $f.Name -cne $Name -or $f.Length -ne $row.bytes -or ($f.Attributes -band [IO.FileAttributes]::ReparsePoint)){throw "unexpected file $Name"}
 if((Get-FileHash -LiteralPath $f.FullName -Algorithm SHA256).Hash -ne $row.sha256){throw "invalid sha $Name"}
}
function Test-DoveArchiveInactive {
 if((Get-Content -Raw -Encoding UTF8 -LiteralPath "$work\cep-stage.json"|ConvertFrom-Json).content -eq $Revision){throw 'live session'}
}
Test-DoveArchiveInactive
Test-DoveFolderIdentity $work
Test-DoveFolderIdentity $src
Test-DoveFolderIdentity $session
Test-DoveFolderIdentity $proof
Test-DoveFolderIdentity $labBackup
if($sameVolume -and (Get-Volume -DriveLetter C).FileSystem -ne 'NTFS'){throw 'unexpected filesystem'}
if($Mode -eq 'retain' -and !(Test-Path -LiteralPath $store)){[void][IO.Directory]::CreateDirectory($store)}
Test-DoveFolderIdentity $store
if(Test-Path -LiteralPath $receipt){throw 'receipt already exists'}
$index=Get-Content -Raw -LiteralPath $manifest -Encoding UTF8|ConvertFrom-Json
if($index.id -cne 'ae501' -or $index.version -cne $Revision -or $index.tag -cne $definition[0]){throw 'invalid batch'}
$prefix="images/$Revision/"
$rows=@($index.table|Where-Object {$_.file.StartsWith($prefix) -and $_.file -cmatch '^images/[0-9a-f]{8}/[A-Za-z0-9_-]+\.png$'})
if($rows.Count -ne $definition[1] -or @($rows.file | Sort-Object -Unique).Count -ne $definition[1]){ throw 'wrong number of files' }
$fingerprint=(Get-FileHash -LiteralPath $manifest -Algorithm SHA256).Hash
if($Mode -ne 'retain'){
 $prior=Get-Content -LiteralPath (Join-Path $session 'retained-images-retain.json') -Raw -Encoding UTF8|ConvertFrom-Json
 if($prior.manifest -ne $fingerprint -or $prior.entries -ne $definition[1] -or $prior.store -ne $store){throw 'previous backup changed'}
}
$bytes=0L;$unique=@{};$list=New-Object 'System.Collections.Generic.List[string]'
foreach($row in $rows){
 $file=[IO.Path]::GetFileName($row.file)
 if($row.sha256 -cnotmatch '^[0-9a-f]{64}$' -or $row.bytes -le 0 -or $row.bytes -gt 134217728){throw 'invalid payload'}
 $origin=Join-Path $src $file
 $destination=$row.sha256+'.png'
 if($Mode -ne 'audit'){
  Confirm-DoveReceiptFile $src $file $row
 }
 Confirm-DoveReceiptFile $proof $file $row
 if(!$unique.ContainsKey($row.sha256)){
  $copy=Join-Path $store $destination
  if($Mode -eq 'retain' -and !(Test-Path -LiteralPath $copy -PathType Leaf)){
   if($sameVolume){
    # Here C is NTFS. Retain one verified name per hash in the
    # lab and a byte-for-byte independent full archive on E.
    Test-DoveFolderIdentity $store
    New-Item -Path $copy -ItemType HardLink -Target $origin -ErrorAction Stop | Out-Null
   }else{
    if((Get-PSDrive -Name D).Free -lt 20GB){throw 'backup disk capacity'}
    [IO.File]::Copy($origin,$copy,$false)
   }
  }
  Confirm-DoveReceiptFile $store $destination $row
  $unique[$row.sha256]=$row.bytes
 }
 $bytes+=$row.bytes
 $list.Add($file)
 if($list.Count%250 -eq 0){Write-Output ("verified "+$list.Count)}
}
$removed=0;$linked=0
if($Mode -eq 'release' -or $Mode -eq 'consolidate'){
 Test-DoveArchiveInactive
 Test-DoveFolderIdentity $src
 if($src -cne ('C:\DoveLab\RN20261219\ae501\pending\images\'+$Revision)){throw 'outside scratch'}
 if((Get-FileHash -LiteralPath $manifest -Algorithm SHA256).Hash -ne $fingerprint){throw 'evidence changed'}
 foreach($row in $rows){
  $file=[IO.Path]::GetFileName($row.file)
  Confirm-DoveReceiptFile $src $file $row
  $path=Join-Path $src $file
  if((Split-Path -Parent $path) -cne $src){throw 'outside scratch'}
  $targetName=$row.sha256+'.png'
  if($Mode -eq 'consolidate'){
   Test-DoveFolderIdentity $store
   Confirm-DoveReceiptFile $store $targetName $row
  }
  Remove-Item -LiteralPath $path -ErrorAction Stop
  if($Mode -eq 'consolidate'){
   # Keep the original, lab-owned filenames usable by read-only comparators.
   # E holds an independent copy. Never target working material or AE caches.
   $retained=Join-Path $store $targetName
   try{New-Item -ItemType HardLink -Path $path -Target $retained -ErrorAction Stop | Out-Null}
   catch{if(!(Test-Path -LiteralPath $path)){[IO.File]::Copy($retained,$path,$false)};throw}
   Confirm-DoveReceiptFile $src $file $row
   $linked++
  }else{$removed++}
 }
}
$info=[ordered]@{mode=$Mode;createdBy='RN20261219';id='ae501';revision=$Revision;manifest=$fingerprint;store=$store;layout='<sha256>.png';entries=$list.Count;unique=$unique.Count;bytes=$bytes;uniqueBytes=($unique.Values|Measure-Object -Sum).Sum;samePhysicalVolume=$sameVolume;removed=$removed;relinked=$linked;utc=[datetime]::UtcNow.ToString('o')}
$json=$info|ConvertTo-Json -Compress
[IO.File]::WriteAllText($receipt,$json,[Text.UTF8Encoding]::new($false))
Write-Output $json
