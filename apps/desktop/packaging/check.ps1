$ErrorActionPreference = 'Stop'
$folder = (Get-ChildItem "$PSScriptRoot/../dist" -Directory | Sort-Object Name -Descending | Select-Object -First 1).FullName

function Invoke-TestProgram([string]$File, [string]$Arguments) {
  Write-Output (Split-Path -Leaf $File)
  $result = Start-Process -FilePath $File -ArgumentList $Arguments -WindowStyle Hidden -PassThru -Wait
  if ($result.ExitCode -ne 0) { throw "$File exited with $($result.ExitCode)" }
}

function Get-TestInstall {
  Get-ItemProperty -ErrorAction SilentlyContinue 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\*' |
    Where-Object { $_.DisplayName -like 'Your LMS Test*' }
}

if (Get-TestInstall) { throw 'An existing Test installation is present.' }
foreach ($line in Get-Content "$folder/SHA256SUMS.txt") {
  $hash, $file = $line -split '  '
  if ((Get-FileHash "$folder/$file").Hash -ne $hash) { throw "Wrong hash for $file" }
  if ((Get-AuthenticodeSignature "$folder/$file").Status -ne 'NotSigned') { throw "Unexpected signature on $file" }
}

$setup = (Get-Item "$folder/Your-LMS-Test-Setup-*.exe").FullName
Invoke-TestProgram $setup '/S'
$install = Get-TestInstall
if (!$install) { throw 'No per-user install found' }
$location = Split-Path (($install.UninstallString -split '"')[1])
try {
  Invoke-TestProgram (Join-Path $location 'Your LMS Test.exe') '--sample-lesson'
} finally {
  Invoke-TestProgram (Join-Path $location 'Uninstall Your LMS Test.exe') '/S'
}
if (Get-TestInstall) { throw 'Uninstall entry remains' }
Invoke-TestProgram (Get-Item "$folder/Your-LMS-Test-Portable-*.exe").FullName '--sample-lesson'
