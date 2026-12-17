// Optional rebuild of the checked-in fixture with Node 22+ and host rustc.
// Run after changing the instrument UI. The main editor build is Rust-free.
const fs=require('node:fs'),path=require('node:path'),z=require('node:zlib')
const cp=require('node:child_process'),vm=require('node:vm'),assert=require('node:assert/strict')
process.chdir(path.resolve(__dirname,'..'))
const read=f=>fs.readFileSync(f,'utf8').replaceAll('\r','')
const out=fs.mkdtempSync(path.resolve('wd24-meter-'))
const base='wd24fw/firmware/tools/ui-render/'
const test=read(base+'main.rs').replaceAll('../../src/','wd24fw/firmware/src/')
 .replace(/^mod (host|scope_add|decode_ui|readme|manual|stock);/gm,(_,m)=>'#[path="'+base+m+'.rs"]mod '+m+';')
 .replace('fn main() {','fn unused_original_main() {')
 .replace('pub mod probe {','pub mod probe {pub fn begin_key(kind:u8,bg:u16,_:u32){begin(kind,bg)}')+'\n'+
 read('wd24-ui-test.rs').split('fn check_keys(')[0]+read('wd21-studio/meter-samples.rs')
const src=path.join(out,'render.rs'),exe=path.join(out,process.platform==='win32'?'render.exe':'render')
fs.writeFileSync(src,test.replaceAll('"wd24fw/', '"../wd24fw/').replaceAll('"WDANIM.DAT"','"../WDANIM.DAT"'))
const opt={env:{...process.env,CARGO_PKG_VERSION:'0.4.1'},windowsHide:true,stdio:'inherit'}
cp.execFileSync('rustc',['--edition','2021','--cfg','test','-C','opt-level=1','-A','warnings',src,'-o',exe],opt)
const {brush,unpack,validate}=vm.runInNewContext(read('wd21-studio/codec.js')+'\n'+read('wd21-studio/brush.js')+'\n;({brush,unpack,validate})')
let files
const planes=['wd15-probe.DAT','claude-skins/Mint/WDSKIN.DAT','claude-skins/Amber/WDSKIN.DAT'].map((f,i)=>{
 const theme=unpack(validate(fs.readFileSync(f))).theme
 const cwd=path.join(out,String(i))
 fs.mkdirSync(cwd)
 cp.execFileSync(exe,[path.resolve(f)],{...opt,cwd})
 const names=fs.readdirSync(cwd).filter(n=>n.endsWith('.rgb')).sort()
 if(files)assert.deepEqual(names,files)
 else files=names
 return {cwd,theme}
})
const key=([a,b,c])=>(a*65536+b)*65536+c
const colors=new Map()
function add(v){
 const ink=key(planes.map(({theme})=>brush(theme,v)))
 if(!colors.has(ink))colors.set(ink,v)
}
for(let i=0;i<6;i++)add([i])
for(const [i,j] of [[4,3],[0,2],[0,3],[0,1],[4,2],[0,4],[0,5],[4,5],[5,0],[0,6],[4,6],[0,0xfd20],[7,2],[4,0x87bb],[5,4],[1,0],[0,0xf800],[0,0x07e0]]){
 for(const n of [1,3])add([i,j,n,2])
 for(let n=1;n<32;n++)add([i,j,n])
 for(let n=1;n<15;n++){add([i,j,n,1]);add([j,i,n,1])}
}
const index={},recipes=[],codes=new Map(),chunks=[]
let at=0
assert.equal(files.length,93*2+16)
for(const file of files){
 const [a,b,c]=planes.map(({cwd})=>fs.readFileSync(path.join(cwd,file)))
 const ids=Buffer.alloc(a.length/2)
 for(let i=0;i<a.length;i+=2){
  const p=a.readUInt16LE(i),q=b.readUInt16LE(i),r=c.readUInt16LE(i)
  const color=(p*65536+q)*65536+r
  if(!codes.has(color)){
   const v=p===q&&p===r?p:colors.get(color)
   assert.notEqual(v,undefined, file+' / '+[p,q,r]+' pixel '+i/2)
   codes.set(color,recipes.length)
   recipes.push(v)
  }
  ids[i/2]=codes.get(color)
 }
 index[file.slice(0,-4)]=at
 at+=ids.length
 chunks.push(ids)
}
assert(recipes.length<256)
const payload=z.deflateSync(Buffer.concat(chunks),{level:9})
fs.writeFileSync(path.join(__dirname,'meter-scenes.json'),JSON.stringify({index,recipes,bytes:at,compressed:payload.toString('base64')})+'\n')
console.log('PASS',files.length,'frames,',recipes.length,'palette entries,',payload.length,'compressed bytes')
fs.rmSync(out,{recursive:true})
