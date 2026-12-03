# Description: Enable OpenSSH and advertise the WallpaperWizard Windows discovery marker.
# Run once in an elevated Windows PowerShell. The script contains no credentials.
param([string]$ServerAddress)

$ErrorActionPreference = 'Stop'
$activity = 'WallpaperWizard Windows setup v1.5.0'
$discoveryMarker = 'WW_WINDOWS_SHA256_7bd18925be67c4757a7dd7c9d4143179a406acd51120ae404b03a8c5d7daa69a'

function Show-WallpaperWizardStep {
    param([int]$Number, [string]$Message)
    Write-Host ("[{0}/4] {1}" -f $Number, $Message) -ForegroundColor Cyan
    Write-Progress -Activity $activity -Status $Message -PercentComplete (($Number - 1) * 25)
}

function Set-WallpaperWizardDiscoveryMarker {
    param([string]$Marker)

    $config = Join-Path $env:ProgramData 'ssh\sshd_config'
    $sshd = Join-Path $env:WINDIR 'System32\OpenSSH\sshd.exe'
    if (-not (Test-Path -LiteralPath $sshd -PathType Leaf)) {
        $sshd = (Get-Command sshd.exe -ErrorAction Stop).Source
    }
    if (-not (Test-Path -LiteralPath $config -PathType Leaf)) {
        throw 'OpenSSH did not create its default configuration. Ask your Windows administrator to review the sshd service.'
    }

    $effective = & $sshd -T -f $config
    if ($LASTEXITCODE -ne 0) { throw 'Could not read the active SSH configuration.' }
    $line = $effective | Where-Object { $_ -match '^versionaddendum\s+' } | Select-Object -First 1
    $addendum = ([string]$line -replace '^versionaddendum\s+', '').Trim()
    if (($addendum -split '\s+') -ccontains $Marker) { return }

    $setting = if ($addendum -and $addendum -ne 'none') { "$Marker $addendum" } else { $Marker }
    $candidate = "$config.wallpaperwizard-$([Guid]::NewGuid().ToString('N'))"
    $backup = "$candidate.bak"
    try {
        $original = [IO.File]::ReadAllText($config)
        $updated = "# WallpaperWizard discovery`r`nVersionAddendum $setting`r`n`r`n$original"
        [IO.File]::WriteAllText($candidate, $updated, [Text.UTF8Encoding]::new($false))
        Set-Acl -LiteralPath $candidate -AclObject (Get-Acl -LiteralPath $config)
        & $sshd -t -f $candidate
        if ($LASTEXITCODE -ne 0) { throw 'SSH rejected the proposed discovery setting. Check the sshd configuration.' }
        [IO.File]::Replace($candidate, $config, $backup)
        try {
            Restart-Service -Name sshd
        } catch {
            [IO.File]::WriteAllBytes($config, [IO.File]::ReadAllBytes($backup))
            Start-Service -Name sshd -ErrorAction SilentlyContinue
            throw
        }
        Remove-Item -LiteralPath $backup -ErrorAction SilentlyContinue
    } finally {
        Remove-Item -LiteralPath $candidate -ErrorAction SilentlyContinue
    }
}

function Set-WallpaperWizardFirewallRule {
    param([string]$RemoteAddress)

    $ruleName = 'WallpaperWizard-SSH-TCP'
    $parameters = @{
        Name = $ruleName
        Enabled = 'True'
        Direction = 'Inbound'
        Action = 'Allow'
        Protocol = 'TCP'
        LocalPort = 22
        RemoteAddress = $RemoteAddress
        Profile = 'Any'
    }
    if (Get-NetFirewallRule -Name $ruleName -ErrorAction SilentlyContinue) {
        Set-NetFirewallRule @parameters | Out-Null
    } else {
        New-NetFirewallRule @parameters -DisplayName 'WallpaperWizard SSH from server' | Out-Null
    }
    if (-not (Get-NetFirewallRule -PolicyStore ActiveStore -Name $ruleName -ErrorAction SilentlyContinue)) {
        throw 'Windows Firewall policy did not activate the WallpaperWizard rule. Ask your Windows administrator to allow TCP 22 from the WallpaperWizard server.'
    }
}

