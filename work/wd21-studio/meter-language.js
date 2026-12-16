// UI locale, simulated LCD and a one-time WDSKIN request are separate.
const wmMeter={
 "白龍娘與 Claude 原設計":["白龙娘与 Claude 原设计","Original GPT and Claude designs by"],
 "· 需署名，僅限非商用":["· 需署名，仅限非商用","· Credit required · Non-commercial only"],
 "安裝語言包":["安装语言包","Install the language pack"],
 "三種語言共用一個檔案，安裝一次即可。":["三种语言共用一个文件，只需安装一次。","Install once for all three languages."],
 "在機身「設定 → 其他 → USB 磁碟」選「電腦可編輯」，保持開機並重新插拔 USB。":["在仪器的「设置 → 其他 → USB 磁盘」选择「电脑可编辑」，保持开机并重新插拔 USB。","On the meter, choose Settings → Other → USB disk → PC can edit. Leave it on and reconnect USB."],
 "將下載的 WDLANG.DAT 單獨複製到儀器磁碟根目錄。":["将下载的 WDLANG.DAT 单独复制到仪器磁盘根目录。","Copy only WDLANG.DAT to the root of the meter’s drive."],
 "看到儲存成功提示後，安全退出磁碟，拔線再重開機。":["看到保存成功提示后，安全弹出磁盘，拔线再重启。","Once the meter confirms the save, safely eject the drive, unplug USB and restart the meter."],
 "切換語言":["切换语言","Switch language"],
 "設定 → 其他 → 語言":["设置 → 其他 → 语言","Settings → Other → Language"],
 "安裝與更換主題":["安装与更换主题","Install or change a theme"],
 "首次安裝角色需先傳 WDANIM.DAT。已有角色時，只需匯出並傳送 WDSKIN.DAT。":["首次安装角色需先传 WDANIM.DAT。已有角色时，只需导出并传送 WDSKIN.DAT。","Install WDANIM.DAT once for character support. To change a theme, export and transfer only WDSKIN.DAT."],
 "在「設定 → 其他 → USB 磁碟」選「電腦可編輯」，保持開機並重接 USB。每次只複製一個 DAT 到磁碟根目錄。":["在「设置 → 其他 → USB 磁盘」选择「电脑可编辑」，保持开机并重接 USB。每次只复制一个 DAT 到磁盘根目录。","Select Settings → Other → USB disk → PC can edit. Keep the meter on and reconnect USB. Copy one DAT file per connection to the drive root."],
 "預覽與切換檔位":["预览与切换档位","Preview and switch modes"],
 "角色範本與去背":["角色模板与抠图","Character templates and backgrounds"],
 "表情與眨眼":["表情与眨眼","Expressions and blinks"],
 "觸摸區、換裝與小夥伴":["触摸区、换装与小伙伴","Touch zones, outfits and companions"],
 "先選「儀器語言」查看效果。WD20 和 WD21 會在成功匯入 WDSKIN.DAT 時套用所選語言一次。選「不變」會保留機身設定，預覽跟著網頁語言。WD19 請直接在機身切換。": [
  "先选“仪器语言”查看效果。WD20 和 WD21 会在成功导入 WDSKIN.DAT 时应用所选语言一次。选“不变”会保留设备设置，预览跟随网页语言。WD19 请直接在设备上切换。",
  "Choose Meter language to preview it. WD20 and WD21 apply the selection once when it accepts WDSKIN.DAT. Keep leaves the device setting alone and previews the editor language. On WD19 select the language on the meter."
 ],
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
 "WD19 在機身切換，WD20、WD21 匯入主題時套用。": [
  "WD19 在设备上切换，WD20、WD21 导入主题时应用。",
  "On WD19 select on the meter. WD20 and WD21 apply it on theme import."
 ],
 "下載 WDLANG.DAT，三種語言共用，884 KiB": [
  "下载 WDLANG.DAT，三种语言共用，884 KiB",
  "Download WDLANG.DAT for all three languages, 884 KiB"
 ],
 "已下載 WDLANG.DAT。傳至儀器後，請安全退出並重開機。": [
  "已下载 WDLANG.DAT。传到仪器后，请安全退出并重启。",
  "WDLANG.DAT downloaded. After copying it to the meter, safely eject and restart."
 ]
}
let wdLanguages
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