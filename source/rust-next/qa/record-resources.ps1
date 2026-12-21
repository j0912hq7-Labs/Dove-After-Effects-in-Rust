param(
 [Parameter(Mandatory)][ValidatePattern('^ae5\d\d$')][string]$Run,
 [Parameter(Mandatory)][ValidatePattern('^[a-z][a-z\d-]{0,32}$')][string]$Tag,
 [ValidateRange(30,21600)][int]$MaximumSeconds=3600,
 [string]$Base=$env:DOVE_LAB
)
$ErrorActionPreference='Stop'
$dir=Join-Path $Base $Run
$owner=Get-Content -LiteralPath "$dir\owner.json" -Encoding UTF8 -Raw | ConvertFrom-Json
$meta=Get-Content -LiteralPath "$dir\cep-stage.json" -Encoding UTF8 -Raw|ConvertFrom-Json
if($owner.run -ne $Run -or $meta.run -ne $Run -or $meta.output -ne $dir){throw 'unrelated session'}
$file="$dir\perf-$Tag.tsv"
$done="$dir\perf-$Tag.done"
if((Test-Path -LiteralPath $file) -or (Test-Path -LiteralPath $done)){throw 'use a fresh sample tag'}
$stream=[System.IO.File]::Open($file,[IO.FileMode]::CreateNew,[IO.FileAccess]::Write,[IO.FileShare]::ReadWrite)
$writer=[IO.StreamWriter]::new($stream,[Text.UTF8Encoding]::new($false))
$writer.AutoFlush=$true
$n=0
$timer=[Diagnostics.Stopwatch]::StartNew()
$gpu=Get-Command -Name nvidia-smi -CommandType Application -ErrorAction SilentlyContinue|Select-Object -First 1
function Get-DoveDiskFreeMiB([string]$drive) { return [Math]::Floor(([IO.DriveInfo]::new($drive)).AvailableFreeSpace/1MB) }
try{
 $writer.WriteLine("utc" + [char]9 + ('ms content pid availableMiB commitMiB commitLimitMiB hostWorkingMiB privateMiB hostPeakMiB hostCPUMs diskCMiB diskDMiB diskEMiB gpuMiB gpuFreeMiB gpuPercent' -replace ' ',[char]9))
 while($timer.Elapsed.TotalSeconds -lt $MaximumSeconds -and !(Test-Path -LiteralPath $done)){
  $x=Get-Process -Id $owner.id -ErrorAction SilentlyContinue
  if(!$x -or $x.StartTime.ToFileTimeUtc().ToString() -ne $owner.started -or $x.Path -ne $owner.path){break}
  $info=Get-CimInstance -ClassName Win32_PerfFormattedData_PerfOS_Memory
  $g=@('NA','NA','NA')
  if($gpu){
   $raw=& $gpu.Source '--query-gpu=memory.used,memory.free,utilization.gpu' '--format=csv,noheader,nounits' 2>$null|Select-Object -First 1
   if($raw -match '^\s*(\d+),\s*(\d+),\s*(\d+)'){ $g=@($Matches[1],$Matches[2],$Matches[3]) }
  }
  try{$meta=Get-Content -LiteralPath "$dir\cep-stage.json" -Encoding UTF8 -Raw|ConvertFrom-Json}catch{}
  $a=@([DateTime]::UtcNow.ToString('o'),$timer.ElapsedMilliseconds,$meta.content,$x.Id,$info.AvailableMBytes,[long]($info.CommittedBytes/1MB),[long]($info.CommitLimit/1MB),[long]($x.WorkingSet64/1MB),[long]($x.PrivateMemorySize64/1MB),[long]($x.PeakWorkingSet64/1MB),[long]($x.TotalProcessorTime.TotalMilliseconds),(Get-DoveDiskFreeMiB 'C'),(Get-DoveDiskFreeMiB 'D'),(Get-DoveDiskFreeMiB 'E'))+$g
  $writer.WriteLine(($a -join [char]9))
  $n++
  Start-Sleep -Milliseconds 1800
 }
} finally {
 $writer.Dispose()
 $stream.Dispose()
 Write-Output ("observed "+$n+" samples "+$file)
}