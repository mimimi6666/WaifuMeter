// Each optional PET1/EYE1 frame has its own palette. Index 0 preserves the
// underlying portrait. The first pixel occupies the low nibble in a pair.
const petLab=(()=>{
 const W=24,H=18,offset=2224,eyeOffset=2476,length=248
 const tagged=(b,p,tag)=>b.length>=p+4+length&&[...tag].every((ch,i)=>b[p+i]===ch.charCodeAt(0))
 const block=(b,p)=>new Uint8Array(b.subarray(p+4,p+4+length))
 const read=b=>tagged(b,offset,'PET1')?block(b,offset):null
 const readEye=b=>tagged(b,offset,'PET1')&&tagged(b,eyeOffset,'EYE1')?block(b,eyeOffset):null
 function write(data,b){
  const open=data.pet,closed=open?data.petEye:null
  for(const pixels of [open,closed]){
   if(pixels!=null&&(!ArrayBuffer.isView(pixels)||pixels.length!==length||pixels.byteLength!==length))
    throw Error('小夥伴的資料不完整，請重新匯入。')
  }
  for(const [pixels,p,tag] of [[open,offset,'PET1'],[closed,eyeOffset,'EYE1']]){
   if(pixels){
    b.set([...tag].map(ch=>ch.charCodeAt(0)),p);b.set(pixels,p+4)
   }else if(tagged(b,p,tag))b.fill(0,p,p+4+length)
  }
 }
 function pack(palette,indices){
  const out=new Uint8Array(length)
  palette.forEach((c,i)=>{out[2*i]=c;out[2*i+1]=c>>8})
  indices.forEach((v,i)=>out[32+(i>>1)]|=v<<(4*(i&1)))
  return out
 }
 const dragon=pack([0,0xffdf,0xb51d,0x30ea,0x8279,0xfcb9],
  [
   '          w      w      ',
   '          wl    lw      ',
   '          lwlwwlwl      ',
   '         lwwwwwwwwl     ',
   '      wwllwwwwwwwwwlww  ',
   '       llwwlwwwwlwwll   ',
   '        lwwdkwwwdkwl    ',
   '   ll    lwdkwwwdkwl    ',
   '   wlll  lwrrwwwwrrl    ',
   '    wllwwllwwwddwwl     ',
   '     wlwwwllllwlll      ',
   '    lwlwwwlwwwwwl       ',
   '       lwwwlwwlwl       ',
   ' w    lwwwwlwwlwl       ',
   ' lw  lwwwwllwwwwl       ',
   '  lwwwllwlwwllwl        ',
   '   lll  lwl  lwl        ',
   '         l    l         ',
  ].join('').split('').map(v=>' wldkr'.indexOf(v)))
 const heart=[0,0x318,0x7bc,0xffe,0xffe,0xffe,0x7fc,0x3f8,0x1f0,0xe0,0x40,0]
 const index=(s,i)=>s[32+(i>>1)]>>(4*(i&1))&15
 const color=(s,id)=>s[2*id]|s[2*id+1]<<8
 // The built-in dragon flattens the top line of its eyes while petting.
 const resting=dragon.slice()
 for(let i=6*W;i<7*W;i++){
  if(![3,4].includes(index(dragon,i)))continue
  const at=32+(i>>1),shift=4*(i&1)
  resting[at]=resting[at]&~(15<<shift)|1<<shift
 }
 const first=()=>model.pet||dragon
 const second=()=>model.pet?model.petEye||model.pet:resting
 // 432 samples at most. If there are >15 colours, split the widest
 // populated cluster and use its frequency-weighted RGB565 centroid.
 function reduce(samples){
  const counts=new Map()
  for(const c of samples)if(c!==-1)counts.set(c,(counts.get(c)||0)+1)
  if(!counts.size)throw Error('這張圖縮小後完全透明，請放大主體再匯入。')
  const channel=(c,k)=>k===0?c>>11:k===1?c>>5&63:c&31
  function group(colors){
   const total=colors.reduce((n,c)=>n+counts.get(c),0)
   let score=-1,axis=0
   for(let k=0;k<3;k++){
    const values=colors.map(c=>channel(c,k))
    const s=(Math.max(...values)-Math.min(...values))*(k===1?1:2)*Math.sqrt(total)
    if(s>score){score=s;axis=k}
   }
   return {colors,total,score,axis}
  }
  const groups=[group([...counts.keys()])]
  while(groups.length<Math.min(15,counts.size)){
   groups.sort((a,b)=>b.score-a.score)
   const {colors,total,axis}=groups.shift()
   colors.sort((a,b)=>channel(a,axis)-channel(b,axis))
   let i=0,n=0
   do{n+=counts.get(colors[i++])}while(n<total/2&&i<colors.length-1)
   groups.push(group(colors.slice(0,i)),group(colors.slice(i)))
  }
  const palette=[0],lut=new Map()
  for(const {colors,total} of groups){
   const mean=k=>Math.round(colors.reduce((n,c)=>n+counts.get(c)*channel(c,k),0)/total)
   const v=mean(0)<<11|mean(1)<<5|mean(2)
   palette.push(v)
   for(const c of colors)lut.set(c,palette.length-1)
  }
  return pack(palette,samples.map(c=>c===-1?0:lut.get(c)))
 }
 // Only a connected matte can be keyed. Auto requires a substantial
 // share of the actual source's perimeter, not any padding added for fit.
 function keyBorder(c,w,h,key){
  if(key==='none')return false
  const im=c.getImageData(0,0,w,h),d=im.data
  const border=[]
  for(let x=0;x<w;x++){border.push(x);if(h>1)border.push((h-1)*w+x)}
  for(let y=1;y<h-1;y++){border.push(y*w);if(w>1)border.push(y*w+w-1)}
  function match(i,green,tolerance){
   const p=4*i,r=d[p],g=d[p+1],b=d[p+2]
   if(!d[p+3])return false
   return green?g>=255-tolerance&&r<=tolerance&&b<=tolerance:r>=255-tolerance&&g<=tolerance&&b>=255-tolerance
  }
  let green=key==='green'
  if(key==='auto'){
   const votes=[0,0]
   for(const i of border)if(d[4*i+3]>=128){
    if(match(i,true,16))votes[0]++
    if(match(i,false,16))votes[1]++
   }
   green=votes[0]>=votes[1]
   if(Math.max(...votes)<border.length*.35)return false
  }
  const q=new Uint32Array(w*h)
  let n=0
  function offer(i){
   if(match(i,green,48)){d[4*i+3]=0;q[n++]=i}
  }
  for(const i of border)offer(i)
  for(let k=0;k<n;k++){
   const i=q[k],x=i%w
   if(x>0)offer(i-1)
   if(x<w-1)offer(i+1)
   if(i>=w)offer(i-w)
   if(i<w*(h-1))offer(i+w)
  }
  if(n)c.putImageData(im,0,0)
  return n>0
 }
 function sprite(bitmap,key,sx=0,sw=bitmap.width){
  // Bound the temporary keying buffer even when the input is a large image.
  const sh=bitmap.height,scale=Math.min(1,1536/sw,1152/sh)
  const w=Math.max(1,Math.round(sw*scale)),h=Math.max(1,Math.round(sh*scale))
  const src=size(w,h),c=src.getContext('2d',{willReadFrequently:true})
  c.drawImage(bitmap,sx,0,sw,sh,0,0,w,h)
  const keyed=keyBorder(c,w,h,key)
  const dst=size(W,H),ctx=dst.getContext('2d',{willReadFrequently:true})
  const fit=Math.min(W/w,H/h)
  const dw=Math.max(1,Math.round(w*fit)),dh=Math.max(1,Math.round(h*fit))
  ctx.imageSmoothingEnabled=fit<1
  ctx.imageSmoothingQuality='high'
  ctx.drawImage(src,(W-dw)>>1,(H-dh)>>1,dw,dh)
  const d=ctx.getImageData(0,0,W,H).data
  const data=reduce(Array.from({length:W*H},(_,n)=>{
   const i=4*n
   return d[i+3]<128?-1:enc(d[i],d[i+1],d[i+2])
  }))
  return {data,keyed}
 }
 function thumb(canvas,s){
  const c=canvas.getContext('2d'),im=c.createImageData(W,H)
  const used=new Set()
  for(let i=0;i<W*H;i++){
   const id=index(s,i)
   if(!id)continue
   const v=color(s,id)
   im.data.set([...rgb(v),255],i*4);used.add(v)
  }
  c.putImageData(im,0,0)
  return used.size
 }
 function png(frames,scale,name){
  const c=size(W,H),out=size(frames.length*W*scale,H*scale),ctx=out.getContext('2d')
  ctx.imageSmoothingEnabled=false
  frames.forEach((s,i)=>{thumb(c,s);ctx.drawImage(c,i*W*scale,0,W*scale,H*scale)})
  out.toBlob(b=>b?download(b,name+'.png'):notify('無法下載圖檔，請再試一次。',true),'image/png')
 }
 let previewUntil=0,previewTimer=0,previewSource
 const phase=now=>Math.floor(now/550)%4
 const closed=(now,petting)=>petting||!!(model.pet&&model.petEye&&phase(now)===3)
 function live(){
  clearTimeout(previewTimer)
  if(!model||!$('petLive'))return
  const now=performance.now(),manual=now<previewUntil
  const auto=model.pet&&model.petEye&&!window.matchMedia('(prefers-reduced-motion: reduce)').matches
  const s=manual||auto&&phase(now)===3?second():first()
  if(previewSource!==s){thumb($('petLive'),s);previewSource=s}
  if(manual||auto)previewTimer=setTimeout(live,manual?Math.ceil(previewUntil-now)+1:551-now%550)
 }
 let until=0,timer=0,source=null,previous,prevEye,version=0
 function stop(){until=0;clearTimeout(timer)}
 function summon(now){
  stop();until=now+6600
  timer=setTimeout(()=>{stop();if(onMeter(panel.page))paint(performance.now())},6600)
 }
 function draw(frame,now){
  if(!until||now>=until)return
  const up=phase(now)*3,s=closed(now,face===2)?second():first()
  for(let i=0;i<W*H;i++){
   const id=index(s,i)
   if(!id)continue
   const y=Math.floor(i/W)
   frame[(73-up+y)*480+269+i%W]=color(s,id)
  }
  for(let y=0;y<12;y++)for(let x=0;x<12;x++)
   if(heart[y]&(1<<(11-x)))frame[(48+up+y)*480+448+x]=0xfe5d
 }
 async function load(file,kind){
  if(!file)return
  const task=++version,current=model,previousPet=model.pet,previousEye=model.petEye,key=$('petKey').value
  try{
   if(file.size>24*1024*1024||!['image/png','image/webp','image/jpeg'].includes(file.type))
    throw Error('請選擇 24 MB 以下的 PNG、WebP 或 JPG。')
   const bitmap=await createImageBitmap(file)
   let a,b
   try{
    if(bitmap.width*bitmap.height>32000000)throw Error('請使用 3200 萬像素以下的圖片。')
    if(kind==='strip'){
     const w=bitmap.width
     if(w<2||Math.abs(w*H/(bitmap.height*W*2)-1)>.035)
      throw Error('雙格圖請用橫排 48 × 18 或等比例放大，左邊睜眼、右邊閉眼。')
     const cut=w>>1
     a=sprite(bitmap,key,0,cut);b=sprite(bitmap,key,cut,w-cut)
    }else if(kind==='eye')b=sprite(bitmap,key)
    else a=sprite(bitmap,key)
   }finally{bitmap.close()}
   if(task!==version||current!==model||previousPet!==model.pet||previousEye!==model.petEye)return
   backup()
   model.pet=a?.data||model.pet||dragon.slice()
   if(b)model.petEye=b.data
   sync()
   const status=kind==='strip'?'已套用睜眼與閉眼兩格。':kind==='eye'?'已套用閉眼圖。':model.petEye?'已更新睜眼圖，保留原有閉眼圖。':'已套用睜眼圖。'
   notify(status+(a?.keyed||b?.keyed?'已移除相連底色。':'')+'匯出素材包即可儲存。')
  }catch(e){if(task===version)notify(e.name==='InvalidStateError'?'讀不到圖片，請重新選擇。':e.message,true)}
 }
 function refresh(){
  if(!model||!$('petView'))return
  if(source!==model){stop();source=model;previous=prevEye=undefined;version++}
  if(previous===model.pet&&prevEye===model.petEye)return
  previous=model.pet;prevEye=model.petEye
  const n=thumb($('petView'),first()),m=thumb($('petEyeView'),second())
  const ctx=$('petStrip').getContext('2d')
  ctx.clearRect(0,0,2*W,H)
  ctx.drawImage($('petView'),0,0);ctx.drawImage($('petEyeView'),W,0)
  const single=model.pet&&!model.petEye
  $('petName').textContent=!model.pet?'內建小龍':single?'自訂單圖':'自訂雙格'
  $('petColors').textContent=single?n+' 色':n+' / '+m+' 色'
  $('petEyeLabel').textContent=single?'閉眼 · 同睜眼':'閉眼'
  $('petLiveLabel').textContent=single?'單圖預覽':'動作預覽'
  $('petReset').disabled=!model.pet
  $('petBlink').disabled=!!single
  $('petEyeClear').hidden=!model.petEye
  $('petSave').hidden=!model.pet
  $('petEyeSave').hidden=!!single
  previewUntil=0;live()
 }
 function init(){
  const el=$('petLab')
  if(!el)return
  el.setAttribute('aria-labelledby','petTitle')
  el.innerHTML=[
   '<div class="petPair">',
    '<figure><div><canvas id="petView" width="24" height="18" aria-label="睜眼圖示"></canvas></div><figcaption>睜眼</figcaption>',
    '<button id="petImport" type="button">匯入睜眼</button></figure>',
    '<figure><div><canvas id="petEyeView" width="24" height="18" aria-label="閉眼圖示"></canvas></div><figcaption id="petEyeLabel">閉眼</figcaption>',
    '<button id="petEyeImport" type="button">匯入閉眼</button></figure>',
    '<figure><div><canvas id="petLive" width="24" height="18" aria-label="動作預覽"></canvas></div><figcaption id="petLiveLabel">動作預覽</figcaption>',
    '<button id="petBlink" type="button">試閉眼</button></figure>',
   '</div>',
   '<div class="petMain">',
    '<div class="petHeading"><h2 id="petTitle">隨身小夥伴</h2><small>24 × 18 px</small><span id="petName"></span><small id="petColors"></small></div>',
    '<p>3 秒內各點一次 E、N 召喚小夥伴，再點角色讓牠閉眼。</p>',
    '<div class="petButtons"><button class="main" id="petStripImport" type="button">匯入雙格圖</button>',
    '<button id="petTry" type="button">試召喚</button>',
    '<label for="petKey">去背</label><select id="petKey" title="只移除與圖邊相連的綠幕或洋紅幕。"><option value="auto">自動辨識</option><option value="none">保留原圖</option><option value="green">綠幕</option><option value="magenta">洋紅</option></select>',
    '<button id="petEyeClear" class="ghost" type="button" hidden>移除閉眼圖</button><button id="petReset" class="ghost" type="button">還原小龍</button></div>',
    '<div class="petTemplate"><canvas id="petStrip" width="48" height="18" aria-label="左睜眼、右閉眼的雙格範本"></canvas>',
    '<div><h3>小夥伴範本</h3><p>左睜眼、右閉眼，每格最多 15 色。</p></div>',
    '<div class="petButtons"><button id="petStripDownload" type="button">下載雙格範本</button><button id="petKit" type="button" title="含雙格 PNG 和 AI 提示詞">精簡模板包</button></div></div>',
    '<details><summary>單格下載與規格</summary><p>雙格 PNG 原尺寸 48 × 18，可等比例放大。模板包附 AI 用圖和提示詞。WD15 以上支援眨眼，WD14 只顯示睜眼圖。</p>',
    '<div class="petLinks"><button id="petDownload" type="button" class="ghost">原版小龍</button>',
    '<button id="petSave" type="button" class="ghost" hidden>目前睜眼圖</button>',
    '<button id="petEyeSave" type="button" class="ghost">目前閉眼圖</button></div></details>',
    '<input type="file" id="petFile" accept="image/png,image/webp,image/jpeg" hidden>',
    '<input type="file" id="petEyeFile" accept="image/png,image/webp,image/jpeg" hidden>',
    '<input type="file" id="petStripFile" accept="image/png,image/webp,image/jpeg" hidden>',
    '<canvas id="petDragon" width="24" height="18" hidden></canvas>',
   '</div>'
  ].join('')
  thumb($('petDragon'),dragon)
  for(const [name,kind] of [['pet','open'],['petEye','eye'],['petStrip','strip']]){
   const f=$(name+'File')
   f.onchange=e=>load(e.currentTarget.files[0],kind)
   $(name+'Import').onclick=()=>{f.value='';f.click()}
  }
  $('petDownload').onclick=()=>png([dragon],1,'Pet-24x18')
  $('petSave').onclick=()=>png([first()],1,'Pet-Custom-24x18')
  $('petEyeSave').onclick=()=>png([second()],1,'Pet-Closed-24x18')
  $('petStripDownload').onclick=()=>png([first(),second()],1,'Pet-Pair-48x18')
  $('petKit').onclick=async()=>{
   const b=$('petKit');b.disabled=true
   try{
    const tile=size(1536,576),g=tile.getContext('2d')
    g.imageSmoothingEnabled=false;g.drawImage($('petStrip'),0,0,1536,576)
    const prompt='以我提供的小夥伴角色為主，依照 Pet-Pair.png 的排列，只輸出一張橫向透明 PNG，1536 × 576。左右兩格無縫相接，每格 768 × 576。左邊睜眼，右邊閉眼，只有眼皮不同。兩格角色輪廓、姿勢、位置和光影完全對齊。請用 24 × 18 像素的像素畫風格，每個色塊 32 × 32，每格至多 15 個可見顏色。不要格線、文字、邊框、陰影或裝飾。背景透明，不要畫棋盤格。'
    await artLab.zip([['Pet-Pair.png',tile],['Prompt-Pet.txt',prompt]],'DM40A-Pet.zip')
    notify('小夥伴模板包已包含雙格 PNG 和 AI 提示詞。')
   }catch{notify('無法建立模板包，請改用「下載雙格範本」。',true)}
   finally{b.disabled=false}
  }
  $('petEyeClear').onclick=()=>{if(model.petEye){backup();model.petEye=null;sync();notify('已移除閉眼圖，保留睜眼圖。')}}
  $('petReset').onclick=()=>{if(model.pet){backup();model.pet=model.petEye=null;sync();notify('已還原內建小龍。')}}
  $('petBlink').onclick=()=>{previewUntil=performance.now()+2100;live()}
  $('petTry').onclick=()=>{
   panel.actor()
   moves.demo('pet')
   $('lcd').scrollIntoView({block:'center',behavior:'instant'})
  }
 }
 return {init,refresh,draw,stop,summon,read,readEye,write}
})()