param([string]$Executable, [string]$Desktop, [string]$Programs)

$ErrorActionPreference = 'Stop'
if (!$Executable) { return }
$shell = New-Object -ComObject WScript.Shell
foreach ($folder in $Desktop, $Programs) {
  if (!$folder) { continue }
  $files = Get-ChildItem -LiteralPath $folder -File -Filter '* (Your LMS Test).lnk' -ErrorAction SilentlyContinue
  foreach ($file in $files) {
    try {
      $link = $shell.CreateShortcut($file.FullName)
      if ($link.TargetPath -ieq $Executable -and $link.Arguments.StartsWith('--lms-id=')) {
        Remove-Item -LiteralPath $file.FullName
      }
    } catch {
      # Leave shortcuts we cannot verify or remove.
    }
  }
}
