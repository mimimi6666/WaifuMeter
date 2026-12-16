from pathlib import Path
import sys,subprocess,os,hashlib
# Run v0.4.1 build.sh post-link checks on Windows with native .exe tool names.
root=Path(__file__).resolve().parent
elf=Path(os.environ["CARGO_TARGET_DIR"])/"thumbv7em-none-eabihf/release/opendm40"
llvm=Path(os.environ["DM40_LLVMBIN"])
stage=root/("arm-check-"+sys.argv[1]);stage.mkdir(exist_ok=True)
body=stage/"body.raw"
fw=stage/"reconstructed.pc-test"
def run(*args):
    return subprocess.run([str(a) for a in args],capture_output=True,text=True,encoding="utf8",errors='replace')
def check(*args):
    r=run(*args)
    print(r.stdout[:950])
    if r.returncode:
        print(r.stderr[:800]);raise SystemExit(r.returncode)
    return r.stdout
tools=Path("tools/stack-depth/stackdepth.py").read_text(encoding='utf8')
assert 'def tool(name):' in tools
script=stage/'depth.py';script.write_text(tools.replace('def tool(name):','def tool(name):\n    name += ".exe"'),encoding='utf8')
check(llvm/'llvm-objcopy.exe','-O','binary','--gap-fill=0xff',elf,body)
checks=Path('build.sh').read_text(encoding='utf8').split("<<'PY'\n")[1].split('\nPY\n')[0]
checks=checks.replace("'/llvm-nm'","'/llvm-nm.exe'").replace("'/llvm-objdump'","'/llvm-objdump.exe'")
checks=checks.replace("os.path.join(d, f)[4:]","os.path.join(d, f)[4:]")
checkscript=stage/'checks.py'
checkscript.write_text(checks,encoding='utf8')
check(sys.executable,checkscript,body,elf,stage)
s=check(sys.executable,script,elf,'--check','20480','--top','0')
(stage/'stackdepth.txt').write_text(s,encoding='utf8')
if sys.argv[1]=='base':
    pack=Path('../stock/dm40fw.py')
    check(sys.executable,pack,'pack','--pad',body,fw)
    check(sys.executable,pack,'info',fw)
    blob=fw.read_bytes()
    assert len(blob)%128==0 and len(blob)-12<=0x9c000
    print("File length",len(blob),"SHA256",hashlib.sha256(blob).hexdigest())
    ori=(root/'opendm40-v0.4.1/dm40_opendm40_v0.4.1.bin').read_bytes()
    print('Release reproduced exactly:',blob==ori)
    if blob!=ori:
        ref=stage/'release.raw';check(sys.executable,pack,'unpack',root/'opendm40-v0.4.1/dm40_opendm40_v0.4.1.bin',ref)
        b1=body.read_bytes();b2=ref.read_bytes()
        diff=[i for i,(a,b) in enumerate(zip(b1,b2)) if a!=b]
        print('Body difference count',len(diff),'examples',diff[:8],len(b1),len(b2))
