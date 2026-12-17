// HIT1 stores two x,y,width,height rectangles in 256 px portrait coordinates.
// Keep clipping and fallback in step with skin.rs::horn (subtract LCD x=224).
const hotBox=(()=>{
 const DEF=[71,19,43,78,155,8,46,76],AT=2728,TAG=[72,73,84,49]
 const tagged=b=>TAG.every((v,i)=>b[AT+i]===v)
 let extended=document.documentElement.dataset.touch==='18'
 const limit=()=>extended?255:201
 const lower=a=>a&&(a[1]+a[3]>201||a[5]+a[7]>201)
 const holdKey=(x,y)=>x>=203&&x<247&&y>=159&&y<249
 const allowed=(x,y)=>x>=39&&x<256&&y>=8&&y<limit()&&!holdKey(x,y)&&
  !(y<34&&(x<86||x>=188)||y<42&&x<71)
 const goodRect=([x,y,w,h])=>x>=39&&y>=8&&w>=12&&h>=12&&x+w<=256&&y+h<=255
 const apart=([x,y,w,h,u,v,a,b])=>x+w<=u||u+a<=x||y+h<=v||v+b<=y
 const valid=t=>!!t&&t.length===8&&t.every(Number.isInteger)&&goodRect(t)&&goodRect(t.slice(4))&&apart(t)
 function read(b){
  if(!tagged(b))return null
  const t=Array.from(b.subarray(AT+4,AT+12))
  return valid(t)?t:null
 }
 function write(t,b){
  if(t==null){
   if(tagged(b))b.fill(0,AT,AT+12)
   return
  }
  if(!valid(t))throw Error('請檢查兩個觸摸區的範圍與重疊位置。')
  b.set(TAG,AT);b.set(t,AT+4)
 }
 function zone(x,y,t){
  if(!allowed(x,y))return 0
  const a=valid(t)?t:DEF
  for(const i of [0,4]){
   if(x>=a[i]&&x<a[i]+a[i+2]&&y>=a[i+1]&&y<a[i+1]+a[i+3])return i?2:1
  }
  return 0
 }
 // Split at the two steps of the status strip, for the precise live area.
 function bands([x,y,w,h]){
  const strip=[[86,8,188,34],[71,34,256,42],[39,42,256,159],[39,159,203,201],[247,159,256,201]]
  if(extended)strip.push([39,201,203,249],[247,201,256,249],[39,249,256,255])
  return strip
    .map(([x0,y0,x1,y1])=>[Math.max(x0,x),Math.max(y0,y),Math.min(x1,x+w),Math.min(y1,y+h)])
    .filter(([l,t,r,b])=>l<r&&t<b)
 }
 function highlight(c,box,i,selected=false,error=false){
  const spans=bands(box)
  if(!spans.length)return
  const ink=error?'#ff7978':selected?'#fff0c7':'#ffb568'
  c.save()
  c.beginPath()
  // Separate rectangles keep the HOLD cutout clear even across two bottom bands.
  for(const [l,t,r,b] of spans)c.rect(l,t,r-l,b-t)
  c.clip();c.setLineDash([])
  c.lineWidth=selected?3:2
  c.fillStyle=(error?'#ff6666':'#ff9f40')+(selected?'40':'24')
  c.strokeStyle=ink;c.fill();c.strokeRect(box[0],box[1],box[2],box[3])
  const badge=spans.find(([l,t,r,b])=>r-l>=12&&b-t>=11)
  if(badge){
   const [l,t]=badge
   c.fillStyle=ink;c.fillRect(l,t,10,10)
   c.fillStyle='#241716';c.font='bold 8px monospace';c.textAlign='center';c.textBaseline='middle'
   c.fillText(i?'N':'E',l+5,t+5.5)
  }
  c.restore()
 }
 function overlay(c,t){
  const a=valid(t)?t:DEF
  highlight(c,a,0);highlight(c,a.slice(4),1)
 }
 let render=()=>{}
 let inspect=(x,y)=>zone(x,y,model.hit)
 function init(){
  const cv=$('heroGuide'),ctx=cv.getContext('2d')
  const sides=[$('hitE'),$('hitN')],fields=['X','Y','W','H'].map(k=>$('hit'+k))
  const ids=['E','N']
  const clamp=(v,l,r)=>Math.min(Math.max(v,l),r)
  let draft=[...DEF],selected=0,drag=null,baseImage,source,committed
  const initial=()=>valid(model.hit)?model.hit:DEF
  const changed=()=>draft.some((v,k)=>initial()[k]!==v)
  inspect=(x,y)=>zone(x,y,valid(draft)?draft:model.hit)
  // A numeric edit may temporarily be empty or out of range. Clamp only
  // the canvas representation. Never silently commit the clamped value.
  function drawn(i){
   const a=draft.slice(i*4,i*4+4).map((v,j)=>Number.isFinite(v)?Math.round(v):DEF[4*i+j])
   const x=clamp(a[0],39,244),y=clamp(a[1],8,limit()-12)
   return [x,y,clamp(a[2],12,256-x),clamp(a[3],12,limit()-y)]
  }
  function problem(){
   for(let i=0;i<2;i++){
    const box=draft.slice(4*i,4*i+4),label=ids[i]+' 框'
    if(!box.every(Number.isInteger))return label+'的四個數值都要填整數。'
    if(!goodRect(box)||box[1]+box[3]>limit())return label+'必須在 X 39～255、Y 8～'+(limit()-1)+' 內，寬高至少各 12 像素。'
    if(!bands(box).length)return label+'完全被遮住了，請移到灰色區域外。'
   }
   return apart(draft)?'':'兩個觸摸框重疊了，請移開或縮小。'
  }
  function update(put=true){
   const issue=problem(),i=selected,box=drawn(i)
   const area=bands(box).reduce((n,[l,t,r,b])=>n+(r-l)*(b-t),0)
   const status=$('hitStatus')
   const pending=changed()
   $('labHitTab').classList.toggle('pending',pending)
   $('hitScope').value=extended?'18':'17'
   $('hitY').max=limit()-12;$('hitH').max=limit()-8
   $('hitHint').textContent=extended?'觸摸區可延伸到立繪下方，灰色區、衣架和保持鍵除外。':'標準範圍到 Y 200。選「擴大至 Y 254」可使用下方區域。'
   const text=issue||((pending?'尚未套用 · ':'')+(area===box[2]*box[3]?ids[i]+' 框全部可觸摸。':ids[i]+' 框只有橙色部分能觸發表情。'))
   if(text!==status.textContent)status.textContent=text
   status.classList.toggle('error',!!issue);$('hitApply').disabled=!!issue||!pending
   $('hitCancel').disabled=!pending
   sides.forEach((b,j)=>b.setAttribute('aria-pressed',i===j))
   fields.forEach((el,j)=>{
    const v=draft[i*4+j]
    if(put)el.value=Number.isFinite(v)?v:''
    el.setAttribute('aria-invalid',!el.validity.valid||((j===2||j===3)&&v!==box[j]))
   })
   ctx.save();ctx.scale(2,2);ctx.imageSmoothingEnabled=false
   ctx.drawImage(baseImage,0,0)
   if($('hitFields').hidden){
    $('zoneInfo').textContent=faceLabel(face)+'　·　72 × 56 px'
    ctx.restore()
    return
   }
   ctx.fillStyle='#79899c35'
   for(const mask of [[0,0,39,256],[39,0,217,8],[39,8,47,26],[188,8,68,26],[39,34,32,8],[39,limit(),217,256-limit()]])ctx.fillRect(...mask)
   ctx.fillStyle='#39404fc0';ctx.beginPath();ctx.roundRect(203,159,44,42,5);ctx.fill()
   ctx.fillStyle='#f2ecff'
   for(let y=0;y<12;y++)for(let x=0;x<12;x++){
    if(marks.controls[48+y]&(2048>>x))ctx.fillRect(213+x*2,169+y*2,2,2)
   }
   if(extended){
    ctx.fillStyle='#39404fc0';ctx.beginPath();ctx.roundRect(203,201,44,48,5);ctx.fill()
    ctx.fillStyle='#f2ecff';ctx.fillRect(219,218,4,14);ctx.fillRect(227,218,4,14)
   }
   highlight(ctx,drawn(1-i),1-i)
   highlight(ctx,box,i,true,!!issue)
   const [x,y,w,h]=box
   const edge=issue?'#ff7978':'#ffbd7a'
   ctx.strokeStyle=edge;ctx.setLineDash([2,2]);ctx.lineWidth=.8
   ctx.strokeRect(x+.4,y+.4,w-.8,h-.8);ctx.setLineDash([])
   ctx.fillStyle=edge;ctx.fillRect(x+w-5,y+h-5,5,5)
   ctx.fillStyle='#241716';ctx.fillRect(x+w-3.5,y+h-3.5,2,2)
   ctx.restore()
  }
  function position(e){
   const rect=cv.getBoundingClientRect()
   return [(e.clientX-rect.left-cv.clientLeft)*256/cv.clientWidth,(e.clientY-rect.top-cv.clientTop)*256/cv.clientHeight]
  }
  function target([x,y]){
   for(const i of [selected,1-selected]){
    const [l,t,w,h]=drawn(i)
    const dx=x-l-w,dy=y-t-h
    if(dx>=-Math.min(9,w*.42)&&dx<4&&dy>=-Math.min(9,h*.42)&&dy<4)return {i,scale:true}
    if(x>=l&&dx<0&&y>=t&&dy<0)return {i,scale:false}
   }
   return null
  }
  function adjust(box,dx,dy,scale){
   const [x,y,w,h]=box
   const a=scale?[x,y,clamp(w+dx,12,256-x),clamp(h+dy,12,limit()-y)]:
     [clamp(x+dx,39,256-w),clamp(y+dy,8,limit()-h),w,h]
   draft.splice(selected*4,4,...a);update()
  }
  cv.onpointerdown=e=>{
   if($('hitFields').hidden||drag||e.button!==0)return
   const p=position(e),hit=target(p)
   if(!hit)return
   cv.focus({preventScroll:true});selected=hit.i
   drag={id:e.pointerId,p,box:drawn(selected),scale:hit.scale}
   cv.setPointerCapture(e.pointerId);update()
  }
  cv.onpointermove=e=>{
   if($('hitFields').hidden){cv.style.cursor='default';return}
   const p=position(e)
   if(!drag){
    const hit=target(p)
    cv.style.cursor=!hit?'default':hit.scale?'nwse-resize':'grab'
   }else if(drag.id===e.pointerId){
    cv.style.cursor=drag.scale?'nwse-resize':'grabbing'
    adjust(drag.box,Math.round(p[0]-drag.p[0]),Math.round(p[1]-drag.p[1]),drag.scale)
   }
  }
  cv.onlostpointercapture=cv.onpointercancel=e=>{if(drag&&drag.id===e.pointerId)drag=null}
  cv.onkeydown=e=>{
   if($('hitFields').hidden)return
   if(e.key==='Escape'){e.preventDefault();cancel();return}
   const d={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]}[e.key]
   if(!d)return
   e.preventDefault();adjust(drawn(selected),...d,e.shiftKey)
  }
  fields.forEach((el,k)=>el.oninput=()=>{draft[4*selected+k]=el.valueAsNumber;update(false)})
  sides.forEach((b,i)=>b.onclick=()=>{selected=i;update()})
  render=image=>{
   // Keep a pending edit while comparing A and H. Reopen and undo replace
   // the model, so their saved positions must always take precedence.
   if(source!==model||committed!==model.hit){
    if(source!==model)selected=0
    if(lower(model.hit))extended=true
    source=model;committed=model.hit;draft=[...initial()];drag=null
    $('zoneInfo').textContent='拖曳橙框移動，拉右下角縮放'
   }
   if(!$('hitFields').hidden&&$('zoneInfo').textContent.includes('72 × 56'))$('zoneInfo').textContent='拖曳橙框移動，拉右下角縮放'
   baseImage=image
   sides.forEach((b,i)=>showFrame(b.querySelector('canvas'),model.faces[i?13:4]))
   update()
  }
  function cancel(){drag=null;draft=[...initial()];update()}
  $('hitScope').onchange=()=>{
   const want=$('hitScope').value==='18'
   if(!want&&(lower(draft)||lower(model.hit))){
    $('hitScope').value='18'
    notify('請把 E、N 框底邊移到 Y 200 以內，或恢復預設。套用後即可切回標準範圍。',true)
    return
   }
   extended=want;drag=null;update();refresh()
  }
  $('hitReset').onclick=()=>{drag=null;draft=[...DEF];update()}
  $('hitCancel').onclick=cancel
  $('hitApply').onclick=()=>{
   if(problem()||!changed())return
   const next=draft.every((v,k)=>v===DEF[k])?null:[...draft]
   backup();model.hit=next;sync()
   notify(lower(next)?'已套用下方觸摸區。請匯出 WDSKIN.DAT 儲存變更。':'已套用觸摸區。匯出 WDSKIN.DAT 即可儲存。')
  }
  // Unlike a modal, an inline form can leave the user looking at an
  // unapplied draft during export. Explain how to resolve it explicitly.
  $('save').addEventListener('click',e=>{
   if(!changed())return
   e.preventDefault();e.stopImmediatePropagation()
   artLab.tab(false)
   $('hitFields').scrollIntoView({block:'center'})
   notify(problem()||'觸摸區尚未套用。請先按「套用觸摸區」或「取消」，再匯出。',true)
  },true)
 }
 return {init,read,write,overlay,zone,allowed,limit,render:image=>render(image),inspect:(x,y)=>inspect(x,y)}
})()
