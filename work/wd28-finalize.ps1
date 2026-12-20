$ErrorActionPreference='Stop'
. "$PSScriptRoot\arm-env.ps1"
$env:CARGO_TARGET_DIR="$armroot\wd28target"
Set-Location "$armroot\wd28fw\firmware"
$elf="$env:CARGO_TARGET_DIR\thumbv7em-none-eabihf\release\opendm40"
if ((Get-ChildItem src -File|Where-Object {$_.LastWriteTime -gt (Get-Item $elf).LastWriteTime})){throw 'source newer than ELF'}
$symbols=(& llvm-nm.exe $elf| Select-String '__b_end|__image_end|__sram_bss_end|__a2_end|__bss_end')
$symbols|ForEach-Object {$_.Line}
& $py "$armroot\arm-check.py" wd28 > "$armroot\wd28checks.log"
if ($LASTEXITCODE){throw 'native checks'}
Get-Content "$armroot\wd28checks.log" |Select-String 'headroom'
Set-Location "$armroot\arm-check-wd28"
& $py "../wd28fw/stock/dm40fw.py" pack --pad body.raw DM40WD28.BIN
if ($LASTEXITCODE){throw 'packing'}
& $py "../wd28fw/stock/dm40fw.py" info DM40WD28.BIN
if ($LASTEXITCODE){throw 'info'}
& $py "../wd28fw/stock/dm40fw.py" unpack DM40WD28.BIN decoded.raw
if ($LASTEXITCODE){throw 'decode'}
& $py -c "import pathlib as p,hashlib as h;a,b,c=[p.Path(x).read_bytes() for x in ['body.raw','decoded.raw','DM40WD28.BIN']];assert len(b)<=0x9c000 and len(c)%128==0 and b==a.ljust(len(b),b'\xff') and b'0.4.1-wd28' in b and b[0x4000:0x4010]==b'\xff'*16;print(len(c),h.sha256(c).hexdigest());print(h.sha256(p.Path('../WDANIM.DAT').read_bytes()).hexdigest())"
if ($LASTEXITCODE){throw 'roundtrip'}
Set-Location $armroot

& $py pa5-elf.py $elf | Tee-Object -FilePath wd28-elf.log
if($LASTEXITCODE){throw "ELF validation"}