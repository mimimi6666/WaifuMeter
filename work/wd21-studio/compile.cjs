const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict')
const {brush,portrait,onMeter,unpack,validate,mix}=vm.runInNewContext(fs.readFileSync(__dirname+'/codec.js','utf8')+'\n'+fs.readFileSync(__dirname+'/brush.js','utf8')+'\n;({brush,portrait,onMeter,unpack,validate,mix})')
const dir=__dirname+'/../'
const packed=f=>unpack(validate(fs.readFileSync(dir+f)))
const al=packed('wd15-probe.DAT'),be=packed('../outputs/WD17-Claude/Mint/WDSKIN.DAT')
const A=al.theme,B=be.theme,C=packed('../outputs/WD17-Claude/Amber/WDSKIN.DAT').theme
const pair=(a,b,c)=>(a*65536+b)*65536+c
function ppm(f){
 const raw=fs.readFileSync(f)
 assert.equal(raw.subarray(0,15).toString(),'P6 480 320 255\n')
 const data=new Uint16Array(480*320)
 for(let j=15,k=0;j<raw.length;j+=3,k++)data[k]=(raw[j]>>3)<<11|(raw[j+1]>>2)<<5|raw[j+2]>>3
 return data
}
const candidates=new Map()
const add=v=>{const key=pair(brush(A,v),brush(B,v),brush(C,v));if(!candidates.has(key))candidates.set(key,v)}
for(let i=0;i<6;i++)add([i])
// The TAB and STOP backgrounds also become the antialias base of a glyph.
for(let n=1;n<=99;n++)add([0,65535,Math.floor(n*255/100),3])
for(let [i,j] of [[4,3],[0,2],[0,3],[0,1],[4,2],[0,4],[0,5],[4,5],[5,0],[0,6],[4,6],[0,0xfd20],[7,2]]){
 for(let n of [1,3])add([i,j,n,2])
 for(let n=1;n<32;n++)add([i,j,n])
 for(let n=1;n<15;n++){add([i,j,n,1]);add([j,i,n,1])}
}
const ind=new Map(),recipes=[]
const stamp=r=>{const k=JSON.stringify(r);if(!ind.has(k)){ind.set(k,recipes.length);recipes.push(r)}return ind.get(k)}
const graphColor=mix(A[0],A[3],10)
const imgs=['skin-meter','skin-scope','skin-combined','skin-gen-Sine','wd9-scene-pw-nominal','wd9-scene-alert-overload-toast','skin-ol','skin-hold']
const frames=imgs.map((name,k)=>{
 const a=ppm(dir+'wd17-probe/'+name+'.ppm'),b=ppm(dir+'wd17-scene-skin/139c1058c9a0/'+name+'.ppm'),dst=Buffer.alloc(307200)
 const amber=ppm(dir+'wd17-scene-skin/3a669fd4e06d/'+name+'.ppm')
 const missed=new Map()
 const m=k===0?k:k+1
 let marked=0
 for(let n=0;n<a.length;n++){
  const x=n%480,y=n/480|0,c=a[n],d=b[n]
  let code
  if(onMeter(m)&&portrait(x,y))code=stamp([0])
  else if(c===graphColor&&((m===2||m===3)&&x>=154&&x<390&&y>=144&&y<300||m===5&&x>=275&&x<395&&y>=176&&y<256)){code=65535;marked++}
  else if(c===d&&c===amber[n])code=stamp(c)
  else {
   const value=candidates.get(pair(c,d,amber[n]))
   if(!value){
    const key=c.toString(16)+'>'+d.toString(16)
    const hit=missed.get(key)||{n:0,x,y};hit.n++;missed.set(key,hit)
   }
   code=stamp(value||d)
  }
  dst.writeUInt16LE(code,n*2)
 }
 console.log(name,marked,missed.size,'unknown',Array.from(missed.entries()).sort((a,b)=>b[1].n-a[1].n).slice(0,10))
 assert.equal(missed.size,0,'Palette coverage gap '+name)
 return dst
})
module.exports={frames,recipes}