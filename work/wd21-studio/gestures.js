// Preview-only state, separate from the 99 pages saved by the skin codec.
// Follow app.rs::wd_stroke, gesture.rs::Tracker and wd6_motion.rs::Skin.
const moves=(()=>{
 const list=[
  ['tap','輕點臉頰',2,'輕點角色，避開 E、N 兩框。'],
  ['triple','連點三下',12,'每次間隔小於 0.63 秒。'],
  ['left','輕點左側',4,'點 E 框。下方立繪可調整位置。'],
  ['right','輕點右側',13,'點 N 框。下方立繪可調整位置。'],
  ['down','順摸',2,'從頭頂斜滑到一側的頭髮。'],
  ['up','逆摸',12,'從側髮斜滑回頭頂。'],
  ['bond','順摸五次',13,'累計第五次起，順摸會害羞。'],
  ['long','長按',13,'按住臉部 0.7 秒，不要移動。'],
  ['pet','召喚寵物',1,'三秒內依序點 E 和 N，順序不限。'],
  ['petTap','摸小寵物',2,'小寵物在場時輕點臉頰，牠會閉眼。'],
  ['idle','待機',10,'約 46 秒沒互動時會打瞌睡。'],
  ['wake','喚醒',11,'待機時輕點臉頰或撫摸頭髮。'],
  ['short','試播短路換裝',5,'F → G → H。換裝後可繼續互動，點衣架換回。']
 ]
 const byId=Object.fromEntries(list.map(a=>[a[0],a]))
 let selected=2,kind='',fx=0,stamp=-Infinity,taps=0,bond=0,pending=false
 let idle=0,timers=[],pointer=null,swallow=false,active=false,pinned=false
 const clock=()=>performance.now()
 const later=(f,n)=>timers.push(setTimeout(f,n))
 function halt(){
  timers.forEach(clearTimeout);timers=[];clearTimeout(idle);petLab.stop()
  pending=false;kind='';fx=taps=0;stamp=-Infinity
 }
 function pin(){cancel();halt();pinned=true}
 function reset(){pin();bond=0;pinned=false;active=false;select('tap',2)}
 function arm(){
  clearTimeout(idle)
  if(onMeter(panel.page)&&!pinned)idle=setTimeout(()=>{
   if(!onMeter(panel.page)||pinned)return
   if(!playing||panel.resting||document.hidden||document.querySelector('dialog[open]')||pointer){arm();return}
   act('idle',10)
  },46000)
 }
 function page(){
  cancel()
  if(pending||kind){halt();face=panel.resting}
  pinned=false;arm()
 }
 function select(id,f){
  selected=f
  for(const b of $$('#movesGrid button'))b.classList.toggle('current',b.dataset.move===id)
  $('moveNote').textContent=byId[id]?.[3]||'兩套立繪共用臉部差分。'
  $('editMove').textContent='編輯 '+abc[f]+' 格'
 }
 function redraw(){pressed();refresh()}
 function show(id,f,effect=0,count=1){
  kind=id;face=f;fx=effect;taps=count;stamp=clock()
  if(effect===5)petLab.summon(stamp)
  select(id,f);redraw()
  if(id==='idle')return
  arm()
  later(()=>{face=panel.resting;taps=0
   if(fx!==1&&fx!==2&&fx!==5)fx=0
   kind=''
   redraw()
  },2100)
  if(effect===1||effect===2||effect===5)later(()=>{kind='';fx=0;redraw()},effect===5?6600:3000)
 }
 function act(id,f,effect,count){
  halt();pinned=false
  if(!onMeter(panel.page))panel.actor()
  show(id,f,effect,count)
 }
 function dress(k,manual=false){
  outfit=k
  if(manual){pickFace(k?7:0);return}
  act('hanger',k?7:0)
 }
 function film(){
  halt();pinned=false;pending=true
  if(!onMeter(panel.page))panel.actor()
  kind='short';face=5;select(kind,face);redraw()
  later(()=>{face=6;select(kind,face);redraw()},1150)
  later(()=>{outfit=1;act('short',7)},2530)
 }
 function input(k){
  if(pending){act('cancel',0);return}
  if(k===6){act('long',13);return}
  if(face===10){act('wake',11);return}
  const gap=clock()-stamp
  if(!k){
   const repeat=face===2&&gap<630
   if(repeat&&taps===2){act('triple',12);return}
   const pet=fx===5&&gap<6600
   act(pet?'petTap':'tap',2,pet?5:0,repeat&&taps===1?2:1)
  }else if(k<=2){
   if((fx^k)===3&&gap<3000)act('pet',1,5,3)
   else act(k===1?'left':'right',k===1?4:13,k,3)
  }else if(k===3){
   bond=Math.min(255,bond+1)
   act(bond>=5?'bond':'down',bond>=5?13:2,3,3)
  }else act('up',12,4,3)
 }
 function demo(id){
  if(id==='short')film()
  else {
   const e=({left:1,right:2,down:3,bond:3,up:4,pet:5,petTap:5})[id]||0
   act(id,byId[id][2],e,e&&id!=='petTap'?3:1)
  }
  const stage=$('lcd'),r=stage.getBoundingClientRect()
  if(r.top<0||r.bottom>innerHeight)stage.scrollIntoView({block:'center'})
 }
 function update(m){
  const meter=onMeter(m)
  if(active!==meter){
   active=meter
   if(meter)arm()
   else {cancel();halt();if(!pinned)face=panel.resting}
  }
  $('costume').textContent=meter?(outfit?'第二套':'日常服'):'480 × 320'
  const label=kind==='hanger'?'衣架換裝':kind==='cancel'?'取消換裝':byId[kind]?.[1]
  $('reaction').textContent=!meter?'RGB565':label?label+' · '+faceLabel(face).split(' · ')[0]+
   (kind==='down'&&bond?' ('+bond+'/5)':''):pinned?faceLabel(face):'點衣架換裝'
 }
 function draw(frame,now){
  const t=model.theme
  function square(left,id,on){
   const bg=t[on?5:4],fg=t[on?0:3]
   for(let y=207;y<243;y++){
    const d=inset(y),row=y>=213&&y<237?marks.controls[id*12+((y-213)>>1)]:0,p=y*480+left
    frame.fill(bg,p+d,p+36-d)
    for(let x=0;x<24;x++)if(row&(2048>>(x>>1)))frame[p+6+x]=fg
   }
  }
  square(227,4,outfit)
  square(431,Number(panel.holding),panel.holding)
  if((!kind&&!fx)||fx===5)return
  // Accent colours go straight to lcd::data_panel, bypassing theme mapping.
  const k=Math.floor(now/550)%4,u=k*3,rose=0xfe5d,gold=0xff36,white=0xffdf,lilac=0xddff
  function mark(x,y,id,ink){
   for(let j=0;j<12;j++){
    const bits=marks.icons[id*12+j]
    for(let i=0;i<12;i++)if(bits&(2048>>i))frame[(y+j)*480+x+i]=ink
   }
  }
  if(fx){
   const left=marks.duo[fx*2-2],right=marks.duo[fx*2-1]
   mark(280,66-u,left,left===2?gold:white);mark(448,48+u,right,right?0x9f5f:rose)
  }else if([1,2,13].includes(face)){
   mark(446,64-u,0,rose)
   if(face!==1){mark(460,49+2*k,1,white);mark(456,80-u,0,rose)}
  }else if(face===4||face===6)mark(278,71-u,3,gold)
  else if(face===5){mark(276,75-u,2,gold);mark(454,60+u,2,lilac);mark(288,115+u,5,white)}
  else if(face===7)for(const [x,y] of [[275,79],[284,143],[448,49],[458,107],[273,207],[456,163]])mark(x,y+u,k%2?5:1,k<2?gold:white)
  else if(face===10){mark(447,69-u,4,lilac);mark(460,53-u,4,white)}
  else if(face===11||face===12)mark(445,59+u,5,rose)
 }
 function stroke(x,y,u,v){
  const [a,b,c,d]=y<v?[x,y,u,v]:[u,v,x,y]
  const dx=Math.abs(a-c),dy=d-b
  return a>=316&&a<411&&b>=34&&b<98&&c>=280&&c<456&&d>=87&&hotBox.allowed(c-224,d)&&
    dy>=32&&dx*2>=dy&&dy*2>=dx?(y<v?3:4):0
 }
 function cancel(){
  if(!pointer)return
  clearTimeout(pointer.timer);const id=pointer.id;pointer=null
  if($('lcd').hasPointerCapture(id))$('lcd').releasePointerCapture(id)
 }
 function point(e){
  const a=$('lcd').getBoundingClientRect()
  return [Math.floor((e.clientX-a.left)*480/a.width),Math.floor((e.clientY-a.top)*320/a.height)]
 }
 function down(e){
  if(!e.isPrimary){cancel();return}
  if(e.button!==0)return
  cancel();swallow=false
  if(!onMeter(panel.page))return
  const [x,y]=point(e)
  if(!hotBox.allowed(x-224,y))return
  swallow=true
  const p=pointer={id:e.pointerId,x,y,far:0,done:false}
  $('lcd').setPointerCapture(p.id)
  if(y>=42)p.timer=setTimeout(()=>{
   if(pointer===p&&!p.done&&p.far<=15){p.done=true;input(6)}
  },700)
 }
 function move(e){
  const p=pointer
  if(!p||p.id!==e.pointerId||p.done)return
  const [x,y]=point(e)
  p.far=Math.max(p.far,Math.abs(x-p.x),Math.abs(y-p.y))
  const k=stroke(p.x,p.y,x,y)
  if(k){clearTimeout(p.timer);p.done=true;input(k)}
 }
 function up(e){
  if(pointer?.id!==e.pointerId)return
  move(e)
  const p=pointer;cancel()
  if(p.done||p.far>30)return
  const side=artLab.zone(p.x,p.y)
  if(side||p.y>=42)input(side)
 }
 function bind(){
  const lcd=$('lcd')
  lcd.addEventListener('pointerdown',down);lcd.addEventListener('pointermove',move)
  lcd.addEventListener('pointerup',up)
  for(const event of ['pointercancel','lostpointercapture'])lcd.addEventListener(event,e=>{if(pointer?.id===e.pointerId)cancel()})
  lcd.addEventListener('contextmenu',e=>{if(onMeter(panel.page)&&point(e)[0]>=263)e.preventDefault()})
  window.addEventListener('blur',cancel)
  document.addEventListener('visibilitychange',()=>{if(document.hidden)cancel()})
  for(const [id,label,f,help] of list){
   const b=document.createElement('button'),cap=document.createElement('span'),slot=document.createElement('b')
   b.type='button';b.dataset.move=id;b.title=help
   if(id==='short')b.id='showSwap'
   cap.textContent=label;slot.textContent=id==='short'?'F → G → H':abc[f]
   b.append(size(72,56),cap,slot)
   b.onclick=()=>demo(id);$('movesGrid').append(b)
  }
  $('editMove').onclick=()=>{
   pickFace(selected);artLab.tab(true);$('tileIn').scrollIntoView({block:'center'});$('tileIn').focus({preventScroll:true})
  }
 }
 function thumbs(){$$('#movesGrid canvas').forEach((c,i)=>showFrame(c,model.faces[list[i][2]]))}
 return {bind,reset,page,pin,draw,update,dress,tap:input,demo,thumbs,consume:e=>swallow&&e.detail>0}
})()