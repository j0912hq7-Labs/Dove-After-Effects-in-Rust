param([Parameter(Mandatory)][ValidateSet('start','open','inspect','enter','panel','check')] [string]$Action,
 [Parameter(Mandatory)][ValidatePattern('^cold[0-9]{2}$')][string]$Tag,
 [Parameter(Mandatory)][ValidatePattern('^[0-9a-f]{8}$')][string]$Content,
 [Parameter(Mandatory)][ValidatePattern('^[A-F0-9]{64}$')][string]$OwnerHash)
$ErrorActionPreference='Stop'
$dir="C:\DoveLab\RN20261219\ae501"
$owner="$dir\owner.json"
$base="$dir\fixture.aep"
$folder="$dir\$Tag"
$exe="D:\Adobe\Adobe After Effects 2027\Support Files\AfterFX.exe"
$meta=Get-Content -LiteralPath "$dir\cep-stage.json" -Raw -Encoding utf8|ConvertFrom-Json
if($meta.content -cne $Content -or $meta.run -cne 'ae501' -or $meta.fixture -cne $base -or $meta.output -cne $dir){throw 'wrong lab'}
if((Get-FileHash -LiteralPath $base).Hash -cne 'AC33ECA73216E8950270301E8E9ABD4E1BFD568E7C1E9B505E563665FC78C98F'){throw 'saved copy changed'}
foreach($f in @('C:\DoveLab','C:\DoveLab\RN20261219',$dir,$base,$owner,"$dir\tmp")){
 if((Get-Item -LiteralPath $f).Attributes -band [IO.FileAttributes]::ReparsePoint){throw 'link'}
}
function Get-DoveHostList { Get-Process -Name AfterFX,aerender,AfterFX.com,aerendercore -ErrorAction SilentlyContinue }
function Save-DoveNewText([string]$file,[string]$body){
 $bytes=[Text.UTF8Encoding]::new($false).GetBytes($body)
 $stream=[IO.File]::Open($file,[IO.FileMode]::CreateNew,[IO.FileAccess]::Write)
 try{$stream.Write($bytes,0,$bytes.Length);$stream.Flush($true)}finally{$stream.Dispose()}
}
if($Action -eq 'start'){
 if((Get-DoveHostList) -or (Test-Path -LiteralPath $folder)){throw 'host already owned or start pending'}
 if((Get-FileHash -LiteralPath $owner).Hash -cne $OwnerHash){throw 'old owner'}
 if((Get-ItemProperty -LiteralPath 'HKLM:\SOFTWARE\Adobe\After Effects\27.0').InstallPath+'AfterFX.exe' -ne $exe){throw 'unexpected path'}
 & "$PSScriptRoot\session.ps1" -Run ae501 -Action check
 $mem=Get-CimInstance -ClassName Win32_PerfFormattedData_PerfOS_Memory
 # Reopening the existing small fixture does not stage a second payload.
 # Full-resolution and bulk output are on the evidence volume. Monitor
 # the remaining C: space separately. ZIP fixtures and the preverified
 # no-gallery lab put bulk output on the proof volume.
 $preflight=Join-Path $meta.proof ("hot-"+$meta.hot+"\receipt.json")
 $freeFloor=if($Tag -match '^cold(06|09|1[0-9]|2[0-9])$' -and $meta.extension -ceq "$env:APPDATA\Adobe\CEP\extensions\DoveRustLab_ae501" -and (Test-Path -LiteralPath $preflight)){
  $stage=Get-Content -LiteralPath $preflight -Raw -Encoding UTF8|ConvertFrom-Json
  if($stage.to -cne $Content -or $stage.op -cne 'lab-stage' -or $stage.config -ine (Get-FileHash -LiteralPath "$dir\cep-stage.json").Hash){throw 'lab receipt'}
  if([IO.DriveInfo]::new('E').AvailableFreeSpace -lt 48GB){throw 'proof disk is low'}
  5248MB
 }elseif($Tag -eq 'cold03' -and $Content -eq '5f88cebb'){6656MB}elseif($meta.zip -cmatch '^[0-9a-f]{64}$' -and $Tag -match '^cold(0[4-9]|1[0-9]|2[0-9])$'){
  if([IO.DriveInfo]::new('E').AvailableFreeSpace -lt 48GB){throw 'proof disk is low'}
  4608MB
 }else{9GB}
 if($mem.AvailableMBytes -lt 14500 -or ($mem.CommitLimit-$mem.CommittedBytes) -lt 19GB -or [IO.DriveInfo]::new('C').AvailableFreeSpace -lt $freeFloor){throw 'insufficient resources'}
 if($Tag -eq 'cold02' -and (Get-Process -Id 19992 -ErrorAction SilentlyContinue)){throw 'old operator'}
 [IO.Directory]::CreateDirectory($folder)|Out-Null
 Copy-Item -LiteralPath $owner -Destination "$folder\owner-before.json"
 if((Get-FileHash -LiteralPath "$folder\owner-before.json").Hash -cne $OwnerHash){throw 'old hash'}
 if(Get-DoveHostList){throw 'additional owner'}
 Save-DoveNewText "$folder\started.txt" ([datetime]::UtcNow.ToString('o'))
 $x=Start-Process -FilePath $exe -WorkingDirectory (Split-Path -Parent $exe) -WindowStyle Hidden -Environment @{TMP="$dir\tmp";TEMP="$dir\tmp"} -PassThru
 $stamp=[ordered]@{id=$x.Id;started=$x.StartTime.ToFileTimeUtc().ToString();path=$exe;run='ae501';at=(Get-Date).ToString('o');restart=$Tag;content=$Content}
 $body=$stamp|ConvertTo-Json
 Save-DoveNewText "$folder\new.json" $body
 if((Get-FileHash -LiteralPath $owner).Hash -cne $OwnerHash){throw 'observation only'}
 [IO.File]::Replace("$folder\new.json",$owner,"$folder\previous.json")
 $body;return
}
if((Get-FileHash -LiteralPath "$folder\owner-before.json").Hash -cne $OwnerHash){throw 'session tag mismatch'}
$s=Get-Content -LiteralPath $owner -Raw -Encoding UTF8|ConvertFrom-Json
$x=@(Get-DoveHostList)
if($x.Count -ne 1 -or $x[0].Id -ne $s.id -or $x[0].StartTime.ToFileTimeUtc().ToString() -ne $s.started -or $x[0].Path -ne $exe -or $s.restart -ne $Tag){throw 'different host'}
$x=$x[0]
if($Action -eq 'check'){
 $x|Select-Object Id,MainWindowTitle,CPU,WorkingSet64
 Get-ChildItem -LiteralPath $folder -File -Filter '*-reply.txt'|ForEach-Object{Get-Content -LiteralPath $_.FullName -Encoding UTF8};return
}
$want="Adobe After Effects 2027 - 无标题项目.aep"
if($Action -eq 'panel'){
 $want="Adobe After Effects 2027 - $base"
 $opened=if(Test-Path -LiteralPath "$folder\enter-reply.txt"){"$folder\enter-reply.txt"}else{"$folder\open-reply.txt"}
 if(!(Select-String -Quiet -LiteralPath $opened -SimpleMatch 'ready 2 47 85')){throw 'copy not ready'}
}
if($x.MainWindowTitle -cne $want){throw 'wrong phase'}
if($Action -eq 'enter' -and !(Select-String -Quiet -LiteralPath "$folder\inspect-reply.txt" -SimpleMatch 'blank yes')){throw 'opening not cleared'}
$reply="$folder\$Action-reply.txt"
if(Test-Path -LiteralPath $reply){throw 'already responded'}
$script=(Get-Content -Raw -LiteralPath "$PSScriptRoot\resume-session.jsx.in" -Encoding UTF8).Replace('#LOG#',$reply.Replace('\','/')).Replace('#ACTION#',$Action)
$entry="$folder\$Action.jsx"
Save-DoveNewText $entry $script
$x.Refresh()
if($x.MainWindowTitle -cne $want){throw 'changed'}
Save-DoveNewText "$folder\$Action-intent.txt" ([datetime]::UtcNow.ToString('o'))
$job=Start-Process -FilePath $exe -WorkingDirectory (Split-Path -Parent $exe) -ArgumentList @('-r',$entry) -WindowStyle Hidden -PassThru
"sent once to $($x.Id) via $($job.Id)"
