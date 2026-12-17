"""WD24 ARM model + language tests, offline simulation only.

python -B wd24-model-test.py          Runs 18 standard cases.
python -B wd24-model-test.py keys     Tests linked dynamic symbols and labels.
python -B wd24-model-test.py lg       Tests linked WDSKIN language commits.
python -B wd24-model-test.py A dual   Runs one case.
Depends on the local emulator modules and art fixtures. FAT16, settings and
identities are generated in memory. No private disk or backups are loaded.
Inputs are read-only. All identity and mirror metadata are synthetic.
Not a test of the actual bootloader, analog front end, USB or hardware.
"""
import concurrent.futures, json, hashlib, os, re, struct, subprocess, sys, zlib
from pathlib import Path
if not __debug__: raise RuntimeError('Assertions required')
root = Path(__file__).resolve().parent
work = root / 'wd24-model-test'
work.mkdir(exist_ok=True)
skin_path = root / 'wd18-editor-shots' / 'lower.dat'
lang_path = root / 'wd24fw' / 'firmware' / 'src' / 'WDLANG.DAT'
stride=int(re.search(r'STRIDE:usize=(\d+)',(lang_path.parent / 'wd19_pack.rs').read_text()).group(1))//4096
image = root / 'arm-check-wd24' / 'DM40WD24.BIN'
sha = lambda p: hashlib.sha256(p.read_bytes()).hexdigest()
def record(index,test):
    if test=='unknown': index=3
    data=bytearray(b'\xff'*4096)
    struct.pack_into('<I',data,4,2 if test=='badversion' else 1)
    data[0x168]=index
    crc=65535
    for b in data[4:0x320]:
        crc ^= b << 8
        for _ in range(8):
            crc = ((crc<<1) ^ (0x8005 if crc&32768 else 0)) & 65535
    struct.pack_into('<HH',data,0,crc,65535-crc)
    if test=='badcrc': data[200]^=1
    return bytes(data)
def empty_disk():
    d=bytearray(4096*4096)
    d[:11]=b'\xeb\x3c\x90' + b'MSDOS5.0'
    struct.pack_into('<HBHBHHBHHHII',d,11,4096,1,1,2,512,4096,248,2,1,1,0,0)
    d[36:62]=b'\x80\x00\x29'+bytes(4)+b'DM40       FAT16   '
    d[510:512]=b'\x55\xaa'
    d[4096:4100]=d[12288:12292]=b'\xf8\xff\xff\xff'
    # UID is the sole virtual file below one cluster in size.
    d[20480:20492]=b'UID     BIN\x20'
    struct.pack_into('<HI',d,20480+26,2,12)
    d[4100:4102]=d[12292:12294]=b'\xff\xff'
    assert len(d)==4096*4096
    return d
