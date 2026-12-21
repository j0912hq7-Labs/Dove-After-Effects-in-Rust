param([Parameter(Mandatory)][ValidatePattern('^ae5[0-9]{2}$')][string]$Run,
      [ValidateSet('stage','start','panel','check','status')][string]$Action='status',
      [string]$Base='C:\DoveLab\RN20261219')
$ErrorActionPreference='Stop'
$root=(Get-Item -LiteralPath $PSScriptRoot).Parent.Parent.Parent.Parent.FullName
$cont=Join-Path $root '3.3开发记录\2026-10-29-dove33-implementation\continuation'
$trial=Join-Path $Base $Run
$exe=(Get-ItemProperty 'HKLM:\SOFTWARE\Adobe\After Effects\27.0').InstallPath+'AfterFX.exe'
if(!(Test-Path -LiteralPath $exe)){throw 'missing AE 2027'}
function Get-DoveOwners { @(Get-Process AfterFX,aerender,AfterFX.com,aerendercore -ErrorAction SilentlyContinue) }
function Test-DoveStage([string]$mode,[int]$port){
 node "$PSScriptRoot\stage.cjs" $Base "$cont\20261219-rust" "$cont\20261218-rewrite" $Run $port $mode
 if($LASTEXITCODE){throw "stage $mode failed"}
}
if($Action -eq 'stage'){
 if(Get-DoveOwners){throw 'active host'}
 $server=[Net.Sockets.TcpListener]::new([Net.IPAddress]::Loopback,0)
 $server.Start();$port=$server.LocalEndpoint.Port;$server.Stop()
 Test-DoveStage stage $port
 return
}
if($Action -eq 'check'){Test-DoveStage check 0;return}
if($Action -eq 'start'){
 if((Get-DoveOwners) -or (Test-Path "$trial\owner.json")){throw 'need new owned session'}
 Test-DoveStage check 0
 $mem=Get-CimInstance Win32_PerfFormattedData_PerfOS_Memory
 if($mem.AvailableMBytes -lt 14500 -or ($mem.CommitLimit-$mem.CommittedBytes) -lt 19GB -or [IO.DriveInfo]::new('C').AvailableFreeSpace -lt 9GB){throw 'insufficient resources'}
 if(Get-DoveOwners){throw 'additional owner detected'}
 $x=Start-Process -FilePath $exe -WorkingDirectory (Split-Path -Parent $exe) -WindowStyle Hidden -Environment @{TMP="$trial\tmp";TEMP="$trial\tmp"} -PassThru
 $stamp=[ordered]@{id=$x.Id;started=$x.StartTime.ToFileTimeUtc().ToString();path=$exe;run=$Run;at=(Get-Date).ToString('o')}
 $stamp|ConvertTo-Json|Set-Content "$trial\owner.json" -Encoding utf8
 $stamp|ConvertTo-Json
 return
}
$s=Get-Content -LiteralPath "$trial\owner.json" -Raw -Encoding UTF8 |ConvertFrom-Json
$proc=@(Get-Process -Name AfterFX -ErrorAction SilentlyContinue)
if($proc.Count -ne 1 -or $proc[0].Id -ne $s.id -or $proc[0].StartTime.ToFileTimeUtc().ToString() -ne $s.started -or $proc[0].Path -ne $s.path){throw 'not our live instance'}
$x=$proc[0]
if($Action -eq 'status'){
 $x|Format-List Id,StartTime,CPU,MainWindowTitle,Responding,WorkingSet64
 if(Test-Path "$trial\startup.txt"){Get-Content "$trial\startup.txt" -Tail 22}
 return
}
if($Action -eq 'panel'){
 if($x.MainWindowTitle -cne 'Adobe After Effects 2027 - 无标题项目.aep'){throw 'require confirmed blank'}
 if((Test-Path "$trial\startup.txt") -or (Test-Path "$trial\issued.txt")){throw 'already dispatched, read status'}
 if((Get-FileHash "$trial\fixture.aep").Hash -ne '165E3D871B1F844BD6C80F405718E6583D6BE4A2B6ECA6A736F66DCE12626ABD'){throw 'fixture changed'}
 $x.Refresh();if($x.MainWindowTitle -cne 'Adobe After Effects 2027 - 无标题项目.aep'){throw 'no longer blank'}
 [IO.File]::WriteAllText("$trial\issued.txt",[datetime]::UtcNow.ToString('o'))
 $job=Start-Process -FilePath $exe -WorkingDirectory (Split-Path -Parent $exe) -ArgumentList @('-r',"$trial\launch.jsx") -WindowStyle Hidden -PassThru
 $job.Id|Add-Content -LiteralPath "$trial\issued.txt"
 "sent once to $($x.Id)"
}
