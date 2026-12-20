# Run the actual harmonic DSP and CSV modules on synthesized samples only.
$ErrorActionPreference='Stop'
. "$PSScriptRoot\arm-env.ps1"
Set-Location $armroot
$dir=Join-Path $armroot 'wd28-dsp-host'
[void][IO.Directory]::CreateDirectory($dir)
foreach ($case in 'wd28-dsp','wd28-phase','wd28-harm-csv') {
    $exe=Join-Path $dir "$case.exe"
    & rustc.exe --edition 2021 --cfg test -C opt-level=1 "$case.rs" -o $exe
    if ($LASTEXITCODE) { throw "Compilation failed for $case" }
    & $exe
    if ($LASTEXITCODE) { throw "Failed $case" }
}
