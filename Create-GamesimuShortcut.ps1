param([string]$WebsiteUrl)
$ErrorActionPreference = 'Stop'
$projectDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$iconSource = Join-Path $projectDir 'gamesimu-ps5.ico'
$iconFolder = Join-Path $env:LOCALAPPDATA 'Gamesimu'
New-Item -ItemType Directory -Path $iconFolder -Force | Out-Null
$iconPath = Join-Path $iconFolder 'gamesimu-ps5.ico'
Copy-Item -LiteralPath $iconSource -Destination $iconPath -Force
$desktopPath = [Environment]::GetFolderPath('Desktop')
if ($WebsiteUrl) {
  $uri = [Uri]$WebsiteUrl
  if ($uri.Scheme -ne 'https') { throw 'Website shortcuts must use an HTTPS address.' }
  $shortcutPath = Join-Path $desktopPath 'PS5 Game Launcher.url'
  $shortcutBody = "[InternetShortcut]`r`nURL=$($uri.AbsoluteUri)`r`nIconFile=$iconPath`r`nIconIndex=0`r`n"
  [System.IO.File]::WriteAllText($shortcutPath, $shortcutBody, [System.Text.Encoding]::ASCII)
} else {
  $targetPath = Join-Path $projectDir 'Start-Gamesimu.bat'
  $shortcutPath = Join-Path $desktopPath 'PS5 Game Launcher.lnk'
  $shell = New-Object -ComObject WScript.Shell
  $shortcut = $shell.CreateShortcut($shortcutPath)
  $shortcut.TargetPath = $targetPath
  $shortcut.WorkingDirectory = $projectDir
  $shortcut.IconLocation = "$iconPath,0"
  $shortcut.Description = 'Open the PS5-style Gamesimu interface'
  $shortcut.Save()
}
Write-Output "Shortcut created: $shortcutPath"
