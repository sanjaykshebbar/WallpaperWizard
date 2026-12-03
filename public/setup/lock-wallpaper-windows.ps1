# WallpaperWizard v1.5.0 preview. Desktop wallpaper locking is work in progress.
# Description: Apply the Windows wallpaper-change policy to local user profiles.
#   Applies the "Prevent changing desktop background" policy to every local user EXCEPT ithelpdesk,
#   for existing profiles and for any profile created later. Run elevated. Use -Unlock to reverse it.
# Usage:  powershell -ExecutionPolicy Bypass -File lock-wallpaper-windows.ps1 [-Unlock]
param([switch]$Unlock)
$ErrorActionPreference = 'Stop'
$policyPath = 'Software\Microsoft\Windows\CurrentVersion\Policies\ActiveDesktop'

# Must be an administrator, or we cannot write other users' hives.
$principal = [Security.Principal.WindowsPrincipal]::new([Security.Principal.WindowsIdentity]::GetCurrent())
if (-not $principal.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) {
    throw 'Open Windows PowerShell with "Run as administrator", then run this again.'
}

$ithelpdesk = Get-LocalUser -Name 'ithelpdesk' -ErrorAction SilentlyContinue
if (-not $ithelpdesk) { throw 'No local .\ithelpdesk account found. Create it (WallpaperWizard setup) before locking.' }
$exemptSid = $ithelpdesk.SID.Value

# Set (or clear) NoChangingWallPaper under one loaded user hive, addressed as HKEY_USERS\<sid-or-temp-name>.
function Set-WallpaperLock {
    param([string]$HiveName)
    $key = "Registry::HKEY_USERS\$HiveName\$policyPath"
    if ($Unlock) {
        if (Test-Path -LiteralPath $key) {
            Remove-ItemProperty -LiteralPath $key -Name 'NoChangingWallPaper' -ErrorAction SilentlyContinue
        }
    } else {
        if (-not (Test-Path -LiteralPath $key)) { New-Item -Path $key -Force | Out-Null }
        New-ItemProperty -LiteralPath $key -Name 'NoChangingWallPaper' -PropertyType DWord -Value 1 -Force | Out-Null
    }
}

# Apply to a profile whose hive may be loaded (user signed in) or offline (load NTUSER.DAT, then unload).
function Lock-Profile {
    param([string]$Sid, [string]$ProfilePath)
    if (Test-Path -LiteralPath "Registry::HKEY_USERS\$Sid") {
        Set-WallpaperLock -HiveName $Sid
        return
    }
    $dat = Join-Path $ProfilePath 'NTUSER.DAT'
    if (-not (Test-Path -LiteralPath $dat)) { return }
    $temp = "WW_Lock_$([Guid]::NewGuid().ToString('N'))"
    & reg.exe load "HKU\$temp" "$dat" | Out-Null
    if ($LASTEXITCODE -ne 0) { Write-Host "  Skipped $ProfilePath (hive in use)." -ForegroundColor Yellow; return }
    try { Set-WallpaperLock -HiveName $temp }
    finally { [GC]::Collect(); & reg.exe unload "HKU\$temp" | Out-Null }
}

$action = if ($Unlock) { 'Unlocking' } else { 'Locking' }
Write-Host "$action desktop wallpaper for all users except .\ithelpdesk ..." -ForegroundColor Cyan

# 1) Every real user profile on this PC (SID S-1-5-21-*), except ithelpdesk.
$profiles = Get-CimInstance Win32_UserProfile |
    Where-Object { $_.SID -like 'S-1-5-21-*' -and $_.SID -ne $exemptSid -and $_.LocalPath }
foreach ($p in $profiles) {
    Write-Host "  $($p.LocalPath)"
    Lock-Profile -Sid $p.SID -ProfilePath $p.LocalPath
}

# 2) The Default profile, so users created later inherit the same lock.
Lock-Profile -Sid '__default__' -ProfilePath (Join-Path $env:SystemDrive 'Users\Default')

Write-Host ''
if ($Unlock) {
    Write-Host 'Done. Any user can change their wallpaper again.' -ForegroundColor Green
} else {
    Write-Host 'Done. The wallpaper-change policy takes effect at each affected user''s next sign-in.' -ForegroundColor Green
    Write-Host 'A local administrator can still override this; keep the Administrators group limited to IT.'
}
