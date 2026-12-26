# Compiles ScreenDiveNative.cs into engine/screendive-native.exe using built-in Windows .NET Framework csc.exe
# Requires zero external SDKs or Python dependencies.

$ErrorActionPreference = "Stop"
$scriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$srcFile = Join-Path $scriptDir "ScreenDiveNative.cs"
$outFile = Join-Path $scriptDir "screendive-native.exe"

$csc = "C:\Windows\Microsoft.NET\Framework64\v4.0.30319\csc.exe"
if (-not (Test-Path $csc)) {
    throw "csc.exe not found at $csc"
}

$fx = "C:\Windows\Microsoft.NET\Framework64\v4.0.30319"
$wpf = Join-Path $fx "WPF"
$winmdDir = "C:\Windows\System32\WinMetadata"
$speechDll = Join-Path $wpf "System.Speech.dll"

# Collect WinRT metadata references if available (for offline Windows.Media.Ocr)
$refs = @(
    "$fx\System.dll",
    "$fx\System.Core.dll",
    "$fx\System.Drawing.dll",
    "$fx\System.Windows.Forms.dll",
    "$fx\System.Web.Extensions.dll",
    "$fx\System.Xml.dll",
    "$fx\System.Runtime.WindowsRuntime.dll",
    "$wpf\UIAutomationClient.dll",
    "$wpf\UIAutomationTypes.dll",
    "$wpf\WindowsBase.dll"
)

$winmds = @(
    "Windows.Foundation.winmd",
    "Windows.Globalization.winmd",
    "Windows.Graphics.winmd",
    "Windows.Media.winmd",
    "Windows.Storage.winmd"
)

$defines = @()
if (Test-Path $speechDll) {
    $refs += $speechDll
    $defines += "/define:HAS_SPEECH"
}
$hasWinOcr = $true
foreach ($wm in $winmds) {
    $wmPath = Join-Path $winmdDir $wm
    if (Test-Path $wmPath) {
        $refs += $wmPath
    } else {
        $hasWinOcr = $false
    }
}
if ($hasWinOcr -and (Test-Path "$fx\System.Runtime.WindowsRuntime.dll")) {
    $defines += "/define:HAS_WINRT_OCR"
}

# Build reference flags
$argsList = @(
    "/nologo",
    "/target:exe",
    "/optimize+",
    "/platform:x64",
    "/unsafe+",
    "/out:$outFile"
)
$argsList += $defines
foreach ($r in $refs) {
    if (Test-Path $r) {
        $argsList += "/reference:$r"
    }
}

# System.Runtime facade if present (needed by WinRT Task / AsTask bridge on .NET 4.x)
$facades = Join-Path $fx "System.Runtime.dll"
if (Test-Path $facades) { $argsList += "/reference:$facades" }
$facadeTask = Join-Path $fx "System.Threading.Tasks.dll"
if (Test-Path $facadeTask) { $argsList += "/reference:$facadeTask" }
$facadeIo = Join-Path $fx "System.IO.dll"
if (Test-Path $facadeIo) { $argsList += "/reference:$facadeIo" }
$facadeInterop = Join-Path $fx "System.Runtime.InteropServices.WindowsRuntime.dll"
if (Test-Path $facadeInterop) { $argsList += "/reference:$facadeInterop" }

$argsList += $srcFile

Write-Host "Compiling ScreenDiveNative.cs (HAS_WINRT_OCR=$hasWinOcr)..."
& $csc $argsList
if ($LASTEXITCODE -ne 0) {
    Write-Warning "WinRT OCR compile returned $LASTEXITCODE; retrying without HAS_WINRT_OCR fallback..."
    $fallbackArgs = $argsList | Where-Object { $_ -ne "/define:HAS_WINRT_OCR" -and -not $_.EndsWith(".winmd") -and -not $_.EndsWith("WindowsRuntime.dll") }
    & $csc $fallbackArgs
    if ($LASTEXITCODE -ne 0) {
        throw "Compilation failed with exit code $LASTEXITCODE"
    }
}

Write-Host "Built $outFile ($((Get-Item $outFile).Length) bytes)"
