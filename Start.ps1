param(
    [ValidateSet('Quality','Fast','CPU')][string]$Mode = 'Quality',
    [switch]$DebugEngine,
    [switch]$InstallRuntimeOnly,
    [switch]$DisableCpuFallback,
    [ValidateRange(0,8192)][int]$GpuReserveMiB = 1024
)
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
Set-Location -LiteralPath $PSScriptRoot
$root = $PSScriptRoot
$engineRoot = Join-Path $root 'engine'
$modelRoot = Join-Path $root 'models'
$local = Join-Path $root 'local'
New-Item -ItemType Directory -Force -Path $engineRoot,$modelRoot,$local | Out-Null
function Get-LaunchProfile([string]$LaunchMode) {
    if ($LaunchMode -eq 'Quality') {
        return @{
            Repo = 'tencent/Hy-MT3-7B-GGUF'
            File = 'Hy-MT3-7B-Q4_K_M.gguf'
            Alias = 'koto-quality-7b'
            SizeLabel = '5.15 GB'
        }
    }
    return @{
        Repo = 'tencent/Hy-MT3-1.8B-GGUF'
        File = 'Hy-MT3-1.8B-Q8_0.gguf'
        Alias = 'koto-fast-1.8b'
        SizeLabel = '1.91 GB'
    }
}
$backend = if ($Mode -eq 'CPU') { 'cpu' } else { 'vulkan' }
$engineTag = 'b13043'
function Find-Engine([string]$Path) {
    if (-not (Test-Path -LiteralPath $Path -PathType Container)) { return $null }
    $required = @('llama-server-impl.dll','llama-common.dll','mtmd.dll','llama.dll',
                  'ggml.dll','ggml-base.dll','ggml-cpu-x64.dll','libomp.dll')
    if ($backend -eq 'vulkan') { $required += 'ggml-vulkan.dll' }
    foreach ($name in @('llama-server.exe','llama.exe')) {
        $dependencies = $required
        if ($name -eq 'llama.exe') {
            $dependencies += @('llama-cli-impl.dll','llama-completion-impl.dll','llama-bench-impl.dll',
                               'llama-batched-bench-impl.dll','llama-fit-params-impl.dll',
                               'llama-quantize-impl.dll','llama-perplexity-impl.dll')
        }
        foreach ($candidate in (Get-ChildItem -LiteralPath $Path -Recurse -File -Filter $name)) {
            $directory = $candidate.DirectoryName
            $missing = @($dependencies | Where-Object {
                -not (Test-Path -LiteralPath (Join-Path $directory $_) -PathType Leaf)
            })
            if ($missing.Count -eq 0) { return $candidate }
        }
    }
    return $null
}
function Confirm-Download([string]$Message) {
    Write-Host $Message -ForegroundColor Cyan
    if ((Read-Host 'Download now? (Y/N)') -notmatch '^[Yy]$') { throw 'Download cancelled by user.' }
}
function Get-Engine {
    $binRoot = Join-Path $engineRoot $backend
    $managedBin = Join-Path $binRoot $engineTag
    $existing = Find-Engine $managedBin
    if (-not $existing) { $existing = Find-Engine $binRoot }
    if ($existing) { return $existing }

    $assetName = "llama-$engineTag-bin-win-$backend-x64.zip"
    $expectedHashes = @{
        vulkan = 'd5a066fc096a97da4e26a37050bdcdaa18404f596dc59d147a771db0be13fc87'
        cpu    = 'cda6bd83045242f4d1490bc7ff7bf44720db61e71175d23a67c7a86cc5d57886'
    }
    $expected = $expectedHashes[$backend]
    $cachedZip = Join-Path $engineRoot $assetName
    $stage = Join-Path $engineRoot ('.extract-' + [Guid]::NewGuid().ToString('N'))
    try {
        $zip = $cachedZip
        if (-not (Test-Path -LiteralPath $cachedZip -PathType Leaf) -or
            (Get-FileHash -LiteralPath $cachedZip -Algorithm SHA256).Hash -ne $expected) {
            Confirm-Download "Install official llama.cpp Windows x64 $backend build $engineTag from github.com/ggml-org/llama.cpp?"
            New-Item -ItemType Directory -Path $stage | Out-Null
            $zip = Join-Path $stage $assetName
            $url = "https://github.com/ggml-org/llama.cpp/releases/download/$engineTag/$assetName"
            & curl.exe --disable --fail --location --proto '=https' --proto-redir '=https' --retry 2 --output $zip $url
            if ($LASTEXITCODE -ne 0) { throw "Runtime download failed (curl $LASTEXITCODE). Run again or see README for manual installation." }
        }
        if ((Get-FileHash -LiteralPath $zip -Algorithm SHA256).Hash -ne $expected) {
            throw 'Runtime ZIP SHA-256 mismatch. Run again to download a fresh copy.'
        }
        Write-Host 'Runtime ZIP SHA-256 verified.' -ForegroundColor Green
        $payload = Join-Path $stage 'payload'
        Expand-Archive -LiteralPath $zip -DestinationPath $payload
        if (-not (Find-Engine $payload)) { throw 'The verified runtime ZIP is missing the server or its required DLLs.' }
        New-Item -ItemType Directory -Force -Path $binRoot | Out-Null
        if (Test-Path -LiteralPath $managedBin) {
            $backup = Join-Path $engineRoot (".incomplete-$backend-" + [Guid]::NewGuid().ToString('N'))
            Move-Item -LiteralPath $managedBin -Destination $backup
            Write-Host "Previous incomplete runtime saved to $backup"
        }
        [IO.Directory]::Move($payload, $managedBin)
        $found = Find-Engine $managedBin
        if (-not $found) { throw 'Runtime installation failed: executable or DLLs not found.' }
        return $found
    } finally {
        if (Test-Path -LiteralPath $stage) { Remove-Item -LiteralPath $stage -Recurse -Force }
    }
}
function Confirm-EngineReady([IO.FileInfo]$Executable) {
    $probe = Join-Path $local ('.device-' + [Guid]::NewGuid().ToString('N'))
    $stdout = "$probe.out"
    $stderr = "$probe.err"
    $deviceArgs = if ($Executable.Name -eq 'llama.exe') { @('serve','--list-devices') } else { @('--list-devices') }
    try {
        $process = Start-Process -FilePath $Executable.FullName -ArgumentList $deviceArgs -WorkingDirectory $Executable.DirectoryName -RedirectStandardOutput $stdout -RedirectStandardError $stderr -Wait -PassThru -NoNewWindow
        try {
            $devices = Get-Content -LiteralPath $stdout -Raw
            if ($process.ExitCode -ne 0) {
                $diagnostics = Get-Content -LiteralPath $stderr -Raw
                throw "Runtime check failed (exit $($process.ExitCode)). Check the Microsoft Visual C++ x64 runtime and see README. $diagnostics"
            }
            if ($backend -eq 'vulkan' -and $devices -notmatch '(?m)^\s*Vulkan\d+:') {
                $diagnostics = Get-Content -LiteralPath $stderr -Raw
                Write-Warning "Vulkan device not found. $diagnostics"
                return $false
            }
            if ($DebugEngine) { Write-Host $devices }
            return $true
        } finally {
            $process.Dispose()
        }
    } finally {
        Remove-Item -LiteralPath $stdout,$stderr -Force -ErrorAction SilentlyContinue
    }
}
function Get-ModelFile([hashtable]$Launch) {
    $repo = $Launch.Repo
    $file = $Launch.File
    $approx = $Launch.SizeLabel
    $modelPath = Join-Path $modelRoot $file
    $metaPath = "$modelPath.verified.json"
    if ((Test-Path -LiteralPath $modelPath) -and (Test-Path -LiteralPath $metaPath)) {
        $meta = Get-Content -LiteralPath $metaPath -Raw | ConvertFrom-Json
        if ($meta.repo -eq $repo -and $meta.file -eq $file -and $meta.sha256 -match '^[0-9a-fA-F]{64}$' -and (Get-Item -LiteralPath $modelPath).Length -eq [long]$meta.size) {
            Write-Host 'Checking cached model SHA-256 (offline)...'
            if ((Get-FileHash -LiteralPath $modelPath -Algorithm SHA256).Hash -eq $meta.sha256) { return $modelPath }
        }
        throw "Cached model failed verification. Remove the damaged $file and its .verified.json file, then run again."
    }
    Confirm-Download "Download official $repo ($approx)? A verified existing file can be imported without downloading."
    $info = Invoke-RestMethod -Uri "https://huggingface.co/api/models/$repo"
    $revision = [string]$info.sha
    if ($revision -notmatch '^[0-9a-fA-F]{40}$') { throw 'Unable to resolve a pinned model revision.' }
    $tree = Invoke-RestMethod -Uri "https://huggingface.co/api/models/$repo/tree/$revision"
    $matchesFile = @($tree | Where-Object { $_.path -eq $file })
    if ($matchesFile.Count -ne 1) { throw 'Official model file not found.' }
    $entry = $matchesFile[0]
    $sha = [string]$entry.lfs.oid
    $size = [long]$entry.size
    if ($sha -notmatch '^[0-9a-fA-F]{64}$' -or $size -le 0) { throw 'Official model SHA-256/size metadata missing; refusing unverified download.' }
    if (Test-Path -LiteralPath $modelPath) {
        $candidate = $modelPath
    } else {
        $candidate = "$modelPath.part"
        $url = "https://huggingface.co/$repo/resolve/$revision/$file"
        Write-Host "Downloading $file (resumable, $approx)..."
        if ((Test-Path -LiteralPath $candidate) -and (Get-Item -LiteralPath $candidate).Length -gt $size) { throw 'Partial file exceeds expected size; remove it and retry.' }
        if (-not (Test-Path -LiteralPath $candidate) -or (Get-Item -LiteralPath $candidate).Length -ne $size) {
            & curl.exe --disable --fail --location --proto '=https' --proto-redir '=https' --retry 2 --continue-at - --output $candidate $url
            if ($LASTEXITCODE -ne 0) { throw "Download failed (curl $LASTEXITCODE). Run again to resume; if resume fails, remove the .part file." }
        }
    }
    if ((Get-Item -LiteralPath $candidate).Length -ne $size) { throw 'Model size mismatch.' }
    Write-Host 'Verifying model SHA-256...'
    if ((Get-FileHash -LiteralPath $candidate -Algorithm SHA256).Hash -ne $sha) { throw 'Model SHA-256 mismatch. Remove the damaged model/part and retry.' }
    if ($candidate -ne $modelPath) { Move-Item -LiteralPath $candidate -Destination $modelPath }
    @{ repo=$repo; file=$file; revision=$revision; sha256=$sha; size=$size } | ConvertTo-Json | Set-Content -LiteralPath $metaPath -Encoding UTF8
    Write-Host 'Model verified.'
    return $modelPath
}
try {
    Write-Host "KOTO 0.2.1 | $Mode | $backend" -ForegroundColor Cyan
    # Prevent accidentally starting two large models at the same time.
    $mutex = New-Object -TypeName System.Threading.Mutex -ArgumentList @($false,'Local\KOTO-Translator-8765')
    try { $locked = $mutex.WaitOne(0) } catch [System.Threading.AbandonedMutexException] { $locked = $true }
    if (-not $locked) { throw 'KOTO is already running. Close the existing engine window first.' }
    try {
        $client = New-Object System.Net.Sockets.TcpClient
        try { $client.Connect('127.0.0.1',8765); $portUsed=$true } catch { $portUsed=$false } finally { $client.Close() }
        if ($portUsed) { throw 'Port 8765 is already in use. Close the existing local server first.' }
        $exe = Get-Engine
        if ($InstallRuntimeOnly) {
            Write-Host "Runtime files ready: $($exe.FullName)" -ForegroundColor Green
            return
        }
        if (-not (Confirm-EngineReady $exe)) {
            if ($DisableCpuFallback) { throw 'Vulkan device not found. Check the AMD driver or run Start-CPU.cmd.' }
            Write-Warning 'Starting the 1.8B model in CPU mode.'
            $Mode = 'CPU'
            $backend = 'cpu'
            $exe = Get-Engine
            $null = Confirm-EngineReady $exe
        }
        $launch = Get-LaunchProfile $Mode
        $model = Get-ModelFile $launch
        $keyPath = Join-Path $local 'connection-key.txt'
        if (-not (Test-Path -LiteralPath $keyPath)) {
            $bytes = New-Object byte[] 32
            $rng = [System.Security.Cryptography.RandomNumberGenerator]::Create()
            try { $rng.GetBytes($bytes) } finally { $rng.Dispose() }
            $key = [BitConverter]::ToString($bytes).Replace('-','').ToLowerInvariant()
            Set-Content -LiteralPath $keyPath -Value $key -Encoding ASCII
        }
        $key = (Get-Content -LiteralPath $keyPath -Raw).Trim()
        if ($key -notmatch '^[0-9a-f]{64}$') { throw 'Invalid local connection key. Delete local/connection-key.txt and restart.' }
        Write-Host 'Copy this LOCAL connection key into the KOTO Chrome panel (not an online API key):' -ForegroundColor Cyan
        Write-Host $key
        Write-Host 'Key file: local/connection-key.txt. Keep it private.'
        Write-Host 'Loading model. Check Connection in the KOTO side panel after loading.'
        Write-Host 'Close this window or press Ctrl+C to stop the model and free memory.'
        $argsList = @('-m',$model,'--alias',$launch.Alias,'--host','127.0.0.1','--port','8765','--api-key-file',$keyPath,'-c','4096','-np','1','-b','256','-ub','128','--jinja','--offline','--no-webui','--no-slots')
        if ($backend -eq 'cpu') {
            $argsList += @('--device','none','-ngl','0')
        } else {
            $argsList += @('-ngl','auto','--fit','on','--fit-target',[string]$GpuReserveMiB)
        }
        if (-not $DebugEngine) { $argsList += '--log-disable' } else { Write-Warning 'Debug logging enabled. Use non-sensitive test text only.' }
        if ($exe.Name -eq 'llama.exe') { $argsList = @('serve') + $argsList }
        Push-Location -LiteralPath $exe.DirectoryName
        try { & $exe.FullName @argsList; $exit = $LASTEXITCODE } finally { Pop-Location }
        if ($exit -ne 0) { throw "Engine exited with code $exit. Try Start-Fast.cmd or Start-CPU.cmd; for diagnostics use -DebugEngine." }
    } finally { if ($locked) { $mutex.ReleaseMutex() }; $mutex.Dispose() }
} catch {
    Write-Host "ERROR: $($_.Exception.Message)" -ForegroundColor Red
    exit 1
}
