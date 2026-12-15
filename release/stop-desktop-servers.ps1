# Stop only identifiable Sabadchin Python servers before starting a new copy.
param(
    [int[]]$Ports = @(8765, 8766),
    [int]$LaunchPort = 8765
)
$ErrorActionPreference = 'Stop'
try {
    $Ports = @($Ports + $LaunchPort | Sort-Object -Unique)
    $listeners = @(Get-NetTCPConnection -State Listen | Where-Object { $_.LocalPort -in $Ports })
    foreach ($group in ($listeners | Group-Object OwningProcess)) {
        $ownerId = [int]$group.Name
        $process = Get-Process -Id $ownerId -ErrorAction SilentlyContinue
        if (-not $process) { continue }
        $info = Get-CimInstance Win32_Process -Filter "ProcessId = $ownerId"
        # Require the actual Python module invocation, not merely a Python
        # executable or a process listening on a familiar port.
        if (-not $info -or $info.Name -notmatch '^python(?:w|[0-9.]*)?\.exe$' -or
            $info.CommandLine -notmatch '(?:^|\s)-m\s+(?:"cartoptimizer"|cartoptimizer)(?=\s|$)') {
            Write-Host "Leaving unrelated or unidentified listener PID $ownerId running."
            continue
        }
        # Recheck the process identity and listener ownership before stopping.
        $current = Get-Process -Id $ownerId -ErrorAction SilentlyContinue
        if (-not $current -or $current.StartTime -ne $process.StartTime) { continue }
        $stillListening = @(Get-NetTCPConnection -State Listen | Where-Object {
            $_.OwningProcess -eq $ownerId -and $_.LocalPort -in $Ports
        })
        if (-not $stillListening) { continue }
        Write-Host "Stopping previous Sabadchin server (PID $ownerId)."
        Stop-Process -InputObject $current -ErrorAction Stop
        if (-not $current.WaitForExit(5000)) {
            throw "Previous Sabadchin server PID $ownerId did not exit."
        }
    }
    $occupied = @(Get-NetTCPConnection -State Listen | Where-Object { $_.LocalPort -eq $LaunchPort })
    if ($occupied) {
        throw "Port $LaunchPort is still occupied. Close the owning application manually; no unidentified process was terminated."
    }
} catch {
    Write-Host "Sabadchin server cleanup failed: $($_.Exception.Message)"
    exit 1
}
