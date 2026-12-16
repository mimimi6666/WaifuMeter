// Index firmware pixels by the same theme ramps as the WD17 editor.
// All frames consume their own recipes array. 0xffff is a dynamic watermark.
'use strict'
const fs=require('node:fs'),z=require('node:zlib'),vm=require('node:vm'),assert=require('node:assert/strict'),path=require('node:path')
const read=f=>fs.readFileSync(path.join(__dirname,f))
const {brush,portrait,unpack,validate,mix}=vm.runInNewContext(read('wd17-studio/codec.js')+'\n'+read('wd17-studio/brush.js')+'\n;({brush,portrait,unpack,validate,mix})')
const [A,B,C]=['wd15-probe.DAT','../outputs/WD17-Claude/Mint/WDSKIN.DAT','../outputs/WD17-Claude/Amber/WDSKIN.DAT'].map(f=>unpack(validate(read(f))).theme)
const pair=(a,b,c)=>(a*65536+b)*65536+c
const candidates=new Map()
const add=v=>{const key=pair(brush(A,v),brush(B,v),brush(C,v));if(!candidates.has(key))candidates.set(key,v)}
for(let i=0;i<6;i++)add([i])
for(let n=1;n<=99;n++)add([0,65535,Math.floor(n*255/100),3])
for(const [i,j] of [[4,3],[0,2],[0,3],[0,1],[4,2],[0,4],[0,5],[4,5],[5,0],[0,6],[4,6],[0,0xfd20],[7,2],[4,0x87bb],[5,4],[1,0],[0,0xf800],[0,0x07e0]]){
 for(const n of [1,3])add([i,j,n,2])
 for(let n=1;n<32;n++)add([i,j,n])
 for(let n=1;n<15;n++){add([i,j,n,1]);add([j,i,n,1])}
}
const names=JSON.parse(read('wd17-panels/names.json'))
const graphColor=mix(A[0],A[3],10)
const recipes=[],index=new Map()
const stamp=k=>{if(index.has(k))return index.get(k);index.set(k,recipes.length);recipes.push(k);return recipes.length-1}
stamp([0])
const columns=[0,1,2].map(id=>{
 const b=z.inflateSync(read('wd17-panels/source-'+id+'.bin'))
 assert.equal(b.length,names.length*307200)
 return new Uint16Array(b.buffer,b.byteOffset,b.length/2)
})
const pose=Uint8Array.from({length:153600},(_,i)=>portrait(i%480,Math.floor(i/480)))
const missed=new Map(),cache=new Map()
const frames=names.map((name,k)=>{
 const [a,b,c]=columns.map(v=>v.subarray(k*153600,(k+1)*153600))
 const meter=!name.startsWith('W')&&!name.startsWith('gen-')
 const page=Buffer.alloc(307200),dst=new Uint16Array(page.buffer,page.byteOffset,153600)
 const power=name.startsWith('W')
 for(let i=0;i<a.length;i++){
   if(meter&&pose[i])continue
   const x=i%480,y=Math.floor(i/480)
   if(power&&a[i]===graphColor&&x>=275&&x<395&&y>=176&&y<256){dst[i]=65535;continue}
   const key=pair(a[i],b[i],c[i])
   let id=cache.get(key)
   if(id===undefined){
    const value=a[i]===b[i]&&a[i]===c[i]?a[i]:candidates.get(key)
    if(value===undefined){missed.set(key,[name,x,y,...[a[i],b[i],c[i]].map(v=>v.toString(16))]);id=0}
    else id=stamp(value)
    cache.set(key,id)
   }
   dst[i]=id
 }
 return page
})
if(missed.size)console.error([...missed.values()].slice(0,20))
assert.equal(missed.size,0,'Unmatched panel colour recipes')
assert.deepEqual(recipes[0],[0])
for(const name of ['V0','V1','V2','V3','A0','A1','A2','A3','ohm','ohm-on','cap']){
 const base=name[0]==='A'||name[0]==='V'?'6':'7'
 for(const hold of ['','-hold']){
  const slot=names.indexOf(name+'-r'+base+hold)
  assert(slot>=0)
  names.push(name+hold);frames.push(frames[slot])
 }
}
if(require.main===module)console.log('PASS',names.length,'panel frames,',recipes.length,'colour recipes, 3 theme fixtures, all pixels mapped.')
module.exports={frames,recipes,names}