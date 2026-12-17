"""WD23 cold start on a synthetic *post-loader* FAT16 volume.

Run with python -B wd23-first-install.py in a built WD23 source tree.
Only the Cortex-M4 application is executed. The stock USB implementation,
vendor update loader, analog hardware and physical flash are not simulated.
The application sees no previous settings, backups, directories or skin.
"""
from pathlib import Path
import concurrent.futures
import json
import struct
import subprocess
import sys
import types

if not __debug__:
    raise RuntimeError('Assertions are required')
ROOT = Path(__file__).resolve().parent
OUT = ROOT / 'wd23-first-install'
OUT.mkdir(exist_ok=True)
ART = b'WDANIM  DAT'
LANG = b'WDLANG  DAT'
CASES = ('bin-only', 'art-only', 'art-lang', 'fragmented')


def load_test():
    # Both the development tree and the source ZIP provide prepare(). Use
    # its *sanitized* setup text, and change only the emulator's test inputs.
    path = ROOT / 'wd23-model-test.py'
    m = types.ModuleType('wd23_model_test')
    m.__file__ = str(path)
    source = path.read_text(encoding='utf8')
    assert source.count("work = root / 'wd23-model-test'") == 1
    source = source.replace("work = root / 'wd23-model-test'", "work = root / 'wd23-first-install'")
    # The standard test has two pre-written settings slots. The fresh volume
    # leaves the second slot erased (0xff) until the first setting change.
    assert source.count('for off in [0,4096]:') == 1
    source = source.replace('for off in [0,4096]:',
                            "live=[k for k in (0,4096) if b[k:k+4096]!=b'\\xff'*4096]\n"
                            "        assert live\n        for off in live:")
    source = source.replace('newest=max([0,4096],', 'newest=max(live,')
    exec(compile(source, str(path), 'exec'), vars(m))
    m.compile = lambda code, *_: code
    setup = m.prepare()
    assert isinstance(setup, str)
    assert not any(s in setup for s in ('iv-direct-pages', 'Backup', 'info/', 'boot5-local-settings'))
    def change(a, b, replacement=''):
        nonlocal setup
        start = setup.index('\n' + a) + 1
        end = setup.index('\n' + b, start) + 1
        setup = setup[:start] + replacement + setup[end:]
    # Start asset storage as a blank root except for ordinary archive files.
    change('b=empty_disk()', 'u=Uc(', 'b=first_volume()\n')
    change("for dest,n in [(b'CALIB", "image=rd('arm-check-")
    change("if not flags&{'oldmirror'", "if 'warm' in flags:")
    change('preserved={fn:file_at', '# Emulate oscillator readiness')
    assert 'link_file(b,dest' not in setup and 'link_file(b,b\'WDRAGON' not in setup
    return m, compile(setup, 'wd23-fresh-setup.py', 'exec')


