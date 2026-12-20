// UI locale, simulated LCD and a one-time WDSKIN request are separate.
const wmMeter={
 "白龍娘與 Claude 原設計":["白龙娘与 Claude 原设计","Original GPT and Claude designs by"],
 "· 需署名，僅限非商用":["· 需署名，仅限非商用","· Credit required · Non-commercial only"],
 "安裝語言包":["安装语言包","Install the language pack"],
 "三種語言共用一份語言包。請先裝好韌體和角色素材。":["三种语言共用一个语言包。请先安装固件和角色素材。","Install the firmware and character assets first. One pack covers all three languages."],
 "首裝圖解 ↗":["首次安装图解 ↗","Installation guide ↗"],
 "在機身「設定 → 其他 → USB 磁碟」選「電腦可編輯」，保持開機並重新插拔 USB。":["在仪器的「设置 → 其他 → USB 磁盘」选择「电脑可编辑」，保持开机并重新插拔 USB。","On the meter, choose Settings → Other → USB disk → PC can edit. Leave it on and reconnect USB."],
 "將下載的 WDLANG.DAT 單獨複製到儀器磁碟根目錄。":["将下载的 WDLANG.DAT 单独复制到仪器磁盘根目录。","Copy only WDLANG.DAT to the root of the meter’s drive."],
 "看到儲存成功提示後，安全退出磁碟，拔線再重開機。":["看到保存成功提示后，安全弹出磁盘，拔线再重启。","Once the meter confirms the save, safely eject the drive, unplug USB and restart the meter."],
 "切換語言":["切换语言","Switch language"],
 "設定 → 其他 → 語言":["设置 → 其他 → 语言","Settings → Other → Language"],
 "安裝與更換主題":["安装与更换主题","Install or change a theme"],
 "首次安裝請下載首裝包，先裝 DM40WD28.BIN，再分次傳送 WDANIM.DAT 和 WDLANG.DAT。日後換主題只需傳送 WDSKIN.DAT。":["首次安装请下载首装包，先安装 DM40WD28.BIN，再分别传送 WDANIM.DAT 和 WDLANG.DAT。以后更换主题只需传送 WDSKIN.DAT。","For a first install, download the setup ZIP. Install DM40WD28.BIN, then transfer WDANIM.DAT and WDLANG.DAT separately. To change themes later, transfer only WDSKIN.DAT."],
 "在「設定 → 其他 → USB 磁碟」選「電腦可編輯」，保持開機並重接 USB。每次只複製一個 DAT 到磁碟根目錄。":["在「设置 → 其他 → USB 磁盘」选择「电脑可编辑」，保持开机并重接 USB。每次只复制一个 DAT 到磁盘根目录。","Select Settings → Other → USB disk → PC can edit. Keep the meter on and reconnect USB. Copy one DAT file per connection to the drive root."],
 "預覽與切換檔位":["预览与切换档位","Preview and switch modes"],
 "角色範本與去背":["角色模板与抠图","Character templates and backgrounds"],
 "表情與眨眼":["表情与眨眼","Expressions and blinks"],
 "觸摸區、換裝與小夥伴":["触摸区、换装与小伙伴","Touch zones, outfits and companions"],
 "選「儀器語言」可預覽效果。匯入主題時會套用一次，選「不變」可保留機身語言。":["选择“仪器语言”可预览效果。导入主题时会应用一次，选择“不变”可保留仪器当前语言。","Choose a meter language to preview it. Importing the theme applies it once. Select Keep to retain the current language."],
 "上方的網頁語言只影響編輯器與範本提示詞。機型選單控制外框和主頁的型號。預覽使用模擬讀值，個別警告畫面沿用原圖。": [
  "上方的网页语言只影响编辑器与模板提示词。机型菜单控制外框和主页的型号。预览使用模拟读数，部分警告画面沿用原图。",
  "The website language controls the editor and template prompts. Model changes the bezel and home badge. Readings are simulated and some warning screens retain the original artwork."
 ],
 "儀器語言": [
  "仪器语言",
  "Meter language"
 ],
 "不變": [
  "不变",
  "Keep"
 ],
 "下載語言包": [
  "下载语言包",
  "Language pack"
 ],
 "網頁": [
  "网页",
  "Web"
 ],
 "預覽跟隨網頁語言，匯出時保留機身設定。": [
  "预览跟随网页语言，导出时保留设备设置。",
  "Preview follows the website. Export keeps the current meter language."
 ],
 "匯入主題時會套用所選語言一次。":["导入主题时会应用所选语言一次。","The meter applies this language once when you import the theme."],
 "下載 WDLANG.DAT，三種語言共用，884 KiB": [
  "下载 WDLANG.DAT，三种语言共用，884 KiB",
  "Download WDLANG.DAT for all three languages, 884 KiB"
 ],
 "已下載 WDLANG.DAT。傳至儀器後，請安全退出並重開機。": [
  "已下载 WDLANG.DAT。传到仪器后，请安全退出并重启。",
  "WDLANG.DAT downloaded. After copying it to the meter, safely eject and restart."
 ]
}
let wdLanguages,meterPixels
const instrument=(()=>{
 const options=$$('[data-meter-lang]')
 function index(){
   return model.meterLang ? model.meterLang-1 : ['zh-Hant','zh-Hans','en'].indexOf(preferences.lang)
 }
 function sync(){
   for(const item of options)item.setAttribute('aria-pressed',item.dataset.meterLang===String(model.meterLang))
   $('meterKeep').hidden=!!model.meterLang
   $('meterSet').hidden=!model.meterLang
 }
 async function init(){
   const compressed=Uint8Array.from(atob('METER_LANGUAGE_BUNDLE'),s=>s.charCodeAt(0))
   const stream=new Blob([compressed]).stream().pipeThrough(new DecompressionStream('deflate'))
   const data=new Uint8Array(await new Response(stream).arrayBuffer())
   if(data.length!==905216||crc(data)!==0xf24ecc1d)throw Error('WD language pack CRC failed')
   wdLanguages=data
   const meter=Uint8Array.from(atob(meterScenes.compressed),s=>s.charCodeAt(0))
   const overlay=new Blob([meter]).stream().pipeThrough(new DecompressionStream('deflate'))
   meterPixels=new Uint8Array(await new Response(overlay).arrayBuffer())
   if(meterPixels.length!==meterScenes.bytes)throw Error('DM40 preview data failed')
   $('meterPack').onclick=()=>{
    download(new Blob([wdLanguages],{type:'application/octet-stream'}),'WDLANG.DAT')
    notify('已下載 WDLANG.DAT。傳至儀器後，請安全退出並重開機。')
   }
   $('meterPack').disabled=false
   for(const opt of options)opt.onclick=()=>{
    const next=Number(opt.dataset.meterLang)
    if(next===model.meterLang)return
    backup()
    model.meterLang=next
    sync()
    refresh()
   }
 }
 return {index,init,sync}
})()