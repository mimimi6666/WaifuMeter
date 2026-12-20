$ErrorActionPreference='Stop'
. "$PSScriptRoot\arm-env.ps1"
Set-Location "$armroot\wd28fw\firmware"
$env:RUSTFLAGS=$env:RUSTFLAGS.Replace('arm041=dm40','wd28fw=dm40')
$env:DM40_VERSION_SUFFIX='-wd28'
$env:CARGO_TARGET_DIR="$armroot\wd28target"
$f=Get-ChildItem -Path "$env:CARGO_HOME\registry\src" -Directory | Select-Object -First 1
$env:RUSTFLAGS+=" --remap-path-prefix=$($f.FullName)=crates -C llvm-args=-enable-machine-outliner=never -C llvm-args=-machine-outliner-reruns=0 -C llvm-args=-inline-threshold=0 -C llvm-args=-apply-ext-tsp-for-size -C link-arg=--icf=all -C link-arg=-Map=wd28.map"

$ErrorActionPreference='Continue'
cargo rustc -Zjson-target-spec --target "$armroot\wd28fw\thumbv7em-none-eabihf.json" --release -Zbuild-std=core --locked --offline -- -C llvm-args=-enable-ipra -C llvm-args=-hoist-common-insts -C llvm-args=-tail-merge-size=2 -C llvm-args=-tail-merge-threshold=500 -C llvm-args=-branch-folder-hoist-common-code 2>&1 | Out-File -Encoding utf8 "$armroot\wd28build.log"
$rc=$LASTEXITCODE
Get-Content "$armroot\wd28build.log" -Tail 10 | ForEach-Object { $_.ToString().Substring(0,[math]::Min(198,$_.Length)) }
if($rc -eq 0){& $py "$armroot\arm-check.py" wd28 > "$armroot\wd28checks.log";$rc=$LASTEXITCODE; Get-Content "$armroot\wd28checks.log" -First 6}
if($rc){exit $rc}
$ErrorActionPreference='Stop'

$elf="$env:CARGO_TARGET_DIR\thumbv7em-none-eabihf\release\opendm40"
llvm-nm.exe -n --demangle -S $elf|Out-File -Encoding ascii "$armroot\wd28-nm9.txt"
llvm-nm.exe $elf|Select-String '__image_end|__b_end|__sram_bss_end|__a2_end'
