# Makes a separate modded copy of Risk of Rain 2. The normal Steam game is only read, never changed.
param([string]$Game = "", [string]$Build = "", [string]$Folder = "")
$ErrorActionPreference = "Stop"
$ProgressPreference = "SilentlyContinue"
$here = Split-Path -Parent $MyInvocation.MyCommand.Path
$utf8 = New-Object System.Text.UTF8Encoding($false)

function Stop-Here($text) { Write-Host ""; Write-Host "STOPPED: $text" -ForegroundColor Yellow; exit 1 }

function Find-Game {
    $steam = $null
    foreach ($key in "HKCU:\Software\Valve\Steam", "HKLM:\SOFTWARE\WOW6432Node\Valve\Steam") {
        $entry = Get-ItemProperty $key -ErrorAction SilentlyContinue
        if ($entry -and $entry.SteamPath) { $steam = $entry.SteamPath; break }
        if ($entry -and $entry.InstallPath) { $steam = $entry.InstallPath; break }
    }
    if (-not $steam) { Stop-Here "Steam isn't installed. Install it, sign in, install Risk of Rain 2, then run this again." }
    $libraries = @($steam)
    $list = Join-Path $steam "steamapps\libraryfolders.vdf"
    if (Test-Path -LiteralPath $list) {
        $text = [IO.File]::ReadAllText($list)
        foreach ($m in [regex]::Matches($text, '"path"\s+"([^"]+)"')) { $libraries += $m.Groups[1].Value.Replace("\\", "\") }
    }
    foreach ($library in $libraries) {
        $manifest = Join-Path $library "steamapps\appmanifest_632360.acf"
        if (-not (Test-Path -LiteralPath $manifest)) { continue }
        $text = [IO.File]::ReadAllText($manifest)
        $name = [regex]::Match($text, '"installdir"\s+"([^"]+)"').Groups[1].Value
        $path = Join-Path $library "steamapps\common\$name"
        if (Test-Path -LiteralPath (Join-Path $path "Risk of Rain 2.exe")) {
            return @{ Path = $path; Build = [regex]::Match($text, '"buildid"\s+"(\d+)"').Groups[1].Value }
        }
    }
    Stop-Here "Can't find Risk of Rain 2 in Steam. Install it from your Steam library, then run this again."
}

try {
    Write-Host ""
    Write-Host "Risk of Rain 2 mods"
    $dll = Join-Path $here "ArtifactOfThought.dll"
    if (-not (Test-Path -LiteralPath $dll)) { Stop-Here "The mod file is missing. Unzip the whole folder and keep it together." }
    if ($Game) { $found = @{ Path = $Game; Build = $Build } } else { $found = Find-Game }
    $needed = [IO.File]::ReadAllText((Join-Path $here "build.txt")).Trim()
    if ($found.Build -ne $needed) {
        Stop-Here "Your game is a different version (Steam build $($found.Build)) from the one these mods were made for ($needed). Let Steam update the game. If it's already up to date, ask Jake for a newer installer."
    }
    if (-not $Folder) { $Folder = Join-Path $env:LOCALAPPDATA "RoR2 Mods" }
    $copy = Join-Path $Folder "Risk of Rain 2 Modded"
    $running = Get-Process -Name "Risk of Rain 2" -ErrorAction SilentlyContinue | Where-Object { $_.Path -and $_.Path.StartsWith($copy) }
    if ($running) { Stop-Here "The modded game is open. Close it, then run this again." }

    Write-Host "Copying the game (about 5 GB, this can take a few minutes)..."
    if (Test-Path -LiteralPath $copy) { Remove-Item -LiteralPath $copy -Recurse -Force }
    New-Item -ItemType Directory -Force -Path $copy | Out-Null
    # Leave out other mod loaders: everyone in a game needs exactly the same mods.
    $skip = "BepInEx", "winhttp.dll", "doorstop_config.ini", ".doorstop_version", "steam_appid.txt"
    Get-ChildItem -LiteralPath $found.Path -Force | Where-Object { $skip -notcontains $_.Name } |
        ForEach-Object { Copy-Item -LiteralPath $_.FullName -Destination $copy -Recurse -Force }

    Write-Host "Adding the mods..."
    $data = Join-Path $copy "Risk of Rain 2_Data"
    $namesFile = Join-Path $data "ScriptingAssemblies.json"
    $startsFile = Join-Path $data "RuntimeInitializeOnLoads.json"
    $names = [IO.File]::ReadAllText($namesFile) | ConvertFrom-Json
    $starts = [IO.File]::ReadAllText($startsFile) | ConvertFrom-Json
    $names.names = @($names.names) + "ArtifactOfThought.dll"
    $names.types = @($names.types) + 16
    $starts.root = @($starts.root) + [pscustomobject][ordered]@{
        assemblyName = "ArtifactOfThought"; nameSpace = "ArtifactOfThought"; className = "Bootstrap"
        methodName = "Init"; loadTypes = 1; isUnityClass = $false
    }
    Copy-Item -LiteralPath $dll -Destination (Join-Path $data "Managed") -Force
    # What was ticked in the mod shop. Without a list, everything is on.
    $picks = Join-Path $here "picks.txt"
    if (Test-Path -LiteralPath $picks) { Copy-Item -LiteralPath $picks -Destination (Join-Path $data "Managed\ArtifactOfThought.picks.txt") -Force }
    [IO.File]::WriteAllText($namesFile, ($names | ConvertTo-Json -Depth 10 -Compress), $utf8)
    [IO.File]::WriteAllText($startsFile, ($starts | ConvertTo-Json -Depth 10 -Compress), $utf8)

    # Telling the game it was started by Steam stops it from opening the normal copy instead.
    $play = Join-Path $copy "Play modded.cmd"
    $lines = "@echo off",
        'tasklist /fi "imagename eq steam.exe" | find /i "steam.exe" >nul || (start "" steam://open/games & timeout /t 20 /nobreak >nul)',
        "set SteamAppId=632360", "set SteamGameId=632360",
        'start "" /d "%~dp0." "%~dp0Risk of Rain 2.exe"'
    [IO.File]::WriteAllText($play, (($lines -join "`r`n") + "`r`n"), $utf8)

    if ($env:OS -eq "Windows_NT") {
        $shortcut = (New-Object -ComObject WScript.Shell).CreateShortcut((Join-Path ([Environment]::GetFolderPath("Desktop")) "Risk of Rain 2 Modded.lnk"))
        $shortcut.TargetPath = $play
        $shortcut.WorkingDirectory = $copy
        $shortcut.IconLocation = (Join-Path $copy "Risk of Rain 2.exe") + ",0"
        $shortcut.WindowStyle = 7
        $shortcut.Save()
    }
    Write-Host ""
    Write-Host "Done. Open 'Risk of Rain 2 Modded' from your desktop." -ForegroundColor Green
}
catch {
    Stop-Here "$($_.Exception.Message)`nYour normal game wasn't changed. Check you have about 6 GB free, then run this again."
}