def fresh_fat(m, files, fragmented):
    d = m.empty_disk()
    # Discard the helper's preseeded UID entry and free its one cluster.
    d[20480:36864] = bytes(16384)
    d[4100:4102] = d[12292:12294] = bytes(2)
    available = iter(range(2, 4089, 3 if fragmented else 1))
    for j, (name, blob) in enumerate(files.items()):
        assert len(name) == 11 and len(blob) % 4096 == 0
        chain = [next(available) for _ in range(len(blob)//4096)]
        entry = 20480 + 32*j
        d[entry:entry+12] = name + b'\x20'
        struct.pack_into('<HI', d, entry+26, chain[0], len(blob))
        for i, c in enumerate(chain):
            successor = chain[i+1] if i+1 < len(chain) else 65535
            for fat in (4096, 12288):
                struct.pack_into('<H', d, fat+2*c, successor)
            d[(7+c)*4096:(8+c)*4096] = blob[i*4096:(i+1)*4096]
    assert d[4096:12288] == d[12288:20480]
    assert not any(d[20480+32*len(files):36864])
    return d


def run(model, case):
    m, code = load_test()
    i = 'ABC'.index(model)
    files = {}
    if case != 'bin-only':
        files[ART] = (ROOT / 'WDANIM.DAT').read_bytes()
        assert len(files[ART]) == 250*4096
    if case in ('art-lang', 'fragmented'):
        files[LANG] = m.lang_path.read_bytes()
        assert len(files[LANG]) == 221*4096
    synth = dict(CALIB=m.record(i, 'base'), LOADER=b'\xff'*131072,
                 BOOTDATA=b'\xff'*16384, UID=b'\x17'*12)
    prev = sys.argv
    sys.argv = ['boot.py','wd23','quiet','lcd','default','page0']
    ns = dict(__name__='__main__', __file__=str(OUT/'boot.py'), synthetic=synth,
              first_volume=lambda:fresh_fat(m, files, case == 'fragmented'),
              saved=0, snap=True, case=model+'-'+case)
    try:
        exec(code, ns)
    finally:
        sys.argv = prev
    d, u, addr, state, lookup = (ns[k] for k in ('b','u','addr','state','file_at'))
    def check_files():
        assert d[4096:12288] == d[12288:20480]
        for j, (name, payload) in enumerate(files.items()):
            k = 20480 + j*32
            assert d[k:k+12] == name + b'\x20'
            assert lookup(d, name) == payload
            chain = m.sectors(ns, name)
            assert all(b-a == (3 if case=='fragmented' else 1) for a,b in zip(chain, chain[1:]))
        for name in {ART,LANG,b'WDSKIN  DAT',b'WDZH    DAT',b'WDRAGON DAT'} - set(files):
            assert lookup(d,name) is None
    meta = [b'CALIB   BIN',b'BOOTDATABIN',b'UID     BIN',b'_SETTINGBIN',b'_INFOMIRBIN']
    check_files()
    assert all(lookup(d, key) is None for key in meta)
    # Real linked reset vector, startup and menu rendering. The harness
    # intercepts SPI block reads/writes in RAM, not the app's FAT routines.
    u.emu_start(ns['u32'](ns['image'],4), 0, timeout=60_000_000, count=230_000_000)
    assert ns['visits'] == ['start','pre'] and ns['phases'] == [0,1,'usb',2,'init']
    assert u.reg_read(ns['PC']) == addr['opendm40::usb::init_hw']
    assert state('native::splash::STEP') == 7 and state('dmm::REC_CRC_OK') == 1
    assert tuple(u.mem_read(addr['opendm40::ident::MODEL (.0)'],2)) == (i,i)
    assert state('dragon_art::OK') == int(ART in files)
    assert state('dragon_art::CUSTOM') == 0
    assert state('ui::zh::BANK') == (2 if LANG in files else 0)
    assert state('ui::zh::PREFERENCE') == 0
    check_files()
    for key,name in zip(meta[:3], ('CALIB','BOOTDATA','UID')):
        assert lookup(d,key) == synth[name], key
    assert len(lookup(d,meta[3])) == 8192
    assert lookup(d,meta[4]) == bytes(u.mem_read(0x8080000,0x41000))
    ns['pack'], ns['legacy'] = m.sectors(ns,LANG), []
    assert set(ns['pack']) <= set(ns['reads'])
    if ART in files:
        assert len(set(m.sectors(ns,ART)).intersection(ns['reads'])) > 5
    # Exercise the real WD23 settings and its new, initially empty slots.
    ns['snap'] = False
    result = m.ui(ns, 'base' if LANG in files else 'fresh' if not files else 'absent')
    if LANG in files:
        assert result['preferences'] == [0,1,2,0]
        slots = lookup(d,meta[3])
        assert all(slots[k:k+4] == b'DSET' for k in (0,4096))
    check_files()
    return dict(model=model, case=case, first=result['first'], art=ART in files,
                languages=LANG in files, route=result['route'], new_metadata=True,
                root_preboot=[k.decode('ascii').strip() for k in files])


def main():
    m,_ = load_test()
    hashes = {p.name:m.sha(p) for p in (m.image, ROOT/'WDANIM.DAT', m.lang_path)}
    print('WD23 cold start after a simulated successful installation. Synthetic FAT16, archive files 0x20.')
    print('No stock USB transfer, bootloader execution, physical hardware, analog or device test.')
    print('No existing settings, mirrors, backups, directories, WDZH, WDRAGON or WDSKIN.')
    for name, digest in hashes.items():
        print(name, digest, flush=True)
    def invoke(pair):
        p = subprocess.run([sys.executable,'-B',str(Path(__file__).resolve()),*pair],
                           cwd=ROOT, text=True, capture_output=True, timeout=120)
        if p.returncode:
            raise RuntimeError(str(pair)+'\n'+p.stdout+'\n'+p.stderr)
        return json.loads(p.stdout)
    with concurrent.futures.ThreadPoolExecutor(3) as pool:
        checks = []
        for r in pool.map(invoke, [(model,case) for case in CASES for model in 'ABC']):
            print('PASS DM40'+r['model'],r['case'],'art='+str(r['art']),
                  'languages='+str(r['languages']),' -> '.join(r['route']),flush=True)
            checks.append(r)
    for model in 'ABC':
        frames = {r['case']:r['first'] for r in checks if r['model']==model}
        assert frames['art-lang'] == frames['fragmented']
        assert frames['art-only'] != frames['bin-only']
    assert len(checks)==12
    (OUT/'results.json').write_text(json.dumps(dict(hashes=hashes,checks=checks),indent=2)+'\n',encoding='utf8')
    print('PASS 12 WD23 ARM cold starts. Fresh metadata created, both FATs match, assets preserved.')


if __name__ == '__main__':
    if len(sys.argv) == 1:
        main()
    else:
        assert sys.argv[1] in 'ABC' and sys.argv[2] in CASES
        print(json.dumps(run(*sys.argv[1:])))
