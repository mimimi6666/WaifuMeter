const creator=(()=>{
 let bitmap,parts,keys=[],bodies=[],refs=[],edits=[],fits=[],selected=0,dragging=null,ticket=0
 const set=(id,s)=>$(id).textContent=s
 const props={allX:'x',allY:'y',allScale:'s',allAngle:'r'}
 function master(mode='green'){
  const cv=size(1152,2144),g=cv.getContext('2d')
  g.imageSmoothingEnabled=false
  if(mode)matte.paint(g,matte.keys[mode])
  for(let i=0;i<2;i++)g.drawImage(matte.actor(i),i*576,0,576,576)
  model.faces.forEach((a,i)=>g.drawImage(artLab.frame(a,72),i%4*288,576+(i>>2)*224,288,224))
  return cv
 }
 function prompt(mode='green'){
  return '請以我的角色原圖為人物設定，按照 AI-All.png 的構圖製作一張可切格的角色素材。只輸出一張完整的直式 PNG，尺寸 1152 × 2144，或嚴格等比例放大。整張滿版，不能有邊框、格線、文字、標記、間距、浮水印或留白。\n\n上方 1152 × 576，左右兩張各 576 × 576。左邊是日常半身 A，右邊是第二套服裝 H。兩張頭部、髮飾、視角、五官比例與肩膀高度對齊。角色以外填滿純色 '+(mode==='green'?'#00FF00 綠色':'#FF00FF 洋紅色')+'，不用陰影或漸層。對著外輪廓的衣物避開同色。臉部對準每格左上角起算 x 229.5、y 195.75、寬 162、高 126 的範圍，眉眼、鼻子和嘴巴都要在框內，勿畫出框線。\n\n下面從 y=576 開始，滿版排列 4 欄 × 7 列，每格 288 × 224。每格僅放大上述臉部矩形到滿格，連髮絲與膚色邊緣也畫滿，沒有色幕。保持同一張臉的外圍、頭髮、頭部角度、眼睛位置和光影，只改眉眼嘴與臉紅。A 和 H 分別與上方兩張臉相同，其他均以 A 為基準。從左到右、從上到下依下列順序，不要在圖片加字。\n'+Array.from({length:7},(_,r)=>'第 '+(r+1)+' 列　'+Array.from({length:4},(_,j)=>faceLabel(4*r+j)).join(' ／ ')).join('\n')+'\n同一字母的 1 是半閉眼、2 是閉眼。各組只改眼皮，維持對應字母原本的嘴型。I、J 是 A 的半閉眼和閉眼。'
 }
 // Keep one immutable sheet per import. Undo shares its pixels; draft values never
 // write through to the last committed edit. DAT contains finished pixels only.
 let saved=null,source=null,overrides={},prior=null,resuming=false,initialValues
 const checks=['allLine','allAlt','allSeam','allSmart','allHome','allMark']
 const values=['allMatte','allTol','allTop','allGaps']
 function options(){
  return Object.fromEntries([...checks.map(id=>[id,$(id).checked]),...values.map(id=>[id,$(id).value])])
 }
 function setup(o){
  for(const id of checks)$(id).checked=o[id]
  for(const id of values)$(id).value=o[id]
 }
 function restore(next){
  saved=next
  set('currentArt',saved?'已保留這次的對位與去背設定，可繼續調整。':'一張範本包含 2 套服裝和 28 格表情。')
  set('allStatus','')
 }
 function unlink(id){
  if(saved)saved={...saved,options:{...saved.options,[id]:false}}
 }
 function replaceFace(i){
  if(!saved)return
  const edits=saved.edits.slice(),fits=saved.fits.slice()
  edits[i+2]=registration.zero();fits[i]={t:registration.zero(),initial:0,best:0}
  saved={...saved,edits,fits,overrides:{...saved.overrides,[i]:model.faces[i].slice()}}
 }
 function clearDraft(){
  bitmap=parts=prior=source=dragging=initialValues=null
  keys=[];bodies=[];edits=[];fits=[];refs=[];overrides={}
 }
 const baseline=()=>({t:registration.zero(),initial:0,best:0})
 function open(slot){
  ticket++
  const sheet=saved||{source:{cv:master(null),width:1152,height:2144,native:true},prior:model.faces.slice(),
   selected:0,overrides:{},edits:Array.from({length:30},registration.zero),fits:Array.from({length:28},baseline),
   options:{allMatte:'none',allTol:52,allGaps:'smart',allSeam:false,allLine:true,allAlt:false,allTop:0,allSmart:false,allHome:model.autoHome,allMark:false}}
  show(sheet,slot)
 }
 function show(sheet,slot){
  clearDraft();set('allStatus','')
  resuming=!!sheet.edits
  source=sheet.source;prior=sheet.prior;bitmap=source.cv;overrides=sheet.overrides
  selected=slot??sheet.selected
  setup(sheet.options);$('allAdvanced').open=false;$('allOriginal').checked=false
  set('allTitle',resuming?'繼續編輯':'檢查匯入的角色')
  set('allWarning',source.warning||'')
  if(resuming){
   edits=structuredClone(sheet.edits);fits=structuredClone(sheet.fits)
   split();recut()
  }else resplit(true)
  initialValues=JSON.stringify([edits,options()])
  $('allDialog').showModal();$('allDialog').scrollTop=0
 }
 function tileId(i){return +(i===7)}
 function body(k){
  const cv=registration.transform(size(256,256),keys[k].cv,edits[k])
  const pix=pixels(cv,model.theme[0])
  bodies[k]={cv,pix,layer:matte.layer(cv)}
  refs[k]=cropFace(pix)
 }
 function align(){
  fits=model.faces.map((_,i)=>registration.match(parts.frames[i+2],refs[tileId(i)]))
  fits.forEach((v,i)=>{if(!edits[i+2].checked)edits[i+2]={...v.t}})
 }
 function recut(reset=false){
  const mode=$('allMatte').value,gaps=$('allGaps').value
  keys=parts.frames.slice(0,2).map(cv=>matte.cut(cv,mode,+$('allTol').value,gaps==='smart'?'smart':gaps==='all'))
  const holes=keys[0].holes+keys[1].holes
  const off=mode==='none'
  $('allTol').disabled=$('allGaps').disabled=off
  set('tolVal',$('allTol').value)
  set('matteState',off?'保留原圖':holes?'已清理 '+holes+' 處空隙':({smart:'智慧清理',edge:'只去外圍',all:'全部同色'})[gaps])
  set('allMatteHelp',off?'':gaps==='edge'?'保留被髮絲或衣飾包圍的顏色。':gaps==='all'?'所有符合底色的區塊都會移除，請檢查衣服和飾品。':mode==='edge'?'取樣四周底色時只去外圍。':'自動清理髮絲間的幕色。若仍有殘色，可試「全部同色」。')
  set('allMatteNote','A　'+keys[0].desc+'　／　H　'+keys[1].desc)
  body(0);body(1)
  if(reset)align()
  select(selected)
 }
 function split(){
  const dy=Math.round(Math.max(-100,Math.min(100,+$('allTop').value||0)))
  $('allTop').value=dy
  parts=registration.split(bitmap,$('allSmart').checked,dy)
  for(const [i,a] of Object.entries(overrides)){
   const f=artLab.frame(a,72),n=Number(i)+2
   parts.frames[n]=f
   parts.src.getContext('2d').drawImage(f,...parts.boxes[n])
  }
 }
 function resplit(first=false){
  split()
  if(first)edits=Array.from({length:30},registration.zero)
  recut(true)
 }
 function patch(i){
  const t=edits[i+2],frame=parts.frames[i+2],ref=refs[tileId(i)]
  const pix=registration.compose(frame,ref,t,false)
  if(!$('allSeam').checked||overrides[i]&&pix.every((v,j)=>v===overrides[i][j])||pix.every((v,j)=>v===prior[i][j])&&ref.every((v,j)=>v===prior[i===7?7:0][j]))return pix
  return registration.soften(pix,ref)
 }
 function flags(){
  return fits.flatMap((f,i)=>!edits[i+2].checked&&(f.best>18||f.initial>30||Math.abs(f.t.x)>=5||Math.abs(f.t.y)>=5)?[i+2]:[])
 }
 function overview(){
  const cv=$('allAtlas'),c=cv.getContext('2d'),fl=flags()
  c.clearRect(0,0,cv.width,cv.height);c.drawImage(parts.src,0,0,576,1072)
  if(!$('allOriginal').checked){
   for(let k=0;k<2;k++){
    const [x,y,w,h]=parts.boxes[k].map(n=>n/2)
    c.fillStyle=hex(model.theme[0]);c.fillRect(x,y,w,h)
    c.drawImage(keys[k].cv,x,y,w,h)
   }
  }
  c.save();c.scale(.5,.5)
  for(const i of [...parts.boxes.keys(),selected]){
   const [x,y,w,h]=parts.boxes[i]
   c.strokeStyle=i===selected?'#57ffed':fl.includes(i)?'#ff8423':'#25213399';c.lineWidth=i===selected?13:fl.includes(i)?7:2
   const m=c.lineWidth/2
   c.strokeRect(x+m,y+m,w-m*2,h-m*2)
  }
  c.restore()
  const count=fits.filter(f=>Object.entries(registration.zero()).some(([k,v])=>f.t[k]!==v)).length
  set('allSize',source.width+' × '+source.height+' px　·　分界 '+parts.top+' px\n已對位 '+count+' 格　·　建議檢查 '+fl.length+' 格')
  $('allFlag').hidden=!fl.length
  $('allFlag').textContent=fl.length?'查看橙框 ('+fl.length+')':'無橙框'
 }
 function preview(){
  const i=selected-2,k=i<0?selected:tileId(i),cv=size(256,256),c=cv.getContext('2d')
  c.fillStyle=$('allAlt').checked?'#8ecac6':hex(model.theme[0]);c.fillRect(0,0,256,256)
  if($('allOriginal').checked)c.drawImage(registration.transform(size(256,256),parts.frames[k],edits[k]),0,0)
  else c.drawImage(bodies[k].cv,0,0)
  if(i>=0)c.drawImage(artLab.frame(patch(i),72),102,87)
  const zoom=$('allFace').getContext('2d');zoom.imageSmoothingEnabled=false
  zoom.drawImage(cv,90,78,96,74,0,0,288,224)
  const g=$('allHero').getContext('2d');g.imageSmoothingEnabled=false;g.drawImage(cv,0,0,512,512)
  if($('allLine').checked){g.strokeStyle='#66ffe0';g.lineWidth=2;g.strokeRect(203,173,146,114)}
  set('allName',i<0?['A　日常立繪','H　換裝立繪'][k]:faceLabel(i))
  set('allCheck',i<0?'拖曳立繪，讓眉眼與嘴對準綠框，再重新對位表情。':flags().includes(selected)?'邊緣差異較大，請檢查髮絲、眉毛及下巴。可拖曳或輸入位移。':'拖曳臉部微調位置，點範本切換格子。')
 }
 function syncFields(){for(const [id,key] of Object.entries(props))$(id).value=edits[selected][key]}
 function select(k){selected=(k+30)%30;syncFields();overview();preview()}
 function update(){
  if(selected<2)body(selected)
  else edits[selected].checked=true
  overview();preview()
 }
 function commit(){
  if(!parts)return
  const opt=options()
  const next={source,prior,overrides,edits:structuredClone(edits),fits:structuredClone(fits),selected,options:opt}
  if(resuming&&JSON.stringify([edits,opt])===initialValues){
   restore(next);$('allDialog').close()
   return
  }
  const faces=model.faces.map((_,i)=>patch(i))
  backup()
  const keep={}
  if(resuming)for(let i=0;i<28;i++){
   const k='face'+i
   if(crops[k]&&faces[i].every((v,j)=>v===model.faces[i][j]))keep[k]=crops[k]
  }
  model.layers=bodies.map(v=>v.layer);model.body=bodies.map(v=>v.pix)
  model.faces=faces;writeBaseFace(0);writeBaseFace(7)
  if(opt.allHome){
   if(!model.autoHome||!resuming)shadePct=model.shadeHint=85
   model.autoHome=true;matte.home();bakeHome()
  }else{
   if(model.autoHome)homeLayer=null
   model.autoHome=false;keep.home=crops.home
  }
  if(opt.allMark)matte.mark()
  else keep.mark=crops.mark
  crops=keep
  restore(next)
  moves.reset();imgDirty=true
  if(resuming&&selected>=2){face=selected-2;moves.pin()}
  else {face=outfit=0}
  sync();changeTab('actor');$('allDialog').close()
  notify('已套用變更。按「繼續編輯」可再調整。')
 }
 function status(message,err=false){
  set('allStatus',message);$('allStatus').classList.toggle('error',err)
 }
 async function loadFile(){
  const file=$('allFile').files[0],v=++ticket
  if(!file)return
  $('allFile').value=''
  let img
  try{
   if(file.size>24*1024*1024||!['image/png','image/jpeg','image/webp'].includes(file.type))throw Error('請選擇 24 MB 以下的 PNG、WebP 或 JPG。')
   status('正在切格並比對表情…')
   img=await createImageBitmap(file)
   if(v!==ticket)return
   const {width,height}=img
   if(width*height>32e6||width<288||height<536||Math.abs(width/height-1152/2144)>.16)
    throw Error('請匯入包含兩套服裝和 28 格表情的完整直式範本，建議 1152 × 2144，最小 288 × 536。')
   const warning=width<900||height<1600?'原圖解析度較低，請放大檢查細節。':Math.abs(width/height-1152/2144)>.012?'長寬比與範本不同，已縮放。請確認上下分界與臉型。':''
   // Normalize only once, before cutting, keying or transforming any tile.
   const cv=size(1152,2144)
   cv.getContext('2d').drawImage(img,0,0,cv.width,cv.height)
   show({source:{cv,width,height,warning},prior:model.faces.slice(),overrides:{},selected:0,
     options:{allMatte:'auto',allTol:52,allGaps:'smart',allSeam:true,allLine:true,allAlt:false,allTop:0,allSmart:true,allHome:true,allMark:true}})
  }catch(e){
   if(v===ticket){clearDraft();status((e.message||'圖片無法載入。')+' 目前的角色與設定已保留。',true)}
  }finally{img?.close()}
 }
 function init(){
  $('allOpen').onclick=()=>open()
  $('allCancel').onclick=$('allDiscard').onclick=()=>$('allDialog').close()
  $('allDialog').onclose=()=>{if(!$('allDialog').open)clearDraft()}
  $('allPick').onclick=()=>$('allFile').click()
  $('allFile').onchange=loadFile
  $('allMatte').onchange=$('allGaps').onchange=$('allTol').oninput=()=>recut()
  $('allSmart').onchange=$('allTop').onchange=()=>resplit()
  $('allNext').onclick=()=>select(selected+1)
  $('allPrev').onclick=()=>select(selected-1)
  $('allFlag').onclick=()=>{const list=flags();if(list.length)select(list.find(i=>i>selected)??list[0])}
  $('allAtlas').onclick=e=>{
   if(!parts)return
   const r=e.target.getBoundingClientRect(),x=(e.clientX-r.left)*1152/r.width,y=(e.clientY-r.top)*2144/r.height
   const k=parts.boxes.findIndex(([a,b,w,h])=>x>=a&&x<a+w&&y>=b&&y<b+h)
   if(k>=0)select(k)
  }
  for(const [id,key] of Object.entries(props)){
   $(id).oninput=e=>{
    const el=e.target
    if(!el.value)return
    edits[selected][key]=Math.round(Math.max(+el.min,Math.min(+el.max,+el.value)))
    update()
   }
   $(id).onchange=syncFields
  }
  $('allReset').onclick=()=>{edits[selected]=registration.zero();syncFields();update()}
  $('allAlign').onclick=()=>{align();select(selected<2?selected?9:2:selected)}
  const cv=$('allHero')
  cv.onpointerdown=e=>{cv.setPointerCapture(e.pointerId);dragging={a:e.clientX,b:e.clientY,...edits[selected]}}
  cv.onpointermove=e=>{
   if(!dragging)return
   const d=dragging,t=edits[selected],clamp=v=>Math.min(100,Math.max(-100,Math.round(v)))
   t.x=clamp(d.x+(e.clientX-d.a)*256/cv.clientWidth);t.y=clamp(d.y+(e.clientY-d.b)*256/cv.clientHeight)
   syncFields();update()
  }
  cv.onlostpointercapture=()=>dragging=null
  $('allOriginal').onchange=()=>{overview();preview()}
  $('allLine').onchange=$('allAlt').onchange=$('allSeam').onchange=preview
  $('allApply').onclick=commit
 }
 return {init,master,prompt,open,restore,replaceFace,unlink,snapshot:()=>saved}
})()