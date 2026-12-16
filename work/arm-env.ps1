$ErrorActionPreference='Stop'
$armroot=$PSScriptRoot
$toolroot=$env:WAIFUMETER_TOOLROOT
if (!$toolroot){$toolroot=$armroot}
$env:RUSTUP_HOME="$toolroot\arm-rustup"
$env:CARGO_HOME="$toolroot\arm-cargo"
$env:TEMP="$armroot"
$env:TMP="$armroot"
$env:DM40_LLVMBIN="$toolroot\rust-local\lib\rustlib\x86_64-pc-windows-gnu\bin"
$env:Path="$toolroot\rust-local\bin;$env:DM40_LLVMBIN;$env:Path"
$env:PYTHONUTF8='1'
$env:PYTHONDONTWRITEBYTECODE='1'
$py=$env:WAIFUMETER_PYTHON
if (!$py){$py=(Get-Command python -CommandType Application|Select-Object -First 1).Source}
$env:CARGO_TARGET_DIR="$armroot\arm-target"
$env:CARGO_NET_RETRY='2'
$env:CARGO_HTTP_TIMEOUT='35'
$env:CARGO_HTTP_MULTIPLEXING='false'
$env:RUSTC_BOOTSTRAP=1
$env:RUSTFLAGS="-Zlocation-detail=none -Zunstable-options -Cpanic=immediate-abort -C link-arg=-Tlink-native.x -C target-cpu=cortex-m4 --remap-path-prefix=$armroot\arm041=dm40 --remap-path-prefix=$toolroot\rust-local=rustup --remap-path-prefix=$env:CARGO_HOME=cargo"
Set-Location "$armroot\wd21fw\firmware"
