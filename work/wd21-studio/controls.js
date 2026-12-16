function bind(){
 $$('nav button').forEach(b=>b.onclick=()=>changeTab(b.dataset.tab))
 $$('[data-slot]').forEach(b=>b.onclick=()=>moves.dress(+b.dataset.slot,true))
 for(let i=0;i<28;i++){
  const b=document.createElement('button'),cv=size(72,56),s=document.createElement('span')
  s.textContent=i<16?abc[i]:abc[blinks[(i-16)>>1]]+(i%2?'2':'1')
  b.title=faceLabel(i);b.setAttribute('aria-label',b.title);b.onclick=()=>pickFace(i)
  b.append(cv,s);$('faces').append(b)
 }
 schemes.forEach(([name,t])=>{
  const b=document.createElement('button'),i=document.createElement('i')
  i.setAttribute('aria-hidden','true')
  for(const j of [4,5,1]){
   const dot=document.createElement('span');dot.style.background=hex(t[j]);i.append(dot)
  }
  b.append(i,name)
  b.onclick=()=>{if(t.every((c,k)=>c===model.theme[k]))return;backup();retint(t);sync()}
  $('presets').append(b)
 })
 labels.forEach((name,i)=>{
  const row=document.createElement('label'),el=document.createElement('input'),v=document.createElement('span'),code=document.createElement('small')
  el.type='color';v.textContent=name;el.setAttribute('aria-label',name)
  let snapshot=false
  el.oninput=()=>{if(!snapshot){backup();snapshot=true}const t=model.theme.slice();t[i]=parseHex(el.value);retint(t);syncColors();refresh()}
  el.onchange=()=>{el.oninput();snapshot=false;el.value=hex(model.theme[i]);sync()}
  el.onblur=()=>{snapshot=false;el.value=hex(model.theme[i])}
  row.append(el,v,code);$('roles').append(row)
 })
 for(const id of ['amp','fade','shade']){
  const el=$(id)
  let snapshot=false
  el.oninput=()=>{
   if(!snapshot){backup();snapshot=true}
   const v=+el.value
   if(id==='amp')model.breath=v
  else if(id==='fade')model.fade=v
  else {shadePct=v;model.shadeHint=v;bakeHome()}
   sync()
  }
  el.onchange=()=>{snapshot=false}
 }
 for(const id of ['home','mark'])$(id+'In').onclick=()=>choose(id)
 panel.bind();moves.bind()
 $('play').onclick=()=>{playing=!playing;refresh()};$('guides').onchange=refresh
 for(const id of ['home','mark'])$(id+'Edit').onclick=()=>resumeCrop(id)
 $('useActor').onclick=()=>fromBody('home');$('markActor').onclick=()=>fromBody('mark')
 $('origMark').onclick=()=>{backup();creator.unlink('allMark');crops={...crops,mark:null};model.mark=original.mark.slice();model.fade=original.fade;sync()}
 $('origHome').onclick=()=>{backup();creator.unlink('allHome');crops={...crops,home:null};model.home=original.home.slice();model.autoHome=false;homeLayer=null;imgDirty=true;sync()}
 $('fit').onclick=centerCrop;$('zoom').oninput=moveZoom
 cropView.onpointerdown=e=>{cropView.setPointerCapture(e.pointerId);drag={x:e.clientX,y:e.clientY,a:offsetX,b:offsetY}}
 cropView.onpointermove=e=>{
   if(!drag)return
   const r=cropView.getBoundingClientRect()
   offsetX=drag.a+(e.clientX-drag.x)*cropView.width/r.width
   offsetY=drag.b+(e.clientY-drag.y)*cropView.height/r.height
   drawCrop()
 }
 cropView.onlostpointercapture=()=>drag=null
 $('crop').onclose=()=>{if($('crop').returnValue==='ok')commitCrop();$('crop').returnValue='';cropImage=cropUnder=drag=null}
 $('setup').onclick=()=>{$('langGuide').showModal();$('langGuide').scrollTop=0}
 $('help').onclick=()=>{$('how').showModal();$('how').scrollTop=0}
 $('undo').onclick=revert
 $('open').onclick=()=>choose('open')
 $('file').onchange=async e=>{
  const f=e.target.files[0]
  if(!f)return
  try{
    if(request==='open'){
     if(f.size!==SIZE)throw Error('請選擇 396 KiB 的 WDSKIN.DAT。')
     const b=validate(new Uint8Array(await f.arrayBuffer()))
     backup();applyPack(b[438]===1?def:b)
     notify(b[438]===1?'已辨識還原包，載入白龍範本':'素材包已通過校驗並載入')
     return
    }
    if(f.size>24*1024*1024||!['image/png','image/jpeg','image/webp'].includes(f.type))throw Error('請選擇 24 MB 以下的 PNG、JPG 或 WebP。')
    const bitmap=await createImageBitmap(f)
    if(bitmap.width*bitmap.height>32000000){bitmap.close();throw Error('圖片過大，請使用 3200 萬像素以下的圖。')}
    beginCrop(bitmap)
  }catch(e){notify(e.message||'無法讀取這個檔案',true)}
 }
 $('save').onclick=()=>{
  try{
    const b=encode(model,raw,imgDirty)
    download(new Blob([b],{type:'application/octet-stream'}),'WDSKIN.DAT')
    dirty=false;document.dispatchEvent(new Event('savedTheme'));notify('已匯出 WDSKIN.DAT　396 KiB · 99 頁校驗通過')
  }catch(e){notify(e.message,true)}
 }
 $('reset').onclick=()=>{backup();applyPack(def,true);changeTab('actor');notify('已載入白龍範本，仍可復原。')}
 artLab.init()
 hotBox.init()
 creator.init()
 petLab.init()
}
async function start(){
 const bin=Uint8Array.from(atob($('assets').textContent.trim()),c=>c.charCodeAt(0))
 const stream=new Blob([bin]).stream().pipeThrough(new DecompressionStream('deflate'))
 const data=new Uint8Array(await new Response(stream).arrayBuffer())
 if(data.length!==SIZE+8*307200+panelSpec.length)throw Error('缺少面板資料。')
 def=validate(data.slice(0,SIZE));original=unpack(def)
 sources=Array.from({length:8},(_,i)=>new Uint16Array(data.buffer,data.byteOffset+SIZE+307200*i,153600))
 panel.load(new Uint16Array(data.buffer,data.byteOffset+SIZE+8*307200,panelSpec.length/2))
 showFrame($('reset').querySelector('canvas'),original.faces[0])
 showFrame($('reloadClaude').querySelector('canvas'),unpack(ccBase).faces[0])
 await instrument.init()
 bind();applyPack(def);$('busy').hidden=true;runGuide()
 requestAnimationFrame(ticker)
}
preferences.init()
start().catch(e=>{$('busy').textContent='載入失敗。請用新版 Chrome 或 Edge 開啟。';console.error(e)})