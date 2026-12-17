"""Exercise the release binary, no USB access. Test only synthetic meter pages."""
import sys,types
from pathlib import Path
root=Path(__file__).resolve().parent
path=root/'wd24-model-test.py'
m=types.ModuleType("arm22")
m.__file__=str(path)
src=path.read_text(encoding="utf-8").replace("work = root / 'wd24-model-test'", "work = root / 'wd24-toggle'")
src=src.replace("        call('repaint',0,3000,0)","        # A strip tap never requests a full redraw.")
src=src.replace("    result={'first':frame()}", '''
    def strip():
        return [v for j,v in enumerate(ns['fb']) if 205<=j//480<255 and 7<=j%480<262]
    def outer():
        return [v for j,v in enumerate(ns['fb']) if not (205<=j//480<255 and 7<=j%480<262)]
    call('flush')
    ns['snap']=True
    ns['save']('start')
    initial=ns['fb'].copy()
    start=strip()
    saved=outer()
    tap(100,220,'trend')
    assert strip()!=start, 'no switch'
    assert saved==outer(), 'affected unrelated area'
    trend=strip()
    tap(250,249,'back')
    if strip()!=start:
        diff=[(i%480,i//480,hex(a),hex(b)) for i,(a,b) in enumerate(zip(initial,ns['fb'])) if a!=b]
        print('differences',len(diff),diff[:5],diff[-4:])
    assert strip()==start and saved==outer(), 'stale pixels on return'
    for x,y in [(6,235),(262,232),(108,194),(200,255)]:
        tap(x,y,'gap')
        assert strip()==start and saved==outer(),(x,y)
    for x,y in [(7,195),(261,254),(220,239),(27,225)]:
        tap(x,y,'edge')
        assert saved==outer() and strip()==(trend if x==7 or x==220 else start),(x,y)
    print('PASS release App::tap',test,'default 3 columns, 6 transitions, four near misses, no writes outside strip',flush=True)
    return
''')
exec(compile(src,str(path),'exec'),vars(m))
for model,test,saved in [('A','base',0),('B','frag',1),('C','pack',2)]:
    ns=m.boot(model,test,saved)
    m.ui(ns,test)
