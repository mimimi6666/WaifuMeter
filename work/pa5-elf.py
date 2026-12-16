"""Read-only OpenDM40 ARM post-link audit: python -B pa5-elf.py 5

An absolute path to an ELF may replace the version. For numbered releases
also compare with the corresponding arm-check-wdN/body.raw when present.
No attached meter, network, extra Python modules or target runner required.
Unknown nested outlined calls are deliberately rejected in addition to
confirmed LR hazards. Inspect new compiler patterns before approving them.
"""
from pathlib import Path
import subprocess,sys,struct,re,bisect,collections
root=Path(__file__).resolve().parent
import os
tools=Path(os.environ.get('DM40_LLVMBIN',root/'rust-local/lib/rustlib/x86_64-pc-windows-gnu/bin'))
cc='eq ne cs hs cc lo mi pl vs vc hi ls ge lt gt le al'.split()
cond='|'.join(cc)
br=re.compile(r'^(?:b(?:'+cond+r')?|bl|blx|cbnz|cbz)(?:\.w)?$')
def cstr(dat,p):return dat[p:dat.index(b'\0',p)].decode('ascii')
def load(ver):
    elf=root/f'wd{ver}target/thumbv7em-none-eabihf/release/opendm40' if str(ver).isdigit() else Path(ver)
    buf=elf.read_bytes()
    body=root/f'arm-check-wd{ver}/body.raw' if str(ver).isdigit() else None
    g=struct.unpack_from
    base=0x8004000
    H=g('<16s2H5I6H',buf,0)
    assert H[2]==40
    sects=[g('<10I',buf,H[6]+H[11]*i) for i in range(H[12])]
    cut=lambda s:buf[s[4]:s[4]+s[5]]
    strs=cut(sects[H[13]])
    S={cstr(strs,s[0]):s for s in sects}
    segments=[g('<8I',buf,H[5]+i*H[9]) for i in range(H[10])]
    rom=[(addr,buf[off:off+n]) for ty,off,vaddr,addr,n,ms,flags,align in segments if ty==1 and base<=addr<0x80a0000 and n]
    b=bytearray([255])*(max(addr+len(s) for addr,s in rom)-base)
    for addr,s in rom:b[addr-base:addr-base+len(s)]=s
    if body and body.is_file():
        assert b==body.read_bytes(),'body.raw differs from this ELF'
    for sname,s in S.items():
        if sname in ['.vectors','.a2','.cold','.text']:
            off=s[3]-base
            assert b[off:off+s[5]]==cut(s)
    symtab=S['.symtab'];strtab=cut(sects[symtab[6]])
    sym=[g('<IIIBBH',buf,symtab[4]+i) for i in range(0,symtab[5],16)]
    names={}
    maps={}
    fn={}
    for name,addr,n,ty,oth,section in sym:
        nme=cstr(strtab,name)
        if nme.startswith('$'):maps[addr]=nme[1]
        if ty&15==2:
            if not addr&1:print('even code',hex(addr),nme)
            fn[addr&~1]=n
        names[nme]=addr
    data=S['.data'];offset=names['__sidata']-base
    assert b[offset:offset+data[5]]==cut(data)
    elfend=base+len(b)
    assert names['__image_end']==elfend
    assert names['__b_end']==names['__sidata']+data[5]
    assert names['_stack_top']==0x10010000
    assert names['_loader_sp']==0x2002f7f8
    for sname,s in S.items():
        if s[3] and s[8]:
            assert s[3]%s[8]==0
    dump=subprocess.check_output([str(tools/'llvm-objdump.exe'),'--demangle','-d',str(elf)],text=True,encoding='utf8')
    ix={};human={}
    pat=re.compile(r'^\s*(8[0-9a-f]{6}):\s+([0-9a-f]{4}(?: [0-9a-f]{4})?)\s+(\S+)\s*(.*)')
    pp=re.compile(r'^(08[0-9a-f]{6}) <(.*)>:')
    for line in dump.splitlines():
        m=pp.match(line)
        if m:human[int(m.group(1),16)]=m.group(2);continue
        m=pat.match(line)
        if not m:continue
        pc=int(m.group(1),16);op=m.group(3);oper=m.group(4).strip()
        if op.startswith('.'): continue
        ix[pc]=(op,oper,4 if len(m.group(2))>4 else 2)
    mkeys=sorted(maps);hkeys=sorted(human);fkeys=sorted(fn)
    code=lambda pc: maps[mkeys[bisect.bisect_right(mkeys,pc)-1]]=='t'
    getname=lambda pc:human.get(hkeys[bisect.bisect_right(hkeys,pc)-1],'')
    getfn=lambda pc:fkeys[bisect.bisect_right(fkeys,pc)-1]
    def incode(pc):
        if not code(pc) or pc not in ix:return False
        k=getfn(pc)
        return pc<(k+fn[k] if fn[k] else fkeys[bisect.bisect_right(fkeys,k)])
    calls=collections.defaultdict(set)
    for pc,sz in fn.items():
        if not code(pc) or pc not in ix:print('func invalid',hex(pc),sz,human.get(pc))
    for i,w in enumerate(g('<72I',b,0)):
        if i and w:assert w&1 and w-1 in ix and code(w-1),(i,hex(w))
    bad=[];target={};lit={}
    for pc,(op,oper,size) in ix.items():
        if not incode(pc): continue
        if br.match(op):
            a=re.search(r'0x([0-9a-f]+)',oper)
            if not a:continue
            t=int(a.group(1),16)
            target[pc]=t
            if op in ['bl','blx'] or (t in fn and t!=getfn(pc)):calls[getfn(pc)].add(t)
            if not incode(t):bad.append(('branch',hex(pc),getname(pc),op,oper))
        if '[pc' in oper and 'ldr' in op:
            m=re.search(r'@\s*0x([a-f0-9]+)',oper)
            if not m:continue
            t=int(m.group(1),16)
            if not (base<=t<elfend and not code(t) and t%4==0):bad.append(('LDR',hex(pc),getname(pc),oper))
            lit[pc]=(t,g('<I',b,t-base)[0])
    print('version',ver,'addr/size match','ELF',len(fn),'funcs',len(target),'direct jumps',len(lit),'PC loads',len(bad),'flagged')
    for e in bad[:14]:print(e)
    starts=[k for k,v in human.items() if v in ['opendm40::native::pre_main','opendm40::new_app','opendm40::main','opendm40::dragon_art::open','opendm40::ui::zh::open']]
    seen=set();stack=starts.copy()
    while stack:
        a=stack.pop()
        if a in seen or human.get(a)=='opendm40::run':continue
        seen.add(a)
        stack.extend(calls[a])
    print('boot graph',len(seen),'functions',sum(fn.get(pc,0) for pc in seen),'bytes')
    for pc,(t,v) in sorted(lit.items()):
        if getfn(pc) not in seen:continue
        if names['__b_end']<=v<0x8080000 or names['__sram_bss_end']<v<0x20100000 or 0x10010000<v<0x10100000:
            if 0x8080000<=v<0x80a0000 and v&1 and v-1 in ix:continue
            bad.append(('suspect literal',hex(pc),getname(pc),hex(v)))
            print(*bad[-1])
    jumps=0
    for pc,(op,oper,size) in ix.items():
        if op not in ['tbb','tbh'] or not incode(pc) or getfn(pc) not in seen:continue
        mi=bisect.bisect_left(mkeys,pc+4)
        lo,hi=mkeys[mi:mi+2]
        assert lo==pc+4 and maps[lo]=='d' and maps[hi]=='t'
        raw=b[lo-base:hi-base]
        vals=raw if op=='tbb' else g('<'+'H'*(len(raw)//2),raw)
        for idx,entry in enumerate(vals):
            if entry==0 and idx==len(vals)-1:continue
            dest=pc+4+entry*2
            if not incode(dest) or getfn(dest)!=getfn(pc):
                bad.append(('bad table',hex(pc),idx,hex(dest)))
                print(*bad[-1])
            jumps+=1
    print('boot table jumps',jumps)
    outlined=[k for k in fn if human.get(k,'').startswith('OUTLINED_FUNCTION_')]
    hazards=0; nested=0
    for k in sorted(outlined):
        paths=[(p,ix[p][0],ix[p][1].split(' @')[0]) for p in range(k,k+fn[k],2) if p in ix]
        for i,(pc,op,arg) in enumerate(paths):
            if op not in ['bl','blx']:continue
            nested+=1
            protected=any('lr' in a for _,_,a in paths[:i]) or any(u.startswith('pop') and 'pc' in a for _,u,a in paths[i+1:])
            kind='review LR' if protected else 'LOST LR'
            hazards+=int(not protected)
            callers=[f'{getname(p)}@{p:#010x}' for p,t in target.items() if t==k]
            print(f'{kind} {human[k]} {pc:#010x} {op} {arg.split(" <")[0]} overwrites LR with {pc+ix[pc][2]+1:#010x}')
            print('   ',' '.join(callers[:4]))
    print('outlined helpers',len(outlined),'nested BL/BLX',nested,'unprotected',hazards)
    passed=not bad and not nested
    print('PASS' if passed else 'FAIL')
    return locals()
if __name__=='__main__':
    if sys.flags.optimize:sys.exit('Run without -O so ELF and image assertions remain active.')
    failed=False
    for ver in sys.argv[1:] or ['4']:
        failed |= not load(ver)['passed']
    sys.exit(int(failed))