function Assert-WallpaperWizardSshBanner {
    param([string]$Marker)

    $listener = Get-NetTCPConnection -State Listen -LocalPort 22 -ErrorAction SilentlyContinue |
        Where-Object { $_.LocalAddress -match '^\d+\.\d+\.\d+\.\d+$' -and $_.LocalAddress -notmatch '^127\.' } |
        Select-Object -First 1
    if (-not $listener) {
        throw 'OpenSSH has no IPv4 listener on TCP 22. Check the sshd service and its ListenAddress and Port settings.'
    }

    $address = if ($listener.LocalAddress -eq '0.0.0.0') { '127.0.0.1' } else { $listener.LocalAddress }
    $client = [Net.Sockets.TcpClient]::new()
    try {
        $client.ReceiveTimeout = 5000
        if (-not $client.ConnectAsync($address, 22).Wait(5000)) {
            throw 'The local OpenSSH connection on TCP 22 timed out.'
        }
        $reader = [IO.StreamReader]::new($client.GetStream())
        $banner = $reader.ReadLine()
        if ($banner -cnotmatch '^SSH-(2\.0|1\.99)-OpenSSH_for_Windows_' -or ($banner -split '\s+') -cnotcontains $Marker) {
            throw 'The live OpenSSH banner is missing the WallpaperWizard discovery marker. Check which SSH configuration the sshd service is using.'
        }
    } finally {
        $client.Dispose()
    }
}

Write-Host $activity -ForegroundColor Cyan
Write-Host 'This prepares the PC for wallpaper management over SSH.'

try {
    Show-WallpaperWizardStep 1 'Checking administrator access'
    $identity = [Security.Principal.WindowsIdentity]::GetCurrent()
    $principal = [Security.Principal.WindowsPrincipal]::new($identity)
    if (-not $principal.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) {
        throw 'Open Windows PowerShell with Run as administrator, then run the setup command again.'
    }
    if ([string]::IsNullOrWhiteSpace($ServerAddress)) {
        $ServerAddress = Read-Host 'WallpaperWizard server IPv4 address'
    }
    $parsedAddress = $null
    if ($ServerAddress -notmatch '^\d{1,3}(\.\d{1,3}){3}$' -or
        -not [Net.IPAddress]::TryParse($ServerAddress, [ref]$parsedAddress) -or
        $parsedAddress.ToString() -ne $ServerAddress -or
        $parsedAddress.GetAddressBytes()[0] -eq 0 -or [Net.IPAddress]::IsLoopback($parsedAddress) -or
        $parsedAddress.GetAddressBytes()[0] -ge 224) {
        throw 'Enter the LAN IPv4 address of the WallpaperWizard server, such as 10.0.0.7.'
    }
    $deviceAdmin = Get-LocalUser -Name 'ithelpdesk' -ErrorAction SilentlyContinue
    if (-not $deviceAdmin -or -not $deviceAdmin.Enabled) {
        throw 'WallpaperWizard requires an enabled local account named .\ithelpdesk. Ask your Windows administrator to configure it, then run setup again.'
    }
    $adminMember = Get-LocalGroupMember -SID 'S-1-5-32-544' | Where-Object { $_.SID.Value -eq $deviceAdmin.SID.Value }
    if (-not $adminMember) {
        throw 'Add the local .\ithelpdesk account to the local Administrators group, then run setup again.'
    }
    Write-Host 'Confirmed .\ithelpdesk is a local administrator.'

    Show-WallpaperWizardStep 2 'Checking the OpenSSH Server feature'
    $feature = Get-WindowsCapability -Online -Name 'OpenSSH.Server*' | Select-Object -First 1
    if (-not $feature) { throw 'OpenSSH Server is unavailable. Check Windows Optional Features or ask your Windows administrator.' }
    if ($feature.State -ne 'Installed') {
        Write-Host 'Installing OpenSSH Server. Windows may take several minutes to download the feature.'
        $install = Add-WindowsCapability -Online -Name $feature.Name
        if ($install.RestartNeeded) { throw 'Restart Windows to finish installing OpenSSH Server, then run this setup again.' }
    } else {
        Write-Host 'OpenSSH Server is already installed.'
    }

    Show-WallpaperWizardStep 3 'Starting OpenSSH Server'
    Set-Service -Name sshd -StartupType Automatic
    Start-Service -Name sshd

    Show-WallpaperWizardStep 4 'Verifying the live SSH marker and configuring server access'
    Set-WallpaperWizardDiscoveryMarker -Marker $discoveryMarker
    if ((Get-Service -Name sshd).Status -ne 'Running') {
        throw 'OpenSSH Server did not start. Check the sshd service in Windows Services.'
    }
    Assert-WallpaperWizardSshBanner -Marker $discoveryMarker
    Set-WallpaperWizardFirewallRule -RemoteAddress $ServerAddress
    Write-Host "WallpaperWizard firewall rule allows TCP 22 from $ServerAddress."

    Write-Host ''
    Write-Host 'Windows setup complete.' -ForegroundColor Green
    Write-Host "Discovery marker: $discoveryMarker"
    Write-Host '1. In Dashboard > Push Settings, add this PC address or its network range and save.'
    Write-Host '2. Save the password for .\ithelpdesk in Push Settings.'
    Write-Host '3. In Dashboard > Devices, select Scan now and approve this PC.'
} catch {
    Write-Host ("Setup stopped. {0}" -f $_.Exception.Message) -ForegroundColor Red
    throw
} finally {
    Write-Progress -Activity $activity -Completed
}
