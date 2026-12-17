// Template geometry is the portrait source, not screen coordinates.
const artLab=(()=>{
 const code=i=>i<16?abc[i]:abc[blinks[(i-16)>>1]]+(i%2?'2':'1')
 const frame=(a,w)=>{const c=size(w,a.length/w);showFrame(c,a);return c}
 const zone=(x,y)=>hotBox.zone(x-224,y,model.hit)
 const help=['日常底臉，會搭配 I、J 格眨眼。','量測穩定或召喚寵物等情境。','輕點角色或順摸頭髮。換裝後也能互動。','低電量時的表情。','點左側，部分超量程反應也會用到。','短路開始後的前 1.15 秒。','接續 F，約 1.38 秒後進入 H。','換裝瞬間的表情。點衣架切換服裝，兩套都能用這一格。','日常眨眼的過渡格。','日常眨眼的閉眼格。','閒置時的表情。','從待機喚醒。','多次連點或反向撫摸。','點右側、長按或累計順摸五次。','包括充電、切檔等情境。','電阻超量程時使用。']
 let look=0
 function lines(c,screen){
  c.save()
  if(!screen){
   c.fillStyle='#38445993'
   for(const a of [[0,0,39,256],[3,207,36,36],[207,207,36,36],[39,0,47,34],[188,0,68,34],[39,255,217,1]])c.fillRect(...a)
  }
  hotBox.overlay(c,model.hit)
  c.setLineDash([]);c.strokeStyle='#78ffe0';c.lineWidth=1;c.strokeRect(102.5,87.5,71,55)
  c.restore()
 }
 function composite(i,f=model.faces[i],body=+(i===7)){
  const c=frame(model.body[body],256)
  c.getContext('2d').drawImage(frame(f,72),102,87)
  return c
 }
 function hero(i){
  look=outfit
  hotBox.render(composite(i,model.faces[i],look))

  $$('#lookSwitch button').forEach((e,k)=>e.setAttribute('aria-pressed',k===look))
 }
 function cells(parent,click){
  for(let i=0;i<28;i++){
   const b=document.createElement('button'),t=document.createElement('span')
   t.textContent=code(i);b.type='button';b.title=faceLabel(i);b.setAttribute('aria-label',b.title)
   b.append(size(72,56),t);b.onclick=()=>click(i);$(parent).append(b)
  }
 }
 function focus(i){
  $$('#atlas button').forEach((b,k)=>b.setAttribute('aria-pressed',k===i))
  showFrame($('detailFrame'),model.faces[i]);$('detailLabel').textContent=faceLabel(i)
  $('detailHelp').textContent=i<16?help[i]:'接續 '+code(blinks[(i-16)>>1])+' 格，保留同一張臉的嘴型和臉頰，只改眼皮。'
  hero(i)
 }
 function refresh(){
  $$('#atlas canvas').forEach((c,i)=>showFrame(c,model.faces[i]))
 }
 function tab(showFaces){
  $('hitScope').hidden=showFaces
  $('labFaces').hidden=!showFaces
  $('hitFields').hidden=showFaces
  $('labHitTab').setAttribute('aria-pressed',!showFaces)
  $('labFaceTab').setAttribute('aria-pressed',showFaces)
  $('heroGuide').tabIndex=showFaces?-1:0
  $('heroGuide').setAttribute('aria-label',showFaces?'角色表情合成預覽':'立繪與觸摸區，拖曳 E 或 N 框調整')
  hero(face)
 }
 // Both downloads use the same selected colour and exact current character.
 async function downloadKit(){
  const mode=$('allKey').value
  const items=[['AI-All.png',creator.master(mode)],['Prompt-All.txt',creator.prompt(mode)]]
  return zip(items,'DM40A-Templates.zip')
 }
 async function zip(items,name){
  const txt=new TextEncoder(),lang=preferences.lang,device=preferences.model
  const credit=[
    '內建 GPT 白龍娘與 Claude 原設計 · ZipZipPipe（《AI娘化》）',
    '使用或分享這些角色及其衍生圖時，請保留 ZipZipPipe 署名，僅限非商用。',
    'GPT and Claude character designs by ZipZipPipe. Credit required. Non-commercial use only.',
    'https://www.pixiv.net/artworks/148186519',
    'This notice covers the bundled designs. Your own original work retains its own terms.'
  ].join('\n')
  items=[...items,['CREDITS.txt',credit]]
  const local=[],center=[];let off=0,dirSize=0
  for(const [name,payload] of items){
   const b=typeof payload==='string'?txt.encode('\ufeff'+kitPrompt(lang,name,payload)):new Uint8Array(await (await new Promise(resolve=>payload.toBlob(resolve,'image/png'))).arrayBuffer())
   const filename=txt.encode(name),n=filename.length,h=new Uint8Array(30+n),v=view(h)
   v.setUint32(0,0x04034b50,true);v.setUint16(4,20,true);v.setUint16(12,0x21,true)
   v.setUint32(14,crc(b),true);v.setUint32(18,b.length,true);v.setUint32(22,b.length,true);v.setUint16(26,n,true);h.set(filename,30)
   const d=new Uint8Array(46+n),w=view(d)
   w.setUint32(0,0x02014b50,true);w.setUint16(4,20,true);d.set(h.subarray(4,30),6);w.setUint32(42,off,true);d.set(filename,46)
   local.push(h,b);center.push(d);dirSize+=d.length;off+=h.length+b.length
  }
  const end=new Uint8Array(22),e=view(end)
  e.setUint32(0,0x06054b50,true);e.setUint16(8,items.length,true);e.setUint16(10,items.length,true);e.setUint32(12,dirSize,true);e.setUint32(16,off,true)
  download(new Blob([...local,...center,end],{type:'application/zip'}),name.replace(/^DM40A-/,device+'-'))
 }
 function init(){
  const inspect=e=>{
   if($('hitFields').hidden)return
   const a=e.currentTarget,b=a.getBoundingClientRect()
   const x=Math.floor((e.clientX-b.left-a.clientLeft)*256/a.clientWidth),y=Math.floor((e.clientY-b.top-a.clientTop)*256/a.clientHeight)
   if(x<0||x>255||y<0||y>255)return
   const side=hotBox.inspect(x,y)
   const label=side===1?'左側 → E':side===2?'右側 → N':y>=42&&hotBox.allowed(x,y)?'輕點 → C':x>=203&&x<247&&y>=159&&y<201?'切換衣裝':x>=203&&x<247&&y>=201&&y<249?'保持鍵':'非角色觸控區'
   $('zoneInfo').textContent='立繪 ('+x+', '+y+')　·　'+label
  }
  $('heroGuide').addEventListener('pointermove',inspect)
  $('heroGuide').addEventListener('click',inspect)
  $('heroGuide').addEventListener('pointerleave',()=>{if(!$('hitFields').hidden)$('zoneInfo').textContent='拖曳橙框移動，拉右下角縮放'})
  $('labHitTab').onclick=()=>tab(false)
  $('labFaceTab').onclick=()=>tab(true)
  cells('atlas',i=>pickFace(i))
  $$('#lookSwitch button').forEach((b,i)=>b.onclick=()=>moves.dress(i,true))
  $('tileIn').onclick=()=>choose('face')
  $('tileEdit').onclick=()=>crops['face'+face]?resumeCrop('face'):creator.open(2+face)
  $('allSave').onclick=()=>creator.master($('allKey').value).toBlob(b=>b?download(b,'AI-All.png'):notify('無法建立範本，請再試一次。',true))
  $('kit').onclick=async()=>{
   const b=$('kit');b.disabled=true
   try{await downloadKit();notify('精簡模板包已包含整張 PNG 和 AI 提示詞。')}
   catch(e){notify('無法建立模板包。請改用「下載範本」。',true);console.error(e)}
   finally{b.disabled=false}
  }

  cropView.onkeydown=e=>{
   const a={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]}[e.key]
   if(!a)return
   e.preventDefault();offsetX+=a[0];offsetY+=a[1];drawCrop()
  }
 }
 return {init,refresh,focus,frame,lines,zone,tab,zip}
})()