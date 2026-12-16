'use strict';
// WD11 / 1.0. Fixed dimensions. Untrusted imports cannot specify file paths,
// geometry, scripts, instructions or allocations. Byte offsets match skin.rs.
const P=4096,SIZE=99*P,FACE=33*P,HOME=61*P
const crcTable=Uint32Array.from({length:256},(_,v)=>{for(let k=0;k<8;k++)v=v&1?0xedb88320^(v>>>1):v>>>1;return v})
function crc(bytes){let c=-1;for(const x of bytes)c=crcTable[(c^x)&255]^(c>>>8);return (~c)>>>0}
const view=b=>new DataView(b.buffer,b.byteOffset,b.byteLength)
function seal(b){
 const v=view(b)
 for(let i=1;i<99;i++)v.setUint32(28+4*i,crc(b.subarray(i*P,(i+1)*P)),true)
 v.setUint32(P-4,crc(b.subarray(0,P-4)),true)
 return b
}
function rgb(c){return [Math.floor((c>>11)*255/31),Math.floor((c>>5&63)*255/63),Math.floor((c&31)*255/31)]}
function enc(r,g,b){return Math.round(31*r/255)<<11|Math.round(63*g/255)<<5|Math.round(31*b/255)}
const hex=c=>'#'+rgb(c).map(x=>x.toString(16).padStart(2,'0')).join('').toUpperCase()
const parseHex=h=>enc(...[1,3,5].map(i=>parseInt(h.slice(i,i+2),16)))
const lookup=Uint32Array.from({length:65536},(_,c)=>{const [r,g,b]=rgb(c);return 0xff000000|b<<16|g<<8|r})
const roles=b=>Array.from({length:6},(_,i)=>view(b).getUint16(424+i*2,true))
function badRoles(cs){
 return cs.map((c,i)=>{
  const y=2*(c>>11)+2*(c>>5&63)+(c&31)
  return (i===0||i===4?y>59:y<142)?i:-1
 }).filter(k=>k>=0)
}
function validate(b){
 if(b.byteLength!==SIZE)throw Error('大小不符。請選擇 396 KiB 的 WDSKIN.DAT。')
 const h=view(b)
 if(h.getUint32(0,true)!==0x31314457||h.getUint32(4,true)!==0x10063)throw Error('素材包格式不符。請選擇 WaifuMeter 匯出的 WDSKIN.DAT。')
 if(h.getUint32(P-4,true)!==crc(b.subarray(0,P-4)))throw Error('檔頭校驗失敗。原來的專案已保留。')
 if(badRoles(roles(b)).length||b[436]>4||b[437]>10||b[438]>1)throw Error('素材包的色彩或動畫設定超出支援範圍。')
 for(let i=1;i<99;i++)if(h.getUint32(28+4*i,true)!==crc(b.subarray(i*P,(i+1)*P)))throw Error('第 '+i+' 頁校驗失敗。原來的專案已保留。')
 return b
}
function unpack(b){
 const pal=Array.from({length:256},(_,i)=>view(b).getUint16(448+i*2,true))
 const img=(off,n)=>Uint16Array.from(b.subarray(off,off+n),k=>pal[k])
 const body=[img(P,65536),img(17*P,65536)]
 const keyed=view(b).getUint32(2740,true)===0x3159454b
 const layers=body.map((a,k)=>{
  if(!keyed||!(b[2744]&(1<<k)))return null
  const alpha=Uint8Array.from(b.subarray((1+k*16)*P,(17+k*16)*P),n=>n===255?0:255)
  return {alpha,fg:a.slice()}
 })
 // LG is an opt-in install request. The file does not contain the language pack.
 const meterLang=b[438]===0&&b[439]===76&&b[440]===71&&b[441]>=1&&b[441]<=3?b[441]:0
 return {meterLang,pal,theme:roles(b),body,layers,autoHome:keyed&&!!(b[2744]&4),shadeHint:keyed?Math.min(b[2745],100):70,
  hit:typeof hotBox==='undefined'?null:hotBox.read(b),petEye:typeof petLab==='undefined'?null:petLab.readEye(b),
  faces:Array.from({length:28},(_,i)=>img(FACE+i*P,4032)),
  home:img(HOME,153600),mark:b.slice(1024,2224),breath:b[436],fade:b[437],pet:typeof petLab==='undefined'?null:petLab.read(b)}
}
// Weighted median cut on the bounded RGB565 domain. Reserve theme inks,
// then map each used RGB565 value once, so all expression edges agree.
function quantize(frames,fixed,limit=256){
 const freq=new Uint32Array(65536)
 for(const [a] of frames)for(const c of a)freq[c]++
 const pal=Array.from(new Set(fixed))
 for(const c of pal)freq[c]=0
 const used=[]
 for(let c=0;c<freq.length;c++)if(freq[c])used.push(c)
 const ch=(c,k)=>k===0?(c>>11)*2:k===1?c>>5&63:(c&31)*2
 function box(colors){
  let weight=0
  const lo=[64,64,64],hi=[0,0,0]
  for(const c of colors){
   weight+=freq[c]
   for(let k=0;k<3;k++){let v=ch(c,k);if(v<lo[k])lo[k]=v;if(v>hi[k])hi[k]=v}
  }
  const span=hi.map((v,i)=>v-lo[i]),range=Math.max(...span)
  return {colors,weight,k:span.indexOf(range),score:range*Math.sqrt(weight)}
 }
 const boxes=used.length?[box(used)]:[]
 while(pal.length+boxes.length<limit&&boxes.length){
  boxes.sort((a,b)=>b.score-a.score)
  const {colors,weight,k,score}=boxes[0]
  if(!score)break
  colors.sort((a,b)=>ch(a,k)-ch(b,k))
  let n=0,i=0
  do n+=freq[colors[i++]];while(i<colors.length-1&&n<weight/2)
  boxes.splice(0,1,box(colors.slice(0,i)),box(colors.slice(i)))
 }
 for(const {colors,weight} of boxes){
  let r=0,g=0,b=0
  for(const c of colors){const n=freq[c];r+=(c>>11)*n;g+=(c>>5&63)*n;b+=(c&31)*n}
  pal.push(Math.round(r/weight)<<11|Math.round(g/weight)<<5|Math.round(b/weight))
 }
 const lut=new Uint8Array(65536)
 for(const c of used){
  let best=1e8
  for(let i=0;i<pal.length;i++){
   const v=pal[i],dr=(v>>11)-(c>>11),dg=(v>>5&63)-(c>>5&63),db=(v&31)-(c&31)
   const e=dr*dr*8+dg*dg*3+db*db*5
   if(e<best){best=e;lut[c]=i;if(!e)break}
  }
 }
 fixed.forEach(c=>lut[c]=pal.indexOf(c))
 return {lut,pal}
}
function encode(data,base,rebuild){
 const b=base.slice(),v=view(b)
 b[436]=data.breath;b[437]=data.fade;b[438]=0
 if([1,2,3].includes(data.meterLang))b.set([76,71,data.meterLang],439)
 else if(b[439]===76&&b[440]===71)b.fill(0,439,442)
 data.theme.forEach((c,i)=>v.setUint16(424+i*2,c,true))
 b.set(data.mark,1024)
 if(typeof petLab!=='undefined')petLab.write(data,b)
 if(typeof hotBox!=='undefined')hotBox.write(data.hit,b)
 if(rebuild){
  const frames=[[data.body[0],P],[data.body[1],17*P],[data.home,HOME],...data.faces.map((a,i)=>[a,FACE+i*P])]
  const flags=(data.layers?.[0]?1:0)|(data.layers?.[1]?2:0)|(data.autoHome?4:0)
  const {lut,pal}=quantize(frames,[...data.theme,0xffff,0x0000],flags&3?255:256)
  b.fill(0,448,960)
  pal.forEach((c,i)=>v.setUint16(448+2*i,c,true))
  for(const [pix,offset] of frames)for(let i=0;i<pix.length;i++)b[offset+i]=lut[pix[i]]
  // Opaque screen, shared palette. Reserve index 255 for background
  // membership so enclosed hair gaps also survive a later DAT re-import.
  if(flags){
   v.setUint32(2740,0x3159454b,true);b[2744]=flags;b[2745]=data.shadeHint??85
   if(flags&3)v.setUint16(448+2*255,data.theme[0],true)
   for(let k=0;k<2;k++)if(flags&(1<<k)){
    const layer=data.layers[k],off=(1+k*16)*P
    for(let i=0;i<65536;i++)if(!layer.alpha[i]&&data.body[k][i]===data.theme[0])b[off+i]=255
   }
  }else if(v.getUint32(2740,true)===0x3159454b)b.fill(0,2740,2746)
 }
 return validate(seal(b))
}
function cropFace(body){
 const f=new Uint16Array(4032)
 for(let y=0;y<56;y++)f.set(body.subarray((y+87)*256+102,(y+87)*256+174),y*72)
 return f
}
// A dark, connected matte may be baked into an opaque character sheet.
// Never do a global replace. Isolated ink, brows and book details stay intact.
function matchPaper(pix,from,to,w=256,tolerance=0){
 const h=pix.length/w,seen=new Uint8Array(pix.length),q=new Uint32Array(pix.length)
 let n=0
 const r=from>>11,g=from>>5&63,b=from&31
 function offer(i){
  if(seen[i])return
  seen[i]=1
  const c=pix[i]
  if(c!==from&&(!tolerance||Math.abs((c>>11)-r)>tolerance||Math.abs((c>>5&63)-g)>2*tolerance||Math.abs((c&31)-b)>tolerance))return
  q[n++]=i
 }
 for(let x=0;x<w;x++){offer(x);offer((h-1)*w+x)}
 for(let y=1;y<h-1;y++){offer(y*w);offer(y*w+w-1)}
 for(let j=0;j<n;j++){
  const i=q[j],x=i%w
  if(x)offer(i-1)
  if(x!==w-1)offer(i+1)
  if(i>=w)offer(i-w)
  if(i<pix.length-w)offer(i+w)
 }
 if(n<64)return 0
 for(let j=0;j<n;j++)pix[q[j]]=to
 return n
}
function showFrame(canvas,src){
 const ctx=canvas.getContext('2d',{alpha:false})
 const dst=ctx.createImageData(canvas.width,canvas.height)
 const pixels=new Uint32Array(dst.data.buffer)
 for(let i=0;i<pixels.length;i++)pixels[i]=lookup[src[i]]
 ctx.putImageData(dst,0,0)
}
function mix(c,d,n){
 const m=32-n
 return (((((c>>11)*m+(d>>11)*n+16)>>5)<<11)|((((c>>5&63)*m+(d>>5&63)*n+16)>>5)<<5)|(((c&31)*m+(d&31)*n+16)>>5))
}
function shade(mark,x,y){
 const a=x&3,b=y&3
 const value=(i,j)=>(mark[j*30+(i>>1)]>>((i&1)*4))&15
 const row=j=>value(x>>2,j)*(4-a)+value((x>>2)+1,j)*a
 return (row(y>>2)*(4-b)+row((y>>2)+1)*b+8)>>4
}