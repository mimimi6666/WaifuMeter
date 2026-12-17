const $=id=>document.getElementById(id),$$=s=>[...document.querySelectorAll(s)]
const labels=['背景','主讀值','一般文字','單位與強調','按鍵與面板','選取底色']
const titles=['日常','微笑','摸臉','低電量','左側反應','短路開始','驚訝','換裝','半閉眼','閉眼','待機','喚醒','鬧彆扭','害羞','充電','電阻 OL']
const abc='ABCDEFGHIJKLMNOP',blinks=[1,4,5,12,13,14]
const faceLabel=i=>i<16?abc[i]+' · '+titles[i]:abc[blinks[(i-16)>>1]]+(i%2?'2':'1')+' · '+(i%2?'閉眼':'半閉眼')
const schemes=[
 ['月光白龍',0x1064,0xffdf,0xffdf,0xddff,0x3108,0xddff],
 ['黑粉小惡魔','#130d19','#fff8fa','#ffeef9','#ff96ca','#401d36','#ff8ec5'],
 ['薄荷極光','#07171d','#a3ffe1','#eefffb','#84dfff','#133943','#61efc6'],
 ['琥珀夜航','#141213','#ffdf94','#fff8e9','#ffbc66','#392c26','#ffb54e'],
 ['橙花書房','#180c10','#fff0d6','#ffeddf','#ffb17e','#412624','#ffac6f'],
 ['深海星砂','#081328','#a4dcff','#e5f4ff','#90b9ff','#192f55','#76c4ff'],
 ['青竹月影','#0d1713','#daf8ab','#f1ffef','#a6e5a5','#253d31','#a6e790'],
 ['莓果晚霞','#1e0f1b','#ffccbd','#fff1ea','#ffa5ad','#4e233e','#ff9a98']
].map(([n,...a])=>[n,a.map(c=>typeof c==='string'?parseHex(c):c)])
const paths={edit:'M14 5 19 10 M4 20 9 19 21 7 17 3 5 15Z',zip:'M5 3H19V21H5Z M11 3V5H13V7H11V9H13V11H11V13H13V16H11Z',folder:'M3 6h6l2 2h10v11H3z M3 11h18',download:'M12 3v12m-5-5 5 5 5-5M4 15v5h16v-5',face:'M4 9 3 3l6 3h6l6-3-1 6a9 9 0 1 1-16 0M9 12v1m6-1v1m-4 3h2',palette:'M12 3a9 9 0 1 0 0 18c5 0-2-6 5-6 6 0 5-12-5-12ZM7 12h.2M9 8h.2m4-1h.2m3 3h.2',image:'M3 4h18v16H3zM3 16l6-6 5 5 3-3 4 4M15 8h1',wave:'M2 12h4l3-9 5 18 3-9h5',play:'M5 4l11 8-11 8zM19 4v16',auto:'M8 16l4-9 4 9m-6-3h4M20 8A9 9 0 1 0 21 14M17 8h4V4',grid:'M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z',home:'M2 11 12 3l10 8-3 0v10h-5v-7h-4v7H5V11z',upload:'M12 16V3l-5 5m5-5 5 5M4 15v5h16v-5'}
$$('[data-i]').forEach(i=>{i.outerHTML='<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="'+paths[i.dataset.i]+'"/></svg>'})
let def,raw,original,model,snaps,sources,face=0,outfit=0,tab='actor',playing=true,base,edit,dirty=false
// Crop and sheet sources are editor-only. Undo shares immutable originals.
let crops={},cropUnder=null
let imgDirty=false,homeLayer=null,shadePct=70,request='',timeout=0,undo=[],eyeTime=0
function notify(t,err=false){
 const el=$('notice');el.textContent=t;el.hidden=false;el.classList.toggle('error',err)
 clearTimeout(timeout);timeout=setTimeout(()=>el.hidden=true,4700)
}
function download(blob,name){
 const link=document.createElement('a');link.href=URL.createObjectURL(blob);link.download=name
 document.body.append(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(link.href),15000)
}
function backup(){
 undo.push({model:structuredClone(model),raw,imgDirty,homeLayer,shadePct,face,outfit,dirty,crops,sheet:creator.snapshot()})
 if(undo.length>12)undo.shift()
 $('undo').disabled=false;dirty=true
}
function revert(){
 const last=undo.pop();if(!last)return
 moves.reset()
 ;({model,raw,imgDirty,homeLayer,shadePct,face,outfit,dirty,crops}=last)
 creator.restore(last.sheet)
 $('undo').disabled=!undo.length;sync()
}
const size=(w,h)=>{const c=document.createElement('canvas');c.width=w;c.height=h;return c}
function applyPack(bytes,keepLanguage=false){
 const choice=keepLanguage?model?.meterLang:undefined
 moves.reset();crops={};creator.restore(null);raw=bytes;model=unpack(bytes);imgDirty=false;homeLayer=null;shadePct=model.shadeHint;face=outfit=0;dirty=false
 if(choice!=null)model.meterLang=choice
 if(model.autoHome)matte.home()
 sync()
}
function lum(c){return rgb(c).map(v=>v/255).reduce((n,v,i)=>n+[.2126,.7152,.0722][i]*(v<.04045?v/12.92:((v+.055)/1.055)**2.4),0)}
function ratio(a,b){const x=lum(a),y=lum(b);return (Math.max(x,y)+.05)/(Math.min(x,y)+.05)}
function syncColors(){
 const c=model.theme,bad=badRoles(c)
 const selected=schemes.findIndex(([,colors])=>colors.every((v,j)=>v===c[j]))
 $('schemeName').textContent=selected<0?'自訂配色':schemes[selected][0]
 $$('#presets button').forEach((b,i)=>b.setAttribute('aria-pressed',i===selected))
 $$('#roles input').forEach((el,i)=>{
  if(document.activeElement!==el)el.value=hex(c[i])
  el.nextElementSibling.nextElementSibling.textContent=hex(c[i])
  el.parentNode.classList.toggle('error',bad.includes(i))
 })
 const issue=bad.length?'請調整「'+bad.map(k=>labels[k]).join('、')+'」。底色需深，文字和選取底色需亮。':''
 $('contrast').textContent=issue||'主讀值對比 '+ratio(c[0],c[1]).toFixed(1)+' ∶ 1　／　按鍵文字 '+ratio(c[2],c[4]).toFixed(1)+' ∶ 1'
 $('contrast').classList.toggle('error',!!issue);$('save').disabled=!!issue
}
function pressed(){
 $$('[data-slot]').forEach(b=>b.setAttribute('aria-pressed',+b.dataset.slot===outfit))
 $$('#faces button').forEach((b,i)=>b.setAttribute('aria-pressed',i===face))
 $('faceName').textContent=faceLabel(face)
 artLab.focus(face)
}
function sync(){
 instrument.sync()
 $('reset').setAttribute('aria-pressed',raw===def&&!creator.snapshot())
 $('reloadClaude').setAttribute('aria-pressed',raw===ccBase&&!creator.snapshot())
 $('homeEdit').hidden=!crops.home;$('markEdit').hidden=!crops.mark
 $('amp').value=model.breath;$('ampValue').textContent=(model.breath*.875).toFixed(2)+' px'
 $('fade').value=model.fade;$('fadeValue').textContent=Math.round(model.fade/32*100)+' %'
 $('shade').value=shadePct;$('shade').disabled=!homeLayer
 $('shadeValue').textContent=homeLayer?shadePct+' %':'匯入後可調'
 $('frameCount').textContent='16 表情 + 12 眨眼'
 $$('#faces canvas').forEach((c,i)=>showFrame(c,model.faces[i]))
 showFrame($('homeThumb'),model.home)
 showFrame($('markThumb'),Uint16Array.from({length:2400},(_,i)=>{const v=(model.mark[i>>1]>>((i&1)*4)&15)*17;return enc(v,v,v)}))
 artLab.refresh();petLab.refresh();moves.thumbs()
 pressed();syncColors();refresh()
}
function changeTab(t){
 tab=t
 $$('nav button').forEach(b=>b.setAttribute('aria-pressed',b.dataset.tab===tab))
 $$('.panel').forEach(s=>s.hidden=s.id!==tab)
 if(t!=='tone')panel.tab(t)
 refresh()
}
// Retint only connected, flat border pixels when a background changes.
function retint(theme){
 if(theme.every((c,i)=>c===model.theme[i]))return
 const before=model.theme[0],after=theme[0]
 model.theme=theme.slice()
 if(before!==after){
  for(const [k,body] of model.body.entries()){
   if(model.layers[k]){model.body[k]=matte.flatten(model.layers[k],after);writeBaseFace(k?7:0);imgDirty=true}
   else if(matchPaper(body,before,after))imgDirty=true
  }
  if(model.autoHome)matte.home()
  else if(homeLayer){
   const fresh=homeLayer.slice()
   matchPaper(fresh,before,after,480)
   homeLayer=fresh
  }
 }
 if(!homeLayer&&model.home.every((c,i)=>original.home[i]===c)){
  // Keep the original menu picture as an immutable base. Mask only the region
  // underneath the menu controls so baked text cannot appear twice.
  homeLayer=original.home.slice()
  for(let y=0;y<320;y++)for(let x=0;x<310;x++){
   const i=y*480+x
   homeLayer[i]=mix(model.theme[0],homeLayer[i],Math.round(Math.max(0,x-263)*32/47))
  }
  shadePct=85
 }else if(!homeLayer&&raw===ccBase&&model.home[0]===ccHomePaper){
  const actor=size(256,256);showFrame(actor,ccHomeArt)
  const c=size(480,320),g=c.getContext('2d')
  g.fillStyle=hex(ccHomePaper);g.fillRect(0,0,480,320);g.drawImage(actor,188,0,320,320)
  homeLayer=pixels(c,ccHomePaper);shadePct=85
  matchPaper(homeLayer,ccHomePaper,after,480)
 }
 if(!homeLayer&&before!==after&&matchPaper(model.home,before,after,480))imgDirty=true
 bakeHome()
}
function refresh(){
 if(!model)return
 const m=panel.page,t=model.theme
 moves.update(m);panel.update();$('play').hidden=$('guidebox').hidden=!onMeter(m)
 $('play').textContent=playing?'暫停動作':'播放動作'
 if(m===1)base=model.home.slice()
 else {
  const extra=panel.frame()
  const inks=(extra?panelSpec.recipes:brushes).map(recipe=>brush(t,recipe))
  const src=extra||sources[m?m-1:0]
  base=new Uint16Array(src.length)
  for(let i=0;i<src.length;i++){
   const id=src[i]
   if(id!==65535)base[i]=inks[id]
   else {
    const v=panel.mark(m,i%480,(i/480)|0,model.mark)
    base[i]=mix(t[0],t[3],Math.floor((v*model.fade+7)/15))
   }
  }
 }
 meterMasks.paint(base,instrument.index())
 paint(performance.now())
}
function paint(now){
 const m=panel.page
 if(!model||!base)return
 const frame=base.slice()
 if(onMeter(m)){
  const t=playing?now:m===7?3600:0
  const tick=Math.floor((t%4400)/40),q=Math.min(tick,110-tick)
  const lift=Math.floor((q*q*(165-2*q)*28*model.breath+83187)/166375)
  const idx=blinks.indexOf(face),k=face===0?8:idx<0?-1:16+idx*2
  const eye=Math.floor((t%4450)/66)
  const f=playing&&k!==-1&&eye<3?k+(eye===1?1:0):face
  const body=model.body[outfit],patch=model.faces[f]
  for(let y=0;y<255;y++)for(let x=y<34?310:263;x<(y<34?412:480);x++){
    if(hold(x,y))continue
    let i=y*256+x-224,c=body[i]
    if(y>=87&&y<143&&x>=326&&x<398)c=patch[(y-87)*72+x-326]
    else if(y>=144&&y<224){
      const z=y-144,j=x-328+(z>>1)
      if(j>=0&&j<100){
       const amount=Math.floor((lift*Math.min(z,79-z,30)+15)/30)
       const d=(amount*Math.min(j,99-j,16)+8)>>4,a=i+(d>>5)*256
       c=mix(body[a],body[a+256],d&31)
      }
    }
    frame[y*480+x]=c
  }
 }
 if(onMeter(m)){
  if(panel.csv&&playing&&Math.floor(now/1000)%2){
   for(let y=193;y<200;y++)frame.fill(model.theme[0],y*480+108,y*480+115)
  }
  petLab.draw(frame,now);moves.draw(frame,now)
 }
 const cv=$('lcd')
 showFrame(cv,frame)
 if($('guides').checked&&onMeter(m)){
  const c=cv.getContext('2d');c.save();c.translate(224,0);artLab.lines(c,true);c.restore()
 }
}
function ticker(now){
 if(playing&&base&&onMeter(panel.page)&&now-eyeTime>=40){paint(now);eyeTime=now}
 requestAnimationFrame(ticker)
}
function pickFace(f){
 moves.pin();face=f;if(!onMeter(panel.page))panel.actor()
 pressed();refresh()
}
function choose(key){
 moves.pin();request=key;const el=$('file')
 el.accept=key==='open'?'.dat':'image/png,image/webp,image/jpeg'
 el.value='';el.click()
}
let cropImage,scale,offsetX,offsetY,drag
const cropView=$('cropper')
const dims={face:[72,56,'表情差分'],home:[480,320,'主頁靜態底圖'],mark:[60,40,'示波浮水印']}
function drawCrop(guides=true){
 const w=cropView.width,h=cropView.height,c=cropView.getContext('2d',{willReadFrequently:true})
 c.clearRect(0,0,w,h)
 if(guides){
  c.fillStyle=hex(model.theme[0]);c.fillRect(0,0,w,h)

  if(request==='face')c.drawImage(artLab.frame(cropUnder,72),0,0)
 }
 const dw=cropImage.width*scale,dh=cropImage.height*scale
 c.imageSmoothingQuality='high'
 c.drawImage(cropImage,(w-dw)/2+offsetX,(h-dh)/2+offsetY,dw,dh)
 if(guides){
   c.save();c.setLineDash([4,3]);c.strokeStyle='#83ffe2'
   if(request==='home'){c.fillStyle='#100c2088';c.fillRect(0,0,257,h);c.strokeRect(15.5,61.5,242,247)}
   c.restore()
 }
}
function centerCrop(){
 const w=cropView.width,h=cropView.height
 const f=Math.max(w/cropImage.width,h/cropImage.height)
 offsetX=offsetY=0;scale=f
 $('zoom').value=1;drawCrop()
}
function moveZoom(){
 const f=Math.max(cropView.width/cropImage.width,cropView.height/cropImage.height)
 scale=f*Number($('zoom').value);drawCrop()
}
function pixels(canvas,under){
 const d=canvas.getContext('2d',{willReadFrequently:true}).getImageData(0,0,canvas.width,canvas.height).data
 const pix=new Uint16Array(d.length/4)
 for(let n=0;n<pix.length;n++){
  const i=n*4,c=enc(d[i],d[i+1],d[i+2])
  pix[n]=d[i+3]===255?c:mix(typeof under==='number'?under:under[n],c,Math.round(d[i+3]*32/255))
 }
 return pix
}
function writeBaseFace(id=0){
 if(id!==0&&id!==7)return
 for(let j=0;j<56;j++)model.body[id===7?1:0].set(model.faces[id].subarray(j*72,j*72+72),(j+87)*256+102)
}
function writeMark(c){
 const src=c.getContext('2d',{willReadFrequently:true}).getImageData(0,0,60,40).data
 const mark=new Uint8Array(1200)
 for(let i=0;i<2400;i++){
  const n=i*4,y=(src[n]*.25+src[n+1]*.6+src[n+2]*.15)*src[n+3]/255
  mark[i>>1]|=Math.round(y/17)<<((i&1)*4)
 }
 model.mark=mark
}
function bakeHome(){
 if(!homeLayer)return
 const palette=model.theme
 for(let n=0;n<153600;n++){
  let x=n%480,y=(n/480)|0
  const ink=original.home[n]>>11
  const amount=Math.round(32*(shadePct/100)*Math.min(1,Math.max(0,(310-x)/78)))
  let bg=mix(homeLayer[n],palette[0],amount)
  const small=y>=267
  const top=small?267:63+49*Math.floor((y-63)/49)
  const left=small&&x>=140?140:16,right=small&&x<140?133:256
  const dx=Math.min(x-left,right-x),dy=Math.min(y-top,top+(small?40:42)-y)
  if(y>=63&&(small||top<=210)&&dx>=0&&dy>=0){
    const selected=top===63
    const fill=palette[selected?5:4],fg=palette[selected?0:2]
    const curve=Math.hypot(Math.max(0,6-dx),Math.max(0,6-dy))
    const edge=Math.min(32,Math.max(0,Math.round((6.5-curve)*32)))
    const weight=dx>=6&&dy>=4?Math.min(32,Math.max(0,Math.round((selected?26-ink:ink-7)*1.7))):0
    bg=mix(bg,mix(fill,fg,weight),edge)
  }else if(x>=16&&x<258&&y>=14&&y<44&&ink>9){
    bg=mix(bg,palette[2],Math.min(32,Math.round((ink-9)*1.65)))
  }
  model.home[n]=bg
 }
 imgDirty=true
}
function commitCrop(){
 drawCrop(false);backup()
 const id=request==='face'?request+face:request
 crops={...crops,[id]:{image:cropImage,scale,offsetX,offsetY,under:cropUnder,zoom:$('zoom').value}}
 if(request==='face'){
  model.faces[face]=pixels(cropView,cropUnder);imgDirty=true
  writeBaseFace(face);creator.replaceFace(face)
  if(model.autoHome&&face===0){matte.home();bakeHome()}
 }else if(request==='home'){
  creator.unlink('allHome')
  model.autoHome=false;homeLayer=pixels(cropView,model.theme[0]);bakeHome()
 }else if(request==='mark'){creator.unlink('allMark');writeMark(cropView)}
 sync()
}
function beginCrop(bitmap,prev=null){
 cropImage=bitmap
 cropUnder=prev?.under??(request==='face'?model.faces[face].slice():null)
 const [w,h,name]=dims[request]
 cropView.width=w;cropView.height=h;cropView.style.width=(w<=72?360:448)+'px'
 $('cropTitle').textContent=name+' · '+w+' × '+h
 if(prev){
  ;({scale,offsetX,offsetY}=prev)
  $('zoom').value=prev.zoom;drawCrop()
 }else centerCrop()
 $('crop').showModal()
}
function resumeCrop(kind){
 const prev=crops[kind==='face'?kind+face:kind]
 if(!prev)return
 moves.pin();request=kind;beginCrop(prev.image,prev)
}
function fromBody(kind){
 const c=size(256,256);showFrame(c,model.body[0]);request=kind
 if(kind==='home'){
  const cv=size(480,320),ct=cv.getContext('2d');ct.fillStyle=hex(model.theme[0]);ct.fillRect(0,0,480,320)
  ct.drawImage(c,174,0,320,320);beginCrop(cv)
 }else beginCrop(c)
}