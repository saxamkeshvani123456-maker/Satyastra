param(
    [Parameter(Mandatory)]
    [ValidateSet('Backend', 'Frontend')]
    [string]$Component
)

$ErrorActionPreference = 'Stop'
$root = $PSScriptRoot
$python = Join-Path $root '.venv\Scripts\python.exe'
$port = if ($Component -eq 'Backend') { 8000 } else { 5173 }
$mutex = [Threading.Mutex]::new($false, "Local\Satyastra-dev-$port")
$ownsLock = $false
$originalOcr = $env:TESSERACT_CMD

try {
    try { $ownsLock = $mutex.WaitOne(0) } catch [Threading.AbandonedMutexException] { $ownsLock = $true }
    if (-not $ownsLock) { throw "The Satyastra launcher already owns port $port. Stop it with Ctrl+C in its terminal before restarting." }

    $listeners = [Net.NetworkInformation.IPGlobalProperties]::GetIPGlobalProperties().GetActiveTcpListeners()
    if ($listeners.Port -contains $port) {
        $owners = Get-NetTCPConnection -State Listen -LocalPort $port -ErrorAction SilentlyContinue |
            Select-Object -ExpandProperty OwningProcess -Unique
        foreach ($ownerId in $owners) {
            $owner = Get-CimInstance Win32_Process -Filter "ProcessId = $ownerId" -ErrorAction SilentlyContinue
            if (-not $owner) { continue }
            $parent = Get-CimInstance Win32_Process -Filter "ProcessId = $($owner.ParentProcessId)" -ErrorAction SilentlyContinue
            $known = ($owner.CommandLine -match '\bweb_app\.py\b' -and $parent.ExecutablePath -eq $python) -or
                ($owner.CommandLine -match '\bvite(?:\.js)?\b' -and $owner.CommandLine.Contains($root))
            $label = if ($known) { 'Satyastra' } else { 'owner unconfirmed' }
            Write-Host "Port $port is held by PID $ownerId ($($owner.Name), $label)."
        }
        throw "Port $port is occupied. Stop the intended server from its own terminal and rerun this command. No process was stopped."
    }

    Push-Location -LiteralPath $root
    try {
        if ($Component -eq 'Backend') {
            if (-not (Test-Path -LiteralPath $python -PathType Leaf)) { throw 'The project .venv is missing. See the Python 3.11 setup in README.md.' }
            if (-not $env:TESSERACT_CMD -and -not (Get-Command tesseract -ErrorAction SilentlyContinue)) {
                # Keep any root .env setting private and prefer it to the local portable fallback.
                $hasOcrSetting = 'from dotenv import dotenv_values; print(bool(dotenv_values(".env").get("TESSERACT_CMD")))' |
                    & $python -B -
                if ($LASTEXITCODE -ne 0) { throw 'Could not read local OCR configuration.' }
                $portable = Join-Path $root 'output\integration-runtime\tesseract\tesseract.exe'
                if ($hasOcrSetting -eq 'False' -and (Test-Path -LiteralPath $portable -PathType Leaf)) {
                    $env:TESSERACT_CMD = $portable
                }
            }
            & $python -B web_app.py
        } else {
            & npm.cmd run dev --prefix frontend -- --host localhost --port $port --strictPort
        }
        if ($LASTEXITCODE -ne 0) { throw "The $Component server exited with code $LASTEXITCODE." }
    } finally {
        Pop-Location
    }
} finally {
    $env:TESSERACT_CMD = $originalOcr
    if ($ownsLock) { $mutex.ReleaseMutex() }
    $mutex.Dispose()
}