def settings(lang):
    d=bytearray(b'\xff'*8192)
    for i in (0,4096):
        struct.pack_into('<74I',d,i,0x54455344,11,1+i//4096,70,lang<<30,60,*([0]*68))
        struct.pack_into('<I',d,i+296,zlib.crc32(d[i:i+296]))
    return d
def prepare():
    return compile((root/'wd24-simulation.txt').read_text(encoding='utf8'),'boot21-test-setup.py','exec')
# model, pack scenario, language in the saved settings file
invalid={'unknown','badversion','badcrc'}
cases=[('A','dual',0),('B','frag',0),('C','pack',0),
       ('B','cn',1),('C','en',2),('A','legacy',0),('B','legacycn',1),
       ('C','bad',0),('A','short',0),('B','absent',0),('C','damaged',0),
       ('A','unknown',0),('B','badversion',0),('C','badcrc',0),
       ('A','base',0),('B','fresh',0),('C','langonly',0),('C','pref3',3)]
def sectors(ns,filename):
    b=ns['b']
    for i in range(5*4096,9*4096,32):
        if b[i:i+11]==filename:
            cl=ns['u16'](b,i+26)
            out=[]
            while cl<65528:
                assert 2<=cl<4089 and cl+7 not in out
                out.append(cl+7)
                cl=ns['u16'](b,4096+cl*2)
            assert len(out)*4096==ns['u32'](b,i+28)
            return out
    return []
def boot(model,test,saved,prior=None,source_skin=skin_path):
    ver='wd18' if test=='baseline' else 'wd24'
    index='ABC'.index(model)
    args=['boot.py',ver,'quiet','art','lcd','capture','page0','skin','export']
    if test in ('base','fresh','langonly'): args=args[:-2]
    if test in ('fresh','langonly'): args.append('noart')
    if test in ('baseline','dual','legacy','legacycn','bad','short'): args.append('zh')
    if test=='frag': args.append('frag')
    multilingual=None
    if test not in ('baseline','legacy','legacycn','absent','fresh'):
        multilingual=lang_path.read_bytes()
        if test in ('bad','damaged'):
            # Damage just the last byte, past the last referenced sprite.
            multilingual=multilingual[:-1]+bytes([multilingual[-1]^1])
        if test=='short': multilingual=multilingual[:-4096]
    ns={'__name__':'__main__','__file__':str(work/'boot.py'),'multilingual':multilingual,
        'synthetic':dict(CALIB=record(index,test),LOADER=b'\xff'*131072,UID=b'\x17'*12,BOOTDATA=b'\xff'*16384),
        'empty_disk':empty_disk,'settings':settings if prior is None else lambda _:bytearray(prior),'saved':saved,
        'snap':test in ('dual','frag','pack','baseline','legacy','absent','cn','en','lg-menu','lg-restart'), 'case':model+'-'+test}
    os.environ['WD18_TEST_EXPORT']=str(source_skin)
    sys.argv=args
    exec(prepare(),ns)
    u,addr,state=ns['u'],ns['addr'],ns['state']
    assert ns['want_art']==('noart' not in args)
    if 'skin' in args: assert sha(source_skin)==hashlib.sha256(ns['skin']).hexdigest()
    else: assert ns['skin'] is None
    assert ns['preserved'][b'WDLANG  DAT']==multilingual and bool(ns['preserved'][b'WDANIM  DAT'])==ns['want_art']
    assert bool(ns['preserved'][b'WDZH    DAT'])==('zh' in args)
    ns['pack']=sectors(ns,b'WDLANG  DAT')
    ns['legacy']=sectors(ns,b'WDZH    DAT')
    if test=='frag':
        chain=ns['pack']
        assert chain and all(a+1<b for a,b in zip(chain,chain[1:]))
    u.emu_start(ns['u32'](ns['image'],4),0,timeout=50_000_000,count=205_000_000)
    assert ns['visits']==['start','pre'] and ns['phases']==[0,1,'usb',2,'init'],(ns['visits'],ns['phases'])
    assert u.reg_read(ns['PC'])==addr['opendm40::usb::init_hw']
    assert len(ns['reads'])>200
    disk=ns['b']
    assert disk[4096:12288]==disk[12288:20480]
    assert all(ns['file_at'](disk,n)==data for n,data in ns['preserved'].items())
    assert ns['file_at'](disk,b'_INFOMIRBIN')==bytes(u.mem_read(0x8080000,0x41000))
    assert ns['u32'](u.mem_read(0xe000ed08,4),0)==0x08004000
    assert ns['u32'](u.mem_read(0x40023808,4),0)&12==8
    assert state('native::splash::STEP')==7 and state('dmm::REC_CRC_OK')==int(test!='badcrc')
    actual=tuple(u.mem_read(addr['opendm40::ident::MODEL (.0)'],2))
    expected={'unknown':(2,3),'badversion':(0,index),'badcrc':(0,255)}.get(test,(index,index))
    assert actual==expected,(actual,expected)
    assert state('dragon_art::CUSTOM')==int('skin' in args and test not in invalid)
    assert state('dragon_art::OK')==int(ns['want_art'] and test not in invalid)
    if test!='baseline':
        expected_bank=0 if test in invalid|{'absent','damaged','fresh'} else 1 if test in ('bad','short','legacy','legacycn') else 2
        assert state('ui::zh::BANK')==expected_bank
        assert state('ui::zh::PREFERENCE')==(saved if saved<3 else 0)
    if test in invalid: assert set(ns['pack']).isdisjoint(ns['reads'])
    if multilingual and test not in invalid|{'short'}: assert set(ns['pack'])<=set(ns['reads'])
    return ns

def upload_test(ns,records):
    # Execute the target's real FAT16 volume parser and validated copy-on-write
    # commit. Only the host staging (filling previously free clusters) is synthetic.
    u,addr,disk,state=ns['u'],ns['addr'],ns['b'],ns['state']
    sp,bpb,vol,result,chain=0x1000d000,0x1000e000,0x1000f000,0x1000f080,0x1000f100
    def branch(method,*args):
        for j,arg in enumerate(args):
            if j<4:u.reg_write(ns['R'+str(j)],arg)
            else:u.mem_write(sp+(j-4)*4,struct.pack('<I',arg))
        u.reg_write(ns['SP'],sp)
        u.reg_write(ns['LR'],0x08004011)
        u.ctl_flush_tb()
        u.emu_start(addr['opendm40::'+method]|1,0x08004010,timeout=25_000_000,count=90_000_000)
        assert u.reg_read(ns['SP'])==sp and u.reg_read(ns['PC'])==0x08004010,(method,ns['label'](u.reg_read(ns['PC'])))
    u.mem_write(bpb,bytes(disk[:4096]))
    branch('fatren::parse_bpb',vol,bpb,4096,4096)
    assert struct.unpack('<I',u.mem_read(vol,4))==(1,)
    assert struct.unpack('<9I',u.mem_read(vol+36,36))==(1,9,1,2,2,5,4,512,4087)
    assert ns['u32'](u.mem_read(addr['opendm40::upload::DISK'],12),4)==4096
    for name,blob,valid,language in records:
        old=ns['file_at'](disk,b'WDSKIN  DAT')
        blocks=[i for i in range(2,4089) if ns['u16'](disk,4096+2*i)==0][::2][:99]
        assert len(blocks)==99 and len(blob)==99*4096
        for j,cl in enumerate(blocks):
            disk[(cl+7)*4096:(cl+8)*4096]=blob[j*4096:(j+1)*4096]
        u.mem_write(chain,struct.pack('<99H',*blocks))
        u.mem_write(result,b'\xff'*16)
        branch('upload::commit_art',result,addr['opendm40::upload::DISK'],vol+4,chain,99)
        actual=bytes(u.mem_read(result,8))
        assert (ns['u32'](actual,0)==0)==valid,(name,actual)
        assert state('ui::zh::PREFERENCE')==language,(name,state('ui::zh::PREFERENCE'),language)
        assert disk[4096:12288]==disk[12288:20480]
        assert ns['file_at'](disk,b'WDSKIN  DAT')==(blob if valid else old)
        for key,original in ns['preserved'].items():
            if key not in (b'WDSKIN  DAT',b'_SETTINGBIN'):
                assert ns['file_at'](disk,key)==original,(name,key)
        print('PASS',name,'accepted' if valid else 'rejected','language='+str(language),flush=True)


def ui(ns,test):
    u,addr=ns['u'],ns['addr']
    def frame():
        return hashlib.sha256(struct.pack('<153600H',*ns['fb'])).hexdigest()
    def call(method,*args):
        # Stand-alone linked app methods after reaching USB init. Use a fresh
        # stack between methods, without emulating an EXTI interrupt or USB.
        pc=addr[{'flush':'opendm40::lcd::defer_flush','save_file':'opendm40::setfile::flush'}.get(method,'<opendm40::app::App>::'+method)]
        args=(addr['opendm40::APP'],*args)
        def reg(k,v):u.reg_write(ns[k],v)
        for i,v in enumerate(args):reg('R'+str(i),v)
        reg('SP',0x1000ff60)
        reg('LR',0x08004011)
        # Do not reuse translated blocks across standalone ARM invocations.
        u.ctl_flush_tb()
        u.emu_start(pc|1,0x08004010,timeout=25_000_000,count=35_000_000)
        assert u.reg_read(ns['PC'])==0x08004010 and u.reg_read(ns['SP'])==0x1000ff60, (method,ns['label'](u.reg_read(ns['PC'])))
    def tap(x,y,name):
        clk=0x1000ffc0
        u.mem_write(clk,struct.pack('<QII',3_000_000,ns['clock']&0xffffffff,0))
        call('tap',clk,x,y)
        ns['reads'].clear()
        call('repaint',0,3000,0)
        call('flush')
        ns['save'](name)
        return frame()
    def language():
        # Inspect SPI reads from the redraw, not the preceding touch or the
        # boot-time CRC pass. EN does not access either external dictionary.
        pages=set(ns['reads'])
        sources=[k for k,v in [('TW',ns['pack'][:stride]),('CN',ns['pack'][stride:2*stride]),('old',ns['legacy'])] if pages.intersection(v)]
        assert len(sources)<=1,sources
        return sources[0] if sources else 'EN'
    def persist():
        call('persist_now')
        raw=bytes(u.mem_read(0x40024000,292))
        assert struct.unpack_from('<II',raw)==(0x44465753,11)
        assert zlib.crc32(raw[8:-4])==ns['u32'](raw,288)
        call('save_file')
        b=ns['file_at'](ns['b'],b'_SETTINGBIN')
        assert len(b)==8192
        for off in [0,4096]:
            assert zlib.crc32(b[off:off+296])==ns['u32'](b,off+296)
        newest=max([0,4096],key=lambda i: ns['u32'](b,i+8))
        assert b[newest+16:newest+296]==raw[8:288]
        if (test=='frag' and raw[11]>>6==1) or (test=='pack' and raw[11]>>6==2) or test.startswith('lg-'):
            ns['saved_slots']=bytes(b)
        return raw[11]>>6, bytes([*raw[8:11],raw[11]&63])+raw[12:288]
    if test=='lg-upload': return {'language':persist()[0]}
    result={'first':frame()}
    if test in ('fresh','langonly'):
        assert len(set(ns['fb']))>10
        return dict(result,route=['no art: stock UI, USB init'])
    if test in invalid: return result
    menu=tap(20,12,'menu')
    masked=ns['fb'].copy()
    for row in range(18,40):
        at=row*480+194
        masked[at:at+64]=[0]*64
    result['menu_masked']=hashlib.sha256(struct.pack('<153600H',*masked)).hexdigest()
    settings=tap(197,290,'settings')
    other=tap(64,290,'other')
    assert len({result['first'],menu,settings,other})==4
    sequence={
        'baseline':['old','old'],
        'lg-menu':['EN','TW'],'lg-restart':['TW'],
        'legacy':['old','EN','old'], 'legacycn':['EN','old','EN'],
        'bad':['old','EN','old'],'short':['old','EN','old'],
        'absent':['EN','EN'],'damaged':['EN','EN'],
        'cn':['CN','EN','TW','CN'],'en':['EN','TW','CN','EN'],
    }.get(test,['TW','CN','EN','TW'])
    by_lang={}
    preferences=[]
    previous=None
    for i,l in enumerate(sequence):
        if i:other=tap(410,290,'lang'+str(i))
        actual=language()
        assert actual==l,(test,i,'redraw bank',actual,'expected',l)
        assert by_lang.setdefault(l,other)==other
        saved,unchanged=persist()
        if previous is not None: assert unchanged==previous,'unrelated preference changed'
        previous=unchanged
        preferences.append(saved)
        if i==0: assert saved==(ns['saved'] if ns['saved']<3 else 0),(test,saved,ns['saved'])
        else: assert saved==dict(TW=0,CN=1,EN=2,old=0)[l], (test,saved,l)
    assert len(set(by_lang.values()))==len(by_lang)
    result.update(menu=menu,other=by_lang,preferences=preferences,route=sequence)
    if test in ('dual','pack','frag','baseline'):
        result['device']=tap(410,155,'device')
        assert result['device'] not in by_lang.values()
        fb=ns['fb'].copy()
        glyph=[]
        for row in range(83,112):
            at=row*480+244
            glyph.extend(fb[at:at+14])
            fb[at:at+14]=[0]*14
        result['model_suffix']=hashlib.sha256(struct.pack('<406H',*glyph)).hexdigest()
        result['rest']=hashlib.sha256(struct.pack('<153600H',*fb)).hexdigest()
    return result


def keys_suite():
    # Verify the final linked symbol, actual RGB565 framebuffer, no host rasterizer.
    # These transposed electrode masks are independent regression data from WD18.
    masks=[[0,0,0,0,16777212,16777212,0,0,0,16579836,16579836,0,0,0,0,0],[0,0,0,992,2032,3640,7196,12589068,14692356,7368704,3727360,2080768,1015808,0,0,0],[0,992,2040,3644,12598284,14710788,7921664,4177920,1015808,0,16777212,16777212,0,0,16579836,16579836],[98304,98304,98334,49215,52275,28257,26592,13248,12288,67098624,67098624,3072,3072,54117888,54117888,768],[0,0,0,1598432,1632240,1698840,1698840,1797144,1797144,1993752,1993752,1861616,1598432,0,0,0]]
    lang=lang_path.read_bytes()
    art=(root/'WDANIM.DAT').read_bytes()
    export=Path(os.environ.get('WD24_TEST_EXPORT',str(skin_path))).resolve()
    old=sha(image)
    print(image.name,old,flush=True)
    print('Offline linked key renderer. Checking 7 key bounds, alternate marks and captions.',flush=True)
    footprint={480*j+7+67*i+x for j in range(261,314) for x in range(64) for i in range(7)}
    # English with default white dragon, two translated custom skins.
    tests=[('A','keys-en',2,export),('B','keys-cn',1,skin_path),('C','keys-tw',0,skin_path)]
    calls=0
    for model,test,pref,skin in tests:
        ns=boot(model,test,pref,source_skin=skin)
        ns['snap']=True
        paper,_,text,accent,button,pick=struct.unpack_from('<6H',ns['skin'],424)
        assert len({accent,text,button})==3 and pick!=paper
        u,fb=ns['u'],ns['fb']
        key_fn=ns['addr']['opendm40::dragon::keys']|1
        language_base=2*stride*4096+pref*12288
        def blit(i,x,y,w,h,ink,bg,bit):
            x+=7+67*i
            y+=261
            for dy in range(h):
                at=(y+dy)*480+x
                pixels=fb[at:at+w]
                expected=[ink if bit(dx,dy) else bg for dx in range(w)]
                if pixels!=expected:
                    dx=next(j for j in range(w) if pixels[j]!=expected[j])
                    raise AssertionError((test,params,i,x+dx,y+dy,hex(pixels[dx]),hex(expected[dx])))
        def render(mode,sub,mem,on=1,snap=None):
            nonlocal calls,params
            params=(mode,sub,mem,on)
            for j,v in enumerate(params):u.reg_write(ns['R'+str(j)],v)
            u.reg_write(ns['SP'],0x1000ff60)
            u.reg_write(ns['LR'],0x08004011)
            ns['touched']=set()
            u.ctl_flush_tb()
            u.emu_start(key_fn,0x08004010,timeout=10_000_000,count=25_000_000)
            assert u.reg_read(ns['PC'])==0x08004010 and u.reg_read(ns['SP'])==0x1000ff60 and u.reg_read(ns['R0'])==1,params
            assert ns['touched']==footprint,(params,len(ns['touched']))
            ns['touched']=None
            selected=0 if mode<4 else 1 if mode<10 else {10:2,11:4,12:4,13:3,14:5,15:5,255:6}[mode]
            cont=mode==11 if mode in (11,12) else bool(mem&16)
            temp=mode==15 if mode in (14,15) else bool(mem&32)
            marks={0:sub if mode<4 else mem&3,1:sub if 4<=mode<10 else 0 if mode==255 else (mem>>2)&3,
                   6:0 if mode!=255 or sub==1 else 1 if sub==3 else 2}
            if on:marks[2]=4
            for i in range(7):
                icon,caption,bg=(paper,paper,pick) if selected==i else (accent,text,button)
                alt=(i==4 and cont) or (i==5 and temp)
                slot=(29+i if alt else 26+i)
                offset=language_base+slot*256
                blit(i,8,30,48,18,caption,bg,lambda x,y:lang[offset+6*y+x//8]>>(x%8)&1)
                if alt:
                    offset=249*4096+i*160
                    blit(i,5,6,54,18,icon,bg,lambda x,y:art[offset+8*(y+1)+(x+5)//8]>>((x+5)%8)&1)
                if i in marks:
                    blit(i,30,8,26,16,icon,bg,lambda x,y:masks[marks[i]][y]>>x&1)
            calls+=1
            if snap:ns['save'](snap,True)
        params=()
        render(15,0,0x11,snap='selected')
        render(1,0,0x30,snap='inactive')
        render(11,0,0x25,snap='continuity')
        render(13,0,0x3e,snap='all')
        render(14,0,0x20)
        render(12,0,0x10)
        render(10,0,0x3f)
        render(10,0,0,0)
        for sub in range(4):
            render(13,0,0x30+5*sub)
            render(1,sub,0x30)
            render(7,sub,0x30)
        for sub in (1,3,2):render(255,sub,0x3f)
        print('PASS',model,test,'°C/F, continuity, V/A/W coupling, Ω ON, all captions;',
              'accent=%04x text=%04x selected=%04x'%(accent,text,paper),flush=True)
    assert sha(image)==old
    print('PASS',calls,'linked ARM key renders, matching mask pixels, no writes outside button tiles.',flush=True)

def lg_suite():
    # An editor action applies on upload only. Exercise the actual ARM commit
    # and both persistence paths, then show that a later Settings tap wins.
    current={p.name:sha(p) for p in [image,lang_path,skin_path]}
    print('WD24 linked ARM WDSKIN language request tests with synthetic FAT16. No physical I/O.')
    for k,v in current.items():print(k,v)
    def skin(marker=b'LG',request=3,restore=0):
        b=bytearray(skin_path.read_bytes())
        b[438:442]=bytes([restore])+marker+bytes([request])
        struct.pack_into('<I',b,4092,zlib.crc32(b[:4092]))
        return bytes(b)
    bad_header=bytearray(skin());bad_header[441]=1
    bad_data=bytearray(skin());bad_data[-1]^=1
    records=[
        ('header CRC',bytes(bad_header),False,0),
        ('last page CRC',bytes(bad_data),False,0),
        ('Simplified',skin(request=2),True,1),
        ('legacy',skin(marker=bytes(2),request=0),True,1),
        ('unknown marker',skin(marker=b'XX'),True,1),
        ('zero request',skin(request=0),True,1),
        ('out-of-range request',skin(request=4),True,1),
        ('restore',skin(restore=1),True,1),
        ('Traditional',skin(request=1),True,0),
        ('English',skin(),True,2)]
    exported=os.environ.get('WD24_TEST_EXPORT')
    if exported:
        custom=Path(exported).resolve().read_bytes()
        assert custom[438:442]==b'\x00LG\x03'
        records[-1]=('editor English',custom,True,2)
    ns=boot('B','base',0)
    upload_test(ns,records)
    stored=ui(ns,'lg-upload')
    skin_file=work/'LG-EN.DAT'
    skin_file.write_bytes(ns['file_at'](ns['b'],b'WDSKIN  DAT'))
    assert stored['language']==2
    if exported:
        assert skin_file.read_bytes()==custom
        print('PASS web editor English.dat byte-for-byte SHA256',sha(skin_file).upper(),flush=True)
    cold=boot('B','lg-menu',2,ns['saved_slots'],skin_file)
    result=ui(cold,'lg-menu')
    assert result['preferences']==[2,0]
    print('PASS cold restart from linked save with English skin. On-device tap selects Traditional.')
    second=boot('B','lg-restart',0,cold['saved_slots'],skin_file)
    again=ui(second,'lg-restart')
    assert again['preferences']==[0]
    assert again['other']['TW']==result['other']['TW']
    assert current=={p.name:sha(p) for p in [image,lang_path,skin_path]}
    print('PASS cold restart retains manual Traditional despite unchanged English skin request.')
    print('PASS',len(records),'linked ARM upload requests, 3 ARM boots, no actual USB or hardware test.')

def child(model,test,saved):
    r=subprocess.run([sys.executable,'-B',str(Path(__file__).resolve()),model,test],capture_output=True,encoding='utf8',timeout=155)
    if r.returncode:
        print((r.stdout+r.stderr).replace(str(root),'<work>')[-1150:],flush=True)
        raise AssertionError(model+' '+test)
    return json.loads(r.stdout.splitlines()[-1])
def matrix():
    artifacts={p.name:sha(p) for p in [image,lang_path,skin_path]}
    print('Offline ARM reset-to-USB-init and linked Settings touch handlers. Synthetic records, settings and FAT16.')
    print('No bootloader, physical touch/USB, analog or hardware test.')
    for name,digest in artifacts.items():print(name,digest)
    matrix={}
    with concurrent.futures.ThreadPoolExecutor(3) as pool:
        # B: use the very slots from FRAG after tapping CN. C: use the
        # slots captured after tapping EN. No hand-crafted language bit
        # assignments on these two cold restarts.
        jobs={case:pool.submit(child,*case) for case in cases if case[1] not in ('cn','en')}
        for (model,test,saved),job in jobs.items():
            r=job.result()
            if test in ('frag','pack'):
                key='cn' if test=='frag' else 'en'
                matrix[key]=r.pop('cold')
                print('PASS',model,'read back '+key+' after cold restart from actual simulated save',flush=True)
            matrix[test]=r
            print('PASS',model,test,'saved='+str(saved),' → '.join(r.get('route',['skin and WDLANG skipped'])),r.get('preferences',''),flush=True)
    for key in ('first','menu_masked','other'):
        assert matrix['dual'][key]==matrix['frag'][key]==matrix['pack'][key],key
    assert matrix['pref3']['other']==matrix['dual']['other']
    assert len(matrix)==len(cases)
    assert len({matrix[t]['menu'] for t in ('dual','frag','pack')})==3
    assert len({matrix[t]['model_suffix'] for t in ('dual','frag','pack')})==3
    assert len({matrix[t]['rest'] for t in ('dual','frag','pack')})==1
    for t in ('cn','en'): assert matrix[t]['other']==matrix['dual']['other']
    for t in ('bad','short','legacycn'): assert matrix[t]['other']==matrix['legacy']['other']
    assert matrix['absent']['other']==matrix['damaged']['other']
    assert {p.name:sha(p) for p in [image,lang_path,skin_path]}==artifacts
    print('PASS',len(cases),'ARM boots. Same A/B/C themed frames, distinct Device info screens.')
    print('Settings redraws verified by SPI bank and framebuffer SHA-256. Backup SRAM and synthetic SPI settings file save verified by bits and CRC.')
    (work/'results.json').write_text(json.dumps(dict(hashes=artifacts,checks=matrix),indent=2)+'\n',encoding='utf8')
if __name__=='__main__':
    if len(sys.argv)==1:matrix()
    elif sys.argv[1:] == ['lg']:lg_suite()
    elif sys.argv[1:] == ['keys']:keys_suite()
    else:
        model,test=sys.argv[1:3]
        saved=next(s for m,t,s in [*cases,('A','baseline',0)] if m==model and t==test)
        ns=boot(model,test,saved)
        run=ui(ns,test)
        if test in ('frag','pack'):
            target,n=('cn',1) if test=='frag' else ('en',2)
            restarted=boot(model,target,n,ns['saved_slots'])
            run['cold']=ui(restarted,target)
        print(json.dumps(run))