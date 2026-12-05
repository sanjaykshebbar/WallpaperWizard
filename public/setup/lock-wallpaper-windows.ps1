# Apply WallpaperWizard's local desktop policies from elevated Windows PowerShell.
# Push a wallpaper from the dashboard before running this script. Use -Unlock to undo it.
param([switch]$Unlock)

$ErrorActionPreference = 'Stop'
$managedImage = Join-Path $env:ProgramFiles 'WallpaperWizard\WallpaperWizard.jpg'
$policies = 'Software\Microsoft\Windows\CurrentVersion\Policies'
$ownerValue = 'WallpaperWizardOwnsBackgroundLock'

function Set-ProfilePolicy {
    param([string]$HiveName)

    $desktopKey = "Registry::HKEY_USERS\$HiveName\$policies\System"
    $backgroundKey = "Registry::HKEY_USERS\$HiveName\$policies\ActiveDesktop"
    $desktop = if (Test-Path -LiteralPath $desktopKey) { Get-ItemProperty -LiteralPath $desktopKey }
    $background = if (Test-Path -LiteralPath $backgroundKey) { Get-ItemProperty -LiteralPath $backgroundKey }

    if ($Unlock) {
        if ($desktop.Wallpaper -eq $managedImage) {
            if ($desktop.WallpaperStyle -eq '4') {
                Remove-ItemProperty -LiteralPath $desktopKey -Name 'WallpaperStyle'
            }
            Remove-ItemProperty -LiteralPath $desktopKey -Name 'Wallpaper'
        }
        if ($background.$ownerValue -eq 1) {
            if ($background.NoChangingWallPaper -eq 1) {
                Remove-ItemProperty -LiteralPath $backgroundKey -Name 'NoChangingWallPaper'
            }
            Remove-ItemProperty -LiteralPath $backgroundKey -Name $ownerValue
        }
        return
    }

    if (($null -ne $desktop.Wallpaper -and $desktop.Wallpaper -ne $managedImage) -or
        ($null -ne $desktop.WallpaperStyle -and ($desktop.Wallpaper -ne $managedImage -or $desktop.WallpaperStyle -ne '4')) -or
        ($null -ne $background.NoChangingWallPaper -and $background.NoChangingWallPaper -ne 1)) {
        throw 'An existing wallpaper policy conflicts with WallpaperWizard. Review that policy before enabling the local lock.'
    }

    if (-not $desktop) { New-Item -Path $desktopKey -Force | Out-Null }
    if (-not $background) { New-Item -Path $backgroundKey -Force | Out-Null }
    New-ItemProperty -LiteralPath $desktopKey -Name 'Wallpaper' -PropertyType String -Value $managedImage -Force | Out-Null
    New-ItemProperty -LiteralPath $desktopKey -Name 'WallpaperStyle' -PropertyType String -Value '4' -Force | Out-Null
    if ($null -eq $background.NoChangingWallPaper) {
        New-ItemProperty -LiteralPath $backgroundKey -Name $ownerValue -PropertyType DWord -Value 1 -Force | Out-Null
        New-ItemProperty -LiteralPath $backgroundKey -Name 'NoChangingWallPaper' -PropertyType DWord -Value 1 -Force | Out-Null
    }
}

function Update-Profile {
    param([string]$Sid, [string]$ProfilePath)

    if ($Sid -and (Test-Path -LiteralPath "Registry::HKEY_USERS\$Sid")) {
        Set-ProfilePolicy -HiveName $Sid
        return
    }

    $hive = Join-Path $ProfilePath 'NTUSER.DAT'
    if (-not (Test-Path -LiteralPath $hive -PathType Leaf)) {
        throw "The registry hive $hive could not be found."
    }
    $mount = "WW_Lock_$([Guid]::NewGuid().ToString('N'))"
    & reg.exe load "HKU\$mount" $hive | Out-Null
    if ($LASTEXITCODE -ne 0) {
        if ($Sid -and (Test-Path -LiteralPath "Registry::HKEY_USERS\$Sid")) {
            Set-ProfilePolicy -HiveName $Sid
            return
        }
        throw "Could not load $hive."
    }
    try {
        Set-ProfilePolicy -HiveName $mount
    } finally {
        [GC]::Collect()
        [GC]::WaitForPendingFinalizers()
        & reg.exe unload "HKU\$mount" | Out-Null
        if ($LASTEXITCODE -ne 0) { throw "Could not unload HKU\$mount." }
    }
}

$principal = [Security.Principal.WindowsPrincipal]::new([Security.Principal.WindowsIdentity]::GetCurrent())
if (-not $principal.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) {
    throw 'Open Windows PowerShell with Run as administrator, then run this again.'
}

if ($Unlock) {
    $queuedPolicy = Join-Path $env:ProgramFiles 'WallpaperWizard\pending-wallpaper-lock.ps1'
    if (Test-Path -LiteralPath $queuedPolicy -PathType Leaf) { Remove-Item -LiteralPath $queuedPolicy -Force }
}

$ithelpdesk = Get-LocalUser -Name 'ithelpdesk' -ErrorAction SilentlyContinue
$exemptSid = if ($ithelpdesk) { $ithelpdesk.SID.Value }
$profiles = @(Get-CimInstance Win32_UserProfile | Where-Object {
    -not $_.Special -and $_.SID -match '^(S-1-5-21-|S-1-12-1-)' -and $_.LocalPath
})
if (-not $Unlock) {
    if (-not $exemptSid -or -not ($profiles | Where-Object SID -eq $exemptSid)) {
        throw 'Sign in to Windows once as the local ithelpdesk account to create its exempt profile, then rerun this script.'
    }
    if (-not (Test-Path -LiteralPath $managedImage -PathType Leaf)) {
        throw 'Push a wallpaper to this PC from the updated WallpaperWizard dashboard, then rerun this script.'
    }
}

$profileList = 'HKLM:\SOFTWARE\Microsoft\Windows NT\CurrentVersion\ProfileList'
$defaultProfile = (Get-ItemProperty -LiteralPath $profileList -Name Default).Default
$targets = @($profiles | Where-Object { $_.SID -ne $exemptSid })
$targets += @{ SID = ''; LocalPath = $defaultProfile }
$failures = 0
foreach ($profile in $targets) {
    try {
        Update-Profile -Sid $profile.SID -ProfilePath $profile.LocalPath
        Write-Host "Updated wallpaper policy for $($profile.LocalPath)."
    } catch {
        $failures++
        Write-Warning "$($profile.LocalPath): $($_.Exception.Message)"
    }
}

if ($failures) { throw "Wallpaper policy failed for $failures profile(s). Fix the warnings and rerun the script." }
$status = if ($Unlock) { 'removed' } else { 'enabled' }
Write-Host "WallpaperWizard wallpaper lock $status. Sign out and back in to load the updated policy." -ForegroundColor Green
if (-not $Unlock) { Write-Host 'Test Personalization as a standard user. The local ithelpdesk profile is exempt.' }
