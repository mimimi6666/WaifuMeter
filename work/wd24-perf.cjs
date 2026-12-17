// Offline WM redraw accounting. Run: node work/wd24-perf.cjs [wd21|wd24]
// Uses the host LCD emulator and a RAM-only FAT image. Does not flash hardware.
'use strict'
const fs = require('node:fs'), path = require('node:path'), cp = require('node:child_process')
const assert = require('node:assert/strict')
const read = p => fs.readFileSync(p, 'utf8').replaceAll('\r','')
const selected = process.argv[2] || 'both'
assert(['both','wd21','wd24'].includes(selected))
const tmp = path.join(__dirname, 'wd24-perf-tmp')
fs.mkdirSync(tmp, {recursive:true})
const toolroot = process.env.WAIFUMETER_TOOLROOT || __dirname
const rust = path.join(toolroot, 'rust-local/bin')
const libs = path.join(toolroot, 'rust-local/lib/rustlib/x86_64-pc-windows-gnu/bin')
const env = {...process.env, TEMP:tmp, TMP:tmp, CARGO_PKG_VERSION:'0.4.1',
             Path:[rust, libs, process.env.Path].join(';')}
const bars=new Map()
function run(version) {
  const dir = path.join(tmp,version), src = path.join(__dirname,version+'fw/firmware')
  const opts = {cwd:dir,env,windowsHide:true,timeout:180000}
  fs.mkdirSync(dir,{recursive:true})
  // Copy locally so instrumentation never changes a firmware source or release file.
  for(const sub of ['src','tools/ui-render'])
    fs.cpSync(path.join(src,sub),path.join(dir,sub),{recursive:true})
  fs.copyFileSync(path.join(__dirname,'WDANIM.DAT'),path.join(dir,'WDANIM.DAT'))
  const zhFile=path.join(dir,'src/zh.rs')
  const lang=read(zhFile)
  const marker='fn read(off:usize,d:&mut[u8]){'
  assert(lang.includes(marker),'WDLANG read hook changed')
  fs.writeFileSync(zhFile,lang.replace(marker, marker+
    '\n crate::PERF_LANG_COUNT.fetch_add(1,Relaxed); crate::PERF_LANG_BYTES.fetch_add(d.len(),Relaxed);'))
  const host = read(path.join(src,'tools/ui-render/main.rs')).replaceAll('../../src/','src/')
    .replace(/^mod (host|scope_add|decode_ui|readme|manual|stock);/gm,
             (_,m)=> '#[path="tools/ui-render/'+m+'.rs"]mod '+m+';')
    .replace('fn main() {','fn unused_original_main() {')
    .replace('pub mod probe {','pub mod probe {pub fn begin_key(kind:u8,bg:u16,_:u32){begin(kind,bg)}')
  const ui = read(path.join(__dirname,'wd21-ui-test.rs')).split('fn compare_strips(')[0]
    .replaceAll('wd21fw/firmware/src/','src/')
    .replace(/fn display\([\s\S]*?(?=\/\/ Host only\.)/,'')
  const bench = read(path.join(__dirname,'wd24-perf.rs'))
  fs.writeFileSync(path.join(dir,'bench.rs'),[host,ui,bench].join('\n'))
  const args=['--edition','2021','--cfg','test','-C','opt-level=0','-A','warnings','bench.rs','-o','bench.exe']
  if(version==='wd24')args.unshift('--cfg','wd24')
  cp.execFileSync(path.join(rust,'rustc.exe'),args,{...opts,stdio:'inherit'})
  const palettes=version==='wd24'?['wd15-probe.DAT','wd18-editor-shots/lower.dat'].map(p=>path.join(__dirname,p)):[]
  const out=cp.execFileSync(path.join(dir,'bench.exe'),palettes,{...opts,encoding:'utf8',stdio:['ignore','pipe','inherit']})
  fs.writeFileSync(path.join(dir,'trace.tsv'),out)
  for (const line of out.trim().split(/\r?\n/).filter(l=>l.startsWith('BAR\t'))) {
    const [,layout,scene,hash]=line.split('\t')
    if(bars.has(scene))assert.equal(bars.get(scene),hash,'bar change: '+layout+' '+scene)
    else bars.set(scene,hash)
  }
  const rows=out.trim().split(/\r?\n/).filter(l=>l.startsWith('PERF\t')).map(l=>{
    const [tag,layout,scene,stage,scope,...numbers]=l.split('\t')
    const [ms,invocations,dirty,px,wins,bus,pages,lang,langBytes,maxPx,maxWins,maxBus,maxPages]=numbers.map(Number)
    assert(numbers.length===13 && numbers.every(n=>Number.isSafeInteger(+n)&&+n>=0),l)
    assert.equal(bus,px+11*wins,l)
    return {layout,scene,stage,scope,ms,invocations,dirty,px,wins,bus,pages,lang,langBytes,maxPx,maxWins,maxBus,maxPages}
  })
  const timed=rows.filter(r=>r.stage==='steady'&&r.scope==='all')
  assert(timed.length>0)
  for(const r of timed){
    const parts=rows.filter(p=>p.stage==='steady'&&p.scene===r.scene&&p.layout===r.layout&&p.scope!=='all')
    assert.equal(parts.length,4)
    for(const key of ['px','wins','bus','pages','lang','langBytes'])
      assert.equal(r[key],parts.reduce((n,p)=>n+p[key],0),r.scene+' '+r.layout+' '+key)
    const stats=parts.find(p=>p.scope==='stats')
    const trend=parts.find(p=>p.scope==='graph')
    console.log([r.layout,r.scene,r.ms+'ms','LCD='+r.px,'windows='+r.wins,
                 'pages='+r.pages,'stats='+stats.px,'graph='+trend.px,
                 'updates='+trend.dirty,'auxSPI='+(stats.pages+trend.pages)+'/'+(stats.lang+trend.lang),
                 'peak='+r.maxPx].join(' '))
  }
  fs.writeFileSync(path.join(dir,'results.json'),JSON.stringify(rows,null,2))
  return rows
}
const versions=selected==='both'?['wd21','wd24']:[selected]
const all=versions.flatMap(run)
if(selected==='both'){
  assert.equal(bars.size,15)
  console.log('PASS: WD21 and both WD24 modes have matching bar pixels across all 15 replay sequences.')
  for (const r of all.filter(p=>p.layout==='wd21'&&p.stage==='steady'&&p.scope==='mainbar')){
    const other=all.filter(p=>p.layout!=='wd21'&&p.stage===r.stage&&p.scope===r.scope&&p.scene===r.scene)
    assert.equal(other.length,2)
    for(const p of other)assert.equal(p.invocations,r.invocations,'conversion count: '+r.scene)
  }
  const steady=all.filter(p=>p.stage==='steady'&&p.scope==='all')
  const compare=['scene,layout,pixels,windows,lcd_bus_words,delta_bus_pct,pages,lang_reads,lang_bytes,peak_bus_words_per_10ms']
  for(const s of steady){
    const r=steady.find(p=>p.layout==='wd21'&&p.scene===s.scene)
    assert.equal(s.ms,10000)
    assert.equal(r.ms,s.ms)
    for(const key of ['pages','lang','langBytes'])
      assert.equal(s[key],r[key],s.scene+' '+s.layout+' steady external storage '+key)
    compare.push([s.scene,s.layout,s.px,s.wins,s.bus,((s.bus/r.bus-1)*100).toFixed(1),s.pages,
                  s.lang,s.langBytes,s.maxBus].join(','))
  }
  fs.writeFileSync(path.join(tmp,'steady.csv'),compare.join('\n')+'\n')
  fs.writeFileSync(path.join(tmp,'all.json'),JSON.stringify(all,null,2))
}
