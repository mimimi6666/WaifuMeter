$ErrorActionPreference='Stop'
. "$PSScriptRoot\arm-env.ps1"
Set-Location "$armroot\wd24fw\firmware"
$env:RUSTFLAGS=$env:RUSTFLAGS.Replace('arm041=dm40','wd24fw=dm40')
$env:DM40_VERSION_SUFFIX='-wd24'
$env:CARGO_TARGET_DIR="$armroot\wd24target"
$f=Get-ChildItem -Path "$env:CARGO_HOME\registry\src" -Directory | Select-Object -First 1
$env:RUSTFLAGS+=" --remap-path-prefix=$($f.FullName)=crates -C llvm-args=-enable-machine-outliner=always -C llvm-args=-machine-outliner-reruns=0 -C llvm-args=-inline-threshold=0 -C link-arg=--icf=all -C link-arg=-Map=wd24.map"

$ErrorActionPreference='Continue'
cargo build --release -Zbuild-std=core --locked --offline 2>&1 | Out-File -Encoding utf8 "$armroot\wd24build.log"
$rc=$LASTEXITCODE
Get-Content "$armroot\wd24build.log" -Tail 10 | ForEach-Object { $_.ToString().Substring(0,[math]::Min(198,$_.Length)) }
if($rc -eq 0){& $py "$armroot\arm-check.py" wd24 > "$armroot\wd24checks.log";$rc=$LASTEXITCODE; Get-Content "$armroot\wd24checks.log" -First 6}
if($rc){exit $rc}
$ErrorActionPreference='Stop'

$elf="$env:CARGO_TARGET_DIR\thumbv7em-none-eabihf\release\opendm40"
llvm-nm.exe -n --demangle -S $elf|Out-File -Encoding ascii "$armroot\wd24-nm9.txt"
llvm-nm.exe $elf|Select-String '__image_end|__b_end|__sram_bss_end|__a2_end'
