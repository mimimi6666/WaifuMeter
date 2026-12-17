// Paint only refresh()'s disposable LCD base. Never change the scene cache,
// WDSKIN source pixels, live measurements, or the fast animation loop.
const meterMasks=(()=>{
 const stride=106*4096,fixed=2*stride
 // Same byte-aligned slots as wd19-pack.cjs and ui::zh::stamp.
 const sizes=[[3,80,17],[6,32,16],[8,48,16],[13,32,16],[21,96,21],
              [25,64,20],[34,48,18],[37,64,18],[44,96,20]]
 // 8 x 12 ink rows from the device's SC_F20 model badge. This keeps the
 // letter shapes, tracking and horizontal extent independent of browser fonts.
 const badge={
  D:[63,127,227,195,195,195,195,195,195,227,127,63],
  M:[195,195,231,231,255,255,219,219,195,195,195,195],
  4:[6,102,102,102,102,99,255,255,96,96,96,96],
  0:[60,126,231,195,195,219,219,195,195,231,126,60],
  A:[24,60,102,195,195,195,195,255,255,195,195,195],
  B:[63,127,195,195,195,127,127,195,195,195,127,63],
  C:[60,126,231,3,3,3,3,3,3,231,126,60]
 }
 function paint(frame,lang){
  const m=panel.page
  if(!onMeter(m)&&m!==1&&m!==4&&m!==5)return
  if(![0,1,2].includes(lang)||wdLanguages.length!==fixed+3*12288)return
  const [paper,,text,accent,button,pick]=model.theme
  function fill(x,y,w,h,c){
   for(let i=0;i<h;i++){
    const at=(y+i)*480+x
    frame.fill(c,at,at+w)
   }
  }
  function word(slot,x,y,fg=accent,bg=paper){
   const [,w,h]=sizes.find(([last])=>slot<=last)
   const start=fixed+(lang*48+slot)*256
   for(let j=0,k=0;j<h;j++){
    const at=(y+j)*480+x
    for(let i=0;i<w;i++,k++){
     frame[at+i]=(wdLanguages[start+(k>>3)]>>(k&7))&1?fg:bg
    }
   }
  }
  if(m===1){
   fill(191,16,69,25,paper)
   const id=$('modelSelect').value
   for(let i=0;i<id.length;i++){
    const rows=badge[id[i]]
    if(!rows)continue
    for(let j=0;j<12;j++)for(let x=0;x<8;x++){
     if(rows[j]>>x&1)frame[(22+j)*480+201+i*10+x]=accent
    }
   }
   for(let i=0;i<6;i++){
    const x=i<4?61:27+(i-4)*124,y=i<4?74+49*i:277
    // Home may have been imported with a different baked palette.
    word(38+i,x,y,i===0?paper:text,frame[(y+10)*480+x-5])
   }
   return
  }
  if(m===4){
   const wave=panel.generatorWave
   word(8,111,10)
   word(wave,18,52,text,button)
   for(let i=0;i<4;i++){
    word(4+i,257,44+56*i,accent,button)
    word(i,21+118*i,281,i===wave?paper:text,i===wave?pick:button)
   }
   if(lang!==2){
    // The reference generator captures have these three English values.
    // Use actual 2 bpp dictionary sprites with right-aligned F14 / F20.
    const dim=mix(paper,text,23)
    phrase('logic level',360,97,112,18,dim)
    phrase('logic level',360,153,112,18,dim)
    phrase('auto',262,172,150,30,dim)
   }
   return
  }
  // The panel already renders the icons in theme accent or selected ink.
  // Localize just the captions, including remembered continuity and °C/F.
  const mode=panel.meterMode,sub=panel.submode(mode)
  for(let i=0;i<7;i++){
   const slot=i===4&&panel.submode(4)?33:i===5&&panel.submode(5)?34:26+i
   word(slot,15+67*i,291,i===mode?paper:text,i===mode?pick:button)
  }
  if(m===5)return // power mode has a separate measurement header
  word(35,48,11,text,button)
  fill(118,9,174,22,paper)
  word(36,126,11)
  word(37,215,11)
  // One indexed sample per actual range. LCD keys, gestures, exported
  // WDSKIN data and the cached source scenes stay independent.
  const inks=meterScenes.recipes.map(recipe=>brush(model.theme,recipe))
  function patch(name,x,y,w,h){
   let offset=meterScenes.index[name]
   if(offset===undefined)throw Error('Missing LCD scene '+name)
   for(let j=0;j<h;j++){
    let at=(y+j)*480+x
    for(let i=0;i<w;i++)frame[at++]=inks[meterPixels[offset++]]
   }
  }
  const scene=panel.scene
  patch(scene,0,34,263,221)
  if(panel.trend)patch(scene+'_graph',7,205,255,50)
  if(lang!==0){
   const label='label_'+lang+'_'
   if(panel.trend){
    patch(label+3,29,209,32,16)
    patch(label+4,29,234,32,16)
   }else for(let i=0;i<3;i++)patch(label+i,42+84*i,205,32,16)
  }
  if(panel.csv)patch('record',108,190,30,15)
  if(mode<2){
   // AC+DC and AUTO show component readings and a live ASCII tag here.
   if(sub<2)word(14+2*mode+sub,33,57)
  }else if(mode===2)word(18,33,71)
  else if(mode===3)word(24,24,71)
  else if(mode===4)word(sub?22:23,24,71)
  else if(mode===5)sub?word(25,24,71):word(19,33,57)

  function phrase(key,x,y,w,h,fg){
   const bank=lang*stride
   const bytes=new DataView(wdLanguages.buffer,wdLanguages.byteOffset+bank,stride)
   let hash=h<20?7331:2166136261
   for(let j=0;j<key.length;j++)hash=Math.imul(hash^key.charCodeAt(j),16777619)>>>0
   for(let probe=0;probe<8;probe++){
    const idx=((hash+probe)&4095)*8
    if(bytes.getUint32(idx,true)!==hash)continue
    const off=bytes.getUint16(idx+4,true)*8
    const width=bytes.getUint8(idx+6)*4,height=bytes.getUint8(idx+7)
    if(!width||!height||width>w||height>h||off<32768||off+width*height/4>stride)return
    fill(x,y,w,h,button)
    const channel=(s,mask,n)=>{
     const a=(button>>s)&mask,b=(fg>>s)&mask
     return (a+Math.trunc((b-a)*n/3))<<s
    }
    const lut=[0,1,2,3].map(n=>channel(11,31,n)|channel(5,63,n)|channel(0,31,n))
    for(let j=0,k=0;j<height;j++){
     const at=(y+((h-height)>>1)+j)*480+x+w-width
     for(let i=0;i<width;i++,k++){
      frame[at+i]=lut[(wdLanguages[bank+off+(k>>2)]>>((k&3)*2))&3]
     }
    }
    return
   }
  }
 }
 return {paint}
})()