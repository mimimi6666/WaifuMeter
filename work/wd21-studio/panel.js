// Local preview of WD17 sample scenes. The routing state is not part of WDSKIN.
const panel=(()=>{
 const chips=[['V0','V1','V2','V3'],['A0','A1','A2','A3'],['ohm','ohm-on'],['cap'],['diode','cont'],['hz','temp'],['W0','W1','W2']]
 const texts=[['直流電壓','交流電壓','交直流電壓','自動電壓'],['直流電流','交流電流','交直流電流','自動電流'],['電阻','電阻 ON'],['電容'],['二極體','導通'],['頻率','溫度'],['直流功率','交流功率','交直流功率']]
 const waves=['Sine','Square','Triangle','Ramp'],waveLabels=['正弦波','方波','三角波','鋸齒波']
 const defaults=[6,6,7,7]
 let m=0,mode=0,held=false,ol=false,wave=0,sub=chips.map(()=>0),ranges=defaults.slice()
 let trend=false,csv=false,swipe=null
 let bytes,native=true,prior=0,signature='',zones=[],ring
 const cache=new Map()
 function load(b){bytes=b;cache.clear()}
 function unpackFrame(key){
  if(cache.has(key))return cache.get(key)
  const at=panelSpec.index[key]
  if(!at)throw Error('找不到預覽畫面 '+key)
  const [off,start,end]=at,a=bytes.slice(off,off+153600)
  for(let p=start;p<end;){
   const i=bytes[p++]|(bytes[p++]<<16),n=bytes[p++]
   a.set(bytes.subarray(p,p+n),i);p+=n
  }
  if(cache.size>=12)cache.delete(cache.keys().next().value)
  cache.set(key,a)
  return a
 }
 const key=()=>chips[mode][sub[mode]],name=()=>texts[mode][sub[mode]]
 function scene(){return ol?'ol':key()+(mode<4?'-r'+ranges[mode]:'')}
 function frameKey(){
  if(native||m===6)return ''
  if(m===4)return 'gen-'+waves[wave]
  if(!onMeter(m)&&m!==5)return ''
  const k=scene()
  return k+(held?'-hold':'')
 }
 function mark(page,x,y,data){
  if(page!==5||sub[6]!==2)return watermark(page,x,y,data)
  const u=(x-299)*5>>3,v=(y-192)*5>>3
  if(u<0||u>=60||v<0||v>=40)return 0
  return (data[v*30+(u>>1)]>>((u&1)*4))&15
 }
 function frame(){
  const k=frameKey()
  if(!k)return null
  const src=unpackFrame(k)
  if(m===4)return src
  // Inactive keys show a remembered submode, independently of the active range.
  const a=src.slice()
  for(let i=0;i<7;i++){
   if(i===mode||i===3)continue
   const saved=unpackFrame('mem'+(i===6?0:sub[i]))
   const x=7+67*i
   for(let y=261;y<314;y++){const p=y*480+x;a.set(saved.subarray(p,p+64),p)}
  }
  return a
 }
 function reset(){
  csv=trend=false;mode=wave=prior=0;ol=held=false;sub=chips.map(()=>0);ranges=defaults.slice()
 }
 // Recreate the original reference frames for palette comparison and direct links.
 function sample(n){
  moves.pin();reset();m=n;native=true
  if(n===5)mode=6
  if(n===7){mode=2;ol=true}
  if(n===8)held=true
  outfit=0;face=n===7?15:n===8?1:0
  pressed();refresh()
 }
 function actor(){
  if(mode===6){mode=0;sub[6]=0}
  m=0;native=false;held=ol=false
 }
 function tab(t){
  if(t==='home'){if(m!==1)prior=m;m=1}
  else if(t==='scope')m=2
  else if(!onMeter(m))actor()
 }
 function meter(){
  m=mode===6?5:held?8:ol?7:0;native=false
 }
 function paintPage(){
  moves.page();pressed();refresh()
  document.dispatchEvent(new Event('previewchange'))
 }
 function navigate(n){
  if(n===1){if(m!==1)prior=m;m=1}
  else if(n===0){
   if(mode===6){mode=0;sub[6]=0}
   meter()
  }else if(n===5){selectMode(6);return}
  else if(n===7){mode=2;held=false;ol=true;face=15;meter()}
  else if(n===8){held=true;meter()}
  else {m=n;native=false}
  paintPage()
 }
 function selectMode(i){
  if(mode===i&&m!==6)sub[i]=(sub[i]+1)%chips[i].length
  if(i===6||mode===6)sub[1]=0
  if(mode!==6&&i===6)sub[6]=0
  mode=i;held=ol=false
  face=0;meter();paintPage()
 }
 function flipHold(){
  if(!onMeter(m)&&m!==5)return
  held=!held;meter()
  face=held?1:ol?15:0
  paintPage()
 }
 function range(auto){
  if(!onMeter(m)||mode>=4)return
  const i=ranges[mode]
  ranges[mode]=auto?defaults[mode]:(i+1)%8
  if(ol){ol=false;face=0}
  meter();paintPage()
 }
 function eventView(){
  if(mode===2){
   ol=!ol;held=false;face=ol?15:0;meter()
  }else if(mode===1)m=6
  paintPage()
 }

 function button(x,y,w,h,label,action,id){
  zones.push({x,y,w,h,label,action,id})
 }
 function keys(){
  const btn=button
  zones=[]
  if(onMeter(m)||m===5||m===6){
   for(let i=0;i<7;i++){
    const next=i===mode&&m!==6?(sub[i]+1)%chips[i].length:i===6?0:sub[i]
    btn(6+67*i,m===6?273:258,67,m===6?47:60,'切換至'+texts[i][next],()=>selectMode(i),'mode'+i)
   }
  }
  if(onMeter(m)){
   btn(0,0,42,38,'主頁',()=>navigate(1),'home')
   btn(42,0,77,38,'萬用表',()=>navigate(0),'meter')
   btn(119,0,80,38,'示波器',()=>navigate(2),'scope')
   btn(199,0,96,38,'訊號產生器',()=>navigate(4),'generator')
   btn(7,195,255,60,trend?'切回三欄統計':'切換迷你趨勢圖',()=>{trend=!trend;refresh()},'stats')
   btn(427,159,44,42,outfit?'換回日常立繪':'換上第二套立繪',()=>moves.dress(1-outfit),'hanger')
   btn(427,201,44,48,held?'解除保持':'保持讀值',flipHold,'hold')
   if(mode<=3)btn(138,47,125,52,'切換量程',()=>range(false),'range')
   if(mode===1||mode===2)btn(12,100,248,76,mode===1?'預覽過載警告':ol?'恢復電阻讀值':'預覽電阻 OL',eventView,'alert')
  }else if(m===1){
   for(const [i,n] of [0,2,4,3].entries())btn(14,60+49*i,245,48,['萬用表','示波器','訊號產生器','雙顯模式'][i],()=>navigate(n),['meter','scope','generator','dual'][i])
  }else if(m===2||m===3){
   btn(391,84,89,37,m===2?'開啟雙顯':'關閉雙顯',()=>navigate(m===2?3:2),'dual')
   btn(391,148,89,37,'訊號產生器',()=>navigate(4),'generator')
   if(m===3){
    btn(0,22,300,54,'萬用表',()=>navigate(0),'meter')
    btn(302,22,88,54,'訊號產生器',()=>navigate(4),'dualgen')
   }
  }else if(m===4){
   const change=i=>{wave=i;native=false;paintPage()}
   for(let i=0;i<4;i++)btn(i*120,261,120,59,waveLabels[i],()=>change(i),'wave'+i)
   btn(0,36,244,48,'下一個波形',()=>change((wave+1)%4),'waveNext')
  }else if(m===5)btn(119,0,84,37,held?'繼續':'保持讀值',flipHold,'hold')
  else if(m===6)btn(0,0,480,259,'關閉過載示意',()=>navigate(0),'closeAlert')
 }
 function hint(){
  if(m===6)return '點警告回到電流檔。'
  if(m===5)return '再點 W 切換功率模式，點 RUN 保持讀值。'
  if(m===1)return '點左側四個量測按鈕選擇畫面。圖庫與設定僅預覽外觀。'
  if(m===2||m===3)return '點右側 DMM 切換雙顯，GEN 開啟訊號產生器。'
  if(m===4)return '點下方波形鍵切換波形，MENU 回到主頁。'
  if(held)return '點右下角的播放鍵或 RUN 繼續量測，換檔也會解除保持。'
  if(ol)return '點 OL 恢復電阻讀值，也可以點觸角色。'
  if(mode===1)return '再點 A 換模式，點量程切換範圍，點讀值看過載提示。'
  if(mode===2)return '再點 Ω 切換模式，點讀值試看 OL。'
  if(mode===3)return '點量程切換範圍，按 AUTO 回到自動量程。'
  if(mode===4)return '再點這個檔位，可切換導通與二極體。'
  if(mode===5)return '再點這個檔位，可切換頻率與溫度。'
  return '點左下角切換統計與趨勢圖，向下滑試看 CSV 記錄。'
 }
 function update(){
  const label=['','主頁','示波器','雙顯','訊號產生器 · '+waveLabels[wave],'','過載警告'][m]||name()+(ol?' · OL':'')+(held?' · 保持':'')
  $('pageName').textContent=label
  $('backMeter').hidden=onMeter(m)
  $('hint').textContent=hint()
  $('keyRun').disabled=!onMeter(m)&&m!==5
  $('keyAuto').disabled=!onMeter(m)||mode>=4
  $('keyMenu').title=m===1?'回到上一頁':'主頁'
  $('keyMF').title=m===3?'示波器':'雙顯模式'
  $('keyAuto').title='回到自動量程'
  $('keyRun').title=held?'解除保持':'保持讀值'
  $('csvDemo').hidden=!onMeter(m)
  $('csvDemo').setAttribute('aria-pressed',csv)
  const sign=[m,mode,held,ol,wave,outfit,trend,...sub].join('-')
  if(signature===sign)return
  signature=sign
  keys()
  const root=$('lcdKeys'),active=document.activeElement?.dataset?.key
  root.replaceChildren()
  for(const {x,y,w,h,id,label,action} of zones){
   const el=document.createElement('button')
   if(id==="stats")el.setAttribute("aria-pressed",trend)
   if(id==="hanger")el.setAttribute("aria-pressed",!!outfit)
   if(id==="hold")el.setAttribute("aria-pressed",held)
   el.dataset.key=id;el.ariaLabel=label;el.type='button'
   Object.assign(el.style,rect(x,y,w,h));el.onclick=action;root.append(el)
   if(active===id)el.focus({preventScroll:true})
  }
  ring=document.createElement('i');ring.hidden=true;root.append(ring)
  $('lcd').style.cursor='default';$('lcd').removeAttribute('title')
 }
 const rect=(x,y,w,h)=>({left:x/4.8+'%',top:y/3.2+'%',width:w/4.8+'%',height:h/3.2+'%'})
 function lookup(e){
  const a=$('lcd').getBoundingClientRect()
  const x=Math.floor((e.clientX-a.left)*480/a.width),y=Math.floor((e.clientY-a.top)*320/a.height)
  const z=zones.find(b=>x>=b.x&&x<b.x+b.w&&y>=b.y&&y<b.y+b.h)
  if(z)return z
  if(onMeter(m)&&hotBox.allowed(x-224,y)){
   const side=artLab.zone(x,y)
   if(side||y>=42)return {label:side?'觸摸區 '+(side===1?'E':'N'):'輕點角色',action:()=>moves.tap(side)}
  }
 }
 function bind(){
  const lcd=$('lcd')
  $('keyMenu').onclick=()=>{if(m===1){m=prior;paintPage()}else navigate(1)}
  $('backMeter').onclick=()=>navigate(0)
  $('keyMF').onclick=()=>navigate(m===3?2:3)
  $('keyAuto').onclick=()=>range(true)
  $('keyRun').onclick=flipHold
  const record=()=>{csv=!csv;refresh()}
  $('csvDemo').onclick=record
  // The left reading area accepts a downward swipe. Leave the entire
  // portrait side to the character gesture tracker.
  let suppressClick=false
  lcd.addEventListener('pointerdown',e=>{
   swipe=null;suppressClick=false
   if(!e.isPrimary||e.button!==0||!onMeter(m))return
   const r=lcd.getBoundingClientRect()
   if((e.clientX-r.left)*480/r.width>=263)return
   swipe={id:e.pointerId,x:e.clientX,y:e.clientY,scale:320/r.height}
   lcd.setPointerCapture(e.pointerId)
  })
  lcd.addEventListener('pointerup',e=>{
   if(!swipe||swipe.id!==e.pointerId)return
   const dx=Math.abs(e.clientX-swipe.x),dy=e.clientY-swipe.y
   if(onMeter(m)&&dy*swipe.scale>=48&&dy>dx*1.5){
    suppressClick=true;record()
   }
   swipe=null
  })
  lcd.addEventListener('pointercancel',()=>swipe=null)
  lcd.onclick=e=>{if(!suppressClick&&!moves.consume(e))lookup(e)?.action()}
  lcd.onpointermove=e=>{
   if(!ring||e.pointerType==='touch')return
   const z=lookup(e);lcd.style.cursor=z?'pointer':'default'
   if(z)lcd.title=z.label;else lcd.removeAttribute('title')
   ring.hidden=!z?.id
   if(z?.id)Object.assign(ring.style,rect(z.x,z.y,z.w,z.h))
  }
  lcd.onpointerleave=()=>{if(ring)ring.hidden=true}
 }
 return {get page(){return m},get resting(){return ol?15:held?1:0},get holding(){return held},get current(){return frameKey()},
  get csv(){return csv},get trend(){return trend},get scene(){return scene()},
  get meterMode(){return mode},submode(i){return sub[i]},get generatorWave(){return wave},
  load,frame,mark,update,bind,tab,actor,navigate,sample}
})()
