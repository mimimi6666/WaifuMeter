"""Synthetic values in the ARM W to V and W to diode display paths.

Run with Python -B and the --check flag. Select either wd23 or wd24.
Inputs after script path: wd24 A 04 --check
The real power wiring and ranging transitions run on the linked image.
Substitute a fixture value (2.5000 or 0.6412 V) directly into the two
Reading slots before executing the first-reading clear and draw block.
No synthetic value is injected into hardware. App::reading is inlined,
so this checks only its display block, not the measurement path.
"""
import types,struct,argparse,hashlib,collections
from pathlib import Path
root=Path(__file__).resolve().parents[1]
args=argparse.ArgumentParser(description=__doc__)
args.add_argument('version',default='wd24',nargs='?')
args.add_argument('models',default='A',nargs='?')
args.add_argument('keys',default='0',nargs='?')
args.add_argument('--frames',type=int,default=20)
args.add_argument('--check',action='store_true')
args.add_argument('--verbose',action='store_true')
opt=args.parse_args()
assert __debug__ and opt.version in ('wd23','wd24') and opt.models and set(opt.models)<=set("ABC") and set(opt.keys)<=set('012345')
work=root/('wd24-pw-test-analog-'+opt.version)
path=root/(opt.version+'-model-test.py')
m=types.ModuleType('arm_pw')
m.__file__=str(path)
src=path.read_text(encoding='utf-8').replace('work = root / '+repr(opt.version+'-model-test'),"work = root / "+repr(work.name))
exec(compile(src,str(path),'exec'),vars(m))
assert m.work==work
print(m.image.name,m.sha(m.image),flush=True)
prefix='<opendm40::app::App>::'
def run(model):
    scenario,lang={'A':('base',0),'B':('frag',1),'C':('pack',2)}[model]
    ns=m.boot(model,scenario,lang)
    ns['snap']=True
    u,addr,fb=ns['u'],ns['addr'],ns['fb']
    app=addr['opendm40::APP']
    clk,buf=0x1000ffc0,0x1000ffe0
    events=[]
    def observe(uc,pc,n,k):
        events.append(k)
    for name in ('press_func','pw_enter','tap','repaint','native_dmm','draw_reading','<opendm40::dragon::Skin>::begin','opendm40::dragon::keys','opendm40::dragon_art::step'):
        fn=prefix+name if '::' not in name else name
        if fn in addr:
            a=addr[fn]
            u.hook_add(ns['UC_HOOK_CODE'],observe,name,a,a)
    def call(name,*reg,flush=True):
        for i,value in enumerate(reg):u.reg_write(ns['R'+str(i)],value)
        u.reg_write(ns['SP'],0x1000ff60)
        u.reg_write(ns['LR'],0x08004011)
        u.ctl_flush_tb()
        u.emu_start(addr[name]|1,0x08004010,timeout=25_000_000,count=50_000_000)
        assert u.reg_read(ns['PC'])==0x08004010 and u.reg_read(ns['SP'])==0x1000ff60,(name,ns['label'](u.reg_read(ns['PC'])),hex(u.reg_read(ns['LR'])))
        if flush:call('opendm40::lcd::defer_flush',flush=False)
    def stamp(t):u.mem_write(clk,struct.pack('<QII',t,ns['clock']&0xffffffff,0))
    def tick(t):
        stamp(t);call(prefix+'tick',clk,1)
    def tap(t,x,y):
        stamp(t)
        u.mem_write(buf,struct.pack('<BB4H',1,1,x,y,0,0))
        call(prefix+'gesture',app,clk,buf)
        tick(t+8)
    def shot(name):
        ns['save'](name)
        if opt.verbose:print(model,name,dict(collections.Counter(events)),len(ns['reads']),len(set(fb)),flush=True)
        events.clear();ns['reads'].clear()
        return fb.copy()
    def diff(a,b):
        d=[i for i,(x,y) in enumerate(zip(a,b)) if x!=y]
        if not d:return None
        return (len(d),min(i%480 for i in d),min(d)//480,max(i%480 for i in d),max(d)//480)
    call('opendm40::lcd::defer_flush',flush=False)
    def rng():
        return ns['u32'](u.mem_read(app+0x1e0c,4),0)
    # Layout and instruction fingerprint of App::reading after the raw-input
    # handling, up to and including draw_reading + shown_state. Reject a
    # different compiler layout rather than executing unrecognised code.
    start,stop=0x08016eac,0x08016ef8
    assert hashlib.sha256(u.mem_read(start,stop-start)).hexdigest()=='ceae30879fdf455bdc7c2690bf22b39df1db8762749021a92d93f9e622aacfcb'
    assert ns['u32'](u.mem_read(0x08016fa4,4),0)==app
    def draw_after_reading():
        stack=0x1000fd00
        u.mem_write(stack+0x84,struct.pack('<I',app+0x17cc))
        u.reg_write(ns['SP'],stack)
        u.reg_write(ns['UC_ARM_REG_R8'],0)
        u.ctl_flush_tb()
        u.emu_start(start|1,stop,timeout=25_000_000,count=35_000_000)
        assert u.reg_read(ns['PC'])==stop and u.reg_read(ns['SP'])==stack
        call('opendm40::lcd::defer_flush',flush=False)
    initial=shot('initial')
    tap(3000,443,287);shot('wiring')
    tap(3200,360,282);power=shot('W')
    for idx,k in enumerate(opt.keys):
        t=3700+idx*1700
        if idx:
            tap(t-300,443,287);power=shot(k+'-W')
        tick(t-100)
        power=shot(k+'-ranging')
        old=rng()
        assert old,'W did not reach I ranging'
        tap(t,39+67*int(k),286);one=shot(k+'-one')
        key=rng()
        assert (key==old if opt.version=='wd23' else key==0),hex(key)
        for j in range(opt.frames):tick(t+24+j*16)
        settled=shot(k+'-settled')
        scratch=0x1000f000
        call(prefix+'shown_reading',scratch,app,flush=False)
        template=bytearray(u.mem_read(scratch,168))
        assert template[164]==1,template[164]
        state=bytes(u.mem_read(app,0x2000))
        assert state.count(template)==1
        provisional=app+state.index(template)
        md=ns['Cs'](ns['CS_ARCH_ARM'],ns['CS_MODE_THUMB']|ns['CS_MODE_MCLASS'])
        rec=addr[prefix+'rec_start']
        ops=list(md.disasm(bytes(u.mem_read(rec,56)),rec))
        field=next(i.op_str for i in ops if i.mnemonic.startswith('ldrb') and '[r0, #' in i.op_str)
        live=app+int(field.split('#')[1].rstrip(']'),0)-164
        shown=live-168
        assert u.mem_read(live+164,1)==u.mem_read(shown+164,1)==bytes([2])
        u.mem_write(provisional+164,bytes([2]))
        template[164]=0
        struct.pack_into('<f',template,148,0.6412 if k=='4' else 2.5)
        for j in (shown,live):u.mem_write(j,bytes(template))
        draw_after_reading()
        first=shot(k+'-first')
        assert settled[100*480:180*480]!=first[100*480:180*480]
        def protected(a):
            return [v if (i//480<85 or i%480>=263) else 0 for i,v in enumerate(a)]
        delta=diff(protected(settled),protected(first))
        assert rng()==0
        if opt.check:
            if opt.version=='wd23':
                assert delta and delta[0]>1000 and delta[1]>=38 and delta[2]>=36 and delta[3]<410 and delta[4]<132,delta
            else:
                assert not delta,delta
        call(prefix+'repaint',app,0,t+600,0)
        tick(t+608);two=shot(k+'-two')
        for j in range(opt.frames):tick(t+624+j*16)
        second=shot(k+'-second')
        def left(a):
            return tuple(a[y*480+x] for y in range(36,85) for x in range(38,254))
        if opt.check:
            assert left(settled)==left(second),('reference redraw mismatch',diff(settled,second))
            assert (left(first)!=left(second))==(opt.version=='wd23'),('first redraw check',diff(first,second))
            assert len(set(settled[y*480+x] for y in range(84,132) for x in range(263,410)))>15,'portrait incomplete'
        print('PASS' if opt.check else 'OBS',opt.version,model,k,['V','A','Ohm','Cap','Diode','Hz'][int(k)],
            'key',hex(old),'->',hex(key),'first-reading unexpected pixel changes',delta[0] if delta else 0,
            'matches clean labels',left(first)==left(second),flush=True)
for model in opt.models:run(model)
