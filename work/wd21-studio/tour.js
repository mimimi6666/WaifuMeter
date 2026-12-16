function runGuide(){
 let page=0,seen=false,used=false,recolored=false,adjusted=false,exported=false
 const lesson=$('lesson'),allTabs=['actor','tone','home','scope','scope']
 function update(){
  $$('.guideGlow').forEach(e=>e.classList.remove('guideGlow'))
  $('tapTarget').hidden=true
  if(lesson.hidden)return
  const pages=[
    [seen?'N · 害羞，觸摸成功！':'點一下角色右側的頭飾',
     seen?'再點臉看她的反應。點「最大」讀值右邊的衣架試穿第二套衣服，再摸摸她。只預覽表情不會改變開機狀態。':'在模擬螢幕點圈起來的頭飾，或點「表情預覽」裡的 N。點螢幕底部切換檔位。',null,seen],
    ['試換一組介面配色',recolored?'點「月光白龍」試試淡紫色，或用下方色塊單獨調整。':'先點「薄荷極光」，比較大數字、單位和選取鍵的色彩。',recolored?'#presets button:first-child':'#presets button:nth-child(3)',recolored],
    ['讓主頁跟著換色',used?'調整「左側暗化」讓選單更好讀，建議先試 85%。原圖和選單會一起存進這個主題。':'點「用日常立繪」，在裁切視窗拖曳圖片，把角色放在右側，再按「套用」。主頁是 MENU 選單，開機圖會保留。',used?'#shade':'#useActor',used],
    ['調淡波形下的浮水印',adjusted?'點螢幕右側 DMM 看雙顯，或返回萬用表點 W 看功率趨勢圖。':'拖曳「顯示強度」。試試 0% 和 13% 的差別，再選自己喜歡的濃度。波形和格線會保留在上層。','#fade',adjusted],
    [exported?'已建立 WDSKIN.DAT':'檢查畫面，匯出到電腦',exported?'更換主題時，單獨傳送 WDSKIN.DAT。首次設定儀器語言，請點預覽上方的「安裝說明」。':'點模擬機身的 MENU，切換「萬用表」或「示波器」，滿意後點右上角「匯出 WDSKIN.DAT」。檔案可再用原版編輯器開啟。',exported?null:'#save',exported]
  ]
  const [title,desc,highlight,ok]=pages[page]
  $('step').textContent='0'+(page+1)+' / 05'
  $('instruction').textContent=title;$('directions').textContent=desc
  $$('.steps i').forEach((e,i)=>e.classList.toggle('past',i<=page))
  lesson.classList.toggle('done',ok)
  $('prev').hidden=page===0
  $('next').textContent=page===4?'收起教學':'下一步'
  $('tapTarget').hidden=page!==0||seen||!onMeter(panel.page)
  if(highlight)document.querySelector(highlight)?.classList.add('guideGlow')
 }
 function move(i){
  if(i>4){lesson.hidden=true;update();return}
  page=Math.max(i,0);lesson.hidden=false
  if(page===4||page===1){moves.reset();panel.actor();face=outfit=0;pressed()}
  changeTab(allTabs[page]);update()
  if(page===4)window.scrollTo({top:0,behavior:'smooth'})
 }
 $('reloadClaude').onclick=()=>{
  backup();applyPack(ccBase,true);seen=used=recolored=adjusted=exported=false
  if(lesson.hidden)changeTab('actor');else move(0)
  notify('已載入 Claude 與「橙花書房」。可按「復原上一步」回去。')
 }
 $('replay').onclick=()=>{seen=used=recolored=adjusted=exported=false;move(0);window.scrollTo({top:0,behavior:'smooth'})}
 $('dismiss').onclick=()=>move(5)
 $('prev').onclick=()=>move(page-1)
 $('next').onclick=()=>move(page+1)
 $('nav').addEventListener('click',e=>{
  const b=e.target.closest('button');if(!b||lesson.hidden)return
  page=allTabs.indexOf(b.dataset.tab);update()
 })
 function gesture(){if(page===0&&face===13)seen=true;update()}
 $('lcd').addEventListener('click',gesture);$('faces').addEventListener('click',gesture)
 document.addEventListener('previewchange',update)
 $('presets').addEventListener('click',()=>{recolored=true;update()})
 $('crop').addEventListener('close',()=>{if(homeLayer&&page===2)used=true;update()})
 $('fade').addEventListener('input',()=>{adjusted=true;update()})
 document.addEventListener('savedTheme',()=>{if(!lesson.hidden){exported=true;page=4;update()}})
 document.addEventListener('input',()=>{if(page===4){exported=false;update()}})
 $('origHome').addEventListener('click',()=>{used=false;update()})
 $('reset').addEventListener('click',()=>move(5))
 for(const id of ['allApply','hitApply'])$(id).addEventListener('click',()=>{if(!lesson.hidden&&$(id).closest('dialog')?.open!==true)move(5)})
 $('file').addEventListener('change',()=>{if(request==='open')move(5)})
 function previewLink(){
  const index=['#scope','#dual','#generator'].indexOf(location.hash)
  if(index<0)return
  move(5)
  changeTab('tone')
  panel.navigate(index+2)
 }
 window.addEventListener('hashchange',previewLink)
 lesson.hidden=true
 previewLink()
 update()
